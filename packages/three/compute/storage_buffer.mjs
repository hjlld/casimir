import {
  CASIMIR_GPU_USAGE,
  requestCasimirGpuDevice,
} from '../../gpu/index.mjs';

function positiveInteger(value, fallback) {
  const number = Math.trunc(Number(value));
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function toCpuArray(dataOrByteLength) {
  if (typeof dataOrByteLength === 'number') {
    if (!Number.isSafeInteger(dataOrByteLength) || dataOrByteLength < 0) {
      throw new RangeError('byteLength must be a non-negative safe integer');
    }
    return new Uint8Array(dataOrByteLength);
  }
  if (dataOrByteLength instanceof ArrayBuffer) {
    return new Uint8Array(dataOrByteLength);
  }
  if (ArrayBuffer.isView(dataOrByteLength)) {
    if (dataOrByteLength instanceof DataView) {
      return new Uint8Array(
        dataOrByteLength.buffer,
        dataOrByteLength.byteOffset,
        dataOrByteLength.byteLength,
      );
    }
    return dataOrByteLength;
  }
  if (Array.isArray(dataOrByteLength)) {
    return Float32Array.from(dataOrByteLength);
  }
  throw new TypeError(
    'CasimirStorageBuffer expects a byte length, typed array, ArrayBuffer, or number array',
  );
}

function payloadBytes(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (Array.isArray(data)) {
    return new Uint8Array(Float32Array.from(data).buffer);
  }
  throw new TypeError(
    'CasimirStorageBuffer.write expects a typed array, ArrayBuffer, or number array',
  );
}

function destroyResource(gpu, resource) {
  if (!resource) return;
  try {
    if (typeof gpu?.destroy === 'function') gpu.destroy(resource);
    else resource.destroy?.();
  } catch {}
}

/**
 * A CPU-updatable storage buffer with Three.js BufferAttribute compatibility.
 *
 * Native buffers are true D3D12 storage resources. Geometry culling and
 * meshlets belong to the native amplification/mesh-shader path, not here.
 */
export class CasimirStorageBuffer {
  constructor(dataOrByteLength, options = {}) {
    this.isBufferAttribute = true;
    this.isCasimirStorageBuffer = true;
    this.array = toCpuArray(dataOrByteLength);
    this.itemSize = positiveInteger(options.itemSize, 4);
    this.count = options.count == null
      ? Math.floor((Number(this.array.length) || 0) / this.itemSize)
      : Math.max(0, Math.trunc(Number(options.count) || 0));
    this.byteLength = this.array.byteLength;
    this.usage =
      CASIMIR_GPU_USAGE.STORAGE |
      CASIMIR_GPU_USAGE.COPY_DST |
      (Number(options.usage) || 0) |
      (options.indirect === true ? CASIMIR_GPU_USAGE.INDIRECT_ARGUMENT : 0) |
      (options.vertex === true ? CASIMIR_GPU_USAGE.VERTEX : 0) |
      (options.copySrc === true ? CASIMIR_GPU_USAGE.COPY_SRC : 0);
    this.label = String(options.label || '');
    this.version = 0;
    this._needsUpdate = false;
    this.resource = null;
    this.gpu = options.gpu ?? null;
    this._dirty = true;
    this._disposed = false;
  }

  get needsUpdate() {
    return this._needsUpdate === true;
  }

  set needsUpdate(value) {
    if (value) this.version = (Number(this.version) || 0) + 1;
    this._needsUpdate = value === true;
  }

  ensureGpu(gpu = this.gpu ?? requestCasimirGpuDevice()) {
    if (this._disposed) return null;
    if (this.resource) return this.resource;
    this.gpu = gpu ?? null;
    if (gpu?.isNative !== true) return null;
    const resource = gpu.createBuffer({
      size: this.byteLength,
      usage: this.usage,
      label: this.label,
    });
    if (!resource?.handle) return null;
    this.resource = resource;
    if (!gpu.writeBuffer(resource, 0, this.array)) {
      this.resource = null;
      destroyResource(gpu, resource);
      throw new Error('CasimirStorageBuffer could not upload its initial data');
    }
    this._dirty = false;
    return resource;
  }

  write(data, offsetBytes = 0) {
    if (this._disposed) return false;
    const offset = Number(offsetBytes);
    if (!Number.isSafeInteger(offset) || offset < 0) {
      throw new RangeError('offsetBytes must be a non-negative safe integer');
    }
    const bytes = payloadBytes(data);
    if (offset + bytes.byteLength > this.byteLength) {
      throw new RangeError('CasimirStorageBuffer.write exceeds the buffer size');
    }
    let mirror = null;
    if (this.array instanceof ArrayBuffer) {
      mirror = new Uint8Array(this.array);
    } else if (ArrayBuffer.isView(this.array)) {
      mirror = new Uint8Array(
        this.array.buffer,
        this.array.byteOffset,
        this.array.byteLength,
      );
    }
    if (mirror) mirror.set(bytes, offset);
    this.needsUpdate = true;
    this._dirty = true;
    if (!this.resource) {
      if (this.gpu?.isNative === true) this.ensureGpu(this.gpu);
      return this.resource != null;
    }
    const written = this.gpu?.writeBuffer?.(
      this.resource,
      offset,
      data,
    ) === true;
    if (written) this._dirty = false;
    return written;
  }

  getDescriptorIndex(viewType = 'uav') {
    if (!this.resource || this.gpu?.isNative !== true) return 0;
    return Number(
      this.gpu.getDescriptorIndex(
        this.resource,
        viewType === 'srv' ? 'srv' : 'uav',
      ),
    ) >>> 0;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const resource = this.resource;
    this.resource = null;
    destroyResource(this.gpu, resource);
  }
}
