import { requestNativeDevice } from '@casimir-gpu/gpu';
import { OfflineExportUi } from './OfflineExportUi.mjs';
import {
  DEFAULT_CODEC, DEFAULT_FPS, DEFAULT_WARMUP_FRAMES, MAX_WAIT_MS,
  copyProjection, delay, emptyStats, nonNegativeInteger, normalizeAudioTracks,
  normalizeCodec, normalizeOutputUri, nowMs, positiveInteger, positiveNumber,
} from './OfflineExportValidation.mjs';

/**
 * Deterministic hardware-video exporter. Every recorded pixel stays in a
 * native GPU texture from NativeRenderer.getRecordTarget() to NVENC.
 */
export class OfflineExporter {
  constructor(renderer, scene, camera, options = {}) {
    if (!renderer || typeof renderer.render !== 'function') {
      throw new TypeError('OfflineExporter requires a renderer');
    }
    if (!scene || !camera) {
      throw new TypeError('OfflineExporter requires a scene and camera');
    }
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = positiveInteger(options.width, 1920, 'width');
    this.height = positiveInteger(options.height, 1080, 'height');
    if ((this.width & 1) || (this.height & 1)) {
      throw new TypeError('NVENC export dimensions must be even');
    }
    this.fps = positiveInteger(options.fps, DEFAULT_FPS, 'fps');
    this.codec = normalizeCodec(options.codec ?? DEFAULT_CODEC);
    this.bitrateMbps = positiveNumber(options.bitrateMbps,
      this.width * this.height >= 3840 * 2160 ? 60 : 24, 'bitrateMbps');
    this.outputPath = normalizeOutputUri(options.outputPath ?? options.outputUri);
    this.warmupFrames = nonNegativeInteger(
      options.warmupFrames, DEFAULT_WARMUP_FRAMES, 'warmupFrames',
    );
    this.audioTracks = normalizeAudioTracks(
      options.audioTracks ?? (options.audioTrack ? [options.audioTrack] : []),
    );
    this.audioTrackCount = 0;
    this.physicsWorld = options.physicsWorld ?? null;
    this.onStep = typeof options.onStep === 'function' ? options.onStep : null;
    this._gpu = options.gpu ?? options.device ?? renderer.device ??
      requestNativeDevice({ canvas: renderer.domElement });
    this._ui = new OfflineExportUi({
      title: options.overlayTitle,
      showOverlay: options.showProgressOverlay,
      pauseAnimationFrames: options.pausePageRaf,
    });
    this._recorder = null;
    this._recorderStats = emptyStats();
    this._savedState = null;
    this._started = false;
    this._finished = false;
    this._cancelled = false;
    this._disposed = false;
    this._finishing = null;
    this.frameIndex = 0;
    this.timeSec = 0;
    this.recordedFrames = 0;
    this.elapsedWallMs = 0;
    this.effectiveExportFps = 0;
    this._rangeStart = 0;
  }

  get isNative() {
    return this.renderer?.isNative === true && this._gpu?.isNative === true;
  }

  get recorderStats() {
    return Object.freeze({ ...this._recorderStats });
  }

  get cancelled() {
    return this._cancelled;
  }

  get rafCallbacksSuppressed() {
    return this._ui.rafCallbacksSuppressed;
  }

  _assertLive() {
    if (this._disposed) throw new Error('OfflineExporter has been disposed');
  }

  _assertNative() {
    if (!this.isNative) {
      throw new Error('OfflineExporter requires a native GPU renderer and device');
    }
  }

  _captureState() {
    this._savedState = {
      width: this.renderer.width,
      height: this.renderer.height,
      pixelRatio: Number(this.renderer.getPixelRatio?.() ??
        this.renderer.pixelRatio ?? 1),
      renderScale: Number(this.renderer.renderScale ?? 1),
      aspect: this.camera && 'aspect' in this.camera
        ? this.camera.aspect : undefined,
      projection: copyProjection(this.camera),
    };
  }

