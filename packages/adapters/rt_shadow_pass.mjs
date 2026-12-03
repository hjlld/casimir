// @casimir-gpu/adapters — Internal Tier 1 (@casimir-gpu/gpu) DXR 1.1 Hardware Ray-Traced Soft Shadow Pass
// Used by CasimirThreePipeline, CasimirBabylonPipeline, and CasimirPlayCanvasPipeline
// so engine developers get true hardware BLAS/TLAS ray-traced shadows with ZERO low-level boilerplate.

import { requestCasimirGpuDevice, CASIMIR_GPU_USAGE } from '../gpu/index.mjs';

const RT_SHADOW_HLSL = `
cbuffer UserCB : register(b0) {
  float4 gInvVP0;
  float4 gInvVP1;
  float4 gInvVP2;
  float4 gInvVP3;
  float4 gLightPosRad;   // xyz = world light pos, w = softness radius
  float4 gParams;        // x = width, y = height, z = bias, w = shadowStrength
  float4 gCamFrame;      // xyz = camPos, w = frameIdx
};

RaytracingAccelerationStructure gTlas : register(t0);
Texture2D<float4> gCanvasColor : register(t1);
Texture2D<float>  gCanvasDepth : register(t2);
RWTexture2D<float4> gOut : register(u0);

float3 ReconstructWorldPos(float2 uv, float depth01) {
  float4 ndc = float4(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, depth01 * 2.0f - 1.0f, 1.0f);
  float4 wh = float4(
    dot(gInvVP0, ndc),
    dot(gInvVP1, ndc),
    dot(gInvVP2, ndc),
    dot(gInvVP3, ndc)
  );
  return wh.xyz / max(abs(wh.w), 1e-6f) * (wh.w < 0.0f ? -1.0f : 1.0f);
}

float Ign(float2 p, float f) {
  float3 m = float3(0.06711056f, 0.00583715f, 52.9829189f);
  return frac(m.z * frac(dot(p + f * 5.588238f, m.xy)));
}

[numthreads(8, 8, 1)]
void CSMain(uint3 id : SV_DispatchThreadID) {
  uint w = (uint)gParams.x;
  uint h = (uint)gParams.y;
  if (id.x >= w || id.y >= h) return;

  float4 baseCol = gCanvasColor.Load(int3(id.xy, 0));
  uint dw, dh;
  gCanvasDepth.GetDimensions(dw, dh);
  int2 dp = int2((id.x * dw) / max(w, 1u), (id.y * dh) / max(h, 1u));
  float d = gCanvasDepth.Load(int3(dp, 0));

  if (d >= 0.99995f || d <= 1e-6f) {
    gOut[id.xy] = baseCol;
    return;
  }

  float2 uv = (float2(id.xy) + 0.5f) / float2(w, h);
  float3 P = ReconstructWorldPos(uv, d);

  // Reconstruct geometric normal from neighbor depth samples for clean shadow-ray bias
  float2 duv = float2(1.0f / float(w), 1.0f / float(h));
  int2 dpR = int2(min(dp.x + 1, int(dw) - 1), dp.y);
  int2 dpD = int2(dp.x, min(dp.y + 1, int(dh) - 1));
  float3 PR = ReconstructWorldPos(uv + float2(duv.x, 0.0f), gCanvasDepth.Load(int3(dpR, 0)));
  float3 PD = ReconstructWorldPos(uv + float2(0.0f, duv.y), gCanvasDepth.Load(int3(dpD, 0)));
  float3 N = normalize(cross(PD - P, PR - P));
  float3 V = normalize(gCamFrame.xyz - P);
  if (dot(N, V) < 0.0f) N = -N;

  float3 toLight = gLightPosRad.xyz - P;
  float lightDist = length(toLight);
  float3 L = toLight / max(lightDist, 1e-4f);

  float3 up = abs(L.y) < 0.95f ? float3(0.0f, 1.0f, 0.0f) : float3(1.0f, 0.0f, 0.0f);
  float3 T = normalize(cross(up, L));
  float3 B = cross(L, T);

  float softness = max(gLightPosRad.w, 0.01f);
  float bias = max(gParams.z, 0.015f);
  float strength = saturate(gParams.w);
  float3 origin = P + N * bias + L * (bias * 0.5f);

  float vis = 0.0f;
  const int kRays = 4;
  float baseAng = Ign(float2(id.xy), gCamFrame.w) * 6.2831853f;

  [unroll]
  for (int i = 0; i < kRays; ++i) {
    float ang = baseAng + float(i) * (6.2831853f / float(kRays));
    float rad = softness * sqrt((float(i) + 0.5f) / float(kRays));
    float3 samplePos = gLightPosRad.xyz + (T * cos(ang) + B * sin(ang)) * rad;
    float3 dir = samplePos - origin;
    float maxT = max(length(dir) - bias * 2.0f, 0.01f);
    dir = normalize(dir);

    RayDesc ray;
    ray.Origin = origin;
    ray.Direction = dir;
    ray.TMin = 0.002f;
    ray.TMax = maxT;

    RayQuery<RAY_FLAG_FORCE_OPAQUE | RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH> q;
    q.TraceRayInline(gTlas, RAY_FLAG_NONE, 0xFF, ray);
    q.Proceed();
    if (q.CommittedStatus() == COMMITTED_NOTHING) {
      vis += 1.0f;
    }
  }
  vis /= float(kRays);

  // Subtle cool ambient fill in shadow umbra so shadows stay rich and natural
  float shadowMul = lerp(1.0f - strength * 0.72f, 1.0f, vis);
  float3 tinted = baseCol.rgb * float3(
    shadowMul,
    lerp(shadowMul, min(1.0f, shadowMul + 0.025f), 1.0f - vis),
    lerp(shadowMul, min(1.0f, shadowMul + 0.055f), 1.0f - vis)
  );
  gOut[id.xy] = float4(tinted, baseCol.a);
}
`;

