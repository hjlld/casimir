import {
  BufferUsage, TextureUsage, UnsignedByteType, FloatType, RGBAFormat, RGBFormat,
  DataTexture,
} from './cache-dependencies.mjs';

function textureFormat(texture) {
  if (texture.colorSpace === 'srgb') return 'rgba8unorm-srgb';
  if (texture.type === FloatType) return 'rgba32float';
  if (texture.type === 1016) return 'rgba16float';
  if (texture.format === RGBFormat) return 'rgba8unorm';
  return 'rgba8unorm';
}
function bytesOf(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return Uint8Array.from(data || []);
}
function strideOf(attribute) {
  if (attribute.isInterleavedBufferAttribute) return attribute.data.stride * (attribute.data.array.BYTES_PER_ELEMENT || 4);
  if (attribute.byteStride) return attribute.byteStride;
  return attribute.itemSize * (attribute.array.BYTES_PER_ELEMENT || 4);
}
function rawBytes(attribute) {
  if (attribute.isInterleavedBufferAttribute) return bytesOf(attribute.data.array);
  return bytesOf(attribute.array);
}
export class GpuResourceCache {
  constructor(device) {
    this.device = device; this._geometries = new Map(); this._textures = new Map(); this._derived = new Map();
    this._pipelines = new Map(); this._descriptors = new Map(); this._disposed = false;
    this.info = { geometries: 0, textures: 0, buffers: 0, pipelines: 0 };
  }
  _buffer(desc, data) {
    const requestedBytes = Math.max(1, Math.trunc(Number(desc.sizeBytes) || 0));
    const uploadBytes = Math.ceil(requestedBytes / 4) * 4;
    const resource = this.device.createBuffer({ ...desc, sizeBytes: uploadBytes });
    if (!resource?.handle) throw new Error(`GpuResourceCache failed to create ${desc.label || 'buffer'}`);
    this.info.buffers++;
    if (data) {
      const bytes = data instanceof Uint8Array ? data : bytesOf(data);
      const padded = bytes.byteLength % 4 ? new Uint8Array(Math.ceil(bytes.byteLength / 4) * 4) : bytes;
      if (padded !== bytes) padded.set(bytes);
      if (!this.device.writeBuffer(resource, 0, padded)) {
        this.device.destroy(resource); this.info.buffers--;
        throw new Error(`GpuResourceCache failed to upload ${desc.label || 'buffer'}`);
      }
    }
    return resource;
  }
  getGeometry(owner) {
    if (this._disposed) throw new Error('GpuResourceCache is disposed');
    const object = owner?.isMesh || owner?.isPoints || owner?.isLine ? owner : null;
    const geometry = object?.geometry ?? owner;
    if (geometry?.isBufferGeometry !== true) throw new TypeError('getGeometry requires a BufferGeometry');
    const key = object ?? geometry;
    if (this._geometries.has(key)) return this._geometries.get(key);
    const record = { geometry, attributes: new Map(), views: [], index: null, instanceMatrix: null, instanceColor: null, resources: [] };
    const interleaved = new Map();
    for (const [name, attribute] of Object.entries(geometry.attributes || {})) {
      let resource, offset = attribute.byteOffset ?? attribute.offset ?? 0, stride = strideOf(attribute);
      if (attribute.gpuBuffer?.isStorageBuffer) {
        resource = attribute.gpuBuffer.ensure(this.device); offset = attribute.byteOffset ?? 0; stride = attribute.byteStride ?? attribute.gpuBuffer.stride ?? stride;
      } else if (attribute.isInterleavedBufferAttribute) {
        if (!interleaved.has(attribute.data)) {
          const shared = this._buffer({ sizeBytes: attribute.data.array.byteLength, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, bindless: true, label: `${name} interleaved` }, rawBytes(attribute));
          interleaved.set(attribute.data, shared); record.resources.push(shared);
        }
        resource = interleaved.get(attribute.data); offset += attribute.offset * (attribute.data.array.BYTES_PER_ELEMENT || 4);
      } else {
        resource = this._buffer({ sizeBytes: rawBytes(attribute).byteLength, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, bindless: true, label: `${name} vertices` }, rawBytes(attribute));
        record.resources.push(resource);
      }
      const view = { attribute, name, resource, offset, stride, itemSize: attribute.itemSize, count: attribute.count, instance: !!attribute.isInstancedBufferAttribute };
      record.attributes.set(name, view); record.views.push(view);
    }
    if (geometry.index) {
      const data = rawBytes(geometry.index);
      record.index = { attribute: geometry.index, resource: this._buffer({ sizeBytes: data.byteLength, usage: BufferUsage.INDEX | BufferUsage.COPY_DST, bindless: true, label: 'indices' }, data),
        format: geometry.index.array instanceof Uint32Array ? 'uint32' : 'uint16', offset: geometry.index.byteOffset ?? 0, count: geometry.index.count };
      record.resources.push(record.index.resource);
    }
    if (object?.isInstancedMesh) {
      if (object.instanceMatrix?.array?.byteLength) {
        record.instanceMatrix = this._buffer({ sizeBytes: object.instanceMatrix.array.byteLength, usage: BufferUsage.STORAGE | BufferUsage.COPY_DST, bindless: true, label: 'instance matrices' }, bytesOf(object.instanceMatrix.array));
        record.resources.push(record.instanceMatrix);
      }
      if (object.instanceColor?.array?.byteLength) {
        record.instanceColor = this._buffer({ sizeBytes: object.instanceColor.array.byteLength, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST, label: 'instance colors' }, bytesOf(object.instanceColor.array));
        record.resources.push(record.instanceColor);
      }
    }
    this._geometries.set(key, record); this.info.geometries = this._geometries.size; return record;
  }
  ensureTexture(texture) {
    if (this._disposed) throw new Error('GpuResourceCache is disposed');
    if (texture?.isTexture !== true) throw new TypeError('ensureTexture requires a Texture');
    if (this._textures.has(texture)) return this._textures.get(texture);
    if (texture.gpuResource) { this._textures.set(texture, texture.gpuResource); return texture.gpuResource; }
    const width = texture.width ?? texture.image?.width ?? texture.image?.[0]?.width ?? 0;
    const height = texture.height ?? texture.image?.height ?? texture.image?.[0]?.height ?? 0;
    if (!width || !height) throw new Error('Texture upload requires numeric width and height');
    const format = textureFormat(texture);
    const resource = this.device.createTexture({ width, height, format, usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST, bindless: true, label: texture.name || 'Texture' });
    if (!resource?.handle) throw new Error('Native GPU failed to create a texture');
    const data = texture.image?.data ?? texture.image;
    const bpp = format === 'rgba32float' ? 16 : format === 'rgba16float' ? 8 : 4;
    if (data && !this.device.writeTexture(resource, { width, height, bytesPerRow: width * bpp }, bytesOf(data))) {
      this.device.destroy(resource); throw new Error('Native GPU failed to upload texture data');
    }
    texture.gpuResource = resource; this._textures.set(texture, resource); this.info.textures = this._textures.size; return resource;
  }
  getDescriptorIndex(resource, viewType = 'srv') {
    const key = `${resource?.handle}:${viewType}`; if (!this._descriptors.has(key)) this._descriptors.set(key, this.device.getDescriptorIndex(resource, viewType)); return this._descriptors.get(key);
  }
  getPipeline(key) { return this._pipelines.get(key) ?? null; }
  setPipeline(key, pipeline) {
    if (this._pipelines.has(key)) return this._pipelines.get(key);
    this._pipelines.set(key, pipeline); this.info.pipelines = this._pipelines.size; return pipeline;
  }
  releaseGeometry(geometry) {
    const key = geometry?.isMesh || geometry?.isPoints || geometry?.isLine ? geometry : geometry;
    const record = this._geometries.get(key); if (!record) return;
    for (const resource of record.resources) { this.device.destroy(resource); this.info.buffers--; }
    this._geometries.delete(key); this.info.geometries = this._geometries.size;
  }
  releaseTexture(texture) {
    const resource = this._textures.get(texture); if (!resource) return;
    if (!texture.gpuResource || texture.gpuResource === resource) this.device.destroy(resource);
    this._textures.delete(texture); this.info.textures = this._textures.size;
  }
  dispose() {
    if (this._disposed) return; this._disposed = true;
    for (const geometry of [...this._geometries.keys()]) this.releaseGeometry(geometry);
    for (const texture of [...this._textures.keys()]) this.releaseTexture(texture);
    for (const pipeline of this._pipelines.values()) this.device.destroy(pipeline);
    this._pipelines.clear(); this._descriptors.clear(); this.info.pipelines = 0;
  }
}
