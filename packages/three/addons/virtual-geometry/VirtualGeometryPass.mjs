import {
	BarrierKind,
	BarrierResourceKind,
	BlendMode,
	BufferUsage,
	CullMode,
	DepthFunc,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { Vector3 } from '../../src/math.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../src/renderer/UniformPacker.mjs';
import { GpuPagePool } from './GpuPagePool.mjs';
import {
	VG_CLEAR_VISBUF_HLSL,
	VG_CULL_CLUSTERS_HLSL,
	VG_RESET_COUNTERS_HLSL,
} from './VirtualGeometryCullShaders.mjs';
import {
	VG_DEBUG_VISUALIZE_HLSL,
	VG_HW_MESH_HLSL,
	VG_HW_PS_FALLBACK_HLSL,
	VG_HW_PS_INT64_HLSL,
	VG_SW_RASTER_HLSL,
} from './VirtualGeometryRasterShaders.mjs';

const INSTANCE_STRIDE_BYTES = 128;
const INSTANCE_STRIDE_WORDS = INSTANCE_STRIDE_BYTES / 4;
const VISIBLE_CLUSTER_STRIDE_BYTES = 32;
const DEBUG_VIEW_MODES = Object.freeze( {
	cluster: 0,
	triangle: 1,
	rasterMode: 2,
	lod: 3,
} );

/**
 * Computes a column-major Reversed-Z D3D12 view-projection matrix (Near=1, Far=0)
 * from a standard Three.js OpenGL-convention camera without mutating the camera.
 * @param {import('../../index.d.ts').Camera} camera - Three.js perspective or orthographic camera.
 * @returns {Float32Array} 16-float column-major Reversed-Z view-projection matrix.
 */
export function buildReversedZViewProj( camera ) {

	camera.updateMatrixWorld?.();
	const projection = camera.projectionMatrix.clone();
	const clip = projection.elements;
	for ( let col = 0; col < 4; col ++ ) {

		const z = col * 4 + 2;
		const w = col * 4 + 3;
		// OpenGL [-1..1] -> D3D12 Reversed-Z [1..0]: clipZ_rev = 0.5 * (w - z_gl)
		clip[ z ] = 0.5 * ( clip[ w ] - clip[ z ] );

	}

	return new Float32Array( projection.multiply( camera.matrixWorldInverse ).elements );

}

function maxAxisScale( m ) {

	const sx = Math.hypot( m[ 0 ], m[ 1 ], m[ 2 ] );
	const sy = Math.hypot( m[ 4 ], m[ 5 ], m[ 6 ] );
	const sz = Math.hypot( m[ 8 ], m[ 9 ], m[ 10 ] );
	return Math.max( sx, sy, sz, 1e-5 );

}

function parseClearRgb( clearColor ) {

	if ( typeof clearColor === 'number' ) {

		return [
			( ( clearColor >> 16 ) & 255 ) / 255,
			( ( clearColor >> 8 ) & 255 ) / 255,
			( clearColor & 255 ) / 255,
		];

	}

	return [ Number( clearColor?.r ) || 0.06, Number( clearColor?.g ) || 0.09, Number( clearColor?.b ) || 0.13 ];

}

/**
 * Opt-in RenderGraph pass executing GPU DAG Cut, hybrid SW/HW 64-bit Atomic VisBuffer
 * rasterization (with automatic HW D32+R32 fallback), and diagnostic visualization.
 */
export class VirtualGeometryPass {

	/**
	 * Creates a VirtualGeometryPass.
	 * @param {import('./VirtualGeometryPass.d.ts').VirtualGeometryPassOptions} [options] - Pool, threshold, and debug options.
	 */
	constructor( options = {} ) {

		this.id = options.id || 'VirtualGeometryPass';
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.pagePoolBudgetMB = Math.max( 16, Number( options.pagePoolBudgetMB ) || 256 );
		this.pageSlotSizeBytes = Math.max( 16384, Number( options.pageSlotSizeBytes ) || 131072 );
		this.maxVisibleClusters = Math.max( 1024, Math.trunc( Number( options.maxVisibleClusters ) || 262144 ) );
		this.errorThresholdPx = Math.max( 0.1, Number( options.errorThresholdPx ) || 1.0 );
		this.swClusterThresholdPx = Math.max( 2.0, Number( options.swClusterThresholdPx ) || 48.0 );
		this.debugView = options.debugView || 'cluster';
		this.forceHardwareFallback = options.forceHardwareFallback === true;

		this.device = null;
		this.pagePool = null;
		this.useInt64Atomics = false;
		this.compiled = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._visWidth = 0;
		this._visHeight = 0;
		this._visBuf = null;
		this._fallbackVisId = null;
		this._fallbackDepth = null;
		this._instanceCapacity = 0;
		this._instanceBuffer = null;
		this._instanceF32 = null;
		this._instanceU32 = null;
		this._frameConstants = new Uint32Array( 44 );
		this._frameConstantsF32 = new Float32Array( this._frameConstants.buffer );
		this._cameraPos = new Vector3();

	}

	/**
	 * Compiles SM 6.6 culling, rasterization, and visualization pipelines and allocates core buffers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @returns {Promise<this>} Compiled pass instance.
	 */
	async compile( device ) {

		if ( this.compiled ) return this;
		this.device = device;
		const info = device.getAdapterInfo?.();
		const meshSupported = info?.features?.meshShader === true || info?.apiSupport?.meshShader === true;
		if ( ! meshSupported ) {

			throw new Error( 'VirtualGeometryPass requires hardware mesh shader support (ms_6_6)' );

		}

		const hasInt64Heap = info?.features?.int64DescriptorHeapAtomics === true;
		this.useInt64Atomics = hasInt64Heap && ! this.forceHardwareFallback;

		this.pagePool = new GpuPagePool( device, {
			budgetMB: this.pagePoolBudgetMB,
			slotSizeBytes: this.pageSlotSizeBytes,
		} );
		this.pagePool.ensureInitialized();

		const makeShader = async ( label, source, stage, entryPoint, target ) => {

			const shader = device.createShaderModule( {
				source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3,
			} );
			await waitShaderDiagnostic( device, shader, label );
			this._shaders.push( shader );
			return shader;

		};

		const makeCompute = async ( label, source, entryPoint ) => {

			const shader = await makeShader( label, source, 'compute', entryPoint, 'cs_6_6' );
			const pso = device.createComputePipeline( { shader, bindless: true } );
			if ( ! pso?.handle ) throw new Error( `Failed to create compute pipeline: ${label}` );
			return pso;

		};

		this._pipelines.resetCounters = await makeCompute( 'VG ResetCountersCS', VG_RESET_COUNTERS_HLSL, 'ResetCountersCS' );
		this._pipelines.cullGroups = await makeCompute( 'VG CullGroupsCS', VG_CULL_CLUSTERS_HLSL, 'CullGroupsCS' );

		const hwMs = await makeShader( 'VG HwRasterMS', VG_HW_MESH_HLSL, 'mesh', 'HwRasterMS', 'ms_6_6' );
		if ( this.useInt64Atomics ) {

			this._pipelines.clearVisBuf = await makeCompute( 'VG ClearVisBufCS', VG_CLEAR_VISBUF_HLSL, 'ClearVisBufCS' );
			this._pipelines.swRaster = await makeCompute( 'VG SwRasterCS', VG_SW_RASTER_HLSL, 'SwRasterCS' );
			const hwInt64Ps = await makeShader( 'VG HwRasterInt64PS', VG_HW_PS_INT64_HLSL, 'fragment', 'HwRasterInt64PS', 'ps_6_6' );
			this._pipelines.hwInt64Mesh = device.createMeshPipeline( {
				meshShader: hwMs,
				pixelShader: hwInt64Ps,
				colorFormats: [],
				depthFormat: GpuTextureFormat.INVALID,
				depthTest: false,
				depthWrite: false,
				blendMode: BlendMode.OPAQUE,
				cullMode: CullMode.BACK,
			} );
			if ( ! this._pipelines.hwInt64Mesh?.handle ) {

				throw new Error( 'Failed to create VG 0-RTV 64-bit HW mesh pipeline' );

			}

		} else {

			const hwFallbackPs = await makeShader( 'VG HwRasterFallbackPS', VG_HW_PS_FALLBACK_HLSL, 'fragment', 'HwRasterFallbackPS', 'ps_6_6' );
			this._pipelines.hwFallbackMesh = device.createMeshPipeline( {
				meshShader: hwMs,
				pixelShader: hwFallbackPs,
				colorFormats: [ GpuTextureFormat.R32_UINT ],
				depthFormat: GpuTextureFormat.D32_FLOAT,
				depthTest: true,
				depthWrite: true,
				depthCompare: DepthFunc.GREATER_EQUAL,
				blendMode: BlendMode.OPAQUE,
				cullMode: CullMode.BACK,
			} );
			if ( ! this._pipelines.hwFallbackMesh?.handle ) {

				throw new Error( 'Failed to create VG fallback D32+R32 HW mesh pipeline' );

			}

		}

		const debugSource = ( this.useInt64Atomics ? '#define VG_USE_INT64_VISBUF 1\n' : '' ) + VG_DEBUG_VISUALIZE_HLSL;
		this._pipelines.debugVisualize = await makeCompute( 'VG DebugVisualizeCS', debugSource, 'DebugVisualizeCS' );

		this._allocateCoreBuffers();
		await waitNextFrame( device );
		this.compiled = true;
		return this;

	}

	_allocateCoreBuffers() {

		const device = this.device;
		const makeBuf = ( label, sizeBytes, stride, usage ) => {

			const buf = device.createBuffer( {
				sizeBytes, usage, structureStride: stride, bindless: true, label,
			} );
			if ( ! buf?.handle ) throw new Error( `VirtualGeometryPass failed allocating ${label}` );
			return buf;

		};

		const queueBytes = this.maxVisibleClusters * 4;
		this._buffers.indirectArgs = makeBuf(
			'VG IndirectArgs', 64, 0,
			BufferUsage.STORAGE | BufferUsage.INDIRECT_ARGUMENT | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
		);
		this._buffers.visibleClusters = makeBuf(
			'VG VisibleClusters', this.maxVisibleClusters * VISIBLE_CLUSTER_STRIDE_BYTES,
			VISIBLE_CLUSTER_STRIDE_BYTES, BufferUsage.STORAGE | BufferUsage.COPY_DST,
		);
		this._buffers.swQueue = makeBuf( 'VG SwClusterQueue', queueBytes, 4, BufferUsage.STORAGE );
		this._buffers.hwQueue = makeBuf( 'VG HwClusterQueue', queueBytes, 4, BufferUsage.STORAGE );

	}

	_ensureVisTargets( width, height ) {

		if ( this._visWidth === width && this._visHeight === height ) return;
		if ( this._visBuf ) this.device.destroy( this._visBuf );
		if ( this._fallbackVisId ) this.device.destroy( this._fallbackVisId );
		if ( this._fallbackDepth ) this.device.destroy( this._fallbackDepth );
		this._visBuf = this._fallbackVisId = this._fallbackDepth = null;
		this._visWidth = width;
		this._visHeight = height;

		if ( this.useInt64Atomics ) {

			const tilesX = ( width + 7 ) >> 3;
			const tilesY = ( height + 7 ) >> 3;
			const totalPixels = tilesX * tilesY * 64;
			this._visBuf = this.device.createBuffer( {
				sizeBytes: totalPixels * 8,
				usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
				structureStride: 8,
				bindless: true,
				label: `VG 64-bit Tiled VisBuffer ${width}x${height}`,
			} );
			if ( ! this._visBuf?.handle ) throw new Error( 'Failed allocating 64-bit VisBuffer' );

		} else {

			this._fallbackVisId = this.device.createTexture( {
				width, height, format: GpuTextureFormat.R32_UINT,
				usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED,
				bindless: true, label: `VG Fallback VisID ${width}x${height}`,
			} );
			this._fallbackDepth = this.device.createTexture( {
				width, height, format: GpuTextureFormat.D32_FLOAT,
				usage: TextureUsage.DEPTH_STENCIL | TextureUsage.SAMPLED,
				bindless: true, label: `VG Fallback RevZ Depth ${width}x${height}`,
			} );

		}

	}

	_ensureInstanceBuffer( count ) {

		if ( this._instanceCapacity >= count && this._instanceBuffer ) return;
		const nextCap = Math.max( 16, 1 << Math.ceil( Math.log2( Math.max( 1, count ) ) ) );
		if ( this._instanceBuffer ) this.device.destroy( this._instanceBuffer );
		this._instanceBuffer = this.device.createBuffer( {
			sizeBytes: nextCap * INSTANCE_STRIDE_BYTES,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: INSTANCE_STRIDE_BYTES,
			bindless: true,
			label: 'VG Instance Table',
		} );
		this._instanceCapacity = nextCap;
		this._instanceF32 = new Float32Array( nextCap * INSTANCE_STRIDE_WORDS );
		this._instanceU32 = new Uint32Array( this._instanceF32.buffer );

	}

	/**
	 * Records GPU DAG culling, hybrid SW/HW VisBuffer rasterization, and visualization.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active frame command encoder.
	 * @param {import('./VirtualGeometryPass.d.ts').VirtualGeometryRecordContext} context - RenderGraph frame execution context.
	 * @returns {boolean} True when virtual geometry objects were recorded.
	 */
	record( encoder, context ) {

		if ( ! this.enabled || ! this.compiled ) return false;
		const { scene, camera, frameTarget, viewport, renderer, renderState } = context;
		const vgMeshes = [];
		scene?.traverseVisible?.( ( obj ) => {

			if ( obj?.isVirtualGeometryMesh === true && obj.asset?.isVirtualGeometryAsset === true ) {

				vgMeshes.push( obj );

			}

		} );
		if ( vgMeshes.length === 0 ) return false;

		this.pagePool.reclaimRetired( renderer?.info?.render?.frame ?? 0 );
		let totalGroups = 0;
		for ( const mesh of vgMeshes ) {

			mesh.asset.uploadResident( this.device, this.pagePool );
			totalGroups += mesh.asset.header.totalGroupCount;

		}

		if ( totalGroups === 0 ) return false;
		const width = Math.max( 1, Math.trunc( viewport?.width || frameTarget?.width || 1 ) );
		const height = Math.max( 1, Math.trunc( viewport?.height || frameTarget?.height || 1 ) );
		this._ensureVisTargets( width, height );
		this._ensureInstanceBuffer( vgMeshes.length );

		for ( let i = 0; i < vgMeshes.length; i ++ ) {

			const mesh = vgMeshes[ i ];
			const h = mesh.asset.header;
			const base = i * INSTANCE_STRIDE_WORDS;
			const m = mesh.matrixWorld.elements;
			this._instanceF32.set( m, base );
			this._instanceF32[ base + 16 ] = h.boundsMin[ 0 ];
			this._instanceF32[ base + 17 ] = h.boundsMin[ 1 ];
			this._instanceF32[ base + 18 ] = h.boundsMin[ 2 ];
			this._instanceF32[ base + 19 ] = h.quantStep;
			this._instanceU32[ base + 20 ] = mesh.asset.srvIndices.groupTable;
			this._instanceU32[ base + 21 ] = mesh.asset.srvIndices.pageTable;
			this._instanceU32[ base + 22 ] = h.totalGroupCount;
			this._instanceU32[ base + 23 ] = ( mesh.frustumCulled ? 1 : 0 ) | ( mesh.coneCulling ? 2 : 0 );
			this._instanceF32[ base + 24 ] = maxAxisScale( m );
			this._instanceF32[ base + 25 ] = mesh.errorScale;
			this._instanceF32[ base + 26 ] = 0;
			this._instanceF32[ base + 27 ] = mesh.asset.id;
			this._instanceF32[ base + 28 ] = h.boundsCenter[ 0 ];
			this._instanceF32[ base + 29 ] = h.boundsCenter[ 1 ];
			this._instanceF32[ base + 30 ] = h.boundsCenter[ 2 ];
			this._instanceF32[ base + 31 ] = h.boundsRadius;

		}

		const uploadView = new Uint8Array(
			this._instanceF32.buffer, 0, vgMeshes.length * INSTANCE_STRIDE_BYTES,
		);
		this.device.writeBuffer( this._instanceBuffer, 0, uploadView );

		const viewProjRevZ = buildReversedZViewProj( camera );
		camera.getWorldPosition( this._cameraPos );
		const projY = Math.abs( camera.projectionMatrix.elements[ 5 ] ) || 1.0;
		const clearRgb = parseClearRgb( renderer?.clearColor ?? 0x101822 );
		const debugMode = DEBUG_VIEW_MODES[ this.debugView ] ?? 0;

		const dev = this.device;
		const f32 = this._frameConstantsF32;
		const u32 = this._frameConstants;
		f32.set( viewProjRevZ, 0 );
		f32[ 16 ] = this._cameraPos.x; f32[ 17 ] = this._cameraPos.y;
		f32[ 18 ] = this._cameraPos.z; f32[ 19 ] = Number( camera.near ) || 0.1;
		f32[ 20 ] = width; f32[ 21 ] = height; f32[ 22 ] = projY; f32[ 23 ] = this.errorThresholdPx;
		f32[ 24 ] = this.swClusterThresholdPx;
		f32[ 25 ] = clearRgb[ 0 ]; f32[ 26 ] = clearRgb[ 1 ]; f32[ 27 ] = clearRgb[ 2 ];

		u32[ 28 ] = dev.getDescriptorIndex( this._instanceBuffer, 'srv' );
		u32[ 29 ] = this.pagePool.poolSrvTableIndex;
		u32[ 30 ] = dev.getDescriptorIndex( this._buffers.visibleClusters, 'uav' );
		u32[ 31 ] = dev.getDescriptorIndex( this._buffers.indirectArgs, 'uav' );
		u32[ 32 ] = dev.getDescriptorIndex( this._buffers.swQueue, 'uav' );
		u32[ 33 ] = dev.getDescriptorIndex( this._buffers.hwQueue, 'uav' );
		u32[ 34 ] = this._visBuf ? dev.getDescriptorIndex( this._visBuf, 'uav' ) : 0;
		u32[ 35 ] = frameTarget ? dev.getDescriptorIndex( frameTarget, 'uav' ) : 0;
		u32[ 36 ] = vgMeshes.length;
		u32[ 37 ] = this.maxVisibleClusters;
		u32[ 38 ] = this.pagePool.slotSizeBytes;
		u32[ 39 ] = ( this.useInt64Atomics ? 1 : 0 ) | ( ( debugMode & 3 ) << 1 );
		u32[ 40 ] = this._fallbackVisId ? dev.getDescriptorIndex( this._fallbackVisId, 'srv' ) : 0;
		u32[ 41 ] = this._fallbackDepth ? dev.getDescriptorIndex( this._fallbackDepth, 'srv' ) : 0;
		u32[ 42 ] = totalGroups;
		u32[ 43 ] = 0;

		const cullConstants = Array.from( u32 );
		// 1. Reset indirect counters & clear VisBuffer.
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.visibleClusters, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.swQueue, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.hwQueue, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.resetCounters,
			workgroups: [ 1, 1, 1 ],
			constants: cullConstants,
			explicitSync: true,
		} );
		if ( this.useInt64Atomics ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._visBuf, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.clearVisBuf,
				workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
				constants: cullConstants,
				explicitSync: true,
			} );

		}

		encoder.barrier( [
			{ kind: BarrierKind.UAV, resourceKind: BarrierResourceKind.BUFFER, buffer: this._buffers.indirectArgs },
		] );

		// 2. GPU DAG Cut & SW/HW cluster routing.
		encoder.dispatchCompute( {
			pipeline: this._pipelines.cullGroups,
			workgroups: [ Math.ceil( totalGroups / 64 ), 1, 1 ],
			constants: cullConstants,
			explicitSync: true,
		} );

		// Switch visibleClusters & queues to SRV, indirectArgs to INDIRECT_ARGUMENT.
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.indirectArgs, state: ResourceState.INDIRECT_ARGUMENT },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.visibleClusters, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.swQueue, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.hwQueue, state: ResourceState.SHADER_READ_ALL },
		] );

		u32[ 30 ] = dev.getDescriptorIndex( this._buffers.visibleClusters, 'srv' );
		u32[ 32 ] = dev.getDescriptorIndex( this._buffers.swQueue, 'srv' );
		u32[ 33 ] = dev.getDescriptorIndex( this._buffers.hwQueue, 'srv' );
		const rasterConstants = Array.from( u32 );

		// 3. Hybrid SW Compute + HW Mesh Shader VisBuffer rasterization.
		if ( this.useInt64Atomics ) {

			encoder.barrier( [
				{ kind: BarrierKind.UAV, resourceKind: BarrierResourceKind.BUFFER, buffer: this._visBuf },
			] );
			encoder.executeIndirect( {
				kind: 'compute',
				pipeline: this._pipelines.swRaster,
				argsBuffer: this._buffers.indirectArgs,
				argsOffsetBytes: 0,
				maxCommandCount: 1,
				constants: rasterConstants,
				explicitSync: true,
			} );
			encoder.beginRenderPass( { colors: [], depth: null, width, height } );
			encoder.setViewportScissor( { x: 0, y: 0, width, height } );
			encoder.executeIndirect( {
				kind: 'mesh',
				pipeline: this._pipelines.hwInt64Mesh,
				argsBuffer: this._buffers.indirectArgs,
				argsOffsetBytes: 16,
				maxCommandCount: 1,
				constants: rasterConstants,
				explicitSync: true,
			} );
			encoder.endRenderPass();
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._visBuf, state: ResourceState.SHADER_READ_ALL },
			] );
			u32[ 34 ] = dev.getDescriptorIndex( this._visBuf, 'srv' );

		} else {

			encoder.beginRenderPass( {
				colors: [ { texture: this._fallbackVisId, loadOp: 'clear', clear: [ 0, 0, 0, 0 ] } ],
				depth: { texture: this._fallbackDepth, loadOp: 'clear', clear: 0 },
			} );
			encoder.setViewportScissor( { x: 0, y: 0, width, height } );
			encoder.executeIndirect( {
				kind: 'mesh',
				pipeline: this._pipelines.hwFallbackMesh,
				argsBuffer: this._buffers.indirectArgs,
				argsOffsetBytes: 16,
				maxCommandCount: 1,
				constants: rasterConstants,
				explicitSync: true,
			} );
			encoder.endRenderPass();

		}

		// 4. Diagnostic Visualization -> frameTarget.
		if ( frameTarget ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: frameTarget, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.debugVisualize,
				workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
				constants: Array.from( u32 ),
				explicitSync: true,
			} );
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: frameTarget, state: ResourceState.SHADER_READ_ALL },
			] );
			if ( renderState ) renderState.targetsPrepopulated = true;

		}

		return true;

	}

	/**
	 * Reads back the most recent frame's GPU SW/HW cluster routing counts asynchronously.
	 * @returns {Promise<{ swClusters: number, hwClusters: number, totalVisibleClusters: number }>} Surviving cluster counts.
	 */
	async readStatsAsync() {

		if ( ! this._buffers.indirectArgs || ! this.device?.readbackBufferAsync ) {

			return { swClusters: 0, hwClusters: 0, totalVisibleClusters: 0 };

		}

		const bytes = await this.device.readbackBufferAsync( this._buffers.indirectArgs, 0, 32 );
		const view = new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );
		return {
			swClusters: view.getUint32( 0, true ),
			hwClusters: view.getUint32( 16, true ),
			totalVisibleClusters: view.getUint32( 28, true ),
		};

	}

	/**
	 * Releases all GPU pipelines, shaders, buffers, and the page pool.
	 * @returns {void}
	 */
	dispose() {

		if ( ! this.device ) return;
		for ( const pso of Object.values( this._pipelines ) ) this.device.destroy( pso );
		for ( const shader of this._shaders ) this.device.destroy( shader );
		for ( const buf of Object.values( this._buffers ) ) this.device.destroy( buf );
		if ( this._visBuf ) this.device.destroy( this._visBuf );
		if ( this._fallbackVisId ) this.device.destroy( this._fallbackVisId );
		if ( this._fallbackDepth ) this.device.destroy( this._fallbackDepth );
		if ( this._instanceBuffer ) this.device.destroy( this._instanceBuffer );
		this.pagePool?.dispose();
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._visBuf = this._fallbackVisId = this._fallbackDepth = this._instanceBuffer = null;
		this.compiled = false;

	}

}
