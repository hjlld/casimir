import {
  CASIMIR_GPU_USAGE,
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import { validateCasimirAssetUri } from './scene_sync_bridge.mjs';
import { CasimirMeshletAsset } from './meshlet/meshlet_asset.mjs';
import { CasimirMeshletMesh } from './meshlet/meshlet_mesh.mjs';
import {
  INSTANCE_FLAG,
  MATERIAL_FLAG,
} from './material_flags.mjs';

export { INSTANCE_FLAG, MATERIAL_FLAG } from './material_flags.mjs';

const CMESHPACK_MAGIC = 0x4B504D43;
const CTEXPACK_MAGIC = 0x4B505443;
const MESH_HEADER_BYTES = 96;
const SUBMESH_ENTRY_BYTES = 64;
const TEX_HEADER_BYTES = 48;
const TEX_ENTRY_BYTES = 32;
const TEX_MIP_BYTES = 40;
const INSTANCE_STRIDE = 240;
const RT_INSTANCE_META_STRIDE = 32;
const MATERIAL_STRIDE = 64;
const LIGHT_STRIDE = 64;
const MAX_TEXTURE_TRANSFER_BYTES = 32 * 1024 * 1024;
const MAX_BUFFER_TRANSFER_BYTES = 16 * 1024 * 1024;
const PROGRESS_BATCH_BYTES = 64 * 1024 * 1024;

const TEXTURE_FORMATS = Object.freeze({
  0: 'rgba8unorm',
  1: 'rgba16float',
  9: 'bc6h-uf16',
  10: 'bc7-unorm',
  11: 'bc1-unorm',
  12: 'bc1-unorm-srgb',
  13: 'bc3-unorm',
  14: 'bc3-unorm-srgb',
  15: 'bc4-unorm',
  16: 'bc5-unorm',
  17: 'bc7-unorm-srgb',
});

const SHADER_CLASS = Object.freeze({ pbr: 0, glass: 1, emissive: 2, decal: 3 });
const ALPHA_MODE = Object.freeze({ opaque: 0, mask: 1, blend: 2 });
const NORMAL_MAP_MODE = Object.freeze({
  none: 0,
  rgbaNormalRoughness: 1,
  normalRgbRoughnessA: 2,
  bc5RG: 3,
});
const METALLIC_AO_MODE = Object.freeze({
  scalarOnly: 0,
  rgbaMetallicAo: 1,
  albedoAlphaMetallic: 2,
  packedAlphaTransAo: 3,
});
const LIGHT_TYPE = Object.freeze({
  point: 0,
  spot: 1,
  directional: 2,
  area: 3,
  ies: 4,
});

function align4(value) {
  return (value + 3) & ~3;
}

function clamp(value, lower, upper) {
  return Math.min(upper, Math.max(lower, value));
}

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function vec3(value, fallback = [0, 0, 0]) {
  return Array.isArray(value) && value.length >= 3
    ? [finite(value[0]), finite(value[1]), finite(value[2])]
    : fallback;
}

function vec4(value, fallback = [1, 1, 1, 1]) {
  return Array.isArray(value) && value.length >= 4
    ? [finite(value[0]), finite(value[1]), finite(value[2]), finite(value[3])]
    : fallback;
}

function normalize3(value) {
  const length = Math.hypot(value[0], value[1], value[2]);
  return length > 1e-8
    ? [value[0] / length, value[1] / length, value[2] / length]
    : [0, 0, -1];
}

function readU64(view, offset) {
  const value = view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Casimir DirectStorageLoader: file offset exceeds safe integer range');
  }
  return Number(value);
}

function parseMeshHeader(bytes) {
  if (bytes.byteLength !== MESH_HEADER_BYTES) {
    throw new Error('Casimir DirectStorageLoader: truncated CMPK header');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = {
    magic: view.getUint32(0, true),
    version: view.getUint32(4, true),
    flags: view.getUint32(8, true),
    submeshCount: view.getUint32(12, true),
    meshletCount: view.getUint32(16, true),
    vertexCount: view.getUint32(20, true),
    vertexStride: view.getUint32(24, true),
    globalIndexCount: view.getUint32(28, true),
    vertexDataOffset: readU64(view, 32),
    vertexDataBytes: readU64(view, 40),
    globalIndexDataOffset: readU64(view, 48),
    globalIndexDataBytes: readU64(view, 56),
    meshletDescOffset: readU64(view, 64),
    meshletVertexOffset: readU64(view, 72),
    meshletTriOffset: readU64(view, 80),
    submeshTableOffset: readU64(view, 88),
  };
  if (header.magic !== CMESHPACK_MAGIC || header.version !== 1 ||
      header.vertexStride !== 48) {
    throw new Error('Casimir DirectStorageLoader: unsupported CMPK package');
  }
  if (header.submeshCount > 1_000_000 || header.meshletCount > 10_000_000) {
    throw new Error('Casimir DirectStorageLoader: unreasonable CMPK table size');
  }
  return header;
}

function parseSubmeshes(bytes, count) {
  if (bytes.byteLength !== count * SUBMESH_ENTRY_BYTES) {
    throw new Error('Casimir DirectStorageLoader: truncated submesh table');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  for (let index = 0; index < count; index++) {
    const offset = index * SUBMESH_ENTRY_BYTES;
    entries.push({
      vertexByteOffset: readU64(view, offset),
      vertexCount: view.getUint32(offset + 8, true),
      globalIndexByteOffset: readU64(view, offset + 12),
      globalIndexCount: view.getUint32(offset + 20, true),
      firstMeshlet: view.getUint32(offset + 24, true),
      meshletCount: view.getUint32(offset + 28, true),
      materialIndex: view.getUint32(offset + 32, true),
      flags: view.getUint32(offset + 36, true),
      aabbMin: [
        view.getFloat32(offset + 40, true),
        view.getFloat32(offset + 44, true),
        view.getFloat32(offset + 48, true),
      ],
      aabbMax: [
        view.getFloat32(offset + 52, true),
        view.getFloat32(offset + 56, true),
        view.getFloat32(offset + 60, true),
      ],
    });
  }
  return entries;
}

function parseTexHeader(bytes) {
  if (bytes.byteLength !== TEX_HEADER_BYTES) {
    throw new Error('Casimir DirectStorageLoader: truncated CTPK header');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = {
    magic: view.getUint32(0, true),
    version: view.getUint32(4, true),
    textureCount: view.getUint32(8, true),
    mipEntryCount: view.getUint32(12, true),
    textureTableOffset: readU64(view, 16),
    mipTableOffset: readU64(view, 24),
    payloadBaseOffset: readU64(view, 32),
    reserved: readU64(view, 40),
  };
  if (header.magic !== CTEXPACK_MAGIC || header.version !== 1) {
    throw new Error('Casimir DirectStorageLoader: unsupported CTPK package');
  }
  if (header.textureCount > 1_000_000 || header.mipEntryCount > 10_000_000) {
    throw new Error('Casimir DirectStorageLoader: unreasonable CTPK table size');
  }
  return header;
}

function parseTexEntries(bytes, count) {
  if (bytes.byteLength !== count * TEX_ENTRY_BYTES) {
    throw new Error('Casimir DirectStorageLoader: truncated texture table');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  for (let index = 0; index < count; index++) {
    const offset = index * TEX_ENTRY_BYTES;
    entries.push({
      textureId: view.getUint32(offset, true),
      width: view.getUint32(offset + 4, true),
      height: view.getUint32(offset + 8, true),
      mipLevels: Math.max(1, view.getUint32(offset + 12, true)),
      arrayLayers: Math.max(1, view.getUint32(offset + 16, true)),
      format: view.getUint32(offset + 20, true),
      flags: view.getUint32(offset + 24, true),
      firstMipEntry: view.getUint32(offset + 28, true),
    });
  }
  return entries;
}

function parseTexMips(bytes, count) {
  if (bytes.byteLength !== count * TEX_MIP_BYTES) {
    throw new Error('Casimir DirectStorageLoader: truncated mip table');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  for (let index = 0; index < count; index++) {
    const offset = index * TEX_MIP_BYTES;
    entries.push({
      fileOffset: readU64(view, offset),
      byteSize: view.getUint32(offset + 8, true),
      uncompressedSize: view.getUint32(offset + 12, true),
      rowPitch: view.getUint32(offset + 16, true),
      width: view.getUint32(offset + 20, true),
      height: view.getUint32(offset + 24, true),
      mipLevel: view.getUint32(offset + 28, true),
      arrayLayer: view.getUint32(offset + 32, true),
      compression: view.getUint32(offset + 36, true),
    });
  }
  return entries;
}

function decodeTextureId(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

function matrixMultiplyColumnMajor(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += a[k * 4 + row] * b[column * 4 + k];
      }
      out[column * 4 + row] = value;
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  const t = vec3(node.translation);
  const scale = vec3(node.scale, [1, 1, 1]);
  const q = Array.isArray(node.rotation) && node.rotation.length >= 4
    ? node.rotation.map((value) => finite(value))
    : [0, 0, 0, 1];
  const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  const x = q[0] / ql;
  const y = q[1] / ql;
  const z = q[2] / ql;
  const w = q[3] / ql;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  return new Float32Array([
    (1 - (yy + zz)) * scale[0], (xy + wz) * scale[0], (xz - wy) * scale[0], 0,
    (xy - wz) * scale[1], (1 - (xx + zz)) * scale[1], (yz + wx) * scale[1], 0,
    (xz + wy) * scale[2], (yz - wx) * scale[2], (1 - (xx + yy)) * scale[2], 0,
    t[0], t[1], t[2], 1,
  ]);
}

function transformPoint(matrix, point) {
  const x = point[0];
  const y = point[1];
  const z = point[2];
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
  ];
}

function invertColumnMajor(matrix) {
  const [a00, a01, a02, a03,
    a10, a11, a12, a13,
    a20, a21, a22, a23,
    a30, a31, a32, a33] = matrix;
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
  const determinant = b00 * b11 - b01 * b10 + b02 * b09 +
    b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(determinant) < 1e-12) {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
  const inverseDet = 1 / determinant;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * inverseDet,
    (a02 * b10 - a01 * b11 - a03 * b09) * inverseDet,
    (a31 * b05 - a32 * b04 + a33 * b03) * inverseDet,
    (a22 * b04 - a21 * b05 - a23 * b03) * inverseDet,
    (a12 * b08 - a10 * b11 - a13 * b07) * inverseDet,
    (a00 * b11 - a02 * b08 + a03 * b07) * inverseDet,
    (a32 * b02 - a30 * b05 - a33 * b01) * inverseDet,
    (a20 * b05 - a22 * b02 + a23 * b01) * inverseDet,
    (a10 * b10 - a11 * b08 + a13 * b06) * inverseDet,
    (a01 * b08 - a00 * b10 - a03 * b06) * inverseDet,
    (a30 * b04 - a31 * b02 + a33 * b00) * inverseDet,
    (a21 * b02 - a20 * b04 - a23 * b00) * inverseDet,
    (a11 * b07 - a10 * b09 - a12 * b06) * inverseDet,
    (a00 * b09 - a01 * b07 + a02 * b06) * inverseDet,
    (a31 * b01 - a30 * b03 - a32 * b00) * inverseDet,
    (a20 * b03 - a21 * b01 + a22 * b00) * inverseDet,
  ]);
}

function transposeColumnMajor(matrix, affine = false) {
  const out = new Float32Array(16);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 4; column++) {
      out[column * 4 + row] = matrix[row * 4 + column];
    }
  }
  if (affine) out.set([0, 0, 0, 1], 12);
  return out;
}

