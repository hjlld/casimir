import { BufferUsage, GpuTextureFormat, TextureUsage } from '@casimir-gpu/gpu';
import { waitShaderDiagnostic } from '../renderer/UniformPacker.mjs';

const RT_LIBRARY = `
cbuffer Params : register(b0) { uint4 gParams[16]; };
struct RayPayload { float4 color; };
struct HitPayload { float4 color; };
struct Attributes { float2 barycentrics; };
[shader("raygeneration")]
void RayGen() {
  RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[gParams[0].x];
  RWTexture2D<float4> output = ResourceDescriptorHeap[gParams[0].y];
  uint2 id = DispatchRaysIndex().xy;
  float2 uv = (float2(id) + 0.5f) / float2(DispatchRaysDimensions().xy);
  RayDesc ray;
  ray.Origin = float3(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, -2.0f);
  ray.Direction = float3(0.0f, 0.0f, 1.0f);
  ray.TMin = 0.01f;
  ray.TMax = 10.0f;
  RayPayload payload; payload.color = float4(0.02f, 0.04f, 0.10f, 1.0f);
  TraceRay(tlas, RAY_FLAG_FORCE_OPAQUE, 0xFF, 0, 1, 0, ray, payload);
  output[id] = payload.color;
}
[shader("miss")] void Miss(inout RayPayload payload) {
  payload.color = float4(0.03f, 0.06f, 0.18f, 1.0f);
}
[shader("closesthit")] void ClosestHit(inout HitPayload payload, Attributes attributes) {
  float2 b = attributes.barycentrics;
  payload.color = float4(1.0f - b.x - b.y, b.x, b.y, 1.0f);
}`;

const RAYQUERY_SOURCE = `
cbuffer Params : register(b0) { uint4 gParams[16]; };
[numthreads(8, 8, 1)]
void RayQueryMain(uint3 id : SV_DispatchThreadID) {
  uint2 size = gParams[0].zw;
  if (id.x >= size.x || id.y >= size.y) return;
  RaytracingAccelerationStructure tlas = ResourceDescriptorHeap[gParams[0].x];
  RWTexture2D<float4> output = ResourceDescriptorHeap[gParams[0].y];
  float2 uv = (float2(id.xy) + 0.5f) / float2(size);
  RayDesc ray;
  ray.Origin = float3(uv.x * 2.0f - 1.0f, 1.0f - uv.y * 2.0f, -2.0f);
  ray.Direction = float3(0.0f, 0.0f, 1.0f);
  ray.TMin = 0.01f; ray.TMax = 10.0f;
  RayQuery<RAY_FLAG_FORCE_OPAQUE> query;
  query.TraceRayInline(tlas, RAY_FLAG_NONE, 0xFF, ray);
  query.Proceed();
  if (query.CommittedStatus() == COMMITTED_TRIANGLE_HIT) {
    float2 bary = query.CommittedTriangleBarycentrics();
    output[id.xy] = float4(1.0f - bary.x - bary.y, bary.x, bary.y, 1.0f);
  } else {
    output[id.xy] = float4(0.04f, 0.08f, 0.22f, 1.0f);
  }
}`;

function resourceOf(value) {
  if (value?.isTexture && value.gpuResource) return value.gpuResource;
  return value?.handle ? value : null;
}

export class RayTracingPass {
  constructor(options = {}) {
    this.isRayTracingPass = true;
    this.isRenderPass = true;
    this.type = 'RayTracingPass';
    this.id = options.id || options.name || 'RayTracingPass';
    this.name = options.name || this.id;
    this.mode = options.mode === 'rayquery' ? 'rayquery' : 'rtpso';
    this.asyncCompute = options.asyncCompute === true;
    this.width = Math.max(1, Math.trunc(Number(options.width) || 256));
    this.height = Math.max(1, Math.trunc(Number(options.height) || 256));
    this.hlslSource = options.hlslSource || (this.mode === 'rtpso' ? RT_LIBRARY : RAYQUERY_SOURCE);
    this.rayGenEntry = options.rayGenEntry || 'RayGen';
    this.missEntry = options.missEntry || 'Miss';
    this.closestHitEntry = options.closestHitEntry || 'ClosestHit';
    this.entryPoint = options.entryPoint || 'RayQueryMain';
    this.output = options.output ?? null;
    this.constants = options.constants || null;
    this.accelerationStructures = options.accelerationStructures || null;
    this._device = null;
    this._cache = null;
    this._ownedOutput = null;
    this._compiled = null;
  }

