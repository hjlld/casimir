import {
	BarrierKind,
	BlendMode,
	BufferUsage,
	CullMode,
	GpuTextureFormat,
	ResourceState,
} from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { depthCompareOf, remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { resolveParticleTextureSrv, retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';
import {
	MESH_PARTICLE_CLEAR_ARGS_HLSL,
	MESH_PARTICLE_CULL_HLSL,
	MESH_PARTICLE_PS_HLSL,
	MESH_PARTICLE_VS_HLSL,
} from './GpuParticleMeshShaders.mjs';

const MAX_MESH_SOURCES = 16;
const FRAME_FLOAT4S_PER_SOURCE = 21;
const FRAME_FLOATS_PER_SOURCE = FRAME_FLOAT4S_PER_SOURCE * 4;

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _unjitteredViewProj = new Matrix4();
const _camPos = new Vector3();

/**
 * Packs a Three.js `BufferGeometry` into a 32-byte interleaved vertex array (`pos.xyz, u, norm.xyz, v`)
 * and a `Uint32Array` index buffer, auto-computing vertex normals if absent.
 * @param {import('../../../index.d.ts').BufferGeometry} geometry - Input BufferGeometry.
 * @returns {{ vertices: Float32Array; indices: Uint32Array; indexCount: number }}
 */
function packMeshParticleGeometry( geometry ) {

	const posAttr = geometry?.attributes?.position;
	if ( ! posAttr || posAttr.count <= 0 ) {

		throw new TypeError( 'GpuParticleMeshPass.addSource requires a BufferGeometry with a position attribute' );

	}

	if ( ! geometry.attributes.normal && typeof geometry.computeVertexNormals === 'function' ) {

		geometry.computeVertexNormals();

	}

	const normAttr = geometry.attributes.normal || null;
	const uvAttr = geometry.attributes.uv || null;
	const vertCount = posAttr.count;
	const vertices = new Float32Array( vertCount * 8 );

	for ( let i = 0; i < vertCount; i ++ ) {

		const o = i * 8;
		vertices[ o + 0 ] = posAttr.getX( i );
		vertices[ o + 1 ] = posAttr.getY( i );
		vertices[ o + 2 ] = posAttr.getZ( i );
		vertices[ o + 3 ] = uvAttr ? uvAttr.getX( i ) : 0;
		vertices[ o + 4 ] = normAttr ? normAttr.getX( i ) : 0;
		vertices[ o + 5 ] = normAttr ? normAttr.getY( i ) : 1;
		vertices[ o + 6 ] = normAttr ? normAttr.getZ( i ) : 0;
		vertices[ o + 7 ] = uvAttr ? uvAttr.getY( i ) : 0;

	}

	const idxAttr = geometry.index;
	let indices;
	if ( idxAttr && idxAttr.count > 0 ) {

		indices = new Uint32Array( idxAttr.count );
		for ( let i = 0; i < idxAttr.count; i ++ ) indices[ i ] = idxAttr.getX( i ) >>> 0;

	} else {

		indices = new Uint32Array( vertCount );
		for ( let i = 0; i < vertCount; i ++ ) indices[ i ] = i;

	}

	return { vertices, indices, indexCount: indices.length };

}

/**
 * Native D3D12 3D PBR Mesh Instanced Particle RenderGraph Pass.
 *
 * Accepts any Three.js `BufferGeometry` + `GpuParticleSolver`, performs full-indirect compute frustum culling
 * (`ExecuteIndirect` offset 48 -> 20-byte `D3D12_DRAW_INDEXED_ARGUMENTS`), and draws all visible 3D mesh debris
 * with full Casimir PBR shading (`casimirEvaluatePbrSurface`), CCW back-face culling, Reversed-Z depth writes,
 * and opportunistic screen-space Motion Vector output when `gBuffer.motionVectors` already exists.
 */
export class GpuParticleMeshPass {

	/**
	 * Creates a GpuParticleMeshPass.
	 * @param {import('./GpuParticleMeshPass.d.ts').GpuParticleMeshPassOptions} [options] - RenderGraph & stepping options.
	 */
	constructor( options = {} ) {

		this.type = 'GpuParticleMeshPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];

		this.stepSolvers = options.stepSolvers !== false;
		this.sources = [];
		if ( Array.isArray( options.sources ) ) {

			for ( const s of options.sources ) {

				if ( s?.solver && s?.geometry ) this.addSource( s.solver, s.geometry, s );

			}

		}

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipelines = {};
		this._shaders = [];
		this._frameBuf = null;
		this._frameF32 = new Float32Array( MAX_MESH_SOURCES * FRAME_FLOATS_PER_SOURCE );
		this._prevUnjitteredVp = new Matrix4();
		this._hasPrevVp = false;
		this._disposed = false;

	}

	/**
	 * Dynamically reports whether any attached solver requests hardware RayQuery collision.
	 * Defaults to `false` so lightweight `depth-only` mode is preserved when RT is off.
	 * @type {boolean}
	 */
	get isRayTracingPass() {

		for ( const s of this.sources ) {

			if ( s.enabled && s.solver?.rayQueryCollisionEnabled === true ) return true;

		}

		return false;

	}

	/**
	 * Registers a `(GpuParticleSolver, BufferGeometry)` 3D instanced debris source.
	 * Never takes ownership of or disposes user-supplied `geometry` or `albedoTexture`.
	 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} solver - Driving particle solver.
	 * @param {import('../../../index.d.ts').BufferGeometry} geometry - Three.js mesh geometry to instance.
	 * @param {import('./GpuParticleMeshPass.d.ts').MeshParticleSourceOptions} [options={}] - PBR material & scale options.
	 * @returns {import('./GpuParticleMeshPass.d.ts').MeshParticleSourceEntry} Registered mutable entry.
	 */
	addSource( solver, geometry, options = {} ) {

		if ( ! solver || typeof solver.step !== 'function' ) {

			throw new TypeError( 'GpuParticleMeshPass.addSource requires a GpuParticleSolver' );

		}

		if ( this.sources.length >= MAX_MESH_SOURCES ) {

			throw new RangeError( `GpuParticleMeshPass supports at most ${MAX_MESH_SOURCES} sources` );

		}

		const packed = packMeshParticleGeometry( geometry );
		const entry = {
			enabled: options.enabled !== false,
			solver,
			geometry,
			albedoTexture: options.albedoTexture ?? null,
			baseColor: Array.isArray( options.baseColor ) ? options.baseColor.slice( 0, 3 ) : [ 0.55, 0.52, 0.48 ],
			emissiveColor: Array.isArray( options.emissiveColor ) ? options.emissiveColor.slice( 0, 3 ) : [ 0, 0, 0 ],
			emissiveCooling: Number( options.emissiveCooling ?? 2.2 ),
			roughness: Number( options.roughness ?? 0.62 ),
			metalness: Number( options.metalness ?? 0.15 ),
			meshScale: Number( options.meshScale ?? 1.0 ),
			alignToVelocity: options.alignToVelocity === true,
			maxInstances: Math.min( solver.maxParticles, Math.max( 64, Math.trunc( Number( options.maxInstances ?? solver.maxParticles ) ) ) ),
			_packed: packed,
			_vertexBuf: null,
			_indexBuf: null,
			_visibleIdsBuf: null,
			_drawArgsBuf: null,
		};
		this.sources.push( entry );
		return entry;

	}

	/**
	 * Detaches a registered mesh-particle source and retires its internal instance/indirect buffers.
	 * @param {unknown} target - Solver or registered entry.
	 * @returns {boolean} True when removed.
	 */
	removeSource( target ) {

		const idx = this.sources.findIndex( ( s ) => s === target || s.solver === target );
		if ( idx < 0 ) return false;
		const [ removed ] = this.sources.splice( idx, 1 );
		this._retireEntryBuffers( removed );
		return true;

	}

	_retireEntryBuffers( entry ) {

		retireGpuResource( this.device, this.renderer, entry._vertexBuf );
		retireGpuResource( this.device, this.renderer, entry._indexBuf );
		retireGpuResource( this.device, this.renderer, entry._visibleIdsBuf );
		retireGpuResource( this.device, this.renderer, entry._drawArgsBuf );
		entry._vertexBuf = null;
		entry._indexBuf = null;
		entry._visibleIdsBuf = null;
		entry._drawArgsBuf = null;

	}

	_ensureEntryBuffers( entry ) {

		if ( entry._vertexBuf?.handle || ! this.device?.isNative ) return;
		const dev = this.device;
		const { vertices, indices } = entry._packed;
		entry._vertexBuf = dev.createBuffer( {
			sizeBytes: Math.max( 32, vertices.byteLength ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 32,
			bindless: true,
			label: 'MeshParticleVerts',
		} );
		dev.writeBuffer( entry._vertexBuf, 0, vertices );

		entry._indexBuf = dev.createBuffer( {
			sizeBytes: Math.max( 12, indices.byteLength ),
			usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
			bindless: false,
			label: 'MeshParticleIndices',
		} );
		dev.writeBuffer( entry._indexBuf, 0, indices );

		entry._visibleIdsBuf = dev.createBuffer( {
			sizeBytes: Math.max( 16, entry.maxInstances * 4 ),
			usage: BufferUsage.STORAGE,
			structureStride: 4,
			bindless: true,
			label: 'MeshParticleVisIds',
		} );
		entry._drawArgsBuf = dev.createBuffer( {
			sizeBytes: 20,
			usage: BufferUsage.STORAGE | BufferUsage.INDIRECT_ARGUMENT,
			structureStride: 4,
			bindless: true,
			label: 'MeshParticleDrawArgs',
		} );

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph (default before `GpuParticlePass` or `CompositePass`).
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target NativeRenderer.
	 * @param {Record<string, unknown>} [options={}] - Insertion options (`before`, `dependencies`).
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) {

			throw new TypeError( 'GpuParticleMeshPass.attach requires a NativeRenderer' );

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
	 * Compiles frustum-cull compute and CCW Reversed-Z PBR graphics pipelines, plus attached solvers.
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

		const makeShader = async ( label, source, stage, entryPoint, target ) => {

			const sh = device.createShaderModule( {
				source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3, label,
			} );
			await waitShaderDiagnostic( device, sh, label );
			this._shaders.push( sh );
			return sh;

		};

		const clearCs = await makeShader( 'MeshParticleClearArgsCS', MESH_PARTICLE_CLEAR_ARGS_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const cullCs = await makeShader( 'MeshParticleCullCS', MESH_PARTICLE_CULL_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const vs = await makeShader( 'MeshParticleVS', MESH_PARTICLE_VS_HLSL, 'vertex', 'VSMain', 'vs_6_6' );
		const ps = await makeShader( 'MeshParticlePS', MESH_PARTICLE_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );

		this._pipelines.clearArgs = device.createComputePipeline( { shader: clearCs, bindless: true, label: 'MeshParticleClearArgsPSO' } );
		this._pipelines.cull = device.createComputePipeline( { shader: cullCs, bindless: true, label: 'MeshParticleCullPSO' } );
		this._pipelines.draw = device.createGraphicsPipeline( {
			vertexShader: vs,
			fragmentShader: ps,
			bindless: true,
			inputStreams: [],
			colorFormat: GpuTextureFormat.RGBA16_FLOAT,
			depthFormat: GpuTextureFormat.D32_FLOAT,
			depthTest: 1,
			depthWrite: 1,
			depthFunc: depthCompareOf( this.renderer ),
			cullMode: CullMode.BACK,
			blendMode: BlendMode.OPAQUE,
			label: 'MeshParticlePbrPSO',
		} );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'MeshParticleFrameBuf',
		} );

		for ( const s of this.sources ) this._ensureEntryBuffers( s );

		this.compiled = true;
		return this;

	}

	/**
	 * Records optional solver steps, full-indirect compute frustum culling, and single `executeIndirectDrawIndexed`
	 * PBR mesh particle draws with depth writes and opportunistic motion vector output.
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
		if ( ! colorTarget?.handle || ! sceneDepth?.handle ) return this;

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
			_unjitteredViewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse );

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
			camera.getWorldPosition?.( _camPos );
			if ( ! this._hasPrevVp ) {

				this._prevUnjitteredVp.copy( _unjitteredViewProj );
				this._hasPrevVp = true;

			}

		}

		const tlas = renderer?.gBufferPipeline?.tlas || renderer?.accelerationStructures?.get?.( context.scene )?.tlas || null;
		if ( this.stepSolvers ) {

			const stepCtx = {
				viewProj: _viewProj.elements,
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
		const envIntensity = Number( context.scene?.environmentIntensity ?? 1.0 );
		const envMapIndex = Number( frame?.environmentMapIndex ?? 0xffff );
		const envIsCube = frame?.environmentMapIsCube === true;
		const lightsSrv = Number( frame?.lights?.srvIndex ?? 0 );
		const lightCount = Number( frame?.lights?.count ?? 0 );
		const mvTex = gBuffer?.motionVectors?.handle ? gBuffer.motionVectors : null;
		const mvUav = mvTex ? safeDescriptorIndex( dev, mvTex, 'uav' ) : 0;

		const activeItems = [];
		for ( const s of this.sources ) {

			if ( ! s.enabled || activeItems.length >= MAX_MESH_SOURCES ) continue;
			if ( ! s.solver?.compiled || ! s.solver.particleBuffer?.handle ) continue;
			this._ensureEntryBuffers( s );
			if ( ! s._vertexBuf?.handle || ! s._indexBuf?.handle ) continue;
			const slot = activeItems.length;
			const o = slot * FRAME_FLOATS_PER_SOURCE;
			const f = this._frameF32;
			f.set( _viewProj.elements, o + 0 );
			f.set( _unjitteredViewProj.elements, o + 16 );
			f.set( this._prevUnjitteredVp.elements, o + 32 );
			if ( camera?.matrixWorldInverse ) f.set( camera.matrixWorldInverse.elements, o + 48 );
			f[ o + 64 ] = _camPos.x; f[ o + 65 ] = _camPos.y; f[ o + 66 ] = _camPos.z; f[ o + 67 ] = Number( camera?.near ?? 0.1 );
			f[ o + 68 ] = Number( ambient[ 0 ] ) || 0.08; f[ o + 69 ] = Number( ambient[ 1 ] ) || 0.08; f[ o + 70 ] = Number( ambient[ 2 ] ) || 0.1; f[ o + 71 ] = envIntensity;
			f[ o + 72 ] = s.baseColor[ 0 ]; f[ o + 73 ] = s.baseColor[ 1 ]; f[ o + 74 ] = s.baseColor[ 2 ]; f[ o + 75 ] = s.meshScale;
			f[ o + 76 ] = s.emissiveColor[ 0 ]; f[ o + 77 ] = s.emissiveColor[ 1 ]; f[ o + 78 ] = s.emissiveColor[ 2 ]; f[ o + 79 ] = s.roughness;
			f[ o + 80 ] = s.metalness; f[ o + 81 ] = Math.max( 0.001, dt ); f[ o + 82 ] = s.emissiveCooling; f[ o + 83 ] = 0;

			activeItems.push( { s, slot } );

		}

		this._prevUnjitteredVp.copy( _unjitteredViewProj );
		if ( activeItems.length === 0 ) return this;

		dev.writeBuffer( this._frameBuf, 0, this._frameF32.subarray( 0, activeItems.length * FRAME_FLOATS_PER_SOURCE ) );
		const frameSrv = safeDescriptorIndex( dev, this._frameBuf, 'srv' );

		// 1. Reset drawArgs + full-indirect frustum cull for each mesh source
		const preCullBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._frameBuf, state: ResourceState.SHADER_READ_ALL },
		];
		for ( const { s } of activeItems ) {

			preCullBarriers.push(
				{ kind: BarrierKind.TRANSITION, buffer: s.solver.particleBuffer, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: s.solver.aliveListBuffer, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: s.solver.counterBuffer, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: s.solver.indirectArgsBuffer, state: ResourceState.INDIRECT_ARGUMENT },
				{ kind: BarrierKind.TRANSITION, buffer: s._visibleIdsBuf, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: s._drawArgsBuf, state: ResourceState.UNORDERED_ACCESS },
			);

		}

		encoder.barrier( preCullBarriers );

		for ( const { s, slot } of activeItems ) {

			const pSrv = safeDescriptorIndex( dev, s.solver.particleBuffer, 'srv' );
			const aSrv = safeDescriptorIndex( dev, s.solver.aliveListBuffer, 'srv' );
			const cSrv = safeDescriptorIndex( dev, s.solver.counterBuffer, 'srv' );
			const visUav = safeDescriptorIndex( dev, s._visibleIdsBuf, 'uav' );
			const argsUav = safeDescriptorIndex( dev, s._drawArgsBuf, 'uav' );
			const constants = [
				frameSrv, pSrv, aSrv, cSrv,
				0, visUav, argsUav, s.maxInstances,
				0, s._packed.indexCount, 0, 0,
				lightsSrv, lightCount, envMapIndex, 0,
				slot * FRAME_FLOAT4S_PER_SOURCE, width, height, 0,
			];
			encoder.dispatchCompute( {
				pipeline: this._pipelines.clearArgs,
				workgroups: [ 1, 1, 1 ],
				constants,
				explicitSync: true,
			} );
			encoder.barrier( [ { kind: BarrierKind.UAV, buffer: s._drawArgsBuf } ] );
			encoder.executeIndirect( {
				kind: 'compute',
				pipeline: this._pipelines.cull,
				argsBuffer: s.solver.indirectArgsBuffer,
				argsOffsetBytes: 48,
				maxCommandCount: 1,
				constants,
				explicitSync: true,
			} );

		}

		// 2. Single depth-tested PBR RenderPass drawing all mesh particle sources via ExecuteIndirectDrawIndexed
		const drawBarriers = [
			{ kind: BarrierKind.TRANSITION, texture: colorTarget, state: ResourceState.RENDER_TARGET },
			{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.DEPTH_WRITE },
		];
		if ( mvTex ) drawBarriers.push( { kind: BarrierKind.TRANSITION, texture: mvTex, state: ResourceState.UNORDERED_ACCESS } );
		for ( const { s } of activeItems ) {

			drawBarriers.push(
				{ kind: BarrierKind.TRANSITION, buffer: s._vertexBuf, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: s._indexBuf, state: ResourceState.INDEX_BUFFER },
				{ kind: BarrierKind.TRANSITION, buffer: s._visibleIdsBuf, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: s._drawArgsBuf, state: ResourceState.INDIRECT_ARGUMENT },
			);
			if ( s.solver.auxBuffer?.handle ) {

				drawBarriers.push( { kind: BarrierKind.TRANSITION, buffer: s.solver.auxBuffer, state: ResourceState.SHADER_READ_ALL } );

			}

		}

		encoder.barrier( drawBarriers );
		encoder.beginRenderPass( {
			colors: [ { texture: colorTarget, loadOp: 'load' } ],
			depth: { texture: sceneDepth, loadOp: 'load' },
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );

		for ( const { s, slot } of activeItems ) {

			const albSrv = resolveParticleTextureSrv( dev, renderer, s.albedoTexture );
			const auxSrv = s.solver.auxBuffer?.handle ? safeDescriptorIndex( dev, s.solver.auxBuffer, 'srv' ) : 0;
			const flags = ( envIsCube ? 1 : 0 ) | ( s.alignToVelocity ? 2 : 0 ) | ( auxSrv > 0 ? 4 : 0 ) | ( albSrv > 0 ? 8 : 0 );
			const drawConstants = [
				frameSrv,
				safeDescriptorIndex( dev, s.solver.particleBuffer, 'srv' ),
				safeDescriptorIndex( dev, s.solver.aliveListBuffer, 'srv' ),
				safeDescriptorIndex( dev, s.solver.counterBuffer, 'srv' ),
				auxSrv,
				safeDescriptorIndex( dev, s._visibleIdsBuf, 'srv' ),
				0,
				s.maxInstances,
				safeDescriptorIndex( dev, s._vertexBuf, 'srv' ),
				s._packed.indexCount,
				albSrv,
				mvUav,
				lightsSrv,
				lightCount,
				envMapIndex,
				flags,
				slot * FRAME_FLOAT4S_PER_SOURCE,
				width,
				height,
				0,
			];
			encoder.executeIndirectDrawIndexed( {
				pipeline: this._pipelines.draw,
				indexBuffer: s._indexBuf,
				indexFormat: 'uint32',
				argsBuffer: s._drawArgsBuf,
				argsStride: 20,
				drawId: false,
				maxCommandCount: 1,
				constants: drawConstants,
				explicitSync: true,
			} );

		}

		encoder.endRenderPass();

		const postBarriers = [
			{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_ALL },
		];
		if ( mvTex ) postBarriers.push( { kind: BarrierKind.TRANSITION, texture: mvTex, state: ResourceState.SHADER_READ_ALL } );
		encoder.barrier( postBarriers );

		return this;

	}

	/**
	 * Releases pass-owned pipelines and internal geometry/indirect buffers.
	 * User geometries, textures, and solvers remain owned by the caller.
	 * @returns {void}
	 */
	dispose() {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const s of this.sources ) this._retireEntryBuffers( s );
		retireGpuResource( this.device, this.renderer, this._frameBuf );
		for ( const p of Object.values( this._pipelines ) ) retireGpuResource( this.device, this.renderer, p );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		this._frameBuf = null;
		this._pipelines = {};
		this._shaders = [];
		this.compiled = false;

	}

}
