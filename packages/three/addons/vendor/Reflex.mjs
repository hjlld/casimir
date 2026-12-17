const MODES = Object.freeze({ off: 0, on: 1, boost: 2 });
export class Reflex {
  constructor(options = {}) {
    this.type = 'Reflex'; this.id = options.id || 'Reflex'; this.name = options.name || this.id;
    this.mode = options.mode || 'off'; this.renderer = null; this.enabled = options.enabled !== false;
    this.needsGBuffer = false;
  }
  static isSupported(device) {
    return device?.getAdapterInfo?.()?.features?.reflex === true;
  }
  static modeValue(mode) {
    if (typeof mode === 'number') {
      if (Number.isInteger(mode) && mode >= 0 && mode <= 2) return mode;
    } else if (MODES[mode] !== undefined) return MODES[mode];
    throw new RangeError('Reflex mode must be off, on, boost, 0, 1, or 2');
  }
  attach(renderer) {
    if (!Reflex.isSupported(renderer?.device)) throw new Error('Reflex is not supported by this adapter');
    this.renderer = renderer;
    try {
      renderer.renderGraph.insertPassBefore('CompositePass', { id: this.id, name: this.name,
        pass: this, dependencies: ['TransparentForwardPass'] });
    } catch (error) {
      if (!String(error?.message).includes('Unknown RenderGraph pass')) throw error;
      renderer.renderGraph.addPass({ id: this.id, name: this.name, pass: this });
    }
    this._registered = true; return this;
  }
  setMode(mode) { this.mode = mode; return this; }
  setEnabled(enabled) {
    const next = enabled !== false;
    if (!next && this.enabled) this._send(0);
    this.enabled = next; return this;
  }
  record(encoder) {
    encoder.setReflexMode(this.enabled ? this.mode : 'off');
  }
  _send(mode) {
    if (!this.renderer?.device?.createCommandEncoder) return;
    const encoder = this.renderer.device.createCommandEncoder();
    encoder.setReflexMode(mode);
    encoder.submit(true);
  }
  dispose() {
    if (this.enabled) this._send(0);
    this.enabled = false;
    if (this._registered) { try { this.renderer.renderGraph.removePass(this.id); } catch {} }
    this._registered = false; this.renderer = null;
  }
}
