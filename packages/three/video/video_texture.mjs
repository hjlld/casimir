import { validateCasimirAssetUri } from '../scene_sync_bridge.mjs';

let textureSequence = 0;

function createUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  textureSequence++;
  return `casimir-video-${Date.now().toString(36)}-${textureSequence}`;
}

/**
 * Three.js-compatible facade for a hardware-decoded NVDEC video frame.
 *
 * Native frames stay in D3D12 memory and are bound directly as a Bindless SRV.
 */
export class CasimirVideoTexture {
  constructor(assetUri, options = {}) {
    this.isTexture = true;
    this.isVideoTexture = true;
    this.isCasimirVideoTexture = true;
    this.type = 'CasimirVideoTexture';
    this.uuid = createUuid();
    this.assetUri = String(assetUri || '');
    this.name = String(options.name || '');
    this.width = Math.max(0, Math.trunc(Number(options.width) || 0));
    this.height = Math.max(0, Math.trunc(Number(options.height) || 0));
    this.colorSpace = String(options.colorSpace || 'srgb');
    this.wrapS = 1001;
    this.wrapT = 1001;
    this.minFilter = 1008;
    this.magFilter = 1006;
    this.flipY = false;
    this.userData = {};
    this.version = 0;
    this._needsUpdate = false;
    this.loop = options.loop !== false;
    this.autoplay = options.autoplay !== false;
    this.muted = options.muted !== false;
    this.gpu = options.gpu ?? null;
    this.resource = null;
    this._disposed = false;
    if (this.gpu?.isNative === true) {
      validateCasimirAssetUri(this.assetUri);
    }
  }

  get needsUpdate() {
    return this._needsUpdate === true;
  }

  set needsUpdate(value) {
    if (value) this.version = (Number(this.version) || 0) + 1;
    this._needsUpdate = value === true;
  }

  ensureGpu(gpu = this.gpu) {
    if (this._disposed) return null;
    if (this.resource) return this.resource;
    this.gpu = gpu ?? null;
    if (gpu?.isNative !== true) return null;
    validateCasimirAssetUri(this.assetUri);
    const resource = gpu.createVideoTexture(this.assetUri, {
      loop: this.loop,
      autoplay: this.autoplay,
      muted: this.muted,
    });
    if (!resource?.handle) return null;
    this.resource = resource;
    this.width = Math.max(0, Math.trunc(Number(resource.width) || this.width));
    this.height = Math.max(0, Math.trunc(Number(resource.height) || this.height));
    return resource;
  }

  getDescriptorIndex() {
    if (this.gpu?.isNative !== true || !this.resource) return 0;
    return Number(
      this.gpu.getDescriptorIndex(this.resource, 'srv'),
    ) >>> 0;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const resource = this.resource;
    this.resource = null;
    if (!resource) return;
    try {
      if (typeof this.gpu?.destroy === 'function') this.gpu.destroy(resource);
      else resource.destroy?.();
    } catch {}
  }
}
