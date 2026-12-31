/**
 * Native D3D12 Amplification + Mesh + Snapshot Copy Shaders (as_6_6 + ms_6_6 + cs_6_6)
 * for watertight adaptive ocean clipmap geometry with exact 2:1 ring-boundary stitching.
 */
import { OCEAN_COMMON_UNIFORMS_HLSL, OCEAN_SURFACE_PS_HLSL } from './OceanSurfacePsShaders.mjs';

export { OCEAN_SURFACE_PS_HLSL };

const OCEAN_CLIPMAP_DECODE = `
void DecodeClipmapPatch(uint patchIdx, float2 originXZ, float basePatchSize, out float2 centerXZ, out float patchSize, out float2 snappedOrigin, out uint ringIdx) {
	snappedOrigin = floor(originXZ / basePatchSize) * basePatchSize;
	if (patchIdx < 64u) {
		int gx = int(patchIdx & 7u) - 4;
		int gz = int(patchIdx >> 3u) - 4;
		ringIdx = 0u;
		patchSize = basePatchSize;
		centerXZ = snappedOrigin + (float2(gx, gz) + 0.5f) * patchSize;
		return;
	}
	uint rem = patchIdx - 64u;
	ringIdx = 1u + (rem / 48u);
	uint slot = rem % 48u;
	uint cell = 0u;
	if (slot < 16u) cell = slot;
	else if (slot < 32u) {
		uint mid = slot - 16u;
		uint row = 2u + (mid >> 2u);
		uint col = (mid & 3u);
		col = (col < 2u) ? col : (col + 4u);
		cell = row * 8u + col;
	} else cell = 48u + (slot - 32u);
	int gx = int(cell & 7u) - 4;
	int gz = int(cell >> 3u) - 4;
	patchSize = basePatchSize * float(1u << min(ringIdx, 11u));
	centerXZ = snappedOrigin + (float2(gx, gz) + 0.5f) * patchSize;
}
`;

/**
 * Amplification Shader (as_6_6): performs per-patch frustum + wave-envelope culling on-chip
 * and dispatches visible clipmap patches to MSMain via groupshared payload.
 * @type {string}
 */
export const OCEAN_CLIPMAP_AS_HLSL = `${OCEAN_COMMON_UNIFORMS_HLSL}
${OCEAN_CLIPMAP_DECODE}

struct OceanPatchPayload {
	uint patchIndices[32];
};

groupshared uint s_VisibleCount;
groupshared OceanPatchPayload s_Payload;

bool SphereOutsidePlane(float4 plane, float3 center, float radius) {
	float lenSq = dot(plane.xyz, plane.xyz);
	if (lenSq < 1e-7f) return false;
	return (dot(plane.xyz, center) + plane.w) < -radius * sqrt(lenSq);
}

bool IsPatchVisible(float4x4 vp, float2 centerXZ, float halfSize, float seaLevel, float maxAmp) {
	float3 center = float3(centerXZ.x, seaLevel, centerXZ.y);
	float radius = sqrt(2.0f * halfSize * halfSize + maxAmp * maxAmp);
	float4 r0 = vp[0], r1 = vp[1], r2 = vp[2], r3 = vp[3];
	if (SphereOutsidePlane(r3 + r0, center, radius)) return false;
	if (SphereOutsidePlane(r3 - r0, center, radius)) return false;
	if (SphereOutsidePlane(r3 + r1, center, radius)) return false;
	if (SphereOutsidePlane(r3 - r1, center, radius)) return false;
	if (SphereOutsidePlane(r2, center, radius)) return false;
	if (SphereOutsidePlane(r3 - r2, center, radius)) return false;
	return true;
}

[numthreads(32, 1, 1)]
void ASMain(uint gtid : SV_GroupThreadID, uint dtid : SV_DispatchThreadID) {
	if (gtid == 0u) s_VisibleCount = 0u;
	GroupMemoryBarrierWithGroupSync();

	StructuredBuffer<float4> frameBuf = ResourceDescriptorHeap[u0.x];
	float4x4 vp = transpose(float4x4(frameBuf[0], frameBuf[1], frameBuf[2], frameBuf[3]));
	float seaLevel = frameBuf[12].w;
	float maxAmp = max(frameBuf[16].w, 2.5f);
	float basePatchSize = max(frameBuf[20].z, 1.0f);
	float2 originXZ = frameBuf[22].xy;
	uint totalPatches = u3.z;

	bool visible = false;
	if (dtid < totalPatches) {
		float2 centerXZ, snappedOrigin;
		float patchSize;
		uint ringIdx;
		DecodeClipmapPatch(dtid, originXZ, basePatchSize, centerXZ, patchSize, snappedOrigin, ringIdx);
		visible = IsPatchVisible(vp, centerXZ, patchSize * 0.65f, seaLevel, maxAmp);
	}

	if (visible) {
		uint slot = 0u;
		InterlockedAdd(s_VisibleCount, 1u, slot);
		s_Payload.patchIndices[slot] = dtid;
	}
	GroupMemoryBarrierWithGroupSync();
	DispatchMesh(s_VisibleCount, 1u, 1u, s_Payload);
}
`;

