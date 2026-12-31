/**
 * HLSL SM 6.6 Bindless volumetric raymarcher for Sparse 3D Brick Atlas (NVIDIA Flow BSD-3-Clause style)
 * OR arbitrary user-supplied dense `Texture3D` volumes, using the exact NVIDIA Flow 6-stop Fire/Smoke
 * Colormap transfer function (`NvFlowRayMarchColormapParams_default_rgbaPoints_fire`), directional
 * self-shadowing, and Reversed-Z scene depth compositing (zero fake noise erosion or striping).
 */

/**
 * HLSL SM 6.6 shader source for gas raymarch cs.
 * @type {string}
 */
export const GAS_RAYMARCH_CS_HLSL = `
#define BRICK_CORE 16.0f
#define BRICK_STRIDE 18
#define HASH_MASK 4095u
#define PI 3.14159265359f

SamplerState g_LinearClamp : register(s1);

cbuffer GasRaymarchConstants : register(b0) {
	uint4 u0; // width, height, inputColorSrv, sceneDepthSrv
	uint4 u1; // outputColorUav, densityTex3DSrv, brickTableSrv, frameBufSrv
	uint4 u2; // flags (bit0=reversedZ, bit1=sparseMode), stepCount, shadowSteps, frameIndex
};

// FrameBuf layout (12 float4s):
// [0..3] invViewProj
// [4]    camPos.xyz, voxelSize
// [5]    volumeMin.xyz, extinctionScale
// [6]    volumeMax.xyz, emissionScale
// [7]    gridOrigin.xyz, temperatureScale
// [8]    atlasBricksX, atlasBricksY, atlasBricksZ, elapsedTime
// [9]    invAtlasW, invAtlasH, invAtlasD, phaseG
// [10]   sunDir.xyz, sunIntensity
// [11]   smokeAlbedo.rgb, ambientIntensity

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

float4 SampleVolume(
	Texture3D<float4> tex, StructuredBuffer<int4> table, bool sparseMode,
	float3 wp, float3 gridOrigin, float invVoxel, float3 volMin, float3 volMax,
	uint atlasX, uint atlasY, float3 invAtlas) {
	if (!sparseMode) {
		float3 uvw = (wp - volMin) / max(volMax - volMin, float3(1e-4f, 1e-4f, 1e-4f));
		if (any(uvw < 0.0f) || any(uvw > 1.0f)) return float4(0.0f, 0.0f, 0.0f, 0.0f);
		return tex.SampleLevel(g_LinearClamp, uvw, 0.0f);
	}
	float3 vf = (wp - gridOrigin) * invVoxel;
	int3 bc = int3(floor(vf / BRICK_CORE));
	int brickId = LookupBrick(table, bc);
	if (brickId < 0) return float4(0.0f, 0.0f, 0.0f, 0.0f);
	float3 localF = vf - float3(bc) * BRICK_CORE;
	uint bx = uint(brickId) % atlasX;
	uint by = (uint(brickId) / atlasX) % atlasY;
	uint bz = uint(brickId) / (atlasX * atlasY);
	float3 atlasPos = float3(float(bx * BRICK_STRIDE), float(by * BRICK_STRIDE), float(bz * BRICK_STRIDE)) + localF + 1.0f;
	return tex.SampleLevel(g_LinearClamp, atlasPos * invAtlas, 0.0f);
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
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u1.x];

	float4 base = inColor.Load(int3(dtid.xy, 0));
	if (u1.y == 0u) {
		outColor[dtid.xy] = base;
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

	bool reversedZ = (u2.x & 1u) != 0u;
	bool sparseMode = (u2.x & 2u) != 0u;
	uint steps = max(u2.y, 16u);
	uint shadowSteps = u2.z;

	float2 uv = (float2(dtid.xy) + 0.5f) / float2(float(w), float(h));
	float3 farP = ReconstructWorld(uv, reversedZ ? 0.001f : 0.999f, invVp);
	float3 rd = normalize(farP - camPos);
	float3 invRd = 1.0f / select(abs(rd) > 1e-6f, rd, float3(1e-6f, 1e-6f, 1e-6f));

	float2 hit = IntersectAabb(camPos, invRd, volMin, volMax);
	if (hit.x >= hit.y) {
		outColor[dtid.xy] = base;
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
		outColor[dtid.xy] = base;
		return;
	}

	Texture3D<float4> densTex = ResourceDescriptorHeap[u1.y];
	StructuredBuffer<int4> table = ResourceDescriptorHeap[u1.z];

	// Uniform fine sub-voxel raymarch step (matches NVIDIA Flow stepSizeScale ~ 0.75 * voxelSize; zero brick-skipping seams)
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
		float4 val = SampleVolume(densTex, table, sparseMode, p, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
		float temp = max(0.0f, val.x);
		float smoke = max(0.0f, val.w);
		float depthSoft = hasScene ? smoothstep(0.0f, voxelSize * 2.5f, sceneDist - t) : 1.0f;
		temp *= depthSoft;
		smoke *= depthSoft;

		float rawDens = smoke + temp * 0.25f;
		if (rawDens > 0.002f) {
			// Directional self-shadowing through smoke volume
			float shadowOpt = 0.0f;
			float shStep = voxelSize * 2.2f;
			[loop]
			for (uint k = 1u; k <= shadowSteps; ++k) {
				float3 sp = p + sunDir * (float(k) * shStep);
				float4 sv = SampleVolume(densTex, table, sparseMode, sp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
				shadowOpt += max(0.0f, sv.w) * extinctionScale * shStep;
			}
			float lightAtten = exp(-shadowOpt);

			float3 stepColor;
			float sigmaT;
			if (emissionScale > 0.0f) {
				// Faithful NVIDIA Flow Fire/Smoke colormap scaled to physical HDR radiance (attenuation ~ 0.05)
				float4 cm = EvalNvFlowFireColormap(temp * tempNormScale);
				float fireWeight = smoothstep(0.14f, 0.58f, temp * tempNormScale);
				float3 smokeCol = smokeAlbedo * (ambientInt + lightAtten * phase * sunIntensity * 2.2f);
				float3 fireCol = cm.rgb * (emissionScale * 0.032f);
				stepColor = lerp(smokeCol, fireCol, fireWeight);
				sigmaT = (smoke * 0.85f + fireWeight * cm.a * 0.65f) * extinctionScale;
			} else {
				// Clean volumetric steam / cloud scattering (NVIDIA Flow smoke mode)
				stepColor = smokeAlbedo * (ambientInt + lightAtten * phase * sunIntensity * 2.4f);
				sigmaT = smoke * extinctionScale;
			}

			float stepTrans = exp(-sigmaT * stepLen);
			accumLight += transmittance * stepColor * (1.0f - stepTrans);
			transmittance *= stepTrans;
		}
		t += stepLen;
	}

	float3 finalRgb = base.rgb * transmittance + accumLight;
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
}
`;
