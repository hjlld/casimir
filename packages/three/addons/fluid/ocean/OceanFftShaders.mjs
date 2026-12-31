/**
 * HLSL SM 6.6 Bindless compute shaders for 4-cascade Dual-JONSWAP Ocean FFT simulation.
 *
 * Ported directly from NVIDIA WaveWorks 2.2 (NVIDIA-RTX/WaveWorks-Library, MIT License):
 *   Copyright (c) 2026, NVIDIA CORPORATION. All rights reserved.
 *   - WindWaves_UpdateH0.cs.hlsl (Dual-JONSWAP + Donelan-Banner directional spectrum)
 *   - WindWaves_FFT.hlsl (3-channel simultaneous groupshared Radix-2 IFFT)
 *   - WindWaves_UpdateHtAndRows.cs.hlsl (Hermitian conjugate evolution + row IFFT, adapted to pure float32 two-part phase folding)
 *   - WindWaves_UpdateColumnsAndWriteDisplacements.cs.hlsl (Column IFFT + checkerboard sign + choppy scale)
 *   - WindWaves_InjectAndBlurFoam.cs.hlsl & WindWaves_BlurFoamAndCalculateGradientsAndMoments.cs.hlsl
 */

const WAVEWORKS_MIT_HEADER = `
// Ported from NVIDIA WaveWorks 2.2 (MIT License) — Copyright (c) NVIDIA CORPORATION.
// Adapted for Casimir Bindless SM 6.6 (ResourceDescriptorHeap) with pure float32 phase folding.
#define PI 3.14159265359f
#define TWO_PI 6.28318530718f
#define GRAV_ACCEL 9.81f
#define SURFACE_TENSION 0.074f
#define WATER_DENSITY 1000.0f

SamplerState g_LinearWrapSampler : register(s0);
SamplerState g_LinearClampSampler : register(s1);

cbuffer FluidConstants : register(b0) {
	uint4 u0; uint4 u1; uint4 u2; uint4 u3;
	uint4 u4; uint4 u5; uint4 u6; uint4 u7;
	uint4 u8; uint4 u9; uint4 u10; uint4 u11;
	uint4 u12; uint4 u13; uint4 u14; uint4 u15;
};
`;

const WAVEWORKS_FFT_3CH_INCLUDE = `
// Exact 3-channel groupshared Radix-2 IFFT ported from NVIDIA WaveWorks WindWaves_FFT.hlsl
groupshared float2 uData[128];
groupshared float2 vData[128];
groupshared float2 wData[128];

void waveworks_fft(inout float2 u[2], inout float2 v[2], inout float2 w[2], uint threadIdx, uint resolution, uint halfRes) {
	bool flag = false;
	float scale = PI * 0.5f;
	if (threadIdx < halfRes) {
		uint i = threadIdx;
		float2 du = u[1]; float2 dv = v[1]; float2 dw = w[1];
		u[1] = u[0] - du; u[0] = u[0] + du;
		v[1] = v[0] - dv; v[0] = v[0] + dv;
		w[1] = w[0] - dw; w[0] = w[0] + dw;
		flag = (threadIdx & 1u) != 0u;
		if (flag) {
			uData[i] = u[0]; vData[i] = v[0]; wData[i] = w[0];
		} else {
			uData[i] = u[1]; vData[i] = v[1]; wData[i] = w[1];
		}
	}
	GroupMemoryBarrierWithGroupSync();

	[unroll(8)]
	for (uint stride = 2u; stride < resolution; stride <<= 1u, scale *= 0.5f) {
		if (threadIdx < halfRes) {
			uint i = threadIdx ^ (stride - 1u);
			uint j = threadIdx & (stride - 1u);
			if (flag) {
				u[0] = uData[i]; v[0] = vData[i]; w[0] = wData[i];
			} else {
				u[1] = uData[i]; v[1] = vData[i]; w[1] = wData[i];
			}
			float s, c;
			sincos(float(j) * scale, s, c);
			float2 du = float2(c * u[1].x - s * u[1].y, s * u[1].x + c * u[1].y);
			float2 dv = float2(c * v[1].x - s * v[1].y, s * v[1].x + c * v[1].y);
			float2 dw = float2(c * w[1].x - s * w[1].y, s * w[1].x + c * w[1].y);
			u[1] = u[0] - du; u[0] = u[0] + du;
			v[1] = v[0] - dv; v[0] = v[0] + dv;
			w[1] = w[0] - dw; w[0] = w[0] + dw;
			flag = (threadIdx & stride) != 0u;
			if (flag) {
				uData[i] = u[0]; vData[i] = v[0]; wData[i] = w[0];
			} else {
				uData[i] = u[1]; vData[i] = v[1]; wData[i] = w[1];
			}
		}
		GroupMemoryBarrierWithGroupSync();
	}
}
`;

