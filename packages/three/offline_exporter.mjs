// Deterministic, frame-stepped offline video export for Casimir scenes.

import { requestCasimirGpuDevice } from '../gpu/index.mjs';

const DEFAULT_FPS = 60;
const DEFAULT_WARMUP_FRAMES = 12;
const DEFAULT_CODEC = 'hevc10';
const DEFAULT_OVERLAY_TITLE = 'Rendering Offline Video';
const MAX_WAIT_FOR_FINISH_MS = 30000;
const MAX_AUDIO_TRACKS = 8;
const SUPPORTED_CODECS = new Set(['hevc10', 'h264', 'av1']);
const RAF_HANDLE_BASE = 0x7f000000;

function positiveInteger(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number <= 0) {
    throw new TypeError(`${label} must be a positive integer`);
  }
  return number;
}

function nonNegativeInteger(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < 0) {
    throw new TypeError(`${label} must be a non-negative integer`);
  }
  return number;
}

function positiveNumber(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || number <= 0) {
    throw new TypeError(`${label} must be a positive number`);
  }
  return number;
}

function nowMs() {
  return globalThis.performance?.now?.() ??
    Number(globalThis.process?.hrtime?.bigint?.() / 1000000n);
}

function validateOutputUri(outputPath) {
  const uri = String(outputPath || '');
  if (!uri.startsWith('casimir-asset://') || /\0/.test(uri)) {
    throw new TypeError(
      'outputPath must be an authorized casimir-asset:// MP4 or MKV URI',
    );
  }
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new TypeError('outputPath is not a valid casimir-asset:// URI');
  }
  if (!/\.(mp4|mkv)$/i.test(parsed.pathname)) {
    throw new TypeError('outputPath must end in .mp4 or .mkv');
  }
  return uri;
}

