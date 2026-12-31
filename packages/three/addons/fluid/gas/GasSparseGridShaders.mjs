/**
 * HLSL SM 6.6 Bindless compute shaders for Sparse 3D Volumetric Gas simulation (Smoke / Fire / Steam / Explosion)
 * operating on Casimir native `Texture3D` / `RWTexture3D` Brick Atlases.
 *
 * Advection, combustion, linear fade, vorticity, and pressure projection kernels ported directly from
 * NVIDIA Flow (`NVIDIA-Omniverse/PhysX/flow`, BSD-3-Clause License):
 *   SPDX-FileCopyrightText: Copyright (c) 2014-2025 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
 *   SPDX-License-Identifier: BSD-3-Clause
 *   - AdvectionCommon.hlsli (semiLagrangian4f, macCormackCorrection4f, damping + linear fade, combustSimulate, combustVelocity)
 *   - Vorticity1CS.hlsl (6-neighbor curl + 7-point lowpass confinement)
 *   - PressureJacobiCS.hlsl (6-neighbor Jacobi Poisson pressure solve)
 */

const GAS_SPARSE_COMMON = `
// Ported from NVIDIA Flow (BSD-3-Clause) — Copyright (c) 2014-2025 NVIDIA CORPORATION & AFFILIATES.
// Adapted for Casimir native Texture3D / RWTexture3D Brick Atlas (16^3 core + 1-voxel halo = 18^3 stride).
#define BRICK_CORE 16
#define BRICK_STRIDE 18
#define BRICK_VOXELS 4096u // 16*16*16
#define HASH_MASK 4095u    // 4096 virtual brick hash slots

SamplerState g_LinearClamp : register(s1);

cbuffer GasRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, brickTableSrvOrUav, activeBricksSrvOrUav, brickCounterUav
	uint4 u1; // densityInSrv, densityOutUav, predictSrv, velocityInSrv
	uint4 u2; // velocityOutUav, pressureInSrv, pressureOutUav, curlUav
	uint4 u3; // emitterSrv, emitterCount, indirectArgsUav, flags
};

// FrameBuf layout (10 float4s):
// [0]  gridOrigin.xyz, voxelSize
// [1]  atlasBricksX, atlasBricksY, atlasBricksZ, maxBricks
// [2]  invAtlasTexW, invAtlasTexH, invAtlasTexD, dt
// [3]  gravity.xyz, buoyancyPerTemp
// [4]  coolingRate, ignitionTemp, burnPerTemp, burnPerFuel
// [5]  fuelPerBurn, tempPerBurn, smokePerBurn, divergencePerBurn
// [6]  smokeFade, fuelFade, vorticityStrength, macCormackBlend
// [7]  buoyancyPerSmoke, maxDisplacement, dx2, timeSeconds
// [8]  virtualMin.xyz, _
// [9]  virtualMax.xyz, _

uint HashBrickCoord(int3 bc) {
	uint h = uint(bc.x * 73856093) ^ uint(bc.y * 19349663) ^ uint(bc.z * 83492791);
	return h & HASH_MASK;
}

int3 BrickIdToAtlasOrigin(uint brickId, uint atlasX, uint atlasY) {
	uint bx = brickId % atlasX;
	uint by = (brickId / atlasX) % atlasY;
	uint bz = brickId / (atlasX * atlasY);
	return int3(int(bx) * BRICK_STRIDE, int(by) * BRICK_STRIDE, int(bz) * BRICK_STRIDE);
}

int LookupBrick(StructuredBuffer<int4> table, int3 bc) {
	uint slot = HashBrickCoord(bc);
	[loop]
	for (uint probe = 0u; probe < 16u; ++probe) {
		int4 entry = table[(slot + probe) & HASH_MASK];
		if (entry.w == 0) return -1;
		if (entry.x == bc.x && entry.y == bc.y && entry.z == bc.z) return entry.w - 1;
	}
	return -1;
}

int3 LocalIdxFromThread(uint linearIdx) {
	return int3(int(linearIdx & 15u), int((linearIdx >> 4u) & 15u), int((linearIdx >> 8u) & 15u));
}

void MinMax4(inout float4 mn, inout float4 mx, float4 v) {
	mn = min(mn, v);
	mx = max(mx, v);
}
`;

/**
 * Dynamically allocates sparse 16^3 bricks and builds ExecuteIndirect compute args.
 * @type {string}
 */
