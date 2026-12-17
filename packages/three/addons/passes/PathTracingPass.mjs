import { RTPassBase } from './RTPassBase.mjs';

export class PathTracingPass extends RTPassBase {
  constructor(options = {}) {
    super({ ...options, needsGBuffer: true }, 'path');
    this.type = 'PathTracingPass'; this.id = options.id || this.type;
    this.name = options.name || this.id;
    this.samplesPerFrame = Math.max(1, Math.trunc(options.samplesPerFrame || 1));
    this.takeover = options.takeover !== false;
    this.outputTarget = options.outputTarget || null;
  }

  record(encoder, context = {}) {
    super.record(encoder, context);
    return this;
  }
}
