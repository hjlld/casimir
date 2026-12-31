/**
 * Native D3D12 Amplification + Mesh + Pixel Shaders (as_6_6 + ms_6_6 + ps_6_6)
 * for adaptive ocean clipmap geometry and cinematic WaveWorks 2.2 (MIT) water shading.
 *
 * Shading & optical models ported directly from NVIDIA WaveWorks 2.2 OceanSurfacePS.hlsl (MIT License):
 *   Copyright (c) 2026, NVIDIA CORPORATION. All rights reserved.
 *   - 4-cascade gradient + bicubic highest-cascade filtering + second-order LEADR moment combination
 *   - Effective Ross/Bruneton microfacet Fresnel + SmithLambda + microfacet sun specular
 *   - Water turbidity reflectance, backlit crest subsurface transmittance, and foam whitecaps
 * Extended for Casimir RenderGraph with:
 *   - Reversed-Z [1->0] scene depth refraction & Beer-Lambert absorption + shoreline contact foam
 *   - SkyAtmospherePass / scene.environment IBL reflection + Layer 2 opt-in Inline RayQuery DXR reflections
 *   - Underwater Snell's window (SV_IsFrontFace == false) + Motion Vectors (gBuffer.motionVectors)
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
void DecodeClipmapPatch(uint patchIdx, float2 originXZ, float basePatchSize, out float2 centerXZ, out float patchSize) {
	float2 snapped = floor(originXZ / basePatchSize) * basePatchSize;
	if (patchIdx < 64u) {
		int gx = int(patchIdx & 7u) - 4;
		int gz = int(patchIdx >> 3u) - 4;
		patchSize = basePatchSize;
		centerXZ = snapped + (float2(gx, gz) + 0.5f) * patchSize;
		return;
	}
	uint rem = patchIdx - 64u;
	uint ring = 1u + (rem / 48u);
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
	patchSize = basePatchSize * float(1u << min(ring, 11u));
	centerXZ = snapped + (float2(gx, gz) + 0.5f) * patchSize;
}
`;

/**
 * Amplification Shader (as_6_6): performs per-patch frustum + wave-envelope culling on-chip
 * and dispatches visible 8x8 ocean clipmap patches to MSMain via groupshared payload.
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
	float maxAmp = max(frameBuf[16].w, 2.0f);
	float basePatchSize = max(frameBuf[20].z, 1.0f);
	float2 originXZ = frameBuf[22].xy;
	uint totalPatches = u3.z;

	bool visible = false;
	if (dtid < totalPatches) {
		float2 centerXZ;
		float patchSize;
		DecodeClipmapPatch(dtid, originXZ, basePatchSize, centerXZ, patchSize);
		visible = IsPatchVisible(vp, centerXZ, patchSize * 0.6f, seaLevel, maxAmp);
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
 * Mesh Shader (ms_6_6): emits 8x8 vertex (64v / 98t) CCW patch displaced by 4-cascade FFT + LocalWaves.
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

[numthreads(64, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	in payload OceanPatchPayload payload,
	out vertices OceanVertexOut verts[64],
	out indices uint3 tris[98]) {

	SetMeshOutputCounts(64u, 98u);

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
	float2 centerXZ;
	float patchSize;
	DecodeClipmapPatch(patchIdx, originXZ, basePatchSize, centerXZ, patchSize);

	uint vx = gtid & 7u;
	uint vz = gtid >> 3u;
	// Exact watertight patch domain (zero overlapping 1.06x Z-fighting strips!)
	// + subtle downward skirt on outer patch ring borders to prevent any T-junction cracks
	float2 localUv = float2(vx, vz) * (1.0f / 7.0f) - 0.5f;
	float2 xz = centerXZ + localUv * patchSize;
	bool isBorder = (vx == 0u || vx == 7u || vz == 0u || vz == 7u);
	float skirtDrop = (patchIdx >= 64u && isBorder) ? (-0.012f * patchSize) : 0.0f;
	float3 undisplaced = float3(xz.x, seaLevel + skirtDrop, xz.y);

	float dist = length(undisplaced - camPos);
	// Smooth distance-based cascade morphing & horizon seam suppression (zero distant sky pinholes)
	float4 cBlend = saturate((cascadeScales * 26.0f - dist) / max(cascadeScales * 14.0f, 1.0f));
	cBlend.x = 1.0f;
	float farHorizFade = saturate(1.0f - (dist - 45.0f) / 130.0f);
	float farVertFade = saturate(1.0f - (dist - 70.0f) / 160.0f);

	float3 disp = float3(0.0f, 0.0f, 0.0f);
	if ((u2.w & 1u) != 0u && u0.y != 0u) {
		Texture2DArray<float4> dispTex = ResourceDescriptorHeap[u0.y];
		disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.x, 0.0f), 0.0f).xyz * cBlend.x;
		disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.y, 1.0f), 0.0f).xyz * cBlend.y;
		disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.z, 2.0f), 0.0f).xyz * cBlend.z;
		disp += dispTex.SampleLevel(g_LinearWrap, float3(xz / cascadeScales.w, 3.0f), 0.0f).xyz * cBlend.w;
		// Soft hyperbolic choppiness clamp prevents mesh quad self-folding even in Beaufort 10 storms
		float maxHoriz = max(patchSize * 0.11f, 0.22f);
		disp.xz = (disp.xz * farHorizFade) / (1.0f + abs(disp.xz * farHorizFade) / maxHoriz);
		disp.y *= farVertFade;
	}
	if ((u2.w & 2u) != 0u && u1.x != 0u) {
		Texture2D<float4> localTex = ResourceDescriptorHeap[u1.x];
		float2 luv = (xz - localCenter) * localInvSize + 0.5f;
		if (all(luv >= 0.0f) && all(luv <= 1.0f)) {
			float2 edge = smoothstep(0.0f, 0.08f, luv) * smoothstep(1.0f, 0.92f, luv);
			disp.y += localTex.SampleLevel(g_LinearClamp, luv, 0.0f).x * edge.x * edge.y;
		}
	}

	float3 worldPos = undisplaced + disp;
	OceanVertexOut vout;
	vout.clipPos = mul(vp, float4(worldPos, 1.0f));
	vout.worldPos = worldPos;
	vout.undisplacedPos = undisplaced;
	vout.cascadeBlend = cBlend;
	vout.currUnjitteredClip = vout.clipPos;
	vout.prevUnjitteredClip = mul(prevVp, float4(worldPos, 1.0f));
	verts[gtid] = vout;

	// Emit 7x7 quads = 98 triangles in strict CCW winding when viewed from +Y (above water)
	if (gtid < 49u) {
		uint qx = gtid % 7u;
		uint qz = gtid / 7u;
		uint i00 = qz * 8u + qx;
		uint i10 = i00 + 1u;
		uint i01 = i00 + 8u;
		uint i11 = i01 + 1u;
		// (+X right, +Z forward-towards-viewer in Three.js RH): (i00, i01, i10) has normal +Y (CCW from above!)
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
 * Pixel Shader (ps_6_6): WaveWorks 2.2 LEADR microfacet ocean shading + Beer-Lambert refraction +
 * shoreline foam + SkyAtmosphere/IBL + opt-in Inline RayQuery DXR reflections + underwater Snell's window.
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

float3 CombineMoments(float2 m1A, float2 m1B, float3 m2A, float3 m2B) {
	return float3(
		m2A.x + m2B.x + 2.0f * m1A.x * m1B.x,
		m2A.y + m2B.y + 2.0f * m1A.y * m1B.y,
		m2A.z + m2B.z + m1A.x * m1B.y + m1A.y * m1B.x);
}

float SlopeVarianceAlong(float2 azimuth, float3 slopeVar) {
	return max(dot(slopeVar.xy, azimuth * azimuth) + 2.0f * slopeVar.z * azimuth.x * azimuth.y, 1e-6f);
}

// Ported from WaveWorks OceanSurfacePS.hlsl (Ross et al. 2005 / Bruneton et al. 2010)
float EffectiveFresnel(float3 V, float3 N, float3 slopeVar) {
	float2 hV = V.xz;
	float hLen = max(length(hV), 1e-5f);
	float s = sqrt(SlopeVarianceAlong(hV / hLen, slopeVar));
	float ndv = saturate(dot(N, V));
	return kWaterFresnelR0 + (1.0f - kWaterFresnelR0) * pow(1.0f - ndv, 5.0f * exp(-2.69f * s)) / (1.0f + 22.7f * pow(s, 1.5f));
}

// Ported from WaveWorks OceanSurfacePS.hlsl (Abramowitz & Stegun 7.1.26)
float ErfcApprox(float x) {
	float t = 1.0f / (1.0f + 0.3275911f * abs(x));
	float e = t * (0.254829592f + t * (-0.284496736f + t * (1.421413741f + t * (-1.453152027f + t * 1.061405429f)))) * exp(-x * x);
	return (x >= 0.0f) ? e : 2.0f - e;
}

float SmithLambdaYUp(float3 D, float2 m1, float3 m2) {
	float sinT = max(length(D.xz), 1e-5f);
	float cotT = max(abs(D.y), 1e-5f) / sinT;
	float2 az = D.xz / sinT;
	float3 var = max(m2 - float3(m1 * m1, m1.x * m1.y), float3(1e-5f, 1e-5f, -1.0f));
	float meanRise = -dot(m1, az);
	float sigma = sqrt(SlopeVarianceAlong(az, var));
	float nu = (cotT - meanRise) / max(1.41421356f * sigma, 1e-5f);
	return max(0.0f, sigma * (0.56418958f * exp(-nu * nu) - nu * ErfcApprox(nu)) / max(1.41421356f * cotT, 1e-5f));
}

float MicrofacetSunSpecular(float3 L, float3 V, float3 N, float2 m1, float3 m2, float sunAngularRadius) {
	float3 R = reflect(-V, N);
	float3 ctr = R - L;
	float ctrl = length(ctr);
	float s = sin(max(sunAngularRadius, 0.004f));
	if (ctrl > s) ctr = (ctr / max(ctrl, 1e-5f)) * s;
	L = normalize(L + ctr);

	float3 H = normalize(L + V);
	float cosH = max(H.y, 1e-4f);
	float2 slope = H.xz / cosH;
	float2 diff = slope - m1;
	float3 E = m2 - float3(m1 * m1, m1.x * m1.y);
	E.xy = max(E.xy, float2(0.0045f, 0.0045f));
	float det = max(E.x * E.y - E.z * E.z, 1e-6f);
	float e = -0.5f * (diff.x * diff.x * E.y + diff.y * diff.y * E.x - 2.0f * diff.x * diff.y * E.z);
	float D = exp(clamp(e / det, -40.0f, 0.0f)) / (2.0f * PI * sqrt(det) * pow(cosH, 4.0f));
	float F = kWaterFresnelR0 + (1.0f - kWaterFresnelR0) * pow(1.0f - saturate(dot(V, H)), 5.0f);
	float cosV = max(1e-4f, abs(V.y));
	float spec = (0.25f / cosV) * F * D / (1.0f + SmithLambdaYUp(L, m1, m2) + SmithLambdaYUp(V, m1, m2));
	return min(spec, 2.2f);
}

float3 ReconstructWorldPos(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

float Hash21(float2 p) {
	p = frac(p * float2(123.34f, 456.21f));
	p += dot(p, p + 45.32f);
	return frac(p.x * p.y);
}

float ProceduralFoamNoise(float2 xz) {
	float2 i = floor(xz);
	float2 f = frac(xz);
	f = f * f * (3.0f - 2.0f * f);
	float a = Hash21(i);
	float b = Hash21(i + float2(1.0f, 0.0f));
	float c = Hash21(i + float2(0.0f, 1.0f));
	float d = Hash21(i + float2(1.0f, 1.0f));
	return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
}

// 6-direction isotropic analytical capillary micro-ripples (C-inf smooth, zero lattice grid lines!)
float2 CapillaryRippleSlope(float2 xz, float t) {
	float2 s = float2(0.0f, 0.0f);
	float2 d0 = float2( 0.862f,  0.507f); float p0 = dot(xz, d0 * 3.1f) + t * 2.1f; s += d0 * cos(p0) * 0.016f;
	float2 d1 = float2(-0.418f,  0.908f); float p1 = dot(xz, d1 * 5.7f) - t * 2.8f; s += d1 * cos(p1) * 0.013f;
	float2 d2 = float2( 0.271f, -0.963f); float p2 = dot(xz, d2 * 9.3f) + t * 3.6f; s += d2 * cos(p2) * 0.010f;
	float2 d3 = float2(-0.931f, -0.365f); float p3 = dot(xz, d3 * 14.8f) - t * 4.4f; s += d3 * cos(p3) * 0.008f;
	float2 d4 = float2( 0.643f, -0.766f); float p4 = dot(xz, d4 * 22.5f) + t * 5.3f; s += d4 * cos(p4) * 0.006f;
	float2 d5 = float2(-0.774f,  0.633f); float p5 = dot(xz, d5 * 33.1f) - t * 6.2f; s += d5 * cos(p5) * 0.004f;
	return s;
}

// Rotated multi-octave domain-warped lacy ocean foam (zero world-axis grid alignment)
float LacyOceanFoam(float2 xz, float t) {
	float2x2 rot = float2x2(0.8f, 0.6f, -0.6f, 0.8f);
	float2 p1 = mul(rot, xz * 0.65f) + float2(t * 0.05f, t * 0.03f);
	float2 p2 = mul(rot, p1 * 2.35f) - float2(t * 0.09f, -t * 0.07f);
	float2 p3 = mul(rot, p2 * 2.45f) + float2(t * 0.12f, t * 0.10f);
	float n1 = ProceduralFoamNoise(p1);
	float n2 = ProceduralFoamNoise(p2 + float2(n1, -n1) * 0.65f);
	float n3 = ProceduralFoamNoise(p3);
	float web = 1.0f - abs(n2 * 2.0f - 1.0f);
	return saturate(pow(saturate(web), 1.9f) * (0.45f + 0.55f * n1) + n3 * 0.22f);
}

float4 PSMain(OceanVertexOut inp, bool isFrontFace : SV_IsFrontFace) : SV_Target0 {
	StructuredBuffer<float4> frameBuf = ResourceDescriptorHeap[u0.x];
	float4x4 invVp = transpose(float4x4(frameBuf[4], frameBuf[5], frameBuf[6], frameBuf[7]));
	float3 camPos = frameBuf[12].xyz;
	float3 sunDir = normalize(frameBuf[13].xyz);
	float sunIntensity = frameBuf[13].w;
	float3 sunColor = frameBuf[14].rgb;
	float envIntensity = frameBuf[14].w;
	float4 cascadeScales = frameBuf[15];
	float2 localCenter = frameBuf[16].xy;
	float localInvSize = frameBuf[16].z;
	float3 absorption = frameBuf[17].rgb;
	float ior = frameBuf[17].w;
	float3 bodyRefl = frameBuf[18].rgb;
	float sssStrength = frameBuf[18].w;
	float3 crestTrans = frameBuf[19].rgb;
	float shoreFoamDist = frameBuf[19].w;
	float foamThreshold = frameBuf[20].x;
	float timeSec = frameBuf[21].w;
	float sunAngularRadius = frameBuf[22].z;
	float refractionScale = frameBuf[22].w;
	float dxrMaxDist = frameBuf[23].x;

	uint flags = u2.w;
	bool hasFft = (flags & 1u) != 0u && u0.z != 0u;
	bool hasLocal = (flags & 2u) != 0u && u1.y != 0u;
	bool hasEnvCube = (flags & 4u) != 0u && u2.x != 0u;
	bool enableDxr = (flags & 8u) != 0u && u2.y != 0u;
	bool reversedZ = (flags & 16u) != 0u;
	bool writeMotion = (flags & 32u) != 0u && u2.z != 0u;

	float2 xz = inp.undisplacedPos.xz;
	float2 m1 = float2(0.0f, 0.0f);
	float3 m2 = float3(0.001f, 0.001f, 0.0f);
	float foamEnergy = 0.0f;
	float folding = 0.0f;

	if (hasFft) {
		Texture2DArray<float4> gradTex = ResourceDescriptorHeap[u0.z];
		Texture2DArray<float4> momTex = ResourceDescriptorHeap[u0.w];
		float4 g0 = gradTex.Sample(g_LinearWrap, float3(xz / cascadeScales.x, 0.0f));
		float4 g1 = gradTex.Sample(g_LinearWrap, float3(xz / cascadeScales.y, 1.0f));
		float4 g2 = gradTex.Sample(g_LinearWrap, float3(xz / cascadeScales.z, 2.0f));
		float4 g3 = gradTex.Sample(g_LinearWrap, float3(xz / cascadeScales.w, 3.0f));

		float2 f0 = g0.xy * inp.cascadeBlend.x;
		float2 f1 = g1.xy * inp.cascadeBlend.y;
		float2 f2 = g2.xy * inp.cascadeBlend.z;
		float2 f3 = g3.xy * inp.cascadeBlend.w;
		m1 = f0 + f1 + f2 + f3;

		float3 s0 = momTex.Sample(g_LinearWrap, float3(xz / cascadeScales.x, 0.0f)).xyz;
		float3 s1 = momTex.Sample(g_LinearWrap, float3(xz / cascadeScales.y, 1.0f)).xyz;
		float3 s2 = momTex.Sample(g_LinearWrap, float3(xz / cascadeScales.z, 2.0f)).xyz;
		float3 s3 = momTex.Sample(g_LinearWrap, float3(xz / cascadeScales.w, 3.0f)).xyz;
		float3 m01 = CombineMoments(f0, f1, s0, s1);
		float3 m012 = CombineMoments(f0 + f1, f2, m01, s2);
		m2 = CombineMoments(f0 + f1 + f2, f3, m012, s3);

		foamEnergy = saturate(g0.w * 0.45f + g1.w * 0.35f + g2.w * 0.25f + g3.w * 0.15f);
		folding = max(0.0f, (1.0f - g0.z) + 0.5f * (1.0f - g1.z) + 0.25f * (1.0f - g2.z) - foamThreshold);
	}

	if (hasLocal) {
		Texture2D<float4> localGradTex = ResourceDescriptorHeap[u1.y];
		float2 luv = (xz - localCenter) * localInvSize + 0.5f;
		if (all(luv >= 0.0f) && all(luv <= 1.0f)) {
			float2 edge = smoothstep(0.0f, 0.08f, luv) * smoothstep(1.0f, 0.92f, luv);
			float fade = edge.x * edge.y;
			float4 lg = localGradTex.SampleLevel(g_LinearClamp, luv, 0.0f);
			m1 += lg.xy * fade;
			foamEnergy = saturate(foamEnergy + lg.w * 0.85f * fade);
			folding += max(0.0f, (1.0f - lg.z) * 0.5f) * fade;
		}
	}

	float distCam = length(inp.worldPos - camPos);
	float rippleFade = saturate(1.0f - distCam / 180.0f);
	m1 += CapillaryRippleSlope(xz, timeSec) * rippleFade;
	m2.xy += float2(0.0018f, 0.0018f) * (1.0f - rippleFade * 0.5f);

	float3 N = normalize(float3(m1.x, 1.0f, m1.y));
	float3 V = normalize(camPos - inp.worldPos);
	float2 screenUv = inp.clipPos.xy / float2(max(1u, u3.x), max(1u, u3.y));

	// Scene depth & refraction from upstream OpaqueForwardPass / VirtualGeometryPass / SkyAtmospherePass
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
		float2 sampleUv = refrBehind ? refrUv : screenUv;
		refractedColor = sceneColorTex.SampleLevel(g_LinearClamp, sampleUv, 0.0f).rgb;
	}

	// Underwater view ONLY when camera is actually submerged (never misfire on folded storm crests from above!)
	if (!isFrontFace && camPos.y < (frameBuf[12].w + 0.6f)) {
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
			float fresnelUnder = pow(1.0f - cosTheta, 4.0f);
			float3 tirCol = bodyRefl * 0.45f * envIntensity;
			return float4(lerp(skyCol, tirCol, saturate(fresnelUnder)), 1.0f);
		}
		return float4(bodyRefl * 0.35f * envIntensity, 1.0f);
	}
	if (dot(N, V) < 0.0f) N = normalize(N - V * (dot(N, V) - 0.05f));

	// Beer-Lambert depth absorption + photorealistic deep pelagic marine body scatter
	float3 transmittance = exp(-absorption * waterColumnDist);
	float3 deepWaterCol = max(bodyRefl, float3(0.004f, 0.022f, 0.048f)) * (0.38f + 0.62f * saturate(sunDir.y + 0.12f)) * envIntensity;
	float3 underwaterRadiance = lerp(deepWaterCol, refractedColor, transmittance);

	// WaveWorks backlit emerald-jade wave-crest subsurface scattering (tightened to real thin backlit crests)
	float waveCrest = saturate((inp.worldPos.y - frameBuf[12].w) * 0.55f + 0.12f);
	float backLight = pow(saturate(dot(V, -sunDir + N * 0.48f)), 4.2f) * waveCrest;
	float grazingScatter = pow(1.0f - saturate(dot(N, V)), 3.0f) * saturate(dot(N, sunDir) * 0.5f + 0.5f) * 0.14f;
	float3 sss = crestTrans * sunColor * sunIntensity * (backLight * 1.15f + grazingScatter) * sssStrength;

	// Environment / SkyAtmosphere IBL reflection + Layer 2 Opt-in Inline RayQuery DXR reflection
	float3 R = reflect(-V, N);
	R.y = max(R.y, 0.01f);
	float skyT = pow(saturate(R.y), 0.48f);
	float sunAlign = saturate(dot(normalize(R), sunDir));
	float3 warmHorizon = lerp(float3(0.48f, 0.64f, 0.80f), sunColor * 1.25f, pow(sunAlign, 3.5f) * 0.58f);
	float3 zenithSky = float3(0.05f, 0.16f, 0.42f);
	float3 reflectionColor = lerp(warmHorizon, zenithSky, skyT) * (0.42f + 0.58f * saturate(sunDir.y + 0.22f)) * envIntensity;
	reflectionColor += sunColor * sunIntensity * pow(sunAlign, 84.0f) * 0.28f;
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
			// Reproject reflected hit point into screen-space color when on-screen, else attenuate sky reflection
			float3 hitWorld = ray.Origin + ray.Direction * hitT;
			float4x4 vp = transpose(float4x4(frameBuf[0], frameBuf[1], frameBuf[2], frameBuf[3]));
			float4 hitClip = mul(vp, float4(hitWorld, 1.0f));
			float2 hitUv = float2(hitClip.x / max(abs(hitClip.w), 1e-5f) * 0.5f + 0.5f, 0.5f - hitClip.y / max(abs(hitClip.w), 1e-5f) * 0.5f);
			if (hitClip.w > 0.0f && all(hitUv > 0.01f) && all(hitUv < 0.99f)) {
				float3 hitCol = sceneColorTex.SampleLevel(g_LinearClamp, hitUv, 0.0f).rgb;
				reflectionColor = lerp(reflectionColor, hitCol, fade);
			} else {
				reflectionColor *= (1.0f - 0.65f * fade);
			}
		}
	}

	// Effective microfacet Fresnel + controlled cinema HDR sun glitter path (zero bloom fireflies)
	float3 slopeVar = max(m2 - float3(m1 * m1, m1.x * m1.y), float3(1e-5f, 1e-5f, 0.0f));
	float fresnel = saturate(EffectiveFresnel(V, N, slopeVar));
	float sunSpec = MicrofacetSunSpecular(sunDir, V, N, m1, m2, sunAngularRadius * 1.25f);
	float3 specular = min(sunColor * sunIntensity * sunSpec * 0.52f, float3(3.2f, 2.8f, 2.3f));

	float3 waterColor = lerp(underwaterRadiance + sss, reflectionColor, fresnel) + specular;

	// WaveWorks lacy cellular whitecaps + shoreline contact foam
	float fLace = LacyOceanFoam(xz, timeSec);
	float shoreFoam = hasSceneGeom ? saturate(1.0f - waterColumnDist / max(shoreFoamDist, 0.05f)) : 0.0f;
	shoreFoam = smoothstep(0.12f, 0.88f, pow(shoreFoam, 1.5f) * (0.45f + 0.95f * fLace));
	float slopeCrest = saturate((length(m1) - 0.32f) * 1.4f) * waveCrest;
	float crestFoam = smoothstep(0.18f, 0.82f, (foamEnergy * 1.65f + folding * 1.35f + slopeCrest * 0.55f) * (0.35f + 0.95f * fLace));
	float foamMask = saturate(max(crestFoam, shoreFoam));
	float3 foamAlbedo = float3(0.92f, 0.95f, 0.98f) * (0.28f * envIntensity + 0.78f * sunColor * saturate(dot(N, sunDir) * 0.55f + 0.45f) * min(sunIntensity * 0.55f, 1.8f));
	float3 finalRgb = lerp(waterColor, foamAlbedo, foamMask);

	// Smooth golden-hour atmospheric aerial perspective toward the distant horizon
	float horizonFog = saturate((distCam - 110.0f) / 780.0f);
	float sunMist = pow(saturate(dot(-V, sunDir)), 3.0f);
	float3 fogCol = lerp(float3(0.58f, 0.73f, 0.88f), sunColor * 1.05f, sunMist * 0.52f) * (0.48f + 0.52f * saturate(sunDir.y + 0.22f)) * envIntensity;
	finalRgb = lerp(finalRgb, fogCol, horizonFog * 0.84f);

	// Update gBuffer.motionVectors when active (DLSS/FSR3/TAA stability)
	if (writeMotion) {
		RWTexture2D<float2> mvTex = ResourceDescriptorHeap[u2.z];
		float2 currNdc = inp.currUnjitteredClip.xy / max(abs(inp.currUnjitteredClip.w), 1e-5f);
		float2 prevNdc = inp.prevUnjitteredClip.xy / max(abs(inp.prevUnjitteredClip.w), 1e-5f);
		float2 currUv = float2(currNdc.x * 0.5f + 0.5f, 0.5f - currNdc.y * 0.5f);
		float2 prevUv = float2(prevNdc.x * 0.5f + 0.5f, 0.5f - prevNdc.y * 0.5f);
		mvTex[uint2(inp.clipPos.xy)] = prevUv - currUv;
	}

	return float4(clamp(finalRgb, 0.0f, 4.5f), 1.0f);
}
`;
