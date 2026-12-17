import { createHash } from 'node:crypto';

function finite(value, fallback = 0) { const n = Number(value); return Number.isFinite(n) ? n : fallback; }

export function analyzeFrame(input = {}) {
  const width = Math.max(0, Math.trunc(finite(input.width)));
  const height = Math.max(0, Math.trunc(finite(input.height)));
  const channels = Math.max(1, Math.trunc(finite(input.channels, input.pixels?.length ? input.pixels.length / Math.max(1, width * height) : 3)));
  const pixels = input.pixels instanceof Uint8Array || input.pixels instanceof Uint8ClampedArray
    ? input.pixels : new Uint8Array(input.pixels ?? []);
  const count = Math.min(Math.floor(pixels.length / channels), width * height);
  if (!width || !height || !count) throw new Error('capture_frame returned no numeric pixel buffer');
  let luminance = 0; let rgb = 0; let maxLuminance = 0; let nonBlack = 0; let nanCount = 0;
  for (let index = 0; index < count; index++) {
    const offset = index * channels;
    const r = finite(pixels[offset]) / 255;
    const g = finite(pixels[offset + Math.min(1, channels - 1)]) / 255;
    const b = finite(pixels[offset + Math.min(2, channels - 1)]) / 255;
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) nanCount++;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luminance += lum; rgb += r + g + b; maxLuminance = Math.max(maxLuminance, lum);
    if (lum > 0.01) nonBlack++;
  }
  const digest = `sha256:${createHash('sha256').update(pixels.subarray(0, count * channels)).digest('hex')}`;
  return {
    width, height, channels, pixelCount: count,
    luminance: luminance / count, meanRGB: rgb / (count * 3),
    maxLuminance, nonBlackPixels: nonBlack, nanCount, digest,
  };
}

export function captureInPageExpression() {
  return `() => {
    const state = globalThis.__sampleState || globalThis.__casimirDirectorStage || {};
    if (typeof state.captureFrame === 'function') return state.captureFrame();
    if (typeof state.capturePreview === 'function') return state.capturePreview();
    const renderer = state.renderer || state.stage?.renderer || globalThis.__casimirRenderer;
    const device = renderer?.device || globalThis.__casimirDevice;
    if (device?.dumpFrame) {
      const frame = device.dumpFrame();
      return { width: frame.width, height: frame.height, channels: frame.channels || 4, pixels: Array.from(frame.pixels) };
    }
    throw new Error('Page does not expose captureFrame() or a dumpFrame-capable device');
  }`;
}