/**
 * Dual-JONSWAP + Donelan-Banner directional spectrum initialization (ported from WindWaves_UpdateH0.cs.hlsl).
 * Dispatched with workgroups [1, resolution, 4] (1 CTA per row, z = cascade 0..3).
 * @type {string}
 */
export const OCEAN_UPDATE_H0_HLSL = `${WAVEWORKS_MIT_HEADER}
inline float _sechf(float a) { return 2.0f / (exp(min(a, 40.0f)) + exp(-min(a, 40.0f))); }
inline float _tanhf(float a) { float e = exp(clamp(2.0f * a, -40.0f, 40.0f)); return (e - 1.0f) / (e + 1.0f); }

float EvalJonswap(float kl, float2 k, float omega, float domega_dk, float windSpeed, float windDist,
	float peaking, float windDirX, float windDirY, float windDep, float cutoffLen, float cutoffPow) {
	float v = max(windSpeed, 1e-4f);
	float dist = max(windDist, 100.0f);
	float omega_p = 22.0f * pow(abs((GRAV_ACCEL * GRAV_ACCEL) / (v * dist)), 0.33f);
	float alpha = 0.076f * pow(abs((v * v) / (dist * GRAV_ACCEL)), 0.22f);
	float sigma = omega < omega_p ? 0.07f : 0.09f;
	float rel = (omega - omega_p) / max(sigma * omega_p, 1e-5f);
	float r = exp(-0.5f * rel * rel);

	float j = alpha * GRAV_ACCEL * GRAV_ACCEL * exp(-1.25f * pow(omega_p / max(omega, 1e-5f), 4.0f));
	j *= pow(abs(max(peaking, 1.0f)), r) / pow(max(omega, 1e-5f), 5.0f);
	j *= 0.5f * 4.0f * PI * PI * domega_dk / max(kl * 2.0f, 1e-6f);

	float omegaRatio = omega / max(omega_p, 1e-5f);
	float beta = 1.24f;
	if (omegaRatio < 1.6f) beta = 2.28f * pow(max(omegaRatio, 1e-4f), -1.3f);
	if (omegaRatio < 0.95f) beta = 2.61f * pow(max(omegaRatio, 1e-4f), 1.3f);

	float waveDir = atan2(k.y / kl, k.x / kl);
	float windDir = atan2(windDirY, windDirX);
	float theta = waveDir - windDir;
	if (theta > PI) theta -= TWO_PI;
	if (theta < -PI) theta += TWO_PI;

	float directional = (1.0f / TWO_PI) * (1.0f - windDep)
		+ windDep * beta * pow(_sechf(abs(beta * theta)), 2.0f) / max(2.0f * _tanhf(beta * PI), 1e-5f);
	j *= directional;

	float wavelength = TWO_PI / max(kl, 1e-6f);
	if (wavelength < cutoffLen) j *= (1.0f - cutoffPow);
	return max(j, 0.0f);
}

[numthreads(256, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint resolution = u0.x;
	uint halfRes = resolution >> 1u;
	uint gaussSrv = u0.y;
	uint h0Uav = u0.z;
	uint omegaUav = u0.w;

	uint col = dtid.x;
	uint row = dtid.y;
	uint cascade = dtid.z;
	if (col >= resolution || row >= resolution || cascade >= 4u) return;

	float4 cascadeLengths = float4(asfloat(u1.x), asfloat(u1.y), asfloat(u1.z), asfloat(u1.w));
	float domainLength = (cascade == 0u) ? cascadeLengths.x :
		((cascade == 1u) ? cascadeLengths.y : ((cascade == 2u) ? cascadeLengths.z : cascadeLengths.w));
	float freqScale = TWO_PI / max(domainLength, 0.01f);

	// WaveWorks cascade spectral windowing to avoid double-counting overlapping wavenumbers
	float4 winIn = float4(asfloat(u2.x), asfloat(u2.y), asfloat(u2.z), asfloat(u2.w));
	float4 winOut = float4(asfloat(u3.x), asfloat(u3.y), asfloat(u3.z), asfloat(u3.w));
	float wIn = (cascade == 0u) ? winIn.x : ((cascade == 1u) ? winIn.y : ((cascade == 2u) ? winIn.z : winIn.w));
	float wOut = (cascade == 0u) ? winOut.x : ((cascade == 1u) ? winOut.y : ((cascade == 2u) ? winOut.z : winOut.w));

	float baseWindSpeed = asfloat(u4.x);
	float baseFetch = asfloat(u4.y);
	float basePeaking = asfloat(u4.z);
	float baseWindDep = asfloat(u4.w);

	float baseDirX = asfloat(u5.x);
	float baseDirY = asfloat(u5.y);
	float baseScale = asfloat(u5.z);
	float swellScale = asfloat(u5.w);

	float swellWindSpeed = asfloat(u6.x);
	float swellFetch = asfloat(u6.y);
	float swellDirX = asfloat(u6.z);
	float swellDirY = asfloat(u6.w);

	float cutoffLen = asfloat(u7.x);
	float cutoffPow = asfloat(u7.y);

	int nx = int(col) - int(halfRes);
	int ny = int(row) - int(halfRes);
	float nLen = sqrt(float(nx * nx + ny * ny));

	float omega = 0.0f;
	float jonswap = 0.0f;
	if ((nx != 0 || ny != 0) && nLen >= wIn && nLen < wOut) {
		float2 k = float2(float(nx) * freqScale, float(ny) * freqScale);
		float kl = length(k);
		omega = sqrt(kl * GRAV_ACCEL + kl * kl * kl * SURFACE_TENSION / WATER_DENSITY);
		float domega_dk = 0.5f * (GRAV_ACCEL + 3.0f * kl * kl * SURFACE_TENSION / WATER_DENSITY) / max(omega, 1e-6f);

		float jBase = EvalJonswap(kl, k, omega, domega_dk, baseWindSpeed, baseFetch,
			basePeaking, baseDirX, baseDirY, baseWindDep, cutoffLen, cutoffPow);
		float jSwell = EvalJonswap(kl, k, omega, domega_dk, swellWindSpeed, swellFetch,
			max(basePeaking * 1.25f, 3.5f), swellDirX, swellDirY, 0.95f, cutoffLen, cutoffPow);

		// Wind sea & swell energies add in quadrature (WaveWorks WindWaves_UpdateH0)
		jonswap = sqrt(max(0.0f, baseScale * baseScale * jBase + swellScale * swellScale * jSwell));
		// Scale to grid spacing so FFT output is in world meters
		jonswap *= freqScale * (1.0f / TWO_PI);
	}

	StructuredBuffer<float2> gaussBuf = ResourceDescriptorHeap[gaussSrv];
	RWStructuredBuffer<float2> h0Buf = ResourceDescriptorHeap[h0Uav];
	RWStructuredBuffer<float> omegaBuf = ResourceDescriptorHeap[omegaUav];

	uint resP1 = resolution + 1u;
	uint cascadeH0Offset = cascade * (resP1 * resP1);
	uint idxH0 = cascadeH0Offset + row * resP1 + col;
	float2 g = gaussBuf[row * resolution + col];
	h0Buf[idxH0] = jonswap * g;
	if (row == 0u || col == 0u) {
		h0Buf[cascadeH0Offset + (resP1 * resP1 - 1u) - (row * resP1 + col)] = float2(0.0f, 0.0f);
	}
	omegaBuf[cascade * (resolution * resolution) + row * resolution + col] = omega;
}
`;

