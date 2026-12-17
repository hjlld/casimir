import { RTPassBase } from './RTPassBase.mjs';
import { buildRestirDiShader } from './ReSTIRDIShader.mjs';
export class ReSTIRDIPass extends RTPassBase {
  constructor(options = {}) { super(options, 'di'); this.type = 'ReSTIRDIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
  _shaderSource() { return buildRestirDiShader(); }
  async compile(device, renderer) {
    await super.compile(device, renderer);
    this._ensureReservoirs(32);
    return this;
  }
}
