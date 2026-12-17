if (typeof globalThis !== 'undefined') globalThis.__casimirOpenSdkActive = true;
// @casimir-gpu/gpu — Tier 1 W3C-WebGPU-Idiomatic Atomic Native GPU API
// Exposes direct DX12 / DXR 1.1 / HLSL SM 6.5+ JIT / DLSS-RR / FSR 3.1 primitives.
// Graceful zero-error no-op fallback in standard browsers.

import { BinaryCommandEncoder } from '@casimir-gpu/gpu/binary-command-encoder';

export { BinaryCommandEncoder } from '@casimir-gpu/gpu/binary-command-encoder';
export { CBufferPacker } from '@casimir-gpu/gpu/cbuffer-packer';

export const BufferUsage = Object.freeze({
  STORAGE: 1 << 0,
  INDEX: 1 << 1,
  VERTEX: 1 << 2,
  RT_BUILD: 1 << 3,
  COPY_DST: 1 << 4,
  COPY_SRC: 1 << 5,
  INDIRECT_ARGUMENT: 1 << 6,
});

export const TextureUsage = Object.freeze({
  SAMPLED: 1 << 0,
  STORAGE: 1 << 1,
  RENDER_ATTACHMENT: 1 << 2,
  DEPTH_STENCIL: 1 << 3,
  SHADING_RATE: 1 << 4,
  COPY_DST: 1 << 5,
});

export const RasterFlags = Object.freeze({
  CONSERVATIVE: 1 << 0,
  ROV: 1 << 1,
  WIREFRAME: 1 << 2,
});

export const BlasFlags = Object.freeze({
  PREFER_FAST_BUILD: 1 << 0,
  ALLOW_UPDATE: 1 << 1,
});

export const CompositeMode = Object.freeze({
  REPLACE: 0,
  ALPHA: 1,
  ADDITIVE: 2,
  MULTIPLY: 3,
  PRESERVE_SOURCE_ALPHA: 1 << 8,
});
export const DenoiserBackend = Object.freeze({
  TEMPORAL: 0, FSR3: 1, DLSS_RR: 2, DLSS_SR: 3,
});
export const ShadingRate = Object.freeze({
  RATE_1X1: 0, RATE_1X2: 1, RATE_2X1: 4, RATE_2X2: 5,
  RATE_2X4: 6, RATE_4X2: 9, RATE_4X4: 10,
});
export const ShadingRateCombiner = Object.freeze({
  PASSTHROUGH: 0, OVERRIDE: 1, MIN: 2, MAX: 3, SUM: 4,
});
export const VertexFormat = Object.freeze({
  FLOAT: 0, FLOAT2: 1, FLOAT3: 2, FLOAT4: 3,
  UINT: 4, UINT2: 5, UINT3: 6, UINT4: 7, UCHAR4_NORMALIZED: 8,
});
export const DepthFunc = Object.freeze({
  NEVER: 0, LESS: 1, EQUAL: 2, LESS_EQUAL: 3,
  GREATER: 4, NOT_EQUAL: 5, GREATER_EQUAL: 6, ALWAYS: 7,
});
export const CullMode = Object.freeze({ NONE: 0, FRONT: 1, BACK: 2 });
export const BlendMode = Object.freeze({ OPAQUE: 0, ALPHA: 1, ADDITIVE: 2 });
export const GpuTextureFormat = Object.freeze({
  RGBA8_UNORM: 0, RGBA16_FLOAT: 1, R32_FLOAT: 2, RG16_FLOAT: 3,
  BGRA8_UNORM: 4, R32_UINT: 5, RG32_UINT: 6, R8_UINT: 7, D32_FLOAT: 8,
  BC6H_UF16: 9, BC7_UNORM: 10, BC1_UNORM: 11, BC1_UNORM_SRGB: 12, BC3_UNORM: 13,
  INVALID: 0xffffffff,
});

export const FrameOpcode = Object.freeze({
  CREATE_BLAS: 7,
  BEGIN_RENDER_PASS: 20,
  END_RENDER_PASS: 21,
  DISPATCH_MESH: 22,
  EXECUTE_INDIRECT: 23,
  QUEUE_SIGNAL: 25,
  QUEUE_WAIT: 26,
  DISPATCH_ASYNC_COMPUTE: 27,
  DISPATCH_RAYS: 30,
  ACQUIRE_TRANSIENT_TEXTURE: 37,
  RELEASE_TRANSIENT_TEXTURE: 38,
  DISPATCH_COMPUTE: 11,
  RUN_DENOISER: 12,
  COMPOSITE_CANVAS: 13,
  UPDATE_TLAS: 9,
  TIMESTAMP_MARKER: 39,
  UPDATE_BLAS: 40,
  READBACK_BUFFER: 41,
  SET_VIEWPORT_SCISSOR: 43,
  CREATE_GRAPHICS_PIPELINE: 44,
  DRAW_INDEXED: 45,
  RUN_RESTIR_DI: 15,
  RUN_RESTIR_GI: 16,
});

const CANVAS_COLOR_FALLBACK = 0xFFFFFF01;
const CANVAS_DEPTH_FALLBACK = 0xFFFFFF02;

function getRawGpu() {
  if (typeof globalThis === 'undefined') return null;
  const c = globalThis.casimir || globalThis.chromeUnlimited;
  return c && c.gpu ? c.gpu : null;
}

function unwrap(res) {
  if (res && typeof res === 'object' && typeof res.handle === 'number') {
    return res.handle;
  }
  return typeof res === 'number' ? res : 0;
}

function normalizeTextureFormat(value) {
  const format = String(value ?? '').toLowerCase().replace(/[_\s-]/g, '');
  if (format === 'd32float' || format === 'depth32float') return 'depth32float';
  if (format === 'd32floats8uint' || format === 'depth32floatstencil8') return 'depth32float-stencil8';
  if (format === 'rgba32float') return 'rgba32float';
  if (format === 'rg32float') return 'rg32float';
  return value;
}

