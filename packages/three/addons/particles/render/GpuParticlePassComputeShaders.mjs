/**
 * HLSL SM 6.6 Bindless Compute + Mesh + Pixel Shaders for `GpuParticlePass` (Niagara-Grade).
 *
 * Features:
 * - Full-indirect cross-emitter frustum culling & 16-bit quantized view-Z key generation
 * - Single `ExecuteIndirect` `ms_6_6` Mesh Shader drawing all sorted sources (GpuParticleSolver 64B + PbfLiquidSolver whitewater 32B)
 * - Opt-in 1-ray-per-particle DXR `Inline RayQuery` sun shadow transmittance (reusing shared TLAS)
 * - Dynamic Alpha Erosion + 2D UV Flow Distortion (eliminates soft circular "cotton ball" fade-outs)
 * - Dual-Lobe Mie Water Spray Scattering (`ParticleLightingMode.WATER_MIE`) + 4x4 Six-Way Smoke Lightmaps
 * - Unified FP16 Premultiplied Alpha blending + Optional Half-Resolution Depth-Aware Bilateral Upsample
 */

/**
 * Shared HLSL structs and helpers for GpuParticlePass shaders.
 * @type {string}
 */
export const PARTICLE_PASS_COMMON = `
#define PI 3.14159265359f

SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

struct GpuParticle {
	float4 posAge;
	float4 velLife;
	float4 geomParams;
	float4 colorTint;
};

// Matches NativeRendererLights.mjs LightData layout (64 bytes, 128 lights + slot 128 = Hemisphere)
struct LightData {
	float4 positionRange;
	float4 directionIntensity;
	float4 colorType;
	float4 spot;
};

// 160 bytes per attached source (10 x uint4 / float4)
struct ParticleSourceDesc {
	uint4 r0; // kind (0=SOLVER_64B, 1=PBF_WW_32B), particleBufSrv, aliveListSrv, counterBufSrv
	uint4 r1; // spriteTexSrv, sixWayPosSrv, sixWayNegSrv, motionVecSrv
	uint4 r2; // curveLutSrv, flipbookCols, flipbookRows, flags
	uint4 r3; // auxBufSrv, tlasSrv, reserved0, reserved1
	float4 colorStartOpacity; // rgb = colorStart, a = opacity
	float4 colorEndAdditive;  // rgb = colorEnd, a = additiveWeight (0=alpha, 1=additive)
	float4 scaleParams;       // x = emissiveScale, y = sizeScale, z = velStretchScale, w = softFadeDistance
	float4 lightParams;       // x = phaseG, y = motionVecStrength, z = lightIntensity, w = maxCount
	float4 extraParams;       // x = ambientScale, y = flipbookSpeed, z = minScreenPx, w = maxScreenPx
	float4 vfxParams;         // x = alphaErosionStrength, y = erosionSoftness, z = uvFlowStrength, w = shadowStrength
};

// Flags in r2.w:
// bit 0: hasSpriteTex
// bit 1: hasSixWayTex
// bit 2: hasMotionVecTex
// bit 3: hasCurveLutTex
// bits 4..5: orientation (0=BILLBOARD, 1=VELOCITY_STRETCH, 2=HORIZONTAL, 3=LOCKED_Y)
// bits 6..7: lightingMode (0=UNLIT, 1=HEMISPHERE_HG, 2=SIX_WAY_LIGHTMAP, 3=WATER_MIE)
// bit 8: usePackedSplashMask (R=alpha, G=erosionMask, BA=2D curl flow)
// bit 9: useRayQuerySunShadow (opt-in 1-ray/particle Inline RayQuery against shared TLAS)
// bit 10: enableAlphaErosion

cbuffer ParticlePassRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, sourcesBufSrv, sortKeysUavOrSrv, sortValsUavOrSrv
	uint4 u1; // passCounterUavOrSrv, indirectArgsUav, sourceIdOrCount, maxTotalParticles
	uint4 u2; // sceneDepthSrv, lightsBufSrv, lightCount, flags (bit0=reversedZ, bit1=halfRes)
	uint4 u3; // renderW, renderH, halfDepthSrvOrUav, halfColorSrv
	uint4 u4; // inputColorSrv, outputColorUav, fullW, fullH
};

// FrameBuf layout (16 float4s = 256 bytes):
// [0..3]   viewProj (col-major, jittered)
// [4..7]   invViewProj (col-major)
// [8..11]  viewMatrix (col-major)
// [12]     camPos.xyz, nearPlane
// [13]     camRight.xyz, bilateralSigma
// [14]     camUp.xyz, timeSeconds
// [15]     ambientColor.rgb, envIntensity

float EvaluateLightAttenP(LightData light, float3 worldPos, out float3 L) {
	float3 dir = light.directionIntensity.xyz;
	float dirLen = length(dir);
	L = dirLen > 1e-6f ? (dir / dirLen) : float3(0.0f, 1.0f, 0.0f);
	float atten = max(light.directionIntensity.w, 0.0f);
	if (light.colorType.w > 0.5f) {
		float3 toLight = light.positionRange.xyz - worldPos;
		float distSq = dot(toLight, toLight);
		float dist = sqrt(max(distSq, 1e-8f));
		L = toLight / max(dist, 1e-4f);
		// Softened inverse-square prevents point-light singularity blow-out when a light sits inside a smoke cloud
		float invSq = 1.0f / max(distSq + 0.85f, 1.0f);
		float range = max(light.positionRange.w, 0.0f);
		if (range > 0.0f) {
			float ratio = dist / range;
			float r2 = ratio * ratio;
			float win = saturate(1.0f - r2 * r2);
			invSq *= win * win;
		}
		atten *= invSq;
		if (light.colorType.w > 1.5f) {
			float3 spotAxis = dirLen > 1e-6f ? (dir / dirLen) : float3(0.0f, -1.0f, 0.0f);
			float cone = dot(-L, spotAxis);
			float outerCos = light.spot.x;
			float innerCos = max(light.spot.y, outerCos + 1e-5f);
			atten *= smoothstep(outerCos, innerCos, cone);
		}
	}
	return atten;
}

float3 SampleHemisphereLightP(uint lightsSrv, float3 dir) {
	if (lightsSrv == 0u) return float3(0.0f, 0.0f, 0.0f);
	StructuredBuffer<LightData> lights = ResourceDescriptorHeap[NonUniformResourceIndex(lightsSrv)];
	uint numLights = 0u, stride = 0u;
	lights.GetDimensions(numLights, stride);
	if (numLights <= 128u) return float3(0.0f, 0.0f, 0.0f);
	LightData hemi = lights[128u];
	if (hemi.positionRange.w <= 0.5f) return float3(0.0f, 0.0f, 0.0f);
	float3 up = length(hemi.directionIntensity.xyz) > 1e-6f ? normalize(hemi.directionIntensity.xyz) : float3(0.0f, 1.0f, 0.0f);
	float t = saturate(dot(normalize(dir), up) * 0.5f + 0.5f);
	return lerp(hemi.positionRange.rgb, hemi.colorType.rgb, t);
}

float HgPhase(float cosTheta, float g) {
	float g2 = g * g;
	float denom = max(1.0f + g2 - 2.0f * g * cosTheta, 0.05f);
	return (1.0f - g2) / (4.0f * PI * pow(denom, 1.5f));
}

float LinearViewZFromDepth(float2 uv, float rawDepth, float4x4 invVp, float4x4 viewMat) {
	float4 clip = float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, rawDepth, 1.0f);
	float4 w = mul(invVp, clip);
	float3 wp = w.xyz / max(abs(w.w), 1e-6f);
	return max(0.001f, -mul(viewMat, float4(wp, 1.0f)).z);
}

float Hash11P(uint n) {
	n = (n ^ 61u) ^ (n >> 16u);
	n *= 9u;
	n = n ^ (n >> 4u);
	n *= 0x27d4eb2du;
	return float((n ^ (n >> 15u)) & 0xFFFFu) * (1.0f / 65535.0f);
}

float Hash21P(float2 p) {
	p = frac(p * float2(123.34f, 456.21f));
	p += dot(p, p + 45.32f);
	return frac(p.x * p.y);
}

float ValueNoise2DP(float2 p) {
	float2 i = floor(p);
	float2 f = frac(p);
	float2 u = f * f * (3.0f - 2.0f * f);
	float a = Hash21P(i);
	float b = Hash21P(i + float2(1.0f, 0.0f));
	float c = Hash21P(i + float2(0.0f, 1.0f));
	float d = Hash21P(i + float2(1.0f, 1.0f));
	return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
}

float ProceduralErosionNoiseP(float2 uv, float seed) {
	float2 p = uv * 4.5f + float2(seed * 7.3f, seed * 3.1f);
	float v = ValueNoise2DP(p) * 0.62f + ValueNoise2DP(p * 2.13f + 3.7f) * 0.38f;
	return saturate(v);
}
`;

