/**
 * HLSL SM 6.6 Bindless Compute + Vertex + Pixel Shaders for `GpuParticleMeshPass`.
 *
 * Renders 3D PBR instanced mesh particles (rocks, molten slag, shrapnel, splinters, shells)
 * driven directly by `GpuParticleSolver` pools:
 * - Full-indirect compute frustum culling (`ExecuteIndirect` offset 48 -> 20-byte `D3D12_DRAW_INDEXED_ARGUMENTS`)
 * - Single `executeIndirectDrawIndexed({ drawId: false, argsStride: 20 })` per mesh source
 * - Full `casimirEvaluatePbrSurface` radiometric parity with live Casimir lights + IBL + Hemisphere
 * - CCW front-face winding + Reversed-Z depth test/write + opportunistic `gBuffer.motionVectors` UAV write (`[earlydepthstencil]`)
 */

import { PBR_COMMON_BRDF_HLSL, PBR_COMMON_ENV_HLSL } from '../../../src/renderer/PbrCommonHlsl.mjs';

const MESH_PARTICLE_COMMON = `
#define PI 3.14159265359f

SamplerState CasimirLinearWrapSampler : register(s0);
SamplerState g_LinearClamp : register(s1);

struct GpuParticle {
	float4 posAge;
	float4 velLife;
	float4 geomParams;
	float4 colorTint;
};

struct GpuParticleAux {
	float4 prevPosDrag;
	float4 meta;
};

struct MeshParticleVert {
	float4 posU;  // xyz = local position, w = uv.x
	float4 normV; // xyz = local normal, w = uv.y
};

struct LightData {
	float4 positionRange;
	float4 directionIntensity;
	float4 colorType;
	float4 spot;
};

cbuffer MeshParticleRootConstants : register(b0) {
	uint4 u0; // frameBufSrv, particleBufSrv, aliveListSrv, counterBufSrv
	uint4 u1; // auxBufSrv, visibleIdsUavOrSrv, drawArgsUav, maxInstances
	uint4 u2; // vertexBufSrv, indexCount, albedoTexSrv, motionVecUav
	uint4 u3; // lightsBufSrv, lightCount, envMapIdx, flags (bit0=envIsCube, bit1=alignVel, bit2=hasAux, bit3=hasAlbedo)
	uint4 u4; // frameFloat4Offset, renderW, renderH, _
};

// FrameBuf layout per source slot (20 float4s = 320 bytes):
// [0..3]   viewProj (col-major, jittered)
// [4..7]   unjitteredViewProj (col-major)
// [8..11]  prevUnjitteredViewProj (col-major)
// [12..15] viewMatrix (col-major)
// [16]     camPos.xyz, nearPlane
// [17]     ambientColor.rgb, envIntensity
// [18]     baseColor.rgb, meshScale
// [19]     emissiveColor.rgb, roughness
// [20]     metalness, dt, emissiveCooling, _

float3x3 AxisAngleMat(float3 axis, float angle) {
	float s = sin(angle);
	float c = cos(angle);
	float t = 1.0f - c;
	float x = axis.x, y = axis.y, z = axis.z;
	return float3x3(
		t * x * x + c,     t * x * y - s * z, t * x * z + s * y,
		t * x * y + s * z, t * y * y + c,     t * y * z - s * x,
		t * x * z - s * y, t * y * z + s * x, t * z * z + c
	);
}

float3 TumbleAxisFromSeed(float seed01) {
	float a = seed01 * 6.2831853f;
	float z = frac(seed01 * 17.31f) * 2.0f - 1.0f;
	float r = sqrt(max(0.01f, 1.0f - z * z));
	return normalize(float3(r * cos(a), z, r * sin(a)));
}

float3x3 BuildParticleBasis(float3 vel, float rotAngle, float seed01, bool alignVel) {
	if (alignVel) {
		float vLen = length(vel);
		if (vLen > 0.15f) {
			float3 fwd = vel / vLen;
			float3 upRef = (abs(fwd.y) < 0.95f) ? float3(0.0f, 1.0f, 0.0f) : float3(1.0f, 0.0f, 0.0f);
			float3 right = normalize(cross(upRef, fwd));
			float3 up = cross(fwd, right);
			float3x3 alignM = float3x3(
				right.x, up.x, fwd.x,
				right.y, up.y, fwd.y,
				right.z, up.z, fwd.z
			);
			return mul(alignM, AxisAngleMat(float3(0.0f, 0.0f, 1.0f), rotAngle));
		}
	}
	float3 axis = TumbleAxisFromSeed(seed01);
	return AxisAngleMat(axis, rotAngle);
}
`;

/**
 * Resets 20-byte `D3D12_DRAW_INDEXED_ARGUMENTS` (`[indexCount, 0, 0, 0, 0]`) before culling.
 * @type {string}
 */