export function invertMat4ColMajor(m) {
  const out = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) return out;
  det = 1.0 / det;

  out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export function mulMat4ColMajor(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; ++c) {
    for (let r = 0; r < 4; ++r) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export class NativeRayTracedShadowPass {
  constructor() {
    this.gpu = requestCasimirGpuDevice();
    this.isNative = this.gpu.isNative;
    this._initialized = false;
    this._shader = null;
    this._pipeline = null;
    this._outTex = null;
    this._tlas = null;
    this._meshBlas = new WeakMap();
    this._ownedResources = [];
    this._frame = 0;
  }

  _ensureInit() {
    if (!this.isNative || this._initialized) return this._initialized;
    this._shader = this.gpu.createShaderModule({
      hlsl: RT_SHADOW_HLSL,
      entryPoint: 'CSMain',
      target: 'cs_6_5',
    });
    this._pipeline = this.gpu.createComputePipeline({ shader: this._shader });
    this._outTex = this.gpu.createTexture({ width: 0, height: 0, format: 'rgba8unorm', usage: 3 });
    this._ownedResources.push(this._shader, this._pipeline, this._outTex);
    this._initialized = true;
    return true;
  }

  getOrCreateBlas(keyObj, positionsFloat32, indicesUint32) {
    if (!this.isNative || !keyObj || !positionsFloat32 || !indicesUint32) return null;
    let blas = this._meshBlas.get(keyObj);
    if (blas) return blas;

    const pos = positionsFloat32 instanceof Float32Array ? positionsFloat32 : new Float32Array(positionsFloat32);
    const idx = indicesUint32 instanceof Uint32Array ? indicesUint32 : new Uint32Array(indicesUint32);
    const vb = this.gpu.createBuffer({
      data: pos,
      usage: CASIMIR_GPU_USAGE.VERTEX | CASIMIR_GPU_USAGE.RT_BUILD,
    });
    const ib = this.gpu.createBuffer({
      data: idx,
      usage: CASIMIR_GPU_USAGE.INDEX | CASIMIR_GPU_USAGE.RT_BUILD,
    });
    blas = this.gpu.createBLAS({
      vertexBuffer: vb,
      vertexCount: Math.floor(pos.length / 3),
      vertexStride: 12,
      indexBuffer: ib,
      indexCount: idx.length,
    });
    this._meshBlas.set(keyObj, blas);
    this._ownedResources.push(vb, ib, blas);
    return blas;
  }

  submitFrame({ instances, viewMatrix, projMatrix, cameraPos, lightPos, softness = 0.3, bias = 0.025, strength = 0.85, width, height }) {
    if (!this._ensureInit() || !instances || instances.length === 0) return false;
    const enc = this.gpu.createCommandEncoder();
    if (!this._tlas) {
      this._tlas = this.gpu.createTLAS({ instances });
      this._ownedResources.push(this._tlas);
    } else {
      enc.updateTLAS(this._tlas, instances);
    }

    const vp = mulMat4ColMajor(projMatrix, viewMatrix);
    const inv = invertMat4ColMajor(vp);
    const c = new Float32Array(28);
    // Pack invViewProj in row-major order so HLSL dot(gInvVP_r, ndc) is exact
    c[0]  = inv[0]; c[1]  = inv[4]; c[2]  = inv[8];  c[3]  = inv[12];
    c[4]  = inv[1]; c[5]  = inv[5]; c[6]  = inv[9];  c[7]  = inv[13];
    c[8]  = inv[2]; c[9]  = inv[6]; c[10] = inv[10]; c[11] = inv[14];
    c[12] = inv[3]; c[13] = inv[7]; c[14] = inv[11]; c[15] = inv[15];
    c[16] = lightPos[0]; c[17] = lightPos[1]; c[18] = lightPos[2]; c[19] = softness;
    c[20] = width; c[21] = height; c[22] = bias; c[23] = strength;
    c[24] = cameraPos[0]; c[25] = cameraPos[1]; c[26] = cameraPos[2]; c[27] = this._frame++;

    enc
      .dispatchCompute({
        pipeline: this._pipeline,
        srvs: [this._tlas, this.gpu.CANVAS_COLOR, this.gpu.CANVAS_DEPTH],
        uavs: [this._outTex],
        workgroups: [Math.ceil(width / 8), Math.ceil(height / 8), 1],
        constants: c,
      })
      .compositeToCanvas({ source: this._outTex, mode: 'replace', opacity: 1.0 })
      .submit(true);
    return true;
  }

  dispose() {
    if (!this.isNative) return;
    this.gpu.createCommandEncoder().submit(false);
    for (const r of this._ownedResources) {
      if (r && typeof r.destroy === 'function') r.destroy();
    }
    this._ownedResources = [];
    this._meshBlas = new WeakMap();
    this._tlas = null;
    this._initialized = false;
  }
}