/**
 * Mesh Shader (ms_6_6): emits watertight 9x9 vertex (8x8 quad = 81v / 128t) CCW patch
 * with exact 2:1 odd-vertex boundary stitching across LOD rings (zero skirts, zero overlap, zero cracks).
 * @type {string}
 */
export const OCEAN_CLIPMAP_MS_HLSL = `${OCEAN_COMMON_UNIFORMS_HLSL}
${OCEAN_CLIPMAP_DECODE}

struct OceanPatchPayload {
	uint patchIndices[32];
};

struct OceanVertexOut {
	float4 clipPos : SV_Position;
	float3 worldPos : TEXCOORD0;
	float3 undisplacedPos : TEXCOORD1;
	float4 cascadeBlend : TEXCOORD2;
	float4 currUnjitteredClip : TEXCOORD3;
	float4 prevUnjitteredClip : TEXCOORD4;
};

float3 SampleOceanDisplacement(float2 xz, float seaLevel, float3 camPos, float4 cascadeScales, float2 localCenter, float localInvSize, out float4 cBlend) {
	float dist = length(float3(xz.x, seaLevel, xz.y) - camPos);
	cBlend = float4(1.0f, saturate(0.033f * (cascadeScales.yzw * 30.0f - dist) / max(cascadeScales.yzw, 0.1f)));
	float3 disp = float3(0.0f, 0.0f, 0.0f);
	if ((u2.w & 1u) != 0u && u0.y != 0u) {
		Texture2DArray<float4> dispTex = ResourceDescriptorHeap[u0.y];
		disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.x, 0.0f), 0.0f).xyz * cBlend.x;
		if (cBlend.y > 0.0f) disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.y, 1.0f), 0.0f).xyz * cBlend.y;
		if (cBlend.z > 0.0f) disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.z, 2.0f), 0.0f).xyz * cBlend.z;
		if (cBlend.w > 0.0f) disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.w, 3.0f), 0.0f).xyz * cBlend.w;
	}
	if ((u2.w & 2u) != 0u && u1.x != 0u) {
		Texture2D<float4> localTex = ResourceDescriptorHeap[u1.x];
		float2 luv = (xz - localCenter) * localInvSize + 0.5f;
		if (all(luv >= 0.0f) && all(luv <= 1.0f)) {
			float2 edge = smoothstep(0.0f, 0.08f, luv) * smoothstep(1.0f, 0.92f, luv);
			disp.y += localTex.SampleLevel(g_LinearClamp, luv, 0.0f).x * edge.x * edge.y;
		}
	}
	return disp;
}

[numthreads(128, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	in payload OceanPatchPayload payload,
	out vertices OceanVertexOut verts[81],
	out indices uint3 tris[128]) {

	SetMeshOutputCounts(81u, 128u);

	StructuredBuffer<float4> frameBuf = ResourceDescriptorHeap[u0.x];
	float4x4 vp = transpose(float4x4(frameBuf[0], frameBuf[1], frameBuf[2], frameBuf[3]));
	float4x4 prevVp = transpose(float4x4(frameBuf[8], frameBuf[9], frameBuf[10], frameBuf[11]));
	float3 camPos = frameBuf[12].xyz;
	float seaLevel = frameBuf[12].w;
	float4 cascadeScales = frameBuf[15];
	float2 localCenter = frameBuf[16].xy;
	float localInvSize = frameBuf[16].z;
	float basePatchSize = max(frameBuf[20].z, 1.0f);
	float2 originXZ = frameBuf[22].xy;

	uint patchIdx = payload.patchIndices[gid];
	float2 centerXZ, snappedOrigin;
	float patchSize;
	uint ringIdx;
	DecodeClipmapPatch(patchIdx, originXZ, basePatchSize, centerXZ, patchSize, snappedOrigin, ringIdx);

	if (gtid < 81u) {
		uint vx = gtid % 9u;
		uint vz = gtid / 9u;
		float stepSize = patchSize * 0.125f;
		float2 xz = centerXZ + (float2(vx, vz) * 0.125f - 0.5f) * patchSize;

		float ringHalf = patchSize * 4.0f;
		float2 rel = abs(xz - snappedOrigin);
		bool onOuterX = (ringIdx + 1u < u3.w) && (rel.x > ringHalf - stepSize * 0.25f);
		bool onOuterZ = (ringIdx + 1u < u3.w) && (rel.y > ringHalf - stepSize * 0.25f);

		float3 undisplaced = float3(xz.x, seaLevel, xz.y);
		float4 cBlend;
		float3 worldPos;

		if (onOuterX && ((vz & 1u) != 0u)) {
			float4 bA, bB;
			float2 xzA = xz - float2(0.0f, stepSize), xzB = xz + float2(0.0f, stepSize);
			float3 dA = SampleOceanDisplacement(xzA, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bA);
			float3 dB = SampleOceanDisplacement(xzB, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bB);
			worldPos = 0.5f * ((float3(xzA.x, seaLevel, xzA.y) + dA) + (float3(xzB.x, seaLevel, xzB.y) + dB));
			cBlend = 0.5f * (bA + bB);
		} else if (onOuterZ && ((vx & 1u) != 0u)) {
			float4 bA, bB;
			float2 xzA = xz - float2(stepSize, 0.0f), xzB = xz + float2(stepSize, 0.0f);
			float3 dA = SampleOceanDisplacement(xzA, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bA);
			float3 dB = SampleOceanDisplacement(xzB, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bB);
			worldPos = 0.5f * ((float3(xzA.x, seaLevel, xzA.y) + dA) + (float3(xzB.x, seaLevel, xzB.y) + dB));
			cBlend = 0.5f * (bA + bB);
		} else {
			float3 disp = SampleOceanDisplacement(xz, seaLevel, camPos, cascadeScales, localCenter, localInvSize, cBlend);
			worldPos = undisplaced + disp;
		}

		OceanVertexOut vout;
		vout.clipPos = mul(vp, float4(worldPos, 1.0f));
		vout.worldPos = worldPos;
		vout.undisplacedPos = undisplaced;
		vout.cascadeBlend = cBlend;
		vout.currUnjitteredClip = vout.clipPos;
		vout.prevUnjitteredClip = mul(prevVp, float4(worldPos, 1.0f));
		verts[gtid] = vout;
	}

	if (gtid < 64u) {
		uint qx = gtid & 7u, qz = gtid >> 3u;
		uint i00 = qz * 9u + qx, i10 = i00 + 1u, i01 = i00 + 9u, i11 = i01 + 1u;
		tris[gtid * 2u + 0u] = uint3(i00, i01, i10);
		tris[gtid * 2u + 1u] = uint3(i10, i01, i11);
	}
}
`;

/**
 * Single-dispatch color + depth snapshot copy CS so OceanSurfacePass can read refracted scene color/depth
 * as SRVs while rendering water onto outTex (RTV) and depthTex (DSV) with zero D3D12 state hazards.
 * @type {string}
 */
export const OCEAN_SNAPSHOT_COPY_HLSL = `
cbuffer SnapshotConstants : register(b0) {
	uint4 u0; // width, height, srcColorSrv, srcDepthSrv
	uint4 u1; // dstColorUav, dstDepthUav, _, _
};

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x >= u0.x || dtid.y >= u0.y) return;
	Texture2D<float4> srcColor = ResourceDescriptorHeap[u0.z];
	Texture2D<float> srcDepth = ResourceDescriptorHeap[u0.w];
	RWTexture2D<float4> dstColor = ResourceDescriptorHeap[u1.x];
	RWTexture2D<float> dstDepth = ResourceDescriptorHeap[u1.y];
	dstColor[dtid.xy] = srcColor.Load(int3(dtid.xy, 0));
	dstDepth[dtid.xy] = srcDepth.Load(int3(dtid.xy, 0));
}
`;
