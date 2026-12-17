import { UpscalerPass, adapterFeatures } from './UpscalerPass.mjs';

export class FSR3 extends UpscalerPass {
  constructor(options = {}) {
    super({ mode: 'quality', ...options }, 'FSR3');
    this.backend = 'fsr3'; this.needsGBuffer = true;
  }
  static isSupported(device) { return adapterFeatures(device).features.fsr3 === true; }
  static getSupportedVersions(device) {
    const { features, vendor } = adapterFeatures(device);
    return { upscaleVersion: vendor.fsrUpscaleVersion || '',
      frameGenVersion: vendor.fsrFrameGenVersion || '',
      frameGenSupported: features.fsr3FrameGen === true };
  }
  isSupported() { return FSR3.isSupported(this.renderer?.device); }
  unsupportedReason() {
    const info = this.renderer?.device?.getAdapterInfo?.() || {};
    return String(info.vendor?.lastError || info.lastError || 'the adapter did not report this capability');
  }
  compile(device, renderer) {
    if (renderer?.device === device && this.renderer !== renderer) this.renderer = renderer;
    super.compile();
  }
}
