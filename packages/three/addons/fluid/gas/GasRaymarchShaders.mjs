/**
 * HLSL SM 6.6 Bindless volumetric raymarcher and temporal resolve shaders for Sparse 3D Brick Atlas
 * (NVIDIA Flow BSD-3-Clause style) OR arbitrary user-supplied dense `Texture3D` volumes:
 * - 8-tap hardware-accelerated Tricubic B-Spline 3D filtering (eliminates close-up voxel mosaic).
 * - Reaction-front (`burn` + `temperature`) Planck blackbody / NVIDIA Flow 6-stop Fire Colormap.
 * - 3D volumetric fire-to-smoke self-illumination and directional self-shadowing.
 * - 3x3 neighborhood variance-clamped volumetric temporal stabilization (EMA TAA).
 */

const GAS_RAYMARCH_COMMON = `
#define BRICK_CORE 16.0f
#define BRICK_STRIDE 18
#define HASH_MASK 4095u
#define PI 3.14159265359f

SamplerState g_LinearClamp : register(s1);

cbuffer GasRaymarchConstants : register(b0) {
	uint4 u0; // width, height, inputColorSrv, sceneDepthSrv
	uint4 u1; // outputUav, densityTex3DSrv, brickTableSrv, frameBufSrv
	uint4 u2; // flags (bit0=revZ, bit1=sparse, bit2=tricubic, bit3=temporal), stepCount, shadowSteps, frameIndex
	uint4 u3; // volCurrentSrv, volHistoryReadSrv, volHistoryWriteUav, hasHistory
};

// FrameBuf layout (18 float4s):
// [0..3]   invViewProj
// [4]      camPos.xyz, voxelSize
// [5]      volumeMin.xyz, extinctionScale
// [6]      volumeMax.xyz, emissionScale
// [7]      gridOrigin.xyz, temperatureScale
// [8]      atlasBricksX, atlasBricksY, atlasBricksZ, elapsedTime
// [9]      invAtlasW, invAtlasH, invAtlasD, phaseG
// [10]     sunDir.xyz, sunIntensity
// [11]     smokeAlbedo.rgb, ambientIntensity
// [12..15] prevViewProj
// [16]     fireCorePos.xyz, selfIllumStrength
// [17]     temporalAlpha, _, _, _

float3 ReconstructWorld(float2 uv, float depth, float4x4 invVp) {
	float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f);
	float4 wp = mul(invVp, float4(ndc, depth, 1.0f));
	return wp.xyz / max(abs(wp.w), 1e-6f);
}

float2 IntersectAabb(float3 ro, float3 invRd, float3 bmin, float3 bmax) {
	float3 t0 = (bmin - ro) * invRd;
	float3 t1 = (bmax - ro) * invRd;
	float3 tmin = min(t0, t1);
	float3 tmax = max(t0, t1);
	float enter = max(max(tmin.x, tmin.y), max(tmin.z, 0.0f));
	float exit = min(min(tmax.x, tmax.y), tmax.z);
	return float2(enter, exit);
}
`;

/**
 * HLSL SM 6.6 shader source for gas raymarch cs (Tricubic B-Spline + Reaction-Front + 3D Self-Illumination).
 * @type {string}
 */
