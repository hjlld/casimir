import { RTPassBase } from './RTPassBase.mjs';
export class ReSTIRDIPass extends RTPassBase {
  constructor(options = {}) { super(options, 'di'); this.type = 'ReSTIRDIPass'; this.id = options.id || this.type; this.name = options.name || this.id; }
}
