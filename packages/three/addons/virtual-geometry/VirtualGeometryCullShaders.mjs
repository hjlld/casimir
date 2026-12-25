import { VG_COMMON_HLSL } from './VirtualGeometryCommonHlsl.mjs';
import { VG_HZB_SAMPLE_HLSL } from './VirtualGeometryHzbShaders.mjs';

export { VG_COMMON_HLSL };

const CULL_HELPERS_HLSL = `
${VG_HZB_SAMPLE_HLSL}

bool VgSphereOutsidePlane(float4 plane, float3 center, float radius) {
	float lenSq = dot(plane.xyz, plane.xyz);
	if (lenSq < 1.0e-10f) return false;
	return (dot(plane.xyz, center) + plane.w) < -radius * sqrt(lenSq);
}

bool VgSphereInFrustum(float3 worldCenter, float worldRadius) {
	float4 row0 = viewProjRevZ[0];
	float4 row1 = viewProjRevZ[1];
	float4 row2 = viewProjRevZ[2];
	float4 row3 = viewProjRevZ[3];
	bool inside = !VgSphereOutsidePlane(row3 + row0, worldCenter, worldRadius);
	inside = inside && !VgSphereOutsidePlane(row3 - row0, worldCenter, worldRadius);
	inside = inside && !VgSphereOutsidePlane(row3 + row1, worldCenter, worldRadius);
	inside = inside && !VgSphereOutsidePlane(row3 - row1, worldCenter, worldRadius);
	inside = inside && !VgSphereOutsidePlane(row2, worldCenter, worldRadius);
	inside = inside && !VgSphereOutsidePlane(row3 - row2, worldCenter, worldRadius);
	return inside;
}

float VgMatrixMaxScale(float4x4 m) {
	float sx = length(float3(m[0].x, m[1].x, m[2].x));
	float sy = length(float3(m[0].y, m[1].y, m[2].y));
	float sz = length(float3(m[0].z, m[1].z, m[2].z));
	return max(sx, max(sy, max(sz, 1.0e-5f)));
}

float VgProjectErrorPx(float3 localCenter, float localRadius, float localError, VgActiveInstance inst) {
	if (localError >= 1.0e30f) return 1.0e30f;
	float3 worldCenter = mul(inst.model, float4(localCenter, 1.0f)).xyz;
	float worldRadius = localRadius * inst.worldMaxScale;
	float worldError = localError * inst.worldMaxScale * inst.errorScale;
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
`;

/**
 * Single-thread compute shader synchronizing UAV counters into the dedicated
 * INDIRECT_ARGUMENT dispatchArgs buffer (zero D3D12 UAV/INDIRECT state overlap).
 * @type {string}
 */
