/**
 * HLSL SM 6.6 Bindless Compute Shaders for `GpuParticleSolver` (V2 Niagara-Grade).
 *
 * Lifecycle architecture adapted from Wicked Engine (`turanszkij/WickedEngine`, MIT License):
 *   - DeadList / double-buffered AliveList / atomic CounterBuffer / IndirectArgs (including full-indirect cull args)
 *   - Opt-in 32-byte Auxiliary Attribute stream (`prevPosDrag`, `meta`: subUvSeed, collisionCount, subType, userParam)
 *   - Sub-frame emission interpolation (`prevEmitterPos -> currEmitterPos` + `initialAge`)
 *   - 2D Stream-Compacted `IMPORTANCE_MAP` & GPU-to-GPU `EVENT_BUS` Sub-Emitter spawning
 *   - Jolt moving-body momentum transfer (reading `c2.xyz` linear velocity & `c2.w` restitution)
 *   - Opt-in hardware DXR `Inline RayQuery` 360-degree 3D triangle collision
 *   - Wave-compacted GPU `COLLISION` / `DEATH` / `LOCATION` event publishing into `GpuParticleEventBus`
 */

const PARTICLE_SOLVER_COMMON = `
// Adapted from Wicked Engine GPU particle lifecycle (MIT License) for Casimir Bindless SM 6.6 D3D12.
#define PI 3.14159265359f
#define GAS_BRICK_CORE 16
#define GAS_BRICK_STRIDE 18
#define GAS_HASH_MASK 4095u

SamplerState g_LinearWrap : register(s0);
SamplerState g_LinearClamp : register(s1);

struct GpuParticle {
	float4 posAge;     // xyz = world pos, w = elapsed age
	float4 velLife;    // xyz = world vel, w = max lifetime (<= 0 means dead)
	float4 geomParams; // x = baseSize, y = rotationRad, z = angularVelRad, w = seed01
	float4 colorTint;  // rgb = per-particle tint, a = heat/alpha scale
};

// Opt-in 32-byte secondary attribute stream (preserves 64B hot struct compatibility)
struct GpuParticleAux {
	float4 prevPosDrag; // xyz = previous frame world position (for Motion Vectors), w = drag multiplier
	float4 meta;        // x = subUvSeed, y = collisionCount, z = subType (0=default, 1=impact/splash), w = userParam
};

struct SpawnCandidate {
	float4 posEnergy; // xyz = world pos, w = energy
	float4 velNormal; // xyz = launch velocity, w = impactFlag
};

struct ParticleEvent {
	float4 posType;     // xyz = world pos, w = eventType (1=collision, 2=death, 3=location)
	float4 velScale;    // xyz = parent velocity, w = sizeHint
	float4 normalColor; // xyz = surface normal or travel dir, w = speed
};

cbuffer ParticleSolverRootConstants : register(b0) {
	uint4 u0;  // frameBufSrv, particleUav, deadListUav, aliveCurSrvOrUav
	uint4 u1;  // aliveNextUav, counterUav, indirectArgsUav, maxParticles
	uint4 u2;  // requestedEmit, frameSeed, forceFlags, emitterShape
	uint4 u3;  // sceneDepthSrv, gBufferNormalSrv, joltColliderSrv, joltColliderCount
	uint4 u4;  // oceanDispSrv, oceanGradFoamSrv, localWaveSrv, denseVel3DSrv
	uint4 u5;  // gasDens3DSrv, gasVel3DSrv, gasTableSrv, gasActiveBricksSrv
	uint4 u6;  // gasCounterSrv, pbfPosSrv, pbfVelSrv, meshVertSrv
	uint4 u7;  // meshTriCountOrPbfCount, flags (bit0=reversedZ, bit1=hasGBufferNormal), _, _
	uint4 u8;  // auxUav, tlasSrv, importanceCandSrv, importanceCounterSrv
	uint4 u9;  // eventInBufSrv, eventInCounterSrv, eventOutBufUav, eventOutCounterUav
	uint4 u10; // eventOutMax, eventSpawnMultiplier, eventLocationDivisor, auxEnabled
};

// FrameBuf layout (36 float4s = 576 bytes):
// [0..3]   viewProj (col-major)
// [4..7]   invViewProj (col-major)
// [8..11]  viewMatrix (col-major)
// [12]     dt, elapsedTime, screenWidth, screenHeight
// [13]     emitterPos.xyz, emitterRadius
// [14]     emitterExtents.xyz, coneAngleRad
// [15]     emitterDir.xyz, emitSpeedMin
// [16]     emitSpeedMax, lifeMin, lifeMax, sizeMin
// [17]     sizeMax, rotMin, rotMax, angVelMax
// [18]     colorStart.rgb, opacityBase
// [19]     colorEnd.rgb, initialVelocitySpread
// [20]     gravity.xyz, drag
// [21]     wind.xyz, curlStrength
// [22]     curlFrequency, curlScrollSpeed, vortexStrength, attractorStrength
// [23]     vortexAxis.xyz, groundY
// [24]     attractorPos.xyz, restitution
// [25]     collisionFriction, collisionThickness, oceanSeaLevel, oceanFoamThreshold
// [26]     oceanCascadeScales.xyzw
// [27]     oceanLocalCenterX, oceanLocalCenterZ, oceanLocalInvSize, oceanSprayBoost
// [28]     gasOrigin.xyz, gasVoxelSize
// [29]     gasAtlasBricksX, gasAtlasBricksY, gasAtlasBricksZ, gasTempThreshold
// [30]     gasInvAtlasW, gasInvAtlasH, gasInvAtlasD, gasCoupleRate
// [31]     denseVelMin.xyz, denseVelCoupleRate
// [32]     denseVelMax.xyz, pbfSplashSpeedThresh
// [33]     pbfSplashMaxNeighbors, eventMinSpeed, dragVariation, _
// [34]     prevEmitterPos.xyz, eventVelocityInherit
// [35]     _, _, _, _

uint PcgHash(uint v) {
	uint state = v * 747796405u + 2891336453u;
	uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
	return (word >> 22u) ^ word;
}

float Rand01(inout uint rng) {
	rng = PcgHash(rng);
	return float(rng & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

float3 RandUnitSphere(inout uint rng) {
	float z = Rand01(rng) * 2.0f - 1.0f;
	float a = Rand01(rng) * (2.0f * PI);
	float r = sqrt(max(0.0f, 1.0f - z * z));
	return float3(r * cos(a), z, r * sin(a));
}

void BuildOrthoBasis(float3 n, out float3 t, out float3 b) {
	float3 up = abs(n.y) < 0.99f ? float3(0.0f, 1.0f, 0.0f) : float3(1.0f, 0.0f, 0.0f);
	t = normalize(cross(up, n));
	b = cross(n, t);
}

float3 QuatRotateInvP(float4 q, float3 v) {
	float4 qi = float4(-q.xyz, q.w);
	float3 t = 2.0f * cross(qi.xyz, v);
	return v + qi.w * t + cross(qi.xyz, t);
}

float3 QuatRotateP(float4 q, float3 v) {
	float3 t = 2.0f * cross(q.xyz, v);
	return v + q.w * t + cross(q.xyz, t);
}

float Hash31(float3 p) {
	p = frac(p * 0.1031f);
	p += dot(p, p.yzx + 33.33f);
	return frac((p.x + p.y) * p.z);
}

float ValueNoise3D(float3 p) {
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

float3 PotentialField3D(float3 p) {
	return float3(
		ValueNoise3D(p),
		ValueNoise3D(p + float3(31.41f, 17.23f, 59.13f)),
		ValueNoise3D(p + float3(73.17f, 41.89f, 11.71f))
	) * 2.0f - 1.0f;
}

float3 CurlNoise3D(float3 p) {
	const float e = 0.08f;
	float3 dx = (PotentialField3D(p + float3(e, 0, 0)) - PotentialField3D(p - float3(e, 0, 0))) / (2.0f * e);
	float3 dy = (PotentialField3D(p + float3(0, e, 0)) - PotentialField3D(p - float3(0, e, 0))) / (2.0f * e);
	float3 dz = (PotentialField3D(p + float3(0, 0, e)) - PotentialField3D(p - float3(0, 0, e))) / (2.0f * e);
	return float3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x);
}

uint GasHashBrickCoord(int3 bc) {
	uint h = uint(bc.x * 73856093) ^ uint(bc.y * 19349663) ^ uint(bc.z * 83492791);
	return h & GAS_HASH_MASK;
}

int GasLookupBrick(StructuredBuffer<int4> table, int3 bc) {
	uint slot = GasHashBrickCoord(bc);
	[loop]
	for (uint probe = 0u; probe < 16u; ++probe) {
		int4 entry = table[(slot + probe) & GAS_HASH_MASK];
		if (entry.w == 0) return -1;
		if (entry.x == bc.x && entry.y == bc.y && entry.z == bc.z) return entry.w - 1;
	}
	return -1;
}

int3 GasBrickIdToAtlasOrigin(uint brickId, uint atlasX, uint atlasY) {
	uint bx = brickId % atlasX;
	uint by = (brickId / atlasX) % atlasY;
	uint bz = brickId / (atlasX * atlasY);
	return int3(int(bx) * GAS_BRICK_STRIDE, int(by) * GAS_BRICK_STRIDE, int(bz) * GAS_BRICK_STRIDE);
}

bool SampleSparseGasFields(
	float3 worldPos,
	StructuredBuffer<float4> fb,
	uint tableSrv,
	uint densSrv,
	uint velSrv,
	out float4 outDens,
	out float4 outVel) {
	outDens = float4(0.0f, 0.0f, 0.0f, 0.0f);
	outVel = float4(0.0f, 0.0f, 0.0f, 0.0f);
	if (tableSrv == 0u || (densSrv == 0u && velSrv == 0u)) return false;

	float3 origin = fb[28].xyz;
	float vox = max(fb[28].w, 1e-4f);
	float3 vf = (worldPos - origin) / vox;
	int3 vIdx = int3(floor(vf));
	int3 bc = int3(
		(vIdx.x >= 0) ? (vIdx.x / GAS_BRICK_CORE) : ((vIdx.x - (GAS_BRICK_CORE - 1)) / GAS_BRICK_CORE),
		(vIdx.y >= 0) ? (vIdx.y / GAS_BRICK_CORE) : ((vIdx.y - (GAS_BRICK_CORE - 1)) / GAS_BRICK_CORE),
		(vIdx.z >= 0) ? (vIdx.z / GAS_BRICK_CORE) : ((vIdx.z - (GAS_BRICK_CORE - 1)) / GAS_BRICK_CORE)
	);
	StructuredBuffer<int4> table = ResourceDescriptorHeap[tableSrv];
	int brickId = GasLookupBrick(table, bc);
	if (brickId < 0) return false;

	uint ax = max(1u, uint(fb[29].x));
	uint ay = max(1u, uint(fb[29].y));
	int3 atlasBase = GasBrickIdToAtlasOrigin(uint(brickId), ax, ay);
	float3 localF = vf - float3(bc * GAS_BRICK_CORE);
	float3 uvw = (float3(atlasBase) + localF + 1.0f) * fb[30].xyz;
	if (densSrv != 0u) {
		Texture3D<float4> dTex = ResourceDescriptorHeap[densSrv];
		outDens = dTex.SampleLevel(g_LinearClamp, uvw, 0.0f);
	}
	if (velSrv != 0u) {
		Texture3D<float4> vTex = ResourceDescriptorHeap[velSrv];
		outVel = vTex.SampleLevel(g_LinearClamp, uvw, 0.0f);
	}
	return true;
}

float3 DecodeOctNormal(float2 enc) {
	float2 f = enc * 2.0f - 1.0f;
	float3 n = float3(f.x, f.y, 1.0f - abs(f.x) - abs(f.y));
	float t = saturate(-n.z);
	n.x += (n.x >= 0.0f) ? -t : t;
	n.y += (n.y >= 0.0f) ? -t : t;
	return normalize(n);
}

float3 ReconstructWorldPosFromDepth(float2 uv, float depth, float4x4 invVp) {
	float4 clip = float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, depth, 1.0f);
	float4 w = mul(invVp, clip);
	return w.xyz / max(abs(w.w), 1e-6f);
}

void PublishParticleEvent(float3 pos, uint eventType, float3 vel, float sizeHint, float3 surfNormal) {
	if (u9.z == 0u || u9.w == 0u || u10.x == 0u) return;
	RWStructuredBuffer<uint> evCounter = ResourceDescriptorHeap[u9.w];
	uint slot;
	InterlockedAdd(evCounter[0], 1u, slot);
	if (slot < u10.x) {
		RWStructuredBuffer<ParticleEvent> evBuf = ResourceDescriptorHeap[u9.z];
		ParticleEvent ev;
		ev.posType = float4(pos, float(eventType));
		ev.velScale = float4(vel, sizeHint);
		ev.normalColor = float4(surfNormal, length(vel));
		evBuf[slot] = ev;
	}
}
`;

