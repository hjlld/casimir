import { TextureUsage } from '@casimir-gpu/gpu';
import { PostPassBase, constantFloat } from './PostPassBase.mjs';
import { TAA_SOURCE } from './PostShaders.mjs';
import { halton } from '../vendor/UpscalerPass.mjs';

export class TAAPass extends PostPassBase {
  constructor(options = {}) {
    super({ ...options, needsGBuffer: true }, 'TAAPass', TAA_SOURCE);
    this.historyBlend = Number(options.historyBlend ?? 0.1);
    this.velocityWeight = Number(options.velocityWeight ?? 4);
    this.cameraJumpThreshold = Number(options.cameraJumpThreshold ?? 0.25);
    this._historyRead = null; this._historyWrite = null; this._historyWidth = 0;
    this._historyHeight = 0; this._previousCamera = null; this._resetHistory = true;
    this._taaFrame = 0;
  }
  reset() { this._resetHistory = true; this._previousCamera = null; return this; }
  beforeRender({ renderer, camera }) {
    if (!this.enabled) return;
    if (this.renderer && renderer !== this.renderer) this.attach(renderer);
    const previous = this._previousCamera;
    if (previous) {
      const view = camera.matrixWorldInverse.elements, projection = camera.projectionMatrix.elements;
      let jump = 0;
      for (let i = 0; i < 16; i++) jump = Math.max(jump,
        Math.abs(view[i] - previous.view[i]), Math.abs(projection[i] - previous.projection[i]));
      if (jump > this.cameraJumpThreshold) this._resetHistory = true;
    } else this._resetHistory = true;
    this._previousCamera = { view: [...camera.matrixWorldInverse.elements],
      projection: [...camera.projectionMatrix.elements] };
    renderer.setJitter(halton(this._taaFrame + 1, 2), halton(this._taaFrame + 1, 3));
    this._taaFrame++;
  }
  _ensureHistory(width, height) {
    if (this._historyRead && width === this._historyWidth && height === this._historyHeight) return;
    for (const texture of [this._historyRead, this._historyWrite]) {
      if (texture?.handle) this.device.destroy(texture);
    }
    const create = (label) => this.device.createTexture({ width, height,
      format: 'rgba16float', usage: TextureUsage.STORAGE | TextureUsage.SAMPLED,
      bindless: true, label: `TAA ${label}` });
    this._historyRead = create('history read'); this._historyWrite = create('history write');
    this._historyWidth = width; this._historyHeight = height; this._resetHistory = true;
  }
  pack(constants, context, input, output, width, height) {
    this._ensureHistory(width, height);
    const g = context.gBuffer || context.renderState?.gBuffer;
    if (!g?.motionVectors?.handle || !g?.depth?.handle) {
      throw new Error('TAAPass requires gBuffer.motionVectors and gBuffer.depth');
    }
    constants[6] = this.device.getDescriptorIndex(g.motionVectors, 'srv');
    constants[7] = this.device.getDescriptorIndex(g.depth, 'srv');
    constants[8] = this.device.getDescriptorIndex(this._historyRead, 'srv');
    constants[9] = this.device.getDescriptorIndex(this._historyWrite, 'uav');
    constants[16] = constantFloat(this._resetHistory ? 1 : 0);
    constants[17] = constantFloat(this.historyBlend);
    constants[18] = constantFloat(this.velocityWeight);
    return constants;
  }
  afterDispatch() {
    [this._historyRead, this._historyWrite] = [this._historyWrite, this._historyRead];
    this._resetHistory = false;
  }
  onDisabled() { this.renderer?.clearJitter?.(); this._resetHistory = true; }
  dispose() {
    for (const texture of [this._historyRead, this._historyWrite]) {
      if (texture?.handle) this.device?.destroy(texture);
    }
    this._historyRead = null; this._historyWrite = null;
    super.dispose();
  }
}
