import {
  CASIMIR_TEXTURE_USAGE,
} from '../gpu/index.mjs';
import { getCubeUvReadback } from './environment_texture_cache.mjs';
import { extractMaterialTextures } from './three_dialect_extractor.mjs';

const NORMAL_RGB_ROUGHNESS_A = 2;
const METALLIC_AO_RGBA = 1;
const LEGACY_SRGB_ENCODING = 3001;
const CUBE_UV_REFLECTION_MAPPING = 306;
const COMPRESSED_FORMATS = new Map([
  [33776, { base: 'bc1' }],
  [33777, { base: 'bc1' }],
  [33778, { base: 'bc2' }],
  [33779, { base: 'bc3' }],
  [36283, { base: 'bc4' }],
  [36285, { base: 'bc5' }],
  [36492, { base: 'bc7' }],
  [36493, { base: 'bc7', srgb: true }],
  [36494, { base: 'bc6h', fixed: 'bc6h-sf16' }],
  [36495, { base: 'bc6h', fixed: 'bc6h-uf16' }],
]);
const COMPRESSED_BLOCK_BYTES = Object.freeze({
  bc1: 8,
  bc2: 16,
  bc3: 16,
  bc4: 8,
  bc5: 16,
  bc6h: 16,
  bc7: 16,
});
const DECODED_COMPRESSED_FORMATS = new Set([
  36196,
  37488,
  37489,
  37490,
  37491,
  37492,
  37496,
  37808,
  37809,
  37810,
  37811,
  37812,
  37813,
  37814,
  37815,
  37816,
  37817,
  37818,
  37819,
  37820,
  37821,
]);
const DECODED_COMPRESSED_BLOCK_LAYOUT = new Map([
  [36196, [4, 4, 8]],
  [37488, [4, 4, 8]],
  [37489, [4, 4, 8]],
  [37490, [4, 4, 16]],
  [37491, [4, 4, 16]],
  [37492, [4, 4, 8]],
  [37496, [4, 4, 16]],
  [37808, [4, 4, 16]],
  [37809, [5, 4, 16]],
  [37810, [5, 5, 16]],
  [37811, [6, 5, 16]],
  [37812, [6, 6, 16]],
  [37813, [8, 5, 16]],
  [37814, [8, 6, 16]],
  [37815, [8, 8, 16]],
  [37816, [10, 5, 16]],
  [37817, [10, 6, 16]],
  [37818, [10, 8, 16]],
  [37819, [10, 10, 16]],
  [37820, [12, 10, 16]],
  [37821, [12, 12, 16]],
]);
const KTX2_MAGIC = Object.freeze([
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb,
]);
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

function compressedFormat(texture) {
  const descriptor = COMPRESSED_FORMATS.get(Number(texture?.format));
  if (!descriptor) return '';
  if (descriptor.fixed) return descriptor.fixed;
  const base = descriptor.base;
  if (base === 'bc4' || base === 'bc5' || base === 'bc6h') {
    return base === 'bc6h' ? 'bc6h-uf16' : `${base}-unorm`;
  }
  const srgb = descriptor.srgb === true ||
    String(texture.colorSpace ?? '') === 'srgb' ||
    Number(Object.getOwnPropertyDescriptor(texture, 'encoding')?.value) ===
      LEGACY_SRGB_ENCODING;
  return srgb ? `${base}-unorm-srgb` : `${base}-unorm`;
}

function compressedMips(texture) {
  const image = texture?.image;
  const candidates = Array.isArray(texture?.mipmaps)
    ? texture.mipmaps
    : [image];
  const mips = candidates
    .filter((mip) => mip && mip.data)
    .map((mip, level) => ({
      level,
      data: mip.data,
      width: Math.max(
        1,
        Math.trunc(Number(mip.width) || (Number(image?.width) || 1) >> level),
      ),
      height: Math.max(
        1,
        Math.trunc(Number(mip.height) || (Number(image?.height) || 1) >> level),
      ),
    }));
  if (mips.length || !Array.isArray(image)) return mips;
  const levelCount = Math.min(
    ...image.map((face) =>
      Array.isArray(face?.mipmaps) ? face.mipmaps.length : 0),
  );
  if (!Number.isFinite(levelCount) || levelCount <= 0) return [];
  const cubeMips = [];
  for (let level = 0; level < levelCount; level++) {
    const faces = image.map((face) => mipFaceData(
      face.mipmaps[level]?.data,
      0,
      1,
    ));
    if (faces.some((face) => !face)) return [];
    cubeMips.push({
      level,
      data: faces,
      width: Math.max(
        1,
        Math.trunc(Number(image[0]?.mipmaps[level]?.width) || 1),
      ),
      height: Math.max(
        1,
        Math.trunc(Number(image[0]?.mipmaps[level]?.height) || 1),
      ),
    });
  }
  return cubeMips;
}

function uncompressedCompressedMips(texture) {
  const mips = compressedMips(texture);
  if (mips.length) return mips;
  const image = texture?.image;
  if (Array.isArray(image)) {
    const levelCount = Math.min(
      ...image.map((face) =>
        Array.isArray(face?.mipmaps) ? face.mipmaps.length : 0),
    );
    if (levelCount > 0) {
      const cubeMips = [];
      for (let level = 0; level < levelCount; level++) {
        const faceMips = image.map((face) => face.mipmaps[level]);
        const faces = faceMips.map((mip) => byteView(mip?.data));
        if (faces.some((face) => !face)) return [];
        cubeMips.push({
          level,
          data: faces,
          width: Math.max(
            1,
            Math.trunc(Number(faceMips[0]?.width) || 1),
          ),
          height: Math.max(
            1,
            Math.trunc(Number(faceMips[0]?.height) || 1),
          ),
        });
      }
      return cubeMips;
    }
    const faces = image.map((face) => byteView(face?.data));
    if (faces.length > 0 && faces.every(Boolean)) {
      return [{
        level: 0,
        data: faces,
        width: Math.max(
          1,
          Math.trunc(Number(image[0]?.width) || 1),
        ),
        height: Math.max(
          1,
          Math.trunc(Number(image[0]?.height) || 1),
        ),
      }];
    }
  }
  const bytes = byteView(image?.data);
  if (bytes) {
    return [{
      level: 0,
      data: bytes,
      width: Math.max(1, Math.trunc(Number(image?.width) || 1)),
      height: Math.max(1, Math.trunc(Number(image?.height) || 1)),
    }];
  }
  return [];
}

function mipFaceData(data, face, faceCount) {
  if (!Array.isArray(data) || faceCount <= 1) return data;
  return data[face];
}

function byteView(value) {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return null;
}

