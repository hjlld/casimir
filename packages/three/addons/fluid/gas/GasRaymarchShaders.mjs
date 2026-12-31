/**
 * HLSL SM 6.6 Bindless volumetric raymarcher for Sparse 3D Brick Atlas (NVIDIA Flow BSD-3-Clause style)
 * OR arbitrary user-supplied dense `Texture3D` volumes, with Planck blackbody fire emission,
 * Henyey-Greenstein + Beer-Powder multi-scattering, directional self-shadowing, blue-noise jitter,
 * and Reversed-Z scene depth soft compositing.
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
// [8]    atlasBricksX, atlasBricksY, atlasBricksZ, _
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

// Physically-based Planck blackbody approximation (Kelvin -> linear RGB)
float3 BlackbodyRgb(float tempK) {
	float t = clamp(tempK, 800.0f, 6500.0f) / 1000.0f;
	float r = saturate(1.25f * smoothstep(0.75f, 1.8f, t));
	float g = saturate(pow(saturate((t - 1.05f) / 2.6f), 1.6f));
	float b = saturate(pow(saturate((t - 2.15f) / 3.4f), 2.2f));
	float lum = pow(t * 0.45f, 3.2f);
	return float3(r, g, b) * lum;
}

float HenyeyGreenstein(float cosTheta, float g) {
	float g2 = g * g;
	return (1.0f - g2) / (4.0f * PI * pow(max(1.0f + g2 - 2.0f * g * cosTheta, 0.05f), 1.5f));
}

float IgnJitter(uint2 px, uint frame) {
	float2 p = float2(px) + float2(frame * 5.588238f, frame * 11.176476f);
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
	uint steps = max(u2.y, 8u);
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

	// Clamp ray exit cleanly against opaque/ocean/liquid scene depth (Reversed-Z safe)
	float sDepth = depthTex.Load(int3(dtid.xy, 0));
	bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
	float tEnd = hit.y;
	if (hasScene) {
		float3 sceneW = ReconstructWorld(uv, sDepth, invVp);
		float sceneDist = length(sceneW - camPos);
		tEnd = min(tEnd, sceneDist);
	}
	if (hit.x >= tEnd) {
		outColor[dtid.xy] = base;
		return;
	}

	Texture3D<float4> densTex = ResourceDescriptorHeap[u1.y];
	StructuredBuffer<int4> table = ResourceDescriptorHeap[u1.z];

	float stepLen = (tEnd - hit.x) / float(steps);
	float t = hit.x + stepLen * IgnJitter(dtid.xy, u2.w);
	float phase = HenyeyGreenstein(dot(rd, sunDir), phaseG);

	float3 accumLight = float3(0.0f, 0.0f, 0.0f);
	float transmittance = 1.0f;

	[loop]
	for (uint s = 0u; s < steps; ++s) {
		if (transmittance < 0.01f) break;
		float3 p = camPos + rd * t;
		float4 val = SampleVolume(densTex, table, sparseMode, p, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
		float temp = max(0.0f, val.x);
		float smoke = max(0.0f, val.w);
		float density = smoke + temp * 0.25f;

		if (density > 0.004f) {
			// Directional self-shadowing + Beer-Powder multi-scattering approximation
			float shadowOpt = 0.0f;
			float shStep = voxelSize * 2.5f;
			[loop]
			for (uint k = 1u; k <= shadowSteps; ++k) {
				float3 sp = p + sunDir * (float(k) * shStep);
				float4 sv = SampleVolume(densTex, table, sparseMode, sp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
				shadowOpt += max(0.0f, sv.w) * extinctionScale * shStep;
			}
			float beer = exp(-shadowOpt);
			float powder = 1.0f - exp(-shadowOpt * 2.0f);
			float directLight = lerp(beer, beer * (0.5f + 0.5f * powder), 0.35f) * phase * sunIntensity;

			float sigmaT = density * extinctionScale;
			float stepTrans = exp(-sigmaT * stepLen);
			// Warm internal fire-to-smoke under-lighting when combustion is active
			float3 fireBounce = (emissionScale > 0.0f)
				? float3(1.15f, 0.42f, 0.08f) * saturate(temp * 1.4f + 0.12f * smoothstep(volMax.y, volMin.y, p.y)) * min(emissionScale * 0.12f, 1.2f)
				: float3(0.0f, 0.0f, 0.0f);
			float3 scatter = smokeAlbedo * smoke * (ambientInt + directLight + fireBounce);
			float3 fireEmit = (temp > 0.14f && emissionScale > 0.0f)
				? BlackbodyRgb(temp * tempScale) * emissionScale * saturate((temp - 0.14f) * 2.2f)
				: float3(0.0f, 0.0f, 0.0f);

			float3 stepRadiance = (scatter + fireEmit) * (1.0f - stepTrans) / max(sigmaT, 1e-4f);
			accumLight += transmittance * stepRadiance;
			transmittance *= stepTrans;
		}
		t += stepLen;
	}

	float3 finalRgb = base.rgb * transmittance + accumLight;
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
}
`;