/**
 * Resets the shared visible-particle counter before multi-source culling.
 * @type {string}
 */
export const PARTICLE_CLEAR_COUNTER_HLSL = `${PARTICLE_PASS_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> passCounter = ResourceDescriptorHeap[u1.x];
	passCounter[0] = 0u;
	passCounter[1] = 0u;
	passCounter[2] = 0u;
	passCounter[3] = 0u;
}
`;

/**
 * Frustum-culls particles for one attached source (dispatched via full-indirect for `GpuParticleSolver`
 * using `indirectArgsBuffer` offset 48) and appends `(16-bit depthKey, (sourceId<<24)|pid)`
 * using wave-compacted atomics into the pass's shared sort buffer.
 * @type {string}
 */
export const PARTICLE_BUILD_SORT_KEYS_HLSL = `${PARTICLE_PASS_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint tid = dtid.x;
	uint sourceId = u1.z;
	StructuredBuffer<ParticleSourceDesc> sources = ResourceDescriptorHeap[u0.y];
	ParticleSourceDesc desc = sources[sourceId];

	uint kind = desc.r0.x;
	uint activeCount = uint(desc.lightParams.w);
	if (kind == 0u && desc.r0.w != 0u) {
		StructuredBuffer<uint> counterBuf = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.w)];
		activeCount = min(activeCount, counterBuf[1]);
	}

	bool visible = false;
	uint pid = 0u;
	uint sortKey = 0u;

	if (tid < activeCount && desc.r0.y != 0u) {
		float3 pos = float3(0.0f, 0.0f, 0.0f);
		float radius = 0.1f;
		bool alive = false;

		if (kind == 0u) {
			StructuredBuffer<uint> aliveList = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.z)];
			pid = aliveList[tid];
			StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.y)];
			GpuParticle p = pool[pid];
			if (p.velLife.w > 1e-4f && p.posAge.w < p.velLife.w) {
				pos = p.posAge.xyz;
				radius = max(p.geomParams.x * desc.scaleParams.y, 0.01f);
				alive = true;
			}
		} else {
			// Zero-copy PbfLiquidSolver whitewaterBuffer: interleaved [pos.xyz, life], [vel.xyz, maxLife]
			pid = tid;
			StructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[NonUniformResourceIndex(desc.r0.y)];
			float4 pLife = wwBuf[pid * 2u + 0u];
			float4 vMax = wwBuf[pid * 2u + 1u];
			if (pLife.w > 0.005f && vMax.w > 1e-4f) {
				pos = pLife.xyz;
				radius = max(0.045f * desc.scaleParams.y, 0.01f);
				alive = true;
			}
		}

		if (alive) {
			StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
			float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
			float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
			float viewZ = -mul(viewMat, float4(pos, 1.0f)).z;
			float nearP = max(fb[12].w, 0.05f);
			if (viewZ > nearP * 0.5f) {
				float4 clip = mul(vp, float4(pos, 1.0f));
				float pad = radius * 2.5f + 0.35f;
				float bound = abs(clip.w) + pad;
				if (abs(clip.x) <= bound && abs(clip.y) <= bound) {
					// Monotonic log-hyperbolic 16-bit depth quantization (flipped for back-to-front ascending sort)
					float normZ = saturate(log2(1.0f + max(viewZ, 0.0f) * 0.45f) * 0.10f);
					uint q16 = uint(clamp(normZ * 65535.0f, 0.0f, 65535.0f));
					sortKey = 65535u - q16;
					visible = true;
				}
			}
		}
	}

	uint waveCount = WaveActiveCountBits(visible);
	if (waveCount == 0u) return;

	uint waveBase = 0u;
	if (WaveIsFirstLane()) {
		RWStructuredBuffer<uint> passCounter = ResourceDescriptorHeap[u1.x];
		InterlockedAdd(passCounter[0], waveCount, waveBase);
	}
	waveBase = WaveReadLaneFirst(waveBase);

	if (visible) {
		uint slot = waveBase + WavePrefixCountBits(true);
		if (slot < u1.w) {
			RWStructuredBuffer<uint> keysOut = ResourceDescriptorHeap[u0.z];
			RWStructuredBuffer<uint> valsOut = ResourceDescriptorHeap[u0.w];
			keysOut[slot] = sortKey;
			valsOut[slot] = ((sourceId & 0xFFu) << 24u) | (pid & 0x00FFFFFFu);
		}
	}
}
`;

