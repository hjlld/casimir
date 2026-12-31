/**
 * HLSL SM 6.6 Bindless compute shaders for underwater ocean caustics projection
 * and split-view underwater camera volumetric scattering & waterline meniscus.
 */

/**
 * HLSL SM 6.6 shader source for ocean caustics cs.
 * @type {string}
 */
export const OCEAN_CAUSTICS_CS_HLSL = `
// Projects refracted WaveWorks 4-cascade Jacobian caustics with RGB dispersion onto submerged scene geometry
// (compatible with both OpaqueForwardPass and VirtualGeometryPass via shared gBuffer.depth).
SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

cbuffer CausticsConstants : register(b0) {
	uint4 u0; // width, height, inputColorSrv, depthSrv
	uint4 u1; // outputColorUav, gradFoamSrv, frameBufSrv, flags (bit0=reversedZ)
};

// FrameBuf layout (10 float4s):
// [0..3] invViewProj
// [4]    sunDir.xyz, seaLevel
// [5]    sunColor.rgb, causticsStrength
// [6]    cascadeScales.xyzw
// [7]    absorption.rgb, maxCausticsDepth
// [8]    dispersionOffset, timeSeconds, _, _

float3 ReconstructWorld(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

float SampleCausticChannel(Texture2DArray<float4> gradTex, float2 projXZ, float4 scales) {
	// Convergence of refracted rays correlates with negative surface divergence / low Jacobian
	float4 g1 = gradTex.SampleLevel(g_LinearWrap, float3(projXZ / scales.y, 1.0f), 0.5f);
	float4 g2 = gradTex.SampleLevel(g_LinearWrap, float3(projXZ / scales.z, 2.0f), 0.5f);
	float4 g3 = gradTex.SampleLevel(g_LinearWrap, float3(projXZ / scales.w, 3.0f), 0.5f);
	float c1 = saturate(1.15f - g1.z);
	float c2 = saturate(1.12f - g2.z);
	float c3 = saturate(1.08f - g3.z);
	float sharp = pow(saturate(c1 * 0.45f + c2 * 0.55f + c3 * 0.35f), 3.0f);
	return sharp;
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> inColor = ResourceDescriptorHeap[u0.z];
	Texture2D<float> depthTex = ResourceDescriptorHeap[u0.w];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u1.x];

	float4 base = inColor.Load(int3(dtid.xy, 0));
	float depth = depthTex.Load(int3(dtid.xy, 0));
	bool reversedZ = (u1.w & 1u) != 0u;
	bool validDepth = reversedZ ? (depth > 1e-6f) : (depth < 0.999999f);
	if (!validDepth || u1.y == 0u) {
		outColor[dtid.xy] = base;
		return;
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.z];
	float4x4 invVp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float3 sunDir = normalize(fb[4].xyz);
	float seaLevel = fb[4].w;
	float3 sunColor = fb[5].rgb;
	float strength = fb[5].w;
	float4 scales = fb[6];
	float3 absorption = fb[7].rgb;
	float maxDepth = max(fb[7].w, 1.0f);
	float dispOffset = fb[8].x;

	float2 uv = (float2(dtid.xy) + 0.5f) / float2(float(w), float(h));
	float3 wp = ReconstructWorld(uv, depth, invVp);
	float subDepth = seaLevel - wp.y;
	if (subDepth <= 0.01f || subDepth >= maxDepth || sunDir.y <= 0.02f) {
		outColor[dtid.xy] = base;
		return;
	}

	// Project along refracted solar ray to water surface plane
	float3 refrSun = refract(-sunDir, float3(0.0f, 1.0f, 0.0f), 1.0f / 1.333f);
	float tHit = subDepth / max(-refrSun.y, 0.15f);
	float2 surfXZ = wp.xz - refrSun.xz * tHit;

	Texture2DArray<float4> gradTex = ResourceDescriptorHeap[u1.y];
	float2 dispDir = normalize(refrSun.xz + float2(1e-4f, 0.0f)) * dispOffset * min(subDepth, 6.0f);
	float cR = SampleCausticChannel(gradTex, surfXZ + dispDir, scales);
	float cG = SampleCausticChannel(gradTex, surfXZ, scales);
	float cB = SampleCausticChannel(gradTex, surfXZ - dispDir, scales);

	float depthFade = smoothstep(0.01f, 0.35f, subDepth) * saturate(1.0f - subDepth / maxDepth);
	float3 atten = exp(-absorption * subDepth * 0.6f);
	float3 caustic = float3(cR, cG, cB) * sunColor * strength * depthFade * atten;
	outColor[dtid.xy] = float4(base.rgb + caustic, base.a);
}
`;

