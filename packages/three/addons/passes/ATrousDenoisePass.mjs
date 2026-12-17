import { RTPassBase } from './RTPassBase.mjs';

export class ATrousDenoisePass extends RTPassBase {
  constructor(options = {}) {
    super(options, 'denoise');
    this.type = 'ATrousDenoisePass'; this.id = options.id || this.type;
    this.name = options.name || this.id;
    this.iterations = Math.max(1, Math.min(4, Math.trunc(options.iterations || 2)));
    this.shadowPass = options.shadowPass || null;
    this.aoPass = options.aoPass || null;
    this.reflectionPass = options.reflectionPass || null;
    this.restirDiPass = options.restirDiPass || null;
    this.restirGiPass = options.restirGiPass || null;
    this.inputPass = options.inputPass || null;
    this.guidePass = options.guidePass || null;
  }

  _discover(graph) {
    const declarations = graph?.passes || [];
    const enabled = (candidate) => declarations.some((entry) =>
      entry.enabled && (entry.pass === candidate ||
        entry.id === candidate?.id || entry.name === candidate?.name));
    const find = (kind) => declarations.find((entry) =>
      entry.enabled && entry.pass?.type === kind)?.pass || null;
    for (const key of ['shadowPass', 'aoPass', 'reflectionPass',
      'restirDiPass', 'restirGiPass']) {
      if (this[key] && !enabled(this[key])) this[key] = null;
    }
    this.shadowPass ||= find('DXRShadowPass');
    this.aoPass ||= find('RTAOPass');
    this.reflectionPass ||= find('DXRReflectionPass');
    this.restirDiPass ||= find('ReSTIRDIPass');
    this.restirGiPass ||= find('ReSTIRGIPass');
    if (this.inputPass && !enabled(this.inputPass)) this.inputPass = null;
    this.inputPass ||= this.restirGiPass || this.restirDiPass ||
      this.reflectionPass || this.aoPass || this.shadowPass;
    this.guidePass = this.shadowPass || this.aoPass || null;
  }

  record(encoder, context = {}) {
    this._discover(context.graph);
    if (!this.inputPass) return this;
    const normalOutput = this._output;
    this._output = context.frameTarget || normalOutput;
    super.record(encoder, context);
    this._output = normalOutput;
    return this;
  }
}
