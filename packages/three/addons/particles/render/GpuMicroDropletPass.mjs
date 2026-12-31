import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
} from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { ParticleSourceKind } from '../common/ParticleConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';
import { MICRO_DROPLET_MS_HLSL, MICRO_DROPLET_PS_HLSL } from './GpuMicroDropletShaders.mjs';

const MAX_DROPLET_SOURCES = 16;
const FRAME_FLOAT4S_PER_SOURCE = 19;
const FRAME_FLOATS_PER_SOURCE = FRAME_FLOAT4S_PER_SOURCE * 4;

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();
const _camRight = new Vector3();
const _camUp = new Vector3();

/**
 * Full-resolution native D3D12 `ms_6_6` Micro-Droplet & Spark RenderGraph Pass.
 *
 * Designed specifically for razor-sharp, screen-clamped (`1.2-4.5px`) sparkling water beads,
 * sea spray droplets, and incandescent micro-sparks that must NOT be blurred through a
 * half-resolution mist buffer. Consumes zero-copy `PbfLiquidSolver.whitewaterBuffer` AND
 * `GpuParticleSolver` pools via direct `ExecuteIndirect` (zero sorting needed).
 */
export class GpuMicroDropletPass {

	/**
	 * Creates a GpuMicroDropletPass.
	 * @param {import('./GpuMicroDropletPass.d.ts').GpuMicroDropletPassOptions} [options] - Droplet pass options.
	 */
	constructor( options = {} ) {

		this.type = 'GpuMicroDropletPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];

		this.stepSolvers = options.stepSolvers === true;
		this.enableRayQueryShadows = options.enableRayQueryShadows === true;
		this.sources = [];
		if ( Array.isArray( options.sources ) ) {

			for ( const entry of options.sources ) {

				if ( entry?.solver || entry?.buffer || entry?.getBuffer ) this.addSource( entry.solver || entry, entry );

			}

		}

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( MAX_DROPLET_SOURCES * FRAME_FLOATS_PER_SOURCE );
		this._extCountU32 = new Uint32Array( MAX_DROPLET_SOURCES );
		this._disposed = false;

	}

	/**
	 * Dynamically reports whether this pass requires the shared renderer TLAS this frame.
	 * Defaults to `false` to preserve lightweight `depth-only` mode when RT shadows are off.
	 * @type {boolean}
	 */
	get isRayTracingPass() {

		if ( this.enableRayQueryShadows === true ) return true;
		for ( const s of this.sources ) {

			if ( s.enabled && ( s.useRayQuerySunShadow === true || s.solver?.rayQueryCollisionEnabled === true ) ) return true;

		}

		return false;

	}

	/**
	 * Attaches a `GpuParticleSolver` OR an external zero-copy whitewater descriptor (`createPbfWhitewaterParticleSource`).
	 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver | import('./GpuParticlePass.d.ts').ExternalParticleSource} source - Droplet source.
	 * @param {import('./GpuMicroDropletPass.d.ts').MicroDropletSourceOptions} [options={}] - Rendering options.
	 * @returns {import('./GpuMicroDropletPass.d.ts').MicroDropletSourceEntry} Registered mutable entry.
	 */
	addSource( source, options = {} ) {

		if ( ! source ) throw new TypeError( 'GpuMicroDropletPass.addSource requires a solver or external source' );
		const isSolver = typeof source.step === 'function' && 'maxParticles' in source;
		const entry = {
			enabled: options.enabled !== false,
			kind: isSolver ? ParticleSourceKind.SOLVER_64B : Number( source.kind ?? ParticleSourceKind.PBF_WHITEWATER_32B ),
			solver: isSolver ? source : null,
			external: isSolver ? null : source,
			mode: options.mode === 'spark' ? 'spark' : 'water',
			colorStart: Array.isArray( options.colorStart ) ? options.colorStart.slice( 0, 3 ) : [ 0.94, 0.98, 1.0 ],
			colorEnd: Array.isArray( options.colorEnd ) ? options.colorEnd.slice( 0, 3 ) : [ 0.78, 0.91, 0.98 ],
			opacity: Number( options.opacity ?? 0.88 ),
			sizeScale: Number( options.sizeScale ?? 1.0 ),
			minRadiusPx: Number( options.minRadiusPx ?? 1.2 ),
			maxRadiusPx: Number( options.maxRadiusPx ?? 4.2 ),
			stretchScale: Number( options.stretchScale ?? 0.16 ),
			emissiveScale: Number( options.emissiveScale ?? ( options.mode === 'spark' ? 4.5 : 0.0 ) ),
			additiveWeight: Number( options.additiveWeight ?? ( options.mode === 'spark' ? 0.95 : 0.0 ) ),
			specGlintScale: Number( options.specGlintScale ?? 1.4 ),
			useRayQuerySunShadow: options.useRayQuerySunShadow === true,
			shadowStrength: Number( options.shadowStrength ?? 0.72 ),
		};
		this.sources.push( entry );
		return entry;

	}