export const VG_SYNC_ARGS_HLSL = `
${VG_COMMON_HLSL}
[numthreads(1, 1, 1)]
void SyncArgsCS(uint3 tid : SV_DispatchThreadID) {
	if (tid.x != 0u) return;
	RWByteAddressBuffer counters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];
	RWByteAddressBuffer args = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.w)];
	uint mode = (params0.w >> 5u) & 7u;
	uint maxGroupTilesY = max(1u, hzbAndQueues.x >> 16u);

	if (mode == 0u) {
		// Reset all counters and dispatch args.
		counters.Store4(0u, uint4(0u, 0u, 0u, 0u));
		counters.Store4(16u, uint4(0u, 0u, 0u, 0u));
		counters.Store4(32u, uint4(0u, 0u, 0u, 0u));
		counters.Store4(48u, uint4(0u, 0u, 0u, 0u));
		args.Store4(0u, uint4(0u, 1u, 1u, 0u));
		args.Store4(16u, uint4(0u, 1u, 1u, 0u));
		args.Store4(32u, uint4(0u, maxGroupTilesY, 1u, 0u));
		args.Store4(48u, uint4(0u, 1u, 1u, 0u));
		args.Store4(64u, uint4(0u, maxGroupTilesY, 1u, 0u));
		args.Store4(80u, uint4(0u, 1u, 1u, 0u));
	} else if (mode == 1u) {
		// Prepare Main CullGroups dispatch args from counters[3] (mainActiveInstCount).
		uint mainInst = min(counters.Load(12u), 65535u);
		args.Store4(32u, uint4(mainInst, maxGroupTilesY, 1u, 0u));
	} else if (mode == 2u) {
		// Prepare SW Raster & HW Mesh dispatch args from counters[0..1].
		args.Store4(0u, uint4(counters.Load(0u), 1u, 1u, 0u));
		args.Store4(16u, uint4(counters.Load(4u), 1u, 1u, 0u));
	} else if (mode == 3u) {
		// Latch Main telemetry, populate Post instance/cluster args, reset SW/HW counters.
		uint mainSw = counters.Load(0u);
		uint mainHw = counters.Load(4u);
		uint totalVis = counters.Load(8u);
		uint mainInst = counters.Load(12u);
		uint occInst = counters.Load(20u);
		uint occClust = counters.Load(24u);
		counters.Store4(32u, uint4(mainSw, mainHw, 0u, 0u));
		counters.Store4(48u, uint4(totalVis, occInst, occClust, mainInst));
		args.Store4(48u, uint4((occInst + 63u) >> 6u, 1u, 1u, 0u));
		args.Store4(80u, uint4((occClust + 63u) >> 6u, 1u, 1u, 0u));
		counters.Store(0u, 0u);
		counters.Store(4u, 0u);
	} else if (mode == 4u) {
		// Prepare Post CullGroups dispatch args from counters[4] (postActiveInstCount).
		uint postInst = min(counters.Load(16u), 65535u);
		args.Store4(64u, uint4(postInst, maxGroupTilesY, 1u, 0u));
	} else if (mode == 5u) {
		// Finalize telemetry snapshot for async readback.
		bool isPostDone = (params0.w & 16u) != 0u;
		if (isPostDone) {
			counters.Store(40u, counters.Load(0u));
			counters.Store(44u, counters.Load(4u));
			counters.Store(48u, counters.Load(8u));
		} else {
			counters.Store4(32u, uint4(counters.Load(0u), counters.Load(4u), 0u, 0u));
			counters.Store4(48u, uint4(counters.Load(8u), 0u, 0u, counters.Load(12u)));
		}
	}
}
`;

/**
 * Compute shader clearing the 16KB PageSeenBitset, 4KB resident LRU touch bitset,
 * and PageRequestRing atomic counter at the start of each frame.
 * @type {string}
 */
export const VG_CLEAR_PAGE_SEEN_HLSL = `
${VG_COMMON_HLSL}
[numthreads(64, 1, 1)]
void ClearPageSeenCS(uint3 tid : SV_DispatchThreadID) {
	if (tid.x < 4096u && buffers1.z != 0u) {
		RWStructuredBuffer<uint> seenBuf = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.z)];
		seenBuf[tid.x] = 0u;
	}
	if (buffers1.w != 0u) {
		RWByteAddressBuffer reqRing = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.w)];
		if (tid.x == 0u) {
			reqRing.Store4(0u, uint4(0u, 0u, 0u, 0u));
		}
		if (tid.x < 1024u) {
			reqRing.Store(16400u + tid.x * 4u, 0u);
		}
	}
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
 * Compute shader performing GPU-driven instance frustum + Two-Pass HZB culling
 * across single VirtualGeometryMesh and massive InstancedVirtualGeometryMesh batches.
 * @type {string}
 */
export const VG_CULL_INSTANCES_HLSL = `
${VG_COMMON_HLSL}
${CULL_HELPERS_HLSL}

