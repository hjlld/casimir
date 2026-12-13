import {
  CASIMIR_GPU_FRAME_OP,
  CASIMIR_GPU_USAGE,
  CASIMIR_RASTER_FLAGS,
  CASIMIR_TEXTURE_USAGE,
  isNativeGpuAvailable,
  requestCasimirGpuDevice,
  type CasimirAnyHandle,
  type CasimirErrorCode,
  type CasimirGpuError,
  type CasimirRecorderAudioTrackDescriptor,
  type CasimirRecorderStats,
  type CasimirRawGpuCommand,
} from './index.js';

const gpu = requestCasimirGpuDevice();
const native = isNativeGpuAvailable();

const adapter = gpu.getAdapterInfo();
const bindlessHardware: boolean = adapter.features.bindlessSm66;
const bindlessApi: boolean = adapter.apiSupport.bindlessSm66;
const bufferUavApi: boolean = adapter.apiSupport.bufferUav;
const textureWriteApi: boolean = adapter.apiSupport.textureWrite;
const constantsLimit: number = adapter.limits.maxConstantDwords;
const bindlessLimit: number = adapter.limits.maxBindlessResources;
const serAvailable: boolean = adapter.apiSupport.rtExtensions.ser;
const directStorageBackend: string = adapter.apiSupport.directStorageBackend;
const gdeflateSupported: boolean = adapter.apiSupport.gdeflateSupported;
void bindlessHardware;
void bindlessApi;
void bufferUavApi;
void textureWriteApi;
void constantsLimit;
void bindlessLimit;
void serAvailable;
void directStorageBackend;
void gdeflateSupported;

const vertices = new Float32Array([
  -1, -1, 0,
   1, -1, 0,
   0,  1, 0,
]);
const indices = new Uint32Array([0, 1, 2]);

const vertexBuffer = gpu.createBuffer({
  size: vertices.byteLength,
  usage: CASIMIR_GPU_USAGE.VERTEX | CASIMIR_GPU_USAGE.RT_BUILD,
  data: vertices,
});
const indexBuffer = gpu.createBuffer({
  size: indices.byteLength,
  usage: CASIMIR_GPU_USAGE.INDEX | CASIMIR_GPU_USAGE.RT_BUILD,
  data: indices,
});
const storage = gpu.createBuffer({
  size: 256,
  usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
});
const hdr = gpu.createTexture({ width: 64, height: 64, format: 'rgba16float' });
const albedo = gpu.createTexture({
  width: 32,
  height: 32,
  format: 'bc7-unorm',
  usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
});

const blas = gpu.createBLAS({
  vertexBuffer,
  vertexCount: 3,
  indexBuffer,
  indexCount: 3,
});

const offsetBlas = gpu.createBLAS({
  vertexBuffer,
  vertexByteOffset: 32,
  vertexStride: 32,
  vertexCount: 3,
  indexBuffer,
  indexByteOffset: 16,
  indexCount: 3,
  opaque: false,
  geometryFlags: 1,
});

const srgbTexture = gpu.createTexture({
  width: 8,
  height: 8,
  format: 'bc7-unorm-srgb',
  mipLevels: 4,
});