/**
 * HLSL SM 6.6 shader source for ocean underwater post cs.
 * @type {string}
 */
export const OCEAN_UNDERWATER_POST_CS_HLSL = `
// Split-view waterline meniscus + exponential underwater volumetric scattering & solar God-rays.
SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

cbuffer UnderwaterConstants : register(b0) {
	uint4 u0; // width, height, inputColorSrv, depthSrv
	uint4 u1; // outputColorUav, dispArraySrv, frameBufSrv, flags (bit0=reversedZ, bit1=hasFft)
};

// FrameBuf layout (10 float4s):
// [0..3] invViewProj
// [4]    camPos.xyz, seaLevel
// [5]    sunDir.xyz, fogDensity
// [6]    underwaterTint.rgb, scatteringStrength
// [7]    absorption.rgb, nearPlaneDist
// [8]    cascadeScales.xyzw
// [9]    meniscusThickness, godRayStrength, _, _

float3 ReconstructWorld(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

float SampleWaveHeight(Texture2DArray<float4> dispTex, float2 xz, float4 scales) {
	float h = dispTex.SampleLevel(g_LinearWrap, float3(xz / scales.x, 0.0f), 0.0f).y;
	h += dispTex.SampleLevel(g_LinearWrap, float3(xz / scales.y, 1.0f), 0.0f).y;
	h += dispTex.SampleLevel(g_LinearWrap, float3(xz / scales.z, 2.0f), 0.0f).y;
	return h;
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> inColor = ResourceDescriptorHeap[u0.z];
	Texture2D<float> depthTex = ResourceDescriptorHeap[u0.w];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u1.x];

	float4 base = inColor.Load(int3(dtid.xy, 0));
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.z];
	float4x4 invVp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float3 camPos = fb[4].xyz;
	float seaLevel = fb[4].w;
	float3 sunDir = normalize(fb[5].xyz);
	float fogDensity = fb[5].w;
	float3 tint = fb[6].rgb;
	float scatterStrength = fb[6].w;
	float3 absorption = fb[7].rgb;
	float4 scales = fb[8];
	float meniscusWidth = fb[9].x;
	float godRayStrength = fb[9].y;

	bool reversedZ = (u1.w & 1u) != 0u;
	bool hasFft = (u1.w & 2u) != 0u && u1.y != 0u;

	float2 uv = (float2(dtid.xy) + 0.5f) / float2(float(w), float(h));
	float nearZ = reversedZ ? 0.9995f : 0.0005f;
	float3 nearWorld = ReconstructWorld(uv, nearZ, invVp);
	float waveH = seaLevel;
	if (hasFft) {
		Texture2DArray<float4> dispTex = ResourceDescriptorHeap[u1.y];
		waveH += SampleWaveHeight(dispTex, nearWorld.xz, scales);
	}

	float signedDist = nearWorld.y - waveH;
	// Split-view waterline dark refractive meniscus band
	if (abs(signedDist) < meniscusWidth) {
		float band = 1.0f - abs(signedDist) / max(meniscusWidth, 1e-4f);
		float3 meniscusCol = lerp(base.rgb, tint * 0.45f, band * 0.72f);
		outColor[dtid.xy] = float4(meniscusCol, base.a);
		return;
	}

	// Above water at this pixel's near-plane intersection -> pass through untouched
	if (signedDist >= 0.0f) {
		outColor[dtid.xy] = base;
		return;
	}

	float depth = depthTex.Load(int3(dtid.xy, 0));
	bool hasGeom = reversedZ ? (depth > 1e-6f) : (depth < 0.999999f);
	float3 rayDir = normalize(nearWorld - camPos);
	float dist = 80.0f;
	if (hasGeom) {
		float3 wp = ReconstructWorld(uv, depth, invVp);
		dist = length(wp - camPos);
	}

	float subCamDepth = max(0.0f, waveH - camPos.y);
	float3 atten = exp(-(absorption + fogDensity) * dist);
	float depthDarken = exp(-0.08f * subCamDepth);
	float sunAlign = pow(saturate(dot(rayDir, sunDir)), 6.0f);
	float3 scatterLight = tint * depthDarken * (0.65f + scatterStrength * sunAlign * godRayStrength);
	float3 finalRgb = base.rgb * atten + scatterLight * (1.0f - atten);
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
}
`;
