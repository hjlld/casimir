import { RTPassBase } from './RTPassBase.mjs';
import { buildRestirGiShader } from './ReSTIRGIShader.mjs';
/** ReSTIR indirect-illumination pass for diffuse bounce reservoirs and temporal reuse. */
export class ReSTIRGIPass extends RTPassBase {
    /**
     * Creates an indirect-illumination pass.
     * @param {Record<string, number | string | boolean | null>} [options] - Identifier, sampling, and inherited ray-tracing settings.
     */
  constructor(options = {}) { super(options, 'gi'); this.type = 'ReSTIRGIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
  _shaderSource() { return buildRestirGiShader(); }
    /**
     * Compiles the indirect-light shader and allocates reservoir storage.
     * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
     * @param {Record<string, number | string | boolean | null>} renderer - Active renderer.
     * @returns {Promise<this>} Compiled pass.
     */
  async compile(device, renderer) {
    await super.compile(device, renderer);
    this._ensureReservoirs(48);
    return this;
  }
}
