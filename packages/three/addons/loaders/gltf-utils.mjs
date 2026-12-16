import {
  Float32BufferAttribute, Int16BufferAttribute, Int32BufferAttribute,
  Uint8BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute,
} from '@casimir-gpu/three';

const COMPONENTS = Object.freeze({
  SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16,
});
const COMPONENT_TYPES = Object.freeze({
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
  5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
});

export function bytesOf(input) {
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new TypeError('glTF input must be an ArrayBuffer or ArrayBuffer view');
}

export function decodeDataUri(uri) {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new Error('Invalid glTF data URI');
  const header = uri.slice(0, comma).toLowerCase(), payload = uri.slice(comma + 1);
  if (!header.endsWith(';base64')) return new TextEncoder().encode(decodeURIComponent(payload));
  if (typeof atob === 'function') {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  return new Uint8Array(Buffer.from(payload, 'base64'));
}

export function parseGlb(input) {
  const bytes = bytesOf(input), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) {
    throw new Error('GLTFLoader expected a binary glTF 2.0 header');
  }
  const declared = view.getUint32(8, true);
  if (declared > bytes.byteLength) throw new Error('GLB length exceeds available input');
  let offset = 12, json = null, binary = null;
  while (offset + 8 <= declared) {
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > declared) throw new Error('GLB chunk exceeds declared length');
    const chunk = bytes.subarray(start, start + length);
    if (type === 0x4e4f534a) {
      json = JSON.parse(new TextDecoder().decode(chunk).replace(/\0+$/g, '').trim());
    } else if (type === 0x004e4942 && binary === null) {
      binary = chunk;
    }
    offset = start + length;
  }
  if (!json) throw new Error('GLB does not contain a JSON chunk');
  return { json, binary };
}

export function parseGltf(input) {
  const bytes = bytesOf(input), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength >= 4 && view.getUint32(0, true) === 0x46546c67) return parseGlb(bytes);
  let text;
  try { text = new TextDecoder().decode(bytes).replace(/^\uFEFF/, ''); } catch { throw new Error('glTF JSON is not UTF-8'); }
  return { json: JSON.parse(text), binary: null };
}

export async function resolveBuffer(json, index, baseUrl, binary) {
  const buffer = json.buffers?.[index];
  if (!buffer) throw new Error(`glTF buffer ${index} is missing`);
  if (buffer.uri === undefined) {
    if (!binary) throw new Error(`glTF buffer ${index} has no URI or GLB BIN chunk`);
    return bytesOf(binary);
  }
  if (buffer.uri.startsWith('data:')) return decodeDataUri(buffer.uri);
  if (!baseUrl || typeof fetch !== 'function') throw new Error(`Cannot resolve external glTF buffer ${buffer.uri}`);
  const response = await fetch(new URL(buffer.uri, baseUrl));
  if (!response.ok) throw new Error(`glTF buffer fetch failed (${response.status}): ${buffer.uri}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function resolveResourceUri(uri, baseUrl) {
  if (uri.startsWith('data:')) return decodeDataUri(uri);
  if (!baseUrl || typeof fetch !== 'function') throw new Error(`Cannot resolve external glTF resource ${uri}`);
  const response = await fetch(new URL(uri, baseUrl));
  if (!response.ok) throw new Error(`glTF resource fetch failed (${response.status}): ${uri}`);
  return new Uint8Array(await response.arrayBuffer());
}

function normalizeValue(value, array) {
  if (array instanceof Float32Array || array instanceof Int16Array || array instanceof Int32Array) return value;
  const max = array instanceof Uint8Array ? 255 : array instanceof Uint16Array ? 65535 : 0;
  return max ? value / max : value;
}

export function readAccessor(json, buffers, index) {
  const accessor = json.accessors?.[index];
  if (!accessor) throw new Error(`glTF accessor ${index} is missing`);
  const itemSize = COMPONENTS[accessor.type];
  const Constructor = COMPONENT_TYPES[accessor.componentType];
  if (!itemSize || !Constructor) throw new Error(`Unsupported glTF accessor ${index}`);
  const count = Number(accessor.count) || 0, out = new Constructor(count * itemSize);
  if (accessor.bufferView !== undefined) {
    const view = json.bufferViews?.[accessor.bufferView], source = buffers[view.buffer];
    if (!view || !source) throw new Error(`glTF bufferView for accessor ${index} is missing`);
    const sourceView = new DataView(source.buffer, source.byteOffset, source.byteLength);
    const elementBytes = Constructor.BYTES_PER_ELEMENT;
    const stride = view.byteStride || itemSize * elementBytes;
    const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const reader = `get${Constructor.name.replace('Array', '')}`;
    for (let row = 0; row < count; row++) for (let column = 0; column < itemSize; column++) {
      out[row * itemSize + column] = sourceView[reader](start + row * stride + column * elementBytes, true);
    }
  }
  if (accessor.sparse) {
    const { count: sparseCount, indices, values } = accessor.sparse;
    const indexView = json.bufferViews[indices.bufferView], valueView = json.bufferViews[values.bufferView];
    const indexBytes = COMPONENT_TYPES[indices.componentType];
    const indexData = new DataView(buffers[indexView.buffer].buffer,
      buffers[indexView.buffer].byteOffset + (indexView.byteOffset || 0) + (indices.byteOffset || 0));
    const valueData = new DataView(buffers[valueView.buffer].buffer,
      buffers[valueView.buffer].byteOffset + (valueView.byteOffset || 0) + (values.byteOffset || 0));
    const indexReader = `get${indexBytes.name.replace('Array', '')}`;
    const valueReader = `get${Constructor.name.replace('Array', '')}`;
    for (let i = 0; i < sparseCount; i++) {
      const target = Number(indexData[indexReader](i * indexBytes.BYTES_PER_ELEMENT, true));
      for (let c = 0; c < itemSize; c++) out[target * itemSize + c] =
        valueData[valueReader]((i * itemSize + c) * Constructor.BYTES_PER_ELEMENT, true);
    }
  }
  return { array: out, itemSize, count, componentType: accessor.componentType,
    normalized: accessor.normalized === true, normalize: (value) => normalizeValue(value, out),
    min: accessor.min, max: accessor.max };
}

function attributeConstructor(array) {
  if (array instanceof Float32Array) return Float32BufferAttribute;
  if (array instanceof Uint32Array) return Uint32BufferAttribute;
  if (array instanceof Uint16Array) return Uint16BufferAttribute;
  if (array instanceof Int16Array) return Int16BufferAttribute;
  if (array instanceof Int32Array) return Int32BufferAttribute;
  return Uint8BufferAttribute;
}

export function readAttribute(json, buffers, index) {
  const result = readAccessor(json, buffers, index);
  const Attribute = attributeConstructor(result.array);
  return new Attribute(result.array, result.itemSize, result.normalized);
}

export function readIndices(json, buffers, index) {
  if (index === undefined || index === null) return null;
  const result = readAccessor(json, buffers, index);
  const Attribute = attributeConstructor(result.array);
  return new Attribute(result.array, 1);
}