void offsetBlas;
void srgbTexture;
const tlas = gpu.createTLAS({
  instances: [{ blas, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }],
});
const shader = gpu.createShaderModule({
  hlsl: '[numthreads(8,8,1)] void CSMain() {}',
  entryPoint: 'CSMain',
  target: 'cs_6_5',
});
const halfShader = gpu.createShaderModule({
  hlsl: '[numthreads(1,1,1)] void CSMain() {}',
  entryPoint: 'CSMain',
  target: 'cs_6_6',
  options: { enable16BitTypes: true, hlslVersion: '2021', optimizationLevel: 2 },
});
const pipeline = gpu.createComputePipeline({ shader });
const bindlessPipeline = gpu.createComputePipeline({ shader, bindless: true });
const meshShader = gpu.createShaderModule({
  hlsl: '[outputtopology("triangle")] [numthreads(1,1,1)] void MSMain() {}',
  entryPoint: 'MSMain',
  target: 'ms_6_6',
});
const pixelShader = gpu.createShaderModule({
  hlsl: 'float4 PSMain() : SV_Target { return 1; }',
  entryPoint: 'PSMain',
  target: 'ps_6_6',
});
const transpiledGlsl = gpu.createShaderModule({
  source: 'void main(){ gl_Position = vec4(0.0); }',
  sourceLang: 'glsl-es-300',
  targetLang: 'hlsl-sm66',
  stage: 'vertex',
  entryPoint: 'main',
  security: {
    validateSyntaxAndTypes: true,
    enforceRobustBoundsClamping: true,
    maxSourceBytes: 262144,
    maxLoopDepth: 32,
  },
});
const meshPipeline = gpu.createMeshPipeline({
  meshShader,
  pixelShader,
  colorFormats: ['rgba8unorm'],
  depthFormat: 'depth32float',
  rasterFlags: CASIMIR_RASTER_FLAGS.ROV | CASIMIR_RASTER_FLAGS.CONSERVATIVE,
});
const anyHandles: CasimirAnyHandle[] = [
  vertexBuffer.handle,
  hdr.handle,
  shader.handle,
  blas.handle,
  tlas.handle,
  pipeline.handle,
  meshPipeline.handle,
];
void anyHandles;
const rtPipeline = gpu.createRtPipeline({
  rayGenShader: shader,
  missShader: shader,
  closestHitShader: shader,
  maxPayloadBytes: 16,
  maxAttributeBytes: 8,
  maxTraceRecursionDepth: 2,
});
const hardwareRecorder = gpu.createHardwareRecorder({
  width: 256,
  height: 256,
  fps: 60,
  codec: 'hevc',
  hdr10Bit: true,
  bitrateMbps: 18,
  outputUri: 'casimir-asset://test/type-test.mp4',
});
const recorderStats: CasimirRecorderStats =
  hardwareRecorder.getStats();
const voiceTrack: CasimirRecorderAudioTrackDescriptor = {
  assetUri: 'casimir-asset://test/voice.wav',
  startSec: 0.25,
  volume: 1,
  loop: false,
};
const addedTrack: boolean = hardwareRecorder.addAudioTrack(voiceTrack);
const addedTrackLowLevel: boolean =
  gpu.addRecorderAudioTrack(hardwareRecorder, {
    assetUri: 'casimir-asset://test/bgm.mp3',
    volume: 0.35,
    loop: true,
  });
const zeroCopy: boolean = recorderStats.zeroCopyInput;
const videoTexture = gpu.createVideoTexture(
  'casimir-asset://test/clip.mp4',
  {
    width: 1920,
    height: 1080,
    frameIndex: 12,
    colorMetadata: {
      transfer: 'pq',
      primaries: 'bt2020',
      masteringMaxLuminance: 1000,
    },
  },
);
const extendedHandles: CasimirAnyHandle[] = [
  rtPipeline.handle,
  hardwareRecorder.handle,
  videoTexture.handle,
];
void extendedHandles;
gpu.createCommandEncoder()
  .compositeToCanvas({ source: videoTexture, mode: 'replace' })
  .submit(false);
const asyncFence = gpu.createFence(0);
const transientA = gpu.createTransientTexture({
  width: 256, height: 256, format: 'rgba8unorm',
  usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.STORAGE,
  aliasGroup: 1, lifetimeStartPass: 0, lifetimeEndPass: 2,
});
const transientB = gpu.createTransientTexture({
  width: 256, height: 256, format: 'rgba8unorm',
  usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.STORAGE,
  aliasGroup: 1, lifetimeStartPass: 3, lifetimeEndPass: 5,
});
const memoryStats = gpu.getMemoryStats();
const transientSaved: number = memoryStats.transientSavedBytes;
const assetQueued: boolean = gpu.loadAssetToBuffer(
  'casimir-asset://test/hero.bin',
  storage,
  { bufferOffset: 0, fileOffset: 0, byteSize: 64 },
);
const assetTextureQueued: boolean = gpu.loadAssetToTexture(
  'casimir-asset://test/hero.rgba',
  hdr,
  {
    width: 16,
    height: 16,
    bytesPerRow: 256,
    byteSize: 4096,
    compression: 'gdeflate',
    uncompressedSize: 4096,
  },
);
const bindlessSrv: number = gpu.getDescriptorIndex(tlas, 'srv');
const bindlessUav: number = gpu.getDescriptorIndex(hdr, 'uav');
// @ts-expect-error Shader modules do not own bindless resource descriptors.
gpu.getDescriptorIndex(shader, 'srv');

