import { UpscalerPass, adapterFeatures } from './UpscalerPass.mjs';
import {
  MissingGuideBufferError, UnsupportedCapabilityError,
} from './errors.mjs';

/** DLSS upscaler for supported NVIDIA graphics adapters, with optional Ray Reconstruction. */
export class DLSS extends UpscalerPass {
    /**
     * Creates a DLSS pass.
     * @param {Record<string, number | string | boolean | null>} [options] - Upscaler options plus the rayReconstruction flag.
     */
  constructor(options = {}) {
    super({ mode: 'quality', ...options }, 'DLSS');
    this.rayReconstruction = options.rayReconstruction === true;
    this.needsGBuffer = true; this.backend = this.rayReconstruction ? 'dlss_rr' : 'dlss_sr';
  }
    /**
     * Tests adapter support for DLSS super resolution.
     * @param {Record<string, number | string | boolean | null>} device - Graphics device.
     * @returns {boolean} Whether DLSS is available.
     */
  static isSupported(device) { return adapterFeatures(device).features.dlss === true; }
    /**
     * Tests adapter support for DLSS Ray Reconstruction.
     * @param {Record<string, number | string | boolean | null>} device - Graphics device.
     * @returns {boolean} Whether Ray Reconstruction is available.
     */
  static isRayReconstructionSupported(device) {
    const { features } = adapterFeatures(device);
    return features.dlss === true && features.dlssRayReconstruction === true;
  }
    /**
     * Reads Streamline, DLSS, and Ray Reconstruction versions.
     * @param {Record<string, number | string | boolean | null>} device - Graphics device.
     * @returns {Record<string, number | string | boolean | null>} Version and frame-generation capability data.
     */
  static getSupportedVersions(device) {
    const { features, vendor } = adapterFeatures(device);
    return { slVersion: vendor.slVersion || '', dlssVersion: vendor.dlssVersion || '',
      dlssRrVersion: vendor.dlssRrVersion || '',
      frameGenSupported: features.dlssFrameGen === true };
  }
    /**
     * Reports whether the attached adapter supports the selected DLSS mode.
     * @returns {boolean} Whether the pass can run.
     */
  isSupported() {
    return this.rayReconstruction ? DLSS.isRayReconstructionSupported(this.renderer?.device) :
      DLSS.isSupported(this.renderer?.device);
  }
    /**
     * Returns the adapter diagnostic for an unavailable DLSS feature.
     * @returns {string} Unavailability reason.
     */
  unsupportedReason() {
    const info = this.renderer?.device?.getAdapterInfo?.() || {};
    return String(info.vendor?.lastError || info.lastError || 'the adapter did not report this capability');
  }
    /**
     * Compiles and validates the selected DLSS mode.
     * @param {Record<string, number | string | boolean | null>} device - Graphics device.
     * @param {Record<string, number | string | boolean | null>} [renderer] - Active renderer.
     * @throws {Error} When Ray Reconstruction is unsupported.
     */
  compile(device, renderer) {
    if (renderer?.device === device && this.renderer !== renderer) this.renderer = renderer;
    super.compile();
    if (this.rayReconstruction && !DLSS.isRayReconstructionSupported(device)) {
      throw new UnsupportedCapabilityError('DLSS Ray Reconstruction', this.unsupportedReason());
    }
  }
    /**
     * Records DLSS super resolution or Ray Reconstruction.
     * @param {Record<string, number | string | boolean | null>} encoder - Command encoder.
     * @param {Record<string, number | string | boolean | null>} context - Frame targets and guide buffers.
     * @throws {Error} When required guide buffers are missing.
     */
  record(encoder, context) {
    this.backend = this.rayReconstruction ? 'dlss_rr' : 'dlss_sr';
    if (this.rayReconstruction) {
      const g = context.gBuffer || context.renderState?.gBuffer || {};
      const missing = ['normalRoughness', 'albedoMetallic'].filter((key) => !g[key]?.handle);
      if (missing.length) throw new MissingGuideBufferError('DLSS Ray Reconstruction', missing);
    }
    super.record(encoder, context);
  }
    /**
     * Enables or disables Ray Reconstruction.
     * @param {boolean} enabled - Desired mode.
     * @returns {this} This pass.
     * @throws {Error} When the adapter does not support Ray Reconstruction.
     */
  setRayReconstruction(enabled) {
    const value = enabled === true;
    if (value && !DLSS.isRayReconstructionSupported(this.renderer?.device)) {
      throw new UnsupportedCapabilityError('DLSS Ray Reconstruction', 'adapter does not support it');
    }
    this.rayReconstruction = value; this.backend = value ? 'dlss_rr' : 'dlss_sr';
    this._resetHistory = true; return this;
  }
}
