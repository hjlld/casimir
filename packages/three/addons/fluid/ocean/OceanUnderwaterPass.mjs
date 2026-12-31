import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import { OCEAN_UNDERWATER_POST_CS_HLSL } from './OceanUnderwaterShaders.mjs';

const _clipProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();

/**
 * Independent, opt-in RenderGraph post-pass providing split-view waterline meniscus transitions,
 * exponential underwater volumetric scattering, and sun God-ray attenuation when the camera
 * dips partially or fully below the displaced ocean surface.
 */
export class OceanUnderwaterPass {

	/**
	 * Creates an OceanUnderwaterPass.
	 * @param {import('./OceanUnderwaterPass.d.ts').OceanUnderwaterPassOptions} [options] - Solver and underwater optics options.
	 */
	constructor( options = {} ) {

		this.type = 'OceanUnderwaterPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];

		this.fftSolver = options.fftSolver || null;
		this.seaLevel = Number( options.seaLevel ?? 0.0 );
		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.55, 0.7 ];
		this.fogDensity = Number( options.fogDensity ?? 0.06 );
		this.underwaterTint = Array.isArray( options.underwaterTint ) ? options.underwaterTint.slice( 0, 3 ) : [ 0.02, 0.22, 0.34 ];
		this.absorption = Array.isArray( options.absorption ) ? options.absorption.slice( 0, 3 ) : [ 0.32, 0.09, 0.04 ];
		this.scatteringStrength = Number( options.scatteringStrength ?? 0.85 );
		this.meniscusThickness = Number( options.meniscusThickness ?? 0.035 );
		this.godRayStrength = Number( options.godRayStrength ?? 1.2 );

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._shader = null;
		this._pipeline = null;
		this._frameBuf = null;
		this._frameF32 = new Float32Array( 10 * 4 );
		this._outputTex = null;
		this._width = 0;
		this._height = 0;
		this._disposed = false;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target renderer.
	 * @param {Record<string, unknown>} [options] - Insertion options.
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) throw new TypeError( 'OceanUnderwaterPass.attach requires a NativeRenderer' );
		this.renderer = renderer;
		this.device = renderer.device;
		if ( Array.isArray( options.dependencies ) ) this.dependencies = options.dependencies.slice();
		if ( ! this._registered ) {

			const targetRef = options.before || 'CompositePass';
			const declaration = { id: this.id, name: this.name, pass: this, dependencies: this.dependencies };
			try {

				renderer.renderGraph.insertPassBefore( targetRef, declaration );

			} catch ( err ) {

				if ( ! String( err?.message ).includes( 'Unknown RenderGraph pass' ) ) throw err;
				renderer.renderGraph.addPass( declaration );

			}

			this._registered = true;

		}

		return this;

	}

	/**
	 * Compiles the underwater post-processing compute shader.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;
		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		this._shader = device.createShaderModule( {
			source: OCEAN_UNDERWATER_POST_CS_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			label: 'OceanUnderwaterPostCS',
		} );
		await waitShaderDiagnostic( device, this._shader, 'OceanUnderwaterPostCS' );
		this._pipeline = device.createComputePipeline( { shader: this._shader, bindless: true, label: 'OceanUnderwaterPostPSO' } );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'OceanUnderwaterFrameBuf',
		} );
		this.compiled = true;
		return this;

	}

	_ensureOutput( width, height ) {

		if ( this._outputTex?.handle && this._width === width && this._height === height ) return this._outputTex;
		retireGpuResource( this.device, this.renderer, this._outputTex );
		this._width = width;
		this._height = height;
		this._outputTex = this.device.createTexture( {
			width,
			height,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_DST,
			bindless: true,
			label: `OceanUnderwaterOut ${width}x${height}`,
		} );
		return this._outputTex;

	}

	/**
	 * Records underwater split-view scattering and chains `state.colorTarget`.
	 * Automatically skips GPU work (0.00ms) when camera is comfortably above maximum wave height.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || ! this._pipeline?.handle ) return this;
		const camera = context.camera;
		if ( camera?.getWorldPosition ) {

			camera.getWorldPosition( _camPos );
			// Zero-cost fast path when camera is well above the sea surface
			if ( _camPos.y > this.seaLevel + 12.0 ) return this;

		}

		const state = context.renderState;
		const input = state?.colorTarget;
		const depthTex = context.depthTarget || context.gBuffer?.depth || state?.gBuffer?.depth;
		if ( ! input?.handle || ! depthTex?.handle ) return this;

		const width = input.width || context.viewport?.width || 1;
		const height = input.height || context.viewport?.height || 1;
		const outTex = this._ensureOutput( width, height );
		const reversedZ = ( context.renderer || this.renderer )?.reversedDepthBuffer !== false;

		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			_invViewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse ).invert();

		}

		const scales = this.fftSolver?.cascadeScales || [ 250, 50, 10, 2 ];
		const hasFft = Boolean( this.fftSolver?.displacementTexture?.handle );
		const f = this._frameF32;
		f.set( _invViewProj.elements, 0 );
		f[ 16 ] = _camPos.x; f[ 17 ] = _camPos.y; f[ 18 ] = _camPos.z; f[ 19 ] = this.seaLevel;
		f[ 20 ] = Number( this.sunDirection[ 0 ] ) || 0.45;
		f[ 21 ] = Number( this.sunDirection[ 1 ] ) || 0.55;
		f[ 22 ] = Number( this.sunDirection[ 2 ] ) || 0.7;
		f[ 23 ] = this.fogDensity;
		f[ 24 ] = Number( this.underwaterTint[ 0 ] ) || 0.02;
		f[ 25 ] = Number( this.underwaterTint[ 1 ] ) || 0.22;
		f[ 26 ] = Number( this.underwaterTint[ 2 ] ) || 0.34;
		f[ 27 ] = this.scatteringStrength;
		f[ 28 ] = Number( this.absorption[ 0 ] ) || 0.32;
		f[ 29 ] = Number( this.absorption[ 1 ] ) || 0.09;
		f[ 30 ] = Number( this.absorption[ 2 ] ) || 0.04;
		f[ 31 ] = Number( camera?.near ?? 0.1 );
		f[ 32 ] = scales[ 0 ]; f[ 33 ] = scales[ 1 ]; f[ 34 ] = scales[ 2 ]; f[ 35 ] = scales[ 3 ];
		f[ 36 ] = this.meniscusThickness;
		f[ 37 ] = this.godRayStrength;
		this.device.writeBuffer( this._frameBuf, 0, f );

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: input, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: depthTex, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipeline,
			workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
			constants: [
				width,
				height,
				safeDescriptorIndex( this.device, input, 'srv' ),
				safeDescriptorIndex( this.device, depthTex, 'srv' ),
				safeDescriptorIndex( this.device, outTex, 'uav' ),
				hasFft ? safeDescriptorIndex( this.device, this.fftSolver.displacementTexture, 'srv' ) : 0,
				safeDescriptorIndex( this.device, this._frameBuf, 'srv' ),
				( reversedZ ? 1 : 0 ) | ( hasFft ? 2 : 0 ),
			],
			explicitSync: true,
		} );
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.SHADER_READ_ALL },
		] );
		state.colorTarget = outTex;
		return this;

	}

	/**
	 * Safely retires GPU resources owned by this pass.
	 * @returns {void}
	 */
	dispose() {

		this._disposed = true;
		this.compiled = false;
		retireGpuResource( this.device, this.renderer, this._outputTex );
		retireGpuResource( this.device, this.renderer, this._frameBuf );
		retireGpuResource( this.device, this.renderer, this._pipeline );
		retireGpuResource( this.device, this.renderer, this._shader );
		this._outputTex = null;
		this._frameBuf = null;
		this._pipeline = null;
		this._shader = null;
		this.device = null;

	}

}