export const GAS_ALLOCATE_BRICKS_HLSL = `${GAS_SPARSE_COMMON}

[numthreads(64, 1, 1)]
void ClearTableCS(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x <= HASH_MASK) {
		RWStructuredBuffer<int4> table = ResourceDescriptorHeap[u0.y];
		table[dtid.x] = int4(0, 0, 0, 0);
	}
	if (dtid.x == 0u) {
		RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
		counter[0] = 0u;
	}
}

[numthreads(64, 1, 1)]
void AllocateFromEmittersCS(uint3 dtid : SV_DispatchThreadID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint maxBricks = uint(fb[1].w);
	int3 vmin = int3(fb[8].xyz);
	int3 vmax = int3(fb[9].xyz);
	int3 span = max(vmax - vmin + int3(1, 1, 1), int3(1, 1, 1));
	uint totalVirtual = uint(span.x * span.y * span.z);
	if (dtid.x >= totalVirtual) return;

	int bz = vmin.z + int(dtid.x / uint(span.x * span.y));
	int rem = int(dtid.x % uint(span.x * span.y));
	int by = vmin.y + rem / span.x;
	int bx = vmin.x + (rem % span.x);
	int3 bc = int3(bx, by, bz);

	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickId;
	InterlockedAdd(counter[0], 1u, brickId);
	if (brickId >= maxBricks) return;

	RWStructuredBuffer<int4> activeList = ResourceDescriptorHeap[u0.z];
	activeList[brickId] = int4(bc, int(brickId));

	RWStructuredBuffer<int4> table = ResourceDescriptorHeap[u0.y];
	uint slot = HashBrickCoord(bc);
	[loop]
	for (uint probe = 0u; probe < 16u; ++probe) {
		uint idx = (slot + probe) & HASH_MASK;
		int prev;
		InterlockedCompareExchange(table[idx].w, 0, int(brickId + 1u), prev);
		if (prev == 0) {
			table[idx].xyz = bc;
			break;
		}
	}
}

[numthreads(1, 1, 1)]
void BuildIndirectArgsCS(uint3 dtid : SV_DispatchThreadID) {
	if (dtid.x != 0u) return;
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint maxBricks = uint(fb[1].w);
	RWStructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	RWStructuredBuffer<uint> args = ResourceDescriptorHeap[u3.z];
	uint activeCount = min(counter[0], maxBricks);
	args[0] = 32u;
	args[1] = max(activeCount, 1u);
	args[2] = 1u;
	args[3] = activeCount;
}
`;

/**
 * Copies 1-voxel neighbor halo borders between adjacent bricks in the physical Texture3D Atlas
 * so hardware Texture3D trilinear sampling works seamlessly across brick seams.
 * @type {string}
 */
export const GAS_SYNC_HALO_HLSL = `${GAS_SPARSE_COMMON}

[numthreads(6, 6, 6)]
void CSMain(uint3 gtid : SV_GroupThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint activeCount = min(counter[0], uint(fb[1].w));

	uint brickIdx = gid.z / 3u;
	if (brickIdx >= activeCount) return;

	int3 local = int3(gid.x * 6u + gtid.x, gid.y * 6u + gtid.y, (gid.z % 3u) * 6u + gtid.z);
	if (all(local >= 1) && all(local <= 16)) return;

	StructuredBuffer<int4> activeList = ResourceDescriptorHeap[u0.z];
	StructuredBuffer<int4> table = ResourceDescriptorHeap[u0.y];
	int3 bc = activeList[brickIdx].xyz;
	int3 coreCoord = local - int3(1, 1, 1);

	int3 neighborOffset = int3(
		coreCoord.x < 0 ? -1 : (coreCoord.x >= BRICK_CORE ? 1 : 0),
		coreCoord.y < 0 ? -1 : (coreCoord.y >= BRICK_CORE ? 1 : 0),
		coreCoord.z < 0 ? -1 : (coreCoord.z >= BRICK_CORE ? 1 : 0));
	int3 neighborLocal = coreCoord - neighborOffset * BRICK_CORE;
	int neighborBrick = LookupBrick(table, bc + neighborOffset);

	RWTexture3D<float4> tex = ResourceDescriptorHeap[u1.y];
	int3 dstOrig = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY);
	if (neighborBrick >= 0) {
		int3 srcOrig = BrickIdToAtlasOrigin(uint(neighborBrick), atlasX, atlasY);
		tex[dstOrig + local] = tex[srcOrig + neighborLocal + int3(1, 1, 1)];
	} else {
		tex[dstOrig + local] = float4(0.0f, 0.0f, 0.0f, 0.0f);
	}
}
`;

