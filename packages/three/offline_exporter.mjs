// Deterministic, frame-stepped offline video export for Casimir scenes.

import { requestCasimirGpuDevice } from '../gpu/index.mjs';

const DEFAULT_FPS = 60;
const DEFAULT_WARMUP_FRAMES = 12;
const DEFAULT_CODEC = 'hevc10';
const MAX_WAIT_FOR_FINISH_MS = 30000;
const MAX_AUDIO_TRACKS = 8;
const SUPPORTED_CODECS = new Set(['hevc10', 'h264', 'av1']);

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
  }

  get isNative() {
    return this.renderer?.isNative === true &&
      this._gpu?.isNative === true;
  }

  get recorderStats() {
    return { ...this._recorderStats };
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

  async start() {
    this._assertLive();
    if (this._started) return this;
    if (typeof this.renderer.init === 'function') {
      await this.renderer.init();
    }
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
    return this;
  }

  _beginStep(dt = 1 / this.fps) {
    this._assertLive();
    if (!this._started) {
      throw new Error('Call start() before stepFrame()');
    }
    if (this._finished) {
      throw new Error('Cannot step a finished exporter');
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
      }
      this._finished = true;
      this._recorder = null;
      this.elapsedWallMs = this.startWallMs > 0
        ? Math.max(0, nowMs() - this.startWallMs)
        : 0;
      return this._recorderStats;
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
    const rangeStart = nowMs();
    let lastStep = null;
    for (let frame = 0; frame < totalFrames; frame++) {
      const previousFrames = Number(
        this._gpu.getAdapterInfo?.()?.framesExecuted || 0,
      );
      const step = this._beginStep(1 / this.fps);
      await this._waitForNativeFrame(
        previousFrames,
        `Offline frame ${step.frameIndex}`,
      );
      lastStep = this._completeStep(step, true);
      onProgress?.({
        completedFrames: this.frameIndex,
        totalFrames,
        frameIndex: lastStep.frameIndex,
      });
      await Promise.resolve();
    }
    const recorderStats = await this.finish();
    this.elapsedWallMs = Math.max(0, nowMs() - rangeStart);
    this.effectiveExportFps = this.elapsedWallMs > 0
      ? totalFrames / (this.elapsedWallMs / 1000)
      : 0;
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
    };
  }

  async dispose() {
    if (this._disposed) return;
    if (!this._finished) {
      try {
        await this.finish();
      } catch {
        // Dispose remains idempotent and best-effort after an interrupted run.
      }
    }
    this._recorder = null;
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
