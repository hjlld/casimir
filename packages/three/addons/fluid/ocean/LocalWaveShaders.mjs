/**
 * HLSL SM 6.6 Bindless compute shaders for finite-domain interactive Local Waves (boat wakes, ripples, splashes).
 * Inspired by NVIDIA WaveWorks 2.2 LocalWaves (MIT License) with scrolling domain + sponge PML damping.
 */

/**
 * HLSL SM 6.6 shader source for local waves step.
 * @type {string}
 */
export const LOCAL_WAVES_STEP_HLSL = `
// Interactive 2D Local Waves height + velocity potential PDE solver (Casimir Bindless SM 6.6)
// Reference: NVIDIA WaveWorks 2.2 LocalWaves (MIT License)
SamplerState g_LinearClamp : register(s1);

cbuffer LocalWaveConstants : register(b0) {
	uint4 u0; // res, prevStateSrv, nextStateUav, disturbanceSrv
	uint4 u1; // disturbanceCount, gradOutUav, _, _
	uint4 u2; // dt, waveSpeed, damping, domainSize
	uint4 u3; // shiftTexelsX, shiftTexelsZ, originX, originZ
	uint4 u4; // foamGen, foamDecay, _, _
};

[numthreads(16, 16, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint res = u0.x;
	if (dtid.x >= res || dtid.y >= res) return;

	Texture2D<float4> prevTex = ResourceDescriptorHeap[u0.y];
	RWTexture2D<float4> nextTex = ResourceDescriptorHeap[u0.z];
	StructuredBuffer<float4> disturbances = ResourceDescriptorHeap[u0.w];

	uint distCount = u1.x;
	float dt = asfloat(u2.x);
	float c = asfloat(u2.y);
	float damping = asfloat(u2.z);
	float domainSize = asfloat(u2.w);
	float shiftX = asfloat(u3.x);
	float shiftZ = asfloat(u3.y);
	float originX = asfloat(u3.z);
	float originZ = asfloat(u3.w);
	float foamGen = asfloat(u4.x);
	float foamDecay = asfloat(u4.y);

	float invRes = 1.0f / float(res);
	float dx = domainSize * invRes;
	float2 uv = (float2(dtid.xy) + 0.5f + float2(shiftX, shiftZ)) * invRes;

	float4 state = float4(0.0f, 0.0f, 0.0f, 0.0f);
	float hL = 0.0f, hR = 0.0f, hB = 0.0f, hF = 0.0f;
	if (all(uv > 0.002f) && all(uv < 0.998f)) {
		state = prevTex.SampleLevel(g_LinearClamp, uv, 0.0f);
		hL = prevTex.SampleLevel(g_LinearClamp, uv - float2(invRes, 0.0f), 0.0f).x;
		hR = prevTex.SampleLevel(g_LinearClamp, uv + float2(invRes, 0.0f), 0.0f).x;
		hB = prevTex.SampleLevel(g_LinearClamp, uv - float2(0.0f, invRes), 0.0f).x;
		hF = prevTex.SampleLevel(g_LinearClamp, uv + float2(0.0f, invRes), 0.0f).x;
	}

	float h = state.x;
	float v = state.y;
	float foam = state.w;

	// 2D wave equation with CFL-clamped speed: dv/dt = c^2 * laplacian(h)
	float lap = (hL + hR + hB + hF - 4.0f * h) / max(dx * dx, 1e-4f);
	float maxC = 0.45f * dx / max(dt, 1e-4f);
	float cEff = min(c, maxC);
	v += (cEff * cEff * lap) * dt;

	// Sponge PML absorbing border so wakes exit cleanly without box reflections
	float2 borderDist = min(uv, 1.0f - uv);
	float edgeFade = smoothstep(0.0f, 0.08f, min(borderDist.x, borderDist.y));
	float dampFactor = exp(-damping * dt) * lerp(0.82f, 1.0f, edgeFade);
	v *= dampFactor;
	h = (h + v * dt) * lerp(0.88f, 1.0f, edgeFade);

	// Inject active disturbances (boat wakes, raindrops, Jolt splash impulses)
	float2 worldXZ = float2(originX, originZ) + ((float2(dtid.xy) + 0.5f) * invRes - 0.5f) * domainSize;
	[loop]
	for (uint i = 0u; i < distCount; ++i) {
		// 2 float4 records per disturbance: [x, z, radius, strength], [vx, vz, 0, 0]
		float4 d0 = disturbances[i * 2u + 0u];
		float4 d1 = disturbances[i * 2u + 1u];
		float2 delta = worldXZ - d0.xy;
		float r = max(d0.z, dx * 1.5f);
		float dist2 = dot(delta, delta);
		if (dist2 < r * r * 4.0f) {
			float gauss = exp(-dist2 / max(r * r * 0.5f, 1e-4f));
			// Dipole wake impulse aligned with motion vector + radial splash
			float2 vel = d1.xy;
			float speed = length(vel);
			float dipole = speed > 0.05f ? dot(normalize(vel), delta / max(r, 1e-4f)) : 0.0f;
			float impulse = d0.w * gauss * (1.0f + 0.65f * dipole);
			v -= impulse * 3.2f * dt;
			h += impulse * 0.12f * dt;
			foam = min(1.0f, foam + abs(d0.w) * gauss * foamGen * dt);
		}
	}

	foam = clamp(foam * exp(-foamDecay * dt) + max(0.0f, abs(v) - 0.45f) * foamGen * 0.35f * dt, 0.0f, 1.0f);
	h = clamp(h, -4.0f, 4.0f);
	v = clamp(v, -16.0f, 16.0f);
	nextTex[dtid.xy] = float4(h, v, 0.0f, foam);
}
`;

/**
 * HLSL SM 6.6 shader source for local waves gradients.
 * @type {string}
 */
export const LOCAL_WAVES_GRADIENTS_HLSL = `
// Converts LocalWaves height/foam state into (gradX, gradZ, JacobianApprox, foam) matching OceanFftSolver format.
cbuffer LocalGradConstants : register(b0) {
	uint4 u0; // res, stateSrv, gradUav, _
	uint4 u1; // domainSize, _, _, _
};

[numthreads(16, 16, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint res = u0.x;
	if (dtid.x >= res || dtid.y >= res) return;

	Texture2D<float4> stateTex = ResourceDescriptorHeap[u0.y];
	RWTexture2D<float4> gradOut = ResourceDescriptorHeap[u0.z];
	float domainSize = asfloat(u1.x);
	float invTwoDx = float(res) / max(2.0f * domainSize, 1e-3f);

	int2 p = int2(dtid.xy);
	int maxP = int(res) - 1;
	float hL = stateTex.Load(int3(max(0, p.x - 1), p.y, 0)).x;
	float hR = stateTex.Load(int3(min(maxP, p.x + 1), p.y, 0)).x;
	float hB = stateTex.Load(int3(p.x, max(0, p.y - 1), 0)).x;
	float hF = stateTex.Load(int3(p.x, min(maxP, p.y + 1), 0)).x;
	float4 c = stateTex.Load(int3(p, 0));

	float gx = -(hR - hL) * invTwoDx;
	float gz = -(hF - hB) * invTwoDx;
	float curv = (hL + hR + hB + hF - 4.0f * c.x) * invTwoDx;
	float jacApprox = clamp(1.0f - max(0.0f, -curv) * 0.4f, 0.0f, 2.0f);
	gradOut[dtid.xy] = float4(gx, gz, jacApprox, c.w);
}
`;
