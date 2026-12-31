/**
 * Native D3D12 Pixel Shader (ps_6_6) for faithful NVIDIA WaveWorks 2.2 (MIT) ocean water shading,
 * cellular/halftoned whitecap foam (with developer-replaceable foam texture), subsurface aerated bubbles,
 * Beer-Lambert refraction, and Layer 2 opt-in Inline RayQuery DXR reflections.
 */

/**
 * Shared HLSL constant buffer and sampler header for ocean surface shaders.
 * @type {string}
 */
export const OCEAN_COMMON_UNIFORMS_HLSL = `
#define PI 3.14159265359f
static const float kWaterFresnelR0 = 0.020373f;

SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

cbuffer OceanRootConstants : register(b0) {
	uint4 u0; // frameDataSrv, dispSrv, gradFoamSrv, momentsSrv
	uint4 u1; // localStateSrv, localGradSrv, sceneColorSrv, sceneDepthSrv
	uint4 u2; // envSrv, tlasSrv, motionUav, flags (bit0=hasFft, bit1=hasLocal, bit2=hasEnvCube, bit3=enableDxr, bit4=reversedZ, bit5=writeMotion, bit6=hasFoamTex)
	uint4 u3; // screenW, screenH, patchCount, ringCount
	uint4 u4; // foamDetailSrv, _, _, _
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

/**
 * Pixel Shader (ps_6_6): faithful NVIDIA WaveWorks 2.2 OceanSurfacePS shading with bicubic
 * cascade-3 filtering, LEADR mip-faded moments, Ross/Bruneton Fresnel, SmithLambda,
 * Pope & Fry water optics, cellular halftoned whitecaps, Beer-Lambert refraction, and DXR reflections.
 * @type {string}
 */
export const OCEAN_SURFACE_PS_HLSL = `${OCEAN_COMMON_UNIFORMS_HLSL}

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
float2 SampleWaveWorksFoamMask(float2 xz, float foamEnergy, float surfaceFolding, float waveHats, bool hasFoamTex) {
	float2x2 rot = float2x2(0.8f, 0.6f, -0.6f, 0.8f);
	float lace, bubbles, subCloud;
	if (hasFoamTex && u4.x != 0u) {
		Texture2D<float4> fTex = ResourceDescriptorHeap[u4.x];
		float4 sLow = fTex.Sample(g_LinearWrap, xz * 0.055f);
		float4 sMid = fTex.Sample(g_LinearWrap, mul(rot, xz * 0.19f));
		float4 sHi = fTex.Sample(g_LinearWrap, mul(rot, xz * 0.52f));
		lace = saturate(sLow.r * 0.55f + sMid.r * 0.65f);
		bubbles = saturate(sMid.g * 0.5f + sHi.g * 0.7f);
		subCloud = saturate(sLow.b * 0.6f + sMid.b * 0.45f);
	} else {
		float2 pLow = mul(rot, xz * 0.22f), pHigh = mul(rot, pLow * 3.1f), pFine = mul(rot, pHigh * 2.7f);
		lace = saturate(1.0f - abs(SmoothNoise2D(pHigh) * 2.0f - 1.0f));
		bubbles = SmoothNoise2D(pFine);
		subCloud = SmoothNoise2D(pLow);
	}
	float drive = saturate(foamEnergy * 1.45f + max(0.0f, waveHats) * 1.25f + saturate(surfaceFolding) * 0.25f);
	float popThreshold = max(0.18f, saturate(1.0f - drive * 0.95f));
	float laceMask = smoothstep(popThreshold * 0.72f, popThreshold * 0.72f + 0.24f, lace * 0.68f + bubbles * 0.42f);
	float crestCap = smoothstep(0.38f, 0.92f, max(0.0f, waveHats) * 1.15f + foamEnergy * 0.65f) * (0.42f + 0.58f * bubbles);
	float surfFoam = saturate(max(laceMask * smoothstep(0.06f, 0.35f, drive), crestCap)) * 0.92f;
	float underBubbles = saturate((foamEnergy * 1.15f + max(0.0f, waveHats) * 0.55f) * subCloud);
	return float2(surfFoam, underBubbles);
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

		float2 uv0 = xz / cascadeScales.x, uv1 = xz / cascadeScales.y, uv2 = xz / cascadeScales.z, uv3 = xz / cascadeScales.w;
		float4 g0 = gradTex.Sample(g_LinearWrap, float3(uv0, 0.0f));
		float4 g1 = gradTex.Sample(g_LinearWrap, float3(uv1, 1.0f));
		float4 g2 = gradTex.Sample(g_LinearWrap, float3(uv2, 2.0f));
		float4 g3 = gradTex.Sample(g_LinearWrap, float3(uv3, 3.0f));

		float2 uvdx = ddx(uv0 * texSize), uvdy = ddy(uv0 * texSize);
		float lod0 = 0.5f * log2(max(max(dot(uvdx, uvdx), dot(uvdy, uvdy)), 1e-6f));
		float c2cLog = log2(max(cascadeScales.x / max(cascadeScales.y, 0.1f), 1.5f));
		float4 mipFade = 0.25f * float4(lod0, lod0 + c2cLog, lod0 + 2.0f * c2cLog, lod0 + 3.0f * c2cLog);
		if (mipFade.w < 1.0f) g3 = lerp(SampleArrayBicubic(gradTex, uv3, 3.0f, texSize), g3, saturate(mipFade.w));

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

		float4 cb = inp.cascadeBlend, cb2 = cb * cb;
		s0 = cb2.x * s0 + (1.0f - cb2.x) * low0;
		s1 = cb2.y * s1 + (1.0f - cb2.y) * low1;
		s2 = cb2.z * s2 + (1.0f - cb2.z) * low2;
		s3 = cb2.w * s3 + (1.0f - cb2.w) * low3;

		float2 f0 = g0.xy * cb.x, f1 = g1.xy * cb.y, f2 = g2.xy * cb.z, f3 = g3.xy * cb.w;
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

	float NdotV = dot(N, V);
	if (NdotV < 0.001f) N = normalize(N + V * (-NdotV + 0.001f));

	float3 transmittance = exp(-absorption * waterColumnDist);
	float3 deepBody = bodyRefl * (0.33f * envIntensity + 0.33f * saturate(dot(sunDir, N)) * sunColor * min(sunIntensity * 0.45f, 1.8f));
	float3 underwaterRadiance = lerp(deepBody, refractedColor, transmittance);

	float crestHeight = clamp((inp.worldPos.y - seaLevel) * (2.2f / maxWaveH), -1.0f, 1.0f);
	float scatterFactor = (0.30f + 0.25f * crestHeight) * pow(saturate(dot(sunDir, -V)), 4.0f) * (0.26f * pow(saturate(0.5f - 0.5f * dot(sunDir, N)), 3.0f));
	scatterFactor += 0.013f * pow(saturate(dot(V, N)), 2.0f);
	scatterFactor /= (1.0f + SmithLambdaYUp(V, m1, m2));
	float3 sss = crestTrans * scatterFactor * sunColor * sunIntensity * sssStrength;

	float3 R = reflect(-V, N);
	R.y = max(R.y, 0.01f);
	float skyT = pow(saturate(R.y), 0.48f);
	float sunAlign = saturate(dot(normalize(R), sunDir));
	float3 warmHorizon = lerp(float3(0.46f, 0.62f, 0.78f), sunColor * 1.15f, pow(sunAlign, 3.5f) * 0.5f);
	float3 reflectionColor = lerp(warmHorizon, float3(0.05f, 0.16f, 0.42f), skyT) * (0.42f + 0.58f * saturate(sunDir.y + 0.22f)) * envIntensity;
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

	bool hasFoamTex = (flags & 64u) != 0u;
	float2 foamPair = SampleWaveWorksFoamMask(xz, foamEnergy, surfaceFolding, foamWaveHats, hasFoamTex);
	float shoreRaw = hasSceneGeom ? saturate(1.0f - waterColumnDist / max(shoreFoamDist, 0.05f)) : 0.0f;
	float shoreFoam = smoothstep(0.18f, 0.82f, pow(shoreRaw, 1.35f) * (0.5f + 0.85f * SmoothNoise2D(xz * 2.2f)));
	float foamMask = saturate(max(foamPair.x, shoreFoam));
	float3 bubbleGlow = float3(0.32f, 0.64f, 0.68f) * foamPair.y * (0.42f + 0.58f * saturate(dot(N, sunDir))) * envIntensity * 0.65f;
	m2.xy += min(0.18f, 1.8f * pow(foamMask, 3.0f));

	float3 slopeVar = max(m2Lowest + float3(0.002f, 0.002f, 0.0f), max(m2 - float3(m1 * m1, m1.x * m1.y), float3(1e-5f, 1e-5f, 0.0f)));
	float fresnel = saturate(EffectiveFresnel(V, N, slopeVar));
	float sunSpec = MicrofacetSunSpecular(sunDir, V, N, m1, m2, sunAngularRadius);
	float3 specular = min(sunColor * sunIntensity * sunSpec * 0.42f, float3(3.0f, 2.7f, 2.3f));

	float3 waterColor = lerp(underwaterRadiance + sss + bubbleGlow, reflectionColor, fresnel) + specular;
	float3 foamAlbedo = float3(0.92f, 0.95f, 0.98f) * (0.34f * envIntensity + 0.68f * sunColor * saturate(dot(N, sunDir) * 0.65f + 0.35f) * min(sunIntensity * 0.45f, 1.55f));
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
