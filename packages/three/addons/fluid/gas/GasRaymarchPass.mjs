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
import { GasPreset } from '../common/FluidConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import { GAS_RAYMARCH_CS_HLSL, GAS_TEMPORAL_RESOLVE_CS_HLSL } from './GasRaymarchShaders.mjs';

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();

function resolveFireCorePosition( pass, solver, vMin, vMax ) {

	if ( Array.isArray( pass.fireCorePosition ) && pass.fireCorePosition.length >= 3 ) {

		return pass.fireCorePosition;

	}

	const emitters = solver?._emitters;
	if ( Array.isArray( emitters ) && emitters.length > 0 ) {

		let wx = 0, wy = 0, wz = 0, wSum = 0;
		for ( const e of emitters ) {

			const weight = Math.max( 0.05, Number( e.temperature ?? 0.5 ) * Math.max( 0.1, Number( e.fuel ?? 0.5 ) ) );
			wx += ( Number( e.position?.[ 0 ] ) || 0 ) * weight;
			wy += ( ( Number( e.position?.[ 1 ] ) || 0 ) + Math.max( 0.25, Number( e.radius ?? 0.35 ) ) ) * weight;
			wz += ( Number( e.position?.[ 2 ] ) || 0 ) * weight;
			wSum += weight;

		}

		if ( wSum > 1e-4 ) return [ wx / wSum, wy / wSum, wz / wSum ];

	}

	return [
		0.5 * ( vMin[ 0 ] + vMax[ 0 ] ),
		vMin[ 1 ] + 0.28 * ( vMax[ 1 ] - vMin[ 1 ] ),
		0.5 * ( vMin[ 2 ] + vMax[ 2 ] ),
	];

}

/**
 * Independent, pluggable RenderGraph pass for depth-aware volumetric raymarching of
 * a `SparseGasSolver` OR any developer-supplied dense `Texture3D` volume.
 *
 * Supports hardware-accelerated 8-tap Tricubic B-Spline 3D filtering, reaction-front blackbody
 * emission, 3D fire-to-smoke internal self-illumination, and 3x3 variance-clamped temporal stabilization.
 */
export class GasRaymarchPass {

