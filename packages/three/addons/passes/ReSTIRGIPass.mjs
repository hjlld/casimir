import { RTPassBase } from './RTPassBase.mjs';
import { buildRestirGiShader } from './ReSTIRGIShader.mjs';
export class ReSTIRGIPass extends RTPassBase {
  constructor(options = {}) { super(options, 'gi'); this.type = 'ReSTIRGIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
  _shaderSource() { return buildRestirGiShader(); }
  async compile(device, renderer) {
    await super.compile(device, renderer);
    this._ensureReservoirs(48);
    return this;
  }
}
