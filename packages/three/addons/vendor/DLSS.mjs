import { UpscalerPass, adapterFeatures } from './UpscalerPass.mjs';
import {
  MissingGuideBufferError, UnsupportedCapabilityError,
} from './errors.mjs';

export class DLSS extends UpscalerPass {
  constructor(options = {}) {
    super({ mode: 'quality', ...options }, 'DLSS');
    this.rayReconstruction = options.rayReconstruction === true;
    this.needsGBuffer = true; this.backend = this.rayReconstruction ? 'dlss_rr' : 'dlss_sr';
  }
  static isSupported(device) { return adapterFeatures(device).features.dlss === true; }
  static isRayReconstructionSupported(device) {
    const { features } = adapterFeatures(device);
    return features.dlss === true && features.dlssRayReconstruction === true;
  }
  static getSupportedVersions(device) {
    const { features, vendor } = adapterFeatures(device);
    return { slVersion: vendor.slVersion || '', dlssVersion: vendor.dlssVersion || '',
      dlssRrVersion: vendor.dlssRrVersion || '',
      frameGenSupported: features.dlssFrameGen === true };
  }
  isSupported() {
    return this.rayReconstruction ? DLSS.isRayReconstructionSupported(this.renderer?.device) :
      DLSS.isSupported(this.renderer?.device);
  }
  unsupportedReason() {
    const info = this.renderer?.device?.getAdapterInfo?.() || {};
    return String(info.vendor?.lastError || info.lastError || 'the adapter did not report this capability');
  }
  compile(device, renderer) {
    if (renderer?.device === device && this.renderer !== renderer) this.renderer = renderer;
    super.compile();
    if (this.rayReconstruction && !DLSS.isRayReconstructionSupported(device)) {
      throw new UnsupportedCapabilityError('DLSS Ray Reconstruction', this.unsupportedReason());
    }
  }
  record(encoder, context) {
    this.backend = this.rayReconstruction ? 'dlss_rr' : 'dlss_sr';
    if (this.rayReconstruction) {
      const g = context.gBuffer || context.renderState?.gBuffer || {};
      const missing = ['normalRoughness', 'albedoMetallic'].filter((key) => !g[key]?.handle);
      if (missing.length) throw new MissingGuideBufferError('DLSS Ray Reconstruction', missing);
    }
    super.record(encoder, context);
  }
  setRayReconstruction(enabled) {
    const value = enabled === true;
    if (value && !DLSS.isRayReconstructionSupported(this.renderer?.device)) {
      throw new UnsupportedCapabilityError('DLSS Ray Reconstruction', 'adapter does not support it');
    }
    this.rayReconstruction = value; this.backend = value ? 'dlss_rr' : 'dlss_sr';
    this._resetHistory = true; return this;
  }
}