const commands: CasimirRawGpuCommand[] = [{
  op: 'dispatch',
  pipeline,
  srvs: [tlas],
  uavs: [hdr],
  workgroups: [8, 8, 1],
  constants: new Uint32Array(64),
}];
gpu.submitCommands(commands, true);
gpu.submitBinaryCommands(new Uint32Array(16), true);
gpu.submitBinaryCommands(new Uint8Array(64));
gpu.submitBinaryCommands(new ArrayBuffer(64), false);
void CASIMIR_GPU_FRAME_OP.DISPATCH_COMPUTE;
gpu.writeTexture(albedo, { width: 32, height: 32, bytesPerRow: 128 }, new Uint8Array(1024));

gpu.createCommandEncoder()
  .updateTLAS(tlas, [{ blas }])
  .dispatchCompute({ pipeline, srvs: [tlas], uavs: [hdr], workgroups: [8, 8, 1] })
  .compositeToCanvas({ source: hdr, mode: 'replace', opacity: 1 })
  .submit(true);

const recorderAccepted: boolean = hardwareRecorder.recordTexture(hdr, 1);
const recorderFinished: boolean = hardwareRecorder.finish();
// @ts-expect-error Shader handles cannot be submitted as recorder frames.
hardwareRecorder.recordTexture(shader);

gpu.createCommandEncoder()
  .dispatchAsyncCompute({ pipeline: bindlessPipeline, workgroups: [1,1,1] })
  .queueSignal('async', asyncFence, 1)
  .queueWait('direct', asyncFence, 1)
  .submit(true);

gpu.createCommandEncoder()
  .dispatchRays({
    pipeline: rtPipeline,
    output: hdr,
    width: 256,
    height: 256,
    constants: new Uint32Array([10, 20]),
  })
  .compositeToCanvas({ source: hdr, mode: 'replace' })
  .submit(true);

gpu.createCommandEncoder()
  .beginRenderPass({
    colors: [{ texture: hdr, loadOp: 'clear', clear: [0, 0, 0, 1] }],
    depth: { texture: albedo, loadOp: 'clear', clear: 1 },
  })
  .dispatchMesh({ pipeline: meshPipeline, workgroups: [1, 1, 1] })
  .executeIndirect({
    kind: 'mesh',
    pipeline: meshPipeline,
    argsBuffer: storage,
    maxCommandCount: 8,
  })
  .endRenderPass()
  .submit(true);

// @ts-expect-error A texture handle cannot be passed to writeBuffer.
gpu.writeBuffer(hdr, 0, new Uint8Array(4));
// @ts-expect-error A texture handle cannot be used as BLAS vertex data.
gpu.createBLAS({ vertexBuffer: hdr, vertexCount: 3, indexCount: 0 });
// @ts-expect-error A buffer handle cannot be used as a compute shader.
gpu.createComputePipeline({ shader: storage });
// @ts-expect-error Workgroups require exactly three entries.
commands.push({ op: 'dispatch', pipeline, workgroups: [1, 1] });

const error: CasimirGpuError | null = await gpu.popErrorScope(3);
const code: CasimirErrorCode | undefined = error?.code;
void code;
void native;
void bindlessSrv;
void bindlessUav;
void transientSaved;
void assetQueued;
void assetTextureQueued;
void recorderAccepted;
void recorderFinished;
void addedTrack;
void addedTrackLowLevel;
void zeroCopy;
void videoTexture;

if (window.casimir?.gpu) {
  window.casimir.gpu.pushErrorScope('shader-compilation');
}
const clearedLastError: boolean = gpu.clearLastError();
void clearedLastError;

gpu.destroy(hdr);
gpu.destroy(albedo);
gpu.destroy(storage);
gpu.destroy(pipeline);
gpu.destroy(bindlessPipeline);
gpu.destroy(meshPipeline);
gpu.destroy(rtPipeline);
gpu.destroy(asyncFence);
gpu.destroy(transientA);
gpu.destroy(transientB);
gpu.destroy(meshShader);
gpu.destroy(pixelShader);
gpu.destroy(shader);
gpu.destroy(halfShader);
gpu.destroy(tlas);
gpu.destroy(blas);
gpu.destroy(indexBuffer);
gpu.destroy(vertexBuffer);
