import { RTPassBase } from './RTPassBase.mjs';
export class ReSTIRGIPass extends RTPassBase {
  constructor(options = {}) { super(options, 'gi'); this.type = 'ReSTIRGIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
}