/**
 * Time-spectrum evolution + Row IFFT (ported from WindWaves_UpdateHtAndRows.cs.hlsl).
 * Uses pure float32 two-part phase folding (timeHi, timeLo) instead of float64.
 * Dispatched with workgroups [1, resolution, 4].
 * @type {string}
 */
export const OCEAN_HT_AND_ROWS_HLSL = `${WAVEWORKS_MIT_HEADER}
${WAVEWORKS_FFT_3CH_INCLUDE}

[numthreads(128, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint resolution = u0.x;
	uint halfRes = resolution >> 1u;
	uint shiftBits = u0.y; // 32 - log2(resolution)
	uint h0Srv = u0.z;
	uint omegaSrv = u0.w;

	uint htUav = u1.x;
	uint dtUav = u1.y;
	float timeHi = asfloat(u1.z);
	float timeLo = asfloat(u1.w);

	uint colIdx = dtid.x * 2u;
	uint rowIdx = dtid.y;
	uint cascade = dtid.z;
	if (rowIdx >= resolution || cascade >= 4u) return;

	uint revCol = reversebits(colIdx) >> shiftBits;
	int3 n = int3(int(revCol) - int(halfRes), int(revCol), int(rowIdx) - int(halfRes));

	StructuredBuffer<float2> h0Buf = ResourceDescriptorHeap[h0Srv];
	StructuredBuffer<float> omegaBuf = ResourceDescriptorHeap[omegaSrv];
	RWStructuredBuffer<float2> htBuf = ResourceDescriptorHeap[htUav];
	RWStructuredBuffer<float4> dtBuf = ResourceDescriptorHeap[dtUav];

	float2 ht[2] = { float2(0, 0), float2(0, 0) };
	float2 dx[2] = { float2(0, 0), float2(0, 0) };
	float2 dy[2] = { float2(0, 0), float2(0, 0) };

	if (colIdx < resolution) {
		uint resP1 = resolution + 1u;
		uint h0Base = cascade * (resP1 * resP1);
		uint h0SqM1 = resP1 * resP1 - 1u;
		uint h0iIdx = rowIdx * resP1 + revCol;
		uint h0jIdx = h0iIdx + halfRes;

		float2 h0_a = h0Buf[h0Base + h0iIdx];
		float2 h0_a_conj = h0Buf[h0Base + (h0SqM1 - h0iIdx)];
		float2 h0_b = h0Buf[h0Base + h0jIdx];
		float2 h0_b_conj = h0Buf[h0Base + (h0SqM1 - h0jIdx)];

		uint omBase = cascade * (resolution * resolution);
		float w0 = omegaBuf[omBase + rowIdx * resolution + revCol];
		float w1 = omegaBuf[omBase + rowIdx * resolution + (revCol + halfRes)];

		// Pure float32 two-part modulo 2*PI phase folding (avoids float64 requirement)
		float2 phaseHi = fmod(float2(w0, w1) * timeHi, TWO_PI);
		float2 phaseLo = fmod(float2(w0, w1) * timeLo, TWO_PI);
		float2 phase = phaseHi + phaseLo;

		float2 sinW, cosW;
		sincos(phase, sinW, cosW);

		ht[0].x = (h0_a.x + h0_a_conj.x) * cosW.x - (h0_a.y + h0_a_conj.y) * sinW.x;
		ht[0].y = (h0_a.x - h0_a_conj.x) * sinW.x + (h0_a.y - h0_a_conj.y) * cosW.x;
		ht[1].x = (h0_b.x + h0_b_conj.x) * cosW.y - (h0_b.y + h0_b_conj.y) * sinW.y;
		ht[1].y = (h0_b.x - h0_b_conj.x) * sinW.y + (h0_b.y - h0_b_conj.y) * cosW.y;

		float nrx = (n.x != 0 || n.z != 0) ? rsqrt(float(n.x * n.x + n.z * n.z)) : 0.0f;
		float nry = (n.y != 0 || n.z != 0) ? rsqrt(float(n.y * n.y + n.z * n.z)) : 0.0f;
		float2 dt0 = float2(-ht[0].y, ht[0].x) * nrx;
		float2 dt1 = float2(-ht[1].y, ht[1].x) * nry;

		dx[0] = float(n.x) * dt0;
		dx[1] = float(n.y) * dt1;
		dy[0] = float(n.z) * dt0;
		dy[1] = float(n.z) * dt1;
	}

	waveworks_fft(ht, dx, dy, dtid.x, resolution, halfRes);

	if (colIdx < resolution) {
		uint outBase = cascade * (resolution * resolution) + rowIdx * resolution;
		htBuf[outBase + dtid.x] = ht[0];
		htBuf[outBase + dtid.x + halfRes] = ht[1];
		dtBuf[outBase + dtid.x] = float4(dx[0], dy[0]);
		dtBuf[outBase + dtid.x + halfRes] = float4(dx[1], dy[1]);
	}
}
`;

