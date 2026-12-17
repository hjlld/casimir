import { PostPassBase, constantFloat } from './PostPassBase.mjs';
import { DOF_SOURCE } from './PostShaders.mjs';

export class DepthOfFieldPass extends PostPassBase {
  constructor(options = {}) {
    super({ ...options, needsGBuffer: true }, 'DepthOfFieldPass', DOF_SOURCE);
    this.focusDistance = Number(options.focusDistance ?? 10);
    this.focalLength = Number(options.focalLength ?? 50) / 1000;
    this.fStop = Number(options.fStop ?? 2.8);
    this.maxBlur = Number(options.maxBlur ?? 12);
  }
  pack(constants, context) {
    const g = context.gBuffer || context.renderState?.gBuffer;
    if (!g?.depth?.handle) throw new Error('DepthOfFieldPass requires gBuffer.depth');
    constants[6] = this.device.getDescriptorIndex(g.depth, 'srv');
    constants[16] = constantFloat(this.focusDistance);
    constants[17] = constantFloat(this.focalLength);
    constants[18] = constantFloat(this.fStop);
    constants[19] = constantFloat(this.maxBlur);
    constants[20] = constantFloat(Number(context.camera?.near ?? 0.1));
    constants[21] = constantFloat(Number(context.camera?.far ?? 1000));
    return constants;
  }
}