function expandWorldBounds(minimum, maximum, point) {
  for (let axis = 0; axis < 3; axis++) {
    minimum[axis] = Math.min(minimum[axis], point[axis]);
    maximum[axis] = Math.max(maximum[axis], point[axis]);
  }
}

function buildNodeParents(scene) {
  const nodes = Array.isArray(scene.nodes) ? scene.nodes : [];
  const parents = new Int32Array(nodes.length);
  parents.fill(-1);
  for (let parentIndex = 0; parentIndex < nodes.length; parentIndex++) {
    const children = Array.isArray(nodes[parentIndex].children)
      ? nodes[parentIndex].children
      : [];
    for (const child of children) {
      if (Number.isSafeInteger(child) && child >= 0 && child < nodes.length &&
          child !== parentIndex) {
        parents[child] = parentIndex;
      }
    }
    if (Number.isSafeInteger(nodes[parentIndex].parent) &&
        nodes[parentIndex].parent >= 0 &&
        nodes[parentIndex].parent < nodes.length) {
      parents[parentIndex] = nodes[parentIndex].parent;
    }
  }
  return parents;
}

async function nextBrowserFrame() {
  if (typeof requestAnimationFrame === 'function') {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  } else {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

export class DirectStorageLoader {
  constructor(gpuDevice = null, options = {}) {
    this.gpu = gpuDevice;
    this.texturesPerBatch = Math.max(1, Math.trunc(options.texturesPerBatch ?? 256));
    this.maxMipsPerBatch = Math.max(1, Math.trunc(options.maxMipsPerBatch ?? 4096));
    this.batchYieldMs = Math.max(0, Number(options.batchYieldMs ?? 0));
    this.buildRayTracingBlas = options.buildRayTracingBlas !== false;
    this.onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
    this.texturePredicate = typeof options.texturePredicate === 'function'
      ? options.texturePredicate
      : null;
    this.mipPredicate = typeof options.mipPredicate === 'function'
      ? options.mipPredicate
      : null;
    this.lightingProfile =
      options.lightingProfile && typeof options.lightingProfile === 'object'
        ? options.lightingProfile
        : null;
    this.adapterInfo = gpuDevice?.getAdapterInfo?.() ?? null;
    this._batchBoundaryBuffer = null;
    this._batchSerial = 0;
    this._lastBatchErrorSeq = 0;
    this._batchRange = null;
    this._assetBatchQueuedBytes = 0;
    this._leaseWindowStartedAt = 0;
    this.stats = {
      cpuHeaderBytesRead: 0,
      texturesLoaded: 0,
      textureCount: 0,
      mipCount: 0,
      mipsLoaded: 0,
      meshletCount: 0,
      triangleCount: 0,
      instanceCount: 0,
      lightCount: 0,
      renderLightCount: 0,
      extraLightCount: 0,
      volumetricLightCount: 0,
      materialOverridesRequested: 0,
      materialOverridesApplied: 0,
      rangeWarnings: 0,
      bufferTransferRequests: 0,
      textureTransferRequests: 0,
      batchFailures: 0,
      firstBatchFailure: null,
      sceneJsonMs: 0,
      meshPackMs: 0,
      texturePackMs: 0,
      blasTlasMs: 0,
      totalLoadMs: 0,
    };
  }

  static align4(value) {
    return align4(value);
  }

  _progress(phase) {
    if (!this.onProgress) return;
    this.onProgress({
      phase,
      meshletsLoaded: this.stats.meshletCount,
      texturesLoaded: this.stats.texturesLoaded,
      textureCount: this.stats.textureCount,
      mipsLoaded: this.stats.mipsLoaded,
      mipCount: this.stats.mipCount,
      cpuHeaderBytesRead: this.stats.cpuHeaderBytesRead,
    });
  }

  async fetchRange(uri, start, length) {
    validateCasimirAssetUri(uri);
    const byteStart = Math.max(0, Math.trunc(start));
    const byteLength = Math.max(1, Math.trunc(length));
    if (!Number.isSafeInteger(byteStart) || !Number.isSafeInteger(byteLength)) {
      throw new Error('Casimir DirectStorageLoader: invalid range request');
    }
    if (typeof fetch !== 'function') {
      throw new Error('Casimir DirectStorageLoader: fetch() is unavailable');
    }
    const response = await fetch(uri, {
      headers: { Range: `bytes=${byteStart}-${byteStart + byteLength - 1}` },
    });
    if (!response.ok) {
      throw new Error(`Casimir DirectStorageLoader: range request failed (${response.status})`);
    }
    if (response.status !== 206) {
      const contentLength = Number(response.headers.get('Content-Length') || 0);
      if (this.gpu?.isNative && contentLength > 4 * 1024 * 1024) {
        throw new Error(
          'Casimir DirectStorageLoader: native Range request returned a full large file',
        );
      }
      this.stats.rangeWarnings++;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const selected = response.status === 206
      ? bytes
      : bytes.subarray(byteStart, Math.min(bytes.byteLength, byteStart + byteLength));
    if (selected.byteLength === 0) {
      throw new Error('Casimir DirectStorageLoader: incomplete Range response');
    }
    this.stats.cpuHeaderBytesRead += selected.byteLength;
    return selected;
  }

  async _fetchSceneJson(uri) {
    validateCasimirAssetUri(uri);
    if (typeof fetch !== 'function') {
      throw new Error('Casimir DirectStorageLoader: fetch() is unavailable');
    }
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error(`Casimir DirectStorageLoader: scene request failed (${response.status})`);
    }
    const contentLength = Number(response.headers.get('Content-Length') || 0);
    if (contentLength > 4 * 1024 * 1024) {
      throw new Error('Casimir DirectStorageLoader: scene JSON exceeds metadata limit');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    this.stats.cpuHeaderBytesRead += bytes.byteLength;
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      console.warn(
        '[Casimir/fallback] scene manifest JSON parse failed',
        { error },
      );
      throw new Error('Casimir DirectStorageLoader: invalid scene JSON');
    }
  }

  _requireNativeGpu() {
    if (!this.gpu || this.gpu.isNative !== true) {
      throw new Error('Casimir DirectStorageLoader: native GPU device is required');
    }
  }

  _createBuffer(size, usage, label) {
    const buffer = this.gpu.createBuffer({
      size: Math.max(4, align4(size)),
      usage,
      structureStride: 0,
    });
    if (!buffer || !buffer.handle) {
      throw new Error(`Casimir DirectStorageLoader: failed to create ${label}`);
    }
    return buffer;
  }

  _endAssetBatch() {
    if (!this.gpu?.isNative) return;
    if (!this._batchBoundaryBuffer) {
      this._batchBoundaryBuffer = this.gpu.createBuffer({
        size: 4,
        usage: CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      });
    }
    this._batchSerial++;
    this.gpu.writeBuffer(
      this._batchBoundaryBuffer,
      0,
      new Uint32Array([this._batchSerial]),
    );
  }

  async _finishAssetBatch(waitForCompletion = false) {
    if (waitForCompletion && typeof this.gpu.pushErrorScope === 'function') {
      this.gpu.pushErrorScope('validation');
    }
    this._endAssetBatch();
    if (typeof this.gpu.createCommandEncoder === 'function') {
      this.gpu.createCommandEncoder().submit(true);
    }
    if (waitForCompletion && typeof this.gpu.popErrorScope === 'function') {
      const scopedError = await this.gpu.popErrorScope(3);
      if (scopedError?.seq > this._lastBatchErrorSeq ||
          (scopedError && !scopedError.seq)) {
        this.stats.batchFailures++;
        if (!this.stats.firstBatchFailure) {
          this.stats.firstBatchFailure = {
            batch: this._batchSerial,
            range: this._batchRange,
            seq: scopedError.seq || this.gpu.getLastError()?.seq || 0,
            code: scopedError.code,
            message: scopedError.message,
          };
        }
        this._lastBatchErrorSeq =
          scopedError.seq || this.gpu.getLastError()?.seq || 0;
      }
    } else {
      // Yield one browser frame so the next command batch cannot overwrite the
      // 2 MiB shared frame stream before the GPU process drains it.
      await nextBrowserFrame();
    }
    const error = this.gpu.getLastError();
    if (error?.seq > this._lastBatchErrorSeq) {
      this.stats.batchFailures++;
      if (!this.stats.firstBatchFailure) {
        this.stats.firstBatchFailure = {
          batch: this._batchSerial,
          range: this._batchRange,
          seq: error.seq,
          code: error.code,
          message: error.message,
        };
      }
      this._lastBatchErrorSeq = error.seq;
    }
    this._batchRange = null;
    this._assetBatchQueuedBytes = 0;
  }

  _queueBufferDma(uri, buffer, fileOffset, byteSize, label) {
    for (let offset = 0; offset < byteSize; offset += MAX_BUFFER_TRANSFER_BYTES) {
      const chunkBytes = Math.min(MAX_BUFFER_TRANSFER_BYTES, byteSize - offset);
      const queued = this.gpu.loadAssetToBuffer(uri, buffer, {
        fileOffset: fileOffset + offset,
        byteSize: chunkBytes,
        bufferOffset: offset,
      });
      if (!queued) {
        throw new Error(`Casimir DirectStorageLoader: DirectStorage queue rejected ${label}`);
      }
      this.stats.bufferTransferRequests =
        (this.stats.bufferTransferRequests || 0) + 1;
      this._assetBatchQueuedBytes += chunkBytes;
    }
  }

  async _loadMeshPack(uri) {
    validateCasimirAssetUri(uri);
    const headerBytes = await this.fetchRange(uri, 0, MESH_HEADER_BYTES);
    const header = parseMeshHeader(headerBytes);
    const submeshBytes = await this.fetchRange(
      uri,
      header.submeshTableOffset,
      header.submeshCount * SUBMESH_ENTRY_BYTES,
    );
    const submeshes = parseSubmeshes(submeshBytes, header.submeshCount);
    const usageStorage = CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST;
    const vertexBuffer = this._createBuffer(
      header.vertexDataBytes,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.VERTEX |
        CASIMIR_GPU_USAGE.RT_BUILD | CASIMIR_GPU_USAGE.COPY_DST,
      'vertex buffer',
    );
    const globalIndexBuffer = this._createBuffer(
      header.globalIndexDataBytes,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDEX |
        CASIMIR_GPU_USAGE.RT_BUILD | CASIMIR_GPU_USAGE.COPY_DST,
      'global index buffer',
    );
    const meshletDescBuffer = this._createBuffer(
      header.meshletCount * 60,
      usageStorage,
      'meshlet descriptor buffer',
    );
    const meshletVertexBytes = header.meshletTriOffset - header.meshletVertexOffset;
    const meshletTriBytes = header.submeshTableOffset - header.meshletTriOffset;
    const meshletVertexBuffer = this._createBuffer(
      meshletVertexBytes,
      usageStorage,
      'meshlet vertex buffer',
    );
    const meshletTriBuffer = this._createBuffer(
      meshletTriBytes,
      usageStorage,
      'meshlet triangle buffer',
    );

    this._queueBufferDma(
      uri, vertexBuffer, header.vertexDataOffset, header.vertexDataBytes, 'vertex data',
    );
    this._queueBufferDma(
      uri, globalIndexBuffer, header.globalIndexDataOffset,
      header.globalIndexDataBytes, 'global indices',
    );
    this._queueBufferDma(
      uri, meshletDescBuffer, header.meshletDescOffset,
      header.meshletCount * 60, 'meshlet descriptors',
    );
    if (meshletVertexBytes > 0) {
      this._queueBufferDma(
        uri, meshletVertexBuffer, header.meshletVertexOffset,
        meshletVertexBytes, 'meshlet vertices',
      );
    }
    if (meshletTriBytes > 0) {
      this._queueBufferDma(
        uri, meshletTriBuffer, header.meshletTriOffset,
        meshletTriBytes, 'meshlet triangles',
      );
    }
    await this._finishAssetBatch();
    this.stats.meshletCount = header.meshletCount;
    this.stats.triangleCount = Math.floor(header.globalIndexCount / 3);
    this._progress('mesh-pack');
    return {
      uri,
      header,
      submeshes,
      buffers: {
        vertexBuffer,
        globalIndexBuffer,
        meshletDescBuffer,
        meshletVertexBuffer,
        meshletTriBuffer,
      },
      srv: {
        vertex: this.gpu.getDescriptorIndex(vertexBuffer, 'srv'),
        globalIndex: this.gpu.getDescriptorIndex(globalIndexBuffer, 'srv'),
        meshletDesc: this.gpu.getDescriptorIndex(meshletDescBuffer, 'srv'),
        meshletVertex: this.gpu.getDescriptorIndex(meshletVertexBuffer, 'srv'),
        meshletTri: this.gpu.getDescriptorIndex(meshletTriBuffer, 'srv'),
      },
    };
  }

  _createDefaultTexture(format, texels) {
    const texture = this.gpu.createTexture({
      width: 1,
      height: 1,
      format,
      mipLevels: 1,
      arrayLayers: 1,
      usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!texture || !texture.handle) {
      throw new Error('Casimir DirectStorageLoader: failed to create fallback texture');
    }
    this.gpu.writeTexture(
      texture,
      { width: 1, height: 1, mipLevel: 0, arrayLayer: 0 },
      texels,
    );
    return texture;
  }

  async _loadTexturePack(uri) {
    validateCasimirAssetUri(uri);
    const headerBytes = await this.fetchRange(uri, 0, TEX_HEADER_BYTES);
    const header = parseTexHeader(headerBytes);
    const textureBytes = await this.fetchRange(
      uri,
      header.textureTableOffset,
      header.textureCount * TEX_ENTRY_BYTES,
    );
    const mipBytes = await this.fetchRange(
      uri,
      header.mipTableOffset,
      header.mipEntryCount * TEX_MIP_BYTES,
    );
    const entries = parseTexEntries(textureBytes, header.textureCount);
    const mips = parseTexMips(mipBytes, header.mipEntryCount);
    this.stats.textureCount = entries.length;
    this.stats.mipCount = mips.length;
    const defaults = {
      white: this._createDefaultTexture(
        'rgba8unorm', new Uint8Array([255, 255, 255, 255]),
      ),
      normal: this._createDefaultTexture(
        'rgba8unorm', new Uint8Array([128, 128, 255, 128]),
      ),
      black: this._createDefaultTexture(
        'rgba8unorm', new Uint8Array([0, 0, 0, 255]),
      ),
      aoMetal: this._createDefaultTexture(
        'rgba8unorm', new Uint8Array([255, 0, 255, 255]),
      ),
      unknown: this._createDefaultTexture(
        'rgba8unorm', new Uint8Array([255, 255, 255, 255]),
      ),
    };
    const textures = [];
    const textureById = new Map();
    for (const entry of entries) {
      const knownFormat = Object.hasOwn(TEXTURE_FORMATS, entry.format);
      if (!knownFormat) {
        textures.push({
          entry,
          texture: null,
          format: 'rgba8unorm',
          knownFormat: false,
        });
        continue;
      }
      let format = TEXTURE_FORMATS[entry.format];
      if ((entry.flags & 1) !== 0) {
        if (format === 'bc7-unorm') format = 'bc7-unorm-srgb';
        else if (format === 'bc1-unorm') format = 'bc1-unorm-srgb';
        else if (format === 'bc3-unorm') format = 'bc3-unorm-srgb';
      }
      const texture = this.gpu.createTexture({
        width: Math.max(1, entry.width),
        height: Math.max(1, entry.height),
        format,
        mipLevels: entry.mipLevels,
        arrayLayers: entry.arrayLayers,
        usage: CASIMIR_TEXTURE_USAGE.SAMPLED | CASIMIR_TEXTURE_USAGE.COPY_DST,
      });
      const record = {
        entry,
        texture,
        format,
        knownFormat,
      };
      textures.push(record);
      if (texture && texture.handle) textureById.set(entry.textureId, record);
    }
    let textureBatchCount = 0;
    let mipBatchCount = 0;
    for (const record of textures) {
      if (!record.texture || !record.texture.handle || !record.knownFormat) {
        this.stats.texturesLoaded++;
        textureBatchCount++;
        continue;
      }
      if (this.texturePredicate &&
          this.texturePredicate(record.entry.textureId) === false) {
        this.stats.texturesLoaded++;
        textureBatchCount++;
        continue;
      }
      const firstMip = record.entry.firstMipEntry;
      const lastMip = Math.min(
        mips.length,
        firstMip + record.entry.mipLevels * record.entry.arrayLayers,
      );
      for (let mipIndex = firstMip; mipIndex < lastMip; mipIndex++) {
        const mip = mips[mipIndex];
        if (this.mipPredicate &&
            this.mipPredicate(record.entry.textureId, mip.mipLevel) === false) {
          this.stats.mipsLoaded++;
          continue;
        }
        const transfers = this._splitTextureMip(record.entry, mip);
        for (const transfer of transfers) {
          if (!this._batchRange) {
            this._batchRange = {
              firstTextureId: record.entry.textureId,
              firstMip: mip.mipLevel,
              lastTextureId: record.entry.textureId,
              lastMip: mip.mipLevel,
            };
          } else {
            this._batchRange.lastTextureId = record.entry.textureId;
            this._batchRange.lastMip = mip.mipLevel;
          }
          const queued = this.gpu.loadAssetToTexture(uri, record.texture, transfer);
          if (!queued) {
            throw new Error(
              `Casimir DirectStorageLoader: texture queue rejected texture ${record.entry.textureId}`,
            );
          }
          this.stats.textureTransferRequests =
            (this.stats.textureTransferRequests || 0) + 1;
          this._assetBatchQueuedBytes += transfer.uncompressedSize ||
            transfer.byteSize;
          mipBatchCount++;
          if (mipBatchCount >= this.maxMipsPerBatch ||
              this._assetBatchQueuedBytes >= PROGRESS_BATCH_BYTES) {
            await this._finishAssetBatch();
            mipBatchCount = 0;
            textureBatchCount = 0;
            this._progress('texture-pack');
          }
        }
        this.stats.mipsLoaded++;
      }
      this.stats.texturesLoaded++;
      textureBatchCount++;
      if (textureBatchCount >= this.texturesPerBatch ||
          this._assetBatchQueuedBytes >= PROGRESS_BATCH_BYTES) {
        await this._finishAssetBatch();
        textureBatchCount = 0;
        mipBatchCount = 0;
        this._progress('texture-pack');
      }
    }
    if (textureBatchCount > 0 || mipBatchCount > 0) {
      await this._finishAssetBatch(true);
    } else {
      // A byte-budget boundary may have submitted the final texture batch.
      // Wait for that clean submit before BLAS work begins.
      await this._finishAssetBatch(true);
    }
    this._progress('texture-pack');
    const srvById = new Map();
    for (const [id, record] of textureById) {
      srvById.set(id, this.gpu.getDescriptorIndex(record.texture, 'srv'));
    }
    return {
      uri,
      header,
      entries,
      mips,
      textures,
      textureById,
      srvById,
      defaults,
      defaultSrv: {
        white: this.gpu.getDescriptorIndex(defaults.white, 'srv'),
        normal: this.gpu.getDescriptorIndex(defaults.normal, 'srv'),
        black: this.gpu.getDescriptorIndex(defaults.black, 'srv'),
        aoMetal: this.gpu.getDescriptorIndex(defaults.aoMetal, 'srv'),
        unknown: this.gpu.getDescriptorIndex(defaults.unknown, 'srv'),
      },
    };
  }

  _splitTextureMip(entry, mip) {
    const compressed = [9, 10, 11, 12, 13, 14, 15, 16, 17]
      .includes(entry.format);
    const blockBytes = [11, 12, 15].includes(entry.format) ? 8 : 16;
    const rowBytes = compressed
      ? Math.max(1, Math.ceil(mip.width / 4)) * blockBytes
      : Math.max(1, mip.width) * (entry.format === 1 ? 8 : 4);
    const sourceRowBytes = mip.rowPitch || rowBytes;
    const base = {
      mipLevel: mip.mipLevel,
      arrayLayer: mip.arrayLayer,
      originX: 0,
      bytesPerRow: mip.rowPitch === rowBytes ? 0 : mip.rowPitch || 0,
      compression: mip.compression === 1 ? 'gdeflate' : 'none',
      uncompressedSize: mip.uncompressedSize,
    };
    if (mip.compression === 1 ||
        mip.byteSize <= MAX_TEXTURE_TRANSFER_BYTES ||
        mip.width <= 0 || mip.height <= 0) {
      return [{
        ...base,
        originY: 0,
        width: mip.width,
        height: mip.height,
        fileOffset: mip.fileOffset,
        byteSize: mip.byteSize,
      }];
    }
    if (sourceRowBytes <= 0) {
      return [{
        ...base,
        originY: 0,
        width: mip.width,
        height: mip.height,
        fileOffset: mip.fileOffset,
        byteSize: mip.byteSize,
      }];
    }
    const sourceRows = compressed
      ? Math.max(1, Math.ceil(mip.height / 4))
      : Math.max(1, mip.height);
    let rowsPerTransfer = Math.max(1, Math.floor(
      MAX_TEXTURE_TRANSFER_BYTES / sourceRowBytes,
    ));
    if (compressed) {
      rowsPerTransfer = Math.max(1, Math.floor(rowsPerTransfer / 4) * 4);
    }
    rowsPerTransfer = Math.min(rowsPerTransfer, sourceRows);
    const transfers = [];
    for (let row = 0; row < sourceRows; row += rowsPerTransfer) {
      const transferRows = Math.min(rowsPerTransfer, sourceRows - row);
      const regionRow = compressed ? row * 4 : row;
      const regionRows = compressed ? transferRows * 4 : transferRows;
      const sourceOffset = mip.fileOffset + row * sourceRowBytes;
      transfers.push({
        ...base,
        originY: Math.min(mip.height, regionRow),
        width: mip.width,
        height: Math.min(regionRows, mip.height - regionRow),
        fileOffset: sourceOffset,
        byteSize: Math.min(
          transferRows * sourceRowBytes,
          Math.max(0, mip.fileOffset + mip.byteSize - sourceOffset),
        ),
        uncompressedSize: Math.min(
          transferRows * sourceRowBytes,
          Math.max(0, mip.fileOffset + mip.byteSize - sourceOffset),
        ),
      });
    }
    return transfers;
  }

  _buildMaterialTable(scene, texturePack) {
    const materials = Array.isArray(scene.materials) ? scene.materials : [];
    const configuredOverrides = this.lightingProfile?.materialOverrides;
    const materialOverrides = new Map();
    if (configuredOverrides && typeof configuredOverrides === 'object' &&
        !Array.isArray(configuredOverrides)) {
      for (const [name, override] of Object.entries(configuredOverrides)) {
        if (override && typeof override === 'object') {
          materialOverrides.set(name.toLowerCase(), override);
        }
      }
    }
    this.stats.materialOverridesRequested = materialOverrides.size;
    this.stats.materialOverridesApplied = 0;
    const textureUriToId = new Map();
    for (const texture of Array.isArray(scene.textures) ? scene.textures : []) {
      if (texture && typeof texture.uri === 'string') {
        const id = decodeTextureId(texture.textureId);
        if (id !== null) textureUriToId.set(texture.uri, id);
      }
    }
    const coordinateGreen = scene.coordinateSystem?.normalGreen;
    const bytes = new Uint8Array(Math.max(1, materials.length) * MATERIAL_STRIDE);
    const data = new DataView(bytes.buffer);
    const resolveTexture = (material, field, explicitIdField, fallbackKey) => {
      const id = decodeTextureId(material[explicitIdField]);
      const uri = typeof material[field] === 'string' ? material[field] : null;
      const mappedId = id ?? (uri ? textureUriToId.get(uri) ?? null : null);
      const srv = mappedId !== null ? texturePack.srvById.get(mappedId) : undefined;
      return {
        present: srv !== undefined,
        srv: srv ?? texturePack.defaultSrv[fallbackKey],
      };
    };
    for (let index = 0; index < materials.length; index++) {
      const sourceMaterial = materials[index] ?? {};
      const override = typeof sourceMaterial.name === 'string'
        ? materialOverrides.get(sourceMaterial.name.toLowerCase())
        : undefined;
      const material = override
        ? { ...sourceMaterial, ...override }
        : sourceMaterial;
      if (override) this.stats.materialOverridesApplied++;
      const offset = index * MATERIAL_STRIDE;
      const baseColor = vec4(
        Array.isArray(material.baseColor) ? material.baseColor : null,
      );
      const emissive = vec3(
        Array.isArray(material.emissive) ? material.emissive : null,
      );
      for (let component = 0; component < 4; component++) {
        data.setFloat32(offset + component * 4, baseColor[component], true);
      }
      for (let component = 0; component < 3; component++) {
        data.setFloat32(offset + 16 + component * 4, emissive[component], true);
      }
      data.setFloat32(offset + 28, Math.max(0, finite(material.emissiveStrength, 1)), true);
      data.setFloat32(offset + 32, clamp(finite(material.roughnessFactor, 1), 0, 1), true);
      data.setFloat32(offset + 36, clamp(finite(material.metallicFactor, 1), 0, 1), true);
      data.setFloat32(offset + 40, clamp(finite(material.alphaCutoff, 0.5), 0, 1), true);
      const shaderClass = SHADER_CLASS[material.shaderClass] ?? SHADER_CLASS.pbr;
      const alphaMode = ALPHA_MODE[material.alphaMode] ?? ALPHA_MODE.opaque;
      const normalMapping = material.channelMapping?.normalRoughness ?? '';
      const metallicMapping = material.channelMapping?.metallicAo ?? '';
      const normalMode = normalMapping.includes('NRMR')
        ? NORMAL_MAP_MODE.normalRgbRoughnessA
        : normalMapping.includes('BC5')
          ? NORMAL_MAP_MODE.bc5RG
          : normalMapping
            ? NORMAL_MAP_MODE.rgbaNormalRoughness
            : NORMAL_MAP_MODE.none;
      const metallicMode =
        metallicMapping.includes('ATOS') ||
        metallicMapping.includes('ATOC')
        ? METALLIC_AO_MODE.packedAlphaTransAo
        : metallicMapping.includes('ALBM_A')
          ? METALLIC_AO_MODE.albedoAlphaMetallic
          : (metallicMapping === 'SCALAR_ONLY' ||
             metallicMapping === 'SCALAR_NON_METAL')
            ? METALLIC_AO_MODE.scalarOnly
            : metallicMapping
              ? METALLIC_AO_MODE.rgbaMetallicAo
              : METALLIC_AO_MODE.scalarOnly;
      const base = resolveTexture(material, 'baseColor', 'baseColorTextureId', 'white');
      const normal = resolveTexture(
        material, 'normalRoughness', 'normalRoughnessTextureId', 'normal',
      );
      const metal = resolveTexture(
        material, 'metallicAo', 'metallicAoTextureId', 'aoMetal',
      );
      const emissiveTexture = resolveTexture(
        material,
        'emissive',
        'emissiveTextureId',
        material.emissiveFallback === 'white' ? 'white' : 'black',
      );
      let flags = (shaderClass << MATERIAL_FLAG.SHADER_SHIFT) |
        (alphaMode << MATERIAL_FLAG.ALPHA_SHIFT) |
        (normalMode << MATERIAL_FLAG.NORMAL_MAP_SHIFT) |
        (metallicMode << MATERIAL_FLAG.METALLIC_AO_SHIFT);
      if (material.doubleSided === true) flags |= MATERIAL_FLAG.DOUBLE_SIDED;
      if (/dielectric|invertedmetallic/i.test(metallicMapping)) {
        flags |= MATERIAL_FLAG.INVERT_METALLIC_ALPHA;
      }
      if (metallicMapping.includes('ATOS')) {
        flags |= MATERIAL_FLAG.METALLIC_ALPHA_SSS;
      }
      const capabilities =
        material.capabilities ?? material.casimirCapabilities ?? {};
      if (capabilities.diffuseWrap === true ||
          ((Number(material.casimirMaterial?.flags) >>> 0) &
            MATERIAL_FLAG.DIFFUSE_WRAP) !== 0) {
        flags |= MATERIAL_FLAG.DIFFUSE_WRAP;
      }
      if (capabilities.subsurfaceTint === true ||
          ((Number(material.casimirMaterial?.flags) >>> 0) &
            MATERIAL_FLAG.SUBSURFACE_TINT) !== 0) {
        flags |= MATERIAL_FLAG.SUBSURFACE_TINT;
      }
      if (coordinateGreen === 'DX:-Y') flags |= MATERIAL_FLAG.NORMAL_GREEN_FLIP;
      if (base.present) flags |= MATERIAL_FLAG.HAS_BASE_COLOR;
      if (emissiveTexture.present) flags |= MATERIAL_FLAG.HAS_EMISSIVE;
      data.setUint32(offset + 44, flags >>> 0, true);
      data.setUint32(offset + 48, base.srv >>> 0, true);
      data.setUint32(offset + 52, normal.srv >>> 0, true);
      data.setUint32(offset + 56, metal.srv >>> 0, true);
      data.setUint32(offset + 60, emissiveTexture.srv >>> 0, true);
    }
    const buffer = this._createBuffer(
      bytes.byteLength,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      'material table',
    );
    this.gpu.writeBuffer(buffer, 0, bytes);
    return { buffer, srv: this.gpu.getDescriptorIndex(buffer, 'srv'), bytes };
  }

  _buildInstancesAndLights(scene, meshPack) {
    const nodes = Array.isArray(scene.nodes) ? scene.nodes : [];
    const meshes = Array.isArray(scene.meshes) ? scene.meshes : [];
    const materials = Array.isArray(scene.materials) ? scene.materials : [];
    const parents = buildNodeParents(scene);
    const worldMatrices = new Array(nodes.length);
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    const resolving = new Uint8Array(nodes.length);
    const nodeWorld = (index) => {
      if (worldMatrices[index]) return worldMatrices[index];
      if (resolving[index]) {
        throw new Error('Casimir DirectStorageLoader: cycle in scene node hierarchy');
      }
      resolving[index] = 1;
      const local = nodeLocalMatrix(nodes[index] ?? {});
      const parent = parents[index];
      worldMatrices[index] = parent >= 0
        ? matrixMultiplyColumnMajor(nodeWorld(parent), local)
        : local;
      resolving[index] = 0;
      return worldMatrices[index];
    };
    const instances = [];
    const drawTable = [];
    for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
      const node = nodes[nodeIndex];
      if (!node || !Number.isSafeInteger(node.mesh) ||
          node.mesh < 0 || node.mesh >= meshes.length) {
        continue;
      }
      const mesh = meshes[node.mesh];
      const firstSubmesh = Number.isSafeInteger(mesh.firstSubmesh)
        ? mesh.firstSubmesh
        : 0;
      const declaredCount = Number.isSafeInteger(mesh.submeshCount)
        ? mesh.submeshCount
        : meshPack.submeshes.length - firstSubmesh;
      const submeshCount = Math.min(
        declaredCount,
        meshPack.submeshes.length - firstSubmesh,
      );
      const world = nodeWorld(nodeIndex);
      const inverseTranspose = transposeColumnMajor(invertColumnMajor(world), true);
      for (let localIndex = 0; localIndex < submeshCount; localIndex++) {
        const submeshIndex = firstSubmesh + localIndex;
        const submesh = meshPack.submeshes[submeshIndex];
        if (!submesh) continue;
        const material = materials[submesh.materialIndex] ?? {};
        const capabilities =
          material.capabilities ?? material.casimirCapabilities ?? {};
        const explicitInstanceFlags =
          Number(
            material.casimirInstanceFlags ??
            material.instanceFlags ??
            0,
          ) >>> 0;
        const instanceIndex = instances.length;
        instances.push({
          nodeIndex,
          meshIndex: node.mesh,
          submeshIndex,
          world,
          inverseTranspose,
          aabbMin: submesh.aabbMin,
          aabbMax: submesh.aabbMax,
          firstMeshlet: submesh.firstMeshlet,
          meshletCount: submesh.meshletCount,
          materialIndex: submesh.materialIndex,
          flags:
            (Number(submesh.flags) >>> 0) |
            explicitInstanceFlags |
            (capabilities.disableDynamicSelfShadow === true
              ? INSTANCE_FLAG.DISABLE_DYNAMIC_SELF_SHADOW
              : 0),
        });
        for (let meshlet = 0; meshlet < submesh.meshletCount; meshlet++) {
          drawTable.push(instanceIndex, submesh.firstMeshlet + meshlet);
        }
        for (let corner = 0; corner < 8; corner++) {
          const localPoint = [
            corner & 1 ? submesh.aabbMax[0] : submesh.aabbMin[0],
            corner & 2 ? submesh.aabbMax[1] : submesh.aabbMin[1],
            corner & 4 ? submesh.aabbMax[2] : submesh.aabbMin[2],
          ];
          expandWorldBounds(minimum, maximum, transformPoint(world, localPoint));
        }
      }
    }
    if (!instances.length) {
      minimum.splice(0, 3, -1, -1, -1);
      maximum.splice(0, 3, 1, 1, 1);
    }
    const instanceBytes = new Uint8Array(Math.max(1, instances.length) * INSTANCE_STRIDE);
    const instanceView = new DataView(instanceBytes.buffer);
    for (let index = 0; index < instances.length; index++) {
      const instance = instances[index];
      const offset = index * INSTANCE_STRIDE;
      for (let value = 0; value < 16; value++) {
        instanceView.setFloat32(offset + value * 4, instance.world[value], true);
        instanceView.setFloat32(offset + 64 + value * 4, instance.inverseTranspose[value], true);
        instanceView.setFloat32(
          offset + 176 + value * 4,
          instance.world[value],
          true,
        );
      }
      for (let axis = 0; axis < 3; axis++) {
        instanceView.setFloat32(offset + 128 + axis * 4, instance.aabbMin[axis], true);
        instanceView.setFloat32(offset + 144 + axis * 4, instance.aabbMax[axis], true);
      }
      instanceView.setUint32(offset + 160, instance.firstMeshlet, true);
      instanceView.setUint32(offset + 164, instance.meshletCount, true);
      instanceView.setUint32(offset + 168, instance.materialIndex, true);
      instanceView.setUint32(offset + 172, instance.flags, true);
    }
    const drawTableBytes = new Uint32Array(Math.max(2, drawTable.length || 2));
    drawTableBytes.set(drawTable);
    const instanceBuffer = this._createBuffer(
      instanceBytes.byteLength,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      'instance table',
    );
    const drawTableBuffer = this._createBuffer(
      drawTableBytes.byteLength,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT |
        CASIMIR_GPU_USAGE.COPY_DST,
      'meshlet draw table',
    );
    this.gpu.writeBuffer(instanceBuffer, 0, instanceBytes);
    this.gpu.writeBuffer(drawTableBuffer, 0, drawTableBytes);
    const sceneLights = Array.isArray(scene.lights) ? [...scene.lights] : [];
    const mainLight = this.lightingProfile?.mainLight;
    if (mainLight && typeof mainLight === 'object') {
      sceneLights.unshift({
        name: 'profile-main-light',
        role: 'main',
        type: mainLight.type || 'spot',
        position: mainLight.position,
        direction: mainLight.direction,
        color: mainLight.color,
        intensity: mainLight.luminousIntensity,
        range: mainLight.range ?? 1000,
        innerConeRad: mainLight.innerConeRad,
        outerConeRad: mainLight.outerConeRad,
        radius: mainLight.sourceRadius,
        iesLobe: mainLight.iesLobe ?? 'none',
        volumetricScatter: mainLight.volumetricScatter ?? 0.5,
      });
    }
    const extraLights = Array.isArray(this.lightingProfile?.extraLights)
      ? this.lightingProfile.extraLights
      : [];
    this.stats.extraLightCount = 0;
    for (let index = 0; index < extraLights.length; index++) {
      const extraLight = extraLights[index];
      if (!extraLight || typeof extraLight !== 'object') continue;
      sceneLights.push({
        ...extraLight,
        name: typeof extraLight.name === 'string'
          ? extraLight.name
          : `profile-extra-light-${index}`,
        role: extraLight.role ?? 'practical',
        profileExtra: true,
        type: extraLight.type ?? 'point',
        intensity: finite(
          extraLight.intensity ?? extraLight.luminousIntensity,
          1,
        ),
        range: finite(extraLight.range, 18),
        radius: finite(extraLight.radius ?? extraLight.sourceRadius, 0.1),
      });
      this.stats.extraLightCount++;
    }
    const fixedLightCount =
      (mainLight && typeof mainLight === 'object' ? 1 : 0) +
      this.stats.extraLightCount;
    const fixedLights = sceneLights.slice(0, fixedLightCount);
    const sortableLights = sceneLights.slice(fixedLightCount);
    const scatterFor = (light) => finite(
      light?.volumetricScatter ??
        this.lightingProfile?.lightOverrides?.[light?.type]?.volumetricScatter,
      0,
    );
    sortableLights.sort((left, right) => scatterFor(right) - scatterFor(left));
    sceneLights.splice(0, sceneLights.length, ...fixedLights, ...sortableLights);
    const volumetricLightCount = sceneLights.length;
    const activeLightCount = sceneLights.length;
    this.stats.volumetricLightCount = volumetricLightCount;
    this.stats.renderLightCount = activeLightCount;
    const lightBytes = new Uint8Array(Math.max(1, sceneLights.length) * LIGHT_STRIDE);
    const lightView = new DataView(lightBytes.buffer);
    for (let index = 0; index < sceneLights.length; index++) {
      const sourceLight = sceneLights[index] ?? {};
      const override = sourceLight.role === 'main' || sourceLight.profileExtra === true
        ? null
        : this.lightingProfile?.lightOverrides?.[sourceLight.type];
      const light = override
        ? { ...sourceLight, ...override }
        : sourceLight;
      const offset = index * LIGHT_STRIDE;
      const position = vec3(light.position);
      const direction = normalize3(vec3(light.direction, [0, -1, 0]));
      const color = vec3(light.color, [1, 1, 1]);
      const type = LIGHT_TYPE[light.type] ?? LIGHT_TYPE.point;
      const range = Math.max(1e-4, finite(light.range, 25));
      const inner = finite(light.innerConeRad, Math.PI / 8);
      const outer = finite(light.outerConeRad, Math.PI / 4);
      lightView.setFloat32(offset + 0, position[0], true);
      lightView.setFloat32(offset + 4, position[1], true);
      lightView.setFloat32(offset + 8, position[2], true);
      lightView.setFloat32(offset + 12, type, true);
      lightView.setFloat32(offset + 16, direction[0], true);
      lightView.setFloat32(offset + 20, direction[1], true);
      lightView.setFloat32(offset + 24, direction[2], true);
      lightView.setFloat32(offset + 28, range, true);
      lightView.setFloat32(offset + 32, color[0], true);
      lightView.setFloat32(offset + 36, color[1], true);
      lightView.setFloat32(offset + 40, color[2], true);
      lightView.setFloat32(offset + 44, Math.max(0, finite(light.intensity, 1)), true);
      lightView.setFloat32(offset + 48, Math.cos(inner), true);
      lightView.setFloat32(offset + 52, Math.cos(outer), true);
      const defaultRadius = Math.min(0.35, Math.max(0.025, range * 0.03));
      const sourceRadius = Math.max(0, finite(light.radius, defaultRadius));
      lightView.setFloat32(offset + 56, sourceRadius, true);
      const iesLobe = {
        none: 0,
        'vertical-bicone': 1,
        downward: 2,
        symmetric: 3,
      }[light.iesLobe] ?? (Number.isFinite(light.iesLobe)
        ? light.iesLobe
        : light.type === 'ies'
          ? 1
          : light.type === 'spot'
            ? 2
            : light.type === 'area'
              ? 3
              : 0);
      const scatter = clamp(
        finite(
          light.volumetricScatter,
          type === LIGHT_TYPE.directional ? 0 : 0.12,
        ),
        0,
        1,
      );
      lightView.setFloat32(
        offset + 60,
        clamp(iesLobe, 0, 3) + Math.round(scatter * 15) * 16,
        true,
      );
    }
    const lightBuffer = this._createBuffer(
      lightBytes.byteLength,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      'light table',
    );
    this.gpu.writeBuffer(lightBuffer, 0, lightBytes);
    const metaBytes = new Uint8Array(
      Math.max(1, instances.length) * RT_INSTANCE_META_STRIDE,
    );
    const metaView = new DataView(metaBytes.buffer);
    for (let index = 0; index < instances.length; index++) {
      const instance = instances[index];
      const submesh = meshPack.submeshes[instance.submeshIndex];
      const offset = index * RT_INSTANCE_META_STRIDE;
      metaView.setUint32(offset, index, true);
      metaView.setUint32(offset + 4, submesh?.vertexByteOffset ?? 0, true);
      metaView.setUint32(
        offset + 8,
        submesh?.globalIndexByteOffset ?? 0,
        true,
      );
      metaView.setUint32(offset + 12, instance.materialIndex, true);
      metaView.setUint32(offset + 16, instance.flags, true);
    }
    const rtInstanceMetaBuffer = this._createBuffer(
      metaBytes.byteLength,
      CASIMIR_GPU_USAGE.STORAGE | CASIMIR_GPU_USAGE.COPY_DST,
      'ray-tracing instance metadata',
    );
    this.gpu.writeBuffer(rtInstanceMetaBuffer, 0, metaBytes);
    const center = [
      (minimum[0] + maximum[0]) * 0.5,
      (minimum[1] + maximum[1]) * 0.5,
      (minimum[2] + maximum[2]) * 0.5,
    ];
    const radius = Math.max(1e-3, Math.hypot(
      maximum[0] - minimum[0],
      maximum[1] - minimum[1],
      maximum[2] - minimum[2],
    ) * 0.5);
    this.stats.instanceCount = instances.length;
    this.stats.lightCount = sceneLights.length;
    return {
      instances,
      drawTable,
      instanceBuffer,
      instanceSrv: this.gpu.getDescriptorIndex(instanceBuffer, 'srv'),
      drawTableBuffer,
      drawTableSrv: this.gpu.getDescriptorIndex(drawTableBuffer, 'srv'),
      lightBuffer,
      lightSrv: this.gpu.getDescriptorIndex(lightBuffer, 'srv'),
      activeLightCount,
      volumetricLightCount,
      lightBytes,
      rtInstanceMetaBuffer,
      rtInstanceMetaSrv: this.gpu.getDescriptorIndex(rtInstanceMetaBuffer, 'srv'),
      rtInstanceMetaBytes: metaBytes,
      worldBounds: {
        min: minimum,
        max: maximum,
        center,
        radius,
      },
    };
  }

  async _buildRayTracing(meshPack, instances, materials = []) {
    this.adapterInfo = this.gpu.getAdapterInfo?.() ?? this.adapterInfo;
    if (this.buildRayTracingBlas && this.gpu?.isNative && !this.adapterInfo?.valid) {
      for (let attempt = 0; attempt < 30; attempt++) {
        await nextBrowserFrame();
        this.adapterInfo = this.gpu.getAdapterInfo?.() ?? this.adapterInfo;
        if (this.adapterInfo?.valid) break;
      }
    }
    if (!this.buildRayTracingBlas ||
        !this.adapterInfo?.features?.dxr ||
        !this.gpu?.createBLAS || !this.gpu?.createTLAS) {
      return { blas: [], tlas: null, tlasInstances: [] };
    }
    const blas = new Array(meshPack.submeshes.length).fill(null);
    let sinceYield = 0;
    for (let index = 0; index < meshPack.submeshes.length; index++) {
      const submesh = meshPack.submeshes[index];
      if (!submesh.vertexCount || !submesh.globalIndexCount) continue;
      const resource = this.gpu.createBLAS({
        vertexBuffer: meshPack.buffers.vertexBuffer,
        vertexByteOffset: submesh.vertexByteOffset,
        vertexCount: submesh.vertexCount,
        vertexStride: 48,
        indexBuffer: meshPack.buffers.globalIndexBuffer,
        indexByteOffset: submesh.globalIndexByteOffset,
        indexCount: submesh.globalIndexCount,
        opaque: (submesh.flags & 1) === 0,
      });
      if (resource && resource.handle) blas[index] = resource;
      sinceYield++;
      if (sinceYield >= 256) {
        await nextBrowserFrame();
        sinceYield = 0;
      }
    }
    const tlasInstances = [];
    for (let index = 0; index < instances.length; index++) {
      const instance = instances[index];
      const resource = blas[instance.submeshIndex];
      if (!resource) continue;
      const material = Array.isArray(materials) ? materials[instance.materialIndex] : null;
      const shaderClass = material?.shaderClass ?? 'pbr';
      const alphaMode = material?.alphaMode ?? 'opaque';
      if (shaderClass === 'decal' || shaderClass === 'glass' ||
          alphaMode === 'blend' || alphaMode === 'mask') {
        continue;
      }
      tlasInstances.push({
        blas: resource,
        instanceId: index,
        mask: 0xFF,
        flags: 0,
        transform: [
          instance.world[0], instance.world[4], instance.world[8], instance.world[12],
          instance.world[1], instance.world[5], instance.world[9], instance.world[13],
          instance.world[2], instance.world[6], instance.world[10], instance.world[14],
        ],
      });
    }
    const tlas = tlasInstances.length ? this.gpu.createTLAS({ instances: tlasInstances }) : null;
    this._progress('blas');
    return { blas, tlas, tlasInstances };
  }

  _resourceGroup(resources) {
    const destroyed = new Set();
    return {
      dispose: () => {
        for (const resource of resources) {
          if (!resource || destroyed.has(resource.handle)) continue;
          destroyed.add(resource.handle);
          try {
            this.gpu.destroy(resource);
          } catch (error) {
            console.warn(
              '[Casimir/fallback] DirectStorage resource teardown failed',
              { resource, error },
            );
          }
        }
      },
    };
  }

  async loadScene(sceneJsonUri) {
    const totalStart = performance.now();
    const sceneUri = validateCasimirAssetUri(sceneJsonUri);
    this._leaseWindowStartedAt = 0;
    this.stats = {
      cpuHeaderBytesRead: 0,
      texturesLoaded: 0,
      textureCount: 0,
      mipCount: 0,
      mipsLoaded: 0,
      meshletCount: 0,
      triangleCount: 0,
      instanceCount: 0,
      lightCount: 0,
      renderLightCount: 0,
      extraLightCount: 0,
      volumetricLightCount: 0,
      materialOverridesRequested: 0,
      materialOverridesApplied: 0,
      rangeWarnings: 0,
      bufferTransferRequests: 0,
      textureTransferRequests: 0,
      batchFailures: 0,
      firstBatchFailure: null,
      sceneJsonMs: 0,
      meshPackMs: 0,
      texturePackMs: 0,
      blasTlasMs: 0,
      totalLoadMs: 0,
    };
    this._progress('scene');
    if (!this.gpu || this.gpu.isNative !== true) {
      return new CasimirMeshletAsset({
        name: 'Casimir standard-browser fallback',
      });
    }
    const sceneJsonStart = performance.now();
    const scene = await this._fetchSceneJson(sceneUri);
    this.stats.sceneJsonMs = performance.now() - sceneJsonStart;
    if (scene.version !== 1 || !Array.isArray(scene.materials) ||
        !Array.isArray(scene.meshes) || !Array.isArray(scene.nodes)) {
      throw new Error('Casimir DirectStorageLoader: unsupported scene schema');
    }
    const meshPackUri = validateCasimirAssetUri(scene.packs?.meshPackUri);
    const texturePackUri = validateCasimirAssetUri(scene.packs?.texturePackUri);
    this._requireNativeGpu();
    const meshStart = performance.now();
    const meshPack = await this._loadMeshPack(meshPackUri);
    this.stats.meshPackMs = performance.now() - meshStart;
    const textureStart = performance.now();
    const texturePack = await this._loadTexturePack(texturePackUri);
    this.stats.texturePackMs = performance.now() - textureStart;
    const materialTable = this._buildMaterialTable(scene, texturePack);
    const sceneTables = this._buildInstancesAndLights(scene, meshPack);
    this._progress('materials');
    const blasStart = performance.now();
    const rayTracing = await this._buildRayTracing(
      meshPack,
      sceneTables.instances,
      scene.materials,
    );
    this.stats.blasTlasMs = performance.now() - blasStart;
    const resources = [
      ...Object.values(meshPack.buffers),
      ...texturePack.textures.map((record) => record.texture),
      ...Object.values(texturePack.defaults),
      materialTable.buffer,
      sceneTables.instanceBuffer,
      sceneTables.drawTableBuffer,
      sceneTables.lightBuffer,
      sceneTables.rtInstanceMetaBuffer,
      this._batchBoundaryBuffer,
      ...rayTracing.blas,
      rayTracing.tlas,
    ];
    const asset = new CasimirMeshletAsset({
      name: typeof scene.name === 'string' ? scene.name : 'Casimir cooked scene',
      meshletCount: meshPack.header.meshletCount,
      triangleCount: Math.floor(meshPack.header.globalIndexCount / 3),
      textureCount: texturePack.header.textureCount,
      instanceCount: sceneTables.instances.length,
      worldBounds: sceneTables.worldBounds,
      resources: this._resourceGroup(resources),
    });
    asset.allTexturesReady = true;
    asset.scene = scene;
    asset.sceneUri = sceneUri;
    asset.meshPack = meshPack;
    asset.texturePack = texturePack;
    asset.materialTable = materialTable;
    asset.sceneTables = sceneTables;
    asset.submeshBlas = rayTracing.blas;
    asset.tlas = rayTracing.tlas;
    asset.tlasInstances = rayTracing.tlasInstances;
    asset.stats = { ...this.stats };
    this.stats.totalLoadMs = performance.now() - totalStart;
    asset.stats.totalLoadMs = this.stats.totalLoadMs;
    asset.cpuHeaderBytesRead = this.stats.cpuHeaderBytesRead;
    this._progress('complete');
    return asset;
  }

  async loadMeshlet(sceneJsonUri, options = {}) {
    const loaded = await this.loadScene(sceneJsonUri);
    const mesh = new CasimirMeshletMesh(loaded);
    if (options.name !== undefined) mesh.name = String(options.name);
    if (options.position) {
      mesh.position.set(
        options.position.x ?? mesh.position.x,
        options.position.y ?? mesh.position.y,
        options.position.z ?? mesh.position.z,
      );
    }
    if (options.rotation) {
      mesh.rotation.set(
        options.rotation.x ?? mesh.rotation.x,
        options.rotation.y ?? mesh.rotation.y,
        options.rotation.z ?? mesh.rotation.z,
      );
    }
    if (options.scale) {
      mesh.scale.set(
        options.scale.x ?? mesh.scale.x,
        options.scale.y ?? mesh.scale.y,
        options.scale.z ?? mesh.scale.z,
      );
    }
    if (options.lodErrorThreshold !== undefined) {
      const threshold = Number(options.lodErrorThreshold);
      if (!Number.isFinite(threshold) || threshold < 0) {
        throw new RangeError(
          'DirectStorageLoader.loadMeshlet: lodErrorThreshold must be a non-negative finite number',
        );
      }
      mesh.lodErrorThreshold = threshold;
    }
    if (options.frustumCulled !== undefined) {
      mesh.frustumCulled = options.frustumCulled !== false;
    }
    if (options.hiZCulling !== undefined) {
      mesh.hiZCulling = options.hiZCulling !== false;
    }
    mesh.updateMatrixWorld(true);
    return mesh;
  }
}

export {
  INSTANCE_STRIDE,
  LIGHT_STRIDE,
  MATERIAL_STRIDE,
  RT_INSTANCE_META_STRIDE,
};