function normalizeStencilCompare(value, fallback = 'always') {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const numeric = Math.trunc(value);
    if (numeric >= 1 && numeric <= 8) return numeric;
    if (numeric >= 512 && numeric <= 519) return numeric - 511;
  }
  const names = {
    never: 1,
    less: 2,
    equal: 3,
    'less-equal': 4,
    lessequal: 4,
    greater: 5,
    'not-equal': 6,
    notequal: 6,
    'greater-equal': 7,
    greaterequal: 7,
    always: 8,
  };
  return names[String(value ?? fallback).toLowerCase()] ?? 8;
}

function normalizeStencilOp(value, fallback = 'keep') {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const numeric = Math.trunc(value);
    if (numeric >= 1 && numeric <= 8) return numeric;
    const threeOps = {
      0: 2,
      7680: 1,
      7681: 3,
      7682: 4,
      7683: 5,
      5386: 6,
      34055: 7,
      34056: 8,
    };
    if (threeOps[numeric] !== undefined) return threeOps[numeric];
  }
  const names = {
    keep: 1,
    zero: 2,
    replace: 3,
    increment: 4,
    'increment-clamp': 4,
    decrement: 5,
    'decrement-clamp': 5,
    invert: 6,
    'increment-wrap': 7,
    'decrement-wrap': 8,
  };
  return names[String(value ?? fallback).toLowerCase()] ?? 1;
}

function makeResource(raw, kind, handle) {
  let destroyed = false;
  return {
    get handle() { return handle; },
    get kind() { return kind; },
    destroy() {
      if (destroyed || !handle) return false;
      destroyed = true;
      return raw ? !!raw.destroy(handle) : false;
    },
  };
}

function makeHardwareRecorder(raw, handle) {
  const resource = makeResource(raw, 'recorder', handle);
  let audioTrackCount = 0;
  return {
    ...resource,
    get audioTrackCount() { return audioTrackCount; },
    addAudioTrack(desc = {}) {
      if (!raw || typeof raw.addRecorderAudioTrack !== 'function' ||
          !resource.handle) {
        return false;
      }
      const accepted = !!raw.addRecorderAudioTrack(resource.handle, {
        assetUri: String(desc.assetUri ?? ''),
        startSec: Number(desc.startSec ?? 0),
        volume: Number(desc.volume ?? 1),
        loop: desc.loop === true,
      });
      if (accepted) audioTrackCount++;
      return accepted;
    },
    recordTexture(texture, frameIndex = 0) {
      if (!raw || typeof raw.recordTexture !== 'function' || !resource.handle) {
        return false;
      }
      return !!raw.recordTexture(
        resource.handle, unwrap(texture), frameIndex || 0,
      );
    },
    finish() {
      if (!raw || typeof raw.finishHardwareRecorder !== 'function' ||
          !resource.handle) {
        return false;
      }
      return !!raw.finishHardwareRecorder(resource.handle);
    },
    getStats() {
      if (!raw || typeof raw.getRecorderStats !== 'function' ||
          !resource.handle) {
        return {
          backend:'unavailable',
          zeroCopyInput:false,
          cpuPixelReadback:false,
          encodedFrames:0,
          droppedFrames:0,
          avgEncodeMs:0,
          codec:'',
          hdr10Bit:false,
        };
      }
      return raw.getRecorderStats(resource.handle);
    },
  };
}

export function isNativeGpuSupported() {
  return !!getRawGpu();
}

export class NativeGpuDevice {}

