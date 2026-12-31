/**
 * Native D3D12 Mesh Shader + Compute Shaders (ms_6_6 / ps_6_6 / cs_6_6) for
 * Screen-Space Fluid Rendering (SSFR) with Narrow-Range Bilateral Depth Filtering
 * (Truong & Yuksel 2018 / NVIDIA Flow EllipsoidRasterSmooth reference, BSD-3-Clause).
 */

const SSFR_COMMON = `
SamplerState g_LinearClamp : register(s1);

cbuffer SsfrRootConstants : register(b0) {
	uint4 u0; // width, height, particleCount, positionsSrv
	uint4 u1; // frameBufSrv, fluidDepthSrv, thicknessSrv, sceneColorSrv
	uint4 u2; // sceneDepthSrv, outColorUav, envSrv, flags (bit0=reversedZ, bit1=hasEnvCube, bit2=horizontalPass)
	uint4 u3; // filterOutUav, filterRadius, _, _
};

// FrameBuf layout (16 float4s):
// [0..3]   viewProj
// [4..7]   invViewProj
// [8..11]  viewMatrix
// [12]     camPos.xyz, particleRadius
// [13]     camRight.xyz, ior
// [14]     camUp.xyz, roughness
// [15]     absorption.rgb, thicknessScale
// [16]     scatterColor.rgb, envIntensity
// [17]     sunDir.xyz, sunIntensity
// [18]     sunColor.rgb, refractionStrength
`;

/**
 * Mesh Shader (ms_6_6): emits 16 screen-aligned particle sphere billboards (64v / 32t) per workgroup
 * directly from any `StructuredBuffer<float4>` positions buffer (zero vertex-buffer setup).
 * @type {string}
 */
export const LIQUID_PARTICLE_SPHERE_MS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float radius : TEXCOORD2;
};

[numthreads(16, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices ParticleVertOut verts[64],
	out indices uint3 tris[32]) {

	uint baseP = gid * 16u;
	uint activeCount = (baseP < u0.z) ? min(16u, u0.z - baseP) : 0u;
	SetMeshOutputCounts(activeCount * 4u, activeCount * 2u);
	if (gtid >= activeCount) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	StructuredBuffer<float4> posBuf = ResourceDescriptorHeap[u0.w];

	float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camRight = fb[13].xyz;
	float3 camUp = fb[14].xyz;
	float radius = fb[12].w * 1.95f;

	float3 wp = posBuf[baseP + gtid].xyz;
	float3 vpCenter = mul(viewMat, float4(wp, 1.0f)).xyz;

	static const float2 kCorners[4] = {
		float2(-1.0f, -1.0f),
		float2( 1.0f, -1.0f),
		float2(-1.0f,  1.0f),
		float2( 1.0f,  1.0f),
	};

	uint vBase = gtid * 4u;
	[unroll]
	for (uint c = 0u; c < 4u; ++c) {
		float2 uv = kCorners[c];
		float3 cornerWorld = wp + (camRight * uv.x + camUp * uv.y) * radius;
		ParticleVertOut vo;
		vo.clipPos = mul(vp, float4(cornerWorld, 1.0f));
		vo.quadUv = uv;
		vo.viewPos = vpCenter;
		vo.radius = radius;
		verts[vBase + c] = vo;
	}

	uint tBase = gtid * 2u;
	// Strict CCW front-facing triangles
	tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
	tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid depth ps.
 * @type {string}
 */
export const LIQUID_DEPTH_PS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float radius : TEXCOORD2;
};

float4 PSMain(ParticleVertOut inp) : SV_Target0 {
	float r2 = dot(inp.quadUv, inp.quadUv);
	if (r2 > 1.0f) discard;
	float nz = sqrt(max(0.0f, 1.0f - r2));
	// Store linear view-space depth (positive forward distance) + sphere thickness weight
	float viewDepth = max(0.001f, -inp.viewPos.z - nz * inp.radius);
	return float4(viewDepth, nz * inp.radius * 2.0f, 0.0f, 1.0f);
}
`;

/**
 * HLSL SM 6.6 shader source for liquid thickness ps.
 * @type {string}
 */
export const LIQUID_THICKNESS_PS_HLSL = `${SSFR_COMMON}

struct ParticleVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float3 viewPos : TEXCOORD1;
	float radius : TEXCOORD2;
};

