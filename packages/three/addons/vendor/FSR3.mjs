import { UpscalerPass, adapterFeatures } from './UpscalerPass.mjs';

/** FSR 3 temporal upscaler for supported AMD and compatible graphics adapters. */
export class FSR3 extends UpscalerPass {
  /** Creates an FSR 3 pass. @param {object} [options] - Upscaler identifier, mode, sharpness, and enabled state. */
  constructor(options = {}) {
    super({ mode: 'quality', ...options }, 'FSR3');
    this.backend = 'fsr3'; this.needsGBuffer = true;
  }
  /** Tests adapter support for FSR 3 upscaling. @param {object} device - Graphics device. @returns {boolean} Whether FSR 3 is available. */
  static isSupported(device) { return adapterFeatures(device).features.fsr3 === true; }
  /** Reads upscale, frame-generation, and capability versions. @param {object} device - Graphics device. @returns {object} Version and frame-generation data. */
  static getSupportedVersions(device) {
    const { features, vendor } = adapterFeatures(device);
    return { upscaleVersion: vendor.fsrUpscaleVersion || '',
      frameGenVersion: vendor.fsrFrameGenVersion || '',
      frameGenSupported: features.fsr3FrameGen === true };
  }
  /** Reports whether the attached adapter supports FSR 3. @returns {boolean} Whether this pass can run. */
  isSupported() { return FSR3.isSupported(this.renderer?.device); }
  /** Returns the adapter diagnostic for unavailable FSR 3. @returns {string} Unavailability reason. */
  unsupportedReason() {
    const info = this.renderer?.device?.getAdapterInfo?.() || {};
    return String(info.vendor?.lastError || info.lastError || 'the adapter did not report this capability');
  }
  /** Compiles and validates FSR 3 state. @param {object} device - Graphics device. @param {object} [renderer] - Active renderer. @throws {Error} When FSR 3 is unsupported. */
  compile(device, renderer) {
    if (renderer?.device === device && this.renderer !== renderer) this.renderer = renderer;
    super.compile();
  }
}
