import {
  BufferUsage, CBufferPacker, TextureUsage,
} from '@casimir-gpu/gpu';
import {
  DataTexture, Mesh, MeshStandardMaterial, PlaneGeometry,
} from '@casimir-gpu/three';
import { startSample } from './sample-runtime.mjs';

const WIDTH = 128;
const HEIGHT = 72;
let compute;
const state = await startSample({
  color: 0x39b8c9,
  async prepare({ device, scene, state: sample }) {
    const shader = device.createShaderModule({
      stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6',
      source: `cbuffer Params : register(b0) { uint4 gParams[16]; };
        [numthreads(8,8,1)] void CSMain(uint3 id : SV_DispatchThreadID) {
          if (id.x >= gParams[0].z || id.y >= gParams[0].w) return;
          StructuredBuffer<float4> parameters = ResourceDescriptorHeap[gParams[0].x];
          RWTexture2D<float4> outputTexture = ResourceDescriptorHeap[gParams[0].y];
          float2 uv = (id.xy + 0.5) / float2(gParams[0].z, gParams[0].w);
          float wave = 0.25 + 0.75 * abs(sin((uv.x + uv.y) * 6.28318));
          float3 color = parameters[0].rgb * wave;
          outputTexture[id.xy] = float4(color, 1);
        }`,
    });
    await device.waitForShader(shader);
    const pipeline = device.createComputePipeline({ shader, bindless: true });
    const texture = device.createTexture({
      width: WIDTH, height: HEIGHT, format: 'rgba16float', bindless: true,
      usage: TextureUsage.STORAGE | TextureUsage.SAMPLED,
      label: 'Sample01 compute-generated HDR texture',
    });
    const parameters = device.createBuffer({
      sizeBytes: 64, usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
      label: 'Sample01 CBufferPacker parameters',
    });
    const packer = new CBufferPacker({
      ok: true,
      cbuffers: [{
        name: 'Params', bindPoint: 0, sizeBytes: 16,
        vars: [{ name: 'tint', startOffset: 0, sizeBytes: 16,
          varType: 'float', rows: 1, columns: 4 }],
      }],
    }, { name: 'Params', bindPoint: 0 });
    packer.set('tint', [0.12, 0.72, 0.96, 1]);
    if (!packer.writeToBuffer(device, parameters)) throw new Error('Sample01 parameter upload failed');
    const fence = device.createFence(0);
    const constants = new Uint32Array([
      device.getDescriptorIndex(parameters, 'srv'),
      device.getDescriptorIndex(texture, 'uav'), WIDTH, HEIGHT,
    ]);
    const view = new DataTexture(new Uint8Array(0), WIDTH, HEIGHT);
    view.gpuResource = texture;
    view.needsUpdate = false;
    const surface = new Mesh(new PlaneGeometry(2.4, 1.35), new MeshStandardMaterial({
      color: 0xffffff, map: view, emissive: 0x333333, emissiveMap: view,
      roughness: 0.3, metalness: 0.05,
    }));
    surface.position.set(0, 0, 0.5);
    scene.add(surface);
    compute = { device, pipeline, texture, parameters, fence, constants };
    sample.bindless = {
      backend: 'd3d12', pipelineHandle: pipeline.handle,
      textureHandle: texture.handle, parameterHandle: parameters.handle,
      fenceHandle: fence.handle, descriptorIndices: [...constants.slice(0, 2)],
      dispatchesExecuted: 0,
    };
  },
});

state.update = () => {
  const value = ++state.bindless.dispatchesExecuted;
  const submitted = compute.device.createCommandEncoder().dispatchAsyncCompute({
    pipeline: compute.pipeline, workgroups: [Math.ceil(WIDTH / 8), Math.ceil(HEIGHT / 8), 1],
    constants: compute.constants,
  }).queueSignal('compute', compute.fence, value).queueWait('direct', compute.fence, value)
    .submit(true);
  if (!submitted) throw new Error('Sample01 bindless compute submission failed');
};
