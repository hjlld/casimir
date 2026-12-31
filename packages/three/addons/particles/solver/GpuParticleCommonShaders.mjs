/**
 * HLSL SM 6.6 Bindless Compute Shaders for `GpuParticleSolver` (Niagara-Grade).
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

/**
 * Shared HLSL structs and helpers for GpuParticleSolver shaders.
 * @type {string}
 */
export const PARTICLE_SOLVER_COMMON = `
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
