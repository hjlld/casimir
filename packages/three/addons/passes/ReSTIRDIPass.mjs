import { RTPassBase } from './RTPassBase.mjs';
import { buildRestirDiShader } from './ReSTIRDIShader.mjs';
/** ReSTIR direct-illumination pass for many-light reservoir resampling with temporal reuse. */
export class ReSTIRDIPass extends RTPassBase {
    /**
     * Creates a direct-illumination pass.
     * @param {Record<string, number | string | boolean | null>} [options] - Identifier, sampling, and inherited ray-tracing settings.
     */
  constructor(options = {}) { super(options, 'di'); this.type = 'ReSTIRDIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
  _shaderSource() { return buildRestirDiShader(); }
    /**
     * Compiles the direct-light shader and allocates reservoir storage.
     * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
     * @param {Record<string, number | string | boolean | null>} renderer - Active renderer.
     * @returns {Promise<this>} Compiled pass.
     */
  async compile(device, renderer) {
    await super.compile(device, renderer);
    this._ensureReservoirs(32);
    return this;
  }
}
