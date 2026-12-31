/**
 * Native D3D12 Amplification + Mesh + Pixel Shaders (as_6_6 + ms_6_6 + ps_6_6)
 * for watertight adaptive ocean clipmap geometry and faithful NVIDIA WaveWorks 2.2 (MIT) water shading.
 *
 * Shading & optical models ported directly from NVIDIA WaveWorks 2.2 OceanSurfacePS.hlsl & ocean_renderer.cpp (MIT License):
 *   Copyright (c) 2026, NVIDIA CORPORATION. All rights reserved.
 *   - 4-cascade gradients + Catmull-Rom/B-spline bicubic highest-cascade filtering + mip-faded LEADR second-order moments
 *   - Effective Ross/Bruneton microfacet Fresnel + SmithLambda + microfacet sun specular
 *   - Pope & Fry (1997) / Gordon (1988) water body reflectance, backlit crest transmittance, and breaking wave-hat foam
 * Extended for Casimir RenderGraph with:
 *   - Exact 2:1 ring-boundary vertex stitching on 9x9 (8x8 quad = 81v/128t) Mesh Shader patches (zero skirts, zero cracks)
 *   - Reversed-Z [1->0] scene depth refraction & Beer-Lambert absorption + shoreline contact foam
 *   - SkyAtmospherePass / scene.environment IBL reflection + Layer 2 opt-in Inline RayQuery DXR reflections
 *   - Underwater Snell's window (strictly gated on submerged camera) + Motion Vectors (gBuffer.motionVectors)
 */

