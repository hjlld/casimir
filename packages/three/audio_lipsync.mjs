// Deterministic PCM WAV viseme extraction with no Web Audio platform variance.

const VISEME_CHANNELS = Object.freeze([
  'jawOpen',
  'visemeAa',
  'visemeEe',
  'visemeOo',
  'energy',
]);

function clamp01(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function readAscii(view, offset, length) {
  let text = '';
  for (let index = 0; index < length; index++) {
    text += String.fromCharCode(view.getUint8(offset + index));
  }
  return text;
}

function asBytes(input) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(
      input.buffer,
      input.byteOffset,
      input.byteLength,
    );
  }
  throw new TypeError(
    'buildVisemeEnvelopeFromWav expects an ArrayBuffer or typed array',
  );
}

function readFmtChunk(view, offset, length) {
  if (length < 16) {
    throw new TypeError('WAV fmt chunk is truncated');
  }
  let audioFormat = view.getUint16(offset, true);
  const channels = view.getUint16(offset + 2, true);
  const sampleRate = view.getUint32(offset + 4, true);
  const blockAlign = view.getUint16(offset + 12, true);
  const bitsPerSample = view.getUint16(offset + 14, true);
  if (audioFormat === 0xFFFE) {
    if (length < 40) {
      throw new TypeError('WAVE_FORMAT_EXTENSIBLE fmt chunk is truncated');
    }
    audioFormat = view.getUint16(offset + 24, true);
  }
  if (audioFormat !== 1 && audioFormat !== 3) {
    throw new TypeError(`Unsupported WAV format tag: ${audioFormat}`);
  }
  if (channels !== 1 && channels !== 2) {
    throw new TypeError('Viseme extraction supports mono or stereo WAV only');
  }
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) {
    throw new TypeError('WAV sample rate must be a positive integer');
  }
  if (audioFormat === 1 &&
      ![8, 16, 24, 32].includes(bitsPerSample)) {
    throw new TypeError(`Unsupported PCM bit depth: ${bitsPerSample}`);
  }
  if (audioFormat === 3 && bitsPerSample !== 32) {
    throw new TypeError('IEEE float WAV must use 32-bit samples');
  }
  const bytesPerSample = bitsPerSample / 8;
  if (!Number.isInteger(bytesPerSample) ||
      blockAlign < channels * bytesPerSample) {
    throw new TypeError('WAV block alignment is invalid');
  }
  return {
    audioFormat,
    channels,
    sampleRate,
    blockAlign,
    bitsPerSample,
    bytesPerSample,
  };
}

function readNormalizedSample(view, offset, format) {
  const { audioFormat, bitsPerSample } = format;
  if (audioFormat === 3) {
    return view.getFloat32(offset, true);
  }
  if (bitsPerSample === 8) {
    return (view.getUint8(offset) - 128) / 128;
  }
  if (bitsPerSample === 16) {
    return view.getInt16(offset, true) / 32768;
  }
  if (bitsPerSample === 24) {
    let value = view.getUint8(offset) |
      (view.getUint8(offset + 1) << 8) |
      (view.getUint8(offset + 2) << 16);
    if ((value & 0x800000) !== 0) value |= 0xFF000000;
    return value / 8388608;
  }
  return view.getInt32(offset, true) / 2147483648;
}

function zeroWeights() {
  return {
    jawOpen: 0,
    visemeAa: 0,
    visemeEe: 0,
    visemeOo: 0,
    energy: 0,
  };
}

/**
 * Parses integer PCM or 32-bit IEEE-float RIFF/WAVE audio and builds a
 * deterministic frame-aligned viseme envelope. Audio data is downmixed to
 * mono for analysis without touching Web Audio or platform decoders.
 */
