import { UnsupportedBackendError } from './errors.mjs';

export class MetalFX {
  constructor(options = {}) {
    this.type = 'MetalFX'; this.id = options.id || 'MetalFX'; this.name = options.name || this.id;
    this.enabled = options.enabled !== false; this.device = options.device || null;
    this.renderer = null; this.needsGBuffer = false;
  }
  static isSupported(device) {
    return device?.backend === 'metal' && device?.getAdapterInfo?.()?.features?.metalFX === true;
  }
  _assert(device = this.device || this.renderer?.device) {
    if (!MetalFX.isSupported(device)) {
      throw new UnsupportedBackendError('MetalFX', device?.backend || 'unknown', 'metal');
    }
  }
  attach(renderer) { this.renderer = renderer; this.device = renderer?.device || this.device; return this; }
  compile(device = this.device) { this._assert(device); }
  record(encoder, context) {
    this.renderer = context.renderer || this.renderer;
    this._assert(this.renderer?.device || this.device);
    if (typeof context.runMetalFX === 'function') return context.runMetalFX(encoder);
    throw new UnsupportedBackendError('MetalFX', 'metal without a native MetalFX execution binding', 'metal');
  }
  dispose() { this.enabled = false; this.renderer = null; }
}
