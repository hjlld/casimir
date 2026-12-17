import { GpuTextureFormat, TextureUsage } from '@casimir-gpu/gpu';
import {
  RAY_TRACING_COMMON_HLSL, RT_SURFACE_STRUCT,
} from '../raytracing/RayTracingCommonHlsl.mjs';
import { RayTracingSceneTable } from '../raytracing/RayTracingSceneTable.mjs';
import { waitNextFrame, waitShaderDiagnostic } from './UniformPacker.mjs';

const SOURCE = `
cbuffer Params : register(b0) { uint4 gParams[16]; };
${RT_SURFACE_STRUCT}
${RAY_TRACING_COMMON_HLSL}
[numthreads(8, 8, 1)]
void GBufferMain(uint3 id : SV_DispatchThreadID) {
  uint2 size = gParams[0].zw;
  if (id.x >= size.x || id.y >= size.y) return;
  RWTexture2D<float> depthOut = ResourceDescriptorHeap[gParams[0].y];
  RWTexture2D<float4> normalOut = ResourceDescriptorHeap[gParams[0].z];
  RWTexture2D<float4> albedoOut = ResourceDescriptorHeap[gParams[0].w];
  RWTexture2D<float2> motionOut = ResourceDescriptorHeap[gParams[1].x];
  RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[gParams[0].x];
  StructuredBuffer<RTSceneRecord> table =
      ResourceDescriptorHeap[gParams[1].y];
  float4x4 invViewProj = float4x4(
      asfloat(gParams[2].x), asfloat(gParams[3].x),
      asfloat(gParams[4].x), asfloat(gParams[5].x),
      asfloat(gParams[2].y), asfloat(gParams[3].y),
      asfloat(gParams[4].y), asfloat(gParams[5].y),
      asfloat(gParams[2].z), asfloat(gParams[3].z),
      asfloat(gParams[4].z), asfloat(gParams[5].z),
      asfloat(gParams[2].w), asfloat(gParams[3].w),
      asfloat(gParams[4].w), asfloat(gParams[5].w));
  float4x4 viewProj = float4x4(
      asfloat(gParams[6].x), asfloat(gParams[7].x),
      asfloat(gParams[8].x), asfloat(gParams[9].x),
      asfloat(gParams[6].y), asfloat(gParams[7].y),
      asfloat(gParams[8].y), asfloat(gParams[9].y),
      asfloat(gParams[6].z), asfloat(gParams[7].z),
      asfloat(gParams[8].z), asfloat(gParams[9].z),
      asfloat(gParams[6].w), asfloat(gParams[7].w),
      asfloat(gParams[8].w), asfloat(gParams[9].w));
  float4x4 previousViewProj = float4x4(
      asfloat(gParams[10].x), asfloat(gParams[11].x),
      asfloat(gParams[12].x), asfloat(gParams[13].x),
      asfloat(gParams[10].y), asfloat(gParams[11].y),
      asfloat(gParams[12].y), asfloat(gParams[13].y),
      asfloat(gParams[10].z), asfloat(gParams[11].z),
      asfloat(gParams[12].z), asfloat(gParams[13].z),
      asfloat(gParams[10].w), asfloat(gParams[11].w),
      asfloat(gParams[12].w), asfloat(gParams[13].w));
  float2 uv = (float2(id.xy) + 0.5f) / float2(size);
  float2 ndc = float2(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f) -
      float2(asfloat(gParams[15].x), asfloat(gParams[15].y));
  float4 nearH = mul(invViewProj, float4(ndc, 1.0f, 1.0f));
  float4 farH = mul(invViewProj, float4(ndc, 0.0f, 1.0f));
  float3 origin = nearH.xyz / nearH.w;
  float3 direction = normalize(farH.xyz / farH.w - origin);
  RayDesc ray;
  ray.Origin = origin;
  ray.Direction = direction;
  ray.TMin = 0.001f;
  ray.TMax = 10000.0f;
  RayQuery<RAY_FLAG_NONE> query;
  query.TraceRayInline(tlas, RAY_FLAG_NONE, 0xFFu, ray);
  while (query.Proceed()) {
    if (query.CandidateType() == CANDIDATE_NON_OPAQUE_TRIANGLE) {
      if (RTAcceptHit(table, query.CandidateInstanceID(),
          query.CandidatePrimitiveIndex(),
          query.CandidateTriangleBarycentrics())) {
        query.CommitNonOpaqueTriangleHit();
      }
    }
  }
  float4 albedo = float4(0.0f, 0.0f, 0.0f, 0.0f);
  float4 normal = float4(0.5f, 0.5f, 1.0f, 0.0f);
  float depth = 0.0f;
  float2 motion = float2(0.0f, 0.0f);
  if (query.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
    RTSurface surface = RTEvaluateSurface(table,
        query.CommittedInstanceID(), query.CommittedPrimitiveIndex(),
        query.CommittedTriangleBarycentrics());
    float3 n = dot(surface.normal, -direction) < 0.0f ?
        -surface.normal : surface.normal;
    float4 clip = mul(viewProj, float4(surface.position, 1.0f));
    depth = saturate(clip.z / max(clip.w, 1.0e-6f));
    float2 currentUv = clip.xy / max(clip.w, 1.0e-6f) *
        float2(0.5f, -0.5f) + 0.5f;
    float4 previous = mul(previousViewProj,
        float4(surface.previousPosition, 1.0f));
    float2 previousUv = previous.xy / max(previous.w, 1.0e-6f) *
        float2(0.5f, -0.5f) + 0.5f;
    motion = currentUv - previousUv;
    normal = float4(n * 0.5f + 0.5f, surface.roughness);
    albedo = float4(surface.baseColor, surface.metalness);
  }
  uint2 pixel = id.xy;
  depthOut[pixel] = depth;
  normalOut[pixel] = normal;
  albedoOut[pixel] = albedo;
  motionOut[pixel] = motion;
}`;

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let value = 0;
    for (let k = 0; k < 4; k++) value += a[k * 4 + r] * b[c * 4 + k];
    out[c * 4 + r] = value;
  }
  return out;
}