/**
 * Column IFFT + displacement write into 4-layer Texture2DArray (ported from WindWaves_UpdateColumnsAndWriteDisplacements.cs.hlsl).
 * Dispatched with workgroups [1, resolution, 4].
 * Writes (dx, dy_height, dz, 0) in Three.js Y-up right-handed world space!
 * @type {string}
 */
export const OCEAN_COLUMNS_AND_DISPLACE_HLSL = `${WAVEWORKS_MIT_HEADER}
${WAVEWORKS_FFT_3CH_INCLUDE}

[numthreads(128, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint resolution = u0.x;
	uint halfRes = resolution >> 1u;
	uint shiftBits = u0.y;
	uint htSrv = u0.z;
	uint dtSrv = u0.w;

	uint dispUav = u1.x;
	float choppyScale = asfloat(u1.y);

	uint rowIdx = dtid.x * 2u;
	uint colIdx = dtid.y;
	uint cascade = dtid.z;
	if (colIdx >= resolution || cascade >= 4u) return;

	uint revRow = reversebits(rowIdx) >> shiftBits;
	uint base = cascade * (resolution * resolution);
	uint idx = base + revRow * resolution + colIdx;
	uint jdx = base + ((revRow + halfRes) & (resolution - 1u)) * resolution + colIdx;

	StructuredBuffer<float2> htBuf = ResourceDescriptorHeap[htSrv];
	StructuredBuffer<float4> dtBuf = ResourceDescriptorHeap[dtSrv];
	RWTexture2DArray<float4> dispTex = ResourceDescriptorHeap[dispUav];

	float2 ht[2] = { float2(0, 0), float2(0, 0) };
	float2 dx[2] = { float2(0, 0), float2(0, 0) };
	float2 dy[2] = { float2(0, 0), float2(0, 0) };

	if (rowIdx < resolution) {
		ht[0] = htBuf[idx];
		ht[1] = htBuf[jdx];
		float4 dti = dtBuf[idx];
		float4 dtj = dtBuf[jdx];
		dx[0] = dti.xy; dx[1] = dtj.xy;
		dy[0] = dti.zw; dy[1] = dtj.zw;
	}

	waveworks_fft(ht, dx, dy, dtid.x, resolution, halfRes);

	if (rowIdx < resolution) {
		float sgn0 = ((dtid.x + colIdx) & 1u) != 0u ? -1.0f : 1.0f;
		float sgn1 = ((dtid.x + halfRes + colIdx) & 1u) != 0u ? -1.0f : 1.0f;
		// Store in Y-up Three.js convention: x = lateral X, y = vertical height, z = lateral Z
		dispTex[uint3(colIdx, dtid.x, cascade)] = float4(dx[0].x * choppyScale * sgn0, ht[0].x * sgn0, dy[0].x * choppyScale * sgn0, 0.0f);
		dispTex[uint3(colIdx, dtid.x + halfRes, cascade)] = float4(dx[1].x * choppyScale * sgn1, ht[1].x * sgn1, dy[1].x * choppyScale * sgn1, 0.0f);
	}
}
`;

