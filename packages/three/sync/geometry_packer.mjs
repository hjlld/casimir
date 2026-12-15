function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

export function normalize3(x, y, z) {
  const length = Math.hypot(x, y, z);
  return length > 1e-8
    ? [x / length, y / length, z / length]
    : [0, 0, -1];
}

export function attributeItemSize(attribute) {
  return Math.max(1, Math.trunc(Number(attribute?.itemSize) || 1));
}

export function attributeComponent(attribute, index, component, fallback = 0) {
  if (!attribute || index < 0 || index >= Number(attribute.count || 0)) {
    return fallback;
  }
  const getter = component === 0
    ? attribute.getX
    : component === 1
      ? attribute.getY
      : component === 2
        ? attribute.getZ
        : attribute.getW;
  if (typeof getter === 'function') {
    return finite(getter.call(attribute, index), fallback);
  }
  const values = attribute.array;
  const stride = Math.max(
    1,
    Math.trunc(Number(attribute.data?.stride) || attributeItemSize(attribute)),
  );
  const baseOffset = Math.max(0, Math.trunc(Number(attribute.offset) || 0));
  const offset = baseOffset + index * stride + component;
  if (!values || offset >= values.length) return fallback;
  const raw = finite(values[offset], fallback);
  if (attribute.normalized !== true) return raw;
  const typeMax = values instanceof Uint8Array ||
      values instanceof Uint8ClampedArray
    ? 255
    : values instanceof Uint16Array
      ? 65535
      : values instanceof Int8Array
        ? 127
        : values instanceof Int16Array
          ? 32767
          : 1;
  return raw / typeMax;
}

export function getPosition(attribute) {
  if (!attribute || !attribute.array || attribute.count <= 0) return null;
  return attribute;
}

export function packVertexColors(attribute, vertexCount) {
  if (!(attribute?.count > 0) || vertexCount <= 0) return null;
  const itemSize = Math.max(1, Math.trunc(Number(attribute.itemSize) || 3));
  if (itemSize < 3) return null;
  const values = attribute.data?.array ?? attribute.array;
  const words = new Uint32Array(vertexCount);
  const typeScale = values instanceof Uint8Array ||
      values instanceof Uint8ClampedArray
    ? 255
    : values instanceof Uint16Array
      ? 65535
      : 1;
  const componentScale = attribute.normalized === true ? 1 : typeScale;
  for (let index = 0; index < vertexCount; index++) {
    const component = (componentIndex, fallback = 1) => Math.round(
      Math.max(0, Math.min(
        1,
        attributeComponent(attribute, index, componentIndex, fallback) /
          componentScale,
      )) *
      255,
    );
    words[index] = (
      component(0, 1) |
      (component(1, 1) << 8) |
      (component(2, 1) << 16) |
      ((itemSize > 3 ? component(3, 1) : 255) << 24)
    ) >>> 0;
  }
  return words;
}

export function computeGeneratedNormals(geometry, position, vertexCount) {
  const normals = new Float32Array(vertexCount * 3);
  const source = geometry?.index?.array;
  const triangleCount = source
    ? Math.floor(source.length / 3)
    : Math.floor(vertexCount / 3);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const ia = source ? Number(source[triangle * 3]) : triangle * 3;
    const ib = source ? Number(source[triangle * 3 + 1]) : triangle * 3 + 1;
    const ic = source ? Number(source[triangle * 3 + 2]) : triangle * 3 + 2;
    if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) continue;
    const ax = attributeComponent(position, ia, 0);
    const ay = attributeComponent(position, ia, 1);
    const az = attributeComponent(position, ia, 2);
    const abx = attributeComponent(position, ib, 0) - ax;
    const aby = attributeComponent(position, ib, 1) - ay;
    const abz = attributeComponent(position, ib, 2) - az;
    const acx = attributeComponent(position, ic, 0) - ax;
    const acy = attributeComponent(position, ic, 1) - ay;
    const acz = attributeComponent(position, ic, 2) - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const index of [ia, ib, ic]) {
      normals[index * 3] += nx;
      normals[index * 3 + 1] += ny;
      normals[index * 3 + 2] += nz;
    }
  }
  for (let index = 0; index < vertexCount; index++) {
    const offset = index * 3;
    const normal = normalize3(
      normals[offset],
      normals[offset + 1],
      normals[offset + 2],
    );
    normals[offset] = normal[0];
    normals[offset + 1] = normal[1];
    normals[offset + 2] = normal[2];
  }
  return {
    count: vertexCount,
    itemSize: 3,
    normalized: false,
    getX(index) { return normals[index * 3]; },
    getY(index) { return normals[index * 3 + 1]; },
    getZ(index) { return normals[index * 3 + 2]; },
  };
}

