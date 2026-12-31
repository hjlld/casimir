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
import {
	ParticleBlendMode,
	ParticleEmitterShape,
	ParticleLightingMode,
	ParticleOrientation,
	ParticleSourceKind,
} from '../common/ParticleConstants.mjs';
import {
	createNativeRgba8Texture,
	generateProceduralSixWaySmokeFlipbookBytes,
	generateProceduralSoftSpriteBytes,
	generateProceduralSplashFlipbookBytes,
	resolveParticleTextureSrv,
	retireGpuResource,
	safeDescriptorIndex,
} from '../common/ParticleResourceUtils.mjs';
import { GpuRadixSort } from '../sort/GpuRadixSort.mjs';
import { recordParticlePass } from './GpuParticlePassRecord.mjs';
import {
	PARTICLE_BILATERAL_UPSAMPLE_HLSL,
	PARTICLE_BILLBOARD_MS_HLSL,
	PARTICLE_BILLBOARD_PS_HLSL,
	PARTICLE_BUILD_DRAW_ARGS_HLSL,
	PARTICLE_BUILD_SORT_KEYS_HLSL,
	PARTICLE_CLEAR_COUNTER_HLSL,
	PARTICLE_DOWNSAMPLE_DEPTH_HLSL,
} from './GpuParticlePassShaders.mjs';

const MAX_SOURCES = 32;
const SOURCE_STRIDE_U32 = 40; // 160 bytes = 10 x float4/uint4

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();
const _camRight = new Vector3();
const _camUp = new Vector3();

/**
 * Pluggable native D3D12 RenderGraph pass rendering one or more GPU particle sources
 * (`GpuParticleSolver` instances and/or zero-copy `PbfLiquidSolver.whitewaterBuffer` adapters)
 * in a unified, cross-emitter sorted `ms_6_6` + `ExecuteIndirect` draw (Niagara-Grade).
 *
 * Features:
 * - Full-indirect culling (`ExecuteIndirect` from solver `indirectArgsBuffer` offset 48) + 16-bit `DeviceRadixSort`
 * - Same-frame EventBus orchestration (clears buses, updates ImportanceEmitterMaps, steps parents before EVENT_BUS children)
 * - Opt-in 1-ray-per-particle DXR `Inline RayQuery` sun shadows (reusing shared TLAS; `isRayTracingPass` stays `false` by default)
 * - Dynamic Alpha Erosion + 2D UV Flow Distortion + 4x4 Splash Flipbook + 4x4 Six-Way Smoke Flipbook
 * - Dual-Lobe Mie Water Spray Scattering (`WATER_MIE`) + Live Casimir `frame.lights` illumination
 * - Opt-in `halfResolution: true` with Depth-Aware Bilateral Upsampling
 * - Never owns or disposes user-supplied textures, event buses, or importance maps.
 */
export class GpuParticlePass {

	/**
	 * Creates a GpuParticlePass.
	 * @param {import('./GpuParticlePass.d.ts').GpuParticlePassOptions} [options] - Sorting, half-res, blend, shadow, and RenderGraph options.
	 */
	constructor( options = {} ) {

		this.type = 'GpuParticlePass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];

		this.maxTotalParticles = Math.max( 1024, Math.min( 2097152, Math.trunc( Number( options.maxTotalParticles ?? 262144 ) ) ) );
		this.enableSort = options.enableSort !== false;
		this.halfResolution = options.halfResolution === true;
		this.bilateralSigma = Math.max( 0.25, Number( options.bilateralSigma ?? 6.5 ) );
		this.blendMode = options.blendMode || ParticleBlendMode.PREMULTIPLIED;
		this.stepSolvers = options.stepSolvers !== false;
		this.enableRayQueryShadows = options.enableRayQueryShadows === true;

		this.sources = [];
		if ( Array.isArray( options.sources ) ) {

			for ( const entry of options.sources ) {

				if ( entry?.solver || entry?.buffer ) this.addSource( entry.solver || entry, entry );

			}

		}

		this.radixSort = options.radixSort || new GpuRadixSort( { maxElements: this.maxTotalParticles } );
		this._ownsRadixSort = ! options.radixSort;

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( 16 * 4 );
		this._sourcesBufRaw = new ArrayBuffer( MAX_SOURCES * SOURCE_STRIDE_U32 * 4 );
		this._sourcesU32 = new Uint32Array( this._sourcesBufRaw );
		this._sourcesF32 = new Float32Array( this._sourcesBufRaw );
		this._defaultSpriteTex = null;
		this._defaultSplashFlipbookTex = null;
		this._defaultSixWayPosTex = null;
		this._defaultSixWayNegTex = null;
		this._halfTargets = null;
		this._width = 0;
		this._height = 0;
		this._elapsedTime = 0;
		this._frameCounter = 0;
		this._disposed = false;

	}

