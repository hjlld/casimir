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
	generateProceduralOceanFoamBytes,
	retireGpuResource,
	safeDescriptorIndex,
} from '../common/FluidResourceUtils.mjs';
import {
	OCEAN_CLIPMAP_AS_HLSL,
	OCEAN_CLIPMAP_MS_HLSL,
	OCEAN_SNAPSHOT_COPY_HLSL,
	OCEAN_SURFACE_PS_HLSL,
} from './OceanMeshShaders.mjs';

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();

function resolveEnvInfo( scene, renderer ) {

	const env = scene?.environment || null;
	if ( ! env ) return { srv: 0, isCube: false, intensity: 1.0 };
	const srv = renderer?._textureIndex?.( env ) ?? env.bindlessSrvIndex ?? 0;
	const isCube = env.isCubeTexture === true || env.mapping === 301 || env.mapping === 302 || env.mapping === 303;
	const intensity = typeof scene?.environmentIntensity === 'number' ? scene.environmentIntensity : 1.0;
	return { srv: Number( srv ) || 0, isCube, intensity };

}

/**
 * Independent, pluggable RenderGraph pass rendering an adaptive D3D12 `AS+MS` Mesh Shader ocean
 * surface from any `OceanFftSolver` and/or `LocalWaveSolver`.
 *
 * Non-invasive RenderGraph contract:
 * - Declares `needsGBuffer = true` & `needsDepthOnly = true` (zero unnecessary 4-RT MRT cost when DXR/DLSS are off).
 * - Exposes dynamic `isRayTracingPass` (`enableDxrReflections === true`) so TLAS is built and shared ONLY on opt-in.
 * - Chains cleanly on `context.renderState.colorTarget` and respects Reversed-Z + VirtualGeometry + SkyAtmosphere + DXR.
 */
export class OceanSurfacePass {

	/**
	 * Creates an OceanSurfacePass.
	 * @param {import('./OceanSurfacePass.d.ts').OceanSurfacePassOptions} [options] - Attached solvers, optical settings, and DXR toggle.
	 */
	constructor( options = {} ) {

		this.type = 'OceanSurfacePass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'OpaqueForwardPass' ];

		this.fftSolver = options.fftSolver || null;
		this.localWaveSolver = options.localWaveSolver || null;
		this.surface = options.surface || null;
		this.stepSolvers = options.stepSolvers !== false;

		this.seaLevel = Number( options.seaLevel ?? 0.0 );
		this.basePatchSize = Math.max( 0.5, Number( options.basePatchSize ?? 4.0 ) );
		this.ringCount = Math.max( 2, Math.min( 10, Math.trunc( Number( options.ringCount ?? 8 ) ) ) );
		this.maxWaveHeight = Math.max( 1.0, Number( options.maxWaveHeight ?? 8.0 ) );

		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.55, 0.7 ];
		this.sunColor = Array.isArray( options.sunColor ) ? options.sunColor.slice( 0, 3 ) : [ 1.0, 0.96, 0.88 ];
		this.sunIntensity = Number( options.sunIntensity ?? 4.5 );
		this.sunAngularRadius = Number( options.sunAngularRadius ?? 0.012 );

		this.absorption = Array.isArray( options.absorption ) ? options.absorption.slice( 0, 3 ) : [ 0.38, 0.10, 0.045 ];
		this.waterBodyReflectance = Array.isArray( options.waterBodyReflectance ) ? options.waterBodyReflectance.slice( 0, 3 ) : [ 0.008, 0.032, 0.052 ];
		this.waterCrestTransmittance = Array.isArray( options.waterCrestTransmittance ) ? options.waterCrestTransmittance.slice( 0, 3 ) : [ 0.04, 0.32, 0.36 ];
		this.subsurfaceStrength = Number( options.subsurfaceStrength ?? 0.65 );
		this.shorelineFoamDistance = Number( options.shorelineFoamDistance ?? 1.4 );
		this.refractionScale = Number( options.refractionScale ?? 0.035 );
		this.ior = Number( options.ior ?? 1.333 );

