import { RTPassBase } from './RTPassBase.mjs';

export class ATrousDenoisePass extends RTPassBase {
  constructor(options = {}) {
    super(options, 'denoise');
    this.type = 'ATrousDenoisePass'; this.id = options.id || this.type;
    this.name = options.name || this.id;
    this.iterations = Math.max(1, Math.min(4, Math.trunc(options.iterations || 3)));
    this.shadowPass = options.shadowPass || null;
    this.aoPass = options.aoPass || null;
    this.reflectionPass = options.reflectionPass || null;
    this.restirDiPass = options.restirDiPass || null;
    this.restirGiPass = options.restirGiPass || null;
    this.inputPass = options.inputPass || null;
    this.guidePass = options.guidePass || null;
    this._ping = null; this._pong = null;
  }

  _discover(graph) {
    const declarations = graph?.passes || [];
    const enabled = (candidate) => candidate && candidate.enabled !== false &&
      declarations.every((entry) => !(entry.pass === candidate ||
        entry.id === candidate.id || entry.name === candidate.name) || entry.enabled);
    const find = (kind) => declarations.find((entry) =>
      entry.enabled !== false && entry.pass?.enabled !== false &&
      entry.pass?.type === kind)?.pass || null;
    const active = {};
    for (const key of ['shadowPass', 'aoPass', 'reflectionPass',
      'restirDiPass', 'restirGiPass']) {
      active[key] = enabled(this[key]) ? this[key] : find({
        shadowPass: 'DXRShadowPass', aoPass: 'RTAOPass',
        reflectionPass: 'DXRReflectionPass', restirDiPass: 'ReSTIRDIPass',
        restirGiPass: 'ReSTIRGIPass',
      }[key]);
    }
    active.inputPass = enabled(this.inputPass) ? this.inputPass :
      active.restirGiPass || active.restirDiPass || active.reflectionPass ||
      active.aoPass || active.shadowPass;
    active.guidePass = active.shadowPass || active.aoPass || null;
    return active;
  }

  record(encoder, context = {}) {
    if (this.enabled === false) return this;
    const active = this._discover(context.graph || this._renderer?.renderGraph);
    this._activeInputPass = active.inputPass;
    this._activeGuidePass = active.guidePass;
    if (!active.inputPass) {
      this._activeInputPass = null;
      return this;
    }
    if (!this._ping) {
      this._ping = this._createTexture();
      this._pong = this._createTexture();
    }
    let source = active.inputPass;
    let destination = this._ping;
    for (let round = 0; round < this.iterations; round++) {
      this._filterInput = source;
      this.filterStep = 1 << round;
      this._output = destination;
      super.record(encoder, context);
      source = { outputResource: destination };
      destination = destination === this._ping ? this._pong : this._ping;
    }
    this._filterInput = null;
    this._output = source.outputResource;
    this.outputResource = source.outputResource;
    this._activeInputPass = null;
    return this;
  }

  dispose() {
    this._output = null;
    super.dispose();
    for (const texture of [this._ping, this._pong]) {
      if (texture?.handle) this._device?.destroy(texture);
    }
    this._ping = null; this._pong = null;
  }
}