	/**
	 * Dynamically reports whether this pass needs the shared renderer TLAS this frame.
	 * Defaults to `false` to preserve lightweight `depth-only` mode when RT shadows & RayQuery collision are off.
	 * @type {boolean}
	 */
	get isRayTracingPass() {

		if ( this.enableRayQueryShadows === true ) return true;
		for ( const s of this.sources ) {

			if ( ! s.enabled ) continue;
			if ( s.useRayQuerySunShadow === true || s.solver?.rayQueryCollisionEnabled === true ) return true;

		}

		return false;

	}

	/**
	 * Attaches a `GpuParticleSolver` OR an external raw particle source descriptor (e.g., from `createPbfWhitewaterParticleSource`).
	 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver | import('./GpuParticlePass.d.ts').ExternalParticleSource} source - Particle source.
	 * @param {import('./GpuParticlePass.d.ts').ParticleSourceMaterialOptions} [materialOptions={}] - Rendering & shading options.
	 * @returns {import('./GpuParticlePass.d.ts').ParticleSourceEntry} Registered mutable entry.
	 */
	addSource( source, materialOptions = {} ) {

		if ( ! source ) throw new TypeError( 'GpuParticlePass.addSource requires a GpuParticleSolver or external source descriptor' );
		if ( this.sources.length >= MAX_SOURCES ) throw new RangeError( `GpuParticlePass supports at most ${MAX_SOURCES} sources` );

		const isSolver = typeof source.step === 'function' && 'maxParticles' in source;
		const preset = materialOptions.preset || null;
		const lightingMode = Number( materialOptions.lightingMode ?? preset?.lightingMode ?? ParticleLightingMode.HEMISPHERE_HG );
		const entry = {
			enabled: materialOptions.enabled !== false,
			kind: isSolver ? ParticleSourceKind.SOLVER_64B : Number( source.kind ?? ParticleSourceKind.PBF_WHITEWATER_32B ),
			solver: isSolver ? source : null,
			external: isSolver ? null : source,
			spriteTexture: materialOptions.spriteTexture ?? source.spriteTexture ?? null,
			sixWayPositiveTexture: materialOptions.sixWayPositiveTexture ?? source.sixWayPositiveTexture ?? null,
			sixWayNegativeTexture: materialOptions.sixWayNegativeTexture ?? source.sixWayNegativeTexture ?? null,
			motionVectorTexture: materialOptions.motionVectorTexture ?? source.motionVectorTexture ?? null,
			curveLutTexture: materialOptions.curveLutTexture ?? source.curveLutTexture ?? null,
			useDefaultSixWay: materialOptions.useDefaultSixWay === true,
			useDefaultSplashFlipbook: materialOptions.useDefaultSplashFlipbook ?? ( lightingMode === ParticleLightingMode.WATER_MIE ),
			usePackedSplashMask: materialOptions.usePackedSplashMask === true,
			useRayQuerySunShadow: materialOptions.useRayQuerySunShadow === true,
			shadowStrength: Number( materialOptions.shadowStrength ?? 0.78 ),
			alphaErosionStrength: Number( materialOptions.alphaErosionStrength ?? preset?.alphaErosionStrength ?? 0.0 ),
			erosionSoftness: Number( materialOptions.erosionSoftness ?? 0.14 ),
			uvFlowStrength: Number( materialOptions.uvFlowStrength ?? preset?.uvFlowStrength ?? 0.0 ),
			flipbookCols: Math.max( 1, Math.trunc( Number( materialOptions.flipbookCols ?? 1 ) ) ),
			flipbookRows: Math.max( 1, Math.trunc( Number( materialOptions.flipbookRows ?? 1 ) ) ),
			flipbookSpeed: Number( materialOptions.flipbookSpeed ?? 1.0 ),
			motionVectorStrength: Number( materialOptions.motionVectorStrength ?? 0.08 ),
			orientation: Number( materialOptions.orientation ?? preset?.orientation ?? ParticleOrientation.BILLBOARD ),
			lightingMode,
			colorStart: Array.isArray( materialOptions.colorStart )
				? materialOptions.colorStart.slice( 0, 3 )
				: ( preset?.colorStart ? Array.from( preset.colorStart ) : ( isSolver ? source.colorStart.slice( 0, 3 ) : [ 1, 1, 1 ] ) ),
			colorEnd: Array.isArray( materialOptions.colorEnd )
				? materialOptions.colorEnd.slice( 0, 3 )
				: ( preset?.colorEnd ? Array.from( preset.colorEnd ) : ( isSolver ? source.colorEnd.slice( 0, 3 ) : [ 0.9, 0.95, 1 ] ) ),
			opacity: Number( materialOptions.opacity ?? preset?.opacity ?? ( isSolver ? source.opacityBase : 0.85 ) ),
			additiveWeight: Number( materialOptions.additiveWeight ?? preset?.additiveWeight ?? 0.0 ),
			emissiveScale: Number( materialOptions.emissiveScale ?? preset?.emissiveScale ?? 0.0 ),
			sizeScale: Number( materialOptions.sizeScale ?? 1.0 ),
			velocityStretchScale: Number( materialOptions.velocityStretchScale ?? 0.22 ),
			softFadeDistance: Number( materialOptions.softFadeDistance ?? preset?.softFadeDistance ?? 0.35 ),
			phaseG: Number( materialOptions.phaseG ?? preset?.phaseG ?? 0.38 ),
			lightingIntensity: Number( materialOptions.lightingIntensity ?? 1.0 ),
			ambientScale: Number( materialOptions.ambientScale ?? 0.85 ),
			minScreenRadiusPx: Number( materialOptions.minScreenRadiusPx ?? 0.0 ),
			maxScreenRadiusPx: Number( materialOptions.maxScreenRadiusPx ?? 240.0 ),
		};

		this.sources.push( entry );
		return entry;

	}