export const GAS_RAYMARCH_CS_HLSL = `${GAS_RAYMARCH_COMMON}

int LookupBrick(StructuredBuffer<int4> table, int3 bc) {
	uint slot = (uint(bc.x * 73856093) ^ uint(bc.y * 19349663) ^ uint(bc.z * 83492791)) & HASH_MASK;
	[loop]
	for (uint p = 0u; p < 16u; ++p) {
		int4 e = table[(slot + p) & HASH_MASK];
		if (e.w == 0) return -1;
		if (e.x == bc.x && e.y == bc.y && e.z == bc.z) return e.w - 1;
	}
	return -1;
}

float4 SampleTricubicClamped(Texture3D<float4> tex, float3 coord, float3 minCoord, float3 maxCoord, float3 invAtlas) {
	float3 tc = coord - 0.5f;
	float3 f = frac(tc);
	float3 tc0 = floor(tc);
	float3 omf = 1.0f - f;
	float3 w0 = (1.0f / 6.0f) * omf * omf * omf;
	float3 w1 = (2.0f / 3.0f) - 0.5f * f * f * (2.0f - f);
	float3 w2 = (2.0f / 3.0f) - 0.5f * omf * omf * (2.0f - omf);
	float3 w3 = (1.0f / 6.0f) * f * f * f;
	float3 g0 = w0 + w1;
	float3 g1 = w2 + w3;
	float3 t0 = clamp(tc0 - 0.5f + w1 / max(g0, 1e-5f), minCoord, maxCoord) * invAtlas;
	float3 t1 = clamp(tc0 + 1.5f + w3 / max(g1, 1e-5f), minCoord, maxCoord) * invAtlas;

	float4 c000 = tex.SampleLevel(g_LinearClamp, float3(t0.x, t0.y, t0.z), 0.0f);
	float4 c100 = tex.SampleLevel(g_LinearClamp, float3(t1.x, t0.y, t0.z), 0.0f);
	float4 c010 = tex.SampleLevel(g_LinearClamp, float3(t0.x, t1.y, t0.z), 0.0f);
	float4 c110 = tex.SampleLevel(g_LinearClamp, float3(t1.x, t1.y, t0.z), 0.0f);
	float4 c001 = tex.SampleLevel(g_LinearClamp, float3(t0.x, t0.y, t1.z), 0.0f);
	float4 c101 = tex.SampleLevel(g_LinearClamp, float3(t1.x, t0.y, t1.z), 0.0f);
	float4 c011 = tex.SampleLevel(g_LinearClamp, float3(t0.x, t1.y, t1.z), 0.0f);
	float4 c111 = tex.SampleLevel(g_LinearClamp, float3(t1.x, t1.y, t1.z), 0.0f);

	float4 x00 = c000 * g0.x + c100 * g1.x;
	float4 x10 = c010 * g0.x + c110 * g1.x;
	float4 x01 = c001 * g0.x + c101 * g1.x;
	float4 x11 = c011 * g0.x + c111 * g1.x;
	float4 y0 = x00 * g0.y + x10 * g1.y;
	float4 y1 = x01 * g0.y + x11 * g1.y;
	return max(y0 * g0.z + y1 * g1.z, float4(0.0f, 0.0f, 0.0f, 0.0f));
}

float4 SampleVolume(
	Texture3D<float4> tex, StructuredBuffer<int4> table, bool sparseMode, bool useTricubic,
	float3 wp, float3 gridOrigin, float invVoxel, float3 volMin, float3 volMax,
	uint atlasX, uint atlasY, float3 invAtlas) {
	if (!sparseMode) {
		float3 uvw = (wp - volMin) / max(volMax - volMin, float3(1e-4f, 1e-4f, 1e-4f));
		if (any(uvw < 0.0f) || any(uvw > 1.0f)) return float4(0.0f, 0.0f, 0.0f, 0.0f);
		if (!useTricubic) return tex.SampleLevel(g_LinearClamp, uvw, 0.0f);
		float3 dims = 1.0f / max(invAtlas, float3(1e-6f, 1e-6f, 1e-6f));
		return SampleTricubicClamped(tex, uvw * dims, float3(0.5f, 0.5f, 0.5f), dims - 0.5f, invAtlas);
	}
	float3 vf = (wp - gridOrigin) * invVoxel;
	int3 bc = int3(floor(vf / BRICK_CORE));
	int brickId = LookupBrick(table, bc);
	if (brickId < 0) return float4(0.0f, 0.0f, 0.0f, 0.0f);
	float3 localF = vf - float3(bc) * BRICK_CORE;
	uint bx = uint(brickId) % atlasX;
	uint by = (uint(brickId) / atlasX) % atlasY;
	uint bz = uint(brickId) / (atlasX * atlasY);
	float3 brickOrig = float3(float(bx * BRICK_STRIDE), float(by * BRICK_STRIDE), float(bz * BRICK_STRIDE));
	float3 atlasPos = brickOrig + localF + 1.0f;
	if (!useTricubic) return tex.SampleLevel(g_LinearClamp, atlasPos * invAtlas, 0.0f);
	return SampleTricubicClamped(tex, atlasPos, brickOrig + 0.5f, brickOrig + 17.5f, invAtlas);
}

// Exact NVIDIA Flow default Fire/Smoke Colormap (NvFlowExt.h NvFlowRayMarchColormapParams_default_rgbaPoints_fire)
float4 EvalNvFlowFireColormap(float tempNorm) {
	float u = saturate(tempNorm);
	const float4 c0 = float4(0.0154f,   0.0177f,    0.0154f,    0.0049f);
	const float4 c1 = float4(0.03575f,  0.03575f,   0.03575f,   0.5049f);
	const float4 c2 = float4(0.03575f,  0.03575f,   0.03575f,   0.5049f);
	const float4 c3 = float4(1.0000f,   0.1594125f, 0.0135315f, 0.8000f);
	const float4 c4 = float4(13.535f,   2.986956f,  0.125991f,  0.8000f);
	const float4 c5 = float4(78.08f,    39.04f,     6.10f,      0.7000f);
	if (u < 0.05f) return lerp(c0, c1, u / 0.05f);
	if (u < 0.15f) return lerp(c1, c2, (u - 0.05f) / 0.10f);
	if (u < 0.60f) return lerp(c2, c3, (u - 0.15f) / 0.45f);
	if (u < 0.85f) return lerp(c3, c4, (u - 0.60f) / 0.25f);
	return lerp(c4, c5, (u - 0.85f) / 0.15f);
}

float HenyeyGreenstein(float cosTheta, float g) {
	float g2 = g * g;
	return (1.0f - g2) / (4.0f * PI * pow(max(1.0f + g2 - 2.0f * g * cosTheta, 0.05f), 1.5f));
}

float IgnJitter(uint2 px, uint frame) {
	float2 p = float2(px) + float2(float(frame & 63u) * 5.588238f, float(frame & 63u) * 11.176476f);
	return frac(52.9829189f * frac(dot(p, float2(0.06711056f, 0.00583715f))));
}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> inColor = ResourceDescriptorHeap[u0.z];
	Texture2D<float> depthTex = ResourceDescriptorHeap[u0.w];
	RWTexture2D<float4> outTex = ResourceDescriptorHeap[u1.x];

	bool reversedZ = (u2.x & 1u) != 0u;
	bool sparseMode = (u2.x & 2u) != 0u;
	bool useTricubic = (u2.x & 4u) != 0u;
	bool temporalMode = (u2.x & 8u) != 0u;

	float4 base = temporalMode ? float4(0.0f, 0.0f, 0.0f, 1.0f) : inColor.Load(int3(dtid.xy, 0));
	if (u1.y == 0u) {
		outTex[dtid.xy] = base;
		return;
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.w];
	float4x4 invVp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float3 camPos = fb[4].xyz;
	float voxelSize = max(fb[4].w, 1e-4f);
	float invVoxel = 1.0f / voxelSize;
	float3 volMin = fb[5].xyz;
	float extinctionScale = fb[5].w;
	float3 volMax = fb[6].xyz;
	float emissionScale = fb[6].w;
	float3 gridOrigin = fb[7].xyz;
	float tempScale = fb[7].w;
	uint atlasX = uint(fb[8].x);
	uint atlasY = uint(fb[8].y);
	float3 invAtlas = fb[9].xyz;
	float phaseG = fb[9].w;
	float3 sunDir = normalize(fb[10].xyz);
	float sunIntensity = fb[10].w;
	float3 smokeAlbedo = fb[11].rgb;
	float ambientInt = fb[11].w;
	float3 fireCorePos = fb[16].xyz;
	float selfIllumStrength = max(fb[16].w, 0.0f);

	uint steps = max(u2.y, 16u);
	uint shadowSteps = u2.z;

	float2 uv = (float2(dtid.xy) + 0.5f) / float2(float(w), float(h));
	float3 farP = ReconstructWorld(uv, reversedZ ? 0.001f : 0.999f, invVp);
	float3 rd = normalize(farP - camPos);
	float3 invRd = 1.0f / select(abs(rd) > 1e-6f, rd, float3(1e-6f, 1e-6f, 1e-6f));

	float2 hit = IntersectAabb(camPos, invRd, volMin, volMax);
	if (hit.x >= hit.y) {
		outTex[dtid.xy] = base;
		return;
	}

	float sDepth = depthTex.Load(int3(dtid.xy, 0));
	bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
	float sceneDist = 1e6f;
	float tEnd = hit.y;
	if (hasScene) {
		float3 sceneW = ReconstructWorld(uv, sDepth, invVp);
		sceneDist = length(sceneW - camPos);
		tEnd = min(tEnd, sceneDist);
	}
	if (hit.x >= tEnd) {
		outTex[dtid.xy] = base;
		return;
	}

	Texture3D<float4> densTex = ResourceDescriptorHeap[u1.y];
	StructuredBuffer<int4> table = ResourceDescriptorHeap[u1.z];

	float stepLen = max((tEnd - hit.x) / float(steps), voxelSize * 0.45f);
	float t = hit.x + stepLen * 0.5f * IgnJitter(dtid.xy, u2.w);
	float phase = lerp(HenyeyGreenstein(dot(rd, sunDir), max(phaseG, 0.35f)), HenyeyGreenstein(dot(rd, sunDir), -0.15f), 0.3f);
	float tempNormScale = clamp(tempScale / 2400.0f, 0.4f, 1.8f);

	float3 accumLight = float3(0.0f, 0.0f, 0.0f);
	float transmittance = 1.0f;

	[loop]
	for (uint s = 0u; s < steps; ++s) {
		if (transmittance < 0.008f || t >= tEnd) break;
		float3 p = camPos + rd * t;
		float4 val = SampleVolume(densTex, table, sparseMode, useTricubic, p, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
		float temp = max(0.0f, val.x);
		float burn = max(0.0f, val.z);
		float smoke = max(0.0f, val.w);
		float depthSoft = hasScene ? smoothstep(0.0f, voxelSize * 2.5f, sceneDist - t) : 1.0f;
		temp *= depthSoft;
		burn *= depthSoft;
		smoke *= depthSoft;

		float rawDens = smoke + temp * 0.25f + burn * 0.2f;
		if (rawDens > 0.002f) {
			// Directional self-shadowing through smoke volume (1-tap trilinear for shadow efficiency)
			float shadowOpt = 0.0f;
			float shStep = voxelSize * 2.2f;
			[loop]
			for (uint k = 1u; k <= shadowSteps; ++k) {
				float3 sp = p + sunDir * (float(k) * shStep);
				float4 sv = SampleVolume(densTex, table, sparseMode, false, sp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
				shadowOpt += max(0.0f, sv.w) * extinctionScale * shStep;
			}
			float lightAtten = exp(-shadowOpt);

			// 3D volumetric fire-to-smoke internal self-illumination (4-tap occlusion march toward flame core)
			float3 fireScat = float3(0.0f, 0.0f, 0.0f);
			if (emissionScale > 0.0f && selfIllumStrength > 0.0f && smoke > 0.006f) {
				float3 toFire = fireCorePos - p;
				float fDist2 = dot(toFire, toFire);
				float fDist = sqrt(max(fDist2, 1e-4f));
				float3 fDir = toFire / fDist;
				float fStep = min(fDist * 0.24f, voxelSize * 3.8f);
				float fireOpt = 0.0f;
				[unroll]
				for (uint f = 1u; f <= 4u; ++f) {
					float3 fp = p + fDir * (float(f) * fStep);
					float4 fv = SampleVolume(densTex, table, sparseMode, false, fp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
					fireOpt += max(0.0f, fv.w) * extinctionScale * fStep;
				}
				float firePhase = HenyeyGreenstein(dot(rd, fDir), 0.25f) * 0.65f + 0.35f / (4.0f * PI);
				float fireAtten = exp(-fireOpt * 0.85f) / (0.32f + fDist2 * 0.85f);
				fireScat = float3(1.0f, 0.36f, 0.07f) * (fireAtten * firePhase * 12.0f * selfIllumStrength * min(emissionScale, 3.5f));
			}

			if (emissionScale > 0.0f) {
				// Physically decoupled soot scattering + incandescent blackbody emission (zero grey rim halo!)
				float flameSignal = saturate(temp * tempNormScale + burn * 0.45f);
				float4 cm = EvalNvFlowFireColormap(flameSignal);
				float fireWeight = smoothstep(0.18f, 0.54f, flameSignal);
				float reactBoost = 1.0f + saturate(burn * 1.5f) * 0.85f;
				float sigmaSmoke = smoke * 0.92f * extinctionScale;
				float sigmaFire = fireWeight * cm.a * 0.28f * extinctionScale;
				float sigmaT = sigmaSmoke + sigmaFire;
				float stepTrans = exp(-sigmaT * stepLen);
				float3 smokeScat = smokeAlbedo * (ambientInt + lightAtten * phase * sunIntensity * 2.2f + fireScat);
				float3 fireEmit = cm.rgb * (fireWeight * emissionScale * 0.042f * reactBoost);
				float smokeFrac = sigmaSmoke / max(sigmaT, 1e-5f);
				accumLight += transmittance * (smokeScat * smokeFrac * (1.0f - stepTrans) + fireEmit * stepLen * 2.4f);
				transmittance *= stepTrans;
			} else {
				// Clean volumetric steam / cloud scattering (NVIDIA Flow smoke mode)
				float3 stepColor = smokeAlbedo * (ambientInt + lightAtten * phase * sunIntensity * 2.4f);
				float sigmaT = smoke * extinctionScale;
				float stepTrans = exp(-sigmaT * stepLen);
				accumLight += transmittance * stepColor * (1.0f - stepTrans);
				transmittance *= stepTrans;
			}
		}
		t += stepLen;
	}

	if (temporalMode) {
		outTex[dtid.xy] = float4(max(accumLight, 0.0f), saturate(transmittance));
	} else {
		float3 finalRgb = base.rgb * transmittance + accumLight;
		outTex[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
	}
}
`;