float4 PSMain(ParticleVertOut inp) : SV_Target0 {
	float r2 = dot(inp.quadUv, inp.quadUv);
	if (r2 > 1.0f) discard;
	float nz = sqrt(max(0.0f, 1.0f - r2));
	float thickness = nz * inp.radius * 2.0f;
	return float4(thickness, thickness, thickness, 1.0f);
}
`;

/**
 * Separable Narrow-Range Bilateral Depth Filter (Truong & Yuksel 2018):
 * smooths particle bumps while preserving crisp silhouettes between foreground & background droplets.
 * @type {string}
 */
export const LIQUID_NARROW_RANGE_FILTER_CS_HLSL = `${SSFR_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> inDepth = ResourceDescriptorHeap[u1.y];
	RWTexture2D<float4> outDepth = ResourceDescriptorHeap[u3.x];
	float4 center = inDepth.Load(int3(dtid.xy, 0));
	if (center.x <= 1e-4f || center.x > 1e4f) {
		outDepth[dtid.xy] = center;
		return;
	}

	bool horizontal = (u2.w & 4u) != 0u;
	int radius = int(min(u3.y, 12u));
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	float pRad = max(fb[12].w, 0.02f);
	float d0 = center.x;
	float rangeThreshold = max(pRad * 3.0f, d0 * 0.045f);
	float sigmaSpatial = max(float(radius) * 0.55f, 1.2f);
	float inv2Sig2 = 1.0f / (2.0f * sigmaSpatial * sigmaSpatial);

	float lower = d0 - rangeThreshold;
	float upper = d0 + rangeThreshold;
	float sum = d0;
	float wSum = 1.0f;

	[loop]
	for (int i = -radius; i <= radius; ++i) {
		if (i == 0) continue;
		int2 offset = horizontal ? int2(i, 0) : int2(0, i);
		int2 sc = clamp(int2(dtid.xy) + offset, int2(0, 0), int2(int(w) - 1, int(h) - 1));
		float d = inDepth.Load(int3(sc, 0)).x;
		if (d <= 1e-4f || d > 1e4f) continue;
		// Narrow-range clamp prevents background droplets from pulling foreground depth
		if (d > upper) continue;
		float clampedD = max(d, lower);
		float ws = exp(-float(i * i) * inv2Sig2);
		sum += clampedD * ws;
		wSum += ws;
	}

	outDepth[dtid.xy] = float4(sum / max(wSum, 1e-5f), center.y, center.z, 1.0f);
}
`;

/**
 * Reconstructs world-space surface normals from narrow-range smoothed depth, applies Beer-Lambert
 * thickness absorption, background refraction, Fresnel IBL/sky reflection, and solar specular.
 * @type {string}
 */
export const LIQUID_SSFR_COMPOSITE_CS_HLSL = `${SSFR_COMMON}