/**
 * Lateral-displacement-aware Gradients, Jacobian Folding, Foam Accumulation, and Second-Order Moments
 * (ported directly from WindWaves_InjectAndBlurFoam + WindWaves_BlurFoamAndCalculateGradientsAndMoments).
 * Dispatched with workgroups [ceil(res/16), ceil(res/16), 4].
 * @type {string}
 */
export const OCEAN_GRADIENTS_FOAM_HLSL = `${WAVEWORKS_MIT_HEADER}

[numthreads(16, 16, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint res = u0.x;
	uint dispSrv = u0.y;
	uint prevGradSrv = u0.z;
	uint gradUav = u0.w;
	uint momentsUav = u1.x;

	float4 cascadeLengths = float4(asfloat(u2.x), asfloat(u2.y), asfloat(u2.z), asfloat(u2.w));
	float foamGenThreshold = asfloat(u3.x);
	float foamGenAmount = asfloat(u3.y);
	float foamTemporalDissipation = asfloat(u3.z);
	float foamSpatialDissipation = asfloat(u3.w);

	uint2 ijC = dtid.xy;
	uint cascade = dtid.z;
	if (ijC.x >= res || ijC.y >= res || cascade >= 4u) return;

	float domainLen = (cascade == 0u) ? cascadeLengths.x :
		((cascade == 1u) ? cascadeLengths.y : ((cascade == 2u) ? cascadeLengths.z : cascadeLengths.w));
	float texelsPerMeter = float(res) / max(domainLen, 0.01f);

	uint mask = res - 1u;
	uint2 ijL = uint2((ijC.x + res - 1u) & mask, ijC.y);
	uint2 ijR = uint2((ijC.x + 1u) & mask, ijC.y);
	uint2 ijB = uint2(ijC.x, (ijC.y + res - 1u) & mask);
	uint2 ijF = uint2(ijC.x, (ijC.y + 1u) & mask);

	Texture2DArray<float4> dispTex = ResourceDescriptorHeap[dispSrv];
	Texture2DArray<float4> prevGradTex = ResourceDescriptorHeap[prevGradSrv];
	RWTexture2DArray<float4> gradOut = ResourceDescriptorHeap[gradUav];
	RWTexture2DArray<float4> momentsOut = ResourceDescriptorHeap[momentsUav];

	// Y-up displacement: .x = dx, .y = height, .z = dz
	float3 dC = texelsPerMeter * dispTex.Load(int4(ijC, cascade, 0)).xyz;
	float3 dL = texelsPerMeter * dispTex.Load(int4(ijL, cascade, 0)).xyz;
	float3 dR = texelsPerMeter * dispTex.Load(int4(ijR, cascade, 0)).xyz;
	float3 dB = texelsPerMeter * dispTex.Load(int4(ijB, cascade, 0)).xyz;
	float3 dF = texelsPerMeter * dispTex.Load(int4(ijF, cascade, 0)).xyz;

	// WaveWorks lateral-displacement-aware slope calculation
	float gL = -(dC.y - dL.y) / max(0.1f, dC.x - dL.x + 1.0f);
	float gR = -(dR.y - dC.y) / max(0.1f, dR.x - dC.x + 1.0f);
	float gF = -(dF.y - dC.y) / max(0.1f, dF.z - dC.z + 1.0f);
	float gB = -(dC.y - dB.y) / max(0.1f, dC.z - dB.z + 1.0f);
	float2 gradients = float2((gL + gR) * 0.5f, (gF + gB) * 0.5f);

	// WaveWorks Jacobian determinant J = (1 + dDx/dx)*(1 + dDz/dz) - (dDx/dz)*(dDz/dx)
	float2 dDx = (dR.xz - dL.xz) * 0.5f;
	float2 dDz = (dF.xz - dB.xz) * 0.5f;
	float J = (1.0f + dDx.x) * (1.0f + dDz.y) - dDx.y * dDz.x;

	// Velocity-advected 5-tap spatial foam diffusion + WaveWorks Jacobian breaking-crest injection
	float2 uv = (float2(ijC) + 0.5f) / float(res);
	float2 advUv = uv - (dC.xz / float(res)) * 0.16f;
	float sOff = foamSpatialDissipation * 1.4f;
	float prevFoam = (
		prevGradTex.SampleLevel(g_LinearWrapSampler, float3(advUv, float(cascade)), 0).w * 0.44f +
		prevGradTex.SampleLevel(g_LinearWrapSampler, float3(advUv + float2(sOff, 0.0f), float(cascade)), 0).w * 0.14f +
		prevGradTex.SampleLevel(g_LinearWrapSampler, float3(advUv - float2(sOff, 0.0f), float(cascade)), 0).w * 0.14f +
		prevGradTex.SampleLevel(g_LinearWrapSampler, float3(advUv + float2(0.0f, sOff), float(cascade)), 0).w * 0.14f +
		prevGradTex.SampleLevel(g_LinearWrapSampler, float3(advUv - float2(0.0f, sOff), float(cascade)), 0).w * 0.14f
	);
	float steepBoost = saturate(length(gradients) - 0.55f) * 0.25f;
	float inject = max(0.0f, (1.0f - max(0.0f, J)) + steepBoost - foamGenThreshold) * foamGenAmount;
	float foam = min(1.0f, prevFoam * foamTemporalDissipation + inject);

	gradOut[uint3(ijC, cascade)] = float4(gradients.x, gradients.y, J, foam);
	// Second-order slope moments for WaveWorks/LEADR anti-aliased distant specular
	momentsOut[uint3(ijC, cascade)] = float4(gradients.x * gradients.x, gradients.y * gradients.y, gradients.x * gradients.y, 1.0f);
}
`;