export function computeGeneratedTangents(
  geometry,
  position,
  normal,
  uv,
  vertexCount,
) {
  const tangentBasis = new Float32Array(vertexCount * 3);
  const bitangentBasis = new Float32Array(vertexCount * 3);
  const source = geometry?.index?.array;
  const triangleCount = source
    ? Math.floor(source.length / 3)
    : Math.floor(vertexCount / 3);
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const ia = source ? Number(source[triangle * 3]) : triangle * 3;
    const ib = source ? Number(source[triangle * 3 + 1]) : triangle * 3 + 1;
    const ic = source ? Number(source[triangle * 3 + 2]) : triangle * 3 + 2;
    if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) continue;
    const ax = attributeComponent(position, ia, 0);
    const ay = attributeComponent(position, ia, 1);
    const az = attributeComponent(position, ia, 2);
    const abx = attributeComponent(position, ib, 0) - ax;
    const aby = attributeComponent(position, ib, 1) - ay;
    const abz = attributeComponent(position, ib, 2) - az;
    const acx = attributeComponent(position, ic, 0) - ax;
    const acy = attributeComponent(position, ic, 1) - ay;
    const acz = attributeComponent(position, ic, 2) - az;
    let tx = 1;
    let ty = 0;
    let tz = 0;
    let bx = 0;
    let by = 1;
    let bz = 0;
    if (uv) {
      const ua = attributeComponent(uv, ia, 0);
      const va = attributeComponent(uv, ia, 1);
      const du1 = attributeComponent(uv, ib, 0) - ua;
      const dv1 = attributeComponent(uv, ib, 1) - va;
      const du2 = attributeComponent(uv, ic, 0) - ua;
      const dv2 = attributeComponent(uv, ic, 1) - va;
      const determinant = du1 * dv2 - du2 * dv1;
      if (Math.abs(determinant) > 1e-12) {
        const reciprocal = 1 / determinant;
        tx = (abx * dv2 - acx * dv1) * reciprocal;
        ty = (aby * dv2 - acy * dv1) * reciprocal;
        tz = (abz * dv2 - acz * dv1) * reciprocal;
        bx = (acx * du1 - abx * du2) * reciprocal;
        by = (acy * du1 - aby * du2) * reciprocal;
        bz = (acz * du1 - abz * du2) * reciprocal;
      } else {
        tx = ty = tz = bx = by = bz = 0;
      }
    }
    for (const index of [ia, ib, ic]) {
      tangentBasis[index * 3] += tx;
      tangentBasis[index * 3 + 1] += ty;
      tangentBasis[index * 3 + 2] += tz;
      bitangentBasis[index * 3] += bx;
      bitangentBasis[index * 3 + 1] += by;
      bitangentBasis[index * 3 + 2] += bz;
    }
  }
  const tangents = new Float32Array(vertexCount * 4);
  for (let index = 0; index < vertexCount; index++) {
    const normalValue = normalize3(
      attributeComponent(normal, index, 0),
      attributeComponent(normal, index, 1),
      attributeComponent(normal, index, 2),
    );
    const offset = index * 3;
    let tx = tangentBasis[offset];
    let ty = tangentBasis[offset + 1];
    let tz = tangentBasis[offset + 2];
    const projection =
      tx * normalValue[0] + ty * normalValue[1] + tz * normalValue[2];
    tx -= normalValue[0] * projection;
    ty -= normalValue[1] * projection;
    tz -= normalValue[2] * projection;
    let length = Math.hypot(tx, ty, tz);
    if (length < 1e-8) {
      const axis = Math.abs(normalValue[0]) < 0.8
        ? [1, 0, 0]
        : [0, 1, 0];
      tx = axis[1] * normalValue[2] - axis[2] * normalValue[1];
      ty = axis[2] * normalValue[0] - axis[0] * normalValue[2];
      tz = axis[0] * normalValue[1] - axis[1] * normalValue[0];
      length = Math.hypot(tx, ty, tz);
    }
    if (length < 1e-8) {
      tx = 1;
      ty = 0;
      tz = 0;
    } else {
      tx /= length;
      ty /= length;
      tz /= length;
    }
    tangents[index * 4] = tx;
    tangents[index * 4 + 1] = ty;
    tangents[index * 4 + 2] = tz;
    // A zero handedness marks a generated tangent basis.
    tangents[index * 4 + 3] = 0;
  }
  return {
    count: vertexCount,
    itemSize: 4,
    normalized: false,
    getX(index) { return tangents[index * 4]; },
    getY(index) { return tangents[index * 4 + 1]; },
    getZ(index) { return tangents[index * 4 + 2]; },
    getW(index) { return tangents[index * 4 + 3]; },
  };
}

