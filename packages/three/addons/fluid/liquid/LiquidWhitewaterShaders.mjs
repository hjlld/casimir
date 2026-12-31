/**
 * Native D3D12 Mesh + Pixel Shaders (ms_6_6 / ps_6_6) for rendering Ihmsen et al. (2012)
 * secondary whitewater spray, foam, and entrained bubble particles directly from
 * `PbfLiquidSolver.whitewaterBuffer` (or any developer-supplied whitewater StructuredBuffer).
 */

const WW_COMMON = `
SamplerState g_LinearClamp : register(s1);

cbuffer WwRootConstants : register(b0) {
	uint4 u0; // width, height, maxWhitewater, whitewaterSrv
	uint4 u1; // frameBufSrv, sceneDepthSrv, fluidDepthSrv, flags (bit0=reversedZ)
	uint4 u2; // opacityBits, particleScaleBits, _, _
};

// Shares SsfrLiquidPass FrameBuf layout (24 float4s):
// [0..3] viewProj, [4..7] invViewProj, [8..11] viewMatrix
// [12] camPos.xyz, particleRadius | [13] camRight.xyz, ior | [14] camUp.xyz, roughness
// [17] sunDir.xyz, sunIntensity | [18] sunColor.rgb, refractionStrength
`;

/**
 * Mesh Shader (ms_6_6): emits 16 velocity-stretched micro-spray/bubble billboards per workgroup,
 * culling dead particles (`remainingLife <= 0`) on-chip with zero CPU readback.
 * @type {string}
 */
export const LIQUID_WHITEWATER_MS_HLSL = `${WW_COMMON}

struct WwVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float alpha : TEXCOORD1;
	float viewZ : TEXCOORD2;
};

float Hash11Ww(uint n) {
	n = (n ^ 61u) ^ (n >> 16u);
	n *= 9u;
	n = n ^ (n >> 4u);
	n *= 0x27d4eb2du;
	return float((n ^ (n >> 15u)) & 0xFFFFu) * (1.0f / 65535.0f);
}

[numthreads(16, 1, 1)]
[outputtopology("triangle")]
void MSMain(
	uint gtid : SV_GroupThreadID,
	uint gid : SV_GroupID,
	out vertices WwVertOut verts[64],
	out indices uint3 tris[32]) {

	uint baseP = gid * 16u;
	uint activeCount = (baseP < u0.z) ? min(16u, u0.z - baseP) : 0u;
	SetMeshOutputCounts(activeCount * 4u, activeCount * 2u);
	if (gtid >= activeCount) return;

	uint pid = baseP + gtid;
	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	StructuredBuffer<float4> wwBuf = ResourceDescriptorHeap[u0.w];

	float4 pLife = wwBuf[pid * 2u + 0u];
	float4 vInit = wwBuf[pid * 2u + 1u];
	float lifeFrac = (pLife.w > 0.0f && vInit.w > 1e-4f) ? saturate(pLife.w / vInit.w) : 0.0f;

	uint vBase = gtid * 4u;
	uint tBase = gtid * 2u;
	if (lifeFrac <= 0.01f) {
		[unroll]
		for (uint c = 0u; c < 4u; ++c) {
			WwVertOut vo;
			vo.clipPos = float4(0.0f, 0.0f, -2.0f, 1.0f);
			vo.quadUv = float2(0.0f, 0.0f);
			vo.alpha = 0.0f;
			vo.viewZ = 1e6f;
			verts[vBase + c] = vo;
		}
		tris[tBase + 0u] = uint3(vBase, vBase, vBase);
		tris[tBase + 1u] = uint3(vBase, vBase, vBase);
		return;
	}

	float4x4 vp = transpose(float4x4(fb[0], fb[1], fb[2], fb[3]));
	float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
	float3 camRight = fb[13].xyz;
	float3 camUp = fb[14].xyz;
	float scaleMul = max(asfloat(u2.y), 0.1f);
	float rnd = Hash11Ww(pid);
	float radius = fb[12].w * (0.16f + 0.24f * rnd) * scaleMul * (0.45f + 0.55f * lifeFrac);

	float3 axisU = camRight;
	float3 axisV = camUp;
	float stretchU = 1.0f;
	float stretchV = 1.0f;
	float2 vScreen = float2(dot(vInit.xyz, camRight), dot(vInit.xyz, camUp));
	float vLen = length(vScreen);
	if (vLen > 0.4f) {
		float2 dir = vScreen / vLen;
		axisU = camRight * dir.x + camUp * dir.y;
		axisV = -camRight * dir.y + camUp * dir.x;
		stretchU = 1.0f + min(vLen * 0.18f, 1.8f);
		stretchV = 1.0f / sqrt(stretchU);
	}

	float3 wp = pLife.xyz;
	float vz = max(0.01f, -mul(viewMat, float4(wp, 1.0f)).z);
	float fadeAlpha = sin(lifeFrac * 3.14159265f) * saturate(asfloat(u2.x));

	static const float2 kCorners[4] = {
		float2(-1.0f, -1.0f), float2(1.0f, -1.0f), float2(-1.0f, 1.0f), float2(1.0f, 1.0f),
	};
	[unroll]
	for (uint c = 0u; c < 4u; ++c) {
		float2 uv = kCorners[c];
		float3 cw = wp + (axisU * (uv.x * stretchU) + axisV * (uv.y * stretchV)) * radius;
		WwVertOut vo;
		vo.clipPos = mul(vp, float4(cw, 1.0f));
		vo.quadUv = uv;
		vo.alpha = fadeAlpha;
		vo.viewZ = vz;
		verts[vBase + c] = vo;
	}
	tris[tBase + 0u] = uint3(vBase + 0u, vBase + 1u, vBase + 2u);
	tris[tBase + 1u] = uint3(vBase + 1u, vBase + 3u, vBase + 2u);
}
`;