  _configureState() {
    this.renderer.setPixelRatio?.(1);
    this.renderer.setSize(this.width, this.height, false);
    if (this.camera && 'aspect' in this.camera) {
      this.camera.aspect = this.width / this.height;
    }
    this.camera.updateProjectionMatrix?.();
  }

  _restoreState() {
    const saved = this._savedState;
    if (!saved) return;
    this.renderer.setPixelRatio?.(saved.pixelRatio);
    this.renderer.setSize(saved.width, saved.height, false);
    if (typeof this.renderer.setRenderScale === 'function' &&
        Number(this.renderer.renderScale) !== saved.renderScale) {
      this.renderer.setRenderScale(saved.renderScale);
    }
    if (this.camera && 'aspect' in this.camera) {
      this.camera.aspect = saved.aspect;
    }
    this.camera.updateProjectionMatrix?.();
    const elements = this.camera.projectionMatrix?.elements;
    if (saved.projection && elements &&
        saved.projection.length === elements.length) {
      for (let index = 0; index < elements.length; index++) {
        elements[index] = saved.projection[index];
      }
    }
    this._savedState = null;
  }

  _endUiAndRestore() {
    try {
      this._ui.close();
    } finally {
      this._restoreState();
    }
  }

  _destroyRecorder() {
    try {
      this._recorder?.destroy?.();
    } catch {
      // Cleanup follows the authoritative recorder error.
    }
    this._recorder = null;
    this.audioTrackCount = 0;
  }

  _pumpDevice() {
    try {
      this._gpu.pumpFrame?.();
    } catch {
      // A later poll of framesExecuted/getLastError reports the real failure.
    }
  }

  async _waitForNativeFrame(previous, label, timeoutMs = MAX_WAIT_MS) {
    const deadline = nowMs() + timeoutMs;
    while (nowMs() < deadline) {
      this._pumpDevice();
      const executed = Number(this._gpu.getAdapterInfo?.()?.framesExecuted);
      if (Number.isFinite(executed) && executed > previous) return executed;
      await delay(1);
    }
    throw new Error(`${label} did not advance the native GPU frame sequence`);
  }

  _framesExecuted() {
    const value = Number(this._gpu.getAdapterInfo?.()?.framesExecuted);
    if (!Number.isFinite(value)) {
      throw new Error('Native adapter info does not expose framesExecuted');
    }
    return value;
  }

  _physicsStep() {
    this.physicsWorld?.step(1 / this.fps);
    this.physicsWorld?.syncTransforms?.();
  }

  async start() {
    this._assertLive();
    if (this._started) return this;
    if (this._cancelled) throw new Error('OfflineExporter was cancelled');
    this._assertNative();
    this._ui.open('Preparing hardware encoder');
    try {
      this._captureState();
      this._configureState();
      if (typeof this.renderer.ready === 'function') {
        await this.renderer.ready(this.scene);
      }
      if (this._cancelled) return this;
      const target = this.renderer.getRecordTarget?.();
      if (!target?.handle) {
        throw new Error('Renderer getRecordTarget() did not return a GPU texture');
      }
      this._recorder = this._gpu.createHardwareRecorder({
        width: this.width, height: this.height, fps: this.fps,
        codec: this.codec, hdr10Bit: this.codec === 'hevc-10bit',
        bitrateMbps: this.bitrateMbps, outputUri: this.outputPath,
      });
      if (!this._recorder?.handle) {
        throw new Error('Hardware recorder creation failed: ' +
          (this._gpu.getLastError?.()?.message || 'no recorder handle'));
      }
      for (const track of this.audioTracks) {
        if (!this._gpu.addRecorderAudioTrack(this._recorder, track)) {
          throw new Error('Hardware recorder rejected an audio track: ' +
            (this._gpu.getLastError?.()?.message || track.assetUri));
        }
        this.audioTrackCount++;
      }
      const primeFrames = this._framesExecuted();
      this.renderer.render(this.scene, this.camera, 0);
      await this._waitForNativeFrame(primeFrames, 'Export priming frame');
      this.frameIndex = -this.warmupFrames;
      this.timeSec = 0;
      for (let warmup = 0; warmup < this.warmupFrames; warmup++) {
        this._ui.update({ message: 'Warming up',
          current: warmup, total: this.warmupFrames, elapsedMs: 0 });
        const previous = this._framesExecuted();
        this.onStep?.({ frameIndex: this.frameIndex, timeSec: 0,
          dt: 1 / this.fps, isWarmup: true });
        this.renderer.render(this.scene, this.camera, 0);
        await this._waitForNativeFrame(previous, `Warmup frame ${warmup}`);
        this.frameIndex++;
        if (this._cancelled) return this;
      }
      this.frameIndex = 0;
      this.timeSec = 0;
      this._started = true;
      this._rangeStart = nowMs();
      this._ui.update({ message: 'Rendering 0 / 0', current: 0, total: 0 });
      return this;
    } catch (error) {
      this._destroyRecorder();
      this._finished = true;
      try { this._endUiAndRestore(); } catch { /* preserve primary error */ }
      throw error;
    }
  }