/**
 * One-time / reset compute kernel populating reverse-ordered `DeadList` and zeroing `CounterBuffer` & `AuxBuffer`.
 * @type {string}
 */
export const PARTICLE_INIT_DEADLIST_HLSL = `${PARTICLE_SOLVER_COMMON}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint idx = dtid.x;
	uint maxP = u1.w;
	if (idx < maxP) {
		RWStructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
		deadList[idx] = (maxP - 1u) - idx;

		RWStructuredBuffer<GpuParticle> particles = ResourceDescriptorHeap[u0.y];
		GpuParticle emptyP;
		emptyP.posAge = float4(0.0f, 0.0f, 0.0f, 0.0f);
		emptyP.velLife = float4(0.0f, 0.0f, 0.0f, 0.0f);
		emptyP.geomParams = float4(0.0f, 0.0f, 0.0f, 0.0f);
		emptyP.colorTint = float4(1.0f, 1.0f, 1.0f, 0.0f);
		particles[idx] = emptyP;

		if (u10.w != 0u && u8.x != 0u) {
			RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
			GpuParticleAux emptyA;
			emptyA.prevPosDrag = float4(0.0f, 0.0f, 0.0f, 1.0f);
			emptyA.meta = float4(0.0f, 0.0f, 0.0f, 0.0f);
			auxBuf[idx] = emptyA;
		}
	}
	if (idx == 0u) {
		RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
		counter[0] = maxP;
		counter[1] = 0u;
		counter[2] = 0u;
		counter[3] = 0u;
		counter[4] = 0u;
		counter[5] = 0u;
		counter[6] = 0u;
		counter[7] = 0u;

		RWStructuredBuffer<uint> args = ResourceDescriptorHeap[u1.z];
		[unroll]
		for (uint i = 0u; i < 16u; ++i) args[i] = 0u;
	}
}
`;