/**
 * Writes `D3D12_DISPATCH_ARGUMENTS` for the unified Mesh Shader draw (`ceil(visible / 16), 1, 1`).
 * @type {string}
 */
export const PARTICLE_BUILD_DRAW_ARGS_HLSL = `${PARTICLE_PASS_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> passCounter = ResourceDescriptorHeap[u1.x];
	uint visCount = min(passCounter[0], u1.w);
	passCounter[0] = visCount;

	RWStructuredBuffer<uint> drawArgs = ResourceDescriptorHeap[u1.y];
	drawArgs[0] = (visCount + 15u) / 16u;
	drawArgs[1] = 1u;
	drawArgs[2] = 1u;
	drawArgs[3] = 0u;
}
`;


/**
 * Downsamples full-resolution Reversed-Z scene depth to half-resolution for soft-particle testing.
 * @type {string}
 */
export const PARTICLE_DOWNSAMPLE_DEPTH_HLSL = `${PARTICLE_PASS_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x >= u3.x || dtid.y >= u3.y) return;
	Texture2D<float> fullDepth = ResourceDescriptorHeap[u2.x];
	RWTexture2D<float> halfDepth = ResourceDescriptorHeap[u3.z];

	int2 p0 = min(int2(dtid.xy * 2u), int2(int(u4.z) - 1, int(u4.w) - 1));
	int2 p1 = min(p0 + int2(1, 0), int2(int(u4.z) - 1, int(u4.w) - 1));
	int2 p2 = min(p0 + int2(0, 1), int2(int(u4.z) - 1, int(u4.w) - 1));
	int2 p3 = min(p0 + int2(1, 1), int2(int(u4.z) - 1, int(u4.w) - 1));

	float d0 = fullDepth.Load(int3(p0, 0));
	float d1 = fullDepth.Load(int3(p1, 0));
	float d2 = fullDepth.Load(int3(p2, 0));
	float d3 = fullDepth.Load(int3(p3, 0));
	bool reversedZ = (u2.w & 1u) != 0u;
	// Select nearest surface depth to prevent particles bleeding in front of foreground silhouettes
	float bestD = reversedZ ? max(max(d0, d1), max(d2, d3)) : min(min(d0, d1), min(d2, d3));
	halfDepth[dtid.xy] = bestD;
}
`;

