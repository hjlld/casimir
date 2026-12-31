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

// Rich cinema blackbody ramp (Kelvin -> HDR linear RGB: deep crimson -> fiery orange -> gold -> white-hot core)
float3 BlackbodyRgb(float tempK) {
	float t = clamp(tempK, 700.0f, 6500.0f) / 1000.0f;
	float r = saturate(1.4f * smoothstep(0.62f, 1.35f, t));
	float g = saturate(pow(saturate((t - 1.18f) / 2.2f), 2.15f));
	float b = saturate(pow(saturate((t - 2.65f) / 2.8f), 2.8f));
	float lum = pow(max(t - 0.55f, 0.0f) * 0.46f, 2.65f);
	return float3(r, g, b) * lum;
}

float Hash31(float3 p) {
	p = frac(p * float3(0.1031f, 0.1030f, 0.0973f));
	p += dot(p, p.yxz + 33.33f);
	return frac((p.x + p.y) * p.z);
}

float Noise3D(float3 p) {
	float3 i = floor(p);
	float3 f = frac(p);
	f = f * f * (3.0f - 2.0f * f);
	float n000 = Hash31(i + float3(0, 0, 0));
	float n100 = Hash31(i + float3(1, 0, 0));
	float n010 = Hash31(i + float3(0, 1, 0));
	float n110 = Hash31(i + float3(1, 1, 0));
	float n001 = Hash31(i + float3(0, 0, 1));
	float n101 = Hash31(i + float3(1, 0, 1));
	float n011 = Hash31(i + float3(0, 1, 1));
	float n111 = Hash31(i + float3(1, 1, 1));
	float nx00 = lerp(n000, n100, f.x);
	float nx10 = lerp(n010, n110, f.x);
	float nx01 = lerp(n001, n101, f.x);
	float nx11 = lerp(n011, n111, f.x);
	return lerp(lerp(nx00, nx10, f.y), lerp(nx01, nx11, f.y), f.z);
}

// 4-octave animated 3D fBm for razor-sharp wispy flame tongues & cauliflower smoke curls
float Fbm3D(float3 p) {
	float v = 0.0f;
	float a = 0.52f;
	[unroll]
	for (int i = 0; i < 4; ++i) {
		v += a * Noise3D(p);
		p = p * 2.09f + float3(13.1f, -7.4f, 5.9f);
		a *= 0.49f;
	}
	return v;
}

