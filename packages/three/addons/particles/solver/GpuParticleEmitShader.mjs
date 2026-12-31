/**
 * HLSL SM 6.6 Bindless Emit Compute Shader for `GpuParticleSolver`.
 */
import { PARTICLE_SOLVER_COMMON } from './GpuParticleCommonShaders.mjs';

/**
 * Builds the `EmitCS` HLSL source supporting geometric shapes, fluid fields,
 * 2D stream-compacted `IMPORTANCE_MAP`, GPU `EVENT_BUS` sub-emitters, sub-frame interpolation,
 * and optional compile-time `customEmitHlsl` hook.
 * @param {string} [customEmitHlsl=''] - Optional HLSL snippet modifying `pos`, `vel`, `life`, `size`, `tint`.
 * @returns {string} Complete HLSL shader source.
 */
export function buildParticleEmitHlsl( customEmitHlsl = '' ) {

	return `${PARTICLE_SOLVER_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint tid = dtid.x;
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
	uint realEmit = counter[3];
	if (tid >= realEmit) return;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint rng = PcgHash(tid ^ (u2.y * 1664525u + 1013904223u));

	float dt = clamp(fb[12].x, 0.0005f, 0.05f);
	float3 currCenter = fb[13].xyz;
	float3 prevCenter = fb[34].xyz;
	float spawnFrac = (float(tid) + Rand01(rng)) / float(max(realEmit, 1u));
	bool useSubframe = ((u2.z & (1u << 17u)) != 0u);
	float3 emitCenter = useSubframe ? lerp(prevCenter, currCenter, spawnFrac) : currCenter;

	float emitRadius = max(fb[13].w, 0.0f);
	float3 emitExtents = fb[14].xyz;
	float coneAngle = max(fb[14].w, 0.01f);
	float3 emitDir = length(fb[15].xyz) > 1e-5f ? normalize(fb[15].xyz) : float3(0.0f, 1.0f, 0.0f);
	float speedMin = fb[15].w;
	float speedMax = max(fb[16].x, speedMin);
	float lifeMin = max(fb[16].y, 0.05f);
	float lifeMax = max(fb[16].z, lifeMin);
	float sizeMin = max(fb[16].w, 0.002f);
	float sizeMax = max(fb[17].x, sizeMin);
	float rotMin = fb[17].y;
	float rotMax = fb[17].z;
	float angVelMax = fb[17].w;
	float3 colStart = fb[18].rgb;
	float opacityBase = fb[18].a;
	float velSpread = fb[19].w;

	float3 pos = emitCenter;
	float3 vel = emitDir * lerp(speedMin, speedMax, Rand01(rng));
	float life = lerp(lifeMin, lifeMax, Rand01(rng));
	float size = lerp(sizeMin, sizeMax, Rand01(rng));
	float3 tint = colStart;
	float heatAlpha = opacityBase;
	float subType = 0.0f;

	uint shape = u2.w;
	bool accept = true;

	if (shape == 1u) {
		// SPHERE
		float3 dir = RandUnitSphere(rng);
		float r = emitRadius * pow(Rand01(rng), 0.3333333f);
		pos = emitCenter + dir * r;
		vel = normalize(lerp(emitDir, dir, saturate(velSpread))) * lerp(speedMin, speedMax, Rand01(rng));
	} else if (shape == 2u) {
		// BOX
		float3 off = float3(Rand01(rng) * 2.0f - 1.0f, Rand01(rng) * 2.0f - 1.0f, Rand01(rng) * 2.0f - 1.0f) * emitExtents;
		pos = emitCenter + off;
		vel = normalize(emitDir + RandUnitSphere(rng) * velSpread) * lerp(speedMin, speedMax, Rand01(rng));
	} else if (shape == 3u) {
		// CONE
		float3 t, b;
		BuildOrthoBasis(emitDir, t, b);
		float phi = Rand01(rng) * (2.0f * PI);
		float cosT = lerp(cos(coneAngle), 1.0f, Rand01(rng));
		float sinT = sqrt(max(0.0f, 1.0f - cosT * cosT));
		float3 dir = normalize(emitDir * cosT + (t * cos(phi) + b * sin(phi)) * sinT);
		pos = emitCenter + (t * cos(phi) + b * sin(phi)) * (emitRadius * sqrt(Rand01(rng)));
		vel = dir * lerp(speedMin, speedMax, Rand01(rng));
	} else if (shape == 4u) {
		// MESH_SURFACE
		uint triCount = u7.x;
		if (triCount > 0u && u6.w != 0u) {
			StructuredBuffer<float4> tris = ResourceDescriptorHeap[u6.w];
			uint triIdx = PcgHash(rng) % triCount;
			float3 p0 = tris[triIdx * 3u + 0u].xyz;
			float3 p1 = tris[triIdx * 3u + 1u].xyz;
			float3 p2 = tris[triIdx * 3u + 2u].xyz;
			float u = Rand01(rng);
			float v = Rand01(rng);
			if (u + v > 1.0f) { u = 1.0f - u; v = 1.0f - v; }
			pos = emitCenter + p0 + (p1 - p0) * u + (p2 - p0) * v;
			float3 triN = cross(p1 - p0, p2 - p0);
			float nLen = length(triN);
			float3 n = nLen > 1e-5f ? (triN / nLen) : emitDir;
			vel = normalize(lerp(n, emitDir, 0.35f) + RandUnitSphere(rng) * velSpread) * lerp(speedMin, speedMax, Rand01(rng));
		} else {
			accept = false;
		}
	} else if (shape == 5u) {
		// OCEAN_FOAM direct sampling
		accept = false;
		if (u4.x != 0u && u4.y != 0u) {
			Texture2DArray<float4> dispTex = ResourceDescriptorHeap[u4.x];
			Texture2DArray<float4> gfTex = ResourceDescriptorHeap[u4.y];
			float4 scales = max(fb[26], float4(0.1f, 0.1f, 0.1f, 0.1f));
			float seaLevel = fb[25].z;
			float foamThresh = fb[25].w;
			float sprayBoost = max(fb[27].w, 0.25f);
			[loop]
			for (uint probe = 0u; probe < 12u; ++probe) {
				float2 xz = emitCenter.xz + float2(Rand01(rng) * 2.0f - 1.0f, Rand01(rng) * 2.0f - 1.0f) * emitExtents.xz;
				float2 uv0 = xz / scales.x;
				float2 uv1 = xz / scales.y;
				float4 d0 = dispTex.SampleLevel(g_LinearWrap, float3(uv0, 0.0f), 0.0f);
				float4 d1 = dispTex.SampleLevel(g_LinearWrap, float3(uv1, 1.0f), 0.0f);
				float4 gf0 = gfTex.SampleLevel(g_LinearWrap, float3(uv0, 0.0f), 0.0f);
				float4 gf1 = gfTex.SampleLevel(g_LinearWrap, float3(uv1, 1.0f), 0.0f);
				float crest = saturate((d0.y + d1.y) * 0.45f);
				float foam = max(gf0.w, gf1.w * 0.85f) + saturate(0.85f - gf0.z) * 0.45f + crest * 0.35f;
				float localDy = 0.0f;
				if (u4.z != 0u && fb[27].z > 0.0f) {
					float2 luv = (xz - fb[27].xy) * fb[27].z + 0.5f;
					if (all(luv >= 0.02f) && all(luv <= 0.98f)) {
						Texture2D<float4> localTex = ResourceDescriptorHeap[u4.z];
						float4 ls = localTex.SampleLevel(g_LinearClamp, luv, 0.0f);
						localDy = ls.x;
						foam += saturate(abs(ls.y) * 0.6f + ls.w);
					}
				}
				if (foam >= foamThresh) {
					float3 disp = d0.xyz + d1.xyz;
					pos = float3(xz.x + disp.x, seaLevel + disp.y + localDy + 0.12f, xz.y + disp.z);
					float3 wind = fb[21].xyz;
					vel = float3(wind.x * 0.55f + (Rand01(rng) - 0.5f) * 1.1f,
						lerp(speedMin, speedMax, Rand01(rng)) * sprayBoost * saturate(0.65f + foam * 0.5f),
						wind.z * 0.55f + (Rand01(rng) - 0.5f) * 1.1f);
					size *= (0.8f + 0.7f * saturate(foam));
					heatAlpha = opacityBase * saturate(0.75f + 0.35f * foam);
					accept = true;
					break;
				}
			}
		}
	} else if (shape == 6u) {
		// SPARSE_GAS_HEAT
		accept = false;
		if (u5.x != 0u && u5.z != 0u) {
			float tempThresh = fb[29].w;
			float rCore = max(emitRadius, 0.35f);
			[loop]
			for (uint probe = 0u; probe < 10u; ++probe) {
				float3 candPos = emitCenter + RandUnitSphere(rng) * (rCore * pow(Rand01(rng), 0.45f));
				float4 gDens, gVel;
				if (SampleSparseGasFields(candPos, fb, u5.z, u5.x, u5.y, gDens, gVel) && gDens.x >= tempThresh) {
					pos = candPos;
					vel = gVel.xyz * 0.55f + normalize(emitDir + RandUnitSphere(rng) * velSpread) * lerp(speedMin, speedMax, Rand01(rng));
					heatAlpha = opacityBase * saturate(0.75f + gDens.x * 0.5f);
					accept = true;
					break;
				}
			}
		}
		if (!accept && emitRadius > 0.01f) {
			pos = emitCenter + RandUnitSphere(rng) * (emitRadius * 0.7f);
			vel = normalize(emitDir + RandUnitSphere(rng) * velSpread) * lerp(speedMin, speedMax, Rand01(rng));
			accept = true;
		}
	} else if (shape == 7u) {
		// PBF_SPLASH
		accept = false;
		uint pbfCount = u7.x;
		if (pbfCount > 0u && u6.y != 0u && u6.z != 0u) {
			StructuredBuffer<float4> pbfPos = ResourceDescriptorHeap[u6.y];
			StructuredBuffer<float4> pbfVel = ResourceDescriptorHeap[u6.z];
			float speedThresh = fb[32].w;
			float maxNeighbors = fb[33].x;
			[loop]
			for (uint probe = 0u; probe < 8u; ++probe) {
				uint pid = PcgHash(rng) % pbfCount;
				float4 pp = pbfPos[pid];
				float4 pv = pbfVel[pid];
				float spd = length(pv.xyz);
				if (spd >= speedThresh && pv.w <= maxNeighbors) {
					pos = pp.xyz + RandUnitSphere(rng) * 0.045f;
					vel = pv.xyz * 0.55f + float3(0.0f, lerp(speedMin, speedMax, Rand01(rng)) * 0.45f, 0.0f) + RandUnitSphere(rng) * (velSpread * 0.8f);
					accept = true;
					break;
				}
			}
		}
	} else if (shape == 8u) {
		// IMPORTANCE_MAP: zero-waste stream-compacted ocean crest / seawall impact candidates
		accept = false;
		if (u8.z != 0u && u8.w != 0u) {
			StructuredBuffer<uint> impCounter = ResourceDescriptorHeap[u8.w];
			uint candCount = min(impCounter[0], impCounter[1]);
			if (candCount > 0u) {
				StructuredBuffer<SpawnCandidate> cands = ResourceDescriptorHeap[u8.z];
				uint cIdx = PcgHash(rng) % candCount;
				SpawnCandidate sc = cands[cIdx];
				pos = sc.posEnergy.xyz + RandUnitSphere(rng) * 0.14f;
				vel = sc.velNormal.xyz + RandUnitSphere(rng) * (velSpread * lerp(speedMin, speedMax, Rand01(rng)) * 0.35f);
				size *= (0.72f + 0.68f * saturate(sc.posEnergy.w));
				heatAlpha = opacityBase * saturate(0.65f + 0.45f * sc.posEnergy.w);
				subType = sc.velNormal.w;
				accept = true;
			}
		}
	} else if (shape == 9u) {
		// EVENT_BUS: GPU-to-GPU sub-emitter consuming parent COLLISION / DEATH / LOCATION events
		accept = false;
		if (u9.x != 0u && u9.y != 0u) {
			StructuredBuffer<uint> evCounter = ResourceDescriptorHeap[u9.y];
			uint evCount = min(evCounter[0], evCounter[2]);
			uint mult = max(1u, u10.y);
			uint evIdx = tid / mult;
			if (evIdx < evCount) {
				StructuredBuffer<ParticleEvent> evBuf = ResourceDescriptorHeap[u9.x];
				ParticleEvent ev = evBuf[evIdx];
				float3 n = length(ev.normalColor.xyz) > 1e-4f ? normalize(ev.normalColor.xyz) : float3(0.0f, 1.0f, 0.0f);
				float3 t, b;
				BuildOrthoBasis(n, t, b);
				float phi = Rand01(rng) * (2.0f * PI);
				float cosT = lerp(cos(coneAngle), 1.0f, Rand01(rng));
				float sinT = sqrt(max(0.0f, 1.0f - cosT * cosT));
				float3 burstDir = normalize(n * cosT + (t * cos(phi) + b * sin(phi)) * sinT);
				float velInherit = fb[34].w;
				pos = ev.posType.xyz + n * 0.02f;
				vel = ev.velScale.xyz * velInherit + burstDir * lerp(speedMin, speedMax, Rand01(rng));
				size *= clamp(ev.velScale.w * 0.65f, 0.35f, 1.25f);
				subType = ev.posType.w;
				accept = true;
			}
		}
	} else {
		// POINT
		vel = normalize(emitDir + RandUnitSphere(rng) * velSpread) * lerp(speedMin, speedMax, Rand01(rng));
	}

	if (!accept) return;

	${customEmitHlsl}

	float initAge = useSubframe ? ((1.0f - spawnFrac) * dt) : 0.0f;
	float3 spawnPos = pos + vel * initAge;

	uint prevDead;
	InterlockedAdd(counter[0], 0xFFFFFFFFu, prevDead);
	if (prevDead == 0u) {
		uint dummyRestore;
		InterlockedAdd(counter[0], 1u, dummyRestore);
		return;
	}
	StructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
	uint pIdx = deadList[prevDead - 1u];

	GpuParticle p;
	p.posAge = float4(spawnPos, initAge);
	p.velLife = float4(vel, life);
	p.geomParams = float4(size, lerp(rotMin, rotMax, Rand01(rng)), (Rand01(rng) * 2.0f - 1.0f) * angVelMax, Rand01(rng));
	p.colorTint = float4(tint, heatAlpha);

	RWStructuredBuffer<GpuParticle> particles = ResourceDescriptorHeap[u0.y];
	particles[pIdx] = p;

	if (u10.w != 0u && u8.x != 0u) {
		RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
		float dragVar = clamp(fb[33].z, 0.0f, 0.85f);
		GpuParticleAux a;
		a.prevPosDrag = float4(pos, max(0.15f, 1.0f + (Rand01(rng) * 2.0f - 1.0f) * dragVar));
		a.meta = float4(Rand01(rng), 0.0f, subType, 0.0f);
		auxBuf[pIdx] = a;
	}

	uint nextSlot;
	InterlockedAdd(counter[2], 1u, nextSlot);
	if (nextSlot < u1.w) {
		RWStructuredBuffer<uint> aliveNext = ResourceDescriptorHeap[u1.x];
		aliveNext[nextSlot] = pIdx;
	}
}
`;

}