[numthreads(64, 1, 1)]
void CullInstancesCS(uint3 tid : SV_DispatchThreadID) {
	StructuredBuffer<VgDrawBatch> batches = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.x)];
	RWStructuredBuffer<VgActiveInstance> activeInsts = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.y)];
	RWByteAddressBuffer counters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];

	bool isPostPass = (params0.w & 16u) != 0u;
	bool hzbEnabled = (params0.w & 8u) != 0u && fallbackSrvs.z != 0u;
	uint hzbMipCount = hzbAndQueues.x & 0xffffu;
	uint maxActive = params0.y;

	uint batchId = 0u;
	uint localIdx = 0u;

	if (!isPostPass) {
		uint globalIdx = tid.x;
		uint batchCount = params0.x;
		bool found = false;
		for (uint b = 0u; b < batchCount; ++b) {
			uint start = batches[b].instanceStart;
			uint count = batches[b].instanceCount;
			if (globalIdx >= start && globalIdx < start + count) {
				batchId = b;
				localIdx = globalIdx - start;
				found = true;
				break;
			}
		}
		if (!found) return;
	} else {
		uint occCount = counters.Load(20u);
		if (tid.x >= occCount) return;
		StructuredBuffer<uint2> occQueue = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.w)];
		uint2 packed = occQueue[tid.x];
		batchId = packed.x;
		localIdx = packed.y;
	}

	VgDrawBatch batch = batches[batchId];
	float4x4 model = batch.worldMatrix;
	if (batch.instanceMatricesSrv != 0u) {
		StructuredBuffer<float4x4> instMats = ResourceDescriptorHeap[NonUniformResourceIndex(batch.instanceMatricesSrv)];
		model = mul(batch.worldMatrix, instMats[localIdx]);
	}

	float worldScale = VgMatrixMaxScale(model);
	float3 worldCenter = mul(model, float4(batch.boundsSphere.xyz, 1.0f)).xyz;
	float worldRadius = batch.boundsSphere.w * worldScale;

	if (!isPostPass && (batch.instanceFlags & 1u) != 0u) {
		if (!VgSphereInFrustum(worldCenter, worldRadius)) return;
	}

	if (hzbEnabled) {
		bool occluded = VgIsSphereHzbOccluded(
			worldCenter, worldRadius, hzbViewProjRevZ, cameraPosNear.xyz,
			cameraPosNear.w, fallbackSrvs.z, fallbackSrvs.w, hzbMipCount);
		if (occluded) {
			if (!isPostPass) {
				RWStructuredBuffer<uint2> occOut = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.w)];
				uint occSlot = 0u;
				counters.InterlockedAdd(20u, 1u, occSlot);
				if (occSlot < maxActive) {
					occOut[occSlot] = uint2(batchId, localIdx);
				}
			}
			return;
		}
	}

	uint outSlot = 0u;
	if (!isPostPass) {
		counters.InterlockedAdd(12u, 1u, outSlot);
		if (outSlot >= 65535u || outSlot >= maxActive) return;
	} else {
		uint base = counters.Load(12u);
		uint rel = 0u;
		counters.InterlockedAdd(16u, 1u, rel);
		outSlot = base + rel;
		if (rel >= 65535u || outSlot >= maxActive) return;
	}

	VgActiveInstance ai;
	ai.model = model;
	ai.quantOriginStep = batch.quantOriginStep;
	ai.batchId = batchId;
	ai.localInstanceIdx = localIdx;
	ai.worldMaxScale = worldScale;
	ai.errorScale = asfloat(batch.errorScaleBits);
	activeInsts[outSlot] = ai;
}
`;

/**
 * Compute shader executing O(1) per-active-instance DAG Cut, frustum/cone/HZB culling,
 * and SW/HW hybrid queue routing (invoked via ExecuteIndirect from CullInstancesCS).
 * @type {string}
 */
export const VG_CULL_CLUSTERS_HLSL = `
${VG_COMMON_HLSL}
${CULL_HELPERS_HLSL}

