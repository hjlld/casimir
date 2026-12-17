/**
 * Default recording frame rate.
 * @type {number}
 */
export const DEFAULT_FPS = 60;
/**
 * Default number of frames rendered before recording.
 * @type {number}
 */
export const DEFAULT_WARMUP_FRAMES = 12;
/**
 * Default recording codec.
 * @type {string}
 */
export const DEFAULT_CODEC = 'hevc-10bit';
/**
 * Maximum audio tracks accepted by one export.
 * @type {number}
 */
export const MAX_AUDIO_TRACKS = 8;
/**
 * Maximum native-operation wait in milliseconds.
 * @type {number}
 */
export const MAX_WAIT_MS = 30000;
const CODECS = new Map([
  ['h264', 'h264'], ['hevc', 'hevc'],
  ['hevc10', 'hevc-10bit'], ['hevc-10bit', 'hevc-10bit'],
  ['hdr10', 'hevc-10bit'],
]);

/**
 * Returns a monotonic timestamp in milliseconds.
 * @returns {number} Current high-resolution time.
 */
export function nowMs() {
  return globalThis.performance?.now?.() ??
    Number(globalThis.process?.hrtime?.bigint?.() / 1000000n);
}

/**
 * Waits for a duration.
 * @param {number} milliseconds - Delay in milliseconds.
 * @returns {Promise<void>} Promise resolved after the delay.
 */
export function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Normalizes a positive integer option.
 * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} value - Candidate value.
 * @param {number} fallback - Value used when input is absent.
 * @param {string} label - Option name for errors.
 * @returns {number} Positive integer.
 * @throws {RangeError} When input is not a positive integer.
 */
export function positiveInteger(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new TypeError(`${label} must be a positive integer`);
  }
  return number;
}

/**
 * Normalizes a non-negative integer option.
 * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} value - Candidate value.
 * @param {number} fallback - Value used when input is absent.
 * @param {string} label - Option name for errors.
 * @returns {number} Non-negative integer.
 * @throws {RangeError} When input is not a non-negative integer.
 */
export function nonNegativeInteger(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new TypeError(`${label} must be a non-negative integer`);
  }
  return number;
}

/**
 * Normalizes a positive number option.
 * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} value - Candidate value.
 * @param {number} fallback - Value used when input is absent.
 * @param {string} label - Option name for errors.
 * @returns {number} Positive finite number.
 * @throws {RangeError} When input is not positive and finite.
 */
export function positiveNumber(value, fallback, label) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || number <= 0) {
    throw new TypeError(`${label} must be a positive finite number`);
  }
  return number;
}

/**
 * Resolves a supported recording codec.
 * @param {string} [value] - Requested codec name.
 * @returns {string} Canonical codec name.
 * @throws {TypeError} When the codec is unsupported.
 */
export function normalizeCodec(value) {
  const codec = CODECS.get(String(value ?? DEFAULT_CODEC).toLowerCase());
  if (!codec) throw new TypeError(`Unsupported codec: ${value}`);
  return codec;
}