function normalizeAudioTracks(value) {
  if (value == null) return Object.freeze([]);
  if (!Array.isArray(value)) {
    throw new TypeError('audioTracks must be an array');
  }
  if (value.length > MAX_AUDIO_TRACKS) {
    throw new TypeError(`audioTracks supports at most ${MAX_AUDIO_TRACKS} entries`);
  }
  return Object.freeze(value.map((track, index) => {
    if (!track || typeof track !== 'object') {
      throw new TypeError(`audioTracks[${index}] must be an object`);
    }
    const uri = String(track.uri ?? '');
    if (!/^casimir-asset:\/\/[^/?#\0]+\/[^?#\0]+\.(?:wav|mp3)$/i.test(uri)) {
      throw new TypeError(
        `audioTracks[${index}].uri must be an authorized WAV or MP3 asset URI`,
      );
    }
    const startSec = Number(track.startSec ?? 0);
    if (!Number.isFinite(startSec) || startSec < 0) {
      throw new TypeError(`audioTracks[${index}].startSec must be non-negative`);
    }
    const volume = Number(track.volume ?? 1);
    if (!Number.isFinite(volume) || volume < 0 || volume > 4) {
      throw new TypeError(`audioTracks[${index}].volume must be in [0, 4]`);
    }
    return Object.freeze({
      uri,
      startSec,
      volume,
      loop: track.loop === true,
    });
  }));
}

function emptyRecorderStats() {
  return Object.freeze({
    backend: 'unavailable',
    zeroCopyInput: false,
    cpuPixelReadback: false,
    encodedFrames: 0,
    droppedFrames: 0,
    audioTrackCount: 0,
    avgEncodeMs: 0,
    codec: '',
    hdr10Bit: false,
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.ceil(seconds);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`;
}

/**
 * Scene- and engine-generic deterministic renderer that never derives its
 * simulation timestep from requestAnimationFrame or real time.
 */
export class CasimirOfflineExporter {
  constructor(renderer, scene, camera, options = {}) {
    if (!renderer || typeof renderer.render !== 'function') {
      throw new TypeError('CasimirOfflineExporter requires a renderer');
    }
    if (!scene || !camera) {
      throw new TypeError('CasimirOfflineExporter requires a scene and camera');
    }
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = positiveInteger(options.width, 1920, 'width');
    this.height = positiveInteger(options.height, 1080, 'height');
    if ((this.width & 1) !== 0 || (this.height & 1) !== 0) {
      throw new TypeError('NVENC export dimensions must be even');
    }
    this.fps = positiveNumber(options.fps, DEFAULT_FPS, 'fps');
    this.codec = String(options.codec ?? DEFAULT_CODEC);
    if (!SUPPORTED_CODECS.has(this.codec)) {
      throw new TypeError(`Unsupported codec: ${this.codec}`);
    }
    this.bitrateMbps = positiveNumber(
      options.bitrateMbps,
      this.width * this.height >= 3840 * 2160 ? 60 : 24,
      'bitrateMbps',
    );
    this.outputPath = validateOutputUri(options.outputPath);
    this.warmupFrames = nonNegativeInteger(
      options.warmupFrames,
      DEFAULT_WARMUP_FRAMES,
      'warmupFrames',
    );
    this.audioTracks = normalizeAudioTracks(options.audioTracks);
    this.audioTrackCount = 0;
    this.physicsWorld = options.physicsWorld ?? null;
    this.onStep =
      typeof options.onStep === 'function' ? options.onStep : null;
    this.overlayTitle = String(
      options.overlayTitle ?? DEFAULT_OVERLAY_TITLE,
    ).trim() || DEFAULT_OVERLAY_TITLE;
    this.showProgressOverlay =
      options.showProgressOverlay !== false &&
      !!globalThis.document?.body;
    this.pausePageRaf = options.pausePageRaf !== false;
    this._gpu = options.gpu ?? requestCasimirGpuDevice();
    this._recorder = null;
    this._recorderStats = emptyRecorderStats();
    this._started = false;
    this._finishing = null;
    this._finished = false;
    this._disposed = false;
    this.frameIndex = 0;
    this.timeSec = 0;
    this.recordedFrames = 0;
    this.elapsedWallMs = 0;
    this.effectiveExportFps = 0;
    this.startWallMs = 0;
    this._previousCameraAspect = Number(camera?.aspect) || null;
    this._overlay = null;
    this._overlayShown = false;
    this._overlayEventBlockers = null;
    this._rafPause = null;
    this._rafCallbacksSuppressed = 0;
    this._cancelled = false;
  }

  get isNative() {
    return this.renderer?.isNative === true &&
      this._gpu?.isNative === true;
  }

  get recorderStats() {
    return { ...this._recorderStats };
  }

  get rafCallbacksSuppressed() {
    return this._rafCallbacksSuppressed;
  }

  get cancelled() {
    return this._cancelled;
  }

  _assertLive() {
    if (this._disposed) {
      throw new Error('CasimirOfflineExporter has been disposed');
    }
  }

  _invokeStep(isWarmup, dt) {
    this.renderer.setSimulationTime?.(this.timeSec);
    this.onStep?.({
      frameIndex: this.frameIndex,
      timeSec: this.timeSec,
      dt,
      isWarmup,
    });
  }

  _createOverlay() {
    if (!this.showProgressOverlay || this._overlay) return;
    const document = globalThis.document;
    const overlay = document.createElement('div');
    overlay.dataset.casimirExportOverlay = 'true';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-live', 'polite');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      pointerEvents: 'all',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxSizing: 'border-box',
      padding: '24px',
      color: '#f7f9ff',
      background:
        'radial-gradient(circle at 50% 20%, rgba(43, 58, 91, 0.96), ' +
        'rgba(5, 8, 15, 0.97) 62%)',
      backdropFilter: 'blur(14px) saturate(0.7)',
      WebkitBackdropFilter: 'blur(14px) saturate(0.7)',
      fontFamily:
        'Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
      touchAction: 'none',
      userSelect: 'none',
    });

    const panel = document.createElement('section');
    Object.assign(panel.style, {
      width: 'min(560px, 100%)',
      boxSizing: 'border-box',
      padding: '30px',
      border: '1px solid rgba(160, 191, 255, 0.3)',
      borderRadius: '18px',
      background: 'rgba(10, 15, 27, 0.9)',
      boxShadow: '0 26px 90px rgba(0, 0, 0, 0.58)',
    });

    const eyebrow = document.createElement('div');
    eyebrow.textContent = 'CASIMIR OFFLINE EXPORT';
    Object.assign(eyebrow.style, {
      marginBottom: '10px',
      color: '#8fb9ff',
      fontSize: '11px',
      fontWeight: '700',
      letterSpacing: '0.16em',
    });

    const title = document.createElement('h2');
    title.textContent = this.overlayTitle;
    Object.assign(title.style, {
      margin: '0 0 8px',
      fontSize: 'clamp(22px, 4vw, 30px)',
      lineHeight: '1.15',
      letterSpacing: '-0.025em',
    });

    const spec = document.createElement('div');
    spec.textContent =
      `${this.width}\u00d7${this.height} \u00b7 ${this.fps} FPS \u00b7 ${this.codec}`;
    Object.assign(spec.style, {
      marginBottom: '24px',
      color: '#aeb9cf',
      fontSize: '13px',
    });

    const status = document.createElement('div');
    status.textContent = 'Warming up';
    Object.assign(status.style, {
      marginBottom: '10px',
      fontVariantNumeric: 'tabular-nums',
      fontSize: '15px',
      fontWeight: '600',
    });

    const progressTrack = document.createElement('div');
    Object.assign(progressTrack.style, {
      height: '8px',
      overflow: 'hidden',
      borderRadius: '999px',
      background: 'rgba(255, 255, 255, 0.1)',
    });
    const progressFill = document.createElement('div');
    progressFill.dataset.casimirExportProgress = 'true';
    Object.assign(progressFill.style, {
      width: '0%',
      height: '100%',
      borderRadius: 'inherit',
      background: 'linear-gradient(90deg, #4d8dff, #56e0c2)',
      transition: 'width 120ms linear',
    });
    progressTrack.appendChild(progressFill);

    const metrics = document.createElement('div');
    Object.assign(metrics.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
      gap: '12px',
      marginTop: '18px',
      color: '#94a3bd',
      fontVariantNumeric: 'tabular-nums',
      fontSize: '12px',
    });
    const rate = document.createElement('div');
    const elapsed = document.createElement('div');
    const eta = document.createElement('div');
    metrics.append(rate, elapsed, eta);

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    Object.assign(cancel.style, {
      marginTop: '26px',
      padding: '10px 18px',
      border: '1px solid rgba(255, 255, 255, 0.22)',
      borderRadius: '999px',
      color: '#f7f9ff',
      background: 'rgba(255, 255, 255, 0.08)',
      font: 'inherit',
      fontWeight: '700',
      cursor: 'pointer',
    });
    cancel.addEventListener('click', () => {
      void this.cancel();
    });

    panel.append(eyebrow, title, spec, status, progressTrack, metrics, cancel);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const blockPointer = (event) => {
      if (event.target === cancel || cancel.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const blockKeyboard = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    overlay.addEventListener('pointerdown', blockPointer, true);
    overlay.addEventListener('click', blockPointer, true);
    overlay.addEventListener('keydown', blockKeyboard, true);
    overlay.addEventListener('keyup', blockKeyboard, true);
    overlay.addEventListener('wheel', blockKeyboard, { capture: true, passive: false });
    globalThis.document.addEventListener('keydown', blockKeyboard, true);
    globalThis.document.addEventListener('keyup', blockKeyboard, true);

    this._overlayEventBlockers = {
      blockKeyboard,
      wheelTarget: overlay,
    };
    this._overlay = {
      overlay,
      status,
      progressFill,
      rate,
      elapsed,
      eta,
    };
    this._overlayShown = true;
    this._updateOverlay('Warming up', 0, 0, true, this.startWallMs || nowMs());
  }

  _updateOverlay(statusText, completed, total, warmingOrMuxing, startMs) {
    if (!this._overlay) return;
    const safeTotal = Math.max(0, Number(total) || 0);
    const safeCompleted = Math.max(0, Number(completed) || 0);
    const percent = safeTotal > 0
      ? Math.max(0, Math.min(100, (safeCompleted / safeTotal) * 100))
      : 0;
    const elapsedSec = Math.max(0, (nowMs() - startMs) / 1000);
    const effectiveFps = elapsedSec > 0 ? safeCompleted / elapsedSec : 0;
    const etaSeconds =
      !warmingOrMuxing && effectiveFps > 0 && safeTotal > safeCompleted
        ? (safeTotal - safeCompleted) / effectiveFps
        : null;
    this._overlay.status.textContent = statusText;
    this._overlay.progressFill.style.width = `${percent.toFixed(2)}%`;
    this._overlay.rate.textContent = `Rate  ${effectiveFps.toFixed(1)} fps`;
    this._overlay.elapsed.textContent =
      `Elapsed  ${formatDuration(elapsedSec)}`;
    this._overlay.eta.textContent = `ETA  ${
      warmingOrMuxing ? '--:--' : formatDuration(etaSeconds)
    }`;
  }

  _hideOverlay() {
    const overlay = this._overlay;
    const blockers = this._overlayEventBlockers;
    if (blockers) {
      globalThis.document?.removeEventListener(
        'keydown',
        blockers.blockKeyboard,
        true,
      );
      globalThis.document?.removeEventListener(
        'keyup',
        blockers.blockKeyboard,
        true,
      );
    }
    overlay?.overlay.remove();
    this._overlay = null;
    this._overlayEventBlockers = null;
  }

  _installRafPause() {
    if (!this.pausePageRaf ||
        typeof globalThis.requestAnimationFrame !== 'function') {
      return false;
    }
    if (this._rafPause?.active) return true;
    const nativeRequest =
      globalThis.requestAnimationFrame.bind(globalThis);
    const nativeCancel =
      globalThis.cancelAnimationFrame?.bind(globalThis) ||
      (() => {});
    const queued = new Map();
    let nextId = RAF_HANDLE_BASE;
    const requestAnimationFrameProxy = (callback) => {
      if (typeof callback !== 'function') {
        throw new TypeError('requestAnimationFrame callback must be a function');
      }
      const id = nextId++;
      queued.set(id, callback);
      this._rafCallbacksSuppressed++;
      return id;
    };
    const cancelAnimationFrameProxy = (id) => {
      if (queued.delete(id)) return;
      nativeCancel(id);
    };
    const previousRequest = globalThis.requestAnimationFrame;
    const previousCancel = globalThis.cancelAnimationFrame;

    try {
      globalThis.requestAnimationFrame = requestAnimationFrameProxy;
      globalThis.cancelAnimationFrame = cancelAnimationFrameProxy;
    } catch (error) {
      try {
        globalThis.requestAnimationFrame = previousRequest;
        globalThis.cancelAnimationFrame = previousCancel;
      } catch {}
      throw new Error(
        `Cannot pause page requestAnimationFrame: ${
          error?.message || error
        }`,
      );
    }
    if (globalThis.requestAnimationFrame !== requestAnimationFrameProxy) {
      try {
        globalThis.requestAnimationFrame = previousRequest;
        globalThis.cancelAnimationFrame = previousCancel;
      } catch {}
      throw new Error('Cannot install the requestAnimationFrame pause proxy');
    }

    const pauseState = {
      active: true,
      nativeRequest,
      nativeCancel,
      queued,
      requestAnimationFrameProxy,
      cancelAnimationFrameProxy,
    };
    const owner = this;
    this._rafPause = pauseState;
    globalThis.__casimirOfflineExporterRafPause = {
      get active() {
        return pauseState.active;
      },
      get suppressed() {
        return queued.size;
      },
      get totalSuppressed() {
        return owner._rafCallbacksSuppressed;
      },
    };
    return true;
  }

  async _drainPendingRaf() {
    const pause = this._rafPause;
    if (!pause?.active) return;
    await new Promise((resolve) => pause.nativeRequest(() => resolve()));
    await new Promise((resolve) => pause.nativeRequest(() => resolve()));
    globalThis.__casimirOfflineExporterRafPause = {
      active: true,
      suppressed: pause.queued.size,
      totalSuppressed: this._rafCallbacksSuppressed,
    };
  }

  _resumePageRaf() {
    const pause = this._rafPause;
    if (!pause) return;
    globalThis.requestAnimationFrame = pause.nativeRequest;
    globalThis.cancelAnimationFrame = pause.nativeCancel;
    pause.active = false;
    const callbacks = [...pause.queued.values()];
    pause.queued.clear();
    this._rafPause = null;
    globalThis.__casimirOfflineExporterRafPause = {
      active: false,
      suppressed: 0,
      totalSuppressed: this._rafCallbacksSuppressed,
    };
    for (const callback of callbacks) {
      pause.nativeRequest((timestamp) => callback(timestamp));
    }
  }

  _endUi() {
    try {
      this._hideOverlay();
    } finally {
      this._resumePageRaf();
    }
  }

  async start() {
    this._assertLive();
    if (this._started || this._cancelled) return this;
    this._createOverlay();
    this._installRafPause();
    try {
      await this._drainPendingRaf();
      if (this._cancelled) return this;
      if (typeof this.renderer.init === 'function') {
        await this.renderer.init();
      }
      if (this._cancelled) return this;
      this.renderer.setPixelRatio?.(1);
      if (typeof this.renderer.setSize === 'function') {
        this.renderer.setSize(this.width, this.height);
      }
      if (this.camera && 'aspect' in this.camera) {
        this.camera.aspect = this.width / this.height;
      }
      this.renderer.setSimulationTime?.(0);
      this.renderer.resetHistory?.();

      // Native shader/pipeline construction is staged across presentation frames
      // and includes a fixed warmup debounce. Pump that initialization before the
      // simulation starts; these frames are not physics steps or encoder input.
      const readyDeadline = nowMs() + MAX_WAIT_FOR_FINISH_MS;
      this.renderer.render(this.scene, this.camera);
      while (this.renderer.getWarmupState?.().active === true) {
        this.renderer.render(this.scene, this.camera);
        if (nowMs() >= readyDeadline) {
          throw new Error('Renderer pipeline warmup did not complete');
        }
        await delay(50);
      }
      const warmupError = this.renderer.getStats?.().warmupError;
      const pipelineError = this.renderer.getStats?.().pipelineError;
      if (warmupError || pipelineError) {
        throw new Error(
          `Renderer pipeline warmup failed: ${
            pipelineError?.message || warmupError?.message || 'unknown error'
          }`,
        );
      }
      const recordTarget =
        typeof this.renderer.getRecordTarget === 'function'
          ? this.renderer.getRecordTarget()
          : null;
      const rendererStats = this.renderer.getStats?.() ?? {};
      if (
        this.isNative &&
        (!recordTarget ||
          Number(rendererStats.outputWidth) !== this.width ||
          Number(rendererStats.outputHeight) !== this.height)
      ) {
        throw new Error(
          `Renderer record target dimensions do not match ${this.width}x${this.height}`,
        );
      }

      if (this.isNative) {
        this._recorder = this._gpu.createHardwareRecorder({
          width: this.width,
          height: this.height,
          fps: this.fps,
          codec: this.codec,
          hdr10Bit: this.codec === 'hevc10',
          bitrateMbps: this.bitrateMbps,
          outputUri: this.outputPath,
        });
        if (!this._recorder?.handle) {
          const error = this._gpu.getLastError?.();
          throw new Error(
            'Hardware recorder creation failed: ' +
            (error?.message || error?.code || 'unknown error'),
          );
        }
        for (const track of this.audioTracks) {
          const accepted = this._recorder.addAudioTrack?.({
            assetUri: track.uri,
            startSec: track.startSec,
            volume: track.volume,
            loop: track.loop,
          }) === true;
          if (!accepted) {
            const error = this._gpu.getLastError?.();
            try {
              this._recorder.destroy?.();
            } catch {}
            this._recorder = null;
            this.audioTrackCount = 0;
            throw new Error(
              'Hardware recorder audio track registration failed: ' +
              (error?.message || error?.code || 'unknown error'),
            );
          }
          this.audioTrackCount++;
        }
        this.renderer.render(this.scene, this.camera);
        await delay(20);
      } else {
        this._recorder = null;
      }

      for (let warmupIndex = 0;
        warmupIndex < this.warmupFrames;
        warmupIndex++) {
        if (this._cancelled) return this;
        this.frameIndex = warmupIndex - this.warmupFrames;
        this.timeSec = 0;
        this._invokeStep(true, 1 / this.fps);
        const previousFrames = Number(
          this._gpu.getAdapterInfo?.()?.framesExecuted || 0,
        );
        this.renderer.render(this.scene, this.camera);
        await this._waitForNativeFrame(
          previousFrames,
          `Warmup frame ${warmupIndex}`,
        );
      }
      this.frameIndex = 0;
      this.timeSec = 0;
      this.startWallMs = nowMs();
      this._started = true;
      this._updateOverlay(
        `Rendering 0 / 0`,
        0,
        0,
        true,
        this.startWallMs,
      );
      return this;
    } catch (error) {
      try {
        this._recorder?.destroy?.();
      } catch {}
      this._recorder = null;
      this._endUi();
      throw error;
    }
  }

  _beginStep(dt = 1 / this.fps) {
    this._assertLive();
    if (!this._started) {
      throw new Error('Call start() before stepFrame()');
    }
    if (this._finished) {
      throw new Error('Cannot step a finished exporter');
    }
    if (this._cancelled) {
      throw new Error('CasimirOfflineExporter was cancelled');
    }
    const fixedDt = positiveNumber(dt, 1 / this.fps, 'dt');
    this.timeSec = this.frameIndex / this.fps;
    this._invokeStep(false, fixedDt);

    const physicsStart = nowMs();
    if (this.physicsWorld) {
      this.physicsWorld.step(fixedDt);
      this.physicsWorld.syncTransforms();
    }
    const physicsStepMs = nowMs() - physicsStart;
    this.renderer.setSimulationTime?.(this.timeSec);
    const renderStart = nowMs();
    this.renderer.render(this.scene, this.camera);
    const renderMs = nowMs() - renderStart;
    return {
      frameIndex: this.frameIndex,
      timeSec: this.timeSec,
      dt: fixedDt,
      physicsStepMs,
      renderMs,
    };
  }

  _completeStep(step, record = true) {
    if (record && this.isNative) {
      const recordTarget =
        typeof this.renderer.getRecordTarget === 'function'
          ? this.renderer.getRecordTarget()
          : this.renderer._recordTarget ?? null;
      if (!recordTarget?.handle) {
        throw new Error('Renderer record target is unavailable');
      }
      if (!this._recorder.recordTexture(recordTarget, step.frameIndex)) {
        const error = this._gpu.getLastError?.();
        throw new Error(
          `NVENC frame ${step.frameIndex} submission failed: ` +
          (error?.message || error?.code || 'unknown error'),
        );
      }
      this.recordedFrames++;
    }
    const result = {
      ...step,
      recordedFrames: this.recordedFrames,
    };
    this.frameIndex++;
    this.timeSec = this.frameIndex / this.fps;
    return result;
  }

  stepFrame(dt = 1 / this.fps) {
    return this._completeStep(this._beginStep(dt), true);
  }

  async _refreshRecorderStats() {
    if (!this._recorder) return this._recorderStats;
    try {
      this._recorderStats = Object.freeze({
        ...this._recorder.getStats?.(),
      });
    } catch {
      // Preserve the last authoritative snapshot across session destruction.
    }
    return this._recorderStats;
  }

  async _waitForNativeFrame(previousFrames, label) {
    if (!this.isNative) return;
    const deadline = nowMs() + MAX_WAIT_FOR_FINISH_MS;
    while (nowMs() < deadline) {
      const executed = Number(
        this._gpu.getAdapterInfo?.()?.framesExecuted || 0,
      );
      if (executed > previousFrames) return executed;
      await delay(1);
    }
    throw new Error(
      `${label} did not advance the native GPU frame sequence`,
    );
  }

  async finish() {
    this._assertLive();
    if (this._finished) return this._recorderStats;
    if (this._finishing) return this._finishing;
    this._finishing = (async () => {
      try {
        if (this._cancelled) {
          throw new Error('CasimirOfflineExporter was cancelled');
        }
        const finishErrorBaseline = Number(
          this._gpu.getLastError?.()?.seq || 0,
        );
        await this._refreshRecorderStats();
        if (this._recorder) {
          const requested = this._recorder.finish();
          if (requested === false) {
            throw new Error('Hardware recorder finish request was rejected');
          }
          // Let the finish command reach the GPU process. One final non-recorded
          // frame drains the last texture command and finalizes the session.
          await delay(20);
          const previousFrames = Number(
            this._gpu.getAdapterInfo?.()?.framesExecuted || 0,
          );
          this.renderer.render(this.scene, this.camera);
          await this._waitForNativeFrame(previousFrames, 'finish pump');
          await this._refreshRecorderStats();
          for (const pumpDelay of [50, 150, 400]) {
            if (
              this._recorderStats.backend !== 'unavailable' &&
              this._recorderStats.encodedFrames >= this.recordedFrames
            ) {
              break;
            }
            await delay(pumpDelay);
            await this._refreshRecorderStats();
          }
          const deadline = nowMs() + MAX_WAIT_FOR_FINISH_MS;
          while (nowMs() < deadline) {
            await this._refreshRecorderStats();
            const stats = this._recorderStats;
            if (
              stats.zeroCopyInput === true &&
              stats.encodedFrames >= this.recordedFrames &&
              stats.backend !== 'unavailable'
            ) {
              break;
            }
            await delay(16);
          }
          const finalStats = this._recorderStats;
          if (
            finalStats.backend === 'unavailable' ||
            finalStats.encodedFrames !== this.recordedFrames ||
            finalStats.droppedFrames !== 0 ||
            finalStats.zeroCopyInput !== true ||
            finalStats.cpuPixelReadback !== false
          ) {
            throw new Error(
              'Hardware recorder did not finish cleanly: ' +
              JSON.stringify(finalStats),
            );
          }
          const finishError = this._gpu.getLastError?.();
          if (Number(finishError?.seq || 0) > finishErrorBaseline) {
            throw new Error(
              'Hardware recorder finish reported a GPU error: ' +
              (finishError?.message || JSON.stringify(finishError)),
            );
          }
        }
        this._finished = true;
        this._recorder = null;
        this.elapsedWallMs = this.startWallMs > 0
          ? Math.max(0, nowMs() - this.startWallMs)
          : 0;
        return this._recorderStats;
      } finally {
        this._endUi();
      }
    })();
    try {
      return await this._finishing;
    } finally {
      this._finishing = null;
    }
  }

  async renderRange(options = {}) {
    this._assertLive();
    const totalFrames = positiveInteger(
      options.totalFrames,
      1,
      'totalFrames',
    );
    const onProgress =
      typeof options.onProgress === 'function' ? options.onProgress : null;
    if (!this._started) await this.start();
    if (this._cancelled) {
      return this._buildRangeResult(totalFrames, 0);
    }
    const rangeStart = nowMs();
    let lastStep = null;
    try {
      for (let frame = 0; frame < totalFrames; frame++) {
        if (this._cancelled) break;
        const previousFrames = Number(
          this._gpu.getAdapterInfo?.()?.framesExecuted || 0,
        );
        const step = this._beginStep(1 / this.fps);
        await this._waitForNativeFrame(
          previousFrames,
          `Offline frame ${step.frameIndex}`,
        );
        if (this._cancelled) break;
        lastStep = this._completeStep(step, true);
        this._updateOverlay(
          `Rendering ${this.frameIndex} / ${totalFrames}`,
          this.frameIndex,
          totalFrames,
          false,
          rangeStart,
        );
        onProgress?.({
          completedFrames: this.frameIndex,
          totalFrames,
          frameIndex: lastStep.frameIndex,
        });
        await Promise.resolve();
      }
      if (this._cancelled) {
        return this._buildRangeResult(totalFrames, 0);
      }
      this._updateOverlay(
        'Muxing MP4',
        totalFrames,
        totalFrames,
        true,
        rangeStart,
      );
      let recorderStats;
      try {
        recorderStats = await this.finish();
      } catch (error) {
        if (this._cancelled) {
          return this._buildRangeResult(totalFrames, 0);
        }
        throw error;
      }
      this.elapsedWallMs = Math.max(0, nowMs() - rangeStart);
      this.effectiveExportFps = this.elapsedWallMs > 0
        ? totalFrames / (this.elapsedWallMs / 1000)
        : 0;
      return this._buildRangeResult(totalFrames, recorderStats);
    } catch (error) {
      if (!this._finished && !this._cancelled) {
        try {
          this._recorder?.destroy?.();
        } catch {}
        this._recorder = null;
        this._endUi();
      }
      throw error;
    }
  }

  _buildRangeResult(totalFrames, recorderStats = this._recorderStats) {
    return {
      outputPath: this.outputPath,
      width: this.width,
      height: this.height,
      fps: this.fps,
      codec: this.codec,
      totalFrames,
      warmupFrames: this.warmupFrames,
      recorderStats: { ...recorderStats },
      audioTrackCount: this.audioTrackCount,
      elapsedWallMs: this.elapsedWallMs,
      effectiveExportFps: this.effectiveExportFps,
      rafCallbacksSuppressed: this._rafCallbacksSuppressed,
      overlayShown: this._overlayShown,
      cancelled: this._cancelled,
    };
  }

  async cancel() {
    if (this._finished || this._cancelled) return;
    this._cancelled = true;
    try {
      this._updateOverlay(
        'Cancelled',
        this.frameIndex,
        this.frameIndex,
        true,
        this.startWallMs || nowMs(),
      );
      this._recorder?.destroy?.();
    } finally {
      this._recorder = null;
      this._finished = true;
      this._endUi();
    }
  }

  async dispose() {
    if (this._disposed) return;
    if (!this._finished && !this._cancelled) {
      try {
        await this.finish();
      } catch {
        // Dispose remains idempotent and best-effort after an interrupted run.
      }
    }
    this._recorder = null;
    this._endUi();
    if (
      this._previousCameraAspect !== null &&
      this.camera &&
      'aspect' in this.camera
    ) {
      this.camera.aspect = this._previousCameraAspect;
    }
    this._disposed = true;
  }
}
