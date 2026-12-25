import {
	BlendMode,
	BufferUsage,
	CullMode,
	DepthFunc,
	GpuTextureFormat,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { waitShaderDiagnostic } from '../../src/renderer/UniformPacker.mjs';
import {
	VG_CLEAR_PAGE_SEEN_HLSL,
	VG_CLEAR_VISBUF_HLSL,
	VG_CULL_CLUSTERS_HLSL,
	VG_CULL_INSTANCES_HLSL,
	VG_POST_CULL_CLUSTERS_HLSL,
	VG_SYNC_ARGS_HLSL,
} from './VirtualGeometryCullShaders.mjs';
import {
	VG_DEBUG_VISUALIZE_HLSL,
	VG_HW_MESH_HLSL,
	VG_HW_PS_FALLBACK_HLSL,
	VG_HW_PS_INT64_HLSL,
	VG_SW_RASTER_HLSL,
} from './VirtualGeometryRasterShaders.mjs';

/**
 * Byte stride of one VgDrawBatch struct.
 * @type {number}
 */
export const VG_BATCH_STRIDE_BYTES = 128;

/**
 * Word stride of one VgDrawBatch struct.
 * @type {number}
 */
export const VG_BATCH_STRIDE_WORDS = VG_BATCH_STRIDE_BYTES / 4;

const ACTIVE_INSTANCE_STRIDE_BYTES = 96;
const VISIBLE_CLUSTER_STRIDE_BYTES = 32;

/**
 * Compiles SM 6.6 compute and mesh pipelines used by VirtualGeometryPass.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
 * @param {boolean} useInt64Atomics - Whether 64-bit descriptor-heap atomics are enabled.
 * @returns {Promise<import('./VirtualGeometryPassPipeline.d.ts').VirtualGeometryPipelineBundle>} Compiled pipelines and shader handles.
 */
export async function compileVirtualGeometryPipelines( device, useInt64Atomics ) {

	const shaders = [];
	const pipelines = {};

	const makeShader = async ( label, source, stage, entryPoint, target ) => {

		const shader = device.createShaderModule( {
			source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3,
		} );
		await waitShaderDiagnostic( device, shader, label );
		shaders.push( shader );
		return shader;

	};

	const makeCompute = async ( label, source, entryPoint ) => {

		const shader = await makeShader( label, source, 'compute', entryPoint, 'cs_6_6' );
		const pso = device.createComputePipeline( { shader, bindless: true } );
		if ( ! pso?.handle ) throw new Error( `Failed creating compute pipeline: ${label}` );
		return pso;

	};

	pipelines.syncArgs = await makeCompute( 'VG SyncArgsCS', VG_SYNC_ARGS_HLSL, 'SyncArgsCS' );
	pipelines.clearPageSeen = await makeCompute( 'VG ClearPageSeenCS', VG_CLEAR_PAGE_SEEN_HLSL, 'ClearPageSeenCS' );
	pipelines.cullInstances = await makeCompute( 'VG CullInstancesCS', VG_CULL_INSTANCES_HLSL, 'CullInstancesCS' );
	pipelines.cullGroups = await makeCompute( 'VG CullGroupsCS', VG_CULL_CLUSTERS_HLSL, 'CullGroupsCS' );
	pipelines.postCullClusters = await makeCompute( 'VG PostCullClustersCS', VG_POST_CULL_CLUSTERS_HLSL, 'PostCullClustersCS' );

	const hwMs = await makeShader( 'VG HwRasterMS', VG_HW_MESH_HLSL, 'mesh', 'HwRasterMS', 'ms_6_6' );
	if ( useInt64Atomics ) {

		pipelines.clearVisBuf = await makeCompute( 'VG ClearVisBufCS', VG_CLEAR_VISBUF_HLSL, 'ClearVisBufCS' );
		pipelines.swRaster = await makeCompute( 'VG SwRasterCS', VG_SW_RASTER_HLSL, 'SwRasterCS' );
		const hwPs = await makeShader( 'VG HwRasterInt64PS', VG_HW_PS_INT64_HLSL, 'fragment', 'HwRasterInt64PS', 'ps_6_6' );
		pipelines.hwInt64Mesh = device.createMeshPipeline( {
			meshShader: hwMs, pixelShader: hwPs, colorFormats: [], depthFormat: GpuTextureFormat.INVALID,
			depthTest: false, depthWrite: false, blendMode: BlendMode.OPAQUE, cullMode: CullMode.BACK,
		} );

	} else {

		const fbPs = await makeShader( 'VG HwRasterFallbackPS', VG_HW_PS_FALLBACK_HLSL, 'fragment', 'HwRasterFallbackPS', 'ps_6_6' );
		pipelines.hwFallbackMesh = device.createMeshPipeline( {
			meshShader: hwMs, pixelShader: fbPs, colorFormats: [ GpuTextureFormat.R32_UINT ],
			depthFormat: GpuTextureFormat.D32_FLOAT, depthTest: true, depthWrite: true,
			depthCompare: DepthFunc.GREATER_EQUAL, blendMode: BlendMode.OPAQUE, cullMode: CullMode.BACK,
		} );

	}

	const dbgSrc = ( useInt64Atomics ? '#define VG_USE_INT64_VISBUF 1\n' : '' ) + VG_DEBUG_VISUALIZE_HLSL;
	pipelines.debugVisualize = await makeCompute( 'VG DebugVisualizeCS', dbgSrc, 'DebugVisualizeCS' );
	return { pipelines, shaders };

}

/**
 * Allocates the separated UAV counters, INDIRECT_ARGUMENT dispatchArgs, instance, and cluster buffers.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
 * @param {number} maxActiveInstances - Maximum active instances per frame.
 * @param {number} maxVisibleClusters - Maximum visible clusters per frame.
 * @returns {import('./VirtualGeometryPassPipeline.d.ts').VirtualGeometryCoreBuffers} Allocated GPU buffers.
 */
export function allocateVirtualGeometryBuffers( device, maxActiveInstances, maxVisibleClusters ) {

	const makeBuf = ( label, sizeBytes, stride, usage ) => {

		const buf = device.createBuffer( { sizeBytes, usage, structureStride: stride, bindless: true, label } );
		if ( ! buf?.handle ) throw new Error( `VirtualGeometryPass failed allocating ${label}` );
		return buf;

	};

	const queueBytes = maxVisibleClusters * 4;
	return {
		counters: makeBuf(
			'VG Counters', 64, 0,
			BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
		),
		dispatchArgs: makeBuf(
			'VG DispatchArgs', 96, 0,
			BufferUsage.STORAGE | BufferUsage.INDIRECT_ARGUMENT | BufferUsage.COPY_DST,
		),
		activeInstances: makeBuf(
			'VG ActiveInstances', maxActiveInstances * ACTIVE_INSTANCE_STRIDE_BYTES,
			ACTIVE_INSTANCE_STRIDE_BYTES, BufferUsage.STORAGE,
		),
		occludedInstances: makeBuf(
			'VG OccludedInstances', maxActiveInstances * 8, 8, BufferUsage.STORAGE,
		),
		visibleClusters: makeBuf(
			'VG VisibleClusters', maxVisibleClusters * VISIBLE_CLUSTER_STRIDE_BYTES,
			VISIBLE_CLUSTER_STRIDE_BYTES, BufferUsage.STORAGE,
		),
		postClusters: makeBuf(
			'VG PostClusters', maxVisibleClusters * VISIBLE_CLUSTER_STRIDE_BYTES,
			VISIBLE_CLUSTER_STRIDE_BYTES, BufferUsage.STORAGE,
		),
		swQueue: makeBuf( 'VG SwClusterQueue', queueBytes, 4, BufferUsage.STORAGE ),
		hwQueue: makeBuf( 'VG HwClusterQueue', queueBytes, 4, BufferUsage.STORAGE ),
	};

}

/**
 * Allocates VisBuffer storage (8x8-tiled 64-bit buffer or fallback D32 + R32 textures).
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
 * @param {boolean} useInt64Atomics - Whether 64-bit VisBuffer is used.
 * @param {number} width - Render viewport width.
 * @param {number} height - Render viewport height.
 * @returns {import('./VirtualGeometryPassPipeline.d.ts').VirtualGeometryVisTargets} Allocated VisBuffer resources.
 */
export function createVirtualGeometryVisTargets( device, useInt64Atomics, width, height ) {

	if ( useInt64Atomics ) {

		const totalPixels = ( ( width + 7 ) >> 3 ) * ( ( height + 7 ) >> 3 ) * 64;
		const visBuf = device.createBuffer( {
			sizeBytes: totalPixels * 8,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
			structureStride: 8, bindless: true, label: `VG 64-bit VisBuffer ${width}x${height}`,
		} );
		return { visBuf, fallbackVisId: null, fallbackDepth: null };

	}

	const fallbackVisId = device.createTexture( {
		width, height, format: GpuTextureFormat.R32_UINT,
		usage: TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED,
		bindless: true, label: `VG Fallback VisID ${width}x${height}`,
	} );
	const fallbackDepth = device.createTexture( {
		width, height, format: GpuTextureFormat.D32_FLOAT,
		usage: TextureUsage.DEPTH_STENCIL | TextureUsage.SAMPLED,
		bindless: true, label: `VG Fallback RevZ Depth ${width}x${height}`,
	} );
	return { visBuf: null, fallbackVisId, fallbackDepth };

}

/**
 * Packs active VirtualGeometryMesh and InstancedVirtualGeometryMesh objects into the GPU batch buffer.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
 * @param {import('./VirtualGeometryMesh.mjs').VirtualGeometryMesh[]} meshes - Visible virtual geometry meshes.
 * @param {Float32Array} batchF32 - Scratch float view of batch buffer.
 * @param {Uint32Array} batchU32 - Scratch uint32 view of batch buffer.
 * @param {import('@casimir-gpu/gpu').GpuResource<'buffer'>} batchBuffer - Target GPU batch buffer.
 * @returns {number} Total linear instance count across all batches.
 */
export function packAndUploadDrawBatches( device, meshes, batchF32, batchU32, batchBuffer ) {

	let instCursor = 0;
	for ( let i = 0; i < meshes.length; i ++ ) {

		const mesh = meshes[ i ];
		const h = mesh.asset.header;
		const base = i * VG_BATCH_STRIDE_WORDS;
		const instSync = mesh.isInstancedVirtualGeometryMesh ? mesh.syncInstanceBuffers( device ) : null;
		const instCount = instSync ? instSync.count : 1;
		batchF32.set( mesh.matrixWorld.elements, base );
		batchF32[ base + 16 ] = h.boundsMin[ 0 ];
		batchF32[ base + 17 ] = h.boundsMin[ 1 ];
		batchF32[ base + 18 ] = h.boundsMin[ 2 ];
		batchF32[ base + 19 ] = h.quantStep;
		batchU32[ base + 20 ] = mesh.asset.srvIndices.groupTable;
		batchU32[ base + 21 ] = mesh.asset.srvIndices.pageTable;
		batchU32[ base + 22 ] = h.totalGroupCount;
		batchU32[ base + 23 ] = ( ( mesh.asset.id & 0xffff ) << 16 ) |
			( mesh.frustumCulled ? 1 : 0 ) | ( mesh.coneCulling ? 2 : 0 );
		batchU32[ base + 24 ] = instSync ? instSync.currSrv : 0;
		batchU32[ base + 25 ] = instCursor;
		batchU32[ base + 26 ] = instCount;
		batchF32[ base + 27 ] = mesh.errorScale;
		batchF32[ base + 28 ] = h.boundsCenter[ 0 ];
		batchF32[ base + 29 ] = h.boundsCenter[ 1 ];
		batchF32[ base + 30 ] = h.boundsCenter[ 2 ];
		batchF32[ base + 31 ] = h.boundsRadius;
		instCursor += instCount;

	}

	device.writeBuffer(
		batchBuffer, 0,
		new Uint8Array( batchF32.buffer, 0, meshes.length * VG_BATCH_STRIDE_BYTES ),
	);
	return instCursor;

}