	/**
	 * Creates a GasRaymarchPass.
	 * @param {import('./GasRaymarchPass.d.ts').GasRaymarchPassOptions} [options] - Attached solver or dense Texture3D and optical settings.
	 */
	constructor( options = {} ) {

		this.type = 'GasRaymarchPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];

		this.solver = options.solver || null;
		this.denseTexture3D = options.denseTexture3D || null;
		this.volumeMin = Array.isArray( options.volumeMin ) ? options.volumeMin.slice( 0, 3 ) : null;
		this.volumeMax = Array.isArray( options.volumeMax ) ? options.volumeMax.slice( 0, 3 ) : null;
		this.stepSolver = options.stepSolver !== false;

		const preset = options.preset || GasPreset.CAMPFIRE;
		this.stepCount = Math.max( 16, Math.min( 256, Math.trunc( Number( options.stepCount ?? 96 ) ) ) );
		this.shadowSteps = Math.max( 0, Math.min( 12, Math.trunc( Number( options.shadowSteps ?? 6 ) ) ) );
		this.extinctionScale = Number( options.extinctionScale ?? preset.extinctionScale );
		this.emissionScale = Number( options.emissionScale ?? preset.emissionScale );
		this.temperatureScale = Number( options.temperatureScale ?? preset.temperatureScale );
		this.smokeAlbedo = Array.isArray( options.smokeAlbedo ) ? options.smokeAlbedo.slice( 0, 3 ) : Array.from( preset.smokeAlbedo );
		this.phaseG = Number( options.phaseG ?? 0.35 );
		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.7, 0.55 ];
		this.sunIntensity = Number( options.sunIntensity ?? 3.2 );
		this.ambientIntensity = Number( options.ambientIntensity ?? 0.35 );
		this.tricubicFiltering = options.tricubicFiltering !== false;
		this.selfIlluminationStrength = Number( options.selfIlluminationStrength ?? 1.0 );
		this.temporalStabilization = options.temporalStabilization !== false;
		this.temporalBlendAlpha = Number( options.temporalBlendAlpha ?? 0.28 );
		this.fireCorePosition = Array.isArray( options.fireCorePosition ) ? options.fireCorePosition.slice( 0, 3 ) : null;

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._shader = null;
		this._resolveShader = null;
		this._pipeline = null;
		this._resolvePipeline = null;
		this._frameBuf = null;
		this._frameF32 = new Float32Array( 18 * 4 );
		this._outputTex = null;
		this._volCurrent = null;
		this._volHistory = [ null, null ];
		this._histIdx = 0;
		this._hasHistory = false;
		this._prevViewProj = new Matrix4();
		this._width = 0;
		this._height = 0;
		this._frameIndex = 0;
		this._disposed = false;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target renderer.
	 * @param {Record<string, unknown>} [options] - Insertion options.
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) throw new TypeError( 'GasRaymarchPass.attach requires a NativeRenderer' );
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
	 * Compiles the volumetric raymarching and temporal resolve compute pipelines and attached solver if needed.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;
		if ( this.solver && ! this.solver.compiled ) await this.solver.compile( device );
		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		this._shader = device.createShaderModule( {
			source: GAS_RAYMARCH_CS_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			label: 'GasRaymarchCS',
		} );
		await waitShaderDiagnostic( device, this._shader, 'GasRaymarchCS' );
		this._pipeline = device.createComputePipeline( { shader: this._shader, bindless: true, label: 'GasRaymarchPSO' } );

		this._resolveShader = device.createShaderModule( {
			source: GAS_TEMPORAL_RESOLVE_CS_HLSL,
			stage: 'compute',
			entryPoint: 'CSMain',
			target: 'cs_6_6',
			label: 'GasTemporalResolveCS',
		} );
		await waitShaderDiagnostic( device, this._resolveShader, 'GasTemporalResolveCS' );
		this._resolvePipeline = device.createComputePipeline( { shader: this._resolveShader, bindless: true, label: 'GasTemporalResolvePSO' } );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'GasRaymarchFrameBuf',
		} );
		this.compiled = true;
		return this;

	}

	_ensureTargets( width, height ) {

		if ( this._outputTex?.handle && this._width === width && this._height === height ) return this._outputTex;
		retireGpuResource( this.device, this.renderer, this._outputTex );
		retireGpuResource( this.device, this.renderer, this._volCurrent );
		retireGpuResource( this.device, this.renderer, this._volHistory[ 0 ] );
		retireGpuResource( this.device, this.renderer, this._volHistory[ 1 ] );
		this._width = width;
		this._height = height;
		this._hasHistory = false;
		const usage = TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.RENDER_ATTACHMENT | TextureUsage.COPY_DST;
		const makeTex = ( label ) => this.device.createTexture( {
			width, height, format: GpuTextureFormat.RGBA16_FLOAT, usage, bindless: true, label,
		} );
		this._outputTex = makeTex( `GasRaymarchOut ${width}x${height}` );
		this._volCurrent = makeTex( `GasVolCurrent ${width}x${height}` );
		this._volHistory = [ makeTex( `GasVolHistory0 ${width}x${height}` ), makeTex( `GasVolHistory1 ${width}x${height}` ) ];
		return this._outputTex;

	}

	/**
	 * Records optional sparse solver step, volumetric raymarching, and temporal resolve compositing.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || ! this._pipeline?.handle ) return this;
		const dt = Number( context.renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );
		if ( this.stepSolver && this.solver ) this.solver.step( encoder, dt );

		const sparseMode = ! this.denseTexture3D && Boolean( this.solver?.densityTexture3D?.handle );
		const tex3D = this.denseTexture3D || this.solver?.densityTexture3D;
		if ( ! tex3D?.handle ) return this;

		const state = context.renderState;
		const inputColor = state?.colorTarget;
		const sceneDepth = context.depthTarget || context.gBuffer?.depth || state?.gBuffer?.depth;
		if ( ! inputColor?.handle || ! sceneDepth?.handle ) return this;

		const width = inputColor.width || context.viewport?.width || 1;
		const height = inputColor.height || context.viewport?.height || 1;
		const outTex = this._ensureTargets( width, height );
		const reversedZ = ( context.renderer || this.renderer )?.reversedDepthBuffer !== false;
		const camera = context.camera;
		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			_viewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse );
			_invViewProj.copy( _viewProj ).invert();
			camera.getWorldPosition?.( _camPos );

		}

		const solver = this.solver;
		const vox = solver?.voxelSize ?? 0.12;
		const origin = solver?.origin || [ - 2, 0, - 2 ];
		const vMin = this.volumeMin || ( solver
			? [
				origin[ 0 ] + solver.virtualMin[ 0 ] * 16 * vox,
				origin[ 1 ] + solver.virtualMin[ 1 ] * 16 * vox,
				origin[ 2 ] + solver.virtualMin[ 2 ] * 16 * vox,
			]
			: [ - 2, 0, - 2 ] );
		const vMax = this.volumeMax || ( solver
			? [
				origin[ 0 ] + ( solver.virtualMax[ 0 ] + 1 ) * 16 * vox,
				origin[ 1 ] + ( solver.virtualMax[ 1 ] + 1 ) * 16 * vox,
				origin[ 2 ] + ( solver.virtualMax[ 2 ] + 1 ) * 16 * vox,
			]
			: [ 2, 4, 2 ] );
		const atlasDims = solver?.atlasTexelDims || [ tex3D.width || 64, tex3D.height || 64, tex3D.depth || 64 ];
		const atlasBricks = solver?.atlasBricks || [ 4, 4, 4 ];
		const fireCore = resolveFireCorePosition( this, solver, vMin, vMax );

		const f = this._frameF32;
		f.set( _invViewProj.elements, 0 );
		f[ 16 ] = _camPos.x; f[ 17 ] = _camPos.y; f[ 18 ] = _camPos.z; f[ 19 ] = vox;
		f[ 20 ] = vMin[ 0 ]; f[ 21 ] = vMin[ 1 ]; f[ 22 ] = vMin[ 2 ]; f[ 23 ] = this.extinctionScale;
		f[ 24 ] = vMax[ 0 ]; f[ 25 ] = vMax[ 1 ]; f[ 26 ] = vMax[ 2 ]; f[ 27 ] = this.emissionScale;
		f[ 28 ] = origin[ 0 ]; f[ 29 ] = origin[ 1 ]; f[ 30 ] = origin[ 2 ]; f[ 31 ] = this.temperatureScale;
		f[ 32 ] = atlasBricks[ 0 ]; f[ 33 ] = atlasBricks[ 1 ]; f[ 34 ] = atlasBricks[ 2 ]; f[ 35 ] = Number( solver?.elapsedTime ?? ( this._frameIndex / 60 ) );
		f[ 36 ] = 1.0 / atlasDims[ 0 ]; f[ 37 ] = 1.0 / atlasDims[ 1 ]; f[ 38 ] = 1.0 / atlasDims[ 2 ]; f[ 39 ] = this.phaseG;
		f[ 40 ] = this.sunDirection[ 0 ]; f[ 41 ] = this.sunDirection[ 1 ]; f[ 42 ] = this.sunDirection[ 2 ]; f[ 43 ] = this.sunIntensity;
		f[ 44 ] = this.smokeAlbedo[ 0 ]; f[ 45 ] = this.smokeAlbedo[ 1 ]; f[ 46 ] = this.smokeAlbedo[ 2 ]; f[ 47 ] = this.ambientIntensity;
		f.set( ( this._hasHistory ? this._prevViewProj : _viewProj ).elements, 48 );
		f[ 64 ] = fireCore[ 0 ]; f[ 65 ] = fireCore[ 1 ]; f[ 66 ] = fireCore[ 2 ]; f[ 67 ] = this.selfIlluminationStrength;
		f[ 68 ] = this.temporalBlendAlpha; f[ 69 ] = 0; f[ 70 ] = 0; f[ 71 ] = 0;
		this.device.writeBuffer( this._frameBuf, 0, f );

		const dev = this.device;
		const useTemporal = this.temporalStabilization && Boolean( this._resolvePipeline?.handle );
		const flags = ( reversedZ ? 1 : 0 ) | ( sparseMode ? 2 : 0 ) | ( this.tricubicFiltering ? 4 : 0 ) | ( useTemporal ? 8 : 0 );
		const frameIdx = ( this._frameIndex ++ ) >>> 0;
		const gx = Math.ceil( width / 8 );
		const gy = Math.ceil( height / 8 );
		const inColorSrv = safeDescriptorIndex( dev, inputColor, 'srv' );
		const sceneDepthSrv = safeDescriptorIndex( dev, sceneDepth, 'srv' );
		const tex3DSrv = safeDescriptorIndex( dev, tex3D, 'srv' );
		const tableSrv = sparseMode ? safeDescriptorIndex( dev, solver.indirectionBuffer, 'srv' ) : 0;
		const frameSrv = safeDescriptorIndex( dev, this._frameBuf, 'srv' );

		if ( useTemporal ) {

			const histRead = this._volHistory[ this._histIdx ];
			const histWrite = this._volHistory[ 1 - this._histIdx ];
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: tex3D, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: this._volCurrent, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipeline,
				workgroups: [ gx, gy, 1 ],
				constants: [
					width, height, inColorSrv, sceneDepthSrv,
					safeDescriptorIndex( dev, this._volCurrent, 'uav' ), tex3DSrv, tableSrv, frameSrv,
					flags, this.stepCount, this.shadowSteps, frameIdx,
					0, 0, 0, 0,
				],
				explicitSync: true,
			} );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: this._volCurrent, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: histRead, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: histWrite, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._resolvePipeline,
				workgroups: [ gx, gy, 1 ],
				constants: [
					width, height, inColorSrv, sceneDepthSrv,
					safeDescriptorIndex( dev, outTex, 'uav' ), tex3DSrv, tableSrv, frameSrv,
					flags, this.stepCount, this.shadowSteps, frameIdx,
					safeDescriptorIndex( dev, this._volCurrent, 'srv' ),
					safeDescriptorIndex( dev, histRead, 'srv' ),
					safeDescriptorIndex( dev, histWrite, 'uav' ),
					this._hasHistory ? 1 : 0,
				],
				explicitSync: true,
			} );
			this._histIdx = 1 - this._histIdx;
			this._hasHistory = true;

		} else {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: tex3D, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipeline,
				workgroups: [ gx, gy, 1 ],
				constants: [
					width, height, inColorSrv, sceneDepthSrv,
					safeDescriptorIndex( dev, outTex, 'uav' ), tex3DSrv, tableSrv, frameSrv,
					flags, this.stepCount, this.shadowSteps, frameIdx,
					0, 0, 0, 0,
				],
				explicitSync: true,
			} );

		}

		this._prevViewProj.copy( _viewProj );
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
		this._hasHistory = false;
		retireGpuResource( this.device, this.renderer, this._outputTex );
		retireGpuResource( this.device, this.renderer, this._volCurrent );
		retireGpuResource( this.device, this.renderer, this._volHistory[ 0 ] );
		retireGpuResource( this.device, this.renderer, this._volHistory[ 1 ] );
		retireGpuResource( this.device, this.renderer, this._frameBuf );
		retireGpuResource( this.device, this.renderer, this._pipeline );
		retireGpuResource( this.device, this.renderer, this._resolvePipeline );
		retireGpuResource( this.device, this.renderer, this._shader );
		retireGpuResource( this.device, this.renderer, this._resolveShader );
		this._outputTex = null;
		this._volCurrent = null;
		this._volHistory = [ null, null ];
		this._frameBuf = null;
		this._pipeline = null;
		this._resolvePipeline = null;
		this._shader = null;
		this._resolveShader = null;
		this.device = null;

	}

}