/**
 * Downsample mipmap generator for 4-layer Texture2DArray (gradients / moments).
 * @type {string}
 */
export const OCEAN_ARRAY_MIPMAP_HLSL = `${WAVEWORKS_MIT_HEADER}

[numthreads(8, 8, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint dstW = u0.x;
	uint dstH = u0.y;
	uint srcSrv = u0.z;
	uint dstUav = u0.w;
	uint cascade = dtid.z;
	if (dtid.x >= dstW || dtid.y >= dstH || cascade >= 4u) return;

	Texture2DArray<float4> srcTex = ResourceDescriptorHeap[srcSrv];
	RWTexture2DArray<float4> dstTex = ResourceDescriptorHeap[dstUav];

	uint2 p = dtid.xy * 2u;
	float4 s0 = srcTex.Load(int4(p + uint2(0, 0), cascade, 0));
	float4 s1 = srcTex.Load(int4(p + uint2(1, 0), cascade, 0));
	float4 s2 = srcTex.Load(int4(p + uint2(0, 1), cascade, 0));
	float4 s3 = srcTex.Load(int4(p + uint2(1, 1), cascade, 0));
	dstTex[uint3(dtid.xy, cascade)] = 0.25f * (s0 + s1 + s2 + s3);
}
`;

/**
 * Non-blocking GPU displacement/velocity readback sampler (ported from WindWaves_CalculateDisplacementReadbacks).
 * Dispatched with [ceil(pointCount/64), 1, 1].
 * @type {string}
 */