	/**
	 * Detaches a previously registered solver or source entry without disposing user assets.
	 * @param {unknown} target - Solver, external source, or registered entry.
	 * @returns {boolean} True when removed.
	 */
	removeSource( target ) {

		const idx = this.sources.findIndex( ( s ) => s === target || s.solver === target || s.external === target );
		if ( idx < 0 ) return false;
		this.sources.splice( idx, 1 );
		return true;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target NativeRenderer.
	 * @param {Record<string, unknown>} [options={}] - Insertion options (`before`, `dependencies`).
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) {

			throw new TypeError( 'GpuParticlePass.attach requires a NativeRenderer' );

		}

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
	 * Compiles compute/mesh pipelines, default procedural textures (Soft Sprite, 4x4 Splash Flipbook, 4x4 Six-Way Smoke),
	 * shared radix sort, attached solvers, and any linked event buses / importance maps.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;

		for ( const s of this.sources ) {

			if ( s.solver ) {

				if ( s.solver.emitEventBus && ! s.solver.emitEventBus.compiled ) await s.solver.emitEventBus.compile( device );
				if ( s.solver.consumeEventBus && ! s.solver.consumeEventBus.compiled ) await s.solver.consumeEventBus.compile( device );
				if ( s.solver.importanceEmitterMap && ! s.solver.importanceEmitterMap.compiled ) await s.solver.importanceEmitterMap.compile( device );
				if ( ! s.solver.compiled ) await s.solver.compile( device );

			}

		}

