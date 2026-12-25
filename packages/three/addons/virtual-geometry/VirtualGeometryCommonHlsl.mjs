/**
 * Shared HLSL SM 6.6 data structures, 64-DWORD root constants, and bit-exact
 * cluster vertex decode/projection helpers for Casimir Virtual Geometry.
 * @type {string}
 */
export const VG_COMMON_HLSL = `
cbuffer VgFrameUniforms : register(b0) {
	float4x4 viewProjRevZ;     // 0..15: current-frame Reversed-Z viewProj
	float4 cameraPosNear;      // 16..19: xyz = camera world pos, w = nearPlane
	float4 viewportProj;       // 20..23: x = W, y = H, z = projY, w = errorThresholdPx
	float4 swAndClear;         // 24..27: x = swClusterThresholdPx, yzw = clearColorRGB
	uint4 buffers0;            // 28..31: x = drawBatchSrv, y = poolSrvTableSrv, z = visibleClustersIdx, w = countersUav
	uint4 buffers1;            // 32..35: x = swQueueIdx, y = hwQueueIdx, z = visBufIdx, w = outputTargetOrArgsUav
	uint4 params0;             // 36..39: x = batchCount, y = activeOrVisCap, z = slotSizeBytes, w = flags
	uint4 fallbackSrvs;        // 40..43: x = fallbackVisIdSrv, y = fallbackDepthSrv, z = hzbBufSrv, w = hzbMipInfoSrv
	uint4 hzbAndQueues;        // 44..47: x = hzbMipCount|(maxGroupTilesY<<16), y = activeInstancesIdx, z = postClustersIdx, w = occludedInstancesIdx
	float4x4 hzbViewProjRevZ;  // 48..63: MainPass = prevViewProjRevZ, PostPass = currViewProjRevZ
};

// 128-byte draw batch describing one VirtualGeometryMesh or InstancedVirtualGeometryMesh.
struct VgDrawBatch {
	float4x4 worldMatrix;
	float4 quantOriginStep;    // xyz = boundsMin, w = quantStep
	uint groupTableSrv;
	uint pageTableSrv;
	uint groupCount;
	uint instanceFlags;        // bit0 = frustumCull, bit1 = coneCull
	uint instanceMatricesSrv;  // 0 for single VirtualGeometryMesh, >0 for InstancedVirtualGeometryMesh
	uint instanceStart;        // global linear start index across all batches
	uint instanceCount;        // 1 for single mesh, N for instanced mesh
	uint errorScaleBits;       // asfloat(errorScaleBits)
	float4 boundsSphere;       // xyz = local center, w = local radius
};

// 96-byte GPU-culled active instance with pre-composed world transform.
struct VgActiveInstance {
	float4x4 model;
	float4 quantOriginStep;
	uint batchId;
	uint localInstanceIdx;
	float worldMaxScale;
	float errorScale;
};

struct VgGroupDesc {
	float3 simplifiedCenter;
	float simplifiedRadius;
	float simplifiedError;
	uint depth;
	uint pageId;
	uint localClusterStart;
	uint clusterCount;
	uint materialSlot;
	uint flags;
	uint reserved;
};

struct VgVisibleCluster {
	uint instanceId;           // index into activeInstances[]
	uint pagePoolSlot;
	uint localClusterIdx;
	uint depthAndFlags;        // bits 0..7 = depth, bit 8 = isSw, bits 16..31 = materialSlot
	uint globalClusterId;
	uint pad0;
	uint pad1;
	uint pad2;
};

struct VgClusterHeader {
	float3 boundsCenter;
	float boundsRadius;
	float3 coneAxis;
	float coneCutoff;
	int refinedGroup;
	uint groupIndex;
	uint materialSlot;
	uint vertexCount;
	uint triangleCount;
	uint vertexStart;
	uint triangleStart;
	uint flags;
};

uint VgVisBufIndex(uint2 px, uint viewportW) {
	uint tilesX = (viewportW + 7u) >> 3u;
	uint tileX = px.x >> 3u;
	uint tileY = px.y >> 3u;
	return ((tileY * tilesX + tileX) << 6u) | ((px.y & 7u) << 3u) | (px.x & 7u);
}

void VgDecodePageBase(uint pagePoolSlot, uint slotSizeBytes, out uint chunkSrv, out uint pageBaseOffset) {
	StructuredBuffer<uint> poolTable = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.y)];
	uint chunkIdx = pagePoolSlot >> 20u;
	uint slotInChunk = pagePoolSlot & 0xfffffu;
	chunkSrv = poolTable[chunkIdx];
	pageBaseOffset = slotInChunk * slotSizeBytes;
}

VgClusterHeader VgLoadClusterHeader(ByteAddressBuffer pageBuf, uint pageBase, uint localClusterIdx) {
	uint clustersOffset = pageBuf.Load(pageBase + 20u);
	uint off = pageBase + clustersOffset + localClusterIdx * 64u;
	uint4 w0 = pageBuf.Load4(off + 0u);
	uint4 w1 = pageBuf.Load4(off + 16u);
	uint4 w2 = pageBuf.Load4(off + 32u);
	uint4 w3 = pageBuf.Load4(off + 48u);
	VgClusterHeader h;
	h.boundsCenter = asfloat(w0.xyz);
	h.boundsRadius = asfloat(w0.w);
	h.coneAxis = asfloat(w1.xyz);
	h.coneCutoff = asfloat(w1.w);
	h.refinedGroup = asint(w2.x);
	h.groupIndex = w2.y;
	h.materialSlot = w2.z;
	h.vertexCount = w2.w;
	h.triangleCount = w3.x;
	h.vertexStart = w3.y;
	h.triangleStart = w3.z;
	h.flags = w3.w;
	return h;
}

// Bit-exact vertex decode + transform shared by SW Compute and HW Mesh Shader.
precise float4 VgEvalClusterVertexClip(
	ByteAddressBuffer pageBuf,
	uint pageBase,
	uint pageFlags,
	uint positionsOffset,
	int3 pageGridBase,
	uint vertexIndex,
	VgActiveInstance inst) {
	precise float3 localPos;
	if ((pageFlags & 4u) != 0u) {
		uint3 raw = pageBuf.Load3(pageBase + positionsOffset + vertexIndex * 12u);
		localPos = asfloat(raw);
	} else {
		uint2 raw = pageBuf.Load2(pageBase + positionsOffset + vertexIndex * 8u);
		int3 q = int3(raw.x & 0xffffu, raw.x >> 16u, raw.y & 0xffffu);
		localPos = inst.quantOriginStep.xyz + float3(pageGridBase + q) * inst.quantOriginStep.w;
	}
	precise float4 worldPos = mul(inst.model, float4(localPos, 1.0f));
	precise float4 clipPos = mul(viewProjRevZ, worldPos);
	return clipPos;
}
`;
