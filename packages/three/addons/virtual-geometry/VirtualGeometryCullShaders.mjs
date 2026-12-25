/**
 * Shared HLSL SM 6.6 data structures, bit-exact vertex decoding, and
 * GPU DAG Cut + cluster culling shaders for Casimir Virtual Geometry.
 */

/**
 * Shared HLSL structs and bit-exact cluster vertex decode/projection helpers.
 * @type {string}
 */
export const VG_COMMON_HLSL = `
cbuffer VgFrameUniforms : register(b0) {
	float4x4 viewProjRevZ;
	float4 cameraPosNear;     // xyz = camera world pos, w = nearPlane
	float4 viewportProj;      // x = viewportW, y = viewportH, z = projY, w = errorThresholdPx
	float4 swAndClear;        // x = swClusterThresholdPx, yzw = clearColorRGB
	uint4 buffers0;           // x = instanceBufSrv, y = poolSrvTableSrv, z = visibleClustersIdx, w = indirectArgsIdx
	uint4 buffers1;           // x = swQueueIdx, y = hwQueueIdx, z = visBufIdx, w = outputTargetUav
	uint4 params0;            // x = instanceCount, y = maxVisibleClusters, z = slotSizeBytes, w = flags
	uint4 fallbackSrvs;       // x = fallbackVisIdSrv, y = fallbackDepthSrv, z = totalWorkItems, w = reserved
};

struct VgInstanceDesc {
	float4x4 model;
	float4 quantOriginStep;   // xyz = boundsMin, w = quantStep
	uint groupTableSrv;
	uint pageTableSrv;
	uint groupCount;
	uint instanceFlags;       // bit0 = frustumCull, bit1 = coneCull
	float4 instanceParams;    // x = maxScale, y = errorScale, z = materialBase, w = assetId
	float4 boundsSphere;      // xyz = local center, w = local radius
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
	uint instanceId;
	uint pagePoolSlot;
	uint localClusterIdx;
	uint depthAndFlags;       // bits 0..7 = depth, bit 8 = isSw, bits 16..31 = materialSlot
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
	VgInstanceDesc inst) {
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

/**
 * Compute shader resetting per-frame indirect dispatch arguments and counters.
 * @type {string}
 */
export const VG_RESET_COUNTERS_HLSL = `
${VG_COMMON_HLSL}
[numthreads(1, 1, 1)]
void ResetCountersCS(uint3 tid : SV_DispatchThreadID) {
	if (tid.x != 0u) return;
	RWByteAddressBuffer indirectArgs = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];
	// Bytes 0..11: SW Compute DispatchArgs { swCount, 1, 1 }
	indirectArgs.Store4(0u, uint4(0u, 1u, 1u, 0u));
	// Bytes 16..27: HW Mesh DispatchArgs { hwCount, 1, 1 }, word 7 = totalVisibleClusters
	indirectArgs.Store4(16u, uint4(0u, 1u, 1u, 0u));
}
`;

/**
 * Compute shader clearing the 8x8-tiled 64-bit VisBuffer to 0ull.
 * @type {string}
 */
export const VG_CLEAR_VISBUF_HLSL = `
${VG_COMMON_HLSL}
[numthreads(8, 8, 1)]
void ClearVisBufCS(uint3 tid : SV_DispatchThreadID) {
	uint vw = uint(viewportProj.x);
	uint vh = uint(viewportProj.y);
	if (tid.x >= vw || tid.y >= vh) return;
	RWStructuredBuffer<uint64_t> visBuf = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.z)];
	visBuf[VgVisBufIndex(tid.xy, vw)] = 0ull;
}
`;

/**
 * Compute shader evaluating clusterlod.h DAG Cut, frustum/cone culling, and SW/HW routing.
 * @type {string}
 */
export const VG_CULL_CLUSTERS_HLSL = `
${VG_COMMON_HLSL}

bool VgSphereOutsidePlane(float4 plane, float3 center, float radius) {
	float lenSq = dot(plane.xyz, plane.xyz);
	if (lenSq < 1.0e-10f) return false;
	return (dot(plane.xyz, center) + plane.w) < -radius * sqrt(lenSq);
}