export function packGeometry(geometry, indexRange = null) {
  const position = getPosition(geometry?.attributes?.position);
  if (!position) return null;
  const sourceNormal = getPosition(geometry.attributes.normal);
  const uv = getPosition(geometry.attributes.uv);
  const sourceTangent = getPosition(geometry.attributes.tangent);
  const vertexCount = Math.max(0, Math.trunc(position.count));
  const normal = sourceNormal ??
    computeGeneratedNormals(geometry, position, vertexCount);
  const tangent = sourceTangent ??
    computeGeneratedTangents(geometry, position, normal, uv, vertexCount);
  const vertexBytes = new Uint8Array(vertexCount * 48);
  const view = new DataView(vertexBytes.buffer);
  for (let index = 0; index < vertexCount; index++) {
    const offset = index * 48;
    view.setFloat32(offset, attributeComponent(position, index, 0), true);
    view.setFloat32(offset + 4, attributeComponent(position, index, 1), true);
    view.setFloat32(offset + 8, attributeComponent(position, index, 2), true);
    const n = normalize3(
      attributeComponent(normal, index, 0),
      attributeComponent(normal, index, 1),
      attributeComponent(normal, index, 2, 1),
    );
    view.setFloat32(offset + 12, n[0], true);
    view.setFloat32(offset + 16, n[1], true);
    view.setFloat32(offset + 20, n[2], true);
    view.setFloat32(offset + 24, attributeComponent(tangent, index, 0, 1), true);
    view.setFloat32(offset + 28, attributeComponent(tangent, index, 1), true);
    view.setFloat32(offset + 32, attributeComponent(tangent, index, 2), true);
    view.setFloat32(offset + 36, attributeComponent(tangent, index, 3, 1), true);
    if (uv) {
      view.setFloat32(offset + 40, attributeComponent(uv, index, 0), true);
      view.setFloat32(offset + 44, attributeComponent(uv, index, 1), true);
    }
  }
  let sourceIndices;
  if (geometry.index?.array) {
    const source = geometry.index.array;
    sourceIndices = source instanceof Uint32Array
      ? source : Uint32Array.from(source);
  } else {
    sourceIndices = new Uint32Array(vertexCount);
    for (let index = 0; index < vertexCount; index++) sourceIndices[index] = index;
  }
  const rangeStart = Math.max(0, Math.trunc(Number(indexRange?.start) || 0));
  const rangeCount = indexRange
    ? Math.min(
      Math.max(0, Math.trunc(Number(indexRange.count) || 0)),
      sourceIndices.length - rangeStart,
    )
    : sourceIndices.length - rangeStart;
  const indices = sourceIndices.slice(rangeStart, rangeStart + rangeCount);
  const meshletVertices = [];
  const meshletTriangles = [];
  const descriptors = [];
  let triangleStart = 0;
  while (triangleStart + 2 < indices.length) {
    const localVertices = new Map();
    const localIndices = [];
    const meshletVertexStart = meshletVertices.length;
    let triangleCount = 0;
    while (triangleStart + 2 < indices.length && triangleCount < 124) {
      const triangle = [
        indices[triangleStart],
        indices[triangleStart + 1],
        indices[triangleStart + 2],
      ];
      if (triangle.some((value) => value >= vertexCount)) break;
      const candidate = new Set(localVertices.keys());
      for (const value of triangle) candidate.add(value);
      if (candidate.size > 64 && triangleCount > 0) break;
      for (const value of triangle) {
        if (!localVertices.has(value)) {
          localVertices.set(value, localVertices.size);
          meshletVertices.push(value);
        }
      }
      for (const value of triangle) localIndices.push(localVertices.get(value));
      triangleCount++;
      triangleStart += 3;
    }
    if (!triangleCount) break;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (const vertexIndex of localVertices.keys()) {
      const x = attributeComponent(position, vertexIndex, 0);
      const y = attributeComponent(position, vertexIndex, 1);
      const z = attributeComponent(position, vertexIndex, 2);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
      nx += attributeComponent(normal, vertexIndex, 0);
      ny += attributeComponent(normal, vertexIndex, 1);
      nz += attributeComponent(normal, vertexIndex, 2);
    }
    const center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
    const radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5;
    descriptors.push({
      vertexOffset: meshletVertexStart,
      triangleOffset: meshletTriangles.length,
      vertexCount: localVertices.size,
      triangleCount,
      center,
      radius,
      cone: normalize3(nx, ny, nz),
    });
    meshletTriangles.push(...localIndices);
  }
  const descriptorBytes = new Uint8Array(Math.max(1, descriptors.length) * 60);
  const descriptorView = new DataView(descriptorBytes.buffer);
  for (let index = 0; index < descriptors.length; index++) {
    const descriptor = descriptors[index];
    const offset = index * 60;
    descriptorView.setUint32(offset, descriptor.vertexOffset, true);
    descriptorView.setUint32(offset + 4, descriptor.triangleOffset, true);
    descriptorView.setUint32(offset + 8, descriptor.vertexCount, true);
    descriptorView.setUint32(offset + 12, descriptor.triangleCount, true);
    for (let axis = 0; axis < 3; axis++) {
      descriptorView.setFloat32(offset + 16 + axis * 4, descriptor.center[axis], true);
    }
    descriptorView.setFloat32(offset + 28, descriptor.radius, true);
    for (let axis = 0; axis < 3; axis++) {
      descriptorView.setFloat32(offset + 32 + axis * 4, descriptor.center[axis], true);
      descriptorView.setFloat32(offset + 44 + axis * 4, descriptor.cone[axis], true);
    }
    descriptorView.setFloat32(offset + 56, 1.0, true);
  }
  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  for (let index = 0; index < vertexCount; index++) {
    const x = attributeComponent(position, index, 0);
    const y = attributeComponent(position, index, 1);
    const z = attributeComponent(position, index, 2);
    if (x < gMinX) gMinX = x;
    if (y < gMinY) gMinY = y;
    if (z < gMinZ) gMinZ = z;
    if (x > gMaxX) gMaxX = x;
    if (y > gMaxY) gMaxY = y;
    if (z > gMaxZ) gMaxZ = z;
  }
  const boundingSphere = vertexCount > 0
    ? [
      (gMinX + gMaxX) * 0.5,
      (gMinY + gMaxY) * 0.5,
      (gMinZ + gMaxZ) * 0.5,
      Math.max(1e-4, Math.hypot(gMaxX - gMinX, gMaxY - gMinY, gMaxZ - gMinZ) * 0.5),
    ]
    : [0, 0, 0, 1];
  return {
    vertexBytes,
    vertexCount,
    indices,
    meshletVertices: Uint32Array.from(meshletVertices),
    meshletTriangles: Uint8Array.from(meshletTriangles),
    descriptorBytes,
    meshletCount: descriptors.length,
    lods: [{ meshletOffset: 0, meshletCount: descriptors.length, error: 0 }],
    boundingSphere,
    colorWords: packVertexColors(geometry.attributes?.color, vertexCount),
  };
}
