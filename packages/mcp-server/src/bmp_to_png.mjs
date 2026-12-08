// Zero-dependency BMP (24-bit BGR / 32-bit BGRA, top-down or bottom-up) -> PNG encoder using node:zlib.
import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcIn = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcIn), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function bmpBufferToPngBuffer(bmpBuf, options = {}) {
  if (!bmpBuf || bmpBuf.length < 54 || bmpBuf[0] !== 0x42 || bmpBuf[1] !== 0x4d) {
    throw new Error('Invalid BMP header');
  }
  const pixelOffset = bmpBuf.readUInt32LE(10);
  const width = bmpBuf.readInt32LE(18);
  const rawHeight = bmpBuf.readInt32LE(22);
  const bpp = bmpBuf.readUInt16LE(28);
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  const effectiveTopDown = options?.flipY ? !topDown : topDown;
  if (width <= 0 || height <= 0 || (bpp !== 24 && bpp !== 32)) {
    throw new Error(`Unsupported BMP format: ${width}x${height} @ ${bpp}bpp`);
  }

  const bytesPerPx = bpp / 8;
  const srcRowStride = bpp === 24 ? ((width * 3 + 3) & ~3) : (width * 4);
  const rawScanlines = Buffer.alloc(height * (1 + width * 3));

  for (let y = 0; y < height; y++) {
    const srcY = effectiveTopDown ? y : (height - 1 - y);
    const srcOff = pixelOffset + srcY * srcRowStride;
    const dstOff = y * (1 + width * 3);
    rawScanlines[dstOff] = 0; // PNG filter type 0 (None)
    for (let x = 0; x < width; x++) {
      const s = srcOff + x * bytesPerPx;
      const d = dstOff + 1 + x * 3;
      rawScanlines[d + 0] = bmpBuf[s + 2]; // R
      rawScanlines[d + 1] = bmpBuf[s + 1]; // G
      rawScanlines[d + 2] = bmpBuf[s + 0]; // B
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: Truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(rawScanlines, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