float3 ReconstructWorld(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> fluidDepthTex = ResourceDescriptorHeap[u1.y];
	Texture2D<float4> thickTex = ResourceDescriptorHeap[u1.z];
	Texture2D<float4> sceneColorTex = ResourceDescriptorHeap[u1.w];
	Texture2D<float> sceneDepthTex = ResourceDescriptorHeap[u2.x];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u2.y];

	float4 base = sceneColorTex.Load(int3(dtid.xy, 0));
	float linD = fluidDepthTex.Load(int3(dtid.xy, 0)).x;
	if (linD <= 1e-4f || linD > 1e4f) {
		outColor[dtid.xy] = base;
		return;
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camPos = fb[12].xyz;
	float3 camRight = fb[13].xyz;
	float ior = fb[13].w;
	float3 camUp = fb[14].xyz;
	float roughness = max(fb[14].w, 0.02f);
	float3 absorption = fb[15].rgb;
	float thickScale = fb[15].w;
	float3 scatterCol = fb[16].rgb;
	float envIntensity = fb[16].w;
	float3 sunDir = normalize(fb[17].xyz);
	float sunIntensity = fb[17].w;
	float3 sunColor = fb[18].rgb;
	float refrStrength = fb[18].w;

	bool reversedZ = (u2.w & 1u) != 0u;
	bool hasEnvCube = (u2.w & 2u) != 0u && u2.z != 0u;

	float2 invSize = 1.0f / float2(float(w), float(h));
	float2 uv = (float2(dtid.xy) + 0.5f) * invSize;
	float3 camFwd = normalize(cross(camUp, camRight));

	// Reconstruct world-space ray and view-space Z accurately
	float3 farW = ReconstructWorld(uv, reversedZ ? 0.001f : 0.999f, invVp);
	float3 rayDir = normalize(farW - camPos);
	float rayCosFwd = max(dot(rayDir, camFwd), 0.1f);

	// Compare view-space Z against opaque scene depth (VG + standard meshes)
	float sDepth = sceneDepthTex.Load(int3(dtid.xy, 0));
	bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
	if (hasScene) {
		float3 sceneW = ReconstructWorld(uv, sDepth, invVp);
		float sceneViewZ = -mul(viewMat, float4(sceneW, 1.0f)).z;
		if (linD > sceneViewZ + 0.015f) {
			outColor[dtid.xy] = base;
			return;
		}
	}

	// Exact 3D world-space position reconstruction for silhouette-preserving smooth normals
	float3 posC = camPos + rayDir * (linD / rayCosFwd);
	int2 p = int2(dtid.xy);
	float dL = fluidDepthTex.Load(int3(max(0, p.x - 1), p.y, 0)).x;
	float dR = fluidDepthTex.Load(int3(min(int(w) - 1, p.x + 1), p.y, 0)).x;
	float dU = fluidDepthTex.Load(int3(p.x, max(0, p.y - 1), 0)).x;
	float dD = fluidDepthTex.Load(int3(p.x, min(int(h) - 1, p.y + 1), 0)).x;

	float3 rdL = normalize(ReconstructWorld(uv - float2(invSize.x, 0.0f), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdR = normalize(ReconstructWorld(uv + float2(invSize.x, 0.0f), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdU = normalize(ReconstructWorld(uv - float2(0.0f, invSize.y), reversedZ ? 0.001f : 0.999f, invVp) - camPos);
	float3 rdD = normalize(ReconstructWorld(uv + float2(0.0f, invSize.y), reversedZ ? 0.001f : 0.999f, invVp) - camPos);

	float3 posL = camPos + rdL * (dL / max(dot(rdL, camFwd), 0.1f));
	float3 posR = camPos + rdR * (dR / max(dot(rdR, camFwd), 0.1f));
	float3 posU = camPos + rdU * (dU / max(dot(rdU, camFwd), 0.1f));
	float3 posD = camPos + rdD * (dD / max(dot(rdD, camFwd), 0.1f));

	bool okL = dL > 1e-4f && abs(dL - linD) < 0.35f;
	bool okR = dR > 1e-4f && abs(dR - linD) < 0.35f;
	bool okU = dU > 1e-4f && abs(dU - linD) < 0.35f;
	bool okD = dD > 1e-4f && abs(dD - linD) < 0.35f;

	float3 ddx = (okL && okR) ? ((abs(dR - linD) < abs(linD - dL)) ? (posR - posC) : (posC - posL))
		: (okR ? (posR - posC) : (okL ? (posC - posL) : camRight * 0.01f));
	float3 ddy = (okU && okD) ? ((abs(dD - linD) < abs(linD - dU)) ? (posD - posC) : (posC - posU))
		: (okD ? (posD - posC) : (okU ? (posC - posU) : -camUp * 0.01f));

	float3 N = normalize(cross(ddy, ddx));
	float3 V = -rayDir;
	if (dot(N, V) < 0.0f) N = -N;

	float thickness = max(0.08f, thickTex.Load(int3(dtid.xy, 0)).x * thickScale);
	float2 refrUv = clamp(uv + float2(dot(N, camRight), -dot(N, camUp)) * refrStrength * min(thickness, 1.8f), float2(0.001f, 0.001f), float2(0.999f, 0.999f));
	float3 bgColor = sceneColorTex.SampleLevel(g_LinearClamp, refrUv, 0.0f).rgb;

	float3 transmittance = exp(-absorption * thickness * 1.4f);
	float3 bodyTint = scatterCol * (0.45f + 0.55f * saturate(dot(N, sunDir) * 0.5f + 0.5f)) * envIntensity;
	float3 refracted = lerp(bodyTint, bgColor, transmittance);

	float3 R = reflect(-V, N);
	// Studio / sky gradient reflection when scene.environment is not set
	float skyUp = saturate(R.y * 0.5f + 0.5f);
	float3 reflCol = lerp(float3(0.08f, 0.13f, 0.18f), float3(0.55f, 0.76f, 0.95f), pow(skyUp, 1.2f)) * envIntensity;
	reflCol += sunColor * pow(saturate(dot(R, sunDir)), 48.0f) * 1.2f;
	if (hasEnvCube) {
		TextureCube<float4> envCube = ResourceDescriptorHeap[u2.z];
		reflCol = envCube.SampleLevel(g_LinearClamp, R, roughness * 5.0f).rgb * envIntensity;
	}

	float f0 = pow((1.0f - ior) / (1.0f + ior), 2.0f);
	float fresnel = f0 + (1.0f - f0) * pow(1.0f - saturate(dot(N, V)), 5.0f);

	float3 H = normalize(sunDir + V);
	float specExp = clamp(2.0f / max(roughness * roughness, 0.003f), 16.0f, 380.0f);
	float spec = pow(saturate(dot(N, H)), specExp) * 1.15f;
	float rimGlint = pow(1.0f - saturate(dot(N, V)), 3.0f) * 0.12f;
	float3 finalRgb = lerp(refracted, reflCol, saturate(fresnel * 1.15f)) + sunColor * sunIntensity * spec + bodyTint * rimGlint;
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), 1.0f);
}
`;
