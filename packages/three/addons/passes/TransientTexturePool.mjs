function keyOf(handle) {
  if (handle && typeof handle === 'object') return handle.name || String(handle.handle ?? handle.id ?? '');
  return String(handle ?? '');
}

export class TransientTexturePool {
  constructor(device, options = {}) {
    if (!device?.createTransientTexture) throw new TypeError('TransientTexturePool requires a GPU device');
    this.device = device; this.options = { ...options }; this.textures = new Map();
    this.active = new Map(); this.allocations = 0; this.acquisitions = 0; this.releases = 0;
    this._disposed = false;
  }
  create(name, descriptor = {}) {
    if (this._disposed) throw new Error('TransientTexturePool is disposed');
    const key = String(name || `transient-${this.textures.size + 1}`);
    if (this.textures.has(key)) throw new Error(`Transient texture already exists: ${key}`);
    const entryDescriptor = { ...this.options, ...descriptor, bindless: true,
      lifetimeStartPass: descriptor.lifetimeStartPass ?? 0,
      lifetimeEndPass: descriptor.lifetimeEndPass ?? descriptor.lifetimeStartPass ?? 0 };
    for (const field of ['width', 'height', 'usage']) {
      if (!Number.isFinite(Number(entryDescriptor[field])) ||
          Number(entryDescriptor[field]) <= 0 && field !== 'usage') {
        throw new RangeError(`Transient texture ${field} must be positive`);
      }
    }
    const resource = this.device.createTransientTexture(entryDescriptor);
    if (!resource?.handle) throw new Error(`Failed to create transient texture: ${key}`);
    const entry = { name: key, resource, descriptor: entryDescriptor, acquireCount: 0, reuseCount: 0 };
    this.textures.set(key, entry); this.allocations++;
    return resource;
  }
  register(name, descriptor) { return this.create(name, descriptor); }
  resolve(handle) {
    if (handle?.handle && this.textures.has(String(handle.name || ''))) return handle;
    const entry = this.textures.get(keyOf(handle));
    if (entry) return entry.resource;
    if (handle && typeof handle === 'object' && handle.handle) return handle;
    throw new RangeError(`Unknown transient texture: ${keyOf(handle)}`);
  }
  get(name) { return this.textures.get(keyOf(name)) || null; }
  acquire(encoder, handle) {
    const entry = this.textures.get(keyOf(handle));
    if (!entry) throw new RangeError(`Unknown transient texture: ${keyOf(handle)}`);
    if (this.active.has(entry.name)) throw new Error(`Transient texture is already acquired: ${entry.name}`);
    encoder?.acquireTransientTexture?.(entry.resource);
    entry.acquireCount++; if (entry.acquireCount > 1) entry.reuseCount++;
    this.acquisitions++; this.active.set(entry.name, entry.resource);
    return entry.resource;
  }
  release(encoder, handle) {
    const key = keyOf(handle); const entry = this.textures.get(key);
    if (!entry || !this.active.has(entry.name)) {
      throw new Error(`Transient texture is not acquired: ${key}`);
    }
    encoder?.releaseTransientTexture?.(entry.resource);
    this.active.delete(entry.name); this.releases++;
    return entry.resource;
  }
  getStats() {
    const memory = this.device.getMemoryStats?.() || {};
    let reuses = 0; for (const entry of this.textures.values()) reuses += entry.reuseCount;
    return { transientHeapBytes: Number(memory.transientHeapBytes) || 0,
      transientSavedBytes: Number(memory.transientSavedBytes) || 0,
      textureCount: this.textures.size, reuseCount: reuses, allocations: this.allocations,
      acquisitions: this.acquisitions, releases: this.releases, activeCount: this.active.size };
  }
  dispose() {
    if (this._disposed) return;
    for (const entry of this.textures.values()) this.device.destroy?.(entry.resource);
    this.textures.clear(); this.active.clear(); this._disposed = true;
  }
}