[numthreads(64, 1, 1)]
void CullGroupsCS(uint3 groupId : SV_GroupID, uint3 gtid : SV_GroupThreadID) {
	RWByteAddressBuffer counters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];
	bool isPostPass = (params0.w & 16u) != 0u;
	uint activeBase = isPostPass ? counters.Load(12u) : 0u;
	uint activeInstId = activeBase + groupId.x;
	uint groupIdx = groupId.y * 64u + gtid.x;

	StructuredBuffer<VgActiveInstance> activeInsts = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.y)];
	StructuredBuffer<VgDrawBatch> batches = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.x)];
	VgActiveInstance inst = activeInsts[activeInstId];
	VgDrawBatch batch = batches[inst.batchId];
	if (groupIdx >= batch.groupCount) return;

	StructuredBuffer<VgGroupDesc> groupTable = ResourceDescriptorHeap[NonUniformResourceIndex(batch.groupTableSrv)];
	StructuredBuffer<uint> pageTable = ResourceDescriptorHeap[NonUniformResourceIndex(batch.pageTableSrv)];
	VgGroupDesc g = groupTable[groupIdx];

	uint pagePoolSlot = pageTable[g.pageId];
	if (pagePoolSlot == 0xffffffffu) return;

	float parentErrPx = VgProjectErrorPx(g.simplifiedCenter, g.simplifiedRadius, g.simplifiedError, inst);
	if (parentErrPx <= viewportProj.w) return;

	uint assetStreamId = batch.instanceFlags >> 16u;
	if (buffers1.w != 0u) {
		RWByteAddressBuffer reqRing = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.w)];
		uint touchBit = (((pagePoolSlot >> 20u) << 11u) | (pagePoolSlot & 0x7ffu)) & 32767u;
		uint wordOff = 16400u + (touchBit >> 5u) * 4u;
		uint bitMask = 1u << (touchBit & 31u);
		if ((reqRing.Load(wordOff) & bitMask) == 0u) {
			reqRing.InterlockedOr(wordOff, bitMask);
		}
	}

	uint chunkSrv = 0u;
	uint pageBase = 0u;
	VgDecodePageBase(pagePoolSlot, params0.z, chunkSrv, pageBase);
	ByteAddressBuffer pageBuf = ResourceDescriptorHeap[NonUniformResourceIndex(chunkSrv)];

	RWStructuredBuffer<VgVisibleCluster> visibleClusters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.z)];
	RWStructuredBuffer<uint> swQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.x)];
	RWStructuredBuffer<uint> hwQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.y)];

	bool useInt64 = (params0.w & 1u) != 0u;
	bool hzbEnabled = (params0.w & 8u) != 0u && fallbackSrvs.z != 0u;
	uint hzbMipCount = hzbAndQueues.x & 0xffffu;
	bool frustumEnabled = (batch.instanceFlags & 1u) != 0u;
	bool coneEnabled = (batch.instanceFlags & 2u) != 0u;

	for (uint ci = 0u; ci < g.clusterCount; ++ci) {
		uint localClusterIdx = g.localClusterStart + ci;
		VgClusterHeader cl = VgLoadClusterHeader(pageBuf, pageBase, localClusterIdx);

		if (cl.refinedGroup >= 0) {
			VgGroupDesc childG = groupTable[uint(cl.refinedGroup)];
			float childErrPx = VgProjectErrorPx(
				childG.simplifiedCenter, childG.simplifiedRadius, childG.simplifiedError, inst);
			if (childErrPx > viewportProj.w) {
				uint childSlot = pageTable[childG.pageId];
				if (childSlot != 0xffffffffu) {
					continue;
				}
				if (buffers1.z != 0u && buffers1.w != 0u) {
					uint bitIdx = ((assetStreamId * 2654435761u) ^ childG.pageId) & 131071u;
					RWStructuredBuffer<uint> seenBuf = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.z)];
					uint prevWord = 0u;
					uint bitMask = 1u << (bitIdx & 31u);
					InterlockedOr(seenBuf[bitIdx >> 5u], bitMask, prevWord);
					if ((prevWord & bitMask) == 0u) {
						RWByteAddressBuffer reqRing = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.w)];
						uint reqSlot = 0u;
						reqRing.InterlockedAdd(0u, 1u, reqSlot);
						if (reqSlot < 1024u) {
							reqRing.Store4(16u + reqSlot * 16u, uint4(assetStreamId, childG.pageId, asuint(childErrPx), 0u));
						}
					}
				}
			}
		}

		float3 worldCenter = mul(inst.model, float4(cl.boundsCenter, 1.0f)).xyz;
		float worldRadius = cl.boundsRadius * inst.worldMaxScale;

		if (frustumEnabled && !VgSphereInFrustum(worldCenter, worldRadius)) continue;

		if (coneEnabled && (cl.flags & 4u) == 0u && cl.coneCutoff < 0.999f) {
			float3 away = worldCenter - cameraPosNear.xyz;
			float dist = length(away);
			if (dist > 0.0001f) {
				float3 worldCone = VgTransformNormal(inst.model, cl.coneAxis);
				if (dot(away, worldCone) >= cl.coneCutoff * dist + worldRadius) continue;
			}
		}

		float distToCam = length(worldCenter - cameraPosNear.xyz);
		bool nearClipped = (distToCam - worldRadius) <= max(cameraPosNear.w * 2.0f, 0.05f);
		float diameterPx = (2.0f * worldRadius / max(distToCam - worldRadius, max(cameraPosNear.w, 0.001f))) *
			(viewportProj.z * 0.5f) * viewportProj.y;
		bool routeSw = useInt64 && !nearClipped && (diameterPx <= swAndClear.x);

		VgVisibleCluster vc;
		vc.instanceId = activeInstId;
		vc.pagePoolSlot = pagePoolSlot;
		vc.localClusterIdx = localClusterIdx;
		vc.depthAndFlags = (g.depth & 0xffu) | (routeSw ? 0x100u : 0u) | ((cl.materialSlot & 0xffffu) << 16u);
		vc.globalClusterId = (groupIdx * 131u) ^ (localClusterIdx * 977u) ^ (activeInstId * 4099u);
		vc.pad0 = 0u;
		vc.pad1 = 0u;
		vc.pad2 = 0u;

		if (hzbEnabled) {
			bool occluded = VgIsSphereHzbOccluded(
				worldCenter, worldRadius, hzbViewProjRevZ, cameraPosNear.xyz,
				cameraPosNear.w, fallbackSrvs.z, fallbackSrvs.w, hzbMipCount);
			if (occluded) {
				if (!isPostPass) {
					RWStructuredBuffer<VgVisibleCluster> postQueue = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.z)];
					uint postSlot = 0u;
					counters.InterlockedAdd(24u, 1u, postSlot);
					if (postSlot < params0.y) {
						postQueue[postSlot] = vc;
					}
				}
				continue;
			}
		}

		uint visSlot = 0u;
		counters.InterlockedAdd(8u, 1u, visSlot);
		if (visSlot >= params0.y) break;
		visibleClusters[visSlot] = vc;

		if (routeSw) {
			uint swIdx = 0u;
			counters.InterlockedAdd(0u, 1u, swIdx);
			swQueue[swIdx] = visSlot;
		} else {
			uint hwIdx = 0u;
			counters.InterlockedAdd(4u, 1u, hwIdx);
			hwQueue[hwIdx] = visSlot;
		}
	}
}
`;

/**
 * Post-pass compute shader re-testing Main-Pass-occluded clusters against the
 * current-frame HZB and dispatching newly disoccluded clusters to prevent 1-frame flicker.
 * @type {string}
 */
export const VG_POST_CULL_CLUSTERS_HLSL = `
${VG_COMMON_HLSL}
${CULL_HELPERS_HLSL}

