// Zero-dependency CDP bridge for live Casimir pages and director sessions.

import fs from 'node:fs';
import { callCasimirPipe } from './pipe_client.mjs';
import {
  analyzePngPixels,
  downsamplePngBuffer,
} from './png_preview.mjs';

export const DEFAULT_CDP_URL = 'http://127.0.0.1:19222';
export const DEFAULT_DIRECTOR_URL =
  'casimir://examples/27_three_director_stage.html';

const PUBLIC_DIRECTOR_METHODS = new Set([
  'listAssets',
  'queryAnchors',
  'spawnEntity',
  'removeEntity',
  'getEntity',
  'attachJoltBody',
  'setAnimPose',
  'setLookAt',
  'addAudioLipsync',
  'setCameraShot',
  'renderOffscreen',
  'getTelemetry',
  'computeStateHash',
  'step',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function finiteInteger(value, fallback, minimum, maximum) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(
    minimum,
    Math.min(maximum, Math.trunc(number)),
  );
}

function normalizeCdpUrl(value) {
  return String(value || DEFAULT_CDP_URL).replace(/\/+$/, '');
}

function pngDimensions(buffer) {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (!Buffer.isBuffer(buffer) || buffer.length < 33) {
    throw new Error('CDP screenshot did not return a complete PNG');
  }
  if (!buffer.subarray(0, 8).equals(signature)) {
    throw new Error('CDP screenshot has an invalid PNG signature');
  }
  if (buffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('CDP screenshot is missing its IHDR chunk');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width <= 0 || height <= 0) {
    throw new Error(`CDP screenshot has invalid dimensions ${width}x${height}`);
  }
  return { width, height };
}

class CdpConnection {
  constructor(socket, target) {
    this.socket = socket;
    this.target = target;
    this.nextId = 0;
    this.pending = new Map();
    this.closed = false;
    socket.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!message.id || !this.pending.has(message.id)) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(Object.assign(
          new Error(message.error.message || 'CDP request failed'),
          { code: message.error.code },
        ));
      } else {
        pending.resolve(message.result || {});
      }
    });
    socket.addEventListener('close', () => {
      this.closed = true;
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
    socket.addEventListener('error', () => {
      this.closed = true;
    });
  }

  static async connect(target, timeoutMs = 10000) {
    const endpoint = String(target?.webSocketDebuggerUrl || '');
    if (!endpoint) {
      throw new Error('CDP target has no webSocketDebuggerUrl');
    }
    if (typeof globalThis.WebSocket !== 'function') {
      throw new Error('This Node.js runtime does not expose the WebSocket API');
    }
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error(`CDP WebSocket connect timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`Failed to connect CDP target ${endpoint}`));
      }, { once: true });
    });
    return new CdpConnection(socket, target);
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (this.closed) {
      return Promise.reject(new Error('CDP connection is closed'));
    }
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, timeoutMs = 30000) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    }, timeoutMs);
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ||
        result.exceptionDetails.text ||
        'Runtime.evaluate failed',
      );
    }
    return result.result?.value;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try {
      this.socket.close();
    } catch {}
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('CDP connection closed'));
    }
    this.pending.clear();
  }
}

/**
 * Connects to one live director page and exposes a small, injection-safe API.
 * The bridge intentionally has no dependency on a browser automation package.
 */
export class CdpDirectorBridge {
  constructor(options = {}) {
    this.cdpUrl = normalizeCdpUrl(
      options.cdpUrl ?? process.env.CASIMIR_CDP_URL ?? DEFAULT_CDP_URL,
    );
    this.directorUrl = String(
      options.directorUrl ??
      process.env.CASIMIR_DIRECTOR_URL ??
      DEFAULT_DIRECTOR_URL,
    );
    this.autoOpen = options.autoOpen !== false;
    this.readyTimeoutMs = finiteInteger(
      options.readyTimeoutMs,
      45000,
      1000,
      180000,
    );
    this.connection = null;
  }

  get connected() {
    return !!this.connection && !this.connection.closed;
  }

  async listTargets(timeoutMs = 5000) {
    const response = await fetch(`${this.cdpUrl}/json/list`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(
        `CDP target discovery failed: HTTP ${response.status}`,
      );
    }
    const targets = await response.json();
    if (!Array.isArray(targets)) {
      throw new Error('CDP target discovery returned a non-array response');
    }
    return targets.filter((target) =>
      target?.type === 'page' && target.webSocketDebuggerUrl,
    );
  }

  async _probeTarget(target) {
    const connection = await CdpConnection.connect(target, 6000);
    try {
      const ready = await connection.evaluate(
        '!!window.__casimirDirector && window.__casimirDirectorReady === true',
        6000,
      );
      if (!ready) {
        connection.close();
        return null;
      }
      return connection;
    } catch {
      connection.close();
      return null;
    }
  }

  async _probePage(target) {
    const connection = await CdpConnection.connect(target, 6000);
    try {
      const state = await connection.evaluate(`({
        director: !!window.__casimirDirector,
        directorReady: window.__casimirDirectorReady === true,
        visibility: document.visibilityState,
        url: location.href
      })`, 6000);
      return { connection, state };
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  async _connectActivePage() {
    const targets = await this.listTargets();
    if (targets.length === 0) {
      throw new Error(
        `No active Casimir page is available at ${this.cdpUrl}. ` +
        'Start Casimir.exe with --remote-debugging-port=19222.',
      );
    }
    let fallback = null;
    for (const target of targets) {
      try {
        const probe = await this._probePage(target);
        if (!fallback) fallback = probe;
        if (probe.state?.visibility === 'visible') {
          if (fallback !== probe) fallback.connection.close();
          return probe;
        }
        if (fallback !== probe) probe.connection.close();
      } catch {}
    }
    if (fallback) {
      return fallback;
    }
    throw new Error('No inspectable Casimir page could be connected over CDP');
  }

  async _findReadyDirector() {
    const targets = await this.listTargets();
    const ordered = [...targets].sort((left, right) => {
      const leftRank = /27_three_director_stage/.test(left.url) ? 0 : 1;
      const rightRank = /27_three_director_stage/.test(right.url) ? 0 : 1;
      return leftRank - rightRank;
    });
    for (const target of ordered) {
      const connection = await this._probeTarget(target);
      if (connection) return connection;
    }
    return null;
  }

  _controlledDirectorUrl() {
    try {
      const url = new URL(this.directorUrl);
      if (!url.searchParams.has('autorun')) {
        if (!url.searchParams.has('preview')) {
          url.searchParams.set('preview', 'blank');
        }
        if (!url.searchParams.has('nohud')) {
          url.searchParams.set('nohud', '1');
        }
      }
      return url.toString();
    } catch {
      return this.directorUrl;
    }
  }

  async _openDirector() {
    const url = this._controlledDirectorUrl();
    let navigation;
    try {
      navigation = await callCasimirPipe(
        { method: 'navigate', url },
        15000,
      );
    } catch (error) {
      throw new Error(
        'Cannot open the Casimir director page because the control pipe is ' +
        `unavailable. Start Casimir.exe with --remote-debugging-port=19222. ${
          error?.message || error
        }`,
      );
    }
    if (navigation?.ok === false) {
      throw new Error(
        `Casimir rejected director navigation: ${JSON.stringify(navigation)}`,
      );
    }
    return url;
  }

  async ensureConnected() {
    if (this.connected) return this;
    if (this.connection) {
      this.connection.close();
      this.connection = null;
    }
    let found = null;
    try {
      found = await this._findReadyDirector();
    } catch (error) {
      if (!this.autoOpen) {
        throw new Error(
          `Cannot reach Casimir CDP at ${this.cdpUrl}. ${
            error?.message || error
          }`,
        );
      }
    }
    if (found) {
      this.connection = found;
      return this;
    }
    if (!this.autoOpen) {
      throw new Error(
        'No ready page exposes window.__casimirDirector. Open the director ' +
        'page or enable autoOpen.',
      );
    }
    const openedUrl = await this._openDirector();
    const deadline = Date.now() + this.readyTimeoutMs;
    while (Date.now() < deadline) {
      try {
        found = await this._findReadyDirector();
      } catch {}
      if (found) {
        this.connection = found;
        return this;
      }
      await sleep(200);
    }
    throw new Error(
      `Director page did not become ready within ${this.readyTimeoutMs}ms: ` +
      `${openedUrl}. Check that Casimir.exe is running with ` +
      '--remote-debugging-port=19222, the control pipe is available, and the ' +
      'page console reports no initialization error.',
    );
  }

  async callDirectorMethod(methodName, argsArray = [], timeoutMs = 60000) {
    const method = String(methodName || '');
    if (!PUBLIC_DIRECTOR_METHODS.has(method)) {
      throw new TypeError(`Unsupported director method: ${method}`);
    }
    if (!Array.isArray(argsArray)) {
      throw new TypeError('Director method arguments must be an array');
    }
    await this.ensureConnected();
    const methodLiteral = JSON.stringify(method);
    const argsLiteral = JSON.stringify(JSON.stringify(argsArray));
    const expression = `(async () => {
      const stage = window.__casimirDirector;
      if (!stage) throw new Error('window.__casimirDirector is unavailable');
      const methodName = ${methodLiteral};
      if (typeof stage[methodName] !== 'function') {
        throw new Error('Director method is unavailable: ' + methodName);
      }
      const args = JSON.parse(${argsLiteral});
      const value = await stage[methodName](...args);
      return value === undefined ? null : value;
    })()`;
    return this.connection.evaluate(expression, timeoutMs);
  }

  async _readRuntimeTelemetry(connection, timeoutMs = 30000) {
    return connection.evaluate(`(() => {
      const client = globalThis.__casimirGpuClient;
      const health =
        client && typeof client.getRuntimeHealth === 'function'
          ? client.getRuntimeHealth()
          : globalThis.casimir &&
              typeof globalThis.casimir.getRuntimeHealth === 'function'
            ? globalThis.casimir.getRuntimeHealth()
            : null;
      return {
        health,
        page: {
          url: location.href,
          visibility: document.visibilityState
        },
        jolt: {
          nativeAvailable: Boolean(globalThis.casimir?.physics),
          errorSeq: Number(health?.physicsErrorSeq || 0)
        }
      };
    })()`, timeoutMs);
  }

  async getRuntimeTelemetry(timeoutMs = 30000) {
    await this.ensureConnected();
    return this._readRuntimeTelemetry(this.connection, timeoutMs);
  }

  async renderDirectorOffscreen(args = {}, timeoutMs = 7200000) {
    await this.ensureConnected();
    const argsLiteral = JSON.stringify(JSON.stringify(args));
    return this.connection.evaluate(`(async () => {
      const stage = window.__casimirDirector;
      if (!stage || typeof stage.renderOffscreen !== 'function') {
        throw new Error('Director renderOffscreen is unavailable');
      }
      window.__casimirPauseLiveRender = true;
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      try {
        const renderArgs = JSON.parse(${argsLiteral});
        return await stage.renderOffscreen(renderArgs);
      } finally {
        window.__casimirPauseLiveRender = false;
      }
    })()`, timeoutMs);
  }

  async captureDirectorPreviewPng(options = {}) {
    const maxWidth = finiteInteger(options.maxWidth, 1280, 1, 4096);
    const maxHeight = finiteInteger(options.maxHeight, 720, 1, 4096);
    const waitMs = finiteInteger(options.waitMs, 200, 0, 5000);
    const activePage = await this._connectActivePage();
    const pageConnection = activePage.connection;
    try {
    const captureOnce = async () => {
      const capture = await callCasimirPipe(
        {
          method: 'capture_window',
          region: 'viewport',
          includeHud: false,
          target: 'window',
        },
        15000,
      );
      if (!capture?.ok || !capture.path || !fs.existsSync(capture.path)) {
        throw new Error(`capture_window failed: ${JSON.stringify(capture)}`);
      }
      let imageBuffer;
      try {
        imageBuffer = fs.readFileSync(capture.path);
      } finally {
        try {
          await fs.promises.unlink(capture.path);
        } catch {}
      }
      return downsamplePngBuffer(imageBuffer, maxWidth, maxHeight).buffer;
    };
    const validateCapture = async (pngBuffer, allowRefresh) => {
      let analysis = analyzePngPixels(pngBuffer);
      if (allowRefresh && (
        analysis.lumaStddev < 8 ||
        analysis.nonBlackRatio < 0.05 ||
        analysis.uniqueQuantizedColors < 16
      )) {
        await pageConnection.evaluate(`(async () => {
          const stage = window.__casimirDirector;
          const renderer = stage?.renderer || window.__casimirRenderer;
          const progress = () => ({
            framesExecuted: Number(
              renderer?.getStats?.().framesExecuted || 0,
            ),
            frameIndex: Number(renderer?._frameIndex || 0),
          });
          const before = progress();
          const deadline = performance.now() + 5000;
          let renders = 0;
          while (progress().framesExecuted <
                   before.framesExecuted + 3 &&
                 progress().frameIndex < before.frameIndex + 3) {
            if (performance.now() >= deadline) {
              throw new Error(
                'Preview refresh frames did not complete: ' +
                JSON.stringify({
                  before,
                  current: progress(),
                  lastRenderOutcome:
                    renderer?._lastRenderOutcome || '',
                }),
              );
            }
            stage?.scene && stage?.camera &&
              renderer?.render(stage.scene, stage.camera);
            renders++;
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          return true;
        })()`, 30000);
        pngBuffer = await captureOnce();
        analysis = analyzePngPixels(pngBuffer);
      }
      if (analysis.lumaStddev < 8 ||
          analysis.nonBlackRatio < 0.05 ||
          analysis.uniqueQuantizedColors < 16) {
        const renderState = await pageConnection.evaluate(`(() => {
          const stage = window.__casimirDirector;
          const renderer = stage?.renderer || window.__casimirRenderer;
          const stats = renderer?.getStats?.() || {};
          return {
            isNative: renderer?.isNative === true,
            frameIndex: Number(renderer?._frameIndex || 0),
            framesExecuted: Number(stats.framesExecuted || 0),
            renderInstanceCount: Number(stats.renderInstanceCount || 0),
            visibleMeshlets: Number(stats.visibleMeshlets || 0),
            lastRenderOutcome: renderer?._lastRenderOutcome || '',
            targetWidth: Number(renderer?._targetWidth || 0),
            targetHeight: Number(renderer?._targetHeight || 0),
            outputWidth: Number(stats.outputWidth || 0),
            outputHeight: Number(stats.outputHeight || 0),
            materialBindings: (stats.materialBindings || []).slice(0, 8),
            errorSeq: Number(stats.errorSeq || 0),
            submitResult: stats.submitResult,
          };
        })()`, 10000).catch((error) => ({
          diagnosticError: String(error?.message || error),
        }));
        throw new Error(
          'capture_window returned a flat preview: ' +
          `lumaStddev=${analysis.lumaStddev.toFixed(3)}, ` +
          `nonBlackRatio=${analysis.nonBlackRatio.toFixed(3)}, ` +
          `uniqueQuantizedColors=${analysis.uniqueQuantizedColors}, ` +
          `renderState=${JSON.stringify(renderState)}`,
        );
      }
      const dimensions = pngDimensions(pngBuffer);
      if (dimensions.width > maxWidth || dimensions.height > maxHeight) {
        throw new Error(
          `Preview ${dimensions.width}x${dimensions.height} exceeds the ` +
          `${maxWidth}x${maxHeight} limit`,
        );
      }
      return { pngBuffer, analysis, dimensions };
    };

    if (!activePage.state?.director) {
      const warmupDeadline = Date.now() + 30000;
      while (Date.now() < warmupDeadline) {
        const warmup = await pageConnection.evaluate(`(() => {
          const renderer = window.__casimirRenderer;
          return renderer?.getWarmupState?.() || { active: false };
        })()`, 10000);
        if (warmup?.active !== true) break;
        await sleep(80);
      }
      const finalWarmup = await pageConnection.evaluate(`(() => {
        const renderer = window.__casimirRenderer;
        return renderer?.getWarmupState?.() || { active: false };
      })()`, 10000);
      if (finalWarmup?.active === true) {
        throw new Error('Active page renderer warmup did not complete');
      }
      if (waitMs > 0) await sleep(waitMs);
      let pngBuffer = await captureOnce();
      const capture = await validateCapture(pngBuffer, false);
      pngBuffer = capture.pngBuffer;
      const runtimeTelemetry = options.includeTelemetry === true
        ? await this._readRuntimeTelemetry(pageConnection, 30000)
          .catch((error) => ({
            health: null,
            page: null,
            jolt: null,
            error: String(error?.message || error),
          }))
        : null;
      return {
        pngBuffer,
        width: capture.dimensions.width,
        height: capture.dimensions.height,
        bytes: pngBuffer.length,
        timeSec: null,
        captureMethod: 'capture_window',
        captureError: '',
        mode: 'active-tab',
        url: String(
          activePage.state?.url ||
          activePage.connection.target?.url ||
          '',
        ),
        analysis: {
          lumaMean: capture.analysis.lumaMean,
          lumaStddev: capture.analysis.lumaStddev,
          nonBlackRatio: capture.analysis.nonBlackRatio,
          uniqueQuantizedColors:
            capture.analysis.uniqueQuantizedColors,
        },
        renderedFrames: [],
        runtimeTelemetry,
      };
    }

    const telemetry = await this.callDirectorMethod(
      'getTelemetry',
      [],
      30000,
    );
    const requestedTime = Number(options.stepTimeSec);
    const nextTime = Number.isFinite(requestedTime)
      ? Math.max(0, requestedTime)
      : Math.max(0, Number(telemetry?.timeSec || 0) + 1 / 60);
    await this.callDirectorMethod('step', [1 / 60, nextTime], 60000);

    await pageConnection.send('Page.enable', {}, 10000);
    let hudState = null;
    try {
      hudState = await pageConnection.evaluate(`(() => {
        const hud = document.getElementById('hud');
        if (!hud) return null;
        const state = {
          display: hud.style.display,
          hadHiddenClass: hud.classList.contains('hidden'),
        };
        hud.classList.add('hidden');
        return state;
      })()`, 10000);

      const warmupDeadline = Date.now() + 30000;
      while (Date.now() < warmupDeadline) {
        const warmup = await pageConnection.evaluate(`(() => {
          const stage = window.__casimirDirector;
          return stage.renderer?.getWarmupState?.() || { active: false };
        })()`, 10000);
        if (warmup?.active !== true) break;
        await sleep(80);
      }
      const finalWarmup = await pageConnection.evaluate(`(() => {
        const stage = window.__casimirDirector;
        return stage.renderer?.getWarmupState?.() || { active: false };
      })()`, 10000);
      if (finalWarmup?.active === true) {
        throw new Error('Director renderer warmup did not complete');
      }

      const frameResult = await pageConnection.evaluate(`(async () => {
        const stage = window.__casimirDirector;
        const renderer = stage.renderer;
        const stats = () => renderer?.getStats?.() || {};
        const progress = () => ({
          framesExecuted: Number(stats().framesExecuted || 0),
          frameIndex: Number(renderer?._frameIndex || 0),
          nativeRenderTargetCopies: Number(
            stats().nativeRenderTargetCopyCount || 0,
          ),
        });
        const previous = [];
        for (let frame = 0; frame < 6; frame++) {
          const before = progress();
          const sceneProbe = [];
          stage.scene?.traverse?.((object) => {
            if (sceneProbe.length >= 24) return;
            const material = Array.isArray(object?.material)
              ? object.material[0]
              : object?.material;
            if (object?.isMesh || object?.isCasimirMeshletAsset ||
                material) {
              sceneProbe.push({
                type: String(object?.type || ''),
                visible: object?.visible !== false,
                hasGeometry: object?.geometry != null,
                isMeshletAsset: object?.isCasimirMeshletAsset === true,
                materialType: String(
                  material?.type || material?.constructor?.name || '',
                ),
                hasPosition:
                  material != null &&
                  object?.geometry?.attributes?.position != null,
              });
            }
          });
          let forcedRenderError = '';
          try {
            renderer.render(stage.scene, stage.camera);
          } catch (error) {
            forcedRenderError = String(error?.stack || error);
          }
          const afterForcedRender = progress();
          if (forcedRenderError) {
            throw new Error(
              'Native renderer preview render failed: ' + forcedRenderError,
            );
          }
          if (afterForcedRender.framesExecuted >
                before.framesExecuted ||
              afterForcedRender.frameIndex > before.frameIndex ||
              afterForcedRender.nativeRenderTargetCopies >
                before.nativeRenderTargetCopies) {
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            previous.push(progress());
            continue;
          }
          const deadline = performance.now() + 5000;
          while (true) {
            const current = progress();
            if (current.framesExecuted > before.framesExecuted ||
                current.frameIndex > before.frameIndex ||
                current.nativeRenderTargetCopies >
                  before.nativeRenderTargetCopies) {
              break;
            }
            if (performance.now() >= deadline) {
              throw new Error(
                'Native renderer frame did not advance: ' +
                JSON.stringify({
                  before,
                  current,
                  isNative: renderer?.isNative === true,
                  initialized: renderer?._initialized === true,
                  resourceWarmup: Number(renderer?._resourceWarmup || 0),
                  targetWidth: Number(renderer?._targetWidth || 0),
                  targetHeight: Number(renderer?._targetHeight || 0),
                  pendingPipelineModules:
                    renderer?._pendingPipelineModules != null,
                  lastRenderOutcome:
                    renderer?._lastRenderOutcome || '',
                  stageEntityCount: Number(stage?.entityCount || 0),
                  frameEntries: Number(
                    renderer?._bridge?._lastFrame?.entries?.length || 0,
                  ),
                  renderInstanceCount: Number(
                    stats().renderInstanceCount || 0,
                  ),
                  unsupportedSignals: (
                    renderer?._bridge?._unsupported?.signals || []
                  ).slice(0, 12),
                  sceneProbe,
                  pauseLiveRender:
                    window.__casimirPauseLiveRender === true,
                  visibility: document.visibilityState,
                  submitResult: stats().submitResult,
                  errorSeq: stats().errorSeq,
                  fallbackReason:
                    stats().renderTargetState?.fallbackReason || '',
                  warmup: renderer?.getWarmupState?.() || null,
                }),
              );
            }
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          previous.push(progress());
        }
        return {
          frames: previous,
          errorSeq: Number(stats().errorSeq || 0),
          warmup: renderer?.getWarmupState?.() || null,
        };
      })()`, 30000);
      if (waitMs > 0) await sleep(waitMs);

      let pngBuffer = await captureOnce();
      const capture = await validateCapture(pngBuffer, true);
      pngBuffer = capture.pngBuffer;
      const { analysis, dimensions } = capture;
      const runtimeTelemetry = options.includeTelemetry === true
        ? await this._readRuntimeTelemetry(pageConnection, 30000)
          .catch((error) => ({
            health: null,
            page: null,
            jolt: null,
            error: String(error?.message || error),
          }))
        : null;
      return {
        pngBuffer,
        width: dimensions.width,
        height: dimensions.height,
        bytes: pngBuffer.length,
        timeSec: nextTime,
        captureMethod: 'capture_window',
        captureError: '',
        mode: 'director',
        url: String(
          activePage.state?.url ||
          activePage.connection.target?.url ||
          this.directorUrl,
        ),
        analysis: {
          lumaMean: analysis.lumaMean,
          lumaStddev: analysis.lumaStddev,
          nonBlackRatio: analysis.nonBlackRatio,
          uniqueQuantizedColors: analysis.uniqueQuantizedColors,
        },
        renderedFrames: frameResult.frames,
        runtimeTelemetry,
      };
    } finally {
      if (hudState) {
        try {
        await pageConnection.evaluate(`(() => {
          const hud = document.getElementById('hud');
          if (!hud) return true;
          hud.style.display = ${JSON.stringify(hudState.display)};
          if (!${hudState.hadHiddenClass}) hud.classList.remove('hidden');
          return true;
        })()`, 10000);
        } catch {}
      }
    }
    } finally {
      pageConnection.close();
    }
  }

  close() {
    if (this.connection) {
      this.connection.close();
      this.connection = null;
    }
  }
}

let sharedBridge = null;

export function requestDirectorBridge(options) {
  if (!sharedBridge) sharedBridge = new CdpDirectorBridge(options);
  return sharedBridge;
}

export function closeDirectorBridge() {
  if (!sharedBridge) return;
  sharedBridge.close();
  sharedBridge = null;
}
