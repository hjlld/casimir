import { RTPassBase } from './RTPassBase.mjs';
export class RTAOPass extends RTPassBase {
  constructor(options = {}) { super(options, 'ao'); this.type = 'RTAOPass'; this.id = options.id || this.type; this.name = options.name || this.id; this.samplesPerPixel = Math.max(1, Math.trunc(options.samplesPerPixel || 8)); }
}