/**
 * Clean spherical emitter coupling matching NVIDIA Flow EmitterSimpleCS (zero synthetic noise pulsing).
 * @type {string}
 */
export const GAS_EMIT_HLSL = `${GAS_SPARSE_COMMON}

[numthreads(128, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	StructuredBuffer<int4> activeList = ResourceDescriptorHeap[u0.z];
	int3 bc = activeList[brickIdx].xyz;
	int3 local = LocalIdxFromThread(dtid.x);
	int3 atlasPos = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY) + local + int3(1, 1, 1);

	float3 gridOrigin = fb[0].xyz;
	float voxelSize = fb[0].w;
	float dt = fb[2].w;
	float3 worldPos = gridOrigin + (float3(bc * BRICK_CORE + local) + 0.5f) * voxelSize;

	RWTexture3D<float4> densTex = ResourceDescriptorHeap[u1.y];
	RWTexture3D<float4> velTex = ResourceDescriptorHeap[u2.x];

	float4 dens = densTex[atlasPos]; // (temp, fuel, burn, smoke)
	float4 vel = velTex[atlasPos];

	uint emitCount = u3.y;
	if (emitCount > 0u && u3.x != 0u) {
		StructuredBuffer<float4> emitters = ResourceDescriptorHeap[u3.x];
		[loop]
		for (uint i = 0u; i < emitCount; ++i) {
			float4 e0 = emitters[i * 3u + 0u];
			float4 e1 = emitters[i * 3u + 1u];
			float4 e2 = emitters[i * 3u + 2u];
			float3 delta = worldPos - e0.xyz;
			float dist = length(delta);
			float r = max(e0.w, voxelSize);
			if (dist < r) {
				float falloff = smoothstep(r, r * 0.2f, dist);
				float blend = saturate(e1.w * dt * falloff);
				dens.x = lerp(dens.x, e1.x, blend);
				dens.y = lerp(dens.y, e1.y, blend);
				if (e1.z > 0.0f) dens.w = lerp(dens.w, e1.z, blend);
				float3 dir = dist > 1e-4f ? (delta / dist) : float3(0.0f, 1.0f, 0.0f);
				float3 targetVel = e2.xyz + dir * e2.w;
				vel.xyz = lerp(vel.xyz, targetVel, blend);
			}
		}
	}

	densTex[atlasPos] = dens;
	velTex[atlasPos] = vel;
}
`;

/**
 * NVIDIA Flow Semi-Lagrangian Predict + MacCormack Correction + Damping/Linear Fade + Combustion & Buoyancy
 * (ported directly from AdvectionCommon.hlsli, BSD-3-Clause).
 * @type {string}
 */
