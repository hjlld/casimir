export function contentHash(...parts) {
  const text = parts.map((part) =>
    typeof part === 'string' ? part : stableSerialize(part)).join('\u001f');
  let first = 2166136261;
  let second = 2246822519;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second ^ code, 3266489917);
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${
    (second >>> 0).toString(16).padStart(8, '0')}`;
}

export function stableSerialize(value, seen = new WeakSet()) {
  if (value == null) return String(value);
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'NaN';
    if (Object.is(value, -0)) return '-0';
    return Number.isFinite(value) ? String(value) : 'null';
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  if (typeof value === 'function') {
    return `[Function ${value.name || 'anonymous'}:${contentHash(value.toString())}]`;
  }
  if (ArrayBuffer.isView(value)) {
    return `[${value.constructor.name}:${Array.from(value).join(',')}]`;
  }
  if (value instanceof ArrayBuffer) {
    return `[ArrayBuffer:${Array.from(new Uint8Array(value)).join(',')}]`;
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item, seen)).join(',')}]`;
  }
  if (value.op && Array.isArray(value.args)) {
    return stableSerialize({
      nodeType: value.type,
      nodeOperation: value.op,
      args: value.args,
      options: value.options,
    }, seen);
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) =>
    `${JSON.stringify(key)}:${stableSerialize(value[key], seen)}`).join(',')}}`;
}

export function normalizedColor(value, fallback = [1, 1, 1]) {
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    return {
      r: finite(value[0], fallback[0]),
      g: finite(value[1], fallback[1]),
      b: finite(value[2], fallback[2]),
    };
  }
  return {
    r: finite(value?.r ?? value?.x, fallback[0]),
    g: finite(value?.g ?? value?.y, fallback[1]),
    b: finite(value?.b ?? value?.z, fallback[2]),
  };
}

export function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function resourceHandle(value) {
  return Number(value?.handle ?? value ?? 0) >>> 0;
}

export function multiplyMatrices(left, right) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += Number(left[k * 4 + row]) * Number(right[column * 4 + k]);
      }
      out[column * 4 + row] = value;
    }
  }
  return out;
}

export function normalMatrix4(matrix, target = new Float32Array(16)) {
  target.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const m = matrix;
  const a00 = Number(m[0]), a10 = Number(m[1]), a20 = Number(m[2]);
  const a01 = Number(m[4]), a11 = Number(m[5]), a21 = Number(m[6]);
  const a02 = Number(m[8]), a12 = Number(m[9]), a22 = Number(m[10]);
  const c00 = a11 * a22 - a21 * a12;
  const c10 = a21 * a02 - a01 * a22;
  const c20 = a01 * a12 - a11 * a02;
  const c01 = a20 * a12 - a10 * a22;
  const c11 = a00 * a22 - a20 * a02;
  const c21 = a10 * a02 - a00 * a12;
  const c02 = a10 * a21 - a20 * a11;
  const c12 = a20 * a01 - a00 * a21;
  const c22 = a00 * a11 - a10 * a01;
  const determinant = a00 * c00 + a01 * c01 + a02 * c02;
  if (Math.abs(determinant) < 1e-12) return target;
  const inverse = 1 / determinant;
  // Matrices are column-major. The cofactors above are already transposed,
  // which is the inverse-transpose required for normals.
  target[0] = c00 * inverse;
  target[1] = c10 * inverse;
  target[2] = c20 * inverse;
  target[4] = c01 * inverse;
  target[5] = c11 * inverse;
  target[6] = c21 * inverse;
  target[8] = c02 * inverse;
  target[9] = c12 * inverse;
  target[10] = c22 * inverse;
  return target;
}

export function matrixElements(value) {
  if (value?.elements && value.elements.length >= 16) {
    return new Float32Array(value.elements);
  }
  if (value?.length >= 16) return new Float32Array(value.slice(0, 16));
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function shaderDiagnostic(gpu, stage, error) {
  const diagnostic = gpu?.getLastShaderDiag?.();
  const message = diagnostic?.message || error?.message || String(error || 'unknown error');
  return new Error(`Casimir native ${stage} shader failed: ${message}`);
}
