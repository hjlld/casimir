// Zero-dependency CDP bridge for live CasimirDirectorStage sessions.

import fs from 'node:fs';
import { callCasimirPipe } from './pipe_client.mjs';
import { bmpBufferToPngBuffer } from './bmp_to_png.mjs';
import { downsamplePngBuffer } from './png_preview.mjs';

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

  async captureDirectorPreviewPng(options = {}) {
    await this.ensureConnected();
    const maxWidth = finiteInteger(options.maxWidth, 1280, 1, 4096);
    const maxHeight = finiteInteger(options.maxHeight, 720, 1, 4096);
    const waitMs = finiteInteger(options.waitMs, 200, 0, 5000);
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

    await this.connection.send('Page.enable', {}, 10000);
    let previousHudDisplay = '';
    let metricsSet = false;
    try {
      previousHudDisplay = await this.connection.evaluate(`(() => {
        const hud = document.getElementById('hud');
        if (!hud) return '';
        const previous = hud.style.display;
        hud.classList.add('hidden');
        return previous;
      })()`, 10000);
      await this.connection.send('Emulation.setDeviceMetricsOverride', {
        width: maxWidth,
        height: maxHeight,
        deviceScaleFactor: 1,
        mobile: false,
        screenWidth: maxWidth,
        screenHeight: maxHeight,
      }, 10000);
      metricsSet = true;
      await this.connection.evaluate(`(async () => {
        const stage = window.__casimirDirector;
        stage.renderer?.setSimulationTime?.(stage.timeSec);
        stage.renderer?.render?.(stage.scene, stage.camera);
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return true;
      })()`, 30000);
      if (waitMs > 0) await sleep(waitMs);
      let pngBuffer;
      let captureMethod = 'capture_window';
      let captureError = '';
      try {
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
        pngBuffer = downsamplePngBuffer(
          fs.readFileSync(capture.path),
          maxWidth,
          maxHeight,
        ).buffer;
      } catch (error) {
        captureError = String(error?.message || error);
        try {
          captureMethod = 'dump_frame';
          const dump = await callCasimirPipe(
            { method: 'dump_frame' },
            15000,
          );
          if (!dump?.ok || !dump.prefix) {
            throw new Error(`dump_frame failed: ${JSON.stringify(dump)}`);
          }
          const outputPath = `${dump.prefix}_out.bmp`;
          const originalPath = `${dump.prefix}_orig.bmp`;
          const bmpPath = fs.existsSync(outputPath) ? outputPath : originalPath;
          if (!fs.existsSync(bmpPath)) {
            throw new Error('dump_frame completed without a BMP output');
          }
          pngBuffer = bmpBufferToPngBuffer(
            fs.readFileSync(bmpPath),
            { maxWidth, maxHeight },
          );
        } catch (dumpFailure) {
          captureError = `${captureError}; ${String(
            dumpFailure?.message || dumpFailure,
          )}`;
          captureMethod = 'cdp-screenshot';
          const screenshot = await this.connection.send(
            'Page.captureScreenshot',
            {
              format: 'png',
              fromSurface: true,
              captureBeyondViewport: false,
            },
            60000,
          );
          if (!screenshot?.data) {
            throw new Error('Page.captureScreenshot returned no PNG data');
          }
          pngBuffer = downsamplePngBuffer(
            Buffer.from(screenshot.data, 'base64'),
            maxWidth,
            maxHeight,
          ).buffer;
        }
      }
      const dimensions = pngDimensions(pngBuffer);
      if (dimensions.width > maxWidth || dimensions.height > maxHeight) {
        throw new Error(
          `Preview ${dimensions.width}x${dimensions.height} exceeds the ` +
          `${maxWidth}x${maxHeight} limit`,
        );
      }
      return {
        pngBuffer,
        width: dimensions.width,
        height: dimensions.height,
        bytes: pngBuffer.length,
        timeSec: nextTime,
        captureMethod,
        captureError,
      };
    } finally {
      if (metricsSet) {
        try {
          await this.connection.send(
            'Emulation.clearDeviceMetricsOverride',
            {},
            10000,
          );
          await this.connection.evaluate(`(async () => {
            window.dispatchEvent(new Event('resize'));
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            return true;
          })()`, 10000);
        } catch {}
      }
      try {
        await this.connection.evaluate(`(() => {
          const hud = document.getElementById('hud');
          if (hud) hud.style.display = ${JSON.stringify(previousHudDisplay)};
          return true;
        })()`, 10000);
      } catch {}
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
