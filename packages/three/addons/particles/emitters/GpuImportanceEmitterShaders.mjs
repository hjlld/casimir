/**
 * HLSL SM 6.6 Bindless Compute Shaders for `GpuImportanceEmitterMap`.
 *
 * Scans a 2D world patch over `OceanFftSolver` (+ optional `LocalWaveSolver` + seawall impact AABBs)
 * or any developer-supplied 2D density heatmap texture, and wave-compacts strictly qualifying
 * high-energy crest / seawall-impact spawn candidates into a dense `StructuredBuffer<SpawnCandidate>`.
 */

const IMPORTANCE_COMMON = `
SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

struct SpawnCandidate {
	float4 posEnergy; // xyz = world position, w = normalized spawn energy
	float4 velNormal; // xyz = directional launch velocity, w = impactFlag (1=seawall impact, 0=crest)
};

cbuffer ImportanceRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, candidatesUav, counterUav, maxCandidates
	uint4 u1; // oceanDispSrv, oceanGradFoamSrv, localWaveSrv, density2DSrv
	uint4 u2; // gridRes, frameSeed, modeFlags (bit0=oceanMode, bit1=hasLocal, bit2=hasDensity2D), impactBoxCount
};

// FrameBuf layout (14 float4s = 224 bytes):
// [0] centerX, seaLevel, centerZ, foamThreshold
// [1] extentX, crestHeightMin, extentZ, seawallBand
// [2] wind.xyz, sprayBoost
// [3] cascadeScales.xyzw
// [4] localCenterX, localCenterZ, localInvSize, seawallSprayBoost
// [5] minScore, _, _, _
// [6..13] up to 8 seawall impact AABBs: (minX, minZ, maxX, maxZ)

uint ImpHash(uint v) {
	uint s = v * 747796405u + 2891336453u;
	uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
	return (w >> 22u) ^ w;
}

float ImpRand01(inout uint rng) {
	rng = ImpHash(rng);
	return float(rng & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}
`;

/**
 * Resets candidate counter before scanning.
 * @type {string}
 */
export const IMPORTANCE_CLEAR_HLSL = `${IMPORTANCE_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.z];
	counter[0] = 0u;
	counter[1] = u0.w;
	counter[2] = 0u;
	counter[3] = 0u;
}
`;

/**
 * Evaluates breaking ocean wave crests, pier/seawall impact zones, or generic 2D density masks
 * and wave-compacts surviving world spawn candidates.
 * @type {string}
 */