/**
 * HLSL SM 6.6 shader source for 3x3 variance-clamped volumetric temporal stabilization & compositing.
 * Eliminates blue-noise raymarch grain without introducing ghosting on fast flames or blurring opaque scene pixels.
 * @type {string}
 */
export const GAS_TEMPORAL_RESOLVE_CS_HLSL = `${GAS_RAYMARCH_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint w = u0.x;
	uint h = u0.y;
	if (dtid.x >= w || dtid.y >= h) return;

	Texture2D<float4> inColor = ResourceDescriptorHeap[u0.z];
	Texture2D<float> depthTex = ResourceDescriptorHeap[u0.w];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u1.x];
	Texture2D<float4> volCurrTex = ResourceDescriptorHeap[u3.x];
	Texture2D<float4> volHistIn = ResourceDescriptorHeap[u3.y];
	RWTexture2D<float4> volHistOut = ResourceDescriptorHeap[u3.z];

	float4 base = inColor.Load(int3(dtid.xy, 0));
	float4 curr = volCurrTex.Load(int3(dtid.xy, 0));

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.w];
	float4x4 invVp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 prevVp = transpose(float4x4(fb[12], fb[13], fb[14], fb[15]));
	float3 camPos = fb[4].xyz;
	float3 volMin = fb[5].xyz;
	float3 volMax = fb[6].xyz;
	float blendAlpha = clamp(fb[17].x, 0.12f, 1.0f);
	bool reversedZ = (u2.x & 1u) != 0u;
	bool hasHistory = u3.w != 0u;

	float2 uv = (float2(dtid.xy) + 0.5f) / float2(float(w), float(h));
	float3 farP = ReconstructWorld(uv, reversedZ ? 0.001f : 0.999f, invVp);
	float3 rd = normalize(farP - camPos);
	float3 invRd = 1.0f / select(abs(rd) > 1e-6f, rd, float3(1e-6f, 1e-6f, 1e-6f));
	float2 hit = IntersectAabb(camPos, invRd, volMin, volMax);

	float4 resolved = curr;
	if (hasHistory && hit.x < hit.y) {
		float sDepth = depthTex.Load(int3(dtid.xy, 0));
		bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
		float tEnd = hit.y;
		if (hasScene) {
			float3 sceneW = ReconstructWorld(uv, sDepth, invVp);
			tEnd = min(tEnd, length(sceneW - camPos));
		}
		if (hit.x < tEnd) {
			float3 midW = camPos + rd * (0.5f * (hit.x + tEnd));
			float4 prevClip = mul(prevVp, float4(midW, 1.0f));
			float2 prevUv = float2(prevClip.x / max(abs(prevClip.w), 1e-6f) * 0.5f + 0.5f,
				0.5f - prevClip.y / max(abs(prevClip.w), 1e-6f) * 0.5f);
			if (prevClip.w > 1e-5f && all(prevUv >= 0.0f) && all(prevUv <= 1.0f)) {
				// 3x3 neighborhood variance clamping (Salvi / Karis TAA box)
				float4 m1 = float4(0.0f, 0.0f, 0.0f, 0.0f);
				float4 m2 = float4(0.0f, 0.0f, 0.0f, 0.0f);
				int2 maxPx = int2(int(w) - 1, int(h) - 1);
				[unroll]
				for (int dy = -1; dy <= 1; ++dy) {
					[unroll]
					for (int dx = -1; dx <= 1; ++dx) {
						float4 s = volCurrTex.Load(int3(clamp(int2(dtid.xy) + int2(dx, dy), int2(0, 0), maxPx), 0));
						m1 += s;
						m2 += s * s;
					}
				}
				float4 mean = m1 * (1.0f / 9.0f);
				float4 sigma = sqrt(max(m2 * (1.0f / 9.0f) - mean * mean, float4(0.0f, 0.0f, 0.0f, 0.0f)));
				float4 hist = volHistIn.SampleLevel(g_LinearClamp, prevUv, 0.0f);
				hist = clamp(hist, mean - sigma * 1.25f, mean + sigma * 1.25f);
				resolved = lerp(hist, curr, blendAlpha);
			}
		}
	}

	volHistOut[dtid.xy] = resolved;
	float3 finalRgb = base.rgb * saturate(resolved.a) + max(resolved.rgb, 0.0f);
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
}
`;