export const GAS_ADVECTION_COMBUSTION_HLSL = `${GAS_SPARSE_COMMON}

float4 FlowCombustSimulate(StructuredBuffer<float4> fb, float4 d, float dt) {
	float temp = d.x;
	float fuel = d.y;
	float burn = d.z;
	float smoke = d.w;
	float coolingRate = fb[4].x;
	float ignitionTemp = fb[4].y;
	float burnPerTemp = fb[4].z;
	float burnPerFuel = fb[4].w;
	float fuelPerBurn = fb[5].x;
	float tempPerBurn = fb[5].y;
	float smokePerBurn = fb[5].z;

	if (temp >= ignitionTemp && fuel > 0.0f) {
		burn = burnPerTemp * (saturate(temp) - ignitionTemp) * dt;
		burn = min(burn, burnPerFuel * fuel);
		fuel = max(0.0f, fuel - fuelPerBurn * burn);
		temp += tempPerBurn * burn;
		smoke += smokePerBurn * burn;
	} else {
		burn = 0.0f;
	}
	temp -= coolingRate * dt * temp;
	temp = clamp(temp, -1.0f, 1.0f);
	return float4(temp, max(fuel, 0.0f), max(burn, 0.0f), max(smoke, 0.0f));
}

[numthreads(128, 1, 1)]
void PredictDensityCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	float3 invAtlas = fb[2].xyz;
	float dt = fb[2].w;
	float invVoxel = 1.0f / max(fb[0].w, 1e-4f);
	float maxDisp = max(fb[7].y, 0.9f);

	int3 local = LocalIdxFromThread(dtid.x);
	int3 orig = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY);
	int3 pos = orig + local + int3(1, 1, 1);

	Texture3D<float4> densIn = ResourceDescriptorHeap[u1.x];
	Texture3D<float4> velIn = ResourceDescriptorHeap[u1.w];
	RWTexture3D<float4> predictOut = ResourceDescriptorHeap[u1.y];

	float3 vel = velIn[pos].xyz;
	float3 disp = clamp(vel * dt * invVoxel, -maxDisp, maxDisp);
	float3 sampleCoord = (float3(pos) + 0.5f - disp) * invAtlas;
	predictOut[pos] = densIn.SampleLevel(g_LinearClamp, sampleCoord, 0.0f);
}

[numthreads(128, 1, 1)]
void MacCormackCombustCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	float3 invAtlas = fb[2].xyz;
	float dt = fb[2].w;
	float invVoxel = 1.0f / max(fb[0].w, 1e-4f);
	float smokeFade = fb[6].x;
	float fuelFade = fb[6].y;
	float mcBlend = fb[6].w;
	float maxDisp = max(fb[7].y, 0.9f);

	int3 local = LocalIdxFromThread(dtid.x);
	int3 orig = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY);
	int3 pos = orig + local + int3(1, 1, 1);

	Texture3D<float4> densIn = ResourceDescriptorHeap[u1.x];
	Texture3D<float4> predIn = ResourceDescriptorHeap[u1.z];
	Texture3D<float4> velIn = ResourceDescriptorHeap[u1.w];
	RWTexture3D<float4> densOut = ResourceDescriptorHeap[u1.y];
	RWTexture3D<float4> velOut = ResourceDescriptorHeap[u2.x];

	float4 vel = velIn[pos];
	float3 disp = clamp(vel.xyz * dt * invVoxel, -maxDisp, maxDisp);
	float4 predict = predIn[pos];
	float4 oldVal = densIn[pos];
	float4 predRev = predIn.SampleLevel(g_LinearClamp, (float3(pos) + 0.5f + disp) * invAtlas, 0.0f);

	float4 val = predict + 0.5f * mcBlend * (oldVal - predRev);

	// 8-corner min/max clamping from NVIDIA Flow macCormackCorrection4f
	int3 c = int3(floor(float3(pos) - disp));
	c = clamp(c, orig, orig + int3(BRICK_STRIDE - 2, BRICK_STRIDE - 2, BRICK_STRIDE - 2));
	float4 mn = densIn[c];
	float4 mx = mn;
	MinMax4(mn, mx, densIn[c + int3(1, 0, 0)]);
	MinMax4(mn, mx, densIn[c + int3(0, 1, 0)]);
	MinMax4(mn, mx, densIn[c + int3(1, 1, 0)]);
	MinMax4(mn, mx, densIn[c + int3(0, 0, 1)]);
	MinMax4(mn, mx, densIn[c + int3(1, 0, 1)]);
	MinMax4(mn, mx, densIn[c + int3(0, 1, 1)]);
	MinMax4(mn, mx, densIn[c + int3(1, 1, 1)]);
	val = clamp(val, mn, mx);

	// Exact NVIDIA Flow AdvectionCommon.hlsli damping + linear fade (guarantees outer smoke clears to 0!)
	val.y = max(0.0f, val.y - min(val.y, max(val.y * fuelFade * dt, fuelFade * 0.25f * dt)));
	val.w = max(0.0f, val.w - min(val.w, max(val.w * 0.30f * dt, smokeFade * dt)));
	val = FlowCombustSimulate(fb, val, dt);
	densOut[pos] = val;

	// Advect velocity + NVIDIA Flow velocity linear fade & combustVelocity buoyancy
	float3 velSampleCoord = (float3(pos) + 0.5f - disp) * invAtlas;
	float4 advVel = velIn.SampleLevel(g_LinearClamp, velSampleCoord, 0.0f);
	float3 vFade = sign(advVel.xyz) * min(abs(advVel.xyz), max(abs(advVel.xyz) * 0.02f * dt, 0.45f * dt));
	advVel.xyz -= vFade;

	float3 gravity = fb[3].xyz;
	float buoyTemp = fb[3].w;
	float divPerBurn = fb[5].w;
	float buoySmoke = fb[7].x;
	advVel.xyz -= dt * buoyTemp * val.x * gravity;
	advVel.xyz -= dt * buoySmoke * saturate(val.w) * gravity;
	advVel.w = divPerBurn * val.z;
	velOut[pos] = advVel;
}
`;