/**
 * Full-resolution Depth-Aware Bilateral Upsample & Premultiplied Alpha composite for `halfResolution: true`.
 * Eliminates jagged halo edges around foreground geometry while cutting fluid mist fillrate by 4x.
 * @type {string}
 */
export const PARTICLE_BILATERAL_UPSAMPLE_HLSL = `${PARTICLE_PASS_COMMON}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x >= u4.z || dtid.y >= u4.w) return;

	Texture2D<float4> inColor = ResourceDescriptorHeap[u4.x];
	RWTexture2D<float4> outColor = ResourceDescriptorHeap[u4.y];
	Texture2D<float> fullDepthTex = ResourceDescriptorHeap[u2.x];
	Texture2D<float> halfDepthTex = ResourceDescriptorHeap[u3.z];
	Texture2D<float4> halfPartTex = ResourceDescriptorHeap[u3.w];
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];

	float4 baseCol = inColor.Load(int3(dtid.xy, 0));
	float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float sigma = max(fb[13].w, 0.25f);
	bool reversedZ = (u2.w & 1u) != 0u;

	float2 fullUv = (float2(dtid.xy) + 0.5f) / float2(max(1u, u4.z), max(1u, u4.w));
	float fullRawD = fullDepthTex.Load(int3(dtid.xy, 0));
	bool fullHasD = reversedZ ? (fullRawD > 1e-6f) : (fullRawD < 0.999999f);
	float fullVz = fullHasD ? LinearViewZFromDepth(fullUv, fullRawD, invVp, viewMat) : 2000.0f;

	float2 halfCoord = fullUv * float2(max(1u, u3.x), max(1u, u3.y)) - 0.5f;
	int2 h0 = int2(floor(halfCoord));
	float2 fracH = frac(halfCoord);
	int2 hMax = int2(max(1u, u3.x) - 1u, max(1u, u3.y) - 1u);

	static const int2 kOff[4] = { int2(0, 0), int2(1, 0), int2(0, 1), int2(1, 1) };
	float kBilin[4] = {
		(1.0f - fracH.x) * (1.0f - fracH.y),
		fracH.x * (1.0f - fracH.y),
		(1.0f - fracH.x) * fracH.y,
		fracH.x * fracH.y,
	};

	float4 accum = float4(0.0f, 0.0f, 0.0f, 0.0f);
	float wSum = 0.0f;
	[unroll]
	for (uint i = 0u; i < 4u; ++i) {
		int2 hp = clamp(h0 + kOff[i], int2(0, 0), hMax);
		float2 huv = (float2(hp) + 0.5f) / float2(max(1u, u3.x), max(1u, u3.y));
		float hRawD = halfDepthTex.Load(int3(hp, 0));
		bool hHasD = reversedZ ? (hRawD > 1e-6f) : (hRawD < 0.999999f);
		float hVz = hHasD ? LinearViewZFromDepth(huv, hRawD, invVp, viewMat) : 2000.0f;
		float relDiff = abs(fullVz - hVz) / max(min(fullVz, hVz), 0.25f);
		float depthW = exp(-relDiff * sigma);
		float w = kBilin[i] * depthW + 1e-5f;
		accum += halfPartTex.Load(int3(hp, 0)) * w;
		wSum += w;
	}

	float4 up = accum / max(wSum, 1e-5f);
	float3 finalRgb = baseCol.rgb * saturate(1.0f - up.a) + up.rgb;
	outColor[dtid.xy] = float4(finalRgb, baseCol.a);
}
`;