  async compile(device, rendererOrCache = null) {
    if (this._compiled?.device === device) return this._compiled;
    if (!device?.isNative) throw new Error('RayTracingPass.compile requires a native GPU device');
    this._device = device;
    this._cache = rendererOrCache?.cache ?? rendererOrCache;
    this.accelerationStructures ??= rendererOrCache?.accelerationStructures ?? null;
    if (!resourceOf(this.output)) {
      const existing = this.output?.isTexture && this._cache?.ensureTexture
        ? this._cache.ensureTexture(this.output) : null;
      const output = existing || device.createTexture({
        width: this.width, height: this.height, format: GpuTextureFormat.RGBA16_FLOAT,
        usage: TextureUsage.STORAGE | TextureUsage.SAMPLED | TextureUsage.COPY_DST,
        bindless: true, label: `${this.name} output`,
      });
      if (!output?.handle) throw new Error('RayTracingPass output allocation failed');
      this._ownedOutput = this.output?.isTexture ? null : output;
      if (this.output?.isTexture) this.output.gpuResource = output;
    }
    if (this.mode === 'rtpso') {
      const entries = [
        [this.rayGenEntry, 'raygen', 'rayGenShader'],
        [this.missEntry, 'miss', 'missShader'],
        [this.closestHitEntry, 'closesthit', 'closestHitShader'],
      ];
      const shaders = {};
      for (const [entryPoint, stage, key] of entries) {
        const shader = device.createShaderModule({
          source: this.hlslSource, stage, entryPoint, target: 'lib_6_6',
        });
        await waitShaderDiagnostic(device, shader, `${this.name} ${entryPoint}`);
        shaders[key] = shader;
      }
      const pipeline = device.createRayTracingPipeline({
        ...shaders,
        rayGenExport: this.rayGenEntry, missExport: this.missEntry,
        closestHitExport: this.closestHitEntry, hitGroupName: 'HitGroup',
        maxPayloadBytes: 16, maxAttributeBytes: 8, maxTraceRecursionDepth: 1,
      });
      if (!pipeline?.handle) throw new Error('RayTracingPass failed to create its RTPSO');
      this._compiled = { device, pipeline, shaders };
    } else {
      const shader = device.createShaderModule({
        source: this.hlslSource, stage: 'compute', entryPoint: this.entryPoint, target: 'cs_6_6',
      });
      await waitShaderDiagnostic(device, shader, `${this.name} RayQuery`);
      const pipeline = device.createComputePipeline({ shader, bindless: true });
      if (!pipeline?.handle) throw new Error('RayTracingPass failed to create its RayQuery pipeline');
      this._compiled = { device, pipeline, shader };
    }
    return this._compiled;
  }

  _outputResource() {
    return resourceOf(this.output) || this._ownedOutput;
  }

  get outputResource() {
    return this._outputResource();
  }

  record(encoder, context = {}) {
    if (!this._compiled) throw new Error('RayTracingPass must be compiled before recording');
    const acceleration = this.accelerationStructures?.ensure(context.scene, encoder);
    if (!acceleration?.tlas) throw new Error('RayTracingPass has no TLAS');
    const output = this._outputResource();
    if (!output) throw new Error('RayTracingPass has no output resource');
    const outputIndex = this._compiled.device.getDescriptorIndex(output, 'uav');
    const constants = this.constants || [acceleration.srvIndex, outputIndex, this.width, this.height];
    if (this.mode === 'rtpso') {
      encoder.dispatchRays({
        pipeline: this._compiled.pipeline, output, width: this.width, height: this.height,
        depth: 1, constants,
      });
    } else {
      const descriptor = {
        pipeline: this._compiled.pipeline,
        workgroups: [Math.ceil(this.width / 8), Math.ceil(this.height / 8), 1],
        constants,
      };
      if (this.asyncCompute) encoder.dispatchAsyncCompute(descriptor);
      else encoder.dispatchCompute(descriptor);
    }
    return this;
  }

  dispose() {
    if (!this._compiled) return;
    this._device?.destroy(this._compiled.pipeline);
    for (const shader of Object.values(this._compiled.shaders || {})) this._device?.destroy(shader);
    if (this._compiled.shader) this._device?.destroy(this._compiled.shader);
    if (this._ownedOutput) this._device?.destroy(this._ownedOutput);
    this._ownedOutput = null;
    this._compiled = null;
  }
}