		// Layer 2 Opt-in DXR reflections (defaults to false for Layer 1 purity & zero TLAS overhead)
		this.enableDxrReflections = options.enableDxrReflections === true;
		this.dxrMaxDistance = Number( options.dxrMaxDistance ?? 180.0 );
		// Optional developer-supplied ocean foam texture (Three.js Texture / DataTexture or native TextureResource)
		this.foamTexture = options.foamTexture || null;

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipeline = null;
		this._copyPipeline = null;
		this._shaders = [];
		this._frameBuf = null;
		this._frameF32 = new Float32Array( 24 * 4 );
		this._outputTex = null;
		this._depthSnapshotTex = null;
		this._defaultFoamTex = null;
		this._width = 0;
		this._height = 0;
		this._prevViewProj = new Matrix4();
		this._hasPrevViewProj = false;
		this._disposed = false;

	}

	/**
	 * Dynamic TLAS request flag read by `NativeRenderer`: builds/shares TLAS only when DXR water reflections are enabled.
	 * @type {boolean}
	 */
	get isRayTracingPass() {

		return this.enableDxrReflections === true;

	}

	/**
	 * Total number of clipmap patches dispatched to `ASMain` (`64 + (ringCount - 1) * 48`).
	 * @type {number}
	 */
	get patchCount() {

		return 64 + Math.max( 0, this.ringCount - 1 ) * 48;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph without hijacking existing passes.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target NativeRenderer.
	 * @param {Record<string, unknown>} [options] - Insertion options.
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) {

			throw new TypeError( 'OceanSurfacePass.attach requires a NativeRenderer' );

		}

		this.renderer = renderer;
		this.device = renderer.device;
		if ( Array.isArray( options.dependencies ) ) this.dependencies = options.dependencies.slice();

		if ( ! this._registered ) {

			const targetRef = options.before || 'TransparentForwardPass';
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
	 * Compiles the AS+MS+PS mesh pipeline and any attached solvers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;

		if ( this.fftSolver && ! this.fftSolver.compiled ) await this.fftSolver.compile( device );
		if ( this.localWaveSolver && ! this.localWaveSolver.compiled ) await this.localWaveSolver.compile( device );

		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const makeShader = async ( label, source, stage, entryPoint, target ) => {

			const sh = device.createShaderModule( { source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3, label } );
			await waitShaderDiagnostic( device, sh, label );
			this._shaders.push( sh );
			return sh;

		};

		const copyCs = await makeShader( 'OceanSnapshotCopyCS', OCEAN_SNAPSHOT_COPY_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		this._copyPipeline = device.createComputePipeline( {
			shader: copyCs,
			bindless: true,
			label: 'OceanSnapshotCopyPSO',
		} );
		const as = await makeShader( 'OceanClipmapAS', OCEAN_CLIPMAP_AS_HLSL, 'amplification', 'ASMain', 'as_6_6' );
		const ms = await makeShader( 'OceanClipmapMS', OCEAN_CLIPMAP_MS_HLSL, 'mesh', 'MSMain', 'ms_6_6' );
		const ps = await makeShader( 'OceanSurfacePS', OCEAN_SURFACE_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );

		const reversedZ = this.renderer?.reversedDepthBuffer !== false;
		this._pipeline = device.createMeshPipeline( {
			asShader: as,
			meshShader: ms,
			pixelShader: ps,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.D32_FLOAT,
			depthTest: true,
			depthWrite: true,
			depthCompare: reversedZ ? 'greater-equal' : 'less-equal',
			blendMode: 'replace',
			cullMode: 'none',
			label: 'OceanClipmapMeshPSO',
		} );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'OceanSurfaceFrameData',
		} );

		this.compiled = true;
		return this;

	}

	/**
	 * Replaces the ocean foam detail texture at runtime (pass `null` to restore the default procedural fallback).
	 * Ownership stays with the caller; user-supplied textures are never disposed by this pass.
	 * @param {import('../../../index.d.ts').Texture | import('@casimir-gpu/gpu').TextureResource | null} texture - Foam texture or null.
	 * @returns {this}
	 */
	setFoamTexture( texture ) {

		this.foamTexture = texture || null;
		return this;

	}

	_resolveFoamTextureSrv( renderer ) {

		const userTex = this.foamTexture;
		if ( userTex ) {

			if ( userTex.handle ) return safeDescriptorIndex( this.device, userTex, 'srv' );
			const idx = renderer?._textureIndex?.( userTex ) ?? userTex.bindlessSrvIndex ?? 0;
			if ( Number( idx ) > 0 ) return Number( idx );
			const ensured = renderer?._resourceCache?.ensureTexture?.( userTex );
			if ( ensured?.handle ) return safeDescriptorIndex( this.device, ensured, 'srv' );

		}

		if ( ! this._defaultFoamTex?.handle && this.device?.isNative ) {

			const size = 256;
			const tex = this.device.createTexture( {
				width: size,
				height: size,
				format: GpuTextureFormat.RGBA8_UNORM,
				usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST,
				bindless: true,
				label: 'OceanDefaultFoamDetail256',
			} );
			if ( tex?.handle ) {

				this.device.writeTexture( tex, { mipLevel: 0, width: size, height: size, bytesPerRow: size * 4 }, generateProceduralOceanFoamBytes( size ) );
				this._defaultFoamTex = tex;

			}

		}

		return this._defaultFoamTex?.handle ? safeDescriptorIndex( this.device, this._defaultFoamTex, 'srv' ) : 0;

	}

	_ensureOutput( width, height ) {

		if ( this._outputTex?.handle && this._depthSnapshotTex?.handle && this._width === width && this._height === height ) {

			return { outTex: this._outputTex, depthSnap: this._depthSnapshotTex };

		}

		retireGpuResource( this.device, this.renderer, this._outputTex );
		retireGpuResource( this.device, this.renderer, this._depthSnapshotTex );
		this._width = width;
		this._height = height;
		this._outputTex = this.device.createTexture( {
			width,
			height,
			format: GpuTextureFormat.RGBA16_FLOAT,
			usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST,
			bindless: true,
			label: `OceanSurfaceColor ${width}x${height}`,
		} );
		this._depthSnapshotTex = this.device.createTexture( {
			width,
			height,
			format: GpuTextureFormat.R32_FLOAT,
			usage: TextureUsage.SAMPLED | TextureUsage.STORAGE,
			bindless: true,
			label: `OceanDepthSnapshot ${width}x${height}`,
		} );
		return { outTex: this._outputTex, depthSnap: this._depthSnapshotTex };

	}

	/**
	 * Records optional solver step and adaptive mesh-shader ocean rendering into the RenderGraph.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph frame context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || ! this._pipeline?.handle ) {

			return this;

		}

		const dt = Number( context.renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );
		if ( this.stepSolvers ) {

			this.fftSolver?.step?.( encoder, dt );
			this.localWaveSolver?.step?.( encoder, dt );

		}

		const state = context.renderState;
		const inputColor = state?.colorTarget;
		const gBuffer = context.gBuffer || state?.gBuffer;
		const depthTex = context.depthTarget || gBuffer?.depth;
		if ( ! inputColor?.handle || ! depthTex?.handle ) return this;

		const width = inputColor.width || context.viewport?.width || 1;
		const height = inputColor.height || context.viewport?.height || 1;
		const { outTex, depthSnap } = this._ensureOutput( width, height );
		const camera = context.camera;
		const reversedZ = ( context.renderer || this.renderer )?.reversedDepthBuffer !== false;

		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			const jitter = state?.jitter || [ 0, 0 ];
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

		}

		if ( ! this._hasPrevViewProj ) {

			this._prevViewProj.copy( _viewProj );
			this._hasPrevViewProj = true;

		}

		const surf = this.surface;
		const seaLevel = Number( surf?.seaLevel ?? this.seaLevel );
		const sunDir = surf?.sunDirection || this.sunDirection;
		const sunColor = surf?.sunColor || this.sunColor;
		const abs = surf?.absorption || this.absorption;
		const bodyRefl = surf?.waterBodyReflectance || this.waterBodyReflectance;
		const crestTrans = surf?.waterCrestTransmittance || this.waterCrestTransmittance;
		const env = resolveEnvInfo( context.scene, context.renderer || this.renderer );
		const scales = this.fftSolver?.cascadeScales || [ 250, 50, 10, 2 ];

		const f = this._frameF32;
		f.set( _viewProj.elements, 0 );
		f.set( _invViewProj.elements, 16 );
		f.set( this._prevViewProj.elements, 32 );
		f[ 48 ] = _camPos.x; f[ 49 ] = _camPos.y; f[ 50 ] = _camPos.z; f[ 51 ] = seaLevel;
		f[ 52 ] = Number( sunDir[ 0 ] ) || 0.45; f[ 53 ] = Number( sunDir[ 1 ] ) || 0.55; f[ 54 ] = Number( sunDir[ 2 ] ) || 0.7;
		f[ 55 ] = Number( surf?.sunIntensity ?? this.sunIntensity );
		f[ 56 ] = Number( sunColor[ 0 ] ) || 1; f[ 57 ] = Number( sunColor[ 1 ] ) || 0.96; f[ 58 ] = Number( sunColor[ 2 ] ) || 0.88;
		f[ 59 ] = env.intensity;
		f[ 60 ] = scales[ 0 ]; f[ 61 ] = scales[ 1 ]; f[ 62 ] = scales[ 2 ]; f[ 63 ] = scales[ 3 ];
		f[ 64 ] = this.localWaveSolver?.centerX ?? 0;
		f[ 65 ] = this.localWaveSolver?.centerZ ?? 0;
		f[ 66 ] = this.localWaveSolver ? ( 1.0 / Math.max( 0.1, this.localWaveSolver.domainSize ) ) : 0;
		f[ 67 ] = this.maxWaveHeight;
		f[ 68 ] = Number( abs[ 0 ] ) || 0.38; f[ 69 ] = Number( abs[ 1 ] ) || 0.1; f[ 70 ] = Number( abs[ 2 ] ) || 0.045;
		f[ 71 ] = Number( surf?.ior ?? this.ior );
		f[ 72 ] = Number( bodyRefl[ 0 ] ) || 0.008; f[ 73 ] = Number( bodyRefl[ 1 ] ) || 0.032; f[ 74 ] = Number( bodyRefl[ 2 ] ) || 0.052;
		f[ 75 ] = Number( surf?.subsurfaceStrength ?? this.subsurfaceStrength );
		f[ 76 ] = Number( crestTrans[ 0 ] ) || 0.04; f[ 77 ] = Number( crestTrans[ 1 ] ) || 0.32; f[ 78 ] = Number( crestTrans[ 2 ] ) || 0.36;
		f[ 79 ] = Number( surf?.shorelineFoamDistance ?? this.shorelineFoamDistance );
		f[ 80 ] = this.fftSolver?.foamThreshold ?? 0.48;
		f[ 81 ] = 0.3;
		f[ 82 ] = this.basePatchSize;
		f[ 83 ] = Number( state?.jitter?.[ 0 ] ) || 0;
		f[ 84 ] = Number( state?.jitter?.[ 1 ] ) || 0;
		f[ 85 ] = 0; f[ 86 ] = 0;
		f[ 87 ] = this.fftSolver?.elapsedTime ?? 0;
		f[ 88 ] = _camPos.x; f[ 89 ] = _camPos.z;
		f[ 90 ] = this.sunAngularRadius;
		f[ 91 ] = Number( surf?.refractionScale ?? this.refractionScale );
		f[ 92 ] = this.dxrMaxDistance;
		f[ 93 ] = 0; f[ 94 ] = 0.03; f[ 95 ] = 1.0 / this.ior;

		this.device.writeBuffer( this._frameBuf, 0, f );

		const tlas = this.enableDxrReflections ? ( context.renderer || this.renderer )?.gBufferPipeline?.tlas : null;
		const tlasSrv = tlas?.handle ? safeDescriptorIndex( this.device, tlas, 'srv' ) : 0;
		const mvTex = gBuffer?.motionVectors?.handle ? gBuffer.motionVectors : null;
		const mvUav = mvTex ? safeDescriptorIndex( this.device, mvTex, 'uav' ) : 0;

		const hasFft = Boolean( this.fftSolver?.displacementTexture?.handle && this.fftSolver?.gradientFoamTexture?.handle );
		const hasLocal = Boolean( this.localWaveSolver?.stateTexture?.handle && this.localWaveSolver?.gradientTexture?.handle );
		const foamDetailSrv = this._resolveFoamTextureSrv( context.renderer || this.renderer );
		const flags =
			( hasFft ? 1 : 0 ) |
			( hasLocal ? 2 : 0 ) |
			( env.isCube && env.srv > 0 ? 4 : 0 ) |
			( this.enableDxrReflections && tlasSrv > 0 ? 8 : 0 ) |
			( reversedZ ? 16 : 0 ) |
			( mvUav > 0 ? 32 : 0 ) |
			( foamDetailSrv > 0 ? 64 : 0 );

		// 1. Snapshot upstream scene color & depth (zero D3D12 RTV/DSV vs SRV read/write hazard)
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: depthTex, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, texture: depthSnap, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._copyPipeline,
			workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
			constants: [
				width,
				height,
				safeDescriptorIndex( this.device, inputColor, 'srv' ),
				safeDescriptorIndex( this.device, depthTex, 'srv' ),
				safeDescriptorIndex( this.device, outTex, 'uav' ),
				safeDescriptorIndex( this.device, depthSnap, 'uav' ),
				0,
				0,
			],
			explicitSync: true,
		} );

		// 2. Render AS+MS ocean onto outTex (RTV) + depthTex (DSV), reading inputColor & depthSnap as SRVs
		const preRenderBarriers = [
			{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.RENDER_TARGET },
			{ kind: BarrierKind.TRANSITION, texture: depthSnap, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: depthTex, state: ResourceState.DEPTH_WRITE },
		];
		if ( mvTex ) preRenderBarriers.push( { kind: BarrierKind.TRANSITION, texture: mvTex, state: ResourceState.UNORDERED_ACCESS } );
		encoder.barrier( preRenderBarriers );

		encoder.beginRenderPass( {
			colors: [ { texture: outTex, loadOp: 'load' } ],
			depth: { texture: depthTex, loadOp: 'load' },
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );

		const constants = [
			safeDescriptorIndex( this.device, this._frameBuf, 'srv' ),
			hasFft ? safeDescriptorIndex( this.device, this.fftSolver.displacementTexture, 'srv' ) : 0,
			hasFft ? safeDescriptorIndex( this.device, this.fftSolver.gradientFoamTexture, 'srv' ) : 0,
			hasFft ? safeDescriptorIndex( this.device, this.fftSolver.momentsTexture, 'srv' ) : 0,
			hasLocal ? safeDescriptorIndex( this.device, this.localWaveSolver.stateTexture, 'srv' ) : 0,
			hasLocal ? safeDescriptorIndex( this.device, this.localWaveSolver.gradientTexture, 'srv' ) : 0,
			safeDescriptorIndex( this.device, inputColor, 'srv' ),
			safeDescriptorIndex( this.device, depthSnap, 'srv' ),
			env.srv,
			tlasSrv,
			mvUav,
			flags,
			width,
			height,
			this.patchCount,
			this.ringCount,
			foamDetailSrv,
			0,
			0,
			0,
		];

		encoder.dispatchMesh( {
			pipeline: this._pipeline,
			workgroups: [ Math.ceil( this.patchCount / 32 ), 1, 1 ],
			constants,
			explicitSync: true,
		} );
		encoder.endRenderPass();

		const postBarriers = [
			{ kind: BarrierKind.TRANSITION, texture: outTex, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, texture: depthTex, state: ResourceState.SHADER_READ_ALL },
		];
		if ( mvTex ) postBarriers.push( { kind: BarrierKind.TRANSITION, texture: mvTex, state: ResourceState.SHADER_READ_ALL } );
		encoder.barrier( postBarriers );

		state.colorTarget = outTex;
		this._prevViewProj.copy( _viewProj );
		return this;

	}

	/**
	 * Safely retires GPU resources owned by this pass (does not dispose external solvers).
	 * @returns {void}
	 */
	dispose() {

		this._disposed = true;
		this.compiled = false;
		retireGpuResource( this.device, this.renderer, this._outputTex );
		retireGpuResource( this.device, this.renderer, this._depthSnapshotTex );
		retireGpuResource( this.device, this.renderer, this._defaultFoamTex );
		retireGpuResource( this.device, this.renderer, this._frameBuf );
		retireGpuResource( this.device, this.renderer, this._pipeline );
		retireGpuResource( this.device, this.renderer, this._copyPipeline );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		this._outputTex = null;
		this._depthSnapshotTex = null;
		this._defaultFoamTex = null;
		this._frameBuf = null;
		this._pipeline = null;
		this._copyPipeline = null;
		this._shaders = [];
		this.device = null;

	}

}