function checkedAssetUri(value, label, extensions) {
  const uri = String(value ?? '');
  if (!uri.startsWith('casimir-asset://') || uri.includes('\0') ||
      uri.includes('\\')) {
    throw new TypeError(`${label} must be an authorized casimir-asset:// URI`);
  }
  const remainder = uri.slice('casimir-asset://'.length);
  const slash = remainder.indexOf('/');
  const rawPath = slash < 0 ? '' : remainder.slice(slash);
  if (!rawPath || /[?#]/.test(remainder)) {
    throw new TypeError(`${label} must name one mounted asset without a query`);
  }
  let rawSegments;
  try { rawSegments = rawPath.split('/').map((part) => decodeURIComponent(part)); }
  catch { throw new TypeError(`${label} contains invalid URI encoding`); }
  if (rawSegments.some((part) => part === '..' || part === '.')) {
    throw new TypeError(`${label} must not traverse outside its mount`);
  }
  let parsed;
  try { parsed = new URL(uri); } catch {
    throw new TypeError(`${label} is not a valid asset URI`);
  }
  if (!parsed.hostname || parsed.search || parsed.hash) {
    throw new TypeError(`${label} must name one mounted asset without a query`);
  }
  if (!new RegExp(`\\.(?:${extensions.join('|')})$`, 'i').test(parsed.pathname)) {
    throw new TypeError(`${label} must end in .${extensions.join('|.')}`);
  }
  return uri;
}

/**
 * Validates and normalizes a recording destination URI.
 * @param {string} value - Destination URI.
 * @returns {string} Authorized URI.
 * @throws {TypeError} When the URI is missing or unauthorized.
 */
export function normalizeOutputUri(value) {
  return checkedAssetUri(value, 'outputPath', ['mp4', 'mkv']);
}

/**
 * Normalizes recorder audio-track descriptions.
 * @param {Record<string, number | string | boolean | null>[]} [value] - Audio track inputs.
 * @returns {Record<string, number | string | boolean | null>[]} Validated track descriptions.
 * @throws {TypeError} When a track is malformed.
 */
export function normalizeAudioTracks(value) {
  if (value == null) return Object.freeze([]);
  if (!Array.isArray(value) || value.length > MAX_AUDIO_TRACKS) {
    throw new TypeError(`audioTracks must be an array of at most ${
      MAX_AUDIO_TRACKS} tracks`);
  }
  return Object.freeze(value.map((track, index) => {
    if (!track || typeof track !== 'object') {
      throw new TypeError(`audioTracks[${index}] must be an object`);
    }
    const assetUri = checkedAssetUri(
      track.assetUri ?? track.uri, `audioTracks[${index}].uri`, ['wav', 'mp3'],
    );
    const startSec = Number(track.startSec ?? 0);
    const volume = Number(track.volume ?? 1);
    if (!Number.isFinite(startSec) || startSec < 0) {
      throw new TypeError(`audioTracks[${index}].startSec must be non-negative`);
    }
    if (!Number.isFinite(volume) || volume < 0 || volume > 4) {
      throw new TypeError(`audioTracks[${index}].volume must be in [0, 4]`);
    }
    return Object.freeze({
      assetUri, startSec, volume, loop: track.loop === true,
    });
  }));
}

/**
 * Creates zeroed recorder statistics.
 * @returns {Record<string, number | string | boolean | null>} Empty statistics record.
 */
export function emptyStats() {
  return Object.freeze({
    backend: 'unavailable', zeroCopyInput: false, cpuPixelReadback: false,
    encodedFrames: 0, droppedFrames: 0, audioTrackCount: 0,
    avgEncodeMs: 0, codec: '', hdr10Bit: false,
  });
}

/**
 * Copies the projection matrices needed for deterministic recording.
 * @param {Record<string, number | string | boolean | null>} camera - Source camera.
 * @returns {Record<string, number | string | boolean | null>} Projection snapshot.
 */
export function copyProjection(camera) {
  const elements = camera?.projectionMatrix?.elements;
  if (!elements || typeof elements.length !== 'number') return null;
  return Array.from(elements, (value) => Number(value));
}

/**
 * Waits for pending device work to complete.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @returns {void} Completes after requesting one native frame pump.
 */
export function pumpDevice(device) {
  try {
    device?.pumpFrame?.();
  } catch {
    // A later poll of framesExecuted/getLastError reports the real failure.
  }
}

/**
 * Reads the native execution frame count.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @returns {number} Executed frame count.
 */
export function framesExecuted(device) {
  const value = Number(device?.getAdapterInfo?.()?.framesExecuted);
  if (!Number.isFinite(value)) {
    throw new Error('Native adapter info does not expose framesExecuted');
  }
  return value;
}

/**
 * Waits until the native frame sequence advances.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @param {number} previous - Previous executed-frame count.
 * @param {string} label - Operation label for timeout errors.
 * @param {number} [timeoutMs] - Maximum wait in milliseconds.
 * @returns {Promise<number>} New executed-frame count.
 * @throws {Error} When the frame sequence does not advance.
 */
export async function waitForNativeFrame(device, previous, label,
  timeoutMs = MAX_WAIT_MS) {
  const deadline = nowMs() + timeoutMs;
  await delay(16);
  while (nowMs() < deadline) {
    const executed = Number(device?.getAdapterInfo?.()?.framesExecuted);
    if (Number.isFinite(executed) && executed > previous) return executed;
    await delay(1);
  }
  throw new Error(`${label} did not advance the native GPU frame sequence`);
}

/**
 * Reads the device error sequence.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @returns {number} Current error sequence.
 */
export function gpuErrorSequence(device) {
  return Number(device?.getLastError?.()?.seq) || 0;
}

/**
 * Throws when the device reports a new GPU error.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @param {number} previousSequence - Error sequence before the operation.
 * @param {string} label - Operation name for the diagnostic.
 * @returns {Record<string, number | string | boolean | null>} Current error state.
 * @throws {Error} When the error sequence advanced.
 */
export function throwOnNewGpuError(device, previousSequence, label) {
  const error = device?.getLastError?.() ?? {};
  if (Number(error.seq || 0) > Number(previousSequence || 0)) {
    throw Object.assign(new Error(`${label}: ${error.message || error.code ||
      `GPU error sequence ${error.seq}`}`), { fatal: true });
  }
  return error;
}

/**
 * Polls an exporter condition while pumping device work.
 * @param {Record<string, number | string | boolean | null>} exporter - Export session.
 * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} check - Async or synchronous condition.
 * @param {string} label - Operation label.
 * @param {number} [timeoutMs] - Maximum wait.
 * @returns {Promise<*>} Truthy condition result.
 * @throws {Error} When the condition times out or reports a fatal error.
 */
export async function pollExporter(exporter, check, label, timeoutMs = MAX_WAIT_MS) {
  const deadline = nowMs() + timeoutMs;
  let lastError = null;
  while (nowMs() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (error?.fatal === true) throw error;
      lastError = error;
    }
    if (typeof exporter._pumpHardwareFrame === 'function') exporter._pumpHardwareFrame();
    else pumpDevice(exporter._gpu);
    await delay(1);
  }
  throw lastError ?? new Error(`${label} timed out`);
}