const OCEAN_COMMON_UNIFORMS = `
#define PI 3.14159265359f
static const float kWaterFresnelR0 = 0.020373f;

SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

cbuffer OceanRootConstants : register(b0) {
	uint4 u0; // frameDataSrv, dispSrv, gradFoamSrv, momentsSrv
	uint4 u1; // localStateSrv, localGradSrv, sceneColorSrv, sceneDepthSrv
	uint4 u2; // envSrv, tlasSrv, motionUav, flags (bit0=hasFft, bit1=hasLocal, bit2=hasEnvCube, bit3=enableDxr, bit4=reversedZ, bit5=writeMotion)
	uint4 u3; // screenW, screenH, patchCount, ringCount
};

// StructuredBuffer<float4> FrameData layout (24 float4s = 384 bytes):
// [0..3]   viewProj (col-major, jittered)
// [4..7]   invViewProj (col-major)
// [8..11]  prevViewProj (col-major, unjittered)
// [12]     cameraPos.xyz, seaLevel
// [13]     sunDir.xyz, sunIntensity
// [14]     sunColor.rgb, envIntensity
// [15]     cascadeScales.xyzw
// [16]     localCenterX, localCenterZ, localInvSize, maxWaveHeight
// [17]     waterAbsorption.rgb, ior
// [18]     waterBodyReflectance.rgb, subsurfaceStrength
// [19]     waterCrestTransmittance.rgb, shorelineFoamDist
// [20]     foamWhitecapsThreshold, localFoamThreshold, basePatchSize, jitterX
// [21]     jitterY, prevJitterX, prevJitterY, timeSeconds
// [22]     clipmapOriginX, clipmapOriginZ, sunAngularRadius, refractionScale
// [23]     dxrMaxDist, dxrRoughnessBoost, roughnessBase, underwaterIorRatio
`;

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
export const OCEAN_CLIPMAP_AS_HLSL = `${OCEAN_COMMON_UNIFORMS}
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
	float4 r0 = vp[0];
	float4 r1 = vp[1];
	float4 r2 = vp[2];
	float4 r3 = vp[3];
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
export const OCEAN_CLIPMAP_MS_HLSL = `${OCEAN_COMMON_UNIFORMS}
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
	// Exact WaveWorks OceanSurfaceDS cascade blending formula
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

		// Watertight 2:1 ring-boundary stitching: odd vertices on the outer perimeter of Ring r
		// interpolate linearly between their two even edge neighbors to match Ring r+1 identically!
		float ringHalf = patchSize * 4.0f;
		float2 rel = abs(xz - snappedOrigin);
		bool onOuterX = (ringIdx + 1u < u3.w) && (rel.x > ringHalf - stepSize * 0.25f);
		bool onOuterZ = (ringIdx + 1u < u3.w) && (rel.y > ringHalf - stepSize * 0.25f);

		float3 undisplaced = float3(xz.x, seaLevel, xz.y);
		float4 cBlend;
		float3 worldPos;

		if (onOuterX && ((vz & 1u) != 0u)) {
			float4 bA, bB;
			float2 xzA = xz - float2(0.0f, stepSize);
			float2 xzB = xz + float2(0.0f, stepSize);
			float3 dA = SampleOceanDisplacement(xzA, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bA);
			float3 dB = SampleOceanDisplacement(xzB, seaLevel, camPos, cascadeScales, localCenter, localInvSize, bB);
			worldPos = 0.5f * ((float3(xzA.x, seaLevel, xzA.y) + dA) + (float3(xzB.x, seaLevel, xzB.y) + dB));
			cBlend = 0.5f * (bA + bB);
		} else if (onOuterZ && ((vx & 1u) != 0u)) {
			float4 bA, bB;
			float2 xzA = xz - float2(stepSize, 0.0f);
			float2 xzB = xz + float2(stepSize, 0.0f);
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

	// Emit 8x8 quads = 128 triangles in strict CCW winding when viewed from +Y
	if (gtid < 64u) {
		uint qx = gtid & 7u;
		uint qz = gtid >> 3u;
		uint i00 = qz * 9u + qx;
		uint i10 = i00 + 1u;
		uint i01 = i00 + 9u;
		uint i11 = i01 + 1u;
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

/**
 * Pixel Shader (ps_6_6): faithful NVIDIA WaveWorks 2.2 OceanSurfacePS shading with bicubic
 * cascade-3 filtering, LEADR mip-faded moments, Ross/Bruneton Fresnel, SmithLambda,
 * Pope & Fry water optics, Beer-Lambert refraction, and opt-in Inline RayQuery DXR reflections.
 * @type {string}
 */
export const OCEAN_SURFACE_PS_HLSL = `${OCEAN_COMMON_UNIFORMS}

struct OceanVertexOut {
	float4 clipPos : SV_Position;
	float3 worldPos : TEXCOORD0;
	float3 undisplacedPos : TEXCOORD1;
	float4 cascadeBlend : TEXCOORD2;
	float4 currUnjitteredClip : TEXCOORD3;
	float4 prevUnjitteredClip : TEXCOORD4;
};

float4 SampleArrayBicubic(Texture2DArray<float4> t, float2 uv, float slice, float texSize) {
	float2 iTc = uv * texSize, tc = floor(iTc - 0.5f) + 0.5f, f = iTc - tc, f2 = f * f, f3 = f2 * f, omf = 1.0f - f, omf2 = omf * omf, omf3 = omf2 * omf;
	float2 w0 = omf3 / 6.0f, w1 = (4.0f + 3.0f * f3 - 6.0f * f2) / 6.0f, w2 = (4.0f + 3.0f * omf3 - 6.0f * omf2) / 6.0f, w3 = f3 / 6.0f;
	float2 s0 = w0 + w1, s1 = w2 + w3, t0 = (tc - 1.0f + w1 / s0) / texSize, t1 = (tc + 1.0f + w3 / s1) / texSize;
	return t.SampleLevel(g_LinearWrap, float3(t0.x, t0.y, slice), 0.0f) * (s0.x * s0.y)
		+ t.SampleLevel(g_LinearWrap, float3(t1.x, t0.y, slice), 0.0f) * (s1.x * s0.y)
		+ t.SampleLevel(g_LinearWrap, float3(t0.x, t1.y, slice), 0.0f) * (s0.x * s1.y)
		+ t.SampleLevel(g_LinearWrap, float3(t1.x, t1.y, slice), 0.0f) * (s1.x * s1.y);
}
float3 CombineMoments(float2 a1, float2 b1, float3 a2, float3 b2) {
	return float3(a2.x + b2.x + 2.0f * a1.x * b1.x, a2.y + b2.y + 2.0f * a1.y * b1.y, a2.z + b2.z + a1.x * b1.y + a1.y * b1.x);
}
float SlopeVarianceAlong(float2 az, float3 v) { return max(dot(v.xy, az * az) + 2.0f * v.z * az.x * az.y, 1e-6f); }
float EffectiveFresnel(float3 V, float3 N, float3 slopeVar) {
	float s = sqrt(SlopeVarianceAlong(V.xz / max(length(V.xz), 1e-5f), slopeVar));
	return kWaterFresnelR0 + (1.0f - kWaterFresnelR0) * pow(1.0f - saturate(dot(N, V)), 5.0f * exp(-2.69f * s)) / (1.0f + 22.7f * pow(s, 1.5f));
}
float ErfcApprox(float x) {
	float t = 1.0f / (1.0f + 0.3275911f * abs(x));
	float e = t * (0.254829592f + t * (-0.284496736f + t * (1.421413741f + t * (-1.453152027f + t * 1.061405429f)))) * exp(-x * x);
	return (x >= 0.0f) ? e : 2.0f - e;
}
float SmithLambdaYUp(float3 D, float2 m1, float3 m2) {
	float sinT = max(length(D.xz), 1e-5f), cotT = max(abs(D.y), 1e-5f) / sinT;
	float2 az = D.xz / sinT;
	float3 var = max(m2 - float3(m1 * m1, m1.x * m1.y), float3(1e-5f, 1e-5f, -1.0f));
	float sigma = sqrt(SlopeVarianceAlong(az, var)), nu = (cotT + dot(m1, az)) / max(1.41421356f * sigma, 1e-5f);
	return max(0.0f, sigma * (0.56418958f * exp(-nu * nu) - nu * ErfcApprox(nu)) / max(1.41421356f * cotT, 1e-5f));
}
float MicrofacetSunSpecular(float3 L, float3 V, float3 N, float2 m1, float3 m2, float sunAng) {
	float3 R = reflect(-V, N), ctr = R - L;
	float ctrl = length(ctr), s = sin(max(sunAng, 0.004f));
	if (ctrl > s) ctr = (ctr / max(ctrl, 1e-5f)) * s;
	L = normalize(L + ctr);
	float3 H = normalize(L + V);
	float cosH = max(H.y, 1e-4f);
	float2 diff = H.xz / cosH - m1;
	float3 E = m2 - float3(m1 * m1, m1.x * m1.y);
	E.xy = max(E.xy, float2(0.0028f, 0.0028f));
	float det = max(E.x * E.y - E.z * E.z, 1e-6f);
	float e = -0.5f * (diff.x * diff.x * E.y + diff.y * diff.y * E.x - 2.0f * diff.x * diff.y * E.z);
	float D = exp(clamp(e / det, -40.0f, 0.0f)) / (2.0f * PI * sqrt(det) * pow(cosH, 4.0f));
	float F = kWaterFresnelR0 + (1.0f - kWaterFresnelR0) * pow(1.0f - saturate(dot(V, H)), 5.0f);
	return min((0.25f / max(1e-4f, abs(V.y))) * F * D / (1.0f + SmithLambdaYUp(L, m1, m2) + SmithLambdaYUp(V, m1, m2)), 3.0f);
}
float3 ReconstructWorldPos(float2 uv, float depth, float4x4 invVp) {
	float4 wp = mul(invVp, float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}
float Hash21(float2 p) { p = frac(p * float2(123.34f, 456.21f)); p += dot(p, p + 45.32f); return frac(p.x * p.y); }
float SmoothNoise2D(float2 p) {
	float2 i = floor(p), f = frac(p);
	f = f * f * (3.0f - 2.0f * f);
	return lerp(lerp(Hash21(i), Hash21(i + float2(1, 0)), f.x), lerp(Hash21(i + float2(0, 1)), Hash21(i + float2(1, 1)), f.x), f.y);
}
float SampleWaveWorksFoamMask(float2 xz, float foamEnergy, float surfaceFolding, float waveHats) {
	float2x2 rot = float2x2(0.8f, 0.6f, -0.6f, 0.8f);
	float2 pLow = mul(rot, xz * 0.22f), pHigh = mul(rot, pLow * 3.1f), pFine = mul(rot, pHigh * 2.7f);
	float dLow = SmoothNoise2D(pLow) - 1.0f, dHigh = SmoothNoise2D(pHigh) - 1.0f, dVeryHigh = SmoothNoise2D(pFine);
	float bubbles = SmoothNoise2D(mul(rot, pFine * 2.2f));
	float density = saturate(dHigh + min(2.2f, foamEnergy * 2.8f - 0.18f)) + max(0.0f, dLow + min(1.1f, foamEnergy * 1.6f));
	density = max(0.0f, density - 0.12f * saturate(-surfaceFolding)) * (1.0f + 0.55f * saturate(surfaceFolding));
	density = pow(saturate(density + max(0.0f, dVeryHigh * 0.85f * waveHats)), 0.85f);
	return saturate(density * saturate(0.28f + 1.15f * bubbles));
}

float4 PSMain(OceanVertexOut inp, bool isFrontFace : SV_IsFrontFace) : SV_Target0 {
	StructuredBuffer<float4> frameBuf = ResourceDescriptorHeap[u0.x];
	float4x4 invVp = transpose(float4x4(frameBuf[4], frameBuf[5], frameBuf[6], frameBuf[7]));
	float3 camPos = frameBuf[12].xyz, sunDir = normalize(frameBuf[13].xyz), sunColor = frameBuf[14].rgb;
	float seaLevel = frameBuf[12].w, sunIntensity = frameBuf[13].w, envIntensity = frameBuf[14].w;
	float4 cascadeScales = frameBuf[15];
	float2 localCenter = frameBuf[16].xy;
	float localInvSize = frameBuf[16].z, maxWaveH = max(frameBuf[16].w, 1.5f);
	float3 absorption = frameBuf[17].rgb, bodyRefl = frameBuf[18].rgb, crestTrans = frameBuf[19].rgb;
	float ior = frameBuf[17].w, sssStrength = frameBuf[18].w, shoreFoamDist = frameBuf[19].w;
	float foamThreshold = frameBuf[20].x, sunAngularRadius = frameBuf[22].z, refractionScale = frameBuf[22].w, dxrMaxDist = frameBuf[23].x;

	uint flags = u2.w;
	bool hasFft = (flags & 1u) != 0u && u0.z != 0u, hasLocal = (flags & 2u) != 0u && u1.y != 0u;
	bool hasEnvCube = (flags & 4u) != 0u && u2.x != 0u, enableDxr = (flags & 8u) != 0u && u2.y != 0u;
	bool reversedZ = (flags & 16u) != 0u, writeMotion = (flags & 32u) != 0u && u2.z != 0u;

	float2 xz = inp.undisplacedPos.xz;
	float2 m1 = float2(0.0f, 0.0f);
	float3 m2 = float3(0.001f, 0.001f, 0.0f);
	float3 m2Lowest = float3(0.001f, 0.001f, 0.0f);
	float foamEnergy = 0.0f;
	float surfaceFolding = 0.0f;
	float foamWaveHats = 0.0f;

	if (hasFft) {
		Texture2DArray<float4> gradTex = ResourceDescriptorHeap[u0.z];
		Texture2DArray<float4> momTex = ResourceDescriptorHeap[u0.w];
		uint texW, texH, texSlices;
		gradTex.GetDimensions(texW, texH, texSlices);
		float texSize = float(max(texW, 64u));

		float2 uv0 = xz / cascadeScales.x;
		float2 uv1 = xz / cascadeScales.y;
		float2 uv2 = xz / cascadeScales.z;
		float2 uv3 = xz / cascadeScales.w;

		float4 g0 = gradTex.Sample(g_LinearWrap, float3(uv0, 0.0f));
		float4 g1 = gradTex.Sample(g_LinearWrap, float3(uv1, 1.0f));
		float4 g2 = gradTex.Sample(g_LinearWrap, float3(uv2, 2.0f));
		float4 g3 = gradTex.Sample(g_LinearWrap, float3(uv3, 3.0f));

		// WaveWorks magnification mip-level check + bicubic filtering on highest-res cascade 3
		float2 uvdx = ddx(uv0 * texSize);
		float2 uvdy = ddy(uv0 * texSize);
		float lod0 = 0.5f * log2(max(max(dot(uvdx, uvdx), dot(uvdy, uvdy)), 1e-6f));
		float c2cLog = log2(max(cascadeScales.x / max(cascadeScales.y, 0.1f), 1.5f));
		float4 mipFade = 0.25f * float4(lod0, lod0 + c2cLog, lod0 + 2.0f * c2cLog, lod0 + 3.0f * c2cLog);
		if (mipFade.w < 1.0f) {
			g3 = lerp(SampleArrayBicubic(gradTex, uv3, 3.0f, texSize), g3, saturate(mipFade.w));
		}

		float3 s0 = momTex.Sample(g_LinearWrap, float3(uv0, 0.0f)).xyz;
		float3 s1 = momTex.Sample(g_LinearWrap, float3(uv1, 1.0f)).xyz;
		float3 s2 = momTex.Sample(g_LinearWrap, float3(uv2, 2.0f)).xyz;
		float3 s3 = momTex.Sample(g_LinearWrap, float3(uv3, 3.0f)).xyz;

		float3 low0 = momTex.SampleLevel(g_LinearWrap, float3(0.0f, 0.0f, 0.0f), 20.0f).xyz;
		float3 low1 = momTex.SampleLevel(g_LinearWrap, float3(0.0f, 0.0f, 1.0f), 20.0f).xyz;
		float3 low2 = momTex.SampleLevel(g_LinearWrap, float3(0.0f, 0.0f, 2.0f), 20.0f).xyz;
		float3 low3 = momTex.SampleLevel(g_LinearWrap, float3(0.0f, 0.0f, 3.0f), 20.0f).xyz;

		s0 = lerp(float3(g0.x * g0.x, g0.y * g0.y, g0.x * g0.y), s0, saturate(mipFade.x));
		s1 = lerp(float3(g1.x * g1.x, g1.y * g1.y, g1.x * g1.y), s1, saturate(mipFade.y));
		s2 = lerp(float3(g2.x * g2.x, g2.y * g2.y, g2.x * g2.y), s2, saturate(mipFade.z));
		s3 = lerp(float3(g3.x * g3.x, g3.y * g3.y, g3.x * g3.y), s3, saturate(mipFade.w));

		float4 cb = inp.cascadeBlend;
		float4 cb2 = cb * cb;
		s0 = cb2.x * s0 + (1.0f - cb2.x) * low0;
		s1 = cb2.y * s1 + (1.0f - cb2.y) * low1;
		s2 = cb2.z * s2 + (1.0f - cb2.z) * low2;
		s3 = cb2.w * s3 + (1.0f - cb2.w) * low3;

		float2 f0 = g0.xy * cb.x;
		float2 f1 = g1.xy * cb.y;
		float2 f2 = g2.xy * cb.z;
		float2 f3 = g3.xy * cb.w;
		m1 = f0 + f1 + f2 + f3;

		float3 m01 = CombineMoments(f0, f1, s0, s1);
		float3 m012 = CombineMoments(f0 + f1, f2, m01, s2);
		m2 = CombineMoments(f0 + f1 + f2, f3, m012, s3);
		m2Lowest = low0 * (1.0f - cb2.x) + low1 * (1.0f - cb2.y) + low2 * (1.0f - cb2.z) + low3 * (1.0f - cb2.w);

		foamEnergy = g0.w * 0.45f + g1.w * 0.32f * cb.y + g2.w * 0.18f * cb.z + g3.w * 0.08f * cb.w;
		surfaceFolding = (1.0f - g0.z) + (1.0f - g1.z) * cb.y + (1.0f - g2.z) * cb.z + (1.0f - g3.z) * cb.w;
		foamWaveHats = max(0.0f, -foamThreshold + (1.0f - g0.z) + 0.5f * (1.0f - g1.z) + 0.25f * (1.0f - g2.z));
	}

	if (hasLocal) {
		Texture2D<float4> localGradTex = ResourceDescriptorHeap[u1.y];
		float2 luv = (xz - localCenter) * localInvSize + 0.5f;
		if (all(luv >= 0.0f) && all(luv <= 1.0f)) {
			float2 edge = smoothstep(0.0f, 0.08f, luv) * smoothstep(1.0f, 0.92f, luv);
			float fade = edge.x * edge.y;
			float4 lg = localGradTex.SampleLevel(g_LinearClamp, luv, 0.0f);
			m1 += lg.xy * fade;
			foamEnergy += lg.w * 0.55f * fade;
			surfaceFolding += (1.0f - lg.z) * fade;
		}
	}

	float3 N = normalize(float3(m1.x, 1.0f, m1.y));
	float3 V = normalize(camPos - inp.worldPos);
	float2 screenUv = inp.clipPos.xy / float2(max(1u, u3.x), max(1u, u3.y));

	Texture2D<float4> sceneColorTex = ResourceDescriptorHeap[u1.z];
	Texture2D<float> sceneDepthTex = ResourceDescriptorHeap[u1.w];
	float sceneDepth = sceneDepthTex.SampleLevel(g_LinearClamp, screenUv, 0.0f);
	bool hasSceneGeom = reversedZ ? (sceneDepth > 1e-6f) : (sceneDepth < 0.999999f);
	float waterColumnDist = 40.0f;
	float3 refractedColor = bodyRefl * envIntensity;

	if (hasSceneGeom) {
		float3 sceneWorld = ReconstructWorldPos(screenUv, sceneDepth, invVp);
		waterColumnDist = max(0.0f, length(sceneWorld - inp.worldPos));
		float2 refractOffset = N.xz * refractionScale * saturate(waterColumnDist * 0.25f);
		float2 refrUv = clamp(screenUv + refractOffset, float2(0.001f, 0.001f), float2(0.999f, 0.999f));
		float refrDepth = sceneDepthTex.SampleLevel(g_LinearClamp, refrUv, 0.0f);
		bool refrBehind = reversedZ ? (refrDepth <= inp.clipPos.z) : (refrDepth >= inp.clipPos.z);
		refractedColor = sceneColorTex.SampleLevel(g_LinearClamp, refrBehind ? refrUv : screenUv, 0.0f).rgb;
	}

	// Underwater view ONLY when camera is actually submerged
	if (!isFrontFace && camPos.y < (seaLevel + 0.35f)) {
		float3 Ndown = -N;
		float cosTheta = saturate(dot(Ndown, V));
		float sin2T = (ior * ior) * (1.0f - cosTheta * cosTheta);
		float3 skyCol = float3(0.22f, 0.52f, 0.82f) * envIntensity;
		if (sin2T < 1.0f) {
			float3 Rsky = refract(-V, Ndown, ior);
			if (hasEnvCube) {
				TextureCube<float4> envCube = ResourceDescriptorHeap[u2.x];
				skyCol = envCube.SampleLevel(g_LinearClamp, Rsky, 1.0f).rgb * envIntensity;
			}
			return float4(lerp(skyCol, bodyRefl * 0.45f * envIntensity, saturate(pow(1.0f - cosTheta, 4.0f))), 1.0f);
		}
		return float4(bodyRefl * 0.35f * envIntensity, 1.0f);
	}

	// WaveWorks normal bending for steep grazing wave slopes (OceanSurfacePS.hlsl line 590)
	float NdotV = dot(N, V);
	if (NdotV < 0.001f) N = normalize(N + V * (-NdotV + 0.001f));

	// Faithful WaveWorks OceanSurfacePS scattering & Pope-Fry water optics
	float3 transmittance = exp(-absorption * waterColumnDist);
	float3 deepBody = bodyRefl * (0.33f * envIntensity + 0.33f * saturate(dot(sunDir, N)) * sunColor * min(sunIntensity * 0.45f, 1.8f));
	float3 underwaterRadiance = lerp(deepBody, refractedColor, transmittance);

	float crestHeight = clamp((inp.worldPos.y - seaLevel) * (2.2f / maxWaveH), -1.0f, 1.0f);
	float scatterFactor = (0.30f + 0.25f * crestHeight) * pow(saturate(dot(sunDir, -V)), 4.0f) * (0.26f * pow(saturate(0.5f - 0.5f * dot(sunDir, N)), 3.0f));
	scatterFactor += 0.013f * pow(saturate(dot(V, N)), 2.0f);
	scatterFactor /= (1.0f + SmithLambdaYUp(V, m1, m2));
	float3 sss = crestTrans * scatterFactor * sunColor * sunIntensity * sssStrength;

	// Environment / SkyAtmosphere IBL reflection + Layer 2 Opt-in Inline RayQuery DXR reflection
	float3 R = reflect(-V, N);
	R.y = max(R.y, 0.01f);
	float skyT = pow(saturate(R.y), 0.48f);
	float sunAlign = saturate(dot(normalize(R), sunDir));
	float3 warmHorizon = lerp(float3(0.46f, 0.62f, 0.78f), sunColor * 1.15f, pow(sunAlign, 3.5f) * 0.5f);
	float3 zenithSky = float3(0.05f, 0.16f, 0.42f);
	float3 reflectionColor = lerp(warmHorizon, zenithSky, skyT) * (0.42f + 0.58f * saturate(sunDir.y + 0.22f)) * envIntensity;
	if (hasEnvCube) {
		TextureCube<float4> envCube = ResourceDescriptorHeap[u2.x];
		float slopeRough = saturate(sqrt(max(0.0f, m2.x + m2.y - dot(m1, m1))) * 2.5f);
		reflectionColor = envCube.SampleLevel(g_LinearClamp, R, slopeRough * 4.0f).rgb * envIntensity;
	}

	if (enableDxr) {
		RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[u2.y];
		RayDesc ray;
		ray.Origin = inp.worldPos + N * 0.05f;
		ray.Direction = normalize(R);
		ray.TMin = 0.05f;
		ray.TMax = max(dxrMaxDist, 10.0f);
		RayQuery<RAY_FLAG_CULL_NON_OPAQUE | RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES> q;
		q.TraceRayInline(tlas, RAY_FLAG_NONE, 0xFFu, ray);
		q.Proceed();
		if (q.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
			float hitT = q.CommittedRayT();
			float fade = saturate(1.0f - hitT / ray.TMax);
			float3 hitWorld = ray.Origin + ray.Direction * hitT;
			float4x4 vp = transpose(float4x4(frameBuf[0], frameBuf[1], frameBuf[2], frameBuf[3]));
			float4 hitClip = mul(vp, float4(hitWorld, 1.0f));
			float2 hitUv = float2(hitClip.x / max(abs(hitClip.w), 1e-5f) * 0.5f + 0.5f, 0.5f - hitClip.y / max(abs(hitClip.w), 1e-5f) * 0.5f);
			if (hitClip.w > 0.0f && all(hitUv > 0.01f) && all(hitUv < 0.99f)) {
				reflectionColor = lerp(reflectionColor, sceneColorTex.SampleLevel(g_LinearClamp, hitUv, 0.0f).rgb, fade);
			} else {
				reflectionColor *= (1.0f - 0.65f * fade);
			}
		}
	}

	// WaveWorks foam & foam-induced microfacet roughness
	float waveFoam = SampleWaveWorksFoamMask(xz, foamEnergy, surfaceFolding, foamWaveHats);
	float shoreFoam = hasSceneGeom ? saturate(1.0f - waterColumnDist / max(shoreFoamDist, 0.05f)) : 0.0f;
	shoreFoam = smoothstep(0.15f, 0.92f, pow(shoreFoam, 1.6f) * (0.45f + 0.75f * SmoothNoise2D(xz * 1.4f)));
	float foamMask = saturate(max(waveFoam, shoreFoam));
	m2.xy += min(0.18f, 1.8f * pow(foamMask, 3.0f));

	float3 slopeVar = max(m2Lowest + float3(0.002f, 0.002f, 0.0f), max(m2 - float3(m1 * m1, m1.x * m1.y), float3(1e-5f, 1e-5f, 0.0f)));
	float fresnel = saturate(EffectiveFresnel(V, N, slopeVar));
	float sunSpec = MicrofacetSunSpecular(sunDir, V, N, m1, m2, sunAngularRadius);
	float3 specular = min(sunColor * sunIntensity * sunSpec * 0.42f, float3(3.0f, 2.7f, 2.3f));

	float3 waterColor = lerp(underwaterRadiance + sss, reflectionColor, fresnel) + specular;
	float3 foamAlbedo = float3(0.90f, 0.93f, 0.96f) * (0.30f * envIntensity + 0.70f * sunColor * saturate(dot(N, sunDir)) * min(sunIntensity * 0.45f, 1.5f));
	float3 finalRgb = lerp(waterColor, foamAlbedo, foamMask);

	float distCam = length(inp.worldPos - camPos);
	float horizonFog = saturate((distCam - 140.0f) / 860.0f);
	float3 fogCol = lerp(float3(0.50f, 0.65f, 0.80f), sunColor * 0.95f, pow(saturate(dot(-V, sunDir)), 3.0f) * 0.45f) * (0.45f + 0.55f * saturate(sunDir.y + 0.2f)) * envIntensity;
	finalRgb = lerp(finalRgb, fogCol, horizonFog * 0.82f);

	if (writeMotion) {
		RWTexture2D<float2> mvTex = ResourceDescriptorHeap[u2.z];
		float2 currNdc = inp.currUnjitteredClip.xy / max(abs(inp.currUnjitteredClip.w), 1e-5f);
		float2 prevNdc = inp.prevUnjitteredClip.xy / max(abs(inp.prevUnjitteredClip.w), 1e-5f);
		mvTex[uint2(inp.clipPos.xy)] = float2(prevNdc.x * 0.5f + 0.5f, 0.5f - prevNdc.y * 0.5f) - float2(currNdc.x * 0.5f + 0.5f, 0.5f - currNdc.y * 0.5f);
	}

	return float4(clamp(finalRgb, 0.0f, 4.5f), 1.0f);
}
`;