		if ( this.radixSort && ! this.radixSort.compiled ) {

			this.radixSort.ensureCapacity( this.maxTotalParticles, this.renderer );
			await this.radixSort.compile( device );

		}

		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const makeShader = async ( label, source, stage, entryPoint, target ) => {

			const sh = device.createShaderModule( {
				source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3, label,
			} );
			await waitShaderDiagnostic( device, sh, label );
			this._shaders.push( sh );
			return sh;

		};

		const clearCs = await makeShader( 'ParticleClearCounterCS', PARTICLE_CLEAR_COUNTER_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const keysCs = await makeShader( 'ParticleBuildSortKeysCS', PARTICLE_BUILD_SORT_KEYS_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const argsCs = await makeShader( 'ParticleBuildDrawArgsCS', PARTICLE_BUILD_DRAW_ARGS_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const dsCs = await makeShader( 'ParticleDownsampleDepthCS', PARTICLE_DOWNSAMPLE_DEPTH_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const upCs = await makeShader( 'ParticleBilateralUpsampleCS', PARTICLE_BILATERAL_UPSAMPLE_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const ms = await makeShader( 'ParticleBillboardMS', PARTICLE_BILLBOARD_MS_HLSL, 'mesh', 'MSMain', 'ms_6_6' );
		const ps = await makeShader( 'ParticleBillboardPS', PARTICLE_BILLBOARD_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );

		this._pipelines.clearCounter = device.createComputePipeline( { shader: clearCs, bindless: true, label: 'ParticleClearCounterPSO' } );
		this._pipelines.buildSortKeys = device.createComputePipeline( { shader: keysCs, bindless: true, label: 'ParticleBuildSortKeysPSO' } );
		this._pipelines.buildDrawArgs = device.createComputePipeline( { shader: argsCs, bindless: true, label: 'ParticleBuildDrawArgsPSO' } );
		this._pipelines.downsampleDepth = device.createComputePipeline( { shader: dsCs, bindless: true, label: 'ParticleDownsampleDepthPSO' } );
		this._pipelines.bilateralUpsample = device.createComputePipeline( { shader: upCs, bindless: true, label: 'ParticleBilateralUpsamplePSO' } );

		this._pipelines.meshAlpha = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: ps,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'alpha',
			cullMode: 'none',
			label: 'ParticleBillboardAlphaPSO',
		} );
		this._pipelines.meshAdditive = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: ps,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'additive',
			cullMode: 'none',
			label: 'ParticleBillboardAdditivePSO',
		} );
		await waitNextFrame( device );

		const makeBuf = ( label, sizeBytes, stride, extraUsage = 0 ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | extraUsage,
			structureStride: stride,
			bindless: true,
			label,
		} );

		const cap = this.maxTotalParticles;
		this._buffers.frameBuf = makeBuf( 'ParticlePassFrameBuf', this._frameF32.byteLength, 16 );
		this._buffers.sourcesBuf = makeBuf( 'ParticlePassSourcesBuf', this._sourcesBufRaw.byteLength, SOURCE_STRIDE_U32 * 4 );
		this._buffers.passCounter = makeBuf( 'ParticlePassCounterBuf', 16, 4 );
		this._buffers.drawArgs = makeBuf( 'ParticlePassDrawArgs', 16, 4, BufferUsage.INDIRECT_ARGUMENT );
		this._buffers.sortKeysA = makeBuf( 'ParticleSortKeysA', cap * 4, 4 );
		this._buffers.sortKeysB = makeBuf( 'ParticleSortKeysB', cap * 4, 4 );
		this._buffers.sortValsA = makeBuf( 'ParticleSortValsA', cap * 4, 4 );
		this._buffers.sortValsB = makeBuf( 'ParticleSortValsB', cap * 4, 4 );