float VgProjectErrorPx(float3 localCenter, float localRadius, float localError, VgInstanceDesc inst) {
	if (localError >= 1.0e30f) return 1.0e30f;
	float3 worldCenter = mul(inst.model, float4(localCenter, 1.0f)).xyz;
	float worldRadius = localRadius * inst.instanceParams.x;
	float worldError = localError * inst.instanceParams.x * inst.instanceParams.y;
	float dist = max(length(worldCenter - cameraPosNear.xyz) - worldRadius, max(cameraPosNear.w, 0.001f));
	return (worldError / dist) * (viewportProj.z * 0.5f) * viewportProj.y;
}

float3 VgTransformNormal(float4x4 m, float3 n) {
	float3 m0 = float3(m[0].x, m[0].y, m[0].z);
	float3 m1 = float3(m[1].x, m[1].y, m[1].z);
	float3 m2 = float3(m[2].x, m[2].y, m[2].z);
	float3 c0 = cross(m1, m2);
	float3 c1 = cross(m2, m0);
	float3 c2 = cross(m0, m1);
	float det = dot(m0, c0);
	float3 t = n.x * c0 + n.y * c1 + n.z * c2;
	if (det < 0.0f) t = -t;
	float len = length(t);
	return len > 1.0e-7f ? (t / len) : float3(0.0f, 1.0f, 0.0f);
}

