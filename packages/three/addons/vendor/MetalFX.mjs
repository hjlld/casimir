import { UnsupportedBackendError } from './errors.mjs';

/** MetalFX upscaler for Apple graphics backends that expose the MetalFX capability. */
export class MetalFX {
    /**
     * Creates a MetalFX pass.
     * @param {Record<string, number | string | boolean | null>} [options] - Identifier, name, device, and enabled state.
     */
  constructor(options = {}) {
    this.type = 'MetalFX'; this.id = options.id || 'MetalFX'; this.name = options.name || this.id;
    this.enabled = options.enabled !== false; this.device = options.device || null;
    this.renderer = null; this.needsGBuffer = false;
  }
    /**
     * Tests whether a device exposes MetalFX.
     * @param {Record<string, number | string | boolean | null>} device - Graphics device.
     * @returns {boolean} Whether the Metal backend supports MetalFX.
     */
  static isSupported(device) {
    return device?.backend === 'metal' && device?.getAdapterInfo?.()?.features?.metalFX === true;
  }
  _assert(device = this.device || this.renderer?.device) {
    if (!MetalFX.isSupported(device)) {
      throw new UnsupportedBackendError('MetalFX', device?.backend || 'unknown', 'metal');
    }
  }
    /**
     * Attaches the pass to a renderer.
     * @param {Record<string, number | string | boolean | null>} renderer - Active renderer.
     * @returns {this} This pass.
     */
  attach(renderer) { this.renderer = renderer; this.device = renderer?.device || this.device; return this; }
    /**
     * Validates MetalFX support.
     * @param {Record<string, number | string | boolean | null>} [device] - Graphics device.
     * @throws {Error} When MetalFX is unavailable.
     */
  compile(device = this.device) { this._assert(device); }
    /**
     * Records MetalFX through the active render context.
     * @param {Record<string, number | string | boolean | null>} encoder - Command encoder.
     * @param {Record<string, number | string | boolean | null>} context - Render context with an optional native execution callback.
     * @returns {number | string | boolean | Record<string, number | string | boolean | null> | null} Result from the MetalFX execution callback.
     * @throws {Error} When the backend or binding is unavailable.
     */
  record(encoder, context) {
    this.renderer = context.renderer || this.renderer;
    this._assert(this.renderer?.device || this.device);
    if (typeof context.runMetalFX === 'function') return context.runMetalFX(encoder);
    throw new UnsupportedBackendError('MetalFX', 'metal without a native MetalFX execution binding', 'metal');
  }
  /** Disables the pass and clears renderer state. */
  dispose() { this.enabled = false; this.renderer = null; }
}