/**
 * Pixel Shader (ps_6_6): renders delicate Gaussian-softened sunlit spray & foam bubbles
 * occluded cleanly by opaque scene geometry.
 * @type {string}
 */
export const LIQUID_WHITEWATER_PS_HLSL = `${WW_COMMON}

struct WwVertOut {
	float4 clipPos : SV_Position;
	float2 quadUv : TEXCOORD0;
	float alpha : TEXCOORD1;
	float viewZ : TEXCOORD2;
};

float4 PSMain(WwVertOut inp) : SV_Target0 {
	float r2 = dot(inp.quadUv, inp.quadUv);
	if (r2 > 1.0f || inp.alpha <= 0.004f) discard;

	StructuredBuffer<float4> fb = ResourceDescriptorHeap[u1.x];
	Texture2D<float> sceneDepthTex = ResourceDescriptorHeap[u1.y];
	bool reversedZ = (u1.w & 1u) != 0u;
	int2 px = clamp(int2(inp.clipPos.xy), int2(0, 0), int2(int(u0.x) - 1, int(u0.y) - 1));
	float sDepth = sceneDepthTex.Load(int3(px, 0));
	bool hasScene = reversedZ ? (sDepth > 1e-6f) : (sDepth < 0.999999f);
	if (hasScene) {
		float4x4 invVp = transpose(float4x4(fb[4], fb[5], fb[6], fb[7]));
		float4x4 viewMat = transpose(float4x4(fb[8], fb[9], fb[10], fb[11]));
		float2 uv = (float2(px) + 0.5f) / float2(max(1u, u0.x), max(1u, u0.y));
		float4 sw = mul(invVp, float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, sDepth, 1.0f));
		float sceneVz = -mul(viewMat, float4(sw.xyz / max(abs(sw.w), 1e-6f), 1.0f)).z;
		if (inp.viewZ > sceneVz + 0.02f) discard;
	}

	float soft = exp(-r2 * 3.1f) * (1.0f - r2);
	float3 sunCol = fb[18].rgb;
	float3 sprayCol = lerp(float3(0.80f, 0.90f, 0.96f), float3(1.0f, 0.99f, 0.97f) * sunCol, 0.55f) * 1.12f;
	return float4(sprayCol, saturate(soft * inp.alpha * 0.52f));
}
`;
