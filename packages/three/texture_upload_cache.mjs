import {
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import { getCubeUvReadback } from './environment_texture_cache.mjs';

const NORMAL_RGB_ROUGHNESS_A = 2;
const METALLIC_AO_RGBA = 1;
const LEGACY_SRGB_ENCODING = 3001;
const CUBE_UV_REFLECTION_MAPPING = 306;
const SRGB_TO_LINEAR_U8 = Uint8Array.from(
  { length: 256 },
  (_, value) => {
    const srgb = value / 255;
    const linear = srgb <= 0.04045
      ? srgb / 12.92
      : ((srgb + 0.055) / 1.055) ** 2.4;
    return Math.round(linear * 255);
  },
);
const TEXTURE_SRV_FIELDS = Object.freeze([
  'baseColorSrv',
  'normalRoughnessSrv',
  'metallicAoSrv',
  'emissiveSrv',
]);

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function textureVersion(...textures) {
  return textures
    .filter(Boolean)
    .map((texture) => {
      const version = Number(texture.version) || 0;
      if (texture.isVideoTexture === true) {
        const video = texture.image;
        const readyState = Math.trunc(Number(video?.readyState) || 0);
        const currentTime = Number(video?.currentTime) || 0;
        return `${version}@video:${readyState}:${currentTime.toFixed(4)}`;
      }
      return `${version}@texture`;
    })
    .join(':');
}

function explicitTextureConfig(material) {
  const textures = material?.casimirTextures;
  if (textures && typeof textures === 'object') return textures;
  const materialConfig = material?.casimirMaterial;
  if (!materialConfig || typeof materialConfig !== 'object') return null;
  return TEXTURE_SRV_FIELDS.some(
    (field) => (Number(materialConfig[field]) >>> 0) !== 0,
  )
    ? materialConfig
    : null;
}

function createCanvas(width, height) {
  if (typeof OffscreenCanvas === 'function') {
    try {
      return new OffscreenCanvas(width, height);
    } catch {}
  }
  if (typeof document !== 'undefined' &&
      typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function rawBytes(values) {
  if (values instanceof Uint8Array || values instanceof Uint8ClampedArray) {
    return values;
  }
  if (values instanceof Uint16Array) {
    return Uint8Array.from(values, (value) => Math.round(value / 257));
  }
  if (values instanceof Int16Array) {
    return Uint8Array.from(values, (value) =>
      Math.round((Math.max(-1, Math.min(1, value)) * 0.5 + 0.5) * 255)
    );
  }
  if (ArrayBuffer.isView(values)) {
    return Uint8Array.from(values, (value) =>
      Math.round(clamp01(Number(value) || 0) * 255)
    );
  }
  return null;
}

function pixelsFromDataTextures(texture) {
  const image = texture?.image;
  const values = image?.data;
  const width = Math.max(0, Math.trunc(Number(image?.width) || 0));
  const height = Math.max(0, Math.trunc(Number(image?.height) || 0));
  const bytes = rawBytes(values);
  if (!bytes || width <= 0 || height <= 0) return null;
  const texelCount = width * height;
  const channels = Math.max(1, Math.trunc(bytes.byteLength / texelCount));
  if (!Number.isFinite(channels) || texelCount * channels > bytes.byteLength) {
    return null;
  }
  const rgba = new Uint8ClampedArray(texelCount * 4);
  for (let pixel = 0; pixel < texelCount; pixel++) {
    const source = pixel * channels;
    const target = pixel * 4;
    if (channels === 1) {
      rgba[target] = bytes[source];
      rgba[target + 1] = bytes[source];
      rgba[target + 2] = bytes[source];
      rgba[target + 3] = 255;
    } else if (channels === 2) {
      rgba[target] = bytes[source];
      rgba[target + 1] = bytes[source + 1];
      rgba[target + 2] = 255;
      rgba[target + 3] = 255;
    } else {
      rgba[target] = bytes[source];
      rgba[target + 1] = bytes[source + 1];
      rgba[target + 2] = bytes[source + 2];
      rgba[target + 3] = channels >= 4 ? bytes[source + 3] : 255;
    }
  }
  return { width, height, rgba };
}

function flipRows(width, height, rgba) {
  const source = rgba instanceof Uint8ClampedArray
    ? rgba
    : Uint8ClampedArray.from(rgba);
  const flipped = new Uint8ClampedArray(source);
  const rowBytes = width * 4;
  for (let row = 0; row < height; row++) {
    const sourceOffset = row * rowBytes;
    const target = (height - 1 - row) * rowBytes;
    flipped.set(
      source.subarray(sourceOffset, sourceOffset + rowBytes),
      target,
    );
  }
  return flipped;
}

function sourceIsReady(source) {
  if (!source) return false;
  if (source.data && typeof source.data.length === 'number') {
    return (Number(source.width) || 0) > 0 && (Number(source.height) || 0) > 0;
  }
  if (typeof HTMLImageElement === 'function' &&
      source instanceof HTMLImageElement) {
    return source.complete && (source.naturalWidth || source.width) > 0;
  }
  return (Number(source.width) || Number(source.naturalWidth) || 0) > 0 &&
    (Number(source.height) || Number(source.naturalHeight) || 0) > 0;
}

function pixelsFromImageSource(texture) {
  const source = texture?.image ?? texture?.source?.data;
  if (!sourceIsReady(source)) return null;
  if (typeof ImageData === 'function' && source instanceof ImageData) {
    return {
      width: source.width,
      height: source.height,
      rgba: new Uint8ClampedArray(source.data),
    };
  }
  const width = Math.max(
    0,
    Math.trunc(Number(source.width) || Number(source.naturalWidth) || 0),
  );
  const height = Math.max(
    0,
    Math.trunc(Number(source.height) || Number(source.naturalHeight) || 0),
  );
  if (width <= 0 || height <= 0) return null;
  const canvas = createCanvas(width, height);
  const context = canvas?.getContext?.('2d', {
    alpha: true,
    willReadFrequently: true,
  });
  if (!context) return null;
  context.clearRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  return {
    width,
    height,
    rgba: new Uint8ClampedArray(imageData.data),
  };
}

function decodeTexturePixels(texture) {
  if (!texture) return null;
  let decoded = null;
  try {
    decoded = texture.image?.data
      ? pixelsFromDataTextures(texture)
      : pixelsFromImageSource(texture);
  } catch {
    return null;
  }
  if (!decoded) return null;
  if (texture.flipY === true) {
    decoded.rgba = flipRows(decoded.width, decoded.height, decoded.rgba);
  }
  return decoded;
}

function pixelAt(pixels, index) {
  const offset = index * 4;
  return [
    pixels.rgba[offset] / 255,
    pixels.rgba[offset + 1] / 255,
    pixels.rgba[offset + 2] / 255,
    pixels.rgba[offset + 3] / 255,
  ];
}

function decodeEnvironmentTexture(texture) {
  if (!texture) return null;
  if (texture.mapping === CUBE_UV_REFLECTION_MAPPING ||
      texture.isPMREMTexture === true ||
      texture.name === 'PMREM.cubeUv') {
    const cubeUv = decodeCubeUvEnvironment(texture);
    if (cubeUv) return cubeUv;
  }
  const image = texture.image;
  const width = Math.max(0, Math.trunc(Number(image?.width) || 0));
  const height = Math.max(0, Math.trunc(Number(image?.height) || 0));
  const values = image?.data;
  if (values && width > 0 && height > 0) {
    const texelCount = width * height;
    const channels = Math.max(1, Math.trunc(values.length / texelCount));
    const output = new Uint16Array(texelCount * 4);
    const halfEncoding = values instanceof Uint16Array &&
      !texture.normalized;
    for (let index = 0; index < texelCount; index++) {
      const source = index * channels;
      const target = index * 4;
      for (let component = 0; component < 4; component++) {
        const sourceIndex = source + Math.min(component, channels - 1);
        if (component === 3 && channels < 4) {
          output[target + 3] = 0x3c00;
        } else if (halfEncoding) {
          output[target + component] = values[sourceIndex];
        } else {
          const scale = values instanceof Uint8Array ||
            values instanceof Uint8ClampedArray
            ? 1 / 255
            : values instanceof Uint16Array
              ? 1 / 65535
              : 1;
          output[target + component] = floatToHalf(
            Number(values[sourceIndex]) * scale,
          );
        }
      }
    }
    return {
      width,
      height,
      rgba16f: texture.flipY === true
        ? flipEnvironmentRows(width, height, output)
        : output,
    };
  }
  const pixels = decodeTexturePixels(texture);
  if (!pixels) return null;
  const converted = shouldLinearizeColor(texture)
    ? linearizeColor(pixels)
    : packRgba(pixels);
  const output = new Uint16Array(pixels.width * pixels.height * 4);
  for (let index = 0; index < output.length; index++) {
    output[index] = floatToHalf(converted[index] / 255);
  }
  return {
    width: pixels.width,
    height: pixels.height,
    rgba16f: output,
  };
}

function decodeCubeUvEnvironment(texture) {
  const image = texture?.image;
  const readback = getCubeUvReadback(texture);
  const values = image?.data ?? readback?.rgba;
  const width = Math.max(
    0,
    Math.trunc(Number(image?.width) || Number(readback?.width) || 0),
  );
  const height = Math.max(
    0,
    Math.trunc(Number(image?.height) || Number(readback?.height) || 0),
  );
  if (!values || width < 3 || height < 4 ||
      values.length < width * height) {
    return null;
  }
  const faceSize = Math.max(1, Math.floor(width / 3));
  const outputWidth = Math.max(64, Math.min(512, faceSize * 2));
  const outputHeight = Math.max(32, outputWidth >> 1);
  const channels = Math.max(1, Math.trunc(values.length / (width * height)));
  const halfEncoding = values instanceof Uint16Array &&
    !texture.normalized;
  const read = (x, y, component) => {
    const px = Math.max(0, Math.min(width - 1, Math.trunc(x)));
    const py = Math.max(0, Math.min(height - 1, Math.trunc(y)));
    const offset = (py * width + px) * channels +
      Math.min(component, channels - 1);
    const value = Number(values[offset]) || 0;
    if (halfEncoding) return halfToFloat(value);
    const scale = values instanceof Uint8Array ||
      values instanceof Uint8ClampedArray
      ? 1 / 255
      : values instanceof Uint16Array
        ? 1 / 65535
        : 1;
    return value * scale;
  };
  const output = new Uint16Array(outputWidth * outputHeight * 4);
  for (let y = 0; y < outputHeight; y++) {
    const latitude = (0.5 - (y + 0.5) / outputHeight) * Math.PI;
    const cosLatitude = Math.cos(latitude);
    for (let x = 0; x < outputWidth; x++) {
      const longitude = ((x + 0.5) / outputWidth * 2 - 1) * Math.PI;
      const direction = [
        Math.cos(longitude) * cosLatitude,
        Math.sin(latitude),
        Math.sin(longitude) * cosLatitude,
      ];
      const absolute = direction.map(Math.abs);
      let face;
      let u;
      let v;
      if (absolute[0] >= absolute[1] && absolute[0] >= absolute[2]) {
        face = direction[0] >= 0 ? 0 : 3;
        u = direction[2] / absolute[0];
        v = direction[1] / absolute[0];
      } else if (absolute[1] >= absolute[2]) {
        face = direction[1] >= 0 ? 1 : 4;
        u = -direction[0] / absolute[1];
        v = -direction[2] / absolute[1];
      } else {
        face = direction[2] >= 0 ? 2 : 5;
        u = -direction[0] / absolute[2];
        v = direction[1] / absolute[2];
      }
      if (face > 2) {
        u = -u;
        v = -v;
      }
      const atlasX = (face % 3) * faceSize +
        Math.max(0, Math.min(faceSize - 1, (u * 0.5 + 0.5) * faceSize));
      const atlasY = (face > 2 ? faceSize : 0) +
        Math.max(0, Math.min(faceSize - 1, (v * 0.5 + 0.5) * faceSize));
      const target = (y * outputWidth + x) * 4;
      for (let component = 0; component < 4; component++) {
        output[target + component] = floatToHalf(
          component === 3 ? 1 : read(atlasX, atlasY, component),
        );
      }
    }
  }
  return {
    width: outputWidth,
    height: outputHeight,
    rgba16f: output,
  };
}

function neutralPixels(base, red, green, blue, alpha) {
  return {
    width: base.width,
    height: base.height,
    rgba: Uint8ClampedArray.from(
      { length: base.width * base.height * 4 },
      (_, index) => [red, green, blue, alpha][index & 3],
    ),
  };
}

function packRgba(pixels) {
  return new Uint8ClampedArray(pixels.rgba);
}

function shouldLinearizeColor(texture) {
  if (!texture) return false;
  const colorSpace = String(texture.colorSpace ?? '');
  const legacyEncoding = Object.getOwnPropertyDescriptor(
    texture,
    'encoding',
  )?.value;
  if (colorSpace === 'srgb' ||
      Number(legacyEncoding) === LEGACY_SRGB_ENCODING) {
    return true;
  }
  if (colorSpace === 'srgb-linear') {
    return false;
  }
  if (colorSpace === '') {
    return texture.isCanvasTexture === true || !texture.image?.data;
  }
  return texture.isCanvasTexture === true ||
    !texture.image?.data;
}

function linearizeColor(pixels) {
  const output = new Uint8ClampedArray(pixels.rgba);
  for (let offset = 0; offset < output.length; offset += 4) {
    output[offset] = SRGB_TO_LINEAR_U8[output[offset]];
    output[offset + 1] = SRGB_TO_LINEAR_U8[output[offset + 1]];
    output[offset + 2] = SRGB_TO_LINEAR_U8[output[offset + 2]];
  }
  return output;
}

function floatToHalf(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number === 0) return 0;
  const sign = number < 0 ? 0x8000 : 0;
  const absolute = Math.min(Math.abs(number), 65504);
  if (absolute >= 0.00006103515625) {
    const exponent = Math.floor(Math.log2(absolute));
    const mantissa = Math.round(
      (absolute / (2 ** exponent) - 1) * 1024,
    );
    const biased = exponent + 15;
    if (biased >= 31) return sign | 0x7c00;
    if (mantissa === 1024) return sign | ((biased + 1) << 10);
    return sign | (biased << 10) | mantissa;
  }
  return sign | Math.max(1, Math.round(absolute / 2 ** -24));
}

function halfToFloat(value) {
  const sign = value & 0x8000 ? -1 : 1;
  const exponent = (value >> 10) & 0x1f;
  const mantissa = value & 0x3ff;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

function flipEnvironmentRows(width, height, values) {
  const flipped = new Uint16Array(values.length);
  const rowLength = width * 4;
  for (let row = 0; row < height; row++) {
    flipped.set(
      values.subarray(row * rowLength, (row + 1) * rowLength),
      (height - 1 - row) * rowLength,
    );
  }
  return flipped;
}

function packNormalRoughness(normal, roughness) {
  const result = new Uint8ClampedArray(normal.rgba.length);
  const count = normal.width * normal.height;
  for (let index = 0; index < count; index++) {
    const n = pixelAt(normal, index);
    const targetX = index % normal.width;
    const targetY = Math.floor(index / normal.width);
    const roughnessX = Math.min(
      roughness.width - 1,
      Math.floor(targetX * roughness.width / normal.width),
    );
    const roughnessY = Math.min(
      roughness.height - 1,
      Math.floor(targetY * roughness.height / normal.height),
    );
    const r = pixelAt(roughness, roughnessY * roughness.width + roughnessX);
    const target = index * 4;
    result[target] = Math.round(n[0] * 255);
    result[target + 1] = Math.round(n[1] * 255);
    result[target + 2] = Math.round(n[2] * 255);
    result[target + 3] = Math.round(r[1] * 255);
  }
  return result;
}

function packMetallicAo(metallic, ao) {
  const result = new Uint8ClampedArray(metallic.rgba.length);
  const count = metallic.width * metallic.height;
  for (let index = 0; index < count; index++) {
    const x = index % metallic.width;
    const y = Math.floor(index / metallic.width);
    const m = pixelAt(metallic, index);
    const aoX = Math.min(ao.width - 1, Math.floor(x * ao.width / metallic.width));
    const aoY = Math.min(ao.height - 1, Math.floor(y * ao.height / metallic.height));
    const a = pixelAt(ao, aoY * ao.width + aoX);
    const target = index * 4;
    result[target] = 255;
    result[target + 1] = Math.round(m[2] * 255);
    result[target + 2] = Math.round(a[0] * 255);
    result[target + 3] = 255;
  }
  return result;
}

export class StandardTextureUploadCache {
  constructor(gpu) {
    this.gpu = gpu;
    this._textureRecords = new WeakMap();
    this._packedRecords = new WeakMap();
    this._environmentRecords = new WeakMap();
    this._ownedTextures = new Set();
    this._loadObservers = new WeakSet();
    this._disposed = false;
    this.stats = {
      uploads: 0,
      inPlaceUpdates: 0,
      cacheHits: 0,
      pendingSources: 0,
      failedUploads: 0,
      replacedTextures: 0,
      disposedTextures: 0,
      environmentUploads: 0,
    };
  }

  get ownedAutoTextureCount() {
    return this._ownedTextures.size;
  }

  _watchLoad(texture) {
    if (!texture || this._loadObservers.has(texture)) return;
    this._loadObservers.add(texture);
    const sources = [texture.image, texture.source?.data];
    for (const source of sources) {
      if (!source || typeof source.addEventListener !== 'function') continue;
      const update = () => {
        const bump = typeof texture.version === 'number' ? texture.version : 0;
        try {
          texture.version = bump + 1;
        } catch {}
      };
      source.addEventListener('load', update, { once: true });
      source.addEventListener('decode', update, { once: true });
    }
  }

  _createTexture(
    width,
    height,
    bytes,
    format = 'rgba8unorm',
    bytesPerRow = width * 4,
  ) {
    const texture = this.gpu.createTexture({
      width,
      height,
      format,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!texture?.handle) {
      this.stats.failedUploads++;
      return null;
    }
    const uploaded = this.gpu.writeTexture(
      texture,
      { width, height, bytesPerRow },
      bytes,
    );
    if (!uploaded) {
      this.stats.failedUploads++;
      this.gpu.destroy?.(texture);
      return null;
    }
    this._ownedTextures.add(texture);
    this.stats.uploads++;
    return {
      gpuTexture: texture,
      srv: Number(this.gpu.getDescriptorIndex(texture, 'srv')) >>> 0,
      width,
      height,
      version: '',
    };
  }

  _uploadPixels(
    previous,
    width,
    height,
    bytes,
    version,
    bytesPerRow = width * 4,
    format = 'rgba8unorm',
  ) {
    if (previous?.gpuTexture &&
        previous.width === width &&
        previous.height === height) {
      const updated = this.gpu.writeTexture(
        previous.gpuTexture,
        { width, height, bytesPerRow },
        bytes,
      );
      if (!updated) {
        this.stats.failedUploads++;
        return null;
      }
      this.stats.inPlaceUpdates++;
      return { ...previous, version };
    }
    const uploaded = this._createTexture(
      width,
      height,
      bytes,
      format,
      bytesPerRow,
    );
    if (!uploaded) return null;
    if (previous?.gpuTexture) {
      this.gpu.destroy?.(previous.gpuTexture);
      this._ownedTextures.delete(previous.gpuTexture);
      this.stats.replacedTextures++;
    }
    return { ...uploaded, version };
  }

  _rgba(texture, colorTexture = false) {
    if (!texture || this._disposed) return null;
    this._watchLoad(texture);
    let records = this._textureRecords.get(texture);
    if (!records) {
      records = new Map();
      this._textureRecords.set(texture, records);
    }
    const linearize = colorTexture && shouldLinearizeColor(texture);
    const key = linearize ? 'srgb-color' : 'linear';
    const record = records.get(key);
    const version =
      `${textureVersion(texture)}:${colorTexture ? 1 : 0}:${linearize ? 1 : 0}`;
    if (record?.version === version && record.gpuTexture) {
      this.stats.cacheHits++;
      return record;
    }
    const pixels = decodeTexturePixels(texture);
    if (!pixels) {
      this.stats.pendingSources++;
      return null;
    }
    const bytes = linearize ? linearizeColor(pixels) : packRgba(pixels);
    const uploaded = this._uploadPixels(
      record,
      pixels.width,
      pixels.height,
      bytes,
      version,
    );
    if (!uploaded) return null;
    records.set(key, uploaded);
    return uploaded;
  }

  _packed(
    primary,
    secondary,
    key,
    pack,
    fallbackPrimary,
    fallbackSecondary,
  ) {
    if (!primary && !secondary) return null;
    if (this._disposed) return null;
    if (primary) this._watchLoad(primary);
    if (secondary) this._watchLoad(secondary);
    let records = this._packedRecords.get(primary ?? secondary);
    if (!records) {
      records = new Map();
      this._packedRecords.set(primary ?? secondary, records);
    }
    const versions = textureVersion(primary, secondary);
    const previous = records.get(key);
    if (previous?.secondary === secondary &&
        previous?.version === versions &&
        previous.gpuTexture) {
      this.stats.cacheHits++;
      return previous;
    }
    const primaryPixels = decodeTexturePixels(primary);
    const secondaryPixels = decodeTexturePixels(secondary);
    if (!primaryPixels && !secondaryPixels) {
      this.stats.pendingSources++;
      return null;
    }
    const base = primaryPixels ?? secondaryPixels;
    const packed = pack(
      primaryPixels ?? fallbackPrimary(base),
      secondaryPixels ?? fallbackSecondary(base),
    );
    const uploaded = this._uploadPixels(
      previous,
      base.width,
      base.height,
      packed,
      versions,
    );
    if (!uploaded) return null;
    const record = { ...uploaded, secondary };
    records.set(key, record);
    return record;
  }

  _normalRoughness(normalMap, roughnessMap) {
    return this._packed(
      normalMap,
      roughnessMap,
      'normal-roughness',
      (normal, roughness) => packNormalRoughness(normal, roughness),
      (base) => neutralPixels(base, 128, 128, 255, 255),
      (base) => neutralPixels(base, 255, 255, 255, 255),
    );
  }

  _metallicAo(metalnessMap, aoMap) {
    return this._packed(
      metalnessMap,
      aoMap,
      'metallic-ao',
      (metallic, ao) => packMetallicAo(metallic, ao),
      (base) => neutralPixels(base, 255, 255, 255, 255),
      (base) => neutralPixels(base, 255, 255, 255, 255),
    );
  }

  resolve(material) {
    if (!material || this._disposed) return null;
    const explicit = explicitTextureConfig(material);
    if (explicit) return { explicit, automatic: false };

    const base = this._rgba(material.map, true);
    const emissive = this._rgba(material.emissiveMap, true);
    const normal = this._normalRoughness(
      material.normalMap,
      material.roughnessMap,
    );
    const metallic = this._metallicAo(
      material.metalnessMap,
      material.aoMap,
    );
    let flags = 0;
    if (base) flags |= 1 << 10;
    if (emissive) flags |= 1 << 11;
    if (normal) flags |= NORMAL_RGB_ROUGHNESS_A << 6;
    if (metallic) flags |= METALLIC_AO_RGBA << 8;
    return {
      explicit: null,
      automatic: true,
      baseColorSrv: base?.srv ?? 0,
      normalRoughnessSrv: normal?.srv ?? 0,
      metallicAoSrv: metallic?.srv ?? 0,
      emissiveSrv: emissive?.srv ?? 0,
      flags,
      textureCount: [base, normal, metallic, emissive].filter(Boolean).length,
    };
  }

  resolveColorTexture(texture) {
    const record = this._rgba(texture, true);
    return record
      ? {
        srv: record.srv,
        width: record.width,
        height: record.height,
        gpuTexture: record.gpuTexture,
      }
      : null;
  }

  inspectColorTexture(texture, x = 0, y = 0) {
    const pixels = decodeTexturePixels(texture);
    if (!pixels) return null;
    const rgba = shouldLinearizeColor(texture)
      ? linearizeColor(pixels)
      : packRgba(pixels);
    const pixelX = Math.max(0, Math.min(pixels.width - 1, Math.trunc(x)));
    const pixelY = Math.max(0, Math.min(pixels.height - 1, Math.trunc(y)));
    const offset = (pixelY * pixels.width + pixelX) * 4;
    return {
      width: pixels.width,
      height: pixels.height,
      rgba: [...rgba.subarray(offset, offset + 4)],
      linearized: shouldLinearizeColor(texture),
    };
  }

  inspectNormalRoughnessAlpha(texture, x = 0, y = 0) {
    const pixels = decodeTexturePixels(texture);
    if (!pixels) return null;
    const neutral = neutralPixels(pixels, 255, 255, 255, 255);
    const packed = packNormalRoughness(pixels, neutral);
    const pixelX = Math.max(0, Math.min(pixels.width - 1, Math.trunc(x)));
    const pixelY = Math.max(0, Math.min(pixels.height - 1, Math.trunc(y)));
    const offset = (pixelY * pixels.width + pixelX) * 4;
    return {
      rgba: [...packed.subarray(offset, offset + 4)],
      roughnessMultiplier: packed[offset + 3] / 255,
    };
  }

  resolveEnvironmentTexture(texture) {
    if (!texture || this._disposed) return null;
    this._watchLoad(texture);
    const previous = this._environmentRecords.get(texture);
    const version = `environment:${textureVersion(texture)}`;
    if (previous?.version === version && previous.gpuTexture) {
      this.stats.cacheHits++;
      return previous;
    }
    const decoded = decodeEnvironmentTexture(texture);
    if (!decoded) {
      this.stats.pendingSources++;
      return null;
    }
    const uploaded = this._uploadPixels(
      previous,
      decoded.width,
      decoded.height,
      decoded.rgba16f,
      version,
      decoded.width * 8,
      'rgba16float',
    );
    if (!uploaded) return null;
    const record = {
      ...uploaded,
      format: 'rgba16float',
      version,
    };
    this._environmentRecords.set(texture, record);
    this.stats.environmentUploads++;
    return record;
  }

  inspectEnvironmentTexture(texture) {
    const decoded = decodeEnvironmentTexture(texture);
    if (!decoded) return null;
    let peak = 0;
    let energy = 0;
    for (let index = 0; index < decoded.rgba16f.length; index += 4) {
      const red = halfToFloat(decoded.rgba16f[index]);
      const green = halfToFloat(decoded.rgba16f[index + 1]);
      const blue = halfToFloat(decoded.rgba16f[index + 2]);
      peak = Math.max(peak, red, green, blue);
      energy += red + green + blue;
    }
    return {
      width: decoded.width,
      height: decoded.height,
      format: 'rgba16float',
      peak,
      meanRgb: energy / Math.max(1, decoded.width * decoded.height * 3),
    };
  }

  inspectEnvironmentRows(texture) {
    const decoded = decodeEnvironmentTexture(texture);
    if (!decoded) return null;
    const rowLength = decoded.width * 4;
    const first = Array.from(
      decoded.rgba16f.subarray(0, rowLength),
      halfToFloat,
    );
    const lastStart = (decoded.height - 1) * rowLength;
    const last = Array.from(
      decoded.rgba16f.subarray(lastStart, lastStart + rowLength),
      halfToFloat,
    );
    return { first, last, width: decoded.width, height: decoded.height };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const seen = new Set();
    for (const texture of this._ownedTextures) {
      const handle = Number(texture?.handle) || 0;
      if (handle !== 0 && seen.has(handle)) continue;
      if (handle !== 0) seen.add(handle);
      try {
        this.gpu?.destroy?.(texture);
        this.stats.disposedTextures++;
      } catch {}
    }
    this._ownedTextures.clear();
    this._textureRecords = new WeakMap();
    this._packedRecords = new WeakMap();
    this._environmentRecords = new WeakMap();
    this._loadObservers = new WeakSet();
  }
}

export function getAutomaticMaterialFlags(upload) {
  return Number(upload?.automatic ? upload.flags : 0) >>> 0;
}
