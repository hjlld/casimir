// Self-contained animation loop controller backing CasimirD3D12Renderer.setAnimationLoop.

export class CasimirAnimationLoop {
  constructor() {
    this._callback = null;
    this._rafId = 0;
    this._running = false;
    this._disposed = false;
    this._onFrame = this._onFrame.bind(this);
  }

  get active() {
    return this._running && this._callback !== null;
  }

  setAnimationLoop(callback) {
    if (this._disposed) return;
    if (callback !== null && callback !== undefined && typeof callback !== 'function') {
      throw new TypeError('setAnimationLoop expects a function or null');
    }
    this._callback = callback ?? null;
    if (!this._callback) {
      this.stop();
      return;
    }
    if (!this._running) {
      this._running = true;
      this._schedule();
    }
  }

  stop() {
    this._running = false;
    if (this._rafId && typeof globalThis.cancelAnimationFrame === 'function') {
      try {
        globalThis.cancelAnimationFrame(this._rafId);
      } catch {}
    }
    this._rafId = 0;
  }

  dispose() {
    this._disposed = true;
    this._callback = null;
    this.stop();
  }

  _schedule() {
    if (!this._running || this._disposed || !this._callback) return;
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      return;
    }
    this._rafId = globalThis.requestAnimationFrame(this._onFrame);
  }

  _onFrame(time) {
    this._rafId = 0;
    if (!this._running || this._disposed || !this._callback) return;
    const cb = this._callback;
    cb(time, null);
    if (this._running && !this._disposed && this._callback) {
      this._schedule();
    }
  }
}