	/**
	 * Detaches a previously registered source without disposing user resources.
	 * @param {unknown} target - Solver, external source, or entry.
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

			throw new TypeError( 'GpuMicroDropletPass.attach requires a NativeRenderer' );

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
	 * Compiles the full-resolution micro-droplet Mesh Shader pipeline.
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

		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const ms = device.createShaderModule( {
			source: MICRO_DROPLET_MS_HLSL,
			stage: 'mesh',
			entryPoint: 'MSMain',
			target: 'ms_6_6',
			hlslVersion: 2021,
			optimizationLevel: 3,
			label: 'MicroDropletMS',
		} );
		await waitShaderDiagnostic( device, ms, 'MicroDropletMS' );
		const ps = device.createShaderModule( {
			source: MICRO_DROPLET_PS_HLSL,
			stage: 'fragment',
			entryPoint: 'PSMain',
			target: 'ps_6_6',
			hlslVersion: 2021,
			optimizationLevel: 3,
			label: 'MicroDropletPS',
		} );
		await waitShaderDiagnostic( device, ps, 'MicroDropletPS' );
		this._shaders.push( ms, ps );

		this._pipelines.meshAlpha = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: ps,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'alpha',
			cullMode: 'none',
			label: 'MicroDropletAlphaPSO',
		} );
		await waitNextFrame( device );

		this._buffers.frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'MicroDropletFrameBuf',
		} );
		this._buffers.extCountBuf = device.createBuffer( {
			sizeBytes: MAX_DROPLET_SOURCES * 4,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 4,
			bindless: true,
			label: 'MicroDropletExtCountBuf',
		} );

		this.compiled = true;
		return this;

	}

	/**
	 * Records full-resolution micro-droplet rendering onto `state.colorTarget`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph frame context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || this.sources.length === 0 ) return this;
		const state = context.renderState;
		const colorTarget = state?.colorTarget;
		const gBuffer = context.gBuffer || state?.gBuffer;
		const sceneDepth = context.depthTarget || gBuffer?.depth;
		if ( ! colorTarget?.handle ) return this;

		const dev = this.device;
		const renderer = context.renderer || this.renderer;
		const width = colorTarget.width || context.viewport?.width || 1;
		const height = colorTarget.height || context.viewport?.height || 1;
		const camera = context.camera;
		const reversedZ = renderer?.reversedDepthBuffer !== false;
		const dt = Number( renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );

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

		const tlas = renderer?.gBufferPipeline?.tlas || renderer?.accelerationStructures?.get?.( context.scene )?.tlas || null;
		const tlasSrv = tlas?.handle ? safeDescriptorIndex( dev, tlas, 'srv' ) : 0;

		if ( this.stepSolvers ) {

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
			for ( const s of this.sources ) {

				if ( s.enabled && s.solver?.compiled ) s.solver.step( encoder, dt, stepCtx );

			}

		}

		const frame = renderer?._currentFrame;
		const ambient = frame?.ambient || [ 0.08, 0.08, 0.1 ];
		const sceneDepthSrv = sceneDepth?.handle ? safeDescriptorIndex( dev, sceneDepth, 'srv' ) : 0;
		const lightsSrv = Number( frame?.lights?.srvIndex ?? 0 );
		const lightCount = Number( frame?.lights?.count ?? 0 );

		const frameSrv = safeDescriptorIndex( dev, this._buffers.frameBuf, 'srv' );
		const extCountSrv = safeDescriptorIndex( dev, this._buffers.extCountBuf, 'srv' );

		const drawItems = [];
		for ( const s of this.sources ) {

			if ( ! s.enabled || drawItems.length >= MAX_DROPLET_SOURCES ) continue;
			const slot = drawItems.length;
			let pBuf = null;
			let aBuf = null;
			let cBuf = null;
			let maxCnt = 0;

			if ( s.solver ) {

				if ( ! s.solver.compiled || ! s.solver.particleBuffer?.handle || ! s.solver.aliveListBuffer?.handle ) continue;
				pBuf = s.solver.particleBuffer;
				aBuf = s.solver.aliveListBuffer;
				cBuf = s.solver.counterBuffer;
				maxCnt = s.solver.maxParticles;

			} else if ( s.external ) {

				pBuf = typeof s.external.getBuffer === 'function' ? s.external.getBuffer() : s.external.buffer;
				maxCnt = Math.max( 0, Math.trunc( Number( typeof s.external.getCount === 'function' ? s.external.getCount() : s.external.maxCount ) ) );
				if ( ! pBuf?.handle || maxCnt <= 0 ) continue;
				this._extCountU32[ slot ] = maxCnt >>> 0;

			} else {

				continue;

			}

			const o = slot * FRAME_FLOATS_PER_SOURCE;
			const f = this._frameF32;
			f.set( _viewProj.elements, o + 0 );
			f.set( _invViewProj.elements, o + 16 );
			if ( camera?.matrixWorldInverse ) f.set( camera.matrixWorldInverse.elements, o + 32 );
			f[ o + 48 ] = _camPos.x; f[ o + 49 ] = _camPos.y; f[ o + 50 ] = _camPos.z; f[ o + 51 ] = Number( camera?.near ?? 0.1 );
			f[ o + 52 ] = _camRight.x; f[ o + 53 ] = _camRight.y; f[ o + 54 ] = _camRight.z; f[ o + 55 ] = s.minRadiusPx;
			f[ o + 56 ] = _camUp.x; f[ o + 57 ] = _camUp.y; f[ o + 58 ] = _camUp.z; f[ o + 59 ] = s.maxRadiusPx;
			f[ o + 60 ] = Number( ambient[ 0 ] ) || 0.08; f[ o + 61 ] = Number( ambient[ 1 ] ) || 0.08; f[ o + 62 ] = Number( ambient[ 2 ] ) || 0.1; f[ o + 63 ] = s.sizeScale;
			f[ o + 64 ] = s.colorStart[ 0 ]; f[ o + 65 ] = s.colorStart[ 1 ]; f[ o + 66 ] = s.colorStart[ 2 ]; f[ o + 67 ] = s.opacity;
			f[ o + 68 ] = s.colorEnd[ 0 ]; f[ o + 69 ] = s.colorEnd[ 1 ]; f[ o + 70 ] = s.colorEnd[ 2 ]; f[ o + 71 ] = s.stretchScale;
			f[ o + 72 ] = s.emissiveScale; f[ o + 73 ] = s.additiveWeight; f[ o + 74 ] = s.specGlintScale; f[ o + 75 ] = s.shadowStrength;

			drawItems.push( { s, slot, pBuf, aBuf, cBuf, maxCnt } );

		}

		if ( drawItems.length === 0 ) return this;
		dev.writeBuffer( this._buffers.frameBuf, 0, this._frameF32.subarray( 0, drawItems.length * FRAME_FLOATS_PER_SOURCE ) );
		dev.writeBuffer( this._buffers.extCountBuf, 0, this._extCountU32.subarray( 0, drawItems.length ) );

		const barriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.frameBuf, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.extCountBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: colorTarget, state: ResourceState.RENDER_TARGET },
		];
		if ( sceneDepth?.handle ) barriers.push( { kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_PIXEL } );
		for ( const item of drawItems ) {

			barriers.push( { kind: BarrierKind.TRANSITION, buffer: item.pBuf, state: ResourceState.SHADER_READ_ALL } );
			if ( item.s.solver ) {

				barriers.push(
					{ kind: BarrierKind.TRANSITION, buffer: item.aBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: item.cBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: item.s.solver.indirectArgsBuffer, state: ResourceState.INDIRECT_ARGUMENT },
				);

			}

		}

		encoder.barrier( barriers );
		encoder.beginRenderPass( {
			colors: [ { texture: colorTarget, loadOp: 'load' } ],
			depth: null,
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );

		for ( const item of drawItems ) {

			const { s, slot, pBuf, aBuf, cBuf, maxCnt } = item;
			const isPbfWw = ! s.solver;
			const useRtShadow = ( this.enableRayQueryShadows === true || s.useRayQuerySunShadow === true ) && tlasSrv > 0;
			const modeFlags = ( isPbfWw ? 1 : 0 ) | ( reversedZ ? 2 : 0 ) | ( s.mode === 'spark' ? 4 : 0 ) | ( useRtShadow ? 8 : 0 );
			const constants = [
				frameSrv,
				safeDescriptorIndex( dev, pBuf, 'srv' ),
				aBuf ? safeDescriptorIndex( dev, aBuf, 'srv' ) : 0,
				modeFlags,
				s.solver ? safeDescriptorIndex( dev, cBuf, 'srv' ) : extCountSrv,
				s.solver ? 1 : slot,
				maxCnt,
				useRtShadow ? tlasSrv : 0,
				sceneDepthSrv,
				lightsSrv,
				lightCount,
				width,
				height, slot * FRAME_FLOAT4S_PER_SOURCE, 0, 0,
			];
			if ( s.solver?.indirectArgsBuffer?.handle ) {

				encoder.executeIndirect( {
					kind: 'mesh',
					pipeline: this._pipelines.meshAlpha,
					argsBuffer: s.solver.indirectArgsBuffer,
					argsOffsetBytes: 32,
					maxCommandCount: 1,
					constants,
					explicitSync: true,
				} );

			} else {

				encoder.dispatchMesh( {
					pipeline: this._pipelines.meshAlpha,
					workgroups: [ Math.ceil( maxCnt / 16 ), 1, 1 ],
					constants,
					explicitSync: true,
				} );

			}

		}

		encoder.endRenderPass();

		return this;

	}

	/**
	 * Releases pass-owned GPU buffers and pipelines.
	 * External solvers and fluid buffers remain owned by the caller.
	 * @returns {void}
	 */
	dispose() {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const b of Object.values( this._buffers ) ) retireGpuResource( this.device, this.renderer, b );
		for ( const p of Object.values( this._pipelines ) ) retireGpuResource( this.device, this.renderer, p );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.compiled = false;

	}

}
