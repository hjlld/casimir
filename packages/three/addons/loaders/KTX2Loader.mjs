import { CompressedTexture, RGBAFormat, SRGBColorSpace } from '@casimir-gpu/three';

function asBytes(value) {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError('KTX2Loader expects an ArrayBuffer or ArrayBuffer view');
}

async function readInput(source) {
  if (typeof source !== 'string') return asBytes(source);
  if (source.startsWith('data:')) {
    const comma = source.indexOf(',');
    if (comma < 0) throw new Error('Invalid KTX2 data URI');
    const header = source.slice(0, comma), payload = source.slice(comma + 1);
    if (!header.toLowerCase().endsWith(';base64')) {
      return new TextEncoder().encode(decodeURIComponent(payload));
    }
    if (typeof atob === 'function') {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(payload, 'base64'));
  }
  if (typeof fetch !== 'function') throw new Error('KTX2Loader URL loading requires fetch');
  const response = await fetch(source);
  if (!response.ok) throw new Error(`KTX2 fetch failed (${response.status}): ${source}`);
  return new Uint8Array(await response.arrayBuffer());
}

function validateKtx2(bytes) {
  const magic = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.byteLength < 12 || magic.some((value, index) => bytes[index] !== value)) {
    throw new Error('KTX2Loader input does not have the KTX2 identifier');
  }
}

const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class KTX2Loader {
  constructor(device = null, options = {}) {
    this.device = device;
    this.options = { ...options };
    this.isKTX2Loader = true;
    this.maxAttempts = Math.max(1, Math.trunc(Number(options.maxAttempts) || 2400));
    this.pollIntervalMs = Math.max(0, Number(options.pollIntervalMs ?? 0) || 0);
  }

  setDevice(device) {
    this.device = device;
    return this;
  }

  setTranscoderPath() {
    throw new Error('KTX2Loader uses the host native BasisU transcoder and has no WASM transcoder path');
  }

  dispose() {
    this.device = null;
  }

  async loadAsync(urlOrBytes) {
    return this.transcodeBufferAsync(await readInput(urlOrBytes));
  }

  async transcodeBufferAsync(bufferOrView) {
    if (!this.device?.isNative ||
        typeof this.device.transcodeAndUploadCompressedTexture !== 'function') {
      throw new Error('KTX2Loader requires a native GPU device with compressed transcoding');
    }
    const bytes = asBytes(bufferOrView);
    validateKtx2(bytes);
    const resource = this.device.transcodeAndUploadCompressedTexture(bytes);
    if (!resource?.handle) throw new Error('Native GPU rejected the KTX2 transcode request');
    let state = null;
    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      state = this.device.getCompressedTextureState(resource);
      if (state?.failed === true) {
        this.device.destroy?.(resource);
        throw new Error(`KTX2 native transcode failed: ${state.error || 'unknown error'}`);
      }
      if (state?.ready === true) break;
      this.device.pumpFrame?.();
      await pause(this.pollIntervalMs);
    }
    if (state?.ready !== true) {
      this.device.destroy?.(resource);
      throw new Error(`KTX2 native transcode timed out${state?.error ? `: ${state.error}` : ''}`);
    }
    const width = Math.max(1, Math.trunc(Number(state.width) || 0));
    const height = Math.max(1, Math.trunc(Number(state.height) || 0));
    const format = state.format ?? RGBAFormat;
    const mipLevels = Math.max(1, Math.trunc(Number(state.mipLevels) || 1));
    const mipmaps = Array.from({ length: mipLevels }, (_, level) => ({
      data: null,
      width: Math.max(1, width >> level),
      height: Math.max(1, height >> level),
      depth: 1,
    }));
    const texture = new CompressedTexture(mipmaps, width, height, format);
    texture.gpuResource = resource;
    texture.format = format;
    texture.width = width;
    texture.height = height;
    texture.mipmaps = mipmaps;
    texture.isCompressedTexture = true;
    texture.name = encodeURIComponent(this.options.name || 'KTX2');
    texture.userData = {
      ...(texture.userData || {}), ...state, sourceFormat: format,
      mipLevels, arrayLayers: Number(state.arrayLayers) || 1,
      isCube: state.isCube === true,
    };
    texture.colorSpace = state.colorSpace === 'srgb' ? SRGBColorSpace : this.options.colorSpace || '';
    texture.needsUpdate = true;
    return texture;
  }
}

export default KTX2Loader;