export function requestNativeDevice(options = {}) {
  const raw = getRawGpu();
  const isNative = !!raw;
  const fallbackScopes = [];
  let lastCreatedShader = 0;
  let boundCanvas = null;
  let boundGl = null;
  let auxiliaryCanvas = null;
  let auxiliaryGl = null;

  const drainCanvas = (gl) => {
    if (!gl || gl.isContextLost?.() === true) return false;
    try {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 1, 1);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      return true;
    } catch {
      return false;
    }
  };
  const destroyAuxiliaryCanvas = () => {
    if (!auxiliaryCanvas) return;
    try { auxiliaryCanvas.remove(); } catch {}
    try { auxiliaryGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.(); } catch {}
    auxiliaryCanvas.width = 0; auxiliaryCanvas.height = 0;
    auxiliaryCanvas = null; auxiliaryGl = null;
  };
  const ensureAuxiliaryCanvas = () => {
    if (auxiliaryGl || typeof document === 'undefined' || !document.body ||
        typeof document.createElement !== 'function') return auxiliaryGl;
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:64px;opacity:0.004;pointer-events:none;z-index:-2147483648';
    document.body.appendChild(canvas);
    auxiliaryCanvas = canvas;
    auxiliaryGl = canvas.getContext('webgl2', { antialias: false });
    device.setTargetCanvasSize?.(64, 64);
    return auxiliaryGl;
  };
  const bindCanvas = (canvas) => {
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, stencil: false });
    boundCanvas = canvas; boundGl = gl;
    destroyAuxiliaryCanvas();
    device.setTargetCanvasSize?.(Math.max(1, canvas.width || 1), Math.max(1, canvas.height || 1));
    return !!gl;
  };
  const pumpFrame = () => {
    const gl = (!boundCanvas ? ensureAuxiliaryCanvas() : boundGl);
    return drainCanvas(gl);
  };

  const device = {
    isNative,
    get backend() {
      const api = String(raw?.getAdapterInfo?.()?.api ?? '').toLowerCase();
      if (api.includes('d3d12') || api === '12') return 'd3d12';
      if (api.includes('vulkan')) return 'vulkan';
      if (api.includes('metal')) return 'metal';
      return 'unsupported';
    },
    get canvasColor() { return raw ? raw.CANVAS_COLOR : CANVAS_COLOR_FALLBACK; },
    get canvasDepth() { return raw ? raw.CANVAS_DEPTH : CANVAS_DEPTH_FALLBACK; },
    CANVAS_COLOR: raw ? raw.CANVAS_COLOR : CANVAS_COLOR_FALLBACK,
    CANVAS_DEPTH: raw ? raw.CANVAS_DEPTH : CANVAS_DEPTH_FALLBACK,
    bindCanvas,
    pumpFrame,

    reset() {
      return raw ? !!raw.reset() : false;
    },

    getResetGeneration() {
      if (!raw || typeof raw.getResetGeneration !== 'function') return 0;
      return Number(raw.getResetGeneration()) >>> 0;
    },

    getAdapterInfo() {
      if (raw) return raw.getAdapterInfo();
      return {
        valid: false,
        vendorId: 0,
        api: 'none',
        dxrTier: 0,
        shaderModel: 0,
        maxBufferBytesMB: 0,
        activeResourceCount: 0,
        framesExecuted: 0,
        deviceName: 'Standard Browser (Native GPU Unavailable)',
        features: {
          dxr: false,
          dlss: false,
          dlssRayReconstruction: false,
          fsr3: false,
          fsr3FrameGen: false,
          dxcJit: false,
          meshShader: false,
          bindlessSm66: false,
          int64TypedAtomics: false,
          int64GroupSharedAtomics: false,
          waveOps: false,
          nativeFp16: false,
          vrsTier2: false,
          asyncCompute: false,
          executeIndirectCount: false,
          directStorage: false,
          rov: false,
          conservativeRaster: false,
          videoEncode: false,
          videoDecode: false,
        },
        apiSupport: {
          compute: false,
          bufferUav: false,
          textureWrite: false,
          dxrRayQuery: false,
          webGpuZeroCopy: false,
          restirDi: false,
          restirGi: false,
          bindlessSm66: false,
          meshShader: false,
          executeIndirectCount: false,
          vrsTier2: false,
          asyncCompute: false,
          transientPool: false,
          directStorage: false,
          videoEncode: false,
          videoDecode: false,
          rtpso: false,
          rtExtensions: { ser:false, omm:false },
          directStorageBackend: 'unavailable',
          gdeflateSupported: false,
        },
        limits: {
          maxBufferBytesMB: 0,
          maxConstantDwords: 64,
          resourceBindingTier: 0,
          shadingRateImageTileSize: 0,
          maxSrvDescriptors: 0,
          maxUavDescriptors: 0,
          maxBindlessResources: 0,
        },
      };
    },

    getLastShaderDiag(shader = null) {
      const expected = unwrap(shader) || lastCreatedShader;
      const diag = raw ? raw.getLastShaderDiag() : {
        seq: 0, shaderHandle: 0, ok: true, warningCount: 0, message: '',
      };
      if (expected && Number(diag?.shaderHandle) !== expected) {
        const reflection = raw?.getShaderReflection?.(expected);
        if (reflection?.ok === true && Number(reflection.shaderHandle ?? expected) === Number(expected)) {
          return { seq: 1, shaderHandle: expected, ok: true, warningCount: 0, message: '' };
        }
        if (reflection?.ok === false && reflection.failed === true) {
          return { seq: 1, shaderHandle: expected, ok: false, warningCount: 0,
            message: String(reflection.error || 'Shader compilation failed') };
        }
        return {
          ...diag,
          ok: false,
          expectedShaderHandle: expected,
          staleDiagnostic: true,
          message: `Shader diagnostic belongs to handle ${diag?.shaderHandle ?? 0}, not ${expected}`,
        };
      }
      return diag;
    },

    async waitForShader(shader, options = {}) {
      const maxFrames = Math.max(1, Math.trunc(Number(options.maxFrames) || 240));
      const label = String(options.label || 'Shader');
      let lastDiagnostic = null;
      for (let frame = 0; frame < maxFrames; frame++) {
        const diagnostic = device.getLastShaderDiag(shader);
        lastDiagnostic = diagnostic;
        if (diagnostic?.ok === true && !diagnostic.staleDiagnostic) {
          return { diagnostic, reflection: device.getShaderReflection(shader) };
        }
        if (diagnostic?.ok === false && !diagnostic.staleDiagnostic) {
          const error = new Error(`${label} compilation failed: ${diagnostic.message || diagnostic.error || 'unknown DXC error'}`);
          error.name = 'ShaderCompilationError'; error.diagnostic = diagnostic; throw error;
        }
        device.pumpFrame();
        await new Promise((resolve) => typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 0));
      }
      const error = new Error(`${label} compilation diagnostic timed out`);
      error.name = 'ShaderCompilationError'; error.diagnostic = lastDiagnostic; throw error;
    },

    getShaderReflection(shader) {
      if (!raw || typeof raw.getShaderReflection !== 'function') return null;
      return raw.getShaderReflection(unwrap(shader));
    },

    getLastError() {
      if (raw) return raw.getLastError();
      return {
        seq: 0,
        code: 'E_OK',
        category: 'validation',
        phase: '',
        context: '',
        message: '',
      };
    },

    getErrorHistory(sinceSeq = 0) {
      if (raw && typeof raw.getErrorHistory === 'function') {
        return raw.getErrorHistory(Math.max(0, Number(sinceSeq) || 0));
      }
      return { errorSeq: 0, recentErrors: [] };
    },

    clearLastError() {
      if (!raw || typeof raw.clearLastError !== 'function') return false;
      return !!raw.clearLastError();
    },

    getDescriptorIndex(handle, viewType = 'srv') {
      if (!raw || typeof raw.getDescriptorIndex !== 'function') return 0;
      const nativeHandle = unwrap(handle);
      if (!nativeHandle) {
        throw new Error(
          `getDescriptorIndex received an empty resource handle (${viewType})`,
        );
      }
      return raw.getDescriptorIndex(
        nativeHandle,
        viewType === 'uav' ? 'uav' : 'srv',
      );
    },

    pushErrorScope(filter = 'validation') {
      if (raw && typeof raw.pushErrorScope === 'function') {
        raw.pushErrorScope(filter);
      } else {
        fallbackScopes.push(filter);
      }
    },

    popErrorScope(waitFrames = 3) {
      if (raw && typeof raw.popErrorScope === 'function') {
        return raw.popErrorScope(waitFrames);
      }
      fallbackScopes.pop();
      return Promise.resolve(null);
    },

    createBuffer(desc = {}) {
      const h = raw ? raw.createBuffer({
        ...desc,
        size: desc.size ?? desc.sizeBytes ?? 0,
      }) : 0;
      return makeResource(raw, 'buffer', h);
    },

    writeBuffer(buffer, offsetBytes, data) {
      if (!raw) return false;
      return !!raw.writeBuffer(unwrap(buffer), offsetBytes || 0, data);
    },

    loadAssetToBuffer(assetUri, dstBuffer, options = {}) {
      if (!raw || typeof raw.loadAssetToBuffer !== 'function') return false;
      return !!raw.loadAssetToBuffer(
        String(assetUri || ''),
        unwrap(dstBuffer),
        {
          bufferOffset: options.bufferOffset || 0,
          fileOffset: options.fileOffset || 0,
          byteSize: options.byteSize || 0,
          compression: options.compression || 'none',
          uncompressedSize: options.uncompressedSize || 0,
        },
      );
    },

    loadAssetToTexture(assetUri, dstTexture, options = {}) {
      if (!raw || typeof raw.loadAssetToTexture !== 'function') return false;
      return !!raw.loadAssetToTexture(
        String(assetUri || ''),
        unwrap(dstTexture),
        {
          mipLevel: options.mipLevel || 0,
          arrayLayer: options.arrayLayer || 0,
          originX: options.originX || 0,
          originY: options.originY || 0,
          width: options.width || 0,
          height: options.height || 0,
          bytesPerRow: options.bytesPerRow || 0,
          fileOffset: options.fileOffset || 0,
          byteSize: options.byteSize || 0,
          compression: options.compression || 'none',
          uncompressedSize: options.uncompressedSize || 0,
        },
      );
    },

    createFence(initialValue = 0) {
      const h = raw && typeof raw.createFence === 'function'
        ? raw.createFence(initialValue) : 0;
      return makeResource(raw, 'fence', h);
    },

    createHardwareRecorder(desc = {}) {
      const h = raw && typeof raw.createHardwareRecorder === 'function'
        ? raw.createHardwareRecorder(desc) : 0;
      return makeHardwareRecorder(raw, h);
    },

    addRecorderAudioTrack(recorder, desc = {}) {
      if (recorder && typeof recorder.addAudioTrack === 'function') {
        return recorder.addAudioTrack(desc);
      }
      if (!raw || typeof raw.addRecorderAudioTrack !== 'function') return false;
      return !!raw.addRecorderAudioTrack(unwrap(recorder), {
        assetUri: String(desc.assetUri ?? ''),
        startSec: Number(desc.startSec ?? 0),
        volume: Number(desc.volume ?? 1),
        loop: desc.loop === true,
      });
    },

    recordTexture(recorder, texture, frameIndex = 0) {
      if (!raw || typeof raw.recordTexture !== 'function') return false;
      return !!raw.recordTexture(
        unwrap(recorder), unwrap(texture), frameIndex || 0,
      );
    },

    finishHardwareRecorder(recorder) {
      if (!raw || typeof raw.finishHardwareRecorder !== 'function') return false;
      return !!raw.finishHardwareRecorder(unwrap(recorder));
    },

    getRecorderStats(recorder) {
      if (!raw || typeof raw.getRecorderStats !== 'function') {
        return {
          backend: 'unavailable',
          zeroCopyInput: false,
          cpuPixelReadback: false,
          encodedFrames: 0,
          droppedFrames: 0,
          avgEncodeMs: 0,
          codec: '',
          hdr10Bit: false,
        };
      }
      return raw.getRecorderStats(unwrap(recorder));
    },

    createVideoTexture(assetUri, desc = {}) {
      const descriptor = {
        width: desc.width || 0,
        height: desc.height || 0,
        frameIndex: desc.frameIndex || 0,
      };
      if (desc.loop !== undefined) descriptor.loop = desc.loop === true;
      if (desc.autoplay !== undefined) {
        descriptor.autoplay = desc.autoplay === true;
      }
      if (desc.muted !== undefined) descriptor.muted = desc.muted === true;
      if (desc.colorMetadata !== undefined) {
        descriptor.colorMetadata = desc.colorMetadata;
      }
      const h = raw && typeof raw.createVideoTexture === 'function'
        ? raw.createVideoTexture(String(assetUri || ''), descriptor)
        : 0;
      return {
        ...makeResource(raw, 'texture', h),
        width: desc.width || 0,
        height: desc.height || 0,
        colorMetadata: desc.colorMetadata,
      };
    },

    createRayTracingPipeline(desc = {}) {
      const create = raw?.createRayTracingPipeline ?? raw?.createRtPipeline;
      const normalized = {
        ...desc,
        rayGenShader: unwrap(desc.rayGenShader),
        missShader: unwrap(desc.missShader),
        closestHitShader: unwrap(desc.closestHitShader),
        anyHitShader: unwrap(desc.anyHitShader),
      };
      const h = typeof create === 'function' ? create.call(raw, normalized) : 0;
      return makeResource(raw, 'pipeline', h);
    },

    createRtPipeline(desc = {}) {
      return device.createRayTracingPipeline(desc);
    },

    updateBLAS(blas, desc = {}) {
      const encoder = device.createCommandEncoder({ binary: true });
      encoder.updateBLAS(blas, desc);
      return encoder.submit(true);
    },

    createTexture(desc = {}) {
      const normalized = desc.format === undefined
        ? desc
        : { ...desc, format: normalizeTextureFormat(desc.format) };
      const h = raw ? raw.createTexture(normalized) : 0;
      return makeResource(raw, 'texture', h);
    },

    createTransientTexture(desc = {}) {
      const normalized = desc.format === undefined
        ? desc
        : { ...desc, format: normalizeTextureFormat(desc.format) };
      const h = raw && typeof raw.createTransientTexture === 'function'
        ? raw.createTransientTexture(normalized) : 0;
      return makeResource(raw, 'texture', h);
    },

    transcodeAndUploadCompressedTexture(data) {
      const h = raw &&
        typeof raw.transcodeAndUploadCompressedTexture === 'function'
        ? raw.transcodeAndUploadCompressedTexture(data)
        : 0;
      return makeResource(raw, 'texture', h);
    },

    decodeAndUploadCompressedTexture(descriptor = {}) {
      const h = raw &&
        typeof raw.decodeAndUploadCompressedTexture === 'function'
        ? raw.decodeAndUploadCompressedTexture(descriptor)
        : 0;
      return makeResource(raw, 'texture', h);
    },

    getCompressedTextureState(texture) {
      if (!raw ||
          typeof raw.getCompressedTextureState !== 'function') {
        return {
          valid: false,
          ready: false,
          failed: true,
          error: 'native compressed transcoder unavailable',
        };
      }
      return raw.getCompressedTextureState(unwrap(texture));
    },

    getMemoryStats() {
      if (raw && typeof raw.getMemoryStats === 'function') return raw.getMemoryStats();
      return {
        valid: false,
        transientHeapBytes: 0,
        transientSavedBytes: 0,
        textureCommittedBytes: 0,
        videoMemoryBudgetBytes: 0,
        videoMemoryUsageBytes: 0,
      };
    },

    getPassTimings() {
      if (!raw || typeof raw.getPassTimings !== 'function') return null;
      return raw.getPassTimings();
    },

    setTargetCanvasSize(width, height) {
      if (!raw || typeof raw.setTargetCanvasSize !== 'function') return false;
      return !!raw.setTargetCanvasSize(
        Math.max(0, Math.trunc(Number(width) || 0)),
        Math.max(0, Math.trunc(Number(height) || 0)),
      );
    },

    writeTexture(texture, desc = {}, data) {
      if (!raw) return false;
      const rawWrite = raw.writeTexture;
      if (typeof rawWrite !== 'function') return false;
      return !!rawWrite(
        unwrap(texture),
        {
          mipLevel: desc.mipLevel || 0,
          arrayLayer: desc.arrayLayer || 0,
          originX: desc.originX || 0,
          originY: desc.originY || 0,
          width: desc.width || 0,
          height: desc.height || 0,
          bytesPerRow: desc.bytesPerRow || 0,
        },
        data,
      );
    },

    importWebGPUTexture(gpuTexture) {
      if (!raw || !gpuTexture) return makeResource(raw, 'texture', 0);
      const h = typeof raw.importWebGPUTexture === 'function'
        ? raw.importWebGPUTexture(gpuTexture)
        : 0;
      return makeResource(raw, 'texture', h);
    },

    importWebGPUBuffer(gpuBuffer) {
      if (!raw || !gpuBuffer) return makeResource(raw, 'buffer', 0);
      const h = typeof raw.importWebGPUBuffer === 'function'
        ? raw.importWebGPUBuffer(gpuBuffer)
        : 0;
      return makeResource(raw, 'buffer', h);
    },

    importWebGpuResource(label, isBuffer = false) {
      if (!raw || typeof raw.importWebGpuResource !== 'function') {
        return makeResource(raw, isBuffer ? 'buffer' : 'texture', 0);
      }
      const h = raw.importWebGpuResource(String(label || ''), !!isBuffer);
      return makeResource(raw, isBuffer ? 'buffer' : 'texture', h);
    },

    createShaderModule(desc = {}) {
      const h = raw ? raw.createShaderModule(desc) : 0;
      lastCreatedShader = Number(h) >>> 0;
      return makeResource(raw, 'shader', h);
    },

    importD3D11SharedTexture() {
      if (!raw || typeof raw.importD3D11SharedTexture !== 'function') {
        return makeResource(raw, 'texture', 0);
      }
      return makeResource(raw, 'texture', raw.importD3D11SharedTexture());
    },

    createGraphicsPipeline(desc = {}) {
      if (!raw || typeof raw.createGraphicsPipeline !== 'function') {
        return makeResource(raw, 'pipeline', 0);
      }
      const h = raw.createGraphicsPipeline({
        ...desc,
        vertexShader: unwrap(desc.vertexShader),
        fragmentShader: unwrap(desc.fragmentShader),
        inputStreams: Array.isArray(desc.inputStreams)
          ? desc.inputStreams.map((stream) => ({
              semanticName: String(stream?.semanticName || ''),
              semanticIndex: Number(stream?.semanticIndex) || 0,
              format: Number(stream?.format) || 0,
              inputSlot: Number(stream?.inputSlot) || 0,
              alignedByteOffset: Number(stream?.alignedByteOffset) || 0,
              stride: Number(stream?.stride) || 0,
              stepRate: Number(stream?.stepRate) || 0,
            }))
          : [],
      });
      return makeResource(raw, 'pipeline', h);
    },

    createBLAS(desc = {}) {
      const flags = (desc.flags || 0) |
        (desc.allowUpdate ? BlasFlags.ALLOW_UPDATE : 0);
      const h = raw
        ? raw.createBLAS({
            vertexBuffer: unwrap(desc.vertexBuffer),
            vertexCount: desc.vertexCount || 0,
            vertexStride: desc.vertexStride || 12,
            vertexByteOffset: desc.vertexByteOffset || 0,
            indexBuffer: unwrap(desc.indexBuffer),
            indexByteOffset: desc.indexByteOffset || 0,
            indexCount: desc.indexCount || 0,
            flags,
            opaque: desc.opaque !== false,
            geometryFlags: desc.geometryFlags,
          })
        : 0;
      return makeResource(raw, 'blas', h);
    },

    createTLAS(desc = {}) {
      const instances = (desc.instances || []).map((inst) => ({
        blas: unwrap(inst.blas),
        instanceId: inst.instanceId ?? 0,
        mask: inst.mask ?? 0xFF,
        flags: inst.flags ?? 0,
        transform: inst.transform ? Array.from(inst.transform) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      }));
      const h = raw ? raw.createTLAS({ instances }) : 0;
      return makeResource(raw, 'tlas', h);
    },

    updateTLAS(tlas, instances = []) {
      if (!raw) return false;
      const mapped = instances.map((inst) => ({
        blas: unwrap(inst.blas),
        instanceId: inst.instanceId ?? 0,
        mask: inst.mask ?? 0xFF,
        flags: inst.flags ?? 0,
        transform: inst.transform ? Array.from(inst.transform) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      }));
      return !!raw.updateTLAS(unwrap(tlas), mapped);
    },

    getBufferReadback() {
      if (!raw || typeof raw.getBufferReadback !== 'function') {
        return null;
      }
      const result = raw.getBufferReadback();
      if (!result || !result.valid) return result ?? null;
      return {
        ...result,
        data: Uint8Array.from(result.data ?? []),
      };
    },

    async readbackBufferAsync(buffer, offsetBytes = 0, sizeBytes = 0, options = {}) {
      const nativeBuffer = unwrap(buffer);
      const nativeOffset = Math.max(0, Math.trunc(Number(offsetBytes) || 0));
      const nativeSize = Math.max(0, Math.trunc(Number(sizeBytes) || 0));
      const maxAttempts = Math.max(1, Math.trunc(Number(options.maxAttempts) || 180));
      const intervalMs = Math.max(0, Number(options.intervalMs) || 16);
      const requestId = Number(options.requestId) || ((Math.random() * 0xFFFFFFFF) >>> 0) || 1;
      if (!raw || !nativeBuffer || !nativeSize ||
          typeof raw.submitBinaryCommands !== 'function') {
        throw new Error('Buffer readback requires an initialized native GPU device');
      }
      const encoder = new BinaryCommandEncoder(
        (bytes, active) => raw.submitBinaryCommands(bytes, active));
      encoder.readbackBuffer(nativeBuffer, { offsetBytes: nativeOffset, dataBytes: nativeSize, requestId });
      if (!encoder.submit(true)) throw new Error('Native GPU rejected the readback command');
      device.pumpFrame();
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const result = raw.getBufferReadback();
        if (result && Number(result.requestId) === requestId) {
          if (Number(result.status) === 2) throw new Error('Native GPU readback failed');
          if (Number(result.status) === 1) {
            const data = result.data instanceof Uint8Array
              ? result.data.slice(0, nativeSize)
              : Uint8Array.from(result.data || []).slice(0, nativeSize);
            if (data.byteLength !== nativeSize) throw new Error('Native GPU returned a short readback');
            return data;
          }
        }
        device.pumpFrame();
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      throw new Error(`Buffer readback request ${requestId} timed out`);
    },

    createComputePipeline(desc = {}) {
      const h = raw ? raw.createComputePipeline({
        shader: unwrap(desc.shader),
        bindless: desc.bindless ? 1 : 0,
      }) : 0;
      return makeResource(raw, 'pipeline', h);
    },

    createMeshPipeline(desc = {}) {
      const h = raw ? raw.createMeshPipeline({
        asShader: unwrap(desc.asShader),
        meshShader: unwrap(desc.meshShader),
        pixelShader: unwrap(desc.pixelShader),
        colorFormats: desc.colorFormats || ['bgra8unorm'],
        depthFormat: desc.depthFormat || 'invalid',
        blendMode: desc.blendMode || 'replace',
        cullMode: desc.cullMode || 'none',
        depthWrite: !!desc.depthWrite,
        depthCompare: desc.depthCompare || 'less',
        rasterFlags: desc.rasterFlags || 0,
        depthBias: Math.trunc(Number(desc.depthBias) || 0),
        slopeScaledDepthBias: Number(desc.slopeScaledDepthBias) || 0,
        depthBiasClamp: Number(desc.depthBiasClamp) || 0,
        colorWrite: desc.colorWrite !== false,
        disableColorWrite: desc.disableColorWrite === true,
        stencilEnable: !!(desc.stencilEnable ?? desc.stencilWrite),
        stencilWrite: desc.stencilWrite === true,
        stencilReadMask: Number(desc.stencilReadMask ?? 0xFF) & 0xFF,
        stencilWriteMask: Number(desc.stencilWriteMask ?? 0xFF) & 0xFF,
        stencilRef: Number(desc.stencilRef ?? 0) & 0xFF,
        stencilFunc: normalizeStencilCompare(
          desc.stencilFunc ?? desc.depthCompare, 'always'),
        stencilFailOp: normalizeStencilOp(
          desc.stencilFailOp ?? desc.stencilFail, 'keep'),
        stencilDepthFailOp: normalizeStencilOp(
          desc.stencilDepthFailOp ?? desc.stencilZFail, 'keep'),
        stencilPassOp: normalizeStencilOp(
          desc.stencilPassOp ?? desc.stencilZPass, 'keep'),
      }) : 0;
      return makeResource(raw, 'pipeline', h);
    },

    destroy(resource) {
      if (!resource) return false;
      if (typeof resource === 'object' && typeof resource.destroy === 'function') {
        return resource.destroy();
      }
      return raw ? !!raw.destroy(unwrap(resource)) : false;
    },

    createCommandEncoder(options = {}) {
      if (options.binary !== false) {
        const encoder = new BinaryCommandEncoder(
          (bytes, active) => raw?.submitBinaryCommands
            ? device.submitBinaryCommands(bytes, active)
            : false);
        return encoder;
      }
      const ops = [];
      const enc = {
        updateBLAS(blas, desc = {}) {
          ops.push({
            op: 'updateBLAS',
            handle: unwrap(blas),
            vertexBuffer: unwrap(desc.vertexBuffer),
            vertexCount: desc.vertexCount || 0,
            vertexStride: desc.vertexStride || 12,
            vertexByteOffset: desc.vertexByteOffset || 0,
            indexBuffer: unwrap(desc.indexBuffer),
            indexByteOffset: desc.indexByteOffset || 0,
            indexCount: desc.indexCount || 0,
            geometryFlags: desc.geometryFlags || 0,
            opaque: desc.opaque !== false,
          });
          return enc;
        },
        updateTLAS(tlas, instances = []) {
          ops.push({
            op: 'updateTLAS',
            handle: unwrap(tlas),
            instances: instances.map((inst) => ({
              blas: unwrap(inst.blas),
              instanceId: inst.instanceId ?? 0,
              mask: inst.mask ?? 0xFF,
              flags: inst.flags ?? 0,
              transform: inst.transform ? Array.from(inst.transform) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
            })),
          });
          return enc;
        },
        readbackBuffer(buffer, desc = {}) {
          ops.push({
            op: 'readbackBuffer',
            buffer: unwrap(buffer),
            offsetBytes: desc.offsetBytes || 0,
            dataBytes: desc.dataBytes || 0,
            requestId: desc.requestId || 0,
          });
          return enc;
        },
        dispatchCompute(desc = {}) {
          const wg = desc.workgroups || [desc.x || 1, desc.y || 1, desc.z || 1];
          ops.push({
            op: 'dispatch',
            pipeline: unwrap(desc.pipeline),
            srvs: (desc.srvs || []).map(unwrap),
            uavs: (desc.uavs || []).map(unwrap),
            x: Math.max(1, wg[0] | 0),
            y: Math.max(1, wg[1] | 0),
            z: Math.max(1, wg[2] | 0),
            constants: desc.constants || null,
          });
          return enc;
        },
        beginRenderPass(desc = {}) {
          ops.push({
            op: 'beginPass',
            colors: (desc.colors || []).map((c) => ({
              texture: unwrap(c.texture),
              loadOp: c.loadOp || 'load',
              clear: c.clear || [0, 0, 0, 1],
            })),
            depth: desc.depth ? {
              texture: unwrap(desc.depth.texture),
              loadOp: desc.depth.loadOp || 'load',
              clear: desc.depth.clear ?? 1,
            } : null,
            stencil: {
              loadOp: desc.stencil?.loadOp ?? desc.stencilLoadOp ?? 'load',
              clear: Number(
                desc.stencil?.clear ?? desc.stencilClear ?? 0) & 0xFF,
            },
            vrs: desc.vrs ? {
              texture: unwrap(desc.vrs.texture),
              baseRate: desc.vrs.baseRate || '1x1',
              combiner: desc.vrs.combiner || 0,
            } : null,
          });
          return enc;
        },
        endRenderPass() {
          ops.push({ op: 'endPass' });
          return enc;
        },
        setViewportScissor(desc = {}) {
          ops.push({
            op: 'setViewportScissor',
            x: Number(desc.x) || 0,
            y: Number(desc.y) || 0,
            width: Number(desc.width) || 1,
            height: Number(desc.height) || 1,
            minDepth: Number(desc.minDepth) || 0,
            maxDepth: Number.isFinite(Number(desc.maxDepth))
              ? Number(desc.maxDepth)
              : 1,
            scissorLeft: Math.trunc(Number(desc.scissorLeft) || 0),
            scissorTop: Math.trunc(Number(desc.scissorTop) || 0),
            scissorRight: Math.trunc(
              Number(desc.scissorRight) ||
              ((Number(desc.x) || 0) + (Number(desc.width) || 1)),
            ),
            scissorBottom: Math.trunc(
              Number(desc.scissorBottom) ||
              ((Number(desc.y) || 0) + (Number(desc.height) || 1)),
            ),
          });
          return enc;
        },
        dispatchMesh(desc = {}) {
          const wg = desc.workgroups || [1, 1, 1];
          ops.push({
            op: 'dispatchMesh',
            pipeline: unwrap(desc.pipeline),
            x: wg[0] || 1,
            y: wg[1] || 1,
            z: wg[2] || 1,
            constants: desc.constants || null,
          });
          return enc;
        },
        drawIndexedCustom(desc = {}) {
          ops.push({
            op: 'drawIndexedCustom',
            pipeline: unwrap(desc.pipeline),
            vertexBuffers: (desc.vertexBuffers || []).map(unwrap),
            vertexBufferOffsets: Array.from(desc.vertexBufferOffsets || []),
            vertexBufferStrides: Array.from(desc.vertexBufferStrides || []),
            indexBuffer: unwrap(desc.indexBuffer),
            indexFormat: desc.indexFormat || 0,
            indexOffsetBytes: desc.indexOffsetBytes || 0,
            indexOrVertexCount: desc.indexOrVertexCount || 0,
            instanceCount: desc.instanceCount ?? 1,
            firstIndexOrVertex: desc.firstIndexOrVertex || 0,
            baseVertex: desc.baseVertex || 0,
            cbvHandles: Array.from(
              { length: 8 },
              (_, index) => unwrap(desc.cbvHandles?.[index]) ?? 0,
            ),
            cbvOffsets: Array.from(
              { length: 8 }, (_, index) => desc.cbvOffsets?.[index] || 0,
            ),
            srvTextures: (desc.srvTextures || []).map(unwrap),
            samplerModes: Array.from(desc.samplerModes || []),
          });
          return enc;
        },
        executeIndirect(desc = {}) {
          ops.push({
            op: 'executeIndirect',
            kind: desc.kind || 'compute',
            pipeline: unwrap(desc.pipeline),
            argsBuffer: unwrap(desc.argsBuffer),
            argsOffsetBytes: desc.argsOffsetBytes || 0,
            maxCommandCount: desc.maxCommandCount || 1,
            countBuffer: unwrap(desc.countBuffer),
            countOffsetBytes: desc.countOffsetBytes || 0,
            constants: desc.constants || null,
          });
          return enc;
        },
        queueSignal(queue, fence, value = 0) {
          ops.push({ op:'queueSignal', queue, fence:unwrap(fence), value });
          return enc;
        },
        queueWait(queue, fence, value) {
          ops.push({ op:'queueWait', queue, fence:unwrap(fence), value:value || 0 });
          return enc;
        },
        dispatchAsyncCompute(desc = {}) {
          const wg = desc.workgroups || [1, 1, 1];
          ops.push({
            op:'dispatchAsync',
            pipeline:unwrap(desc.pipeline),
            x:wg[0] || 1,
            y:wg[1] || 1,
            z:wg[2] || 1,
            constants:desc.constants || null,
          });
          return enc;
        },
        acquireTransientTexture(texture) {
          ops.push({ op:'acquireTransient', texture:unwrap(texture) });
          return enc;
        },
        releaseTransientTexture(texture) {
          ops.push({ op:'releaseTransient', texture:unwrap(texture) });
          return enc;
        },
        dispatchRays(desc = {}) {
          ops.push({
            op:'dispatchRays',
            pipeline:unwrap(desc.pipeline),
            output:unwrap(desc.output),
            width:desc.width || 0,
            height:desc.height || 0,
            depth:desc.depth || 1,
            constants:desc.constants || null,
          });
          return enc;
        },
        runDenoiserPass(desc = {}) {
          ops.push({
            op: 'denoise',
            backend: desc.backend || 'temporal',
            colorIn: unwrap(desc.colorIn),
            depth: unwrap(desc.depth),
            mvec: unwrap(desc.mvec),
            diffAlbedo: unwrap(desc.diffAlbedo),
            specAlbedo: unwrap(desc.specAlbedo),
            normalRough: unwrap(desc.normalRough),
            colorOut: unwrap(desc.colorOut),
            resetHistory: desc.resetHistory ? 1 : 0,
            jitterX: desc.jitterX || 0,
            jitterY: desc.jitterY || 0,
            frameTimeDeltaMs: desc.frameTimeDeltaMs || 16.67,
            sharpness: desc.sharpness || 0,
            specHitDist: unwrap(desc.specHitDist),
            depthInverted: desc.depthInverted ? 1 : 0,
            dlssMode: desc.dlssMode || 1,
            hasCameraMatrices: desc.viewMatrix && desc.projMatrix ? 1 : 0,
            viewMatrix: desc.viewMatrix ? Array.from(desc.viewMatrix) : [],
            projMatrix: desc.projMatrix ? Array.from(desc.projMatrix) : [],
            prevViewMatrix: desc.prevViewMatrix
              ? Array.from(desc.prevViewMatrix)
              : [],
            prevProjMatrix: desc.prevProjMatrix
              ? Array.from(desc.prevProjMatrix)
              : [],
            cameraPos: desc.cameraPos ? Array.from(desc.cameraPos) : [],
          });
          return enc;
        },
        runRestirDiPass(desc = {}) {
          ops.push({
            op: 'restirDi',
            tlas: unwrap(desc.tlas),
            lightsBuffer: unwrap(desc.lightsBuffer),
            colorOut: unwrap(desc.colorOut),
            lightCount: desc.lightCount || 1,
            invViewProj: desc.invViewProj ? Array.from(desc.invViewProj) : [],
            cameraPos: desc.cameraPos ? Array.from(desc.cameraPos) : [0, 2, 6],
            useCanvasDepth: desc.useCanvasDepth ? 1 : 0,
            resetHistory: desc.resetHistory ? 1 : 0,
            splitCompare: desc.splitCompare ? 1 : 0,
            splitRatio: desc.splitRatio ?? 0.35,
            ambient: desc.ambient ?? 0.04,
            exposure: desc.exposure ?? 1.15,
            bias: desc.bias ?? 0.03,
          });
          return enc;
        },
        runRestirGiPass(desc = {}) {
          ops.push({
            op: 'restirGi',
            tlas: unwrap(desc.tlas),
            colorOut: unwrap(desc.colorOut),
            invViewProj: desc.invViewProj ? Array.from(desc.invViewProj) : [],
            cameraPos: desc.cameraPos ? Array.from(desc.cameraPos) : [0, 2, 6],
            sunDir: desc.sunDir ? Array.from(desc.sunDir) : [0.35, 0.85, 0.35],
            skyIntensity: desc.skyIntensity ?? 0.4,
            giStrength: desc.giStrength ?? 1.15,
            useCanvasDepth: desc.useCanvasDepth ? 1 : 0,
            resetHistory: desc.resetHistory ? 1 : 0,
            splitCompare: desc.splitCompare ? 1 : 0,
            splitRatio: desc.splitRatio ?? 0.38,
            exposure: desc.exposure ?? 1.05,
            bias: desc.bias ?? 0.025,
          });
          return enc;
        },
        compositeToCanvas(desc = {}) {
          ops.push({
            op: 'composite',
            source: unwrap(desc.source),
            mode: desc.mode || 'replace',
            opacity: desc.opacity === undefined ? 1.0 : desc.opacity,
          });
          return enc;
        },
        submit(active = true) {
          if (!raw) return false;
          return device.submitCommands(ops, !!active);
        },
      };
      return enc;
    },

    submitCommands(commands, active = true) {
      if (!raw || typeof raw.submitCommands !== 'function') return false;
      const normalized = (commands || []).map((command) => {
        if (!command || typeof command !== 'object') return command;
        const out = { ...command };
        if (Array.isArray(out.workgroups)) {
          out.x = Math.max(1, out.workgroups[0] | 0);
          out.y = Math.max(1, out.workgroups[1] | 0);
          out.z = Math.max(1, out.workgroups[2] | 0);
          delete out.workgroups;
        }
        const handleFields = [
          'pipeline', 'handle', 'source', 'colorIn', 'depth', 'mvec',
          'diffAlbedo', 'specAlbedo', 'normalRough', 'colorOut', 'tlas',
          'lightsBuffer', 'output', 'argsBuffer', 'countBuffer',
          'vertexBuffer', 'indexBuffer', 'buffer',
        ];
        for (const key of handleFields) {
          if (out[key] != null) out[key] = unwrap(out[key]);
        }
        if (Array.isArray(out.srvs)) out.srvs = out.srvs.map(unwrap);
        if (Array.isArray(out.uavs)) out.uavs = out.uavs.map(unwrap);
        return out;
      });
      const accepted = !!raw.submitCommands(normalized, !!active);
      if (accepted) device.pumpFrame();
      return accepted;
    },

    submitBinaryCommands(commands, active = true) {
      if (!raw || typeof raw.submitBinaryCommands !== 'function') return false;
      const isArrayBuffer =
        typeof ArrayBuffer !== 'undefined' && commands instanceof ArrayBuffer;
      const isView =
        typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(commands);
      if (!isArrayBuffer && !isView) return false;
      const accepted = !!raw.submitBinaryCommands(commands, !!active);
      if (accepted) device.pumpFrame();
      return accepted;
    },
  };

  Object.setPrototypeOf(device, NativeGpuDevice.prototype);
  if (options.canvas) device.bindCanvas(options.canvas);
  return device;
}

export default requestNativeDevice;