[numthreads(64, 1, 1)]
void CullGroupsCS(uint3 tid : SV_DispatchThreadID) {
	uint workId = tid.x;
	if (workId >= fallbackSrvs.z) return;

	// Work item layout: linear over (instanceId, groupIdx) via uniform prefix scan in params.
	StructuredBuffer<VgInstanceDesc> instances = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.x)];
	uint instanceId = 0u;
	uint groupIdx = workId;
	uint instCount = params0.x;
	for (uint i = 0u; i < instCount; ++i) {
		uint gc = instances[i].groupCount;
		if (groupIdx < gc) {
			instanceId = i;
			break;
		}
		groupIdx -= gc;
	}
	if (instanceId >= instCount) return;

	VgInstanceDesc inst = instances[instanceId];
	if (groupIdx >= inst.groupCount) return;

	StructuredBuffer<VgGroupDesc> groupTable = ResourceDescriptorHeap[NonUniformResourceIndex(inst.groupTableSrv)];
	StructuredBuffer<uint> pageTable = ResourceDescriptorHeap[NonUniformResourceIndex(inst.pageTableSrv)];
	VgGroupDesc g = groupTable[groupIdx];

	uint pagePoolSlot = pageTable[g.pageId];
	if (pagePoolSlot == 0xffffffffu) return;

	// 1. Check parent group error threshold (clusterlod.h rule 1).
	float parentErrPx = VgProjectErrorPx(g.simplifiedCenter, g.simplifiedRadius, g.simplifiedError, inst);
	if (parentErrPx <= viewportProj.w) return;

	uint chunkSrv = 0u;
	uint pageBase = 0u;
	VgDecodePageBase(pagePoolSlot, params0.z, chunkSrv, pageBase);
	ByteAddressBuffer pageBuf = ResourceDescriptorHeap[NonUniformResourceIndex(chunkSrv)];

	RWStructuredBuffer<VgVisibleCluster> visibleClusters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.z)];
	RWByteAddressBuffer indirectArgs = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];
	RWStructuredBuffer<uint> swQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.x)];
	RWStructuredBuffer<uint> hwQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.y)];

	float4 row0 = viewProjRevZ[0];
	float4 row1 = viewProjRevZ[1];
	float4 row2 = viewProjRevZ[2];
	float4 row3 = viewProjRevZ[3];
	bool useInt64 = (params0.w & 1u) != 0u;
	bool frustumEnabled = (inst.instanceFlags & 1u) != 0u;
	bool coneEnabled = (inst.instanceFlags & 2u) != 0u;

	for (uint ci = 0u; ci < g.clusterCount; ++ci) {
		uint localClusterIdx = g.localClusterStart + ci;
		VgClusterHeader cl = VgLoadClusterHeader(pageBuf, pageBase, localClusterIdx);

		// 2. Check refined child group threshold + residency (clusterlod.h rule 2, crack-free).
		if (cl.refinedGroup >= 0) {
			VgGroupDesc childG = groupTable[uint(cl.refinedGroup)];
			uint childSlot = pageTable[childG.pageId];
			if (childSlot != 0xffffffffu) {
				float childErrPx = VgProjectErrorPx(
					childG.simplifiedCenter, childG.simplifiedRadius, childG.simplifiedError, inst);
				if (childErrPx > viewportProj.w) continue;
			}
		}

		float3 worldCenter = mul(inst.model, float4(cl.boundsCenter, 1.0f)).xyz;
		float worldRadius = cl.boundsRadius * inst.instanceParams.x;

		// 3. Reversed-Z Frustum Sphere Cull (Left, Right, Bottom, Top, Near[row3-row2], Far[row2]).
		if (frustumEnabled) {
			bool inside = !VgSphereOutsidePlane(row3 + row0, worldCenter, worldRadius);
			inside = inside && !VgSphereOutsidePlane(row3 - row0, worldCenter, worldRadius);
			inside = inside && !VgSphereOutsidePlane(row3 + row1, worldCenter, worldRadius);
			inside = inside && !VgSphereOutsidePlane(row3 - row1, worldCenter, worldRadius);
			inside = inside && !VgSphereOutsidePlane(row2, worldCenter, worldRadius);
			inside = inside && !VgSphereOutsidePlane(row3 - row2, worldCenter, worldRadius);
			if (!inside) continue;
		}

		// 4. Backface Normal Cone Cull (meshoptimizer singularity-free perspective sphere formula).
		if (coneEnabled && (cl.flags & 4u) == 0u && cl.coneCutoff < 0.999f) {
			float3 away = worldCenter - cameraPosNear.xyz;
			float dist = length(away);
			if (dist > 0.0001f) {
				float3 worldCone = VgTransformNormal(inst.model, cl.coneAxis);
				if (dot(away, worldCone) >= cl.coneCutoff * dist + worldRadius) continue;
			}
		}

		// 5. SW vs HW Cluster Routing: micro-clusters -> SW Compute, large or near-clipped -> HW Mesh Shader.
		float distToCam = length(worldCenter - cameraPosNear.xyz);
		bool nearClipped = (distToCam - worldRadius) <= max(cameraPosNear.w * 2.0f, 0.05f);
		float diameterPx = (2.0f * worldRadius / max(distToCam - worldRadius, max(cameraPosNear.w, 0.001f))) *
			(viewportProj.z * 0.5f) * viewportProj.y;
		bool routeSw = useInt64 && !nearClipped && (diameterPx <= swAndClear.x);

		uint visSlot = 0u;
		indirectArgs.InterlockedAdd(28u, 1u, visSlot);
		if (visSlot >= params0.y) break;

		VgVisibleCluster vc;
		vc.instanceId = instanceId;
		vc.pagePoolSlot = pagePoolSlot;
		vc.localClusterIdx = localClusterIdx;
		vc.depthAndFlags = (g.depth & 0xffu) | (routeSw ? 0x100u : 0u) | ((cl.materialSlot & 0xffffu) << 16u);
		vc.globalClusterId = (groupIdx * 131u) ^ (localClusterIdx * 977u) ^ (instanceId * 4099u);
		vc.pad0 = 0u;
		vc.pad1 = 0u;
		vc.pad2 = 0u;
		visibleClusters[visSlot] = vc;

		if (routeSw) {
			uint swIdx = 0u;
			indirectArgs.InterlockedAdd(0u, 1u, swIdx);
			swQueue[swIdx] = visSlot;
		} else {
			uint hwIdx = 0u;
			indirectArgs.InterlockedAdd(16u, 1u, hwIdx);
			hwQueue[hwIdx] = visSlot;
		}
	}
}
`;