export const OCEAN_BUOYANCY_READBACK_HLSL = `${WAVEWORKS_MIT_HEADER}

[numthreads(64, 1, 1)]
void CSMain(uint3 dtid : SV_DispatchThreadID) {
	uint pointCount = u0.x;
	uint querySrv = u0.y;
	uint outUav = u0.z;
	uint dispSrv = u0.w;

	uint localStateSrv = u1.x;
	float localCenterX = asfloat(u1.y);
	float localCenterZ = asfloat(u1.z);
	float localInvSize = asfloat(u1.w);

	float4 cascadeLengths = float4(asfloat(u2.x), asfloat(u2.y), asfloat(u2.z), asfloat(u2.w));
	uint hasLocalWaves = u3.x;

	uint idx = dtid.x;
	if (idx >= pointCount) return;

	StructuredBuffer<float4> queryPts = ResourceDescriptorHeap[querySrv];
	RWStructuredBuffer<float4> outDisp = ResourceDescriptorHeap[outUav];
	Texture2DArray<float4> dispTex = ResourceDescriptorHeap[dispSrv];

	float3 wp = queryPts[idx].xyz;
	// Iterative 2-step horizontal displacement inversion (matches WaveWorks accurate buoyancy lookup)
	float2 sampleXZ = wp.xz;
	float3 totalDisp = float3(0.0f, 0.0f, 0.0f);
	[unroll]
	for (int iter = 0; iter < 2; ++iter) {
		float3 d0 = dispTex.SampleLevel(g_LinearWrapSampler, float3(sampleXZ / cascadeLengths.x, 0.0f), 0.0f).xyz;
		float3 d1 = dispTex.SampleLevel(g_LinearWrapSampler, float3(sampleXZ / cascadeLengths.y, 1.0f), 0.0f).xyz;
		float3 d2 = dispTex.SampleLevel(g_LinearWrapSampler, float3(sampleXZ / cascadeLengths.z, 2.0f), 0.0f).xyz;
		float3 d3 = dispTex.SampleLevel(g_LinearWrapSampler, float3(sampleXZ / cascadeLengths.w, 3.0f), 0.0f).xyz;
		totalDisp = d0 + d1 + d2 + d3;
		sampleXZ = wp.xz - totalDisp.xz;
	}

	if (hasLocalWaves != 0u && localStateSrv != 0u) {
		Texture2D<float4> localTex = ResourceDescriptorHeap[localStateSrv];
		float2 localUv = (wp.xz - float2(localCenterX, localCenterZ)) * localInvSize + 0.5f;
		if (all(localUv >= 0.0f) && all(localUv <= 1.0f)) {
			float2 edge = smoothstep(0.0f, 0.1f, localUv) * smoothstep(1.0f, 0.9f, localUv);
			float localH = localTex.SampleLevel(g_LinearClampSampler, localUv, 0.0f).x;
			totalDisp.y += localH * edge.x * edge.y;
		}
	}

	outDisp[idx] = float4(totalDisp, 1.0f);
}
`;
