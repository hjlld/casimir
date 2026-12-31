import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { Matrix4 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import { OCEAN_CAUSTICS_CS_HLSL } from './OceanUnderwaterShaders.mjs';

const _clipProj = new Matrix4();
const _invViewProj = new Matrix4();

/**
 * Independent, opt-in RenderGraph compute pass projecting refracted WaveWorks 4-cascade
 * Jacobian caustics with subtle RGB dispersion onto submerged scene geometry (compatible with
 * both `OpaqueForwardPass` and `VirtualGeometryPass`).
 */
export class OceanCausticsPass {

	/**
	 * Creates an OceanCausticsPass.
	 * @param {import('./OceanCausticsPass.d.ts').OceanCausticsPassOptions} [options] - Solver, optics, and placement options.
	 */
	constructor( options = {} ) {

		this.type = 'OceanCausticsPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'OpaqueForwardPass' ];

		this.fftSolver = options.fftSolver || null;
		this.seaLevel = Number( options.seaLevel ?? 0.0 );
		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.55, 0.7 ];
		this.sunColor = Array.isArray( options.sunColor ) ? options.sunColor.slice( 0, 3 ) : [ 1.0, 0.96, 0.88 ];
		this.causticsStrength = Number( options.causticsStrength ?? 1.25 );
		this.absorption = Array.isArray( options.absorption ) ? options.absorption.slice( 0, 3 ) : [ 0.38, 0.10, 0.045 ];
		this.maxDepth = Math.max( 1.0, Number( options.maxDepth ?? 35.0 ) );
		this.dispersionOffset = Number( options.dispersionOffset ?? 0.04 );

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
	 * @param {Record<string, unknown>} [options] - Placement options.
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) throw new TypeError( 'OceanCausticsPass.attach requires a NativeRenderer' );
		this.renderer = renderer;
		this.device = renderer.device;
		if ( Array.isArray( options.dependencies ) ) this.dependencies = options.dependencies.slice();
		if ( ! this._registered ) {

			const targetRef = options.before || 'OceanSurfacePass';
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
	 * Compiles the caustics compute pipeline.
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
			source: OCEAN_CAUSTICS_CS_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			label: 'OceanCausticsCS',
		} );
		await waitShaderDiagnostic( device, this._shader, 'OceanCausticsCS' );
		this._pipeline = device.createComputePipeline( { shader: this._shader, bindless: true, label: 'OceanCausticsPSO' } );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'OceanCausticsFrameBuf',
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
			label: `OceanCausticsOut ${width}x${height}`,
		} );
		return this._outputTex;

	}

	/**
	 * Records underwater caustics projection and chains `state.colorTarget`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || ! this._pipeline?.handle ) return this;
		const gradTex = this.fftSolver?.gradientFoamTexture;
		const state = context.renderState;
		const input = state?.colorTarget;
		const depthTex = context.depthTarget || context.gBuffer?.depth || state?.gBuffer?.depth;
		if ( ! gradTex?.handle || ! input?.handle || ! depthTex?.handle ) return this;

		const width = input.width || context.viewport?.width || 1;
		const height = input.height || context.viewport?.height || 1;
		const outTex = this._ensureOutput( width, height );
		const reversedZ = ( context.renderer || this.renderer )?.reversedDepthBuffer !== false;
		const camera = context.camera;
		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			_invViewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse ).invert();

		}

		const scales = this.fftSolver.cascadeScales;
		const f = this._frameF32;
		f.set( _invViewProj.elements, 0 );
		f[ 16 ] = Number( this.sunDirection[ 0 ] ) || 0.45;
		f[ 17 ] = Number( this.sunDirection[ 1 ] ) || 0.55;
		f[ 18 ] = Number( this.sunDirection[ 2 ] ) || 0.7;
		f[ 19 ] = this.seaLevel;
		f[ 20 ] = Number( this.sunColor[ 0 ] ) || 1;
		f[ 21 ] = Number( this.sunColor[ 1 ] ) || 0.96;
		f[ 22 ] = Number( this.sunColor[ 2 ] ) || 0.88;
		f[ 23 ] = this.causticsStrength;
		f[ 24 ] = scales[ 0 ]; f[ 25 ] = scales[ 1 ]; f[ 26 ] = scales[ 2 ]; f[ 27 ] = scales[ 3 ];
		f[ 28 ] = Number( this.absorption[ 0 ] ) || 0.38;
		f[ 29 ] = Number( this.absorption[ 1 ] ) || 0.1;
		f[ 30 ] = Number( this.absorption[ 2 ] ) || 0.045;
		f[ 31 ] = this.maxDepth;
		f[ 32 ] = this.dispersionOffset;
		f[ 33 ] = this.fftSolver.elapsedTime || 0;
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
				safeDescriptorIndex( this.device, gradTex, 'srv' ),
				safeDescriptorIndex( this.device, this._frameBuf, 'srv' ),
				reversedZ ? 1 : 0,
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