  stepFrame(dt = 1 / this.fps) {
    this._assertLive();
    if (!this._started) throw new Error('Call start() before stepFrame()');
    if (this._finished) throw new Error('Cannot step a finished exporter');
    if (this._cancelled) throw new Error('OfflineExporter was cancelled');
    if (!Number.isFinite(Number(dt)) || Number(dt) <= 0) {
      throw new TypeError('dt must be a positive finite number');
    }
    const fixedDt = 1 / this.fps;
    this.timeSec = this.frameIndex / this.fps;
    this.onStep?.({ frameIndex: this.frameIndex, timeSec: this.timeSec,
      dt: fixedDt, isWarmup: false });
    this.renderer.setSimulationTime?.(this.timeSec);
    this._physicsStep();
    this.renderer.render(this.scene, this.camera, fixedDt);
    const target = this.renderer.getRecordTarget?.();
    if (!target?.handle) throw new Error('Renderer record target is unavailable');
    if (!this._gpu.recordTexture(this._recorder, target, this.frameIndex)) {
      throw new Error(`NVENC frame ${this.frameIndex} submission failed: ` +
        (this._gpu.getLastError?.()?.message || 'recordTexture rejected'));
    }
    const step = Object.freeze({
      frameIndex: this.frameIndex, timeSec: this.timeSec,
      dt: fixedDt, recordedFrames: ++this.recordedFrames,
    });
    this.frameIndex++;
    this.timeSec = this.frameIndex / this.fps;
    return step;
  }

  async _refreshStats() {
    if (this._recorder) {
      this._recorderStats = Object.freeze({
        ...this._recorder.getStats?.(),
      });
    }
    return this._recorderStats;
  }

  async _completeFinish() {
    let failure = null;
    try {
      this._assertLive();
      if (this._cancelled) throw new Error('OfflineExporter was cancelled');
      if (!this._recorder) throw new Error('No active hardware recorder');
      if (!this._gpu.finishHardwareRecorder(this._recorder)) {
        throw new Error('Hardware recorder finish request was rejected');
      }
      const deadline = nowMs() + MAX_WAIT_MS;
      while (nowMs() < deadline) {
        this._pumpDevice();
        await this._refreshStats();
        const stats = this._recorderStats;
        if (stats.backend !== 'unavailable' &&
            stats.encodedFrames >= this.recordedFrames &&
            stats.zeroCopyInput === true) break;
        await delay(8);
      }
      const stats = this._recorderStats;
      const gpuError = this._gpu.getLastError?.() ?? { seq: 0 };
      if (stats.encodedFrames < this.recordedFrames ||
          stats.backend === 'unavailable') {
        throw new Error(`Hardware recorder did not encode every frame (${
          stats.encodedFrames}/${this.recordedFrames})`);
      }
      if (stats.zeroCopyInput !== true) {
        throw new Error('Hardware recorder did not confirm zero-copy input');
      }
      if (gpuError.seq !== 0) {
        throw new Error('GPU error during export: ' + gpuError.message);
      }
      return { ...stats, gpuError };
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      this._finished = true;
      if (!this._started) this._finished = true;
      try { this._endUiAndRestore(); } catch (error) {
        if (!failure) throw error;
      }
    }
  }