// Smooth 3D domain-warping displacement for organic licking flames & billowing turbulent eddies
float3 CurlWarp3D(float3 p, float t) {
	float3 q = p * 2.2f - float3(0.0f, t * 3.1f, 0.0f);
	float wx = Noise3D(q + float3(17.3f, 3.1f, 9.7f)) * 2.0f - 1.0f;
	float wy = Noise3D(q + float3(5.2f, 29.4f, 1.8f)) * 2.0f - 1.0f;
	float wz = Noise3D(q + float3(11.9f, 7.6f, 23.5f)) * 2.0f - 1.0f;
	return float3(wx, wy * 0.45f, wz);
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
	float elapsedTime = fb[8].w;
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

	// Fine sub-voxel adaptive step size eliminates diagonal raymarch stipple striping completely
	float fineStep = clamp((tEnd - hit.x) / float(steps), voxelSize * 0.35f, voxelSize * 0.72f);
	float t = hit.x + fineStep * 0.5f * IgnJitter(dtid.xy, u2.w);
	float cosV = dot(rd, sunDir);
	// Dual-lobe Henyey-Greenstein phase: silver-lining forward scatter + soft back-scatter
	float phase = lerp(HenyeyGreenstein(cosV, max(phaseG, 0.58f)), HenyeyGreenstein(cosV, -0.25f), 0.30f);
	float3 fireCoreApprox = float3((volMin.x + volMax.x) * 0.5f, volMin.y + 0.75f, (volMin.z + volMax.z) * 0.5f);

	float3 accumLight = float3(0.0f, 0.0f, 0.0f);
	float transmittance = 1.0f;

	[loop]
	for (uint s = 0u; s < steps; ++s) {
		if (transmittance < 0.008f || t >= tEnd) break;
		float3 p = camPos + rd * t;

		// Fast empty-brick skip in sparse mode (avoids wasting fine steps in empty air)
		if (sparseMode) {
			int3 bc = int3(floor((p - gridOrigin) * invVoxel / BRICK_CORE));
			if (LookupBrick(table, bc) < 0) {
				t += voxelSize * 6.0f;
				continue;
			}
		}

		// Domain-warped lookup carves sharp licking flame tongues & rolling smoke tendrils beyond voxel grid
		float3 pWarp = p + CurlWarp3D(p, elapsedTime) * (voxelSize * 2.1f);
		float4 val = SampleVolume(densTex, table, sparseMode, pWarp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
		float rawTemp = max(0.0f, val.x);
		float rawSmoke = max(0.0f, val.w);
		float rawDens = rawSmoke + rawTemp * 0.38f;

		if (rawDens > 0.003f) {
			// Upward-advected 4-octave 3D fBm erosion for razor-sharp photographic flame & smoke detail
			float3 noiseP = p * 3.2f - float3(0.0f, elapsedTime * 3.5f, 0.0f);
			float nDetail = Fbm3D(noiseP);
			float erode = smoothstep(0.20f, 0.82f, nDetail);
			float depthSoft = hasScene ? smoothstep(0.0f, 0.16f, sceneDist - t) : 1.0f;
			float temp = max(0.0f, rawTemp * (0.48f + 1.08f * erode) - (1.0f - nDetail) * 0.24f) * depthSoft;
			float smoke = max(0.0f, rawSmoke * (0.42f + 1.12f * erode) - (1.0f - nDetail) * 0.15f) * depthSoft;
			float density = smoke + temp * 0.36f;

			if (density > 0.002f) {
				// Directional self-shadowing + Beer-Powder multi-scattering
				float shadowOpt = 0.0f;
				float shStep = voxelSize * 2.4f;
				[loop]
				for (uint k = 1u; k <= shadowSteps; ++k) {
					float3 sp = p + sunDir * (float(k) * shStep);
					float4 sv = SampleVolume(densTex, table, sparseMode, sp, gridOrigin, invVoxel, volMin, volMax, atlasX, atlasY, invAtlas);
					shadowOpt += max(0.0f, sv.w) * extinctionScale * shStep;
				}
				float beer = exp(-shadowOpt);
				float powder = 1.0f - exp(-shadowOpt * 2.4f);
				float directLight = lerp(beer, beer * (0.42f + 1.35f * powder), 0.48f) * phase * sunIntensity * 2.5f;

				// Internal fire-to-smoke radiance bounce: dark billowing smoke glows warm orange on its underside!
				float distCore = length(p - fireCoreApprox);
				float coreGlow = (emissionScale > 0.0f)
					? (1.0f / (1.0f + distCore * distCore * 0.72f)) * min(emissionScale * 0.26f, 2.8f)
					: 0.0f;
				float3 fireBounce = float3(1.55f, 0.44f, 0.07f) * (coreGlow + saturate(temp) * 0.92f * min(emissionScale * 0.16f, 1.7f));

				float sigmaT = density * extinctionScale;
				float stepTrans = exp(-sigmaT * fineStep);
				float3 scatter = smokeAlbedo * smoke * (ambientInt + directLight + fireBounce);

				// Sharp turbulent flame filaments: ruby-crimson tips -> vivid orange -> incandescent white-gold core
				float flameMask = smoothstep(0.18f, 0.45f, temp);
				float3 fireEmit = (flameMask > 0.001f && emissionScale > 0.0f)
					? BlackbodyRgb(temp * tempScale * (0.72f + 0.62f * nDetail)) * emissionScale * flameMask * (0.65f + 0.95f * erode)
					: float3(0.0f, 0.0f, 0.0f);

				float3 stepRadiance = (scatter + fireEmit) * (1.0f - stepTrans) / max(sigmaT, 1e-4f);
				accumLight += transmittance * stepRadiance;
				transmittance *= stepTrans;
			}
		}
		t += fineStep;
	}

	float3 finalRgb = base.rgb * transmittance + accumLight;
	outColor[dtid.xy] = float4(max(finalRgb, 0.0f), base.a);
}
`;
