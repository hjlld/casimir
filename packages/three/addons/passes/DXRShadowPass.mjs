import { RTPassBase } from './RTPassBase.mjs';

class ShadowPass extends RTPassBase {
  constructor(options = {}) {
    super(options, 'shadow');
    this.type = 'DXRShadowPass'; this.id = options.id || this.type;
    this.name = options.name || this.id;
    this.mode = options.mode === 'rayquery' ? 'rayquery' : 'rtpso';
    this.samplesPerPixel = Math.max(1, Math.trunc(options.samplesPerPixel || 1));
  }
}
export { ShadowPass as DXRShadowPass };