function invert(matrix) {
  const m = Array.from(matrix), inv = new Float64Array(16);
  for (let i = 0; i < 4; i++) {
    inv[i * 4 + i] = 1;
    let pivot = i;
    for (let row = i + 1; row < 4; row++) if (Math.abs(m[row * 4 + i]) >
      Math.abs(m[pivot * 4 + i])) pivot = row;
    if (Math.abs(m[pivot * 4 + i]) < 1e-12) return new Float32Array([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    if (pivot !== i) {
      for (let k = 0; k < 4; k++) {
        [m[i * 4 + k], m[pivot * 4 + k]] = [m[pivot * 4 + k], m[i * 4 + k]];
        [inv[i * 4 + k], inv[pivot * 4 + k]] =
          [inv[pivot * 4 + k], inv[i * 4 + k]];
      }
    }
    const scale = m[i * 4 + i];
    for (let k = 0; k < 4; k++) {
      m[i * 4 + k] /= scale; inv[i * 4 + k] /= scale;
    }
    for (let row = 0; row < 4; row++) if (row !== i) {
      const factor = m[row * 4 + i];
      for (let k = 0; k < 4; k++) {
        m[row * 4 + k] -= factor * m[i * 4 + k];
        inv[row * 4 + k] -= factor * inv[i * 4 + k];
      }
    }
  }
  return inv;
}

export class GBufferPipeline {
  constructor(device, renderer) {
    this.device = device;
    this.renderer = renderer;
    this.table = new RayTracingSceneTable(device, renderer);
    this.compiled = null;
    this.gBuffer = null;
    this._previousViewProj = null;
    this._jitter = [0, 0];
    this.active = false;
  }

  async compile() {
    if (this.compiled) return;
    const shader = this.device.createShaderModule({
      source: SOURCE, stage: 'compute', entryPoint: 'GBufferMain',
      target: 'cs_6_6',
    });
    await waitShaderDiagnostic(this.device, shader, 'GBufferPipeline');
    const pipeline = this.device.createComputePipeline({ shader, bindless: true });
    await waitNextFrame(this.device);
    if (!pipeline?.handle) throw new Error('GBufferPipeline pipeline creation failed');
    this.compiled = { shader, pipeline };
  }

  setJitter(x, y) {
    this._jitter = [Number(x) || 0, Number(y) || 0];
  }

  ensureTargets() {
    const width = this.renderer.viewport.width;
    const height = this.renderer.viewport.height;
    if (this.gBuffer?.width === width && this.gBuffer?.height === height) return this.gBuffer;
    if (this.gBuffer) {
      for (const texture of Object.values(this.gBuffer)) {
        if (texture?.handle) this.device.destroy(texture);
      }
      this.gBuffer = null;
    }
    const create = (format, label) => this.device.createTexture({
      width, height, format, bindless: true,
      usage: TextureUsage.STORAGE | TextureUsage.SAMPLED,
      label: `GBuffer ${label}`,
    });
    this.gBuffer = {
      width, height,
      depth: create(GpuTextureFormat.R32_FLOAT, 'depth'),
      normalRoughness: create(GpuTextureFormat.RGBA16_FLOAT, 'normalRoughness'),
      albedoMetallic: create(GpuTextureFormat.RGBA16_FLOAT, 'albedoMetallic'),
      motionVectors: create(GpuTextureFormat.RG16_FLOAT, 'motionVectors'),
    };
    return this.gBuffer;
  }

  _viewProjection(camera) {
    const projection = camera.projectionMatrix.clone();
    const clip = projection.elements;
    for (let c = 0; c < 4; c++) {
      const y = c * 4 + 1, z = c * 4 + 2, w = c * 4 + 3;
      clip[y] = -clip[y]; clip[z] = 0.5 * (clip[z] + clip[w]);
    }
    return multiply(projection.elements, camera.matrixWorldInverse.elements);
  }

  record(encoder, context) {
    if (!this.compiled) throw new Error('GBufferPipeline is not compiled');
    const acceleration = this.renderer.accelerationStructures.ensure(context.scene,
      { encoder });
    if (!acceleration?.tlas) return null;
    this.table.update(acceleration, encoder);
    const target = this.ensureTargets();
    const camera = context.camera;
    camera.updateMatrixWorld();
    const viewProj = this._viewProjection(camera);
    const previous = this._previousViewProj || viewProj;
    this._viewProjectionInverse = invert(viewProj);
    this._previousViewProj = Float32Array.from(previous);
    const world = camera.matrixWorld?.elements || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    this._cameraPosition = [world[12], world[13], world[14], 1];
    const constants = new Uint32Array(64);
    const f = new Float32Array(constants.buffer);
    constants[0] = acceleration.srvIndex;
    constants[1] = this.device.getDescriptorIndex(target.depth, 'uav');
    constants[2] = this.device.getDescriptorIndex(target.normalRoughness, 'uav');
    constants[3] = this.device.getDescriptorIndex(target.albedoMetallic, 'uav');
    constants[4] = this.device.getDescriptorIndex(target.motionVectors, 'uav');
    constants[5] = this.table.srvIndex;
    constants[6] = target.width;
    constants[7] = target.height;
    f.set(this._viewProjectionInverse, 8);
    f.set(viewProj, 24);
    f.set(previous, 40);
    f[60] = this._jitter[0] * 2 / target.width;
    f[61] = -this._jitter[1] * 2 / target.height;
    encoder.dispatchCompute({
      pipeline: this.compiled.pipeline,
      workgroups: [Math.ceil(target.width / 8), Math.ceil(target.height / 8), 1],
      constants,
    });
    this._previousViewProj = Float32Array.from(viewProj);
    this.table.commitHistory();
    this.active = true;
    return target;
  }

  disable() {
    this.active = false;
  }

  dispose() {
    if (this.compiled) {
      this.device.destroy(this.compiled.pipeline);
      this.device.destroy(this.compiled.shader);
    }
    for (const texture of Object.values(this.gBuffer || {})) {
      if (texture?.handle) this.device.destroy(texture);
    }
    this.compiled = null;
    this.gBuffer = null;
    this.table.dispose();
  }
}