export function buildVisemeEnvelopeFromWav(arrayBuffer, options = {}) {
  const bytes = asBytes(arrayBuffer);
  if (bytes.byteLength < 44) {
    throw new TypeError('WAV data is truncated');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (readAscii(view, 0, 4) !== 'RIFF' ||
      readAscii(view, 8, 4) !== 'WAVE') {
    throw new TypeError('Input is not a RIFF/WAVE file');
  }
  const fps = Number(options.fps ?? 60);
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new TypeError('fps must be a positive finite number');
  }
  let format = null;
  let dataOffset = -1;
  let dataLength = 0;
  let cursor = 12;
  while (cursor + 8 <= bytes.byteLength) {
    const id = readAscii(view, cursor, 4);
    const chunkLength = view.getUint32(cursor + 4, true);
    const payload = cursor + 8;
    if (payload + chunkLength > bytes.byteLength) {
      throw new TypeError(`WAV ${id} chunk exceeds the file length`);
    }
    if (id === 'fmt ') format = readFmtChunk(view, payload, chunkLength);
    if (id === 'data') {
      dataOffset = payload;
      dataLength = chunkLength;
    }
    cursor = payload + chunkLength + (chunkLength & 1);
  }
  if (!format || dataOffset < 0) {
    throw new TypeError('WAV must contain fmt and data chunks');
  }
  const sampleCount = Math.floor(dataLength / format.blockAlign);
  const durationSec = sampleCount / format.sampleRate;
  const frameCount = Math.max(1, Math.ceil(durationSec * fps));
  const rawFrameEnergy = new Float32Array(frameCount);
  const rawHighRatio = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame++) {
    const start = Math.min(
      sampleCount,
      Math.floor(frame * format.sampleRate / fps),
    );
    const end = Math.min(
      sampleCount,
      Math.max(start + 1,
        Math.floor((frame + 1) * format.sampleRate / fps)),
    );
    let sumSquares = 0;
    let highSquares = 0;
    let previous = 0;
    let low = 0;
    let count = 0;
    for (let sampleIndex = start; sampleIndex < end; sampleIndex++) {
      const base = dataOffset + sampleIndex * format.blockAlign;
      let mono = 0;
      for (let channel = 0; channel < format.channels; channel++) {
        mono += readNormalizedSample(
          view,
          base + channel * format.bytesPerSample,
          format,
        );
      }
      mono /= format.channels;
      const value = Number.isFinite(mono) ? mono : 0;
      sumSquares += value * value;
      low += 0.08 * (value - low);
      const high = value - low;
      highSquares += high * high;
      if (count > 0) {
        const difference = value - previous;
        highSquares += difference * difference * 0.15;
      }
      previous = value;
      count++;
    }
    const denominator = Math.max(1, count);
    const rms = Math.sqrt(sumSquares / denominator);
    const lowRms = Math.sqrt(
      Math.max(0, sumSquares / denominator - highSquares / denominator),
    );
    rawFrameEnergy[frame] = rms;
    rawHighRatio[frame] = rms > 1e-8
      ? clamp01(Math.sqrt(highSquares / denominator) / (rms + 1e-8))
      : 0;
    if (!Number.isFinite(rawFrameEnergy[frame])) rawFrameEnergy[frame] = 0;
    if (!Number.isFinite(rawHighRatio[frame])) rawHighRatio[frame] = 0;
    if (!Number.isFinite(lowRms)) rawFrameEnergy[frame] = 0;
  }

  let peakRms = 0;
  for (const value of rawFrameEnergy) peakRms = Math.max(peakRms, value);
  const gain = peakRms > 1e-5
    ? Math.min(5, 0.72 / peakRms)
    : 0;
  const channels = {};
  for (const name of VISEME_CHANNELS) {
    channels[name] = new Float32Array(frameCount);
  }
  let smoothedEnergy = 0;
  for (let frame = 0; frame < frameCount; frame++) {
    const instantEnergy = clamp01(rawFrameEnergy[frame] * gain);
    smoothedEnergy = smoothedEnergy * 0.28 + instantEnergy * 0.72;
    const voicing = clamp01((smoothedEnergy - 0.035) / 0.24);
    const brightness = clamp01(rawHighRatio[frame] * 1.8);
    const roundness = clamp01((0.24 - rawHighRatio[frame]) * 3.2);
    channels.energy[frame] = smoothedEnergy;
    channels.jawOpen[frame] = clamp01(
      voicing * (0.52 + 0.42 * Math.sqrt(smoothedEnergy)),
    );
    channels.visemeAa[frame] = clamp01(
      voicing * (0.76 - 0.32 * brightness + 0.12 * roundness),
    );
    channels.visemeEe[frame] = clamp01(voicing * brightness * 1.05);
    channels.visemeOo[frame] = clamp01(voicing * roundness * 0.92);
  }

  return Object.freeze({
    channelNames: VISEME_CHANNELS,
    jawOpen: channels.jawOpen,
    visemeAa: channels.visemeAa,
    visemeEe: channels.visemeEe,
    visemeOo: channels.visemeOo,
    energy: channels.energy,
    sampleRate: format.sampleRate,
    channels: format.channels,
    durationSec,
    fps,
    frameCount,
    normalizedGain: gain,
  });
}

/** Samples one deterministic interpolated viseme pose at an exact sim time. */
export function sampleVisemeWeights(envelope, timeSec) {
  if (!envelope || !Number.isFinite(envelope.frameCount) ||
      envelope.frameCount <= 0) {
    return zeroWeights();
  }
  const time = Number(timeSec);
  if (!Number.isFinite(time) || time < 0 ||
      (Number.isFinite(envelope.durationSec) &&
       time >= envelope.durationSec)) {
    return zeroWeights();
  }
  const framePosition = time * envelope.fps;
  const frame0 = Math.min(
    envelope.frameCount - 1,
    Math.max(0, Math.floor(framePosition)),
  );
  const frame1 = Math.min(envelope.frameCount - 1, frame0 + 1);
  const alpha = clamp01(framePosition - frame0);
  const output = {};
  for (const name of VISEME_CHANNELS) {
    const channel = envelope[name];
    const first = channel?.[frame0] || 0;
    const second = channel?.[frame1] || first;
    output[name] = clamp01(first + (second - first) * alpha);
  }
  return output;
}

