// Zero-dependency PNG validation and nearest-neighbor preview downsampling.

import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

function paeth(left, above, upperLeft) {
  const prediction = left + above - upperLeft;
  const leftDistance = Math.abs(prediction - left);
  const aboveDistance = Math.abs(prediction - above);
  const upperLeftDistance = Math.abs(prediction - upperLeft);
  if (leftDistance <= aboveDistance && leftDistance <= upperLeftDistance) {
    return left;
  }
  return aboveDistance <= upperLeftDistance ? above : upperLeft;
}

function parseChunks(pngBuffer) {
  if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length < 33 ||
      !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG data');
  }
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBuffer.length) {
      throw new Error(`Truncated PNG ${type} chunk`);
    }
    chunks.push({
      type,
      data: pngBuffer.subarray(dataStart, dataEnd),
    });
    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }
  return chunks;
}

export function readPngInfo(pngBuffer) {
  if (!Buffer.isBuffer(pngBuffer) || pngBuffer.length < 33 ||
      !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature');
  }
  if (pngBuffer.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('PNG is missing IHDR');
  }
  return {
    width: pngBuffer.readUInt32BE(16),
    height: pngBuffer.readUInt32BE(20),
    bitDepth: pngBuffer[24],
    colorType: pngBuffer[25],
    interlace: pngBuffer[28],
  };
}

function decodePngRgb(pngBuffer) {
  const info = readPngInfo(pngBuffer);
  if (info.bitDepth !== 8 || ![2, 6].includes(info.colorType) ||
      info.interlace !== 0) {
    throw new Error(
      `Unsupported PNG layout: ${info.width}x${info.height}, ` +
      `${info.bitDepth}-bit, color=${info.colorType}, interlace=${info.interlace}`,
    );
  }
  const chunks = parseChunks(pngBuffer);
  const idat = Buffer.concat(
    chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data),
  );
  if (idat.length === 0) throw new Error('PNG has no IDAT data');
  const channels = info.colorType === 6 ? 4 : 3;
  const stride = info.width * channels;
  const inflated = zlib.inflateSync(idat);
  const expected = info.height * (stride + 1);
  if (inflated.length < expected) {
    throw new Error(
      `PNG scanline data is truncated: ${inflated.length} < ${expected}`,
    );
  }
  const pixels = Buffer.alloc(info.height * stride);
  const previous = Buffer.alloc(stride);
  for (let y = 0; y < info.height; y++) {
    const filter = inflated[y * (stride + 1)];
    const source = y * (stride + 1) + 1;
    const target = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[target + x - channels] : 0;
      const above = y > 0 ? previous[x] : 0;
      const upperLeft = y > 0 && x >= channels
        ? previous[x - channels]
        : 0;
      let value = inflated[source + x];
      if (filter === 1) value += left;
      else if (filter === 2) value += above;
      else if (filter === 3) value += Math.floor((left + above) * 0.5);
      else if (filter === 4) value += paeth(left, above, upperLeft);
      else if (filter !== 0) {
        throw new Error(`Unsupported PNG filter ${filter}`);
      }
      pixels[target + x] = value & 0xff;
    }
    pixels.copy(previous, 0, target, target + stride);
  }
  return { ...info, channels, pixels };
}

/**
 * Computes programmatic liveness metrics without decoding through a browser.
 */
export function analyzePngPixels(pngBuffer) {
  const decoded = decodePngRgb(pngBuffer);
  const pixelCount = decoded.width * decoded.height;
  const luma = new Float64Array(pixelCount);
  const quantized = new Set();
  let lumaSum = 0;
  let lumaSquareSum = 0;
  let nonBlackPixels = 0;
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const offset = pixel * decoded.channels;
    const red = decoded.pixels[offset];
    const green = decoded.pixels[offset + 1];
    const blue = decoded.pixels[offset + 2];
    const value = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    luma[pixel] = value;
    lumaSum += value;
    lumaSquareSum += value * value;
    if (Math.max(red, green, blue) > 16) nonBlackPixels++;
    quantized.add(
      ((red >> 4) << 8) |
      ((green >> 4) << 4) |
      (blue >> 4),
    );
  }
  const lumaMean = lumaSum / Math.max(1, pixelCount);
  const variance = Math.max(
    0,
    lumaSquareSum / Math.max(1, pixelCount) - lumaMean * lumaMean,
  );
  return {
    width: decoded.width,
    height: decoded.height,
    channels: decoded.channels,
    pixels: decoded.pixels,
    luma,
    lumaMean,
    lumaStddev: Math.sqrt(variance),
    nonBlackRatio: nonBlackPixels / Math.max(1, pixelCount),
    uniqueQuantizedColors: quantized.size,
  };
}

export function meanAbsPixelDiff(left, right) {
  if (!left || !right ||
      left.width !== right.width || left.height !== right.height ||
      left.channels !== right.channels) {
    throw new Error('PNG pixel comparison requires identical dimensions');
  }
  let total = 0;
  for (let index = 0; index < left.pixels.length; index++) {
    total += Math.abs(left.pixels[index] - right.pixels[index]);
  }
  return total / Math.max(1, left.pixels.length);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index++) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1)
        ? (0xedb88320 ^ (crc >>> 1))
        : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(
    crc32(Buffer.concat([typeBuffer, data])),
    0,
  );
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

/**
 * Downsamples a truecolor or RGBA PNG without external image libraries.
 * The original buffer is returned unchanged when it already fits.
 */
export function downsamplePngBuffer(
  pngBuffer,
  maxWidth = Number.POSITIVE_INFINITY,
  maxHeight = Number.POSITIVE_INFINITY,
) {
  const info = readPngInfo(pngBuffer);
  const widthLimit = Number.isFinite(Number(maxWidth))
    ? Math.max(1, Math.trunc(Number(maxWidth)))
    : info.width;
  const heightLimit = Number.isFinite(Number(maxHeight))
    ? Math.max(1, Math.trunc(Number(maxHeight)))
    : info.height;
  if (info.width <= widthLimit && info.height <= heightLimit) {
    return Object.freeze({
      buffer: pngBuffer,
      width: info.width,
      height: info.height,
      resized: false,
    });
  }
  const decoded = decodePngRgb(pngBuffer);
  const scale = Math.min(
    widthLimit / decoded.width,
    heightLimit / decoded.height,
  );
  const width = Math.max(1, Math.floor(decoded.width * scale));
  const height = Math.max(1, Math.floor(decoded.height * scale));
  const stride = width * decoded.channels;
  const scanlines = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const sourceY = Math.min(
      decoded.height - 1,
      Math.floor(y * decoded.height / height),
    );
    const outputOffset = y * (stride + 1);
    scanlines[outputOffset] = 0;
    for (let x = 0; x < width; x++) {
      const sourceX = Math.min(
        decoded.width - 1,
        Math.floor(x * decoded.width / width),
      );
      const sourceOffset =
        (sourceY * decoded.width + sourceX) * decoded.channels;
      const targetOffset = outputOffset + 1 + x * decoded.channels;
      decoded.pixels.copy(
        scanlines,
        targetOffset,
        sourceOffset,
        sourceOffset + decoded.channels,
      );
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = decoded.colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const output = Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(scanlines, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return Object.freeze({
    buffer: output,
    width,
    height,
    resized: true,
  });
}