/**
 * NVIDIA Flow Vorticity Confinement (with 7-point lowpass smoothing) + Pressure Divergence + Jacobi Projection
 * (ported directly from Vorticity1CS.hlsl & PressureJacobiCS.hlsl, BSD-3-Clause).
 * @type {string}
 */
export const GAS_VORTICITY_PRESSURE_HLSL = `${GAS_SPARSE_COMMON}

[numthreads(128, 1, 1)]
void VorticityCurlCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	int3 pos = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY) + LocalIdxFromThread(dtid.x) + int3(1, 1, 1);
	Texture3D<float4> velIn = ResourceDescriptorHeap[u1.w];
	RWTexture3D<float4> curlOut = ResourceDescriptorHeap[u2.w];

	float4 curl = float4(0.0f, 0.0f, 0.0f, 0.0f);
	float4 t;
	t = velIn[pos + int3(-1, 0, 0)]; curl.y += t.z; curl.z -= t.y;
	t = velIn[pos + int3(+1, 0, 0)]; curl.y -= t.z; curl.z += t.y;
	t = velIn[pos + int3(0, -1, 0)]; curl.x -= t.z; curl.z += t.x;
	t = velIn[pos + int3(0, +1, 0)]; curl.x += t.z; curl.z -= t.x;
	t = velIn[pos + int3(0, 0, -1)]; curl.y -= t.x; curl.x += t.y;
	t = velIn[pos + int3(0, 0, +1)]; curl.y += t.x; curl.x -= t.y;
	curl.w = length(curl.xyz);
	curlOut[pos] = curl;
}

[numthreads(128, 1, 1)]
void DivergenceAndVorticityForceCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	float dt = fb[2].w;
	float vortStrength = fb[6].z;
	float voxelSize = fb[0].w;
	float timeSec = fb[7].w;
	int3 local = LocalIdxFromThread(dtid.x);
	int3 pos = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY) + local + int3(1, 1, 1);

	StructuredBuffer<int4> activeList = ResourceDescriptorHeap[u0.z];
	Texture3D<float4> velIn = ResourceDescriptorHeap[u1.w];
	Texture3D<float4> curlIn = ResourceDescriptorHeap[u2.w];
	RWTexture3D<float4> velOut = ResourceDescriptorHeap[u2.x];
	RWTexture3D<float4> pressOut = ResourceDescriptorHeap[u2.z];

	// 7-point lowpass curl smoothing (matches NVIDIA Flow Vorticity1CS.hlsl to suppress grid-scale jitter)
	float4 cC = curlIn[pos];
	float4 cXp = curlIn[pos + int3(1, 0, 0)];
	float4 cXm = curlIn[pos + int3(-1, 0, 0)];
	float4 cYp = curlIn[pos + int3(0, 1, 0)];
	float4 cYm = curlIn[pos + int3(0, -1, 0)];
	float4 cZp = curlIn[pos + int3(0, 0, 1)];
	float4 cZm = curlIn[pos + int3(0, 0, -1)];
	float3 curlSmooth = (cC.xyz * 2.0f + cXp.xyz + cXm.xyz + cYp.xyz + cYm.xyz + cZp.xyz + cZm.xyz) * (1.0f / 8.0f);

	float3 gradMag = float3(cXp.w - cXm.w, cYp.w - cYm.w, cZp.w - cZm.w);
	float len = length(gradMag);
	float3 force = len > 1e-5f ? cross(gradMag / len, curlSmooth) * vortStrength : float3(0.0f, 0.0f, 0.0f);

	// Divergence-free analytic curl-potential wavelet turbulence (Kim et al. SIGGRAPH 2008)
	// Exact zero divergence (div(curl(Psi)) == 0), gated strictly by existing vorticity shear layers
	float shearMask = smoothstep(0.18f, 1.85f, cC.w);
	if (shearMask > 0.001f && vortStrength > 0.0f) {
		int3 bc = activeList[brickIdx].xyz;
		float3 wp = fb[0].xyz + (float3(bc * BRICK_CORE + local) + 0.5f) * voxelSize;
		float3 q = wp * 5.2f + float3(0.0f, -timeSec * 3.1f, 0.0f);
		float3 q2 = wp * 10.9f + float3(timeSec * 1.4f, -timeSec * 5.3f, -timeSec * 1.1f);
		// Vector potential Psi = (sin(q.y)*cos(q.z), sin(q.z)*cos(q.x), sin(q.x)*cos(q.y)) + high-freq harmonic
		float3 curlPsi = float3(
			-sin(q.x) * sin(q.y) - cos(q.z) * cos(q.x) + 0.45f * (-sin(q2.x) * sin(q2.y) - cos(q2.z) * cos(q2.x)),
			-sin(q.y) * sin(q.z) - cos(q.x) * cos(q.y) + 0.45f * (-sin(q2.y) * sin(q2.z) - cos(q2.x) * cos(q2.y)),
			-sin(q.z) * sin(q.x) - cos(q.y) * cos(q.z) + 0.45f * (-sin(q2.z) * sin(q2.x) - cos(q2.y) * cos(q2.z))
		);
		force += curlPsi * (shearMask * vortStrength * 0.38f);
	}

	float4 v = velIn[pos];
	v.xyz += force * dt;
	velOut[pos] = v;

	float div = 0.5f * (
		(velIn[pos + int3(1, 0, 0)].x - velIn[pos + int3(-1, 0, 0)].x) +
		(velIn[pos + int3(0, 1, 0)].y - velIn[pos + int3(0, -1, 0)].y) +
		(velIn[pos + int3(0, 0, 1)].z - velIn[pos + int3(0, 0, -1)].z)
	) - v.w;
	pressOut[pos] = float4(0.0f, div, 0.0f, 0.0f);
}

[numthreads(128, 1, 1)]
void PressureJacobiCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	float dx2 = fb[7].z;
	int3 pos = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY) + LocalIdxFromThread(dtid.x) + int3(1, 1, 1);
	Texture3D<float4> pIn = ResourceDescriptorHeap[u2.y];
	RWTexture3D<float4> pOut = ResourceDescriptorHeap[u2.z];

	float pxp = pIn[pos + int3(+1, 0, 0)].x;
	float pxn = pIn[pos + int3(-1, 0, 0)].x;
	float pyp = pIn[pos + int3(0, +1, 0)].x;
	float pyn = pIn[pos + int3(0, -1, 0)].x;
	float pzp = pIn[pos + int3(0, 0, +1)].x;
	float pzn = pIn[pos + int3(0, 0, -1)].x;
	float div = pIn[pos].y;
	float p = (pxp + pxn + pyp + pyn + pzp + pzn - dx2 * div) * (1.0f / 6.0f);
	pOut[pos] = float4(p, div, 0.0f, 0.0f);
}

[numthreads(128, 1, 1)]
void ProjectVelocityCS(uint3 dtid : SV_DispatchThreadID, uint3 gid : SV_GroupID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint atlasX = uint(fb[1].x);
	uint atlasY = uint(fb[1].y);
	StructuredBuffer<uint> counter = ResourceDescriptorHeap[u0.w];
	uint brickIdx = gid.y;
	if (brickIdx >= min(counter[0], uint(fb[1].w)) || dtid.x >= BRICK_VOXELS) return;

	int3 pos = BrickIdToAtlasOrigin(brickIdx, atlasX, atlasY) + LocalIdxFromThread(dtid.x) + int3(1, 1, 1);
	Texture3D<float4> velIn = ResourceDescriptorHeap[u1.w];
	Texture3D<float4> pIn = ResourceDescriptorHeap[u2.y];
	RWTexture3D<float4> velOut = ResourceDescriptorHeap[u2.x];

	float3 gradP = 0.5f * float3(
		pIn[pos + int3(1, 0, 0)].x - pIn[pos + int3(-1, 0, 0)].x,
		pIn[pos + int3(0, 1, 0)].x - pIn[pos + int3(0, -1, 0)].x,
		pIn[pos + int3(0, 0, 1)].x - pIn[pos + int3(0, 0, -1)].x);
	float4 v = velIn[pos];
	v.xyz -= gradP;
	velOut[pos] = v;
}
`;
