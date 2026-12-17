import { PostPassBase, constantFloat } from './PostPassBase.mjs';
import { FXAA_SOURCE } from './PostShaders.mjs';

export class FXAAPass extends PostPassBase {
  constructor(options = {}) {
    super({ ...options, needsGBuffer: options.needsGBuffer === true }, 'FXAAPass', FXAA_SOURCE);
    this.contrastThreshold = Number(options.contrastThreshold ?? 0.12);
    this.relativeThreshold = Number(options.relativeThreshold ?? 0.18);
    this.subpixelBlend = Number(options.subpixelBlend ?? 0.25);
    this.edgeThreshold = Number(options.edgeThreshold ?? 0.25);
  }
  pack(constants) {
    constants[4] = constantFloat(this.contrastThreshold);
    constants[5] = constantFloat(this.relativeThreshold);
    constants[6] = constantFloat(this.subpixelBlend);
    constants[7] = constantFloat(this.edgeThreshold);
    return constants;
  }
}
