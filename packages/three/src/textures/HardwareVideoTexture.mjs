import { Texture } from '../materials.mjs';

/** Video texture backed by hardware decoding and native frame playback. */
export class HardwareVideoTexture extends Texture {
    /**
     * Creates a video texture.
     * @param {ConstructorParameters<typeof import('@casimir-gpu/three').HardwareVideoTexture>[0]} device - Native graphics device, or asset URI for the overloaded form.
     * @param {ConstructorParameters<typeof import('@casimir-gpu/three').HardwareVideoTexture>[1]} assetUri - Authorized asset URI, or options in the overloaded form.
     * @param {import('@casimir-gpu/three').HardwareVideoTextureOptions} [options] - Frame rate, looping, playback, dimensions, and decoding settings.
     * @throws {TypeError} When the device lacks video-texture support.
     * @throws {Error} When resource creation fails.
     */
  constructor(device, assetUri, options = {}) {
    if (typeof device === 'string') {
      options = assetUri || {}; assetUri = device; device = options.device;
    }
    if (!device?.createVideoTexture) throw new TypeError('HardwareVideoTexture requires a native GPU device');
    super(null);
    this.isHardwareVideoTexture = true; this.type = 'HardwareVideoTexture';
    this.device = device; this.assetUri = String(assetUri || options.assetUri || '');
    this.fps = Math.max(Number(options.fps) || 30, 0.001);
    this.loop = options.loop !== false; this.playing = options.playing === true;
    this.currentFrame = 0; this.currentTime = 0; this.frameCount = Number(options.frameCount) || 0;
    this.generateMipmaps = false; this.flipY = false;
    this.gpuResource = device.createVideoTexture(this.assetUri, options);
    if (!this.gpuResource?.handle) throw new Error('Failed to create the hardware video texture resource');
    this.handle = this.gpuResource.handle; this.width = options.width || this.gpuResource.width || 1;
    this.height = options.height || this.gpuResource.height || 1;
    this._pendingFrame = null; this._disposed = false; this._playbackRemainder = 0;
    this._ready = false;
  }
    /**
     * Waits for the hardware decoder lease to become ready.
     * @param {number} [maxFrames=60] - Maximum pumped frames.
     * @returns {Promise<boolean>} True when ready.
     * @throws {Error} When disposed, the lease fails, or readiness times out.
     */
  async ready(maxFrames = 60) {
    if (this._disposed) throw new Error('HardwareVideoTexture is disposed');
    if (this._ready) return true;
    const limit = Math.max(1, Math.trunc(Number(maxFrames) || 60));
    const initialErrorSeq = Number(this.device.getErrorHistory?.().errorSeq || 0);
    let pumped = 0;
    for (let i = 0; i < limit; i++) {
      this.device.pumpFrame?.();
      await new Promise((resolve) => typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 16));
      pumped++;
      const errorSeq = Number(this.device.getErrorHistory?.().errorSeq || 0);
      if (errorSeq !== initialErrorSeq) {
        throw new Error(`HardwareVideoTexture lease failed at GPU error sequence ${errorSeq}`);
      }
      if (this.device.getAdapterInfo?.()?.apiSupport?.videoDecode === true ||
          pumped >= 3) {
        this._ready = true;
        return true;
      }
    }
    throw new Error(`HardwareVideoTexture did not become ready within ${limit} frames`);
  }
    /**
     * Starts playback.
     * @returns {this} This texture.
     * @throws {Error} When disposed.
     */
  play() {
    if (this._disposed) throw new Error('HardwareVideoTexture is disposed');
    this.playing = true; return this;
  }
    /**
     * Pauses playback.
     * @returns {this} This texture.
     */
  pause() { this.playing = false; return this; }
    /**
     * Selects a frame or time position.
     * @param {Parameters<import('@casimir-gpu/three').HardwareVideoTexture["seek"]>[0]} frameOrTimeSec - Position, position string, or options object.
     * @param {import('@casimir-gpu/gpu').StepVideoTextureOptions} [options] - Unit selection.
     * @returns {this} This texture.
     * @throws {Error} When disposed.
     * @throws {RangeError} When the position is invalid.
     */
  seek(frameOrTimeSec, options = {}) {
    if (this._disposed) throw new Error('HardwareVideoTexture is disposed');
    if (frameOrTimeSec && typeof frameOrTimeSec === 'object') {
      options = frameOrTimeSec; frameOrTimeSec = options.frame ?? options.timeSec ?? 0;
    }
    if (typeof frameOrTimeSec === 'string') {
      const seconds = /s$/i.test(frameOrTimeSec.trim());
      frameOrTimeSec = Number.parseFloat(frameOrTimeSec);
      options = { ...options, unit: seconds ? 'seconds' : 'frames' };
    }
    const value = Number(frameOrTimeSec);
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Video seek position must be finite and non-negative');
    const unit = options.unit || (Number.isInteger(value) ? 'frames' : 'seconds');
    return this.stepFrame(unit === 'seconds' ? Math.round(value * this.fps) : Math.trunc(value));
  }
    /**
     * Selects a frame and applies loop or end clamping.
     * @param {number} frameIndex - Target frame.
     * @returns {this} This texture.
     * @throws {Error} When disposed.
     */
  stepFrame(frameIndex) {
    if (this._disposed) throw new Error('HardwareVideoTexture is disposed');
    let frame = Math.max(0, Math.trunc(Number(frameIndex) || 0));
    if (this.frameCount > 0) {
      frame = this.loop ? ((frame % this.frameCount) + this.frameCount) % this.frameCount :
        Math.min(frame, this.frameCount - 1);
    }
    this.currentFrame = frame; this.currentTime = frame / this.fps;
    this._pendingFrame = frame; this._playbackRemainder = 0;
    return this;
  }
    /**
     * Advances playback and records a pending video frame.
     * @param {number} [deltaSeconds=0] - Elapsed time.
     * @param {Parameters<import('@casimir-gpu/three').HardwareVideoTexture["update"]>[1]} [encoder] - Command encoder.
     * @returns {boolean} Whether a frame command was recorded.
     */
  update(deltaSeconds = 0, encoder = null) {
    if (this._disposed) return false;
    if (this.playing && Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      this._playbackRemainder += deltaSeconds * this.fps;
      const advance = Math.floor(this._playbackRemainder + 1e-7);
      if (advance > 0) {
        this._playbackRemainder -= advance;
        let frame = this.currentFrame + advance;
        if (this.frameCount > 0) {
          if (this.loop) frame %= this.frameCount;
          else { frame = Math.min(frame, this.frameCount - 1); if (frame === this.frameCount - 1) this.playing = false; }
        }
        this.currentFrame = frame; this.currentTime = frame / this.fps; this._pendingFrame = frame;
      }
    }
    if (this._pendingFrame == null) return false;
    if (!this._ready) return false;
    if (!encoder?.stepVideoTexture) return false;
    encoder.stepVideoTexture(this, { handle: this.handle, frameIndex: this._pendingFrame,
      loop: this.loop, playbackTimeSec: this._pendingFrame / this.fps,
      frameCount: this.frameCount });
    this._pendingFrame = null;
    return true;
  }
  /** Releases decoder resources and marks the texture disposed. */
  dispose() {
    if (this._disposed) return;
    this._disposed = true; this.playing = false;
    if (this.gpuResource?.handle) this.device.destroy?.(this.gpuResource);
    this.gpuResource = null;
    super.dispose();
  }
}
