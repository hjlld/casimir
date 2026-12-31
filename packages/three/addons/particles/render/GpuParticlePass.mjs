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
 * in a unified, cross-emitter sorted `ms_6_6` + `ExecuteIndirect` draw (V2 Niagara-Grade).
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

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || this.sources.length === 0 ) return this;
		const state = context.renderState;
		const inputColor = state?.colorTarget;
		const gBuffer = context.gBuffer || state?.gBuffer;
		const sceneDepth = context.depthTarget || gBuffer?.depth;
		if ( ! inputColor?.handle ) return this;

		const dev = this.device;
		const renderer = context.renderer || this.renderer;
		const width = inputColor.width || context.viewport?.width || 1;
		const height = inputColor.height || context.viewport?.height || 1;
		const camera = context.camera;
		const reversedZ = renderer?.reversedDepthBuffer !== false;
		const dt = Number( renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );
		this._elapsedTime += dt;
		this._frameCounter = ( this._frameCounter + 1 ) >>> 0;

		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			const jitter = state?.jitter || renderer?._currentFrame?.jitter || [ 0, 0 ];
			if ( jitter[ 0 ] || jitter[ 1 ] ) {

				const dxNdc = ( Number( jitter[ 0 ] ) * 2 ) / width;
				const dyNdc = - ( Number( jitter[ 1 ] ) * 2 ) / height;
				for ( let col = 0; col < 4; col ++ ) {

					const w = _clipProj.elements[ col * 4 + 3 ];
					_clipProj.elements[ col * 4 + 0 ] += dxNdc * w;
					_clipProj.elements[ col * 4 + 1 ] += dyNdc * w;

				}

			}

			_viewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse );
			_invViewProj.copy( _viewProj ).invert();
			camera.getWorldPosition?.( _camPos );
			const vm = camera.matrixWorldInverse.elements;
			_camRight.set( vm[ 0 ], vm[ 4 ], vm[ 8 ] ).normalize();
			_camUp.set( vm[ 1 ], vm[ 5 ], vm[ 9 ] ).normalize();

		}

		// Shared renderer TLAS (only populated when a pass requests isRayTracingPass === true)
		const tlas = renderer?.gBufferPipeline?.tlas || renderer?.accelerationStructures?.get?.( context.scene )?.tlas || null;
		const tlasSrv = tlas?.handle ? safeDescriptorIndex( dev, tlas, 'srv' ) : 0;

		// Step attached GpuParticleSolvers in deterministic dependency order:
		// 1) Clear unique emitEventBuses once
		// 2) Update unique importanceEmitterMaps once
		// 3) Step non-EVENT_BUS (parent) solvers -> publishes events
		// 4) Step EVENT_BUS (child) solvers -> zero-latency same-frame sub-emission
		const stepCtx = {
			viewProj: _viewProj.elements,
			invViewProj: _invViewProj.elements,
			viewMatrix: camera?.matrixWorldInverse?.elements || null,
			sceneDepth,
			gBufferNormal: gBuffer?.normalRoughness || null,
			tlas,
			width,
			height,
			reversedZ,
		};

		if ( this.stepSolvers ) {

			const clearedBuses = new Set();
			const updatedMaps = new Set();
			const parentSolvers = [];
			const childSolvers = [];
			for ( const entry of this.sources ) {

				if ( ! entry.enabled || ! entry.solver?.compiled ) continue;
				const solver = entry.solver;
				if ( solver.emitEventBus?.compiled && ! clearedBuses.has( solver.emitEventBus ) ) {

					solver.emitEventBus.clear( encoder );
					clearedBuses.add( solver.emitEventBus );

				}

				if ( solver.importanceEmitterMap?.compiled && solver.importanceEmitterMap.autoUpdate !== false && ! updatedMaps.has( solver.importanceEmitterMap ) ) {

					solver.importanceEmitterMap.update( encoder, renderer );
					updatedMaps.add( solver.importanceEmitterMap );

				}

				if ( solver.shape === ParticleEmitterShape.EVENT_BUS ) childSolvers.push( solver );
				else parentSolvers.push( solver );

			}

			for ( const solver of parentSolvers ) solver.step( encoder, dt, stepCtx );
			for ( const solver of childSolvers ) solver.step( encoder, dt, stepCtx );

		}

		const activeSources = [];
		for ( const entry of this.sources ) {

			if ( ! entry.enabled ) continue;
			if ( entry.solver ) {

				if ( entry.solver.compiled && entry.solver.particleBuffer?.handle && entry.solver.aliveListBuffer?.handle ) {

					activeSources.push( entry );

				}

			} else if ( entry.external ) {

				const buf = typeof entry.external.getBuffer === 'function' ? entry.external.getBuffer() : entry.external.buffer;
				const cnt = typeof entry.external.getCount === 'function' ? entry.external.getCount() : entry.external.maxCount;
				if ( buf?.handle && cnt > 0 ) activeSources.push( entry );

			}

		}

		if ( activeSources.length === 0 ) return this;

		// Pack FrameBuf
		const frame = renderer?._currentFrame;
		const ambient = frame?.ambient || [ 0.08, 0.08, 0.1 ];
		const f = this._frameF32;
		f.set( _viewProj.elements, 0 );
		f.set( _invViewProj.elements, 16 );
		if ( camera?.matrixWorldInverse ) f.set( camera.matrixWorldInverse.elements, 32 );
		f[ 48 ] = _camPos.x; f[ 49 ] = _camPos.y; f[ 50 ] = _camPos.z; f[ 51 ] = Number( camera?.near ?? 0.1 );
		f[ 52 ] = _camRight.x; f[ 53 ] = _camRight.y; f[ 54 ] = _camRight.z; f[ 55 ] = this.bilateralSigma;
		f[ 56 ] = _camUp.x; f[ 57 ] = _camUp.y; f[ 58 ] = _camUp.z; f[ 59 ] = this._elapsedTime;
		f[ 60 ] = Number( ambient[ 0 ] ) || 0.08; f[ 61 ] = Number( ambient[ 1 ] ) || 0.08; f[ 62 ] = Number( ambient[ 2 ] ) || 0.1;
		f[ 63 ] = Number( context.scene?.environmentIntensity ?? 1.0 );
		dev.writeBuffer( this._buffers.frameBuf, 0, f );

		// Pack per-source descriptors & collect read barriers
		const defaultSpriteSrv = safeDescriptorIndex( dev, this._defaultSpriteTex, 'srv' );
		const defaultSplashSrv = safeDescriptorIndex( dev, this._defaultSplashFlipbookTex, 'srv' );
		const defaultSixPosSrv = safeDescriptorIndex( dev, this._defaultSixWayPosTex, 'srv' );
		const defaultSixNegSrv = safeDescriptorIndex( dev, this._defaultSixWayNegTex, 'srv' );
		const sourceReadBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.frameBuf, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.sourcesBuf, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.passCounter, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.sortKeysA, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.sortValsA, state: ResourceState.UNORDERED_ACCESS },
		];

		for ( let i = 0; i < activeSources.length; i ++ ) {

			const s = activeSources[ i ];
			const o = i * SOURCE_STRIDE_U32;
			let pBuf = null;
			let aBuf = null;
			let cBuf = null;
			let auxBuf = null;
			let maxCnt = 0;
			if ( s.solver ) {

				pBuf = s.solver.particleBuffer;
				aBuf = s.solver.aliveListBuffer;
				cBuf = s.solver.counterBuffer;
				auxBuf = s.solver.auxBuffer;
				maxCnt = s.solver.maxParticles;
				sourceReadBarriers.push(
					{ kind: BarrierKind.TRANSITION, buffer: pBuf, state: ResourceState.SHADER_READ_ALL },
					{ kind: BarrierKind.TRANSITION, buffer: aBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: cBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: s.solver.indirectArgsBuffer, state: ResourceState.INDIRECT_ARGUMENT },
				);
				if ( auxBuf?.handle ) sourceReadBarriers.push( { kind: BarrierKind.TRANSITION, buffer: auxBuf, state: ResourceState.SHADER_READ_ALL } );

			} else {

				pBuf = typeof s.external.getBuffer === 'function' ? s.external.getBuffer() : s.external.buffer;
				maxCnt = Math.max( 0, Math.trunc( Number( typeof s.external.getCount === 'function' ? s.external.getCount() : s.external.maxCount ) ) );
				sourceReadBarriers.push( { kind: BarrierKind.TRANSITION, buffer: pBuf, state: ResourceState.SHADER_READ_ALL } );

			}

			const userSpriteSrv = resolveParticleTextureSrv( dev, renderer, s.spriteTexture );
			const useBuiltInSplash = userSpriteSrv === 0 && s.useDefaultSplashFlipbook === true && s.lightingMode !== ParticleLightingMode.SIX_WAY_LIGHTMAP;
			const spriteSrv = userSpriteSrv > 0 ? userSpriteSrv : ( useBuiltInSplash ? defaultSplashSrv : defaultSpriteSrv );
			const usePackedSplashMask = useBuiltInSplash || s.usePackedSplashMask === true;

			const userSixPosSrv = resolveParticleTextureSrv( dev, renderer, s.sixWayPositiveTexture );
			const userSixNegSrv = resolveParticleTextureSrv( dev, renderer, s.sixWayNegativeTexture );
			const useBuiltInSix = s.lightingMode === ParticleLightingMode.SIX_WAY_LIGHTMAP && userSixPosSrv === 0 && userSixNegSrv === 0 && s.useDefaultSixWay;
			const useSix = s.lightingMode === ParticleLightingMode.SIX_WAY_LIGHTMAP && ( ( userSixPosSrv > 0 && userSixNegSrv > 0 ) || useBuiltInSix );
			const sixPosSrv = userSixPosSrv > 0 ? userSixPosSrv : ( useSix ? defaultSixPosSrv : 0 );
			const sixNegSrv = userSixNegSrv > 0 ? userSixNegSrv : ( useSix ? defaultSixNegSrv : 0 );
			const mvSrv = resolveParticleTextureSrv( dev, renderer, s.motionVectorTexture );
			const lutSrv = resolveParticleTextureSrv( dev, renderer, s.curveLutTexture );

			let flipCols = s.flipbookCols;
			let flipRows = s.flipbookRows;
			if ( ( useBuiltInSplash || useBuiltInSix ) && flipCols === 1 && flipRows === 1 ) {

				flipCols = 4;
				flipRows = 4;

			}

			const useRtShadow = ( this.enableRayQueryShadows === true || s.useRayQuerySunShadow === true ) && tlasSrv > 0 && s.lightingMode !== ParticleLightingMode.UNLIT;
			const enableErosion = s.alphaErosionStrength > 0.001;

			let flags = ( spriteSrv > 0 ? 1 : 0 ) | ( useSix ? 2 : 0 ) | ( mvSrv > 0 ? 4 : 0 ) | ( lutSrv > 0 ? 8 : 0 );
			flags |= ( ( s.orientation & 3 ) << 4 );
			flags |= ( ( s.lightingMode & 3 ) << 6 );
			if ( usePackedSplashMask ) flags |= 256;
			if ( useRtShadow ) flags |= 512;
			if ( enableErosion ) flags |= 1024;

			this._sourcesU32[ o + 0 ] = s.kind >>> 0;
			this._sourcesU32[ o + 1 ] = safeDescriptorIndex( dev, pBuf, 'srv' );
			this._sourcesU32[ o + 2 ] = aBuf ? safeDescriptorIndex( dev, aBuf, 'srv' ) : 0;
			this._sourcesU32[ o + 3 ] = cBuf ? safeDescriptorIndex( dev, cBuf, 'srv' ) : 0;
			this._sourcesU32[ o + 4 ] = spriteSrv;
			this._sourcesU32[ o + 5 ] = sixPosSrv;
			this._sourcesU32[ o + 6 ] = sixNegSrv;
			this._sourcesU32[ o + 7 ] = mvSrv;
			this._sourcesU32[ o + 8 ] = lutSrv;
			this._sourcesU32[ o + 9 ] = flipCols >>> 0;
			this._sourcesU32[ o + 10 ] = flipRows >>> 0;
			this._sourcesU32[ o + 11 ] = flags >>> 0;
			this._sourcesU32[ o + 12 ] = auxBuf?.handle ? safeDescriptorIndex( dev, auxBuf, 'srv' ) : 0;
			this._sourcesU32[ o + 13 ] = useRtShadow ? tlasSrv : 0;
			this._sourcesU32[ o + 14 ] = 0;
			this._sourcesU32[ o + 15 ] = 0;

			this._sourcesF32[ o + 16 ] = s.colorStart[ 0 ];
			this._sourcesF32[ o + 17 ] = s.colorStart[ 1 ];
			this._sourcesF32[ o + 18 ] = s.colorStart[ 2 ];
			this._sourcesF32[ o + 19 ] = s.opacity;
			this._sourcesF32[ o + 20 ] = s.colorEnd[ 0 ];
			this._sourcesF32[ o + 21 ] = s.colorEnd[ 1 ];
			this._sourcesF32[ o + 22 ] = s.colorEnd[ 2 ];
			this._sourcesF32[ o + 23 ] = this.blendMode === ParticleBlendMode.ADDITIVE ? 1.0 : s.additiveWeight;
			this._sourcesF32[ o + 24 ] = s.emissiveScale;
			this._sourcesF32[ o + 25 ] = s.sizeScale;
			this._sourcesF32[ o + 26 ] = s.velocityStretchScale;
			this._sourcesF32[ o + 27 ] = s.softFadeDistance;
			this._sourcesF32[ o + 28 ] = s.phaseG;
			this._sourcesF32[ o + 29 ] = s.motionVectorStrength;
			this._sourcesF32[ o + 30 ] = s.lightingIntensity;
			this._sourcesF32[ o + 31 ] = maxCnt;
			this._sourcesF32[ o + 32 ] = s.ambientScale;
			this._sourcesF32[ o + 33 ] = s.flipbookSpeed;
			this._sourcesF32[ o + 34 ] = s.minScreenRadiusPx;
			this._sourcesF32[ o + 35 ] = s.maxScreenRadiusPx;
			this._sourcesF32[ o + 36 ] = s.alphaErosionStrength;
			this._sourcesF32[ o + 37 ] = s.erosionSoftness;
			this._sourcesF32[ o + 38 ] = s.uvFlowStrength;
			this._sourcesF32[ o + 39 ] = s.shadowStrength;

		}

		dev.writeBuffer( this._buffers.sourcesBuf, 0, new Uint32Array( this._sourcesBufRaw, 0, activeSources.length * SOURCE_STRIDE_U32 ) );

		const frameSrv = safeDescriptorIndex( dev, this._buffers.frameBuf, 'srv' );
		const sourcesSrv = safeDescriptorIndex( dev, this._buffers.sourcesBuf, 'srv' );
		const keysAUav = safeDescriptorIndex( dev, this._buffers.sortKeysA, 'uav' );
		const valsAUav = safeDescriptorIndex( dev, this._buffers.sortValsA, 'uav' );
		const passCounterUav = safeDescriptorIndex( dev, this._buffers.passCounter, 'uav' );
		const passCounterSrv = safeDescriptorIndex( dev, this._buffers.passCounter, 'srv' );
		const drawArgsUav = safeDescriptorIndex( dev, this._buffers.drawArgs, 'uav' );
		const sceneDepthSrv = sceneDepth?.handle ? safeDescriptorIndex( dev, sceneDepth, 'srv' ) : 0;
		const lightsSrv = Number( frame?.lights?.srvIndex ?? 0 );
		const lightCount = Number( frame?.lights?.count ?? 0 );
		const useHalf = this.halfResolution === true && Boolean( sceneDepth?.handle );
		const halfTargets = useHalf ? this._ensureHalfTargets( width, height ) : null;
		const renderW = useHalf ? halfTargets.halfW : width;
		const renderH = useHalf ? halfTargets.halfH : height;
		const passFlags = ( reversedZ ? 1 : 0 ) | ( useHalf ? 2 : 0 );

		// 1. Clear pass visible counter
		encoder.barrier( sourceReadBarriers );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.clearCounter,
			workgroups: [ 1, 1, 1 ],
			constants: [
				frameSrv, sourcesSrv, keysAUav, valsAUav,
				passCounterUav, drawArgsUav, 0, this.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, 0, 0,
				0, 0, width, height,
			],
			explicitSync: true,
		} );

		// 2. Frustum cull + build quantized 16-bit view-Z keys across all attached sources
		// Uses full-indirect ExecuteIndirect (offset 48 = ceil(aliveNext/64)) for GpuParticleSolver sources!
		encoder.barrier( [ { kind: BarrierKind.UAV, buffer: this._buffers.passCounter } ] );
		for ( let i = 0; i < activeSources.length; i ++ ) {

			const s = activeSources[ i ];
			const maxCnt = this._sourcesF32[ i * SOURCE_STRIDE_U32 + 31 ];
			if ( maxCnt <= 0 ) continue;
			const cullConstants = [
				frameSrv, sourcesSrv, keysAUav, valsAUav,
				passCounterUav, drawArgsUav, i, this.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, 0, 0,
				0, 0, width, height,
			];
			if ( s.solver?.indirectArgsBuffer?.handle ) {

				encoder.executeIndirect( {
					kind: 'compute',
					pipeline: this._pipelines.buildSortKeys,
					argsBuffer: s.solver.indirectArgsBuffer,
					argsOffsetBytes: 48,
					maxCommandCount: 1,
					constants: cullConstants,
					explicitSync: true,
				} );

			} else {

				encoder.dispatchCompute( {
					pipeline: this._pipelines.buildSortKeys,
					workgroups: [ Math.ceil( maxCnt / 64 ), 1, 1 ],
					constants: cullConstants,
					explicitSync: true,
				} );

			}

		}

		// 3. Clamp visible count & write Mesh Shader ExecuteIndirect arguments
		encoder.barrier( [
			{ kind: BarrierKind.UAV, buffer: this._buffers.passCounter },
			{ kind: BarrierKind.UAV, buffer: this._buffers.sortKeysA },
			{ kind: BarrierKind.UAV, buffer: this._buffers.sortValsA },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.drawArgs, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.buildDrawArgs,
			workgroups: [ 1, 1, 1 ],
			constants: [
				frameSrv, sourcesSrv, keysAUav, valsAUav,
				passCounterUav, drawArgsUav, activeSources.length, this.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, 0, 0,
				0, 0, width, height,
			],
			explicitSync: true,
		} );

		// 4. Optional 2-pass 8-bit DeviceRadixSort (16-bit quantized view-Z back-to-front)
		let finalValsBuf = this._buffers.sortValsA;
		if ( this.enableSort && this.blendMode !== ParticleBlendMode.ADDITIVE && this.radixSort?.compiled ) {

			const sorted = this.radixSort.sort( encoder, {
				keysA: this._buffers.sortKeysA,
				keysB: this._buffers.sortKeysB,
				valuesA: this._buffers.sortValsA,
				valuesB: this._buffers.sortValsB,
				countBuffer: this._buffers.passCounter,
				countOffsetBytes: 0,
				bitCount: 16,
				descending: false,
			} );
			finalValsBuf = sorted.valuesBuffer || this._buffers.sortValsA;

		}

		// 5. Optional Half-Res Depth Downsample
		let halfDepthSrv = 0;
		if ( useHalf ) {

			const halfDepthUav = safeDescriptorIndex( dev, halfTargets.halfDepth, 'uav' );
			halfDepthSrv = safeDescriptorIndex( dev, halfTargets.halfDepth, 'srv' );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.downsampleDepth,
				workgroups: [ Math.ceil( renderW / 8 ), Math.ceil( renderH / 8 ), 1 ],
				constants: [
					frameSrv, sourcesSrv, 0, 0,
					passCounterSrv, 0, activeSources.length, this.maxTotalParticles,
					sceneDepthSrv, lightsSrv, lightCount, passFlags,
					renderW, renderH, halfDepthUav, 0,
					0, 0, width, height,
				],
				explicitSync: true,
			} );

		}

		// 6. Unified ExecuteIndirect ms_6_6 Mesh Shader Draw
		const renderTarget = useHalf ? halfTargets.halfColor : inputColor;
		const meshBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.passCounter, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: finalValsBuf, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.drawArgs, state: ResourceState.INDIRECT_ARGUMENT },
			{ kind: BarrierKind.TRANSITION, texture: renderTarget, state: ResourceState.RENDER_TARGET },
		];
		if ( useHalf ) {

			meshBarriers.push( { kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.SHADER_READ_PIXEL } );

		} else if ( sceneDepth?.handle ) {

			meshBarriers.push( { kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_PIXEL } );

		}

		encoder.barrier( meshBarriers );
		encoder.beginRenderPass( {
			colors: [ {
				texture: renderTarget,
				loadOp: useHalf ? 'clear' : 'load',
				clear: [ 0, 0, 0, 0 ],
			} ],
			depth: null,
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width: renderW, height: renderH } );
		const meshPso = this.blendMode === ParticleBlendMode.ADDITIVE
			? this._pipelines.meshAdditive : this._pipelines.meshAlpha;
		encoder.executeIndirect( {
			kind: 'mesh',
			pipeline: meshPso,
			argsBuffer: this._buffers.drawArgs,
			maxCommandCount: 1,
			constants: [
				frameSrv, sourcesSrv, 0, safeDescriptorIndex( dev, finalValsBuf, 'srv' ),
				passCounterSrv, 0, activeSources.length, this.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, halfDepthSrv, 0,
				0, 0, width, height,
			],
			explicitSync: true,
		} );
		encoder.endRenderPass();

		// 7. Half-Resolution Depth-Aware Bilateral Upsample Composite onto outputColor
		if ( useHalf ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfColor, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: halfTargets.outputColor, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.bilateralUpsample,
				workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
				constants: [
					frameSrv, sourcesSrv, 0, 0,
					passCounterSrv, 0, activeSources.length, this.maxTotalParticles,
					sceneDepthSrv, lightsSrv, lightCount, passFlags,
					renderW, renderH, halfDepthSrv, safeDescriptorIndex( dev, halfTargets.halfColor, 'srv' ),
					safeDescriptorIndex( dev, inputColor, 'srv' ), safeDescriptorIndex( dev, halfTargets.outputColor, 'uav' ),
					width, height,
				],
				explicitSync: true,
			} );
			state.colorTarget = halfTargets.outputColor;

		}

		return this;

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