[numthreads(64, 1, 1)]
void PostCullClustersCS(uint3 tid : SV_DispatchThreadID) {
	RWByteAddressBuffer counters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.w)];
	uint occCount = counters.Load(24u);
	if (tid.x >= occCount) return;

	StructuredBuffer<VgVisibleCluster> postQueue = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.z)];
	StructuredBuffer<VgActiveInstance> activeInsts = ResourceDescriptorHeap[NonUniformResourceIndex(hzbAndQueues.y)];
	VgVisibleCluster vc = postQueue[tid.x];
	VgActiveInstance inst = activeInsts[vc.instanceId];

	uint chunkSrv = 0u;
	uint pageBase = 0u;
	VgDecodePageBase(vc.pagePoolSlot, params0.z, chunkSrv, pageBase);
	ByteAddressBuffer pageBuf = ResourceDescriptorHeap[NonUniformResourceIndex(chunkSrv)];
	VgClusterHeader cl = VgLoadClusterHeader(pageBuf, pageBase, vc.localClusterIdx);

	float3 worldCenter = mul(inst.model, float4(cl.boundsCenter, 1.0f)).xyz;
	float worldRadius = cl.boundsRadius * inst.worldMaxScale;
	uint hzbMipCount = hzbAndQueues.x & 0xffffu;

	if (VgIsSphereHzbOccluded(
		worldCenter, worldRadius, hzbViewProjRevZ, cameraPosNear.xyz,
		cameraPosNear.w, fallbackSrvs.z, fallbackSrvs.w, hzbMipCount)) {
		return;
	}

	uint visSlot = 0u;
	counters.InterlockedAdd(8u, 1u, visSlot);
	if (visSlot >= params0.y) return;

	RWStructuredBuffer<VgVisibleCluster> visibleClusters = ResourceDescriptorHeap[NonUniformResourceIndex(buffers0.z)];
	visibleClusters[visSlot] = vc;

	bool routeSw = (vc.depthAndFlags & 0x100u) != 0u;
	if (routeSw) {
		RWStructuredBuffer<uint> swQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.x)];
		uint swIdx = 0u;
		counters.InterlockedAdd(0u, 1u, swIdx);
		swQueue[swIdx] = visSlot;
	} else {
		RWStructuredBuffer<uint> hwQueue = ResourceDescriptorHeap[NonUniformResourceIndex(buffers1.y)];
		uint hwIdx = 0u;
		counters.InterlockedAdd(4u, 1u, hwIdx);
		hwQueue[hwIdx] = visSlot;
	}
}
`;