/**
 * Refreshes and freezes statistics from the active hardware recorder.
 * @param {Record<string, number | string | boolean | null>} exporter - Export session.
 * @returns {Promise<Record<string, number | string | boolean | null>>} Latest recorder statistics.
 */
export async function refreshRecorderStats(exporter) {
  if (exporter._recorder) {
    const stats = exporter._recorder.getStats?.();
    if (stats && typeof stats === 'object') {
      exporter._recorderStats = Object.freeze({ ...stats });
    }
  }
  return exporter._recorderStats;
}

/**
 * Tests whether recorder statistics indicate an active session.
 * @param {Record<string, number | string | boolean | null>} stats - Recorder statistics.
 * @returns {boolean} Whether recording is ready.
 */
export function recorderReady(stats) {
  return !!stats && stats.valid !== false && Boolean(stats.backend) &&
    stats.backend !== 'unavailable';
}

/**
 * Tests whether every required audio lease is ready.
 * @param {Record<string, number | string | boolean | null>} exporter - Recorder instance.
 * @param {Record<string, number | string | boolean | null>} stats - Recorder statistics.
 * @returns {boolean} Whether audio tracks are ready.
 */
export function audioLeasesReady(exporter, stats) {
  const reported = stats.valid === undefined
    ? exporter._recorder?.audioTrackCount
    : stats.audioTrackCount;
  return Number(reported ?? 0) >= exporter.audioTrackCount;
}

/**
 * Restores full resolution when recording cannot use an active upscaler.
 * @param {Record<string, number | string | boolean | null>} renderer - Active renderer.
 * @returns {boolean} Whether the render scale changed.
 */
export function ensureRecordResolution(renderer) {
  if (!(Number(renderer.renderScale) < 1)) return false;
  const upscaler = (renderer.renderGraph?.passes ?? []).some((entry) => {
    const pass = entry.pass ?? entry;
    return entry.enabled !== false && pass.enabled !== false &&
      (pass.isUpscalerPass === true ||
       pass.type === 'DLSS' || pass.type === 'FSR3' || pass.type === 'MetalFX');
  });
  if (upscaler) return false;
  renderer.setRenderScale?.(1);
  return true;
}