export const IMPORTANCE_SCAN_HLSL = `${IMPORTANCE_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint res = max(u2.x, 8u);
	bool inGrid = (dtid.x < res && dtid.y < res);
	bool accept = false;
	SpawnCandidate cand;
	cand.posEnergy = float4(0.0f, 0.0f, 0.0f, 0.0f);
	cand.velNormal = float4(0.0f, 1.0f, 0.0f, 0.0f);

	if (inGrid) {
		StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
		uint rng = ImpHash((dtid.x + dtid.y * res) ^ (u2.y * 1664525u + 1013904223u));

		float2 centerXZ = float2(fb[0].x, fb[0].z);
		float seaLevel = fb[0].y;
		float foamThresh = fb[0].w;
		float2 extentXZ = float2(fb[1].x, fb[1].z);
		float crestMin = fb[1].y;
		float seawallBand = max(fb[1].w, 0.1f);
		float3 wind = fb[2].xyz;
		float sprayBoost = max(fb[2].w, 0.25f);
		float minScore = max(fb[5].x, 0.05f);

		float2 jitter = float2(ImpRand01(rng), ImpRand01(rng));
		float2 normUv = (float2(dtid.xy) + jitter) / float(res);
		float2 xz = centerXZ + (normUv * 2.0f - 1.0f) * extentXZ;

		if ((u2.z & 1u) != 0u && u1.x != 0u && u1.y != 0u) {
			// Ocean breaking crest + seawall impact scanner
			Texture2DArray<float4> dispTex = ResourceDescriptorHeap[u1.x];
			Texture2DArray<float4> gfTex = ResourceDescriptorHeap[u1.y];
			float4 scales = max(fb[3], float4(0.1f, 0.1f, 0.1f, 0.1f));

			float2 uv0 = xz / scales.x;
			float2 uv1 = xz / scales.y;
			float2 uv2 = xz / scales.z;
			float4 d0 = dispTex.SampleLevel(g_LinearWrap, float3(uv0, 0.0f), 0.0f);
			float4 d1 = dispTex.SampleLevel(g_LinearWrap, float3(uv1, 1.0f), 0.0f);
			float4 d2 = dispTex.SampleLevel(g_LinearWrap, float3(uv2, 2.0f), 0.0f);
			float4 gf0 = gfTex.SampleLevel(g_LinearWrap, float3(uv0, 0.0f), 0.0f);
			float4 gf1 = gfTex.SampleLevel(g_LinearWrap, float3(uv1, 1.0f), 0.0f);

			float3 disp = d0.xyz + d1.xyz + d2.xyz * 0.65f;
			float3 worldP = float3(xz.x + disp.x, seaLevel + disp.y, xz.y + disp.z);

			float localDy = 0.0f;
			float localFoam = 0.0f;
			if ((u2.z & 2u) != 0u && u1.z != 0u && fb[4].z > 0.0f) {
				float2 luv = (xz - fb[4].xy) * fb[4].z + 0.5f;
				if (all(luv >= 0.02f) && all(luv <= 0.98f)) {
					Texture2D<float4> localTex = ResourceDescriptorHeap[u1.z];
					float4 ls = localTex.SampleLevel(g_LinearClamp, luv, 0.0f);
					localDy = ls.x;
					localFoam = saturate(abs(ls.y) * 0.8f + ls.w);
					worldP.y += localDy;
				}
			}

			// 1. Sharp breaking crest score (strictly requires real Jacobian fold or strong foam + high crest)
			float jacobianFold = saturate(0.62f - min(gf0.z, gf1.z));
			float foamExcess = saturate((max(gf0.w, gf1.w) - foamThresh) * 2.2f);
			float steepCrest = saturate((disp.y - crestMin) * 1.35f) * saturate(length(gf0.xy + gf1.xy) * 1.1f);
			float crestScore = foamExcess * 0.95f + jacobianFold * 1.15f + steepCrest * 0.55f + localFoam * 0.85f;

			// 2. Seawall / obstacle wave-impact detection against registered 2D AABBs
			float impactScore = 0.0f;
			float3 impactNormal = float3(0.0f, 1.0f, 0.0f);
			bool insideBox = false;
			uint boxCount = min(u2.w, 8u);
			[loop]
			for (uint bi = 0u; bi < boxCount; ++bi) {
				float4 box = fb[6u + bi]; // minX, minZ, maxX, maxZ
				float2 bCenter = 0.5f * (box.xy + box.zw);
				float2 bHalf = 0.5f * (box.zw - box.xy);
				float2 rel = worldP.xz - bCenter;
				float2 q = abs(rel) - bHalf;
				float outsideDist = length(max(q, float2(0.0f, 0.0f)));
				float insideDist = min(max(q.x, q.y), 0.0f);
				if (insideDist < -0.15f) {
					insideBox = true;
					break;
				}
				if (outsideDist < seawallBand) {
					float prox = 1.0f - (outsideDist / seawallBand);
					float waveSlam = saturate((disp.y + localDy + 0.18f) * 2.2f);
					float sc = prox * prox * (0.45f + 0.85f * waveSlam) * max(fb[4].w, 0.5f);
					if (sc > impactScore) {
						impactScore = sc;
						float2 n2 = (outsideDist > 1e-4f) ? (max(q, float2(0.0f, 0.0f)) * sign(rel) / outsideDist) : normalize(rel + float2(1e-4f, 0.0f));
						impactNormal = normalize(float3(n2.x, 1.35f, n2.y));
					}
				}
			}

			if (!insideBox) {
				float bestScore = max(crestScore, impactScore);
				if (bestScore >= minScore) {
					bool isImpact = (impactScore >= crestScore && impactScore >= minScore);
					float3 slopeDir = normalize(float3(-gf0.x - gf1.x, 1.15f, -gf0.y - gf1.y));
					float3 launchVel = isImpact
						? (impactNormal * (1.8f + 2.2f * saturate(impactScore)) * sprayBoost + wind * 0.45f)
						: (slopeDir * (0.9f + 1.6f * saturate(crestScore)) * sprayBoost + wind * 0.72f);
					cand.posEnergy = float4(worldP + float3(0.0f, isImpact ? 0.12f : 0.06f, 0.0f), saturate(bestScore));
					cand.velNormal = float4(launchVel, isImpact ? 1.0f : 0.0f);
					accept = true;
				}
			}
		} else if ((u2.z & 4u) != 0u && u1.w != 0u) {
			// Generic 2D developer-supplied density / mask texture
			Texture2D<float4> maskTex = ResourceDescriptorHeap[u1.w];
			float4 m = maskTex.SampleLevel(g_LinearClamp, normUv, 0.0f);
			if (m.r >= minScore) {
				cand.posEnergy = float4(xz.x, seaLevel + m.g * 2.0f, xz.y, saturate(m.r));
				cand.velNormal = float4(wind * 0.5f + float3(0.0f, 1.4f * sprayBoost * m.r, 0.0f), 0.0f);
				accept = true;
			}
		}
	}

	uint waveCount = WaveActiveCountBits(accept);
	if (waveCount == 0u) return;

	uint waveBase = 0u;
	if (WaveIsFirstLane()) {
		RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.z];
		InterlockedAdd(counter[0], waveCount, waveBase);
	}
	waveBase = WaveReadLaneFirst(waveBase);

	if (accept) {
		uint slot = waveBase + WavePrefixCountBits(true);
		if (slot < u0.w) {
			RWStructuredBuffer<SpawnCandidate> outBuf = ResourceDescriptorHeap[u0.y];
			outBuf[slot] = cand;
		}
	}
}
`;