export const MESH_PARTICLE_CLEAR_ARGS_HLSL = `${MESH_PARTICLE_COMMON}

[numthreads(1, 1, 1)]
void CSMain() {
	RWStructuredBuffer<uint> drawArgs = ResourceDescriptorHeap[u1.z];
	drawArgs[0] = u2.y; // IndexCountPerInstance
	drawArgs[1] = 0u;   // InstanceCount (populated by CullCS)
	drawArgs[2] = 0u;   // StartIndexLocation
	drawArgs[3] = 0u;   // BaseVertexLocation
	drawArgs[4] = 0u;   // StartInstanceLocation
}
`;

/**
 * Full-indirect frustum culler (`ExecuteIndirect` using `solver.indirectArgsBuffer` offset 48).
 * Wave-compacts visible particle IDs into `visibleIds` and increments `drawArgs[1]` (`InstanceCount`).
 * @type {string}
 */
export const MESH_PARTICLE_CULL_HLSL = `${MESH_PARTICLE_COMMON}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint tid = dtid.x;
	StructuredBuffer<uint> counterBuf = ResourceDescriptorHeap[u0.w];
	uint activeCount = min(counterBuf[1], u1.w);

	bool visible = false;
	uint pid = 0u;

	if (tid < activeCount) {
		StructuredBuffer<uint> aliveList = ResourceDescriptorHeap[u0.z];
		pid = aliveList[tid];
		StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[u0.y];
		GpuParticle p = pool[pid];
		if (p.velLife.w > 1e-4f && p.posAge.w < p.velLife.w) {
			StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
			uint fo = u4.x;
			float4x4 vp = transpose(float4x4(fb[fo + 0u], fb[fo + 1u], fb[fo + 2u], fb[fo + 3u]));
			float4x4 viewMat = transpose(float4x4(fb[fo + 12u], fb[fo + 13u], fb[fo + 14u], fb[fo + 15u]));
			float viewZ = -mul(viewMat, float4(p.posAge.xyz, 1.0f)).z;
			float nearP = max(fb[fo + 16u].w, 0.05f);
			if (viewZ > nearP * 0.4f) {
				float radius = max(p.geomParams.x * fb[fo + 18u].w, 0.01f);
				float4 clip = mul(vp, float4(p.posAge.xyz, 1.0f));
				float bound = abs(clip.w) + radius * 3.0f + 0.25f;
				if (abs(clip.x) <= bound && abs(clip.y) <= bound) {
					visible = true;
				}
			}
		}
	}

	uint waveCount = WaveActiveCountBits(visible);
	if (waveCount == 0u) return;

	uint waveBase = 0u;
	if (WaveIsFirstLane()) {
		RWStructuredBuffer<uint> drawArgs = ResourceDescriptorHeap[u1.z];
		InterlockedAdd(drawArgs[1], waveCount, waveBase);
	}
	waveBase = WaveReadLaneFirst(waveBase);

	if (visible) {
		uint slot = waveBase + WavePrefixCountBits(true);
		if (slot < u1.w) {
			RWStructuredBuffer<uint> visIds = ResourceDescriptorHeap[u1.y];
			visIds[slot] = pid;
		}
	}
}
`;

/**
 * Vertex Shader (`vs_6_6`): transforms instanced mesh vertices by each particle's position,
 * tumbling 3D orientation, and over-life scale, and emits current + previous clip positions for Motion Vectors.
 * @type {string}
 */