/**
 * Single-thread kickoff kernel computing clamped emit count (including GPU EventBus-driven counts)
 * and writing Indirect Dispatch arguments for EmitCS and SimulateCS.
 * @type {string}
 */
export const PARTICLE_KICKOFF_HLSL = `${PARTICLE_SOLVER_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
	RWStructuredBuffer<uint> args = ResourceDescriptorHeap[u1.z];

	uint deadCount = counter[0];
	uint aliveCur = counter[1];
	uint requested = u2.x;

	// Zero-CPU-readback EventBus sub-emitter count derivation
	if (u2.w == 9u && u9.y != 0u) {
		StructuredBuffer<uint> evCounter = ResourceDescriptorHeap[u9.y];
		uint evCount = min(evCounter[0], evCounter[2]);
		uint mult = max(1u, u10.y);
		requested = min(evCount * mult, u1.w);
	}

	uint realEmit = min(requested, deadCount);
	counter[2] = 0u;
	counter[3] = realEmit;

	// Byte offset 0: EmitCS dispatch args
	args[0] = (realEmit + 63u) / 64u;
	args[1] = 1u;
	args[2] = 1u;
	args[3] = 0u;

	// Byte offset 16: SimulateCS dispatch args
	args[4] = (aliveCur + 63u) / 64u;
	args[5] = 1u;
	args[6] = 1u;
	args[7] = 0u;
}
`;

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
			float3 v0 = tris[triIdx * 3u + 0u].xyz;
			float3 v1 = tris[triIdx * 3u + 1u].xyz;
			float3 v2 = tris[triIdx * 3u + 2u].xyz;
			float u = Rand01(rng);
			float v = Rand01(rng);
			if (u + v > 1.0f) { u = 1.0f - u; v = 1.0f - v; }
			pos = emitCenter + v0 + (v1 - v0) * u + (v2 - v0) * v;
			float3 triN = cross(v1 - v0, v2 - v0);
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