function isKtx2Data(value) {
  const bytes = byteView(value);
  if (!bytes || bytes.byteLength < KTX2_MAGIC.length) return false;
  return KTX2_MAGIC.every((byte, index) => bytes[index] === byte);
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

let scratchImageCanvas = null;
let scratchImageContext = null;
let scratchImageWidth = 0;
let scratchImageHeight = 0;

function imageDecodeContext(width, height) {
  if (!scratchImageCanvas) {
    scratchImageCanvas = createCanvas(width, height);
    if (!scratchImageCanvas) return null;
    scratchImageWidth = width;
    scratchImageHeight = height;
    scratchImageContext = scratchImageCanvas.getContext?.('2d', {
      alpha: true,
      willReadFrequently: true,
    }) ?? null;
    return scratchImageContext;
  }
  if (!scratchImageContext) return null;
  if (width > scratchImageWidth || height > scratchImageHeight) {
    scratchImageWidth = Math.max(scratchImageWidth, width);
    scratchImageHeight = Math.max(scratchImageHeight, height);
    scratchImageCanvas.width = scratchImageWidth;
    scratchImageCanvas.height = scratchImageHeight;
  }
  return scratchImageContext;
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
  if (typeof HTMLVideoElement === 'function' &&
      source instanceof HTMLVideoElement) {
    return Number(source.readyState) >= 2 &&
      (Number(source.videoWidth) || Number(source.width) || 0) > 0 &&
      (Number(source.videoHeight) || Number(source.height) || 0) > 0;
  }
  if (typeof VideoFrame === 'function' && source instanceof VideoFrame) {
    return (Number(source.displayWidth) || Number(source.codedWidth) || 0) > 0 &&
      (Number(source.displayHeight) || Number(source.codedHeight) || 0) > 0;
  }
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

function isDrawableImageSource(source) {
  if (!source || typeof source !== 'object') return false;
  const candidates = [
    globalThis.HTMLImageElement,
    globalThis.HTMLCanvasElement,
    globalThis.HTMLVideoElement,
    globalThis.ImageBitmap,
    globalThis.OffscreenCanvas,
    globalThis.SVGImageElement,
    globalThis.VideoFrame,
  ];
  return candidates.some((Constructor) =>
    typeof Constructor === 'function' && source instanceof Constructor);
}

function pixelsFromImageSource(texture) {
  const source = texture?.image ?? texture?.source?.data;
  if (!sourceIsReady(source)) return null;
  if (typeof ImageData === 'function' && source instanceof ImageData) {
    return {
      width: source.width,
      height: source.height,
      rgba: source.data,
    };
  }
  const isCanvas = (
    (typeof HTMLCanvasElement === 'function' &&
      source instanceof HTMLCanvasElement) ||
    (typeof OffscreenCanvas === 'function' &&
      source instanceof OffscreenCanvas)
  );
  if (isCanvas) {
    const directContext = source.getContext?.('2d', {
      alpha: true,
      willReadFrequently: true,
    });
    if (directContext) {
      const width = Math.max(
        0,
        Math.trunc(Number(source.width) || Number(source.videoWidth) || 0),
      );
      const height = Math.max(
        0,
        Math.trunc(Number(source.height) || Number(source.videoHeight) || 0),
      );
      if (width <= 0 || height <= 0) return null;
      const imageData = directContext.getImageData(0, 0, width, height);
      return { width, height, rgba: imageData.data };
    }
  }
  const width = Math.max(
    0,
    Math.trunc(
      Number(source.videoWidth) ||
      Number(source.naturalWidth) ||
      Number(source.displayWidth) ||
      Number(source.codedWidth) ||
      Number(source.width) ||
      0,
    ),
  );
  const height = Math.max(
    0,
    Math.trunc(
      Number(source.videoHeight) ||
      Number(source.naturalHeight) ||
      Number(source.displayHeight) ||
      Number(source.codedHeight) ||
      Number(source.height) ||
      0,
    ),
  );
  if (width <= 0 || height <= 0) return null;
  const context = imageDecodeContext(width, height);
  if (!context) return null;
  context.clearRect(0, 0, scratchImageWidth, scratchImageHeight);
  context.drawImage(source, 0, 0, width, height);
  const imageData = context.getImageData(0, 0, width, height);
  return {
    width,
    height,
    rgba: imageData.data,
  };
}

function decodeTexturePixels(texture, status = null) {
  if (!texture) {
    if (status) status.reason = 'missing-texture';
    return null;
  }
  let decoded = null;
  try {
    decoded = texture.image?.data
      ? pixelsFromDataTextures(texture)
      : pixelsFromImageSource(texture);
  } catch (error) {
    if (status) {
      status.reason = String(error?.name || error?.message || error);
      status.failed = true;
      status.securityError = error?.name === 'SecurityError';
    }
    return null;
  }
  if (!decoded) {
    if (status && !status.reason) {
      status.reason = sourceIsReady(texture.image ?? texture.source?.data)
        ? 'decode-unavailable'
        : 'source-pending';
    }
    return null;
  }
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

function decodeCubeTextureFaces(texture, status = null) {
  if (texture?.isCubeTexture !== true || !Array.isArray(texture.image) ||
      texture.image.length !== 6) {
    if (status) status.reason = 'cube-face-array-unavailable';
    return null;
  }
  const dataFaces = texture.image.map((face) =>
    face?.isDataTexture === true && face.image?.data
      ? decodeEnvironmentTexture(face)
      : null);
  if (dataFaces.every((face) => face?.rgba16f)) {
    const width = dataFaces[0].width;
    const height = dataFaces[0].height;
    if (dataFaces.every((face) =>
      face.width === width && face.height === height)) {
      const texelCount = width * height;
      const rgba16f = new Uint16Array(texelCount * 4 * 6);
      for (let face = 0; face < 6; face++) {
        rgba16f.set(dataFaces[face].rgba16f, face * texelCount * 4);
      }
      return {
        width,
        height,
        rgba16f,
        bytesPerRow: width * 8,
        format: 'rgba16float',
        faceCount: 6,
        cubeXFlip: true,
      };
    }
  }
  const faces = texture.image.map((image, index) => {
    if (!isDrawableImageSource(image)) {
      if (status) {
        status.reason = `cube-face-${index}-not-drawable`;
      }
      return null;
    }
    try {
      return pixelsFromImageSource({ image });
    } catch (error) {
      if (status) {
        status.reason = `cube-face-${index}-decode-${error?.name || 'error'}`;
      }
      return null;
    }
  });
  if (faces.some((face) => !face)) {
    if (status && !status.reason) {
      status.reason = 'cube-face-pixels-unavailable';
    }
    return null;
  }
  const width = faces[0].width;
  const height = faces[0].height;
  if (faces.some((face) => face.width !== width || face.height !== height)) {
    if (status) status.reason = 'cube-face-dimension-mismatch';
    return null;
  }
  const texelCount = width * height;
  const output = new Uint8Array(texelCount * 4 * 6);
  for (let face = 0; face < 6; face++) {
    const source = faces[face];
    const converted = shouldLinearizeColor(texture)
      ? linearizeColor(source)
      : packRgba(source);
    const base = face * texelCount * 4;
    for (let index = 0; index < converted.length; index++) {
      output[base + index] = converted[index];
    }
  }
  return {
    width,
    height,
    bytes: output,
    bytesPerRow: width * 4,
    format: 'rgba8unorm',
    faceCount: 6,
    cubeXFlip: true,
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

function buildCubeEnvironmentMips(decoded) {
  const faceCount = Math.max(1, Math.trunc(Number(decoded.faceCount) || 1));
  const format = String(decoded.format || 'rgba8unorm');
  const halfFloat = format === 'rgba16float';
  const firstMip = halfFloat
    ? {
      width: decoded.width,
      height: decoded.height,
      data: decoded.rgba16f,
    }
    : {
      width: decoded.width,
      height: decoded.height,
      data: decoded.bytes,
    };
  if (faceCount !== 6 || !firstMip.data) return [firstMip];
  const mips = [firstMip];
  while (mips.at(-1).width > 1 || mips.at(-1).height > 1) {
    const source = mips.at(-1);
    const width = Math.max(1, source.width >> 1);
    const height = Math.max(1, source.height >> 1);
    const texelCount = width * height;
    const output = halfFloat
      ? new Uint16Array(texelCount * 4 * faceCount)
      : new Uint8Array(texelCount * 4 * faceCount);
    for (let face = 0; face < faceCount; face++) {
      const sourceFace = face * source.width * source.height * 4;
      const targetFace = face * texelCount * 4;
      for (let y = 0; y < height; y++) {
        const sourceY0 = Math.min(source.height - 1, y * 2);
        const sourceY1 = Math.min(source.height - 1, y * 2 + 1);
        for (let x = 0; x < width; x++) {
          const sourceX0 = Math.min(source.width - 1, x * 2);
          const sourceX1 = Math.min(source.width - 1, x * 2 + 1);
          const target = targetFace + (y * width + x) * 4;
          for (let component = 0; component < 4; component++) {
            const sample = (sampleX, sampleY) => {
              const offset = sourceFace +
                (sampleY * source.width + sampleX) * 4 + component;
              return halfFloat
                ? halfToFloat(source.data[offset])
                : source.data[offset];
            };
            const value = (
              sample(sourceX0, sourceY0) +
              sample(sourceX1, sourceY0) +
              sample(sourceX0, sourceY1) +
              sample(sourceX1, sourceY1)
            ) * 0.25;
            output[target + component] = halfFloat
              ? floatToHalf(value)
              : Math.round(value);
          }
        }
      }
    }
    mips.push({ width, height, data: output });
  }
  return mips;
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
  constructor(gpu, options = {}) {
    this.gpu = gpu;
    this._sourceRenderer = options.sourceRenderer ?? null;
    this._onUnsupportedFeature =
      typeof options.onUnsupportedFeature === 'function'
        ? options.onUnsupportedFeature
        : null;
    this._onTextureReady =
      typeof options.onTextureReady === 'function'
        ? options.onTextureReady
        : null;
    this._onPrebakedRenderTarget =
      typeof options.onPrebakedRenderTarget === 'function'
        ? options.onPrebakedRenderTarget
        : null;
    this._textureReadyListeners = new Set();
    this._textureRecords = new WeakMap();
    this._sourceImageRecords = new WeakMap();
    this._packedRecords = new WeakMap();
    this._environmentRecords = new WeakMap();
    this._negativeRecords = new WeakMap();
    this._compressedRecords = new WeakMap();
    this._cubeUploads = new WeakMap();
    this._rawTranscodes = new WeakMap();
    this._importedWebGpuTextures = new WeakMap();
    this._importedWebGpuHandles = new Set();
    this._pendingTextureStripes = [];
    this._ownedTextures = new Set();
    this._loadObservers = new WeakMap();
    this._reportedFailures = new WeakSet();
    this._taintedSources = new WeakSet();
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
      compressedUploads: 0,
      transcodedUploads: 0,
      cTranscodedUploads: 0,
      negativeCacheHits: 0,
      failedSources: 0,
      taintedSources: 0,
      compressedFormatCounts: Object.create(null),
    };
  }

  get ownedAutoTextureCount() {
    return this._ownedTextures.size;
  }

  addTextureReadyListener(listener) {
    if (typeof listener !== 'function') return () => {};
    this._textureReadyListeners.add(listener);
    return () => this._textureReadyListeners.delete(listener);
  }

  _notifyTextureReady(payload) {
    try {
      this._onTextureReady?.(payload);
    } catch {}
    for (const listener of this._textureReadyListeners) {
      try {
        listener(payload);
      } catch {}
    }
  }

  _watchLoad(texture) {
    if (!texture) return;
    let observed = this._loadObservers.get(texture);
    if (!observed) {
      observed = new Set();
      this._loadObservers.set(texture, observed);
    }
    const roots = [texture.image, texture.source?.data];
    const sources = [];
    for (const root of roots) {
      if (Array.isArray(root)) sources.push(...root);
      else if (root) sources.push(root);
    }
    for (const source of sources) {
      if (!source || typeof source.addEventListener !== 'function') continue;
      if (observed.has(source)) continue;
      observed.add(source);
      const update = (succeeded = true) => {
        this._clearNegative(texture);
        const bump = typeof texture.version === 'number' ? texture.version : 0;
        try {
          texture.version = bump + 1;
        } catch {}
        if (succeeded) {
          this._notifyTextureReady({
            texture,
            source,
            version: bump + 1,
          });
        }
        if (!succeeded) {
          try {
            this._onUnsupportedFeature?.({
              featureKey: 'TextureSourceFailure',
              detail: 'async texture image load failed',
              textureUuid: String(texture.uuid || ''),
              textureVersion: bump + 1,
            });
          } catch {}
        }
      };
      source.addEventListener('load', () => update(true), { once: true });
      source.addEventListener(
        'decode',
        () => update(true),
        { once: true },
      );
      source.addEventListener(
        'error',
        () => update(false),
        { once: true },
      );
      if (source.complete === true &&
          (Number(source.naturalWidth) || Number(source.width) || 0) > 0) {
        update(true);
      }
    }
  }

  _negative(texture, version) {
    const record = this._negativeRecords.get(texture);
    return record?.version === version ? record : null;
  }

  _markNegative(texture, version, status, reason) {
    const previous = this._negativeRecords.get(texture);
    if (previous?.status === 'pending' && status !== 'pending') {
      this.stats.pendingSources = Math.max(
        0,
        this.stats.pendingSources - 1,
      );
    }
    this._negativeRecords.set(texture, {
      version,
      status,
      reason: String(reason || status),
    });
    this.stats.lastNegativeReason = String(reason || status);
    if (status === 'failed') this.stats.failedSources++;
    else if (previous?.status !== 'pending') {
      this.stats.pendingSources++;
    }
    if (status === 'failed' && texture &&
        !this._reportedFailures.has(texture)) {
      this._reportedFailures.add(texture);
      try {
        this._onUnsupportedFeature?.({
          featureKey: 'TextureUploadFailure',
          detail: String(reason || 'texture-upload-failed'),
          textureUuid: String(texture.uuid || ''),
          textureVersion: version,
        });
      } catch {}
    }
  }

  _clearNegative(texture) {
    const previous = this._negativeRecords.get(texture);
    if (previous?.status === 'pending') {
      this.stats.pendingSources = Math.max(
        0,
        this.stats.pendingSources - 1,
      );
    }
    this._negativeRecords.delete(texture);
  }

  _transcoded(texture) {
    if (!texture || this._disposed ||
        typeof this.gpu?.transcodeAndUploadCompressedTexture !== 'function') {
      return null;
    }
    const source = texture.image?.data ?? texture.source?.data?.data;
    if (!isKtx2Data(source)) return null;
    const version = `ktx2:${textureVersion(texture)}`;
    let record = this._rawTranscodes.get(texture);
    if (record?.version !== version) {
      const resource =
        this.gpu.transcodeAndUploadCompressedTexture(source);
      if (!resource?.handle) {
        this._markNegative(
          texture,
          version,
          'failed',
          'native-compressed-transcoder-rejected',
        );
        return null;
      }
      record = {
        version,
        resource,
        width: 0,
        height: 0,
        mipLevels: 0,
        arrayLayers: 1,
        format: '',
        isCube: false,
      };
      this._rawTranscodes.set(texture, record);
    }
    if (record.gpuTexture) return record;
    const state = this.gpu.getCompressedTextureState(record.resource);
    if (state?.ready === true) {
      const uploaded = {
        ...record,
        gpuTexture: record.resource,
        srv: Number(
          this.gpu.getDescriptorIndex(record.resource, 'srv'),
        ) >>> 0,
        width: Number(state.width) || 0,
        height: Number(state.height) || 0,
        mipLevels: Number(state.mipLevels) || 1,
        arrayLayers: Number(state.arrayLayers) || 1,
        format: String(state.format || ''),
        isCube: state.isCube === true,
      };
      this._rawTranscodes.set(texture, uploaded);
      this._clearNegative(texture);
      this.stats.uploads++;
      this.stats.compressedUploads++;
      this.stats.transcodedUploads++;
      this.stats.cTranscodedUploads++;
      return uploaded;
    }
    if (state?.failed === true) {
      this._markNegative(
        texture,
        version,
        'failed',
        String(state.error || 'native-compressed-transcode-failed'),
      );
      return null;
    }
    this._markNegative(
      texture,
      version,
      'pending',
      'native-compressed-transcode-pending',
    );
    return null;
  }

  _decodedCompressed(texture) {
    if (!texture || this._disposed ||
        typeof this.gpu?.decodeAndUploadCompressedTexture !== 'function') {
      return null;
    }
    const sourceFormat = Number(texture.format) || 0;
    if (!DECODED_COMPRESSED_FORMATS.has(sourceFormat)) return null;
    const mips = compressedMips(texture);
    if (!mips.length) {
      this._markNegative(
        texture,
        textureVersion(texture),
        'pending',
        'compressed-mips-unavailable',
      );
      return null;
    }
    const faceCount = texture.isCubeTexture === true
      ? 6
      : Math.max(
        1,
        Math.trunc(
          Number(texture.image?.depth) ||
          (Array.isArray(texture.image) ? texture.image.length : 1),
        ),
      );
    const version =
      `decoded:${textureVersion(texture)}:${sourceFormat}:${faceCount}`;
    let record = this._rawTranscodes.get(texture);
    if (record?.version !== version) {
      const levels = [];
      const blockLayout = DECODED_COMPRESSED_BLOCK_LAYOUT.get(sourceFormat);
      const arrayTexture = texture.isArrayTexture === true;
      for (const mip of mips) {
        for (let face = 0; face < faceCount; face++) {
          let sourceData = mipFaceData(mip.data, face, faceCount);
          if (arrayTexture && blockLayout &&
              !Array.isArray(mip.data) && faceCount > 1) {
            const [blockWidth, blockHeight, blockBytes] = blockLayout;
            const layerBytes =
              Math.ceil(mip.width / blockWidth) *
              Math.ceil(mip.height / blockHeight) *
              blockBytes;
            const bytes = byteView(mip.data);
            sourceData = bytes?.subarray(
              face * layerBytes,
              (face + 1) * layerBytes,
            );
          }
          const data = byteView(sourceData);
          if (!data) continue;
          levels.push({
            mipLevel: mip.level,
            arrayLayer: face,
            width: mip.width,
            height: mip.height,
            data,
          });
        }
      }
      if (!levels.length) {
        this._markNegative(
          texture,
          version,
          'failed',
          'compressed-block-levels-unavailable',
        );
        return null;
      }
      const resource = this.gpu.decodeAndUploadCompressedTexture({
        sourceFormat,
        width: Math.max(1, Math.trunc(Number(texture.image?.width) || mips[0].width)),
        height: Math.max(1, Math.trunc(Number(texture.image?.height) || mips[0].height)),
        mipLevels: mips.length,
        arrayLayers: faceCount,
        isCube: texture.isCubeTexture === true,
        srgb: String(texture.colorSpace ?? '') === 'srgb' ||
          Number(Object.getOwnPropertyDescriptor(texture, 'encoding')?.value) ===
            LEGACY_SRGB_ENCODING,
        levels,
      });
      if (!resource?.handle) {
        this._markNegative(
          texture,
          version,
          'failed',
          'native-compressed-block-decoder-rejected',
        );
        return null;
      }
      record = {
        version,
        resource,
        width: 0,
        height: 0,
        mipLevels: 0,
        arrayLayers: 1,
        format: '',
        isCube: false,
      };
      this._rawTranscodes.set(texture, record);
    }
    if (record.gpuTexture) return record;
    const state = this.gpu.getCompressedTextureState(record.resource);
    if (state?.ready === true) {
      const uploaded = {
        ...record,
        gpuTexture: record.resource,
        srv: Number(
          this.gpu.getDescriptorIndex(record.resource, 'srv'),
        ) >>> 0,
        width: Number(state.width) || 0,
        height: Number(state.height) || 0,
        mipLevels: Number(state.mipLevels) || 1,
        arrayLayers: Number(state.arrayLayers) || 1,
        format: String(state.format || 'rgba8unorm'),
        isCube: state.isCube === true,
      };
      this._rawTranscodes.set(texture, uploaded);
      this._clearNegative(texture);
      this.stats.uploads++;
      this.stats.compressedUploads++;
      this.stats.transcodedUploads++;
      this.stats.cTranscodedUploads++;
      return uploaded;
    }
    if (state?.failed === true) {
      this._markNegative(
        texture,
        version,
        'failed',
        String(state.error || 'native-compressed-block-decode-failed'),
      );
      return null;
    }
    this._markNegative(
      texture,
      version,
      'pending',
      'native-compressed-block-decode-pending',
    );
    return null;
  }

  _uncompressedCompressedTexture(texture, version) {
    const mips = uncompressedCompressedMips(texture);
    if (!mips.length) {
      this._markNegative(
        texture,
        version,
        'pending',
        'rgba-compressed-mips-unavailable',
      );
      return null;
    }
    const previous = this._compressedRecords.get(texture);
    if (previous?.version === version && previous.gpuTexture) {
      this.stats.cacheHits++;
      return previous;
    }
    const negative = this._negative(texture, version);
    if (negative) {
      this.stats.negativeCacheHits++;
      return null;
    }
    const format = shouldLinearizeColor(texture)
      ? 'rgba8unorm-srgb'
      : 'rgba8unorm';
    const faceCount = texture.isCubeTexture === true
      ? 6
      : Math.max(
        1,
        Math.trunc(
          Number(texture.image?.depth) ||
          (Array.isArray(texture.image) ? texture.image.length : 1),
        ),
      );
    const base = mips[0];
    this.stats.lastCompressedFormat = format;
    const gpuTexture = this.gpu.createTexture({
      width: base.width,
      height: base.height,
      format,
      mipLevels: mips.length,
      arrayLayers: faceCount,
      isCube: faceCount === 6,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!gpuTexture?.handle) {
      this._markNegative(
        texture,
        version,
        'failed',
        `rgba-compressed-texture-allocation-failed:${format}`,
      );
      this.stats.failedUploads++;
      return null;
    }
    for (const mip of mips) {
      for (let face = 0; face < faceCount; face++) {
        const bytes = byteView(mipFaceData(mip.data, face, faceCount));
        if (!bytes) {
          this.gpu.destroy?.(gpuTexture);
          this._markNegative(
            texture,
            version,
            'failed',
            `rgba-compressed-face-${face}-data-unavailable`,
          );
          return null;
        }
        const written = this.gpu.writeTexture(
          gpuTexture,
          {
            width: mip.width,
            height: mip.height,
            bytesPerRow: mip.width * 4,
            mipLevel: mip.level,
            arrayLayer: face,
          },
          bytes,
        );
        if (!written) {
          this.gpu.destroy?.(gpuTexture);
          this._markNegative(
            texture,
            version,
            'failed',
            `rgba-compressed-mip-${mip.level}-face-${face}-upload-failed`,
          );
          this.stats.failedUploads++;
          return null;
        }
      }
    }
    this._clearNegative(texture);
    this._ownedTextures.add(gpuTexture);
    if (previous?.gpuTexture) {
      this.gpu.destroy?.(previous.gpuTexture);
      this._ownedTextures.delete(previous.gpuTexture);
      this.stats.replacedTextures++;
    }
    const record = {
      gpuTexture,
      srv: Number(this.gpu.getDescriptorIndex(gpuTexture, 'srv')) >>> 0,
      width: base.width,
      height: base.height,
      mipLevels: mips.length,
      arrayLayers: faceCount,
      isCube: faceCount === 6,
      format,
      version,
    };
    this._compressedRecords.set(texture, record);
    this.stats.uploads++;
    return record;
  }

  _compressed(texture) {
    if (!texture || this._disposed ||
        !(texture.isCompressedTexture === true ||
          COMPRESSED_FORMATS.has(Number(texture.format)))) {
      return null;
    }
    this._watchLoad(texture);
    if (Number(texture.format) === 1023 &&
        Number(texture.type) === 1009) {
      return this._uncompressedCompressedTexture(
        texture,
        `rgba-compressed:${textureVersion(texture)}:${texture.colorSpace || ''}`,
      );
    }
    const format = compressedFormat(texture);
    if (!format) {
      if (DECODED_COMPRESSED_FORMATS.has(Number(texture.format))) {
        return this._decodedCompressed(texture);
      }
      this._markNegative(
        texture,
        textureVersion(texture),
        'failed',
        `unsupported-compressed-format-${Number(texture.format) || 0}`,
      );
      return null;
    }
    const mips = compressedMips(texture);
    if (!mips.length) {
      this._markNegative(
        texture,
        textureVersion(texture),
        'pending',
        'compressed-mips-unavailable',
      );
      return null;
    }
    const version = `compressed:${textureVersion(texture)}:${format}`;
    const previous = this._compressedRecords.get(texture);
    if (previous?.version === version && previous.gpuTexture) {
      this.stats.cacheHits++;
      return previous;
    }
    const negative = this._negative(texture, version);
    if (negative) {
      this.stats.negativeCacheHits++;
      return null;
    }
    const faceCount = texture.isCubeTexture === true
      ? 6
      : Math.max(
        1,
        Math.trunc(
          Number(texture.image?.depth) ||
          (Array.isArray(texture.image) ? texture.image.length : 1),
        ),
      );
    const base = mips[0];
    this.stats.lastCompressedFormat =
      `${typeof format}:${String(format)}`;
    const gpuTexture = this.gpu.createTexture({
      width: base.width,
      height: base.height,
      format,
      mipLevels: mips.length,
      arrayLayers: faceCount,
      usage:
        CASIMIR_TEXTURE_USAGE.SAMPLED |
        CASIMIR_TEXTURE_USAGE.COPY_DST,
    });
    if (!gpuTexture?.handle) {
      this._markNegative(
        texture,
        version,
        'failed',
        `compressed-texture-allocation-failed:${String(format)}:${typeof format}:native-${Number(texture.format)}`,
      );
      this.stats.failedUploads++;
      return null;
    }
    const blockBytes = COMPRESSED_BLOCK_BYTES[format.split('-')[0]];
    for (const mip of mips) {
      const bytesPerRow =
        Math.max(1, Math.ceil(mip.width / 4)) * blockBytes;
      for (let face = 0; face < faceCount; face++) {
        const faceData = byteView(mipFaceData(mip.data, face, faceCount));
        if (!faceData) {
          this.gpu.destroy?.(gpuTexture);
          this._markNegative(
            texture,
            version,
            'failed',
            `compressed-face-${face}-data-unavailable`,
          );
          return null;
        }
        const written = this.gpu.writeTexture(
          gpuTexture,
          {
            width: mip.width,
            height: mip.height,
            bytesPerRow,
            mipLevel: mip.level,
            arrayLayer: face,
          },
          faceData,
        );
        if (!written) {
          this.gpu.destroy?.(gpuTexture);
          this._markNegative(
            texture,
            version,
            'failed',
            `compressed-mip-${mip.level}-face-${face}-upload-failed`,
          );
          this.stats.failedUploads++;
          return null;
        }
      }
    }
    this._clearNegative(texture);
    this._ownedTextures.add(gpuTexture);
    this.stats.uploads++;
    this.stats.compressedUploads++;
    this.stats.compressedFormatCounts[format] =
      (this.stats.compressedFormatCounts[format] || 0) + 1;
    if (previous?.gpuTexture) {
      this.gpu.destroy?.(previous.gpuTexture);
      this._ownedTextures.delete(previous.gpuTexture);
      this.stats.replacedTextures++;
    }
    const record = {
      gpuTexture,
      srv: Number(this.gpu.getDescriptorIndex(gpuTexture, 'srv')) >>> 0,
      width: base.width,
      height: base.height,
      mipLevels: mips.length,
      arrayLayers: faceCount,
      format,
      isCube: faceCount === 6,
      version,
    };
    this._compressedRecords.set(texture, record);
    return record;
  }

  _uploadCubePixels(texture, previous, decoded, version) {
    let state = this._cubeUploads.get(texture);
    if (!state || state.version !== version) {
      const mips = buildCubeEnvironmentMips(decoded);
      const sameDimensions = previous?.gpuTexture &&
        previous.width === decoded.width &&
        previous.height === decoded.height &&
        previous.arrayLayers === decoded.faceCount &&
        previous.mipLevels === mips.length;
      const target = sameDimensions
        ? previous.gpuTexture
        : this.gpu.createTexture({
          width: decoded.width,
          height: decoded.height,
          format: decoded.format,
          mipLevels: mips.length,
          arrayLayers: decoded.faceCount,
          isCube: decoded.faceCount === 6,
          usage:
            CASIMIR_TEXTURE_USAGE.SAMPLED |
            CASIMIR_TEXTURE_USAGE.COPY_DST,
        });
      if (!target?.handle) {
        this.stats.failedUploads++;
        return {
          failed: true,
          reason: 'cube-environment-texture-allocation-failed',
        };
      }
      state = {
        version,
        decoded,
        target,
        sameDimensions,
        previous,
        mips,
        writeCursor: 0,
      };
      this._cubeUploads.set(texture, state);
    }
    const target = state.target;
    const faceCount = decoded.faceCount;
    const totalWrites = state.mips.length * faceCount;
    const writeLimit = Math.min(
      totalWrites,
      state.writeCursor + 2,
    );
    for (; state.writeCursor < writeLimit; state.writeCursor++) {
      const mipLevel = Math.floor(state.writeCursor / faceCount);
      const face = state.writeCursor % faceCount;
      const mip = state.mips[mipLevel];
      const faceBytes = mip.width * mip.height *
        (decoded.format === 'rgba16float' ? 8 : 4);
      const bytes = new Uint8Array(
        mip.data.buffer,
        mip.data.byteOffset + face * faceBytes,
        faceBytes,
      );
      const uploaded = this.gpu.writeTexture(
        target,
        {
          width: mip.width,
          height: mip.height,
          bytesPerRow: mip.width *
            (decoded.format === 'rgba16float' ? 8 : 4),
          mipLevel,
          arrayLayer: face,
        },
        bytes,
      );
      if (!uploaded) {
        if (!state.sameDimensions) this.gpu.destroy?.(target);
        this._cubeUploads.delete(texture);
        this.stats.failedUploads++;
        return {
          failed: true,
          reason: `cube-environment-face-${face}-upload-failed`,
        };
      }
    }
    if (state.writeCursor < totalWrites) return null;
    if (!state.sameDimensions) {
      this._ownedTextures.add(target);
      if (state.previous?.gpuTexture) {
        this.gpu.destroy?.(state.previous.gpuTexture);
        this._ownedTextures.delete(state.previous.gpuTexture);
        this.stats.replacedTextures++;
      }
    }
    this._cubeUploads.delete(texture);
    this.stats.uploads++;
    return {
      gpuTexture: target,
      srv: Number(this.gpu.getDescriptorIndex(target, 'srv')) >>> 0,
      width: decoded.width,
      height: decoded.height,
      mipLevels: state.mips.length,
      arrayLayers: decoded.faceCount,
      format: decoded.format,
      isCube: true,
      cubeXFlip: decoded.cubeXFlip === true,
      version,
    };
  }

  flushPendingUploads(maxBytes = 8 * 1024 * 1024) {
    if (this._disposed || this._pendingTextureStripes.length === 0) return true;
    const stripeBytesLimit = 1024 * 1024;
    let uploadedBytes = 0;
    let completedAny = false;
    while (this._pendingTextureStripes.length > 0 &&
           uploadedBytes < maxBytes) {
      const job = this._pendingTextureStripes[0];
      if (!job.texture?.handle || job.originY >= job.height) {
        this._pendingTextureStripes.shift();
        continue;
      }
      const remainingRows = job.height - job.originY;
      const rowsPerStripe = Math.max(
        1,
        Math.min(
          remainingRows,
          Math.floor(Math.min(stripeBytesLimit, maxBytes - uploadedBytes) /
            Math.max(1, job.bytesPerRow)),
        ),
      );
      const byteOffset = job.originY * job.bytesPerRow;
      const byteLength = rowsPerStripe * job.bytesPerRow;
      const slice = job.bytes.subarray(byteOffset, byteOffset + byteLength);
      const ok = this.gpu.writeTexture(
        job.texture,
        {
          originX: 0,
          originY: job.originY,
          width: job.width,
          height: rowsPerStripe,
          bytesPerRow: job.bytesPerRow,
        },
        slice,
      );
      if (!ok) break;
      job.originY += rowsPerStripe;
      uploadedBytes += byteLength;
      if (job.originY >= job.height) {
        this._pendingTextureStripes.shift();
        completedAny = true;
      }
    }
    if (completedAny) {
      this._notifyTextureReady({ streamed: true });
    }
    return this._pendingTextureStripes.length === 0;
  }

  _writeTextureData(texture, width, height, bytes, bytesPerRow) {
    const rawBytes = bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (rawBytes.byteLength <= 1024 * 1024) {
      const ok = this.gpu.writeTexture(
        texture,
        { width, height, bytesPerRow },
        rawBytes,
      );
      if (ok) return true;
    }
    this._pendingTextureStripes = this._pendingTextureStripes.filter(
      (job) => job.texture !== texture,
    );
    this._pendingTextureStripes.push({
      texture,
      width,
      height,
      bytesPerRow,
      bytes: rawBytes,
      originY: 0,
    });
    this.flushPendingUploads(2 * 1024 * 1024);
    return true;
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
    const uploaded = this._writeTextureData(
      texture,
      width,
      height,
      bytes,
      bytesPerRow,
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
      const updated = this._writeTextureData(
        previous.gpuTexture,
        width,
        height,
        bytes,
        bytesPerRow,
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
      this._pendingTextureStripes = this._pendingTextureStripes.filter(
        (job) => job.texture !== previous.gpuTexture,
      );
      this.gpu.destroy?.(previous.gpuTexture);
      this._ownedTextures.delete(previous.gpuTexture);
      this.stats.replacedTextures++;
    }
    return { ...uploaded, version };
  }

  _rgba(texture, colorTexture = false) {
    if (!texture || this._disposed) return null;
    if (texture.isCasimirVideoTexture === true) {
      const resource = texture.ensureGpu(this.gpu);
      if (!resource) return null;
      return {
        gpuTexture: resource,
        srv: Number(
          this.gpu.getDescriptorIndex(resource, 'srv'),
        ) >>> 0,
        width: Math.max(1, Math.trunc(Number(texture.width) || 1)),
        height: Math.max(1, Math.trunc(Number(texture.height) || 1)),
        version: `native-video:${Number(texture.version) || 0}`,
        external: true,
        videoTexture: true,
      };
    }
    const owner = texture.__casimirOwnerRenderTarget;
    if (owner && this._onPrebakedRenderTarget) {
      const baked = Math.max(
        0,
        Math.trunc(Number(owner.__casimirWebGlBakedVersion) || 0),
      );
      const rendered = Math.max(
        0,
        Math.trunc(Number(owner.__casimirD3d12RenderedVersion) || 0),
      );
      const seeded = Math.max(
        0,
        Math.trunc(Number(owner.__casimirSeededWebGlVersion) || 0),
      );
      if (baked > 0 &&
          (!texture.__casimirExternalColor ||
           (baked > rendered && seeded !== baked))) {
        try {
          this._onPrebakedRenderTarget(texture, owner);
          if (Number(owner.__casimirSeededWebGlVersion) === baked &&
              seeded !== baked) {
            this._notifyTextureReady({ prebakedRenderTarget: true });
          }
        } catch {}
      }
    }
    const external = texture.__casimirExternalColor;
    if (external && (Number(external.srv) >>> 0) !== 0) {
      return {
        gpuTexture: external.gpuTexture ?? null,
        srv: Number(external.srv) >>> 0,
        width: Math.max(1, Math.trunc(Number(external.width) || 1)),
        height: Math.max(1, Math.trunc(Number(external.height) || 1)),
        version: `external-color:${String(external.version || '')}`,
        external: true,
      };
    }
    if (this._sourceRenderer?.backend?.isWebGPUBackend === true &&
        typeof this.gpu?.importWebGPUTexture === 'function' &&
        (texture.isRenderTargetTexture === true ||
         texture.isStorageTexture === true ||
         texture.isDepthTexture === true ||
         texture.isFramebufferTexture === true ||
         (!texture.image && !texture.source?.data &&
          !texture.mipmaps?.length))) {
      let backendTex = null;
      try {
        backendTex =
          this._sourceRenderer.backend.get?.(texture)?.texture ?? null;
      } catch {}
      if (backendTex) {
        let cached = this._importedWebGpuTextures.get(texture);
        if (!cached || cached.backendTex !== backendTex) {
          if (cached) {
            this._importedWebGpuHandles.delete(cached.handle);
            this.gpu.destroy?.(cached.handle);
          }
          const resource = this.gpu.importWebGPUTexture(backendTex);
          const srv = resource
            ? Number(this.gpu.getDescriptorIndex(resource, 'srv')) >>> 0
            : 0;
          if (!resource || !srv) {
            if (resource) this.gpu.destroy?.(resource);
            this._importedWebGpuTextures.delete(texture);
            return null;
          }
          const handle = Number(resource);
          cached = { backendTex, resource, handle, srv };
          this._importedWebGpuTextures.set(texture, cached);
          this._importedWebGpuHandles.add(handle);
        }
        return {
          gpuTexture: cached.resource,
          srv: cached.srv,
          width: Math.max(1, Number(backendTex.width) || 1),
          height: Math.max(1, Number(backendTex.height) || 1),
          version: `webgpu-import:${cached.handle}`,
          external: true,
        };
      }
    }
    if (isKtx2Data(texture.image?.data ?? texture.source?.data?.data) &&
        (!texture.isCompressedTexture ||
         !COMPRESSED_FORMATS.has(Number(texture.format)))) {
      return this._transcoded(texture);
    }
    const compressed = this._compressed(texture);
    if (compressed) return compressed;
    if (texture.isCompressedTexture === true) return null;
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
    const sharedImage = texture.source?.data ?? texture.image ?? null;
    const dynamicMedia = texture.isCanvasTexture === true ||
      texture.isVideoTexture === true ||
      (typeof HTMLCanvasElement === 'function' &&
        sharedImage instanceof HTMLCanvasElement) ||
      (typeof OffscreenCanvas === 'function' &&
        sharedImage instanceof OffscreenCanvas) ||
      (typeof HTMLVideoElement === 'function' &&
        sharedImage instanceof HTMLVideoElement) ||
      (typeof VideoFrame === 'function' && sharedImage instanceof VideoFrame);
    const sharedKey = !dynamicMedia &&
      sharedImage && typeof sharedImage === 'object'
      ? `${key}:${texture.flipY === true ? 1 : 0}:${Number(texture.source?.version) || 0}`
      : '';
    if (sharedKey) {
      const sharedMap = this._sourceImageRecords.get(sharedImage);
      const sharedRecord = sharedMap?.get(sharedKey);
      if (sharedRecord?.gpuTexture) {
        const aliased = { ...sharedRecord, version };
        records.set(key, aliased);
        this.stats.cacheHits++;
        return aliased;
      }
    }
    const negative = this._negative(texture, version);
    if (negative && negative.reason !== 'cube-upload-progress') {
      this.stats.negativeCacheHits++;
      return null;
    }
    const decodeStatus = {};
    const pixels = decodeTexturePixels(texture, decodeStatus);
    if (!pixels) {
      if (decodeStatus.securityError && !this._taintedSources.has(texture)) {
        this._taintedSources.add(texture);
        this.stats.taintedSources++;
        try {
          this._onUnsupportedFeature?.({
            featureKey: 'TaintedDynamicMedia',
            detail: 'cross-origin dynamic media cannot be read back safely',
            textureUuid: String(texture.uuid || ''),
            textureVersion: version,
          });
        } catch {}
      }
      this._markNegative(
        texture,
        version,
        decodeStatus.failed ? 'failed' : 'pending',
        decodeStatus.reason,
      );
      return null;
    }
    this._clearNegative(texture);
    const bytes = linearize ? linearizeColor(pixels) : packRgba(pixels);
    const uploaded = this._uploadPixels(
      record,
      pixels.width,
      pixels.height,
      bytes,
      version,
    );
    if (!uploaded) {
      this._markNegative(
        texture,
        version,
        'failed',
        'texture-upload-failed',
      );
      return null;
    }
    records.set(key, uploaded);
    if (sharedKey) {
      let sharedMap = this._sourceImageRecords.get(sharedImage);
      if (!sharedMap) {
        sharedMap = new Map();
        this._sourceImageRecords.set(sharedImage, sharedMap);
      }
      sharedMap.set(sharedKey, uploaded);
    }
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
    const negativeKey = `${versions}:${key}`;
    const negativeRoot = primary ?? secondary;
    const negative = this._negative(negativeRoot, negativeKey);
    if (negative) {
      this.stats.negativeCacheHits++;
      return null;
    }
    const primaryStatus = {};
    const secondaryStatus = {};
    const primaryPixels = decodeTexturePixels(primary, primaryStatus);
    const secondaryPixels = decodeTexturePixels(secondary, secondaryStatus);
    if (!primaryPixels && !secondaryPixels) {
      const failed = primaryStatus.failed || secondaryStatus.failed;
      this._markNegative(
        negativeRoot,
        negativeKey,
        failed ? 'failed' : 'pending',
        primaryStatus.reason || secondaryStatus.reason ||
          'packed-texture-sources-unavailable',
      );
      return null;
    }
    this._clearNegative(negativeRoot);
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
    if (!uploaded) {
      this._markNegative(
        negativeRoot,
        negativeKey,
        'failed',
        'packed-texture-upload-failed',
      );
      return null;
    }
    const record = { ...uploaded, secondary };
    records.set(key, record);
    return record;
  }

  _normalRoughness(normalMap, roughnessMap) {
    if (normalMap && !roughnessMap) {
      const direct = this._compressed(normalMap);
      if (direct) {
        return {
          ...direct,
          normalMode: direct.format.startsWith('bc5') ? 0xc0 : 0x40,
        };
      }
    }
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

    const dialectTextures = extractMaterialTextures(material);
    const family = String(material?.type || '');
    const matcap = material?.isMeshMatcapMaterial === true ||
      material?.isMeshMatcapNodeMaterial === true ||
      family.includes('MeshMatcap');
    const toon = material?.isMeshToonMaterial === true ||
      material?.isMeshToonNodeMaterial === true ||
      family.includes('MeshToon');
    const base = this._rgba(
      matcap ? dialectTextures.matcap ?? dialectTextures.map
        : dialectTextures.map,
      true,
    );
    const emissive = this._rgba(
      toon && !dialectTextures.emissiveMap
        ? dialectTextures.gradientMap
        : dialectTextures.emissiveMap,
      true,
    );
    const normal = this._normalRoughness(
      dialectTextures.normalMap,
      dialectTextures.roughnessMap,
    );
    const metallic = this._metallicAo(
      dialectTextures.metalnessMap,
      dialectTextures.aoMap,
    );
    let flags = 0;
    if (base) flags |= 1 << 10;
    if (emissive) flags |= 1 << 11;
    if (normal) {
      flags |= (Number(normal.normalMode) ||
        (NORMAL_RGB_ROUGHNESS_A << 6));
    }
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
    const external = texture.__casimirExternalEnvironment;
    if (external && (Number(external.srv) >>> 0) !== 0) {
      this._clearNegative(texture);
      if (external.uploadReported !== true) {
        external.uploadReported = true;
        this.stats.environmentUploads++;
        this.stats.externalEnvironmentImports =
          (this.stats.externalEnvironmentImports || 0) + 1;
      }
      return {
        gpuTexture: external.gpuTexture ?? null,
        srv: Number(external.srv) >>> 0,
        width: Math.max(1, Math.trunc(Number(external.width) || 1)),
        height: Math.max(1, Math.trunc(Number(external.height) || 1)),
        mipLevels: Math.max(1, Math.trunc(Number(external.mipLevels) || 1)),
        arrayLayers: Math.max(1, Math.trunc(Number(external.arrayLayers) || 1)),
        isCube: external.isCube === true,
        cubeXFlip: external.cubeXFlip === true,
        isDynamicCubeCamera: external.isDynamicCubeCamera === true,
        pmremTableSrv: Number(external.pmremTableSrv) >>> 0,
        materialMipTableSrv: Number(external.materialMipTableSrv) >>> 0,
        pmremFlags: Number(external.pmremFlags) >>> 0,
        pmremVersion: Number(external.pmremVersion) >>> 0,
        external: true,
        environment: true,
        version: `external:${String(external.version || '')}`,
      };
    }
    this._watchLoad(texture);
    if (isKtx2Data(texture.image?.data ?? texture.source?.data?.data) &&
        (!texture.isCompressedTexture ||
         !COMPRESSED_FORMATS.has(Number(texture.format)))) {
      return this._transcoded(texture);
    }
    const uploadsBefore = this.stats.uploads;
    const compressed = this._compressed(texture);
    if (compressed) {
      if (this.stats.uploads > uploadsBefore) {
        this.stats.environmentUploads++;
      }
      return { ...compressed, environment: true };
    }
    if (texture.isCompressedTexture === true) return null;
    const previous = this._environmentRecords.get(texture);
    const version = `environment:${textureVersion(texture)}`;
    if (previous?.version === version && previous.gpuTexture) {
      this.stats.cacheHits++;
      return previous;
    }
    const negative = this._negative(texture, version);
    if (negative && negative.reason !== 'cube-upload-progress') {
      this.stats.negativeCacheHits++;
      return null;
    }
    const cubeStatus = {};
    const decodedFaces = decodeCubeTextureFaces(texture, cubeStatus);
    if (decodedFaces) {
      const uploaded = this._uploadCubePixels(
        texture,
        previous,
        decodedFaces,
        version,
      );
      if (!uploaded) {
        const failure = uploaded?.failed === true;
        this._markNegative(
          texture,
          version,
          failure ? 'failed' : 'pending',
          failure
            ? String(uploaded.reason || 'cube-environment-upload-failed')
            : 'cube-upload-progress',
        );
        return null;
      }
      this._clearNegative(texture);
      this._environmentRecords.set(texture, uploaded);
      this.stats.environmentUploads++;
      return uploaded;
    }
    const decodeStatus = {};
    const decoded = decodeEnvironmentTexture(texture);
    if (!decoded) {
      this._markNegative(
        texture,
        version,
        decodeStatus.failed ? 'failed' : 'pending',
        decodeStatus.reason ||
          cubeStatus.reason ||
          'environment-decode-unavailable',
      );
      return null;
    }
    this._clearNegative(texture);
    const uploaded = this._uploadPixels(
      previous,
      decoded.width,
      decoded.height,
      decoded.rgba16f,
      version,
      decoded.width * 8,
      'rgba16float',
    );
    if (!uploaded) {
      this._markNegative(
        texture,
        version,
        'failed',
        'environment-texture-upload-failed',
      );
      return null;
    }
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
    for (const handle of this._importedWebGpuHandles) {
      try {
        this.gpu?.destroy?.(handle);
      } catch {}
    }
    this._importedWebGpuHandles.clear();
    this._importedWebGpuTextures = new WeakMap();
    this._pendingTextureStripes = [];
    this._textureRecords = new WeakMap();
    this._sourceImageRecords = new WeakMap();
    this._packedRecords = new WeakMap();
    this._environmentRecords = new WeakMap();
    this._loadObservers = new WeakSet();
  }
}

export function getAutomaticMaterialFlags(upload) {
  return Number(upload?.automatic ? upload.flags : 0) >>> 0;
}
