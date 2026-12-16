import { BufferUsage } from '@casimir-gpu/gpu';
import { BufferAttribute } from '../geometry.mjs';

function byteView(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) {
    const typed = Float32Array.from(data);
    return new Uint8Array(typed.buffer);
  }
  throw new TypeError('StorageBuffer data must be an ArrayBuffer, typed array, or number array');
}
export class StorageBuffer {
  constructor(dataOrByteLength, options = {}) {
    this.isStorageBuffer = true;
    this._device = options.device ?? null;
    this._resource = null;
    this._disposed = false;
    this.byteLength = typeof dataOrByteLength === 'number' ? dataOrByteLength : byteView(dataOrByteLength).byteLength;
    if (!Number.isSafeInteger(this.byteLength) || this.byteLength <= 0) throw new RangeError('StorageBuffer byte length must be a positive safe integer');
    this._initial = typeof dataOrByteLength === 'number' ? null : byteView(dataOrByteLength).slice();
    this.stride = options.stride ?? options.byteStride ?? 0;
    this.itemSize = options.itemSize ?? 1;
    this.count = options.count ?? (this.stride ? Math.floor(this.byteLength / this.stride) : Math.floor(this.byteLength / (this.itemSize * 4)));
    this.usage = options.usage ?? (BufferUsage.STORAGE | BufferUsage.VERTEX | BufferUsage.COPY_DST | BufferUsage.COPY_SRC);
    this.bindless = options.bindless !== false;
    this.label = options.label ?? 'StorageBuffer';
    this.version = 0;
  }
  get buffer() { return this._resource; }
  ensure(device = this._device) {
    if (this._disposed) throw new Error('StorageBuffer has been disposed');
    if (!device?.isNative) throw new Error('StorageBuffer requires a native GPU device');
    this._device = device;
    if (!this._resource) {
      this._resource = device.createBuffer({
        sizeBytes: this.byteLength, usage: this.usage, structureStride: this.stride || undefined,
        bindless: this.bindless, label: this.label,
      });
      if (!this._resource?.handle) throw new Error('Native GPU failed to create a storage buffer');
      if (this._initial && !device.writeBuffer(this._resource, 0, this._initial)) {
        device.destroy(this._resource); this._resource = null; throw new Error('Native GPU failed to upload storage buffer data');
      }
      this._initial = null;
    }
    return this._resource;
  }
  get srvIndex() { return this._device?.getDescriptorIndex(this.ensure(), 'srv') ?? 0; }
  get uavIndex() { return this._device?.getDescriptorIndex(this.ensure(), 'uav') ?? 0; }
  write(data, offsetBytes = 0) {
    if (this._disposed) return false;
    const bytes = byteView(data);
    offsetBytes = Math.trunc(Number(offsetBytes) || 0);
    if (offsetBytes < 0 || offsetBytes + bytes.byteLength > this.byteLength) throw new RangeError('StorageBuffer.write exceeds its byte range');
    const resource = this.ensure();
    if (!this._device.writeBuffer(resource, offsetBytes, bytes)) return false;
    this._initial = null;
    this.version++;
    return true;
  }
  async readbackAsync(offsetBytes = 0, sizeBytes = this.byteLength - offsetBytes) {
    offsetBytes = Math.trunc(Number(offsetBytes) || 0);
    sizeBytes = Math.trunc(Number(sizeBytes) || 0);
    if (offsetBytes < 0 || sizeBytes < 0 || offsetBytes + sizeBytes > this.byteLength) throw new RangeError('StorageBuffer readback exceeds its byte range');
    return this._device.readbackBufferAsync(this.ensure(), offsetBytes, sizeBytes);
  }
  asBufferAttribute(itemSize = this.itemSize, byteOffset = 0, byteStride = this.stride) {
    if (!Number.isInteger(itemSize) || itemSize <= 0 || !Number.isInteger(byteStride) || byteStride < itemSize * 4 || byteOffset < 0) {
      throw new RangeError('Invalid StorageBuffer attribute view');
    }
    const count = Math.floor((this.byteLength - byteOffset) / byteStride);
    const attribute = new BufferAttribute(new Float32Array(0), itemSize, false);
    attribute.count = count;
    attribute.byteOffset = byteOffset;
    attribute.byteStride = byteStride;
    attribute.gpuBuffer = this;
    attribute.isStorageBufferAttribute = true;
    return attribute;
  }
  dispose() {
    if (this._disposed) return false;
    this._disposed = true;
    const ok = this._resource ? !!this._device?.destroy(this._resource) : false;
    this._resource = null; this._initial = null; return ok;
  }
}
