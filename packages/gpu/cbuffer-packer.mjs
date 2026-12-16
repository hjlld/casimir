function align(value, boundary) {
  return Math.ceil(value / boundary) * boundary;
}

function selectedCBuffer(reflection, options) {
  const source = reflection?.reflection || reflection;
  if (!source?.ok || !Array.isArray(source.cbuffers)) {
    throw new TypeError('CBufferPacker requires a successful shader reflection');
  }
  const requested = options.cbuffer ?? options.name;
  const match = source.cbuffers.find((entry) => (
    (requested !== undefined && entry.name === requested) ||
    (options.bindPoint !== undefined && Number(entry.bindPoint) === Number(options.bindPoint))
  ));
  if (!match) throw new RangeError('Requested cbuffer is not present in shader reflection');
  return match;
}

function sourceBytes(value, capacity) {
  if (typeof value === 'number') {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setFloat32(0, value, true);
    return bytes;
  }
  if (!value || typeof value.length !== 'number') {
    throw new TypeError('CBufferPacker values must be numbers or typed numeric arrays');
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value).slice(0, capacity);
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice(0, capacity);
    return bytes;
  }
  const values = Array.from(value).slice(0, Math.floor(capacity / 4));
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < values.length; index++) {
    view.setFloat32(index * 4, Number(values[index]), true);
  }
  return bytes;
}

export class CBufferPacker {
  constructor(reflection, options = {}) {
    this.cbuffer = selectedCBuffer(reflection, options);
    this.name = this.cbuffer.name;
    this.bindPoint = Number(this.cbuffer.bindPoint) || 0;
    const reflectedSize = Number(this.cbuffer.sizeBytes) || 0;
    const variableEnd = this.cbuffer.vars.reduce((maximum, variable) => Math.max(
      maximum, Number(variable.startOffset) + Number(variable.sizeBytes),
    ), 0);
    this.logicalSizeBytes = align(Math.max(reflectedSize, variableEnd), 16);
    this.alignment = options.alignment ?? 256;
    if (!Number.isInteger(this.alignment) || this.alignment < 16 ||
        (this.alignment & (this.alignment - 1)) !== 0) {
      throw new RangeError('CBufferPacker alignment must be a power of two >= 16');
    }
    this.byteLength = align(this.logicalSizeBytes, this.alignment);
    this._bytes = new Uint8Array(this.byteLength);
    this._vars = new Map(this.cbuffer.vars.map((entry) => [entry.name, Object.freeze({ ...entry })]));
  }

  get variables() {
    return Object.freeze([...this._vars.values()]);
  }

  set(name, value) {
    const variable = this._vars.get(String(name));
    if (!variable) throw new RangeError(`Unknown cbuffer variable: ${name}`);
    const offset = Number(variable.startOffset);
    const size = Number(variable.sizeBytes);
    const bytes = sourceBytes(value, size);
    if (typeof value === 'number' && size > 4) {
      const converted = new Uint8Array(4);
      new DataView(converted.buffer).setFloat32(0, value, true);
      this._bytes.fill(0, offset, offset + size);
      this._bytes.set(converted, offset);
    } else if (bytes.byteLength > size) {
      throw new RangeError(`${name} requires at most ${size} source bytes`);
    } else {
      this._bytes.fill(0, offset, offset + size);
      this._bytes.set(bytes, offset);
    }
    return this;
  }

  toUint8Array() {
    return this._bytes.slice();
  }

  writeToBuffer(device, gpuBuffer, dstOffset = 0) {
    if (!device || typeof device.writeBuffer !== 'function') {
      throw new TypeError('writeToBuffer requires a native GPU device');
    }
    return device.writeBuffer(gpuBuffer, Math.max(0, Math.trunc(Number(dstOffset) || 0)), this.toUint8Array());
  }
}