  async finish() {
    this._assertLive();
    if (this._finished) return { ...this._recorderStats };
    if (this._finishing) return this._finishing;
    this._finishing = this._completeFinish();
    try {
      return await this._finishing;
    } finally {
      this._finishing = null;
    }
  }

  async renderRange(options = {}) {
    this._assertLive();
    const hasFrames = options.frames != null || options.totalFrames != null;
    const requestedFrames = Math.max(1, Math.ceil(
      Number(options.durationSec ?? 0) * this.fps,
    ));
    const totalFrames = positiveInteger(
      options.frames ?? options.totalFrames,
      hasFrames ? 1 : Math.max(1, requestedFrames), 'frames',
    );
    const onProgress = typeof options.onProgress === 'function'
      ? options.onProgress : null;
    if (!this._started) await this.start();
    this._rangeStart = nowMs();
    let completed = 0;
    try {
      for (; completed < totalFrames; completed++) {
        if (this._cancelled) return this._result(totalFrames, 0);
        const previous = this._framesExecuted();
        const step = this.stepFrame();
        await this._waitForNativeFrame(previous,
          `Offline frame ${step.frameIndex}`);
        this.elapsedWallMs = Math.max(0, nowMs() - this._rangeStart);
        this._ui.update({ message: `Rendering ${completed + 1} / ${totalFrames}`,
          current: completed + 1, total: totalFrames,
          elapsedMs: this.elapsedWallMs });
        onProgress?.({ completedFrames: completed + 1, totalFrames,
          frameIndex: step.frameIndex });
        await Promise.resolve();
      }
      this._ui.update({ message: 'Finalizing MP4', indeterminate: true,
        elapsedMs: nowMs() - this._rangeStart });
      const stats = await this.finish();
      this.elapsedWallMs = Math.max(0, nowMs() - this._rangeStart);
      this.effectiveExportFps = this.elapsedWallMs > 0
        ? completed / (this.elapsedWallMs / 1000) : 0;
      return this._result(totalFrames, stats);
    } catch (error) {
      if (this._cancelled) return this._result(totalFrames, 0);
      this._destroyRecorder();
      this._finished = true;
      try { this._endUiAndRestore(); } catch { /* preserve primary error */ }
      throw error;
    }
  }

  _result(totalFrames, stats = this._recorderStats) {
    const snapshot = { ...stats };
    delete snapshot.gpuError;
    return Object.freeze({
      ...snapshot,
      outputPath: this.outputPath, width: this.width, height: this.height,
      fps: this.fps, codec: this.codec, totalFrames,
      warmupFrames: this.warmupFrames, recordedFrames: this.recordedFrames,
      audioTrackCount: this.audioTrackCount,
      elapsedWallMs: this.elapsedWallMs,
      effectiveExportFps: this.effectiveExportFps,
      rafCallbacksSuppressed: this.rafCallbacksSuppressed,
      overlayShown: this._ui.overlayShown, cancelled: this._cancelled,
      recorderStats: snapshot,
      ...(stats.gpuError ? { gpuError: stats.gpuError } : {}),
    });
  }

  async cancel() {
    if (this._finished || this._cancelled) return;
    if (this._finishing) {
      try { await this._finishing; } catch { /* cancellation remains authoritative */ }
      return;
    }
    this._cancelled = true;
    try {
      this._destroyRecorder();
    } finally {
      this._finished = true;
      this._endUiAndRestore();
    }
  }

  async dispose() {
    if (this._disposed) return;
    let failure = null;
    try {
      if (this._started && !this._finished && !this._cancelled) {
        await this.finish();
      }
    } catch (error) {
      failure = error;
      this._destroyRecorder();
    } finally {
      this._destroyRecorder();
      this._ui.close();
      try { this._restoreState(); } catch (error) {
        if (!failure) failure = error;
      }
      this._started = false;
      this._disposed = true;
    }
    if (failure) throw failure;
  }
}

export default OfflineExporter;