export const MESH_PARTICLE_VS_HLSL = `${MESH_PARTICLE_COMMON}

struct MeshParticleVSOut {
	float4 clipPos : SV_Position;
	float3 worldPos : TEXCOORD0;
	float3 worldNormal : TEXCOORD1;
	float2 uv : TEXCOORD2;
	float4 tintLife : TEXCOORD3;
	float4 currUnjitClip : TEXCOORD4;
	float4 prevUnjitClip : TEXCOORD5;
};

MeshParticleVSOut VSMain(uint vid : SV_VertexID, uint iid : SV_InstanceID) {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint fo = u4.x;
	StructuredBuffer<uint> visIds = ResourceDescriptorHeap[u1.y];
	uint pid = visIds[iid];
	StructuredBuffer<GpuParticle> pool = ResourceDescriptorHeap[u0.y];
	GpuParticle p = pool[pid];

	StructuredBuffer<MeshParticleVert> verts = ResourceDescriptorHeap[u2.x];
	MeshParticleVert v = verts[vid];

	float lifeFrac = saturate(p.posAge.w / max(p.velLife.w, 1e-4f));
	float fadeScale = smoothstep(0.0f, 0.06f, lifeFrac) * smoothstep(1.0f, 0.82f, lifeFrac);
	float meshScale = max(p.geomParams.x * fb[fo + 18u].w * fadeScale, 0.001f);
	bool alignVel = (u3.w & 2u) != 0u;
	float rotNow = p.geomParams.y;
	float dt = max(fb[fo + 20u].y, 0.001f);
	float rotPrev = rotNow - p.geomParams.z * dt;

	float3x3 rotM = BuildParticleBasis(p.velLife.xyz, rotNow, p.geomParams.w, alignVel);
	float3x3 prevRotM = BuildParticleBasis(p.velLife.xyz, rotPrev, p.geomParams.w, alignVel);

	float3 wp = p.posAge.xyz + mul(rotM, v.posU.xyz * meshScale);
	float3 wn = normalize(mul(rotM, v.normV.xyz));

	float3 prevCenter = p.posAge.xyz - p.velLife.xyz * dt;
	if ((u3.w & 4u) != 0u && u1.x != 0u) {
		StructuredBuffer<GpuParticleAux> auxPool = ResourceDescriptorHeap[u1.x];
		prevCenter = auxPool[pid].prevPosDrag.xyz;
	}
	float3 prevWp = prevCenter + mul(prevRotM, v.posU.xyz * meshScale);

	float4x4 vp = transpose(float4x4(fb[fo + 0u], fb[fo + 1u], fb[fo + 2u], fb[fo + 3u]));
	float4x4 uvp = transpose(float4x4(fb[fo + 4u], fb[fo + 5u], fb[fo + 6u], fb[fo + 7u]));
	float4x4 puvp = transpose(float4x4(fb[fo + 8u], fb[fo + 9u], fb[fo + 10u], fb[fo + 11u]));

	MeshParticleVSOut o;
	o.clipPos = mul(vp, float4(wp, 1.0f));
	o.worldPos = wp;
	o.worldNormal = wn;
	o.uv = float2(v.posU.w, v.normV.w);
	o.tintLife = float4(p.colorTint.rgb, lifeFrac);
	o.currUnjitClip = mul(uvp, float4(wp, 1.0f));
	o.prevUnjitClip = mul(puvp, float4(prevWp, 1.0f));
	return o;
}
`;

/**
 * Pixel Shader (`ps_6_6`): full Casimir PBR shading (`casimirEvaluatePbrSurface`) with cooling emissive glow
 * and opportunistic `[earlydepthstencil]` screen-space Motion Vector output when `gBuffer.motionVectors` exists.
 * @type {string}
 */
export const MESH_PARTICLE_PS_HLSL = `${MESH_PARTICLE_COMMON}
${PBR_COMMON_ENV_HLSL}
${PBR_COMMON_BRDF_HLSL}

struct MeshParticleVSOut {
	float4 clipPos : SV_Position;
	float3 worldPos : TEXCOORD0;
	float3 worldNormal : TEXCOORD1;
	float2 uv : TEXCOORD2;
	float4 tintLife : TEXCOORD3;
	float4 currUnjitClip : TEXCOORD4;
	float4 prevUnjitClip : TEXCOORD5;
};

[earlydepthstencil]
float4 PSMain(MeshParticleVSOut inp) : SV_Target0 {
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u0.x];
	uint fo = u4.x;

	float3 albedo = fb[fo + 18u].rgb * inp.tintLife.rgb;
	if ((u3.w & 8u) != 0u && u2.z != 0u) {
		Texture2D<float4> albTex = ResourceDescriptorHeap[NonUniformResourceIndex(u2.z)];
		albedo *= albTex.Sample(CasimirLinearWrapSampler, inp.uv).rgb;
	}

	float roughness = clamp(fb[fo + 19u].w, 0.08f, 1.0f);
	float metalness = saturate(fb[fo + 20u].x);
	float coolPow = max(fb[fo + 20u].z, 0.0f);
	float heat = (coolPow > 0.01f) ? pow(saturate(1.0f - inp.tintLife.w), coolPow) : 1.0f;
	float3 emission = fb[fo + 19u].rgb * heat;
	float3 n = normalize(inp.worldNormal);

	float3 lit = casimirEvaluatePbrSurface(
		inp.worldPos,
		fb[fo + 16u].xyz,
		albedo,
		roughness,
		metalness,
		emission,
		n,
		fb[fo + 17u].rgb,
		u3.z,
		u3.w & 1u,
		fb[fo + 17u].w,
		u3.x,
		u3.y
	);

	// Opportunistic Motion Vector write (only when full G-Buffer / DLSS / FSR already allocated gBuffer.motionVectors)
	if (u2.w != 0u) {
		uint2 px = uint2(inp.clipPos.xy);
		if (px.x < u4.y && px.y < u4.z) {
			float2 currNdc = inp.currUnjitClip.xy / max(abs(inp.currUnjitClip.w), 1e-6f);
			float2 prevNdc = inp.prevUnjitClip.xy / max(abs(inp.prevUnjitClip.w), 1e-6f);
			float2 currUv = float2(currNdc.x * 0.5f + 0.5f, 0.5f - currNdc.y * 0.5f);
			float2 prevUv = float2(prevNdc.x * 0.5f + 0.5f, 0.5f - prevNdc.y * 0.5f);
			RWTexture2D<float2> mvOut = ResourceDescriptorHeap[u2.w];
			mvOut[px] = prevUv - currUv;
		}
	}

	return float4(lit, 1.0f);
}
`;