		// Default procedural fallback textures (never interfere with user-supplied assets)
		this._defaultSpriteTex = createNativeRgba8Texture( device, 128, 128, generateProceduralSoftSpriteBytes( 128 ), 'ParticleDefaultSoftSprite128' );
		const splash = generateProceduralSplashFlipbookBytes( 4, 64 );
		this._defaultSplashFlipbookTex = createNativeRgba8Texture( device, splash.width, splash.height, splash.data, 'ParticleDefaultSplashFlipbook256' );
		const sixWay = generateProceduralSixWaySmokeFlipbookBytes( 4, 64 );
		this._defaultSixWayPosTex = createNativeRgba8Texture( device, sixWay.width, sixWay.height, sixWay.positive, 'ParticleDefaultSixWayPos256' );
		this._defaultSixWayNegTex = createNativeRgba8Texture( device, sixWay.width, sixWay.height, sixWay.negative, 'ParticleDefaultSixWayNeg256' );

		this.compiled = true;
		return this;

	}

	_ensureHalfTargets( width, height ) {

		const halfW = Math.max( 1, Math.ceil( width / 2 ) );
		const halfH = Math.max( 1, Math.ceil( height / 2 ) );
		if ( this._halfTargets && this._width === width && this._height === height ) return this._halfTargets;
		if ( this._halfTargets ) {

			for ( const t of Object.values( this._halfTargets ) ) retireGpuResource( this.device, this.renderer, t );

		}

		this._width = width;
		this._height = height;
		this._halfTargets = {
			halfW,
			halfH,
			halfDepth: this.device.createTexture( {
				width: halfW,
				height: halfH,
				format: GpuTextureFormat.R32_FLOAT,
				usage: TextureUsage.SAMPLED | TextureUsage.STORAGE,
				bindless: true,
				label: `ParticleHalfDepth ${halfW}x${halfH}`,
			} ),
			halfColor: this.device.createTexture( {
				width: halfW,
				height: halfH,
				format: GpuTextureFormat.RGBA16_FLOAT,
				usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED | TextureUsage.STORAGE,
				bindless: true,
				label: `ParticleHalfColor ${halfW}x${halfH}`,
			} ),
			outputColor: this.device.createTexture( {
				width,
				height,
				format: GpuTextureFormat.RGBA16_FLOAT,
				usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST,
				bindless: true,
				label: `ParticleCompositeOut ${width}x${height}`,
			} ),
		};
		return this._halfTargets;

	}

	/**
	 * Records event bus resets, importance map scans, parent-then-child solver steps,
	 * full-indirect cross-emitter culling, 16-bit DeviceRadixSort, and single `ExecuteIndirect`
	 * `ms_6_6` particle rendering (with optional half-res bilateral composite).
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph frame context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		return recordParticlePass( this, encoder, context );

	}

	/**
	 * Releases pass-owned GPU buffers, pipelines, and default procedural textures.
	 * User-supplied textures and external solvers remain owned by the caller.
	 * @returns {void}
	 */
	dispose() {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( this.device, this.renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( this.device, this.renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		retireGpuResource( this.device, this.renderer, this._defaultSpriteTex );
		retireGpuResource( this.device, this.renderer, this._defaultSplashFlipbookTex );
		retireGpuResource( this.device, this.renderer, this._defaultSixWayPosTex );
		retireGpuResource( this.device, this.renderer, this._defaultSixWayNegTex );
		if ( this._halfTargets ) {

			for ( const t of Object.values( this._halfTargets ) ) retireGpuResource( this.device, this.renderer, t );

		}

		if ( this._ownsRadixSort && this.radixSort ) this.radixSort.dispose( this.renderer );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this._halfTargets = null;
		this.compiled = false;

	}

}