/**
 * Builds the fused `SimulateCS` HLSL source with Jolt moving-body momentum transfer,
 * opt-in hardware `Inline RayQuery` 3D collision, GPU EventBus publishing, aux attributes,
 * and optional compile-time `customSimulateHlsl` hook.
 * @param {string} [customSimulateHlsl=''] - Optional HLSL snippet modifying `pos`, `vel`, `p`.
 * @returns {string} Complete HLSL shader source.
 */
export function buildParticleSimulateHlsl( customSimulateHlsl = '' ) {

	return `${PARTICLE_SOLVER_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint tid = dtid.x;
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
	uint aliveCur = counter[1];
	if (tid >= aliveCur) return;

	StructuredBuffer<uint> aliveListIn = ResourceDescriptorHeap[u0.w];
	uint pIdx = aliveListIn[tid];

	RWStructuredBuffer<GpuParticle> particles = ResourceDescriptorHeap[u0.y];
	GpuParticle p = particles[pIdx];

	GpuParticleAux aux;
	aux.prevPosDrag = float4(p.posAge.xyz, 1.0f);
	aux.meta = float4(p.geomParams.w, 0.0f, 0.0f, 0.0f);
	bool hasAux = (u10.w != 0u && u8.x != 0u);
	if (hasAux) {
		RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
		aux = auxBuf[pIdx];
	}

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	float dt = clamp(fb[12].x, 0.0001f, 0.05f);
	float elapsed = fb[12].y;
	uint fFlags = u2.z;

	p.posAge.w += dt;
	if (p.velLife.w <= 0.0f || p.posAge.w >= p.velLife.w) {
		if ((fFlags & (1u << 15u)) != 0u) {
			float3 dir = length(p.velLife.xyz) > 1e-4f ? normalize(p.velLife.xyz) : float3(0.0f, 1.0f, 0.0f);
			PublishParticleEvent(p.posAge.xyz, 2u, p.velLife.xyz, p.geomParams.x, dir);
		}
		p.velLife.w = 0.0f;
		particles[pIdx] = p;
		uint deadSlot;
		InterlockedAdd(counter[0], 1u, deadSlot);
		if (deadSlot < u1.w) {
			RWStructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
			deadList[deadSlot] = pIdx;
		}
		return;
	}

	float3 pos = p.posAge.xyz;
	float3 vel = p.velLife.xyz;
	float3 prevPos = pos;

	// 1. Analytic Forces
	if ((fFlags & (1u << 0u)) != 0u) {
		vel += fb[20].xyz * dt;
	}
	if ((fFlags & (1u << 2u)) != 0u) {
		float3 wind = fb[21].xyz;
		vel += (wind - vel) * saturate(0.85f * dt);
	}
	if ((fFlags & (1u << 3u)) != 0u) {
		float freq = max(fb[22].x, 0.05f);
		float scroll = fb[22].y;
		float3 curl = CurlNoise3D(pos * freq + float3(0.0f, -elapsed * scroll, elapsed * scroll * 0.35f));
		vel += curl * (fb[21].w * dt);
	}
	if ((fFlags & (1u << 4u)) != 0u) {
		float3 center = fb[24].xyz;
		float3 axis = length(fb[23].xyz) > 1e-5f ? normalize(fb[23].xyz) : float3(0.0f, 1.0f, 0.0f);
		float3 rel = pos - center;
		float3 tang = cross(axis, rel);
		float dist = max(length(rel), 0.25f);
		vel += (tang / (dist * dist + 0.5f)) * (fb[22].z * dt);
	}
	if ((fFlags & (1u << 5u)) != 0u) {
		float3 toAttr = fb[24].xyz - pos;
		float d2 = dot(toAttr, toAttr) + 0.25f;
		vel += normalize(toAttr + float3(1e-5f, 0.0f, 0.0f)) * ((fb[22].w / d2) * dt);
	}

	// 2. External 3D Velocity Fields
	if ((fFlags & (1u << 6u)) != 0u && u5.z != 0u && u5.y != 0u) {
		float4 gDens, gVel;
		if (SampleSparseGasFields(pos, fb, u5.z, u5.x, u5.y, gDens, gVel)) {
			float couple = saturate(fb[30].w * dt);
			vel = lerp(vel, gVel.xyz, couple);
			if ((fFlags & (1u << 12u)) != 0u) {
				p.colorTint.a = max(p.colorTint.a * (1.0f - 0.15f * dt), saturate(0.45f + gDens.x * 1.15f));
			}
		}
	}
	if ((fFlags & (1u << 7u)) != 0u && u4.w != 0u) {
		float3 bMin = fb[31].xyz;
		float3 bMax = fb[32].xyz;
		float3 uvw = (pos - bMin) / max(bMax - bMin, float3(1e-4f, 1e-4f, 1e-4f));
		if (all(uvw >= 0.0f) && all(uvw <= 1.0f)) {
			Texture3D<float4> v3d = ResourceDescriptorHeap[u4.w];
			float3 fVel = v3d.SampleLevel(g_LinearClamp, uvw, 0.0f).xyz;
			vel = lerp(vel, fVel, saturate(fb[31].w * dt));
		}
	}

	if ((fFlags & (1u << 1u)) != 0u) {
		vel *= exp(-max(fb[20].w * aux.prevPosDrag.w, 0.0f) * dt);
	}

	${customSimulateHlsl}

	float3 nextPos = pos + vel * dt;
	bool collided = false;
	float3 hitNormal = float3(0.0f, 1.0f, 0.0f);
	float impactSpeed = 0.0f;
	float restitution = clamp(fb[24].w, 0.0f, 1.0f);
	float friction = clamp(fb[25].x, 0.0f, 1.0f);

	// 3. Analytic Ground Plane Collision
	if ((fFlags & (1u << 10u)) != 0u) {
		float groundY = fb[23].w;
		float r = p.geomParams.x * 0.5f;
		if (nextPos.y < groundY + r) {
			nextPos.y = groundY + r;
			if (vel.y < 0.0f) {
				impactSpeed = max(impactSpeed, -vel.y);
				vel.y = -vel.y * restitution;
				vel.xz *= (1.0f - friction * 0.5f);
			}
			hitNormal = float3(0.0f, 1.0f, 0.0f);
			collided = true;
		}
	}

	// 4. Jolt Rigid-Body SDF Collisions WITH Moving-Body Momentum Transfer (c2.xyz = bodyVel, c2.w = bodyRest)
	if ((fFlags & (1u << 9u)) != 0u && u3.w > 0u && u3.z != 0u) {
		StructuredBuffer<float4> colliders = ResourceDescriptorHeap[u3.z];
		float pr = max(p.geomParams.x * 0.5f, 0.015f);
		[loop]
		for (uint ci = 0u; ci < u3.w; ++ci) {
			float4 c0 = colliders[ci * 4u + 0u]; // center.xyz, type (0=sphere, 1=box)
			float4 c1 = colliders[ci * 4u + 1u]; // halfExtents.xyz, radius
			float4 c2 = colliders[ci * 4u + 2u]; // linearVelocity.xyz, bodyRestitution
			float4 c3 = colliders[ci * 4u + 3u]; // quat.xyzw
			float3 bodyVel = c2.xyz;
			float effRest = clamp(max(restitution, c2.w), 0.0f, 1.0f);
			float3 rel = nextPos - c0.xyz;
			if (c0.w < 0.5f) {
				float dist = length(rel);
				float minR = c1.w + pr;
				if (dist < minR) {
					float3 n = dist > 1e-5f ? (rel / dist) : float3(0.0f, 1.0f, 0.0f);
					nextPos = c0.xyz + n * minR;
					float3 relV = vel - bodyVel;
					float vn = dot(relV, n);
					if (vn < 0.0f) {
						impactSpeed = max(impactSpeed, -vn);
						float3 vt = relV - n * vn;
						vel = bodyVel + vt * (1.0f - friction * 0.45f) - n * (vn * effRest);
					}
					hitNormal = n;
					collided = true;
				}
			} else {
				float3 localP = QuatRotateInvP(c3, rel);
				float3 he = c1.xyz + pr;
				float3 q = abs(localP) - he;
				if (q.x < 0.0f && q.y < 0.0f && q.z < 0.0f) {
					float3 localN = float3(0.0f, 1.0f, 0.0f);
					if (q.x > q.y && q.x > q.z) {
						float s = (localP.x >= 0.0f) ? 1.0f : -1.0f;
						localP.x = s * he.x;
						localN = float3(s, 0.0f, 0.0f);
					} else if (q.y > q.z) {
						float s = (localP.y >= 0.0f) ? 1.0f : -1.0f;
						localP.y = s * he.y;
						localN = float3(0.0f, s, 0.0f);
					} else {
						float s = (localP.z >= 0.0f) ? 1.0f : -1.0f;
						localP.z = s * he.z;
						localN = float3(0.0f, 0.0f, s);
					}
					nextPos = c0.xyz + QuatRotateP(c3, localP);
					float3 worldN = normalize(QuatRotateP(c3, localN));
					float3 relV = vel - bodyVel;
					float vn = dot(relV, worldN);
					if (vn < 0.0f) {
						impactSpeed = max(impactSpeed, -vn);
						float3 vt = relV - worldN * vn;
						vel = bodyVel + vt * (1.0f - friction * 0.45f) - worldN * (vn * effRest);
					}
					hitNormal = worldN;
					collided = true;
				}
			}
		}
	}

	// 5. Opt-in Hardware DXR Inline RayQuery 360-degree 3D Triangle Collision (zero depth artifacts!)
	if ((fFlags & (1u << 13u)) != 0u && u8.y != 0u) {
		float3 delta = nextPos - pos;
		float moveLen = length(delta);
		if (moveLen > 1e-4f) {
			RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[u8.y];
			float3 rDir = delta / moveLen;
			float pr = max(p.geomParams.x * 0.35f, 0.02f);
			RayDesc ray;
			ray.Origin = pos;
			ray.Direction = rDir;
			ray.TMin = 0.001f;
			ray.TMax = moveLen + pr;

			RayQuery<RAY_FLAG_FORCE_OPAQUE> rq;
			rq.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, ray);
			rq.Proceed();
			if (rq.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
				float hitT = rq.CommittedRayT();
				float3 hitP = pos + rDir * hitT;
				// Reconstruct analytic triangle plane normal via 2 micro-offset probe rays
				float3 tAxis, bAxis;
				BuildOrthoBasis(rDir, tAxis, bAxis);
				float eps = 0.018f;
				float3 surfN = -rDir;

				RayDesc rA = ray;
				rA.Origin = pos + tAxis * eps;
				rA.TMax = hitT + 0.15f;
				RayQuery<RAY_FLAG_FORCE_OPAQUE> rqA;
				rqA.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, rA);
				rqA.Proceed();

				RayDesc rB = ray;
				rB.Origin = pos + bAxis * eps;
				rB.TMax = hitT + 0.15f;
				RayQuery<RAY_FLAG_FORCE_OPAQUE> rqB;
				rqB.TraceRayInline(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFFu, rB);
				rqB.Proceed();

				if (rqA.CommittedStatus() == COMMITTED_TRIANGLE_HIT && rqB.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
					float3 pA = rA.Origin + rDir * rqA.CommittedRayT();
					float3 pB = rB.Origin + rDir * rqB.CommittedRayT();
					float3 cr = cross(pA - hitP, pB - hitP);
					float cLen = length(cr);
					if (cLen > 1e-6f) {
						surfN = cr / cLen;
						if (dot(surfN, rDir) > 0.0f) surfN = -surfN;
					}
				}
				float vn = dot(vel, surfN);
				if (vn < 0.0f) {
					impactSpeed = max(impactSpeed, -vn);
					nextPos = hitP + surfN * (pr + 0.008f);
					float3 vt = vel - surfN * vn;
					vel = vt * (1.0f - friction * 0.45f) - surfN * (vn * restitution);
					hitNormal = surfN;
					collided = true;
				}
			}
		}
	}

	// 6. Screen-Space Reversed-Z Depth Buffer Collision (fallback/complement when RayQuery is off)
	if (!collided && (fFlags & (1u << 8u)) != 0u && u3.x != 0u) {
		float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
		float4 clip = mul(vp, float4(nextPos, 1.0f));
		if (clip.w > 0.05f) {
			float3 ndc = clip.xyz / clip.w;
			float2 uv = float2(ndc.x * 0.5f + 0.5f, 0.5f - ndc.y * 0.5f);
			if (all(uv > 0.005f) && all(uv < 0.995f)) {
				int w = max(1, int(fb[12].z));
				int h = max(1, int(fb[12].w));
				int2 px = clamp(int2(uv * float2(w, h)), int2(1, 1), int2(w - 2, h - 2));
				Texture2D<float> depthTex = ResourceDescriptorHeap[u3.x];
				float sDepth = depthTex.Load(int3(px, 0));
				bool reversedZ = (u7.y & 1u) != 0u;
				bool hasSurf = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
				if (hasSurf) {
					float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
					float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
					float3 surfW = ReconstructWorldPosFromDepth(uv, sDepth, invVp);
					float surfVz = -mul(viewMat, float4(surfW, 1.0f)).z;
					float partVz = -mul(viewMat, float4(nextPos, 1.0f)).z;
					float depthPen = partVz - surfVz;
					float thickness = max(fb[25].y, 0.25f);
					if (depthPen > 0.0f && depthPen < thickness) {
						float3 surfN = float3(0.0f, 1.0f, 0.0f);
						if ((u7.y & 2u) != 0u && u3.y != 0u) {
							Texture2D<float4> gNormTex = ResourceDescriptorHeap[u3.y];
							surfN = DecodeOctNormal(gNormTex.Load(int3(px, 0)).xy);
						} else {
							float dR = depthTex.Load(int3(px + int2(1, 0), 0));
							float dU = depthTex.Load(int3(px + int2(0, -1), 0));
							float2 invRes = 1.0f / float2(w, h);
							float3 pR = ReconstructWorldPosFromDepth(uv + float2(invRes.x, 0.0f), dR, invVp);
							float3 pU = ReconstructWorldPosFromDepth(uv + float2(0.0f, -invRes.y), dU, invVp);
							float3 cr = cross(pR - surfW, pU - surfW);
							float cLen = length(cr);
							if (cLen > 1e-6f) surfN = cr / cLen;
							float3 toCam = normalize(ReconstructWorldPosFromDepth(float2(0.5f, 0.5f), reversedZ ? 1.0f : 0.0f, invVp) - surfW);
							if (dot(surfN, toCam) < 0.0f) surfN = -surfN;
						}
						float vn = dot(vel, surfN);
						if (vn < 0.0f) {
							impactSpeed = max(impactSpeed, -vn);
							nextPos = surfW + surfN * max(p.geomParams.x * 0.35f, 0.025f);
							float3 vt = vel - surfN * vn;
							vel = vt * (1.0f - friction * 0.5f) - surfN * (vn * restitution);
							hitNormal = surfN;
							collided = true;
						}
					}
				}
			}
		}
	}

	// 7. GPU EventBus Publishing (Collision / Location)
	if (collided) {
		float minEvSpd = max(fb[33].y, 0.5f);
		if ((fFlags & (1u << 14u)) != 0u && impactSpeed >= minEvSpd && aux.meta.y < 1.5f) {
			PublishParticleEvent(nextPos, 1u, vel, p.geomParams.x, hitNormal);
		}
		aux.meta.y += 1.0f;
	} else if ((fFlags & (1u << 16u)) != 0u) {
		uint div = max(u10.z, 8u);
		if (((pIdx + u2.y) % div) == 0u) {
			float3 dir = length(vel) > 1e-4f ? normalize(vel) : float3(0.0f, 1.0f, 0.0f);
			PublishParticleEvent(nextPos, 3u, vel, p.geomParams.x, dir);
		}
	}

	if (collided && (fFlags & (1u << 11u)) != 0u) {
		p.velLife.w = 0.0f;
		particles[pIdx] = p;
		uint deadSlot;
		InterlockedAdd(counter[0], 1u, deadSlot);
		if (deadSlot < u1.w) {
			RWStructuredBuffer<uint> deadList = ResourceDescriptorHeap[u0.z];
			deadList[deadSlot] = pIdx;
		}
		return;
	}

	p.posAge.xyz = nextPos;
	p.velLife.xyz = vel;
	p.geomParams.y += p.geomParams.z * dt;
	particles[pIdx] = p;

	if (hasAux) {
		aux.prevPosDrag.xyz = prevPos;
		RWStructuredBuffer<GpuParticleAux> auxBuf = ResourceDescriptorHeap[u8.x];
		auxBuf[pIdx] = aux;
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

/**
 * Single-thread finish kernel committing `aliveCountNext -> aliveCountCurrent` and
 * building both direct Mesh Shader args (offset 32) and full-indirect Cull args (offset 48).
 * @type {string}
 */
export const PARTICLE_FINISH_UPDATE_HLSL = `${PARTICLE_SOLVER_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u1.y];
	RWStructuredBuffer<uint> args = ResourceDescriptorHeap[u1.z];

	uint aliveNext = min(counter[2], u1.w);
	counter[1] = aliveNext;

	// Byte offset 32: direct unsorted 16-particles-per-workgroup Mesh Shader dispatch args
	args[8] = (aliveNext + 15u) / 16u;
	args[9] = 1u;
	args[10] = 1u;
	args[11] = 0u;

	// Byte offset 48: full-indirect 64-particles-per-workgroup Cull / BuildSortKeys dispatch args
	args[12] = (aliveNext + 63u) / 64u;
	args[13] = 1u;
	args[14] = 1u;
	args[15] = 0u;
}
`;
