import { PostPassBase, constantFloat } from './PostPassBase.mjs';
import { MOTION_BLUR_SOURCE } from './PostShaders.mjs';

export class MotionBlurPass extends PostPassBase {
  constructor(options = {}) {
    super({ ...options, needsGBuffer: true }, 'MotionBlurPass', MOTION_BLUR_SOURCE);
    this.velocityScale = Number(options.velocityScale ?? 1);
    this.sampleCount = Math.max(1, Math.min(8, Math.trunc(options.sampleCount ?? 6)));
    this.maxVelocity = Number(options.maxVelocity ?? 0.05);
  }
  pack(constants, context) {
    const g = context.gBuffer || context.renderState?.gBuffer;
    if (!g?.motionVectors?.handle || !g?.depth?.handle) {
      throw new Error('MotionBlurPass requires gBuffer.motionVectors and gBuffer.depth');
    }
    constants[6] = this.device.getDescriptorIndex(g.motionVectors, 'srv');
    constants[7] = this.device.getDescriptorIndex(g.depth, 'srv');
    constants[16] = constantFloat(this.velocityScale);
    constants[17] = constantFloat(this.maxVelocity);
    constants[18] = constantFloat(this.sampleCount);
    return constants;
  }
}
