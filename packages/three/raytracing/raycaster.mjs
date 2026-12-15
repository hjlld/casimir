const FLT_MAX = 3.4028234663852886e38;
const EPSILON = 1e-7;
const geometrySphereCache = new WeakMap();

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function createVector3(x = 0, y = 0, z = 0) {
  return {
    x,
    y,
    z,
    set(nextX, nextY, nextZ) {
      this.x = finite(nextX);
      this.y = finite(nextY);
      this.z = finite(nextZ);
      return this;
    },
    copy(vector) {
      return this.set(vector?.x, vector?.y, vector?.z);
    },
    clone() {
      return createVector3(this.x, this.y, this.z);
    },
  };
}

function elements(matrix) {
  if (Array.isArray(matrix)) return matrix;
  if (matrix?.elements && typeof matrix.elements.length === 'number') {
    return matrix.elements;
  }
  if (typeof matrix?.length === 'number') return matrix;
  return null;
}

function identity() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function multiplyColumnMajor(left, right) {
  const output = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += left[k * 4 + row] * right[column * 4 + k];
      }
      output[column * 4 + row] = value;
    }
  }
  return output;
}

function multiplyMatrix(left, right) {
  const output = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += left[k * 4 + row] * right[column * 4 + k];
      }
      output[column * 4 + row] = value;
    }
  }
  return output;
}

function invertColumnMajor(matrix) {
  const [
    a00, a01, a02, a03,
    a10, a11, a12, a13,
    a20, a21, a22, a23,
    a30, a31, a32, a33,
  ] = matrix;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  const determinant = b00 * b11 - b01 * b10 + b02 * b09 +
    b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(determinant) < 1e-12) return null;
  const inverseDet = 1 / determinant;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * inverseDet,
    (a02 * b10 - a01 * b11 - a03 * b09) * inverseDet,
    (a31 * b05 - a32 * b04 + a33 * b03) * inverseDet,
    (a22 * b04 - a21 * b05 - a23 * b03) * inverseDet,
    (a12 * b08 - a10 * b11 - a13 * b07) * inverseDet,
    (a00 * b11 - a02 * b08 + a03 * b07) * inverseDet,
    (a32 * b02 - a30 * b05 - a33 * b01) * inverseDet,
    (a20 * b05 - a22 * b02 + a23 * b01) * inverseDet,
    (a10 * b10 - a11 * b08 + a13 * b06) * inverseDet,
    (a01 * b08 - a00 * b10 - a03 * b06) * inverseDet,
    (a30 * b04 - a31 * b02 + a33 * b00) * inverseDet,
    (a21 * b02 - a20 * b04 - a23 * b00) * inverseDet,
    (a11 * b07 - a10 * b09 - a12 * b06) * inverseDet,
    (a00 * b09 - a01 * b07 + a02 * b06) * inverseDet,
    (a31 * b01 - a30 * b03 - a32 * b00) * inverseDet,
    (a20 * b03 - a21 * b01 + a22 * b00) * inverseDet,
  ]);
}

function transformPoint(matrix, x, y, z) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
  ];
}

function transformDirection(matrix, x, y, z) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z,
    matrix[1] * x + matrix[5] * y + matrix[9] * z,
    matrix[2] * x + matrix[6] * y + matrix[10] * z,
  ];
}

function normalizeDirection(target, x, y, z) {
  const length = Math.hypot(finite(x), finite(y), finite(z));
  if (length <= 1e-12) return target.set(0, 0, -1);
  target.set(x / length, y / length, z / length);
  return target;
}

function matrixTranslation(matrix) {
  return [matrix[12], matrix[13], matrix[14]];
}

function projectionValue(matrix, x, y, z, w) {
  return [
    matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12] * w,
    matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13] * w,
    matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14] * w,
    matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15] * w,
  ];
}

function unproject(camera, ndcX, ndcY, ndcZ) {
  const projectionInverse = elements(camera?.projectionMatrixInverse);
  if (!projectionInverse || projectionInverse.length < 16) return null;
  const projected = projectionValue(
    projectionInverse,
    ndcX,
    ndcY,
    ndcZ,
    1,
  );
  const inverseW = Math.abs(projected[3]) > 1e-12 ? 1 / projected[3] : 1;
  const worldMatrix = elements(camera?.matrixWorld) ?? identity();
  const world = projectionValue(
    worldMatrix,
    projected[0] * inverseW,
    projected[1] * inverseW,
    projected[2] * inverseW,
    1,
  );
  const w = Math.abs(world[3]) > 1e-12 ? 1 / world[3] : 1;
  return [world[0] * w, world[1] * w, world[2] * w];
}

function worldVisible(object) {
  for (let current = object; current; current = current.parent) {
    if (current.visible === false) return false;
  }
  return true;
}

function visibleTargets(objects, recursive) {
  const targets = [];
  const visited = new Set();
  const append = (object, ancestorVisible) => {
    if (!object || visited.has(object)) return;
    if (!ancestorVisible || object.visible === false) return;
    visited.add(object);
    targets.push(object);
    if (!recursive) return;
    const children = Array.isArray(object.children) ? object.children : [];
    for (const child of children) append(child, true);
  };
  for (const object of objects ?? []) {
    if (!worldVisible(object)) continue;
    let top = object;
    while (top?.parent) top = top.parent;
    if (typeof top?.updateMatrixWorld === 'function') {
      top.updateMatrixWorld(true);
    } else {
      object?.updateMatrixWorld?.(true);
    }
    append(object, true);
  }
  return targets;
}

function attributeComponent(attribute, index, component, fallback = 0) {
  if (!attribute) return fallback;
  if (typeof attribute.getComponent === 'function') {
    return finite(attribute.getComponent(index, component), fallback);
  }
  const array = attribute.array ?? attribute;
  if (!array || typeof array.length !== 'number') return fallback;
  const itemSize = Math.max(
    1,
    Math.trunc(Number(attribute.itemSize) || 3),
  );
  return finite(array[index * itemSize + component], fallback);
}

function readPosition(attribute, index) {
  return [
    attributeComponent(attribute, index, 0),
    attributeComponent(attribute, index, 1),
    attributeComponent(attribute, index, 2),
  ];
}

function geometryData(geometry) {
  const position = geometry?.attributes?.position;
  if (!position) return null;
  const count = Math.max(0, Math.trunc(Number(position.count) || 0));
  if (count <= 0) return null;
  const indexAttribute = geometry.index;
  const indexArray = indexAttribute?.array ?? indexAttribute;
  const indexCount = Array.isArray(indexArray) || ArrayBuffer.isView(indexArray)
    ? indexArray.length
    : count;
  return {
    position,
    count,
    indexArray,
    indexCount,
  };
}

function geometrySphere(geometry, data) {
  const cached = geometrySphereCache.get(geometry);
  const revision = [
    Number(data.position.version) || 0,
    data.count,
    Number(data.position.array?.length) || 0,
  ].join(':');
  if (cached?.revision === revision) return cached.sphere;
  let sphere = geometry?.boundingSphere;
  if (!sphere || !Number.isFinite(sphere.radius)) {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let index = 0; index < data.count; index++) {
      const point = readPosition(data.position, index);
      minX = Math.min(minX, point[0]);
      minY = Math.min(minY, point[1]);
      minZ = Math.min(minZ, point[2]);
      maxX = Math.max(maxX, point[0]);
      maxY = Math.max(maxY, point[1]);
      maxZ = Math.max(maxZ, point[2]);
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    let radiusSquared = 0;
    for (let index = 0; index < data.count; index++) {
      const point = readPosition(data.position, index);
      radiusSquared = Math.max(
        radiusSquared,
        (point[0] - cx) ** 2 +
          (point[1] - cy) ** 2 +
          (point[2] - cz) ** 2,
      );
    }
    sphere = {
      center: { x: cx, y: cy, z: cz },
      radius: Math.sqrt(radiusSquared),
    };
  }
  geometrySphereCache.set(geometry, { revision, sphere });
  return sphere;
}

function raySphere(origin, direction, sphere) {
  const center = sphere.center ?? sphere;
  const ox = origin[0] - finite(center.x);
  const oy = origin[1] - finite(center.y);
  const oz = origin[2] - finite(center.z);
  const a =
    direction[0] * direction[0] +
    direction[1] * direction[1] +
    direction[2] * direction[2];
  const halfB =
    ox * direction[0] + oy * direction[1] + oz * direction[2];
  const c = ox * ox + oy * oy + oz * oz -
    finite(sphere.radius) * finite(sphere.radius);
  const discriminant = halfB * halfB - a * c;
  if (discriminant < 0) return false;
  const root = Math.sqrt(discriminant);
  const near = (-halfB - root) / a;
  const far = (-halfB + root) / a;
  return far >= 0;
}

function triangleIntersection(origin, direction, a, b, c) {
  const edge1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const edge2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const pvec = [
    direction[1] * edge2[2] - direction[2] * edge2[1],
    direction[2] * edge2[0] - direction[0] * edge2[2],
    direction[0] * edge2[1] - direction[1] * edge2[0],
  ];
  const determinant =
    edge1[0] * pvec[0] + edge1[1] * pvec[1] + edge1[2] * pvec[2];
  if (Math.abs(determinant) <= EPSILON) return null;
  const inverseDeterminant = 1 / determinant;
  const tvec = [
    origin[0] - a[0],
    origin[1] - a[1],
    origin[2] - a[2],
  ];
  const u = (
    tvec[0] * pvec[0] + tvec[1] * pvec[1] + tvec[2] * pvec[2]
  ) * inverseDeterminant;
  if (u < -EPSILON || u > 1 + EPSILON) return null;
  const qvec = [
    tvec[1] * edge1[2] - tvec[2] * edge1[1],
    tvec[2] * edge1[0] - tvec[0] * edge1[2],
    tvec[0] * edge1[1] - tvec[1] * edge1[0],
  ];
  const v = (
    direction[0] * qvec[0] +
    direction[1] * qvec[1] +
    direction[2] * qvec[2]
  ) * inverseDeterminant;
  if (v < -EPSILON || u + v > 1 + EPSILON) return null;
  const distance = (
    edge2[0] * qvec[0] +
    edge2[1] * qvec[1] +
    edge2[2] * qvec[2]
  ) * inverseDeterminant;
  if (distance <= EPSILON) return null;
  return { distance, u, v, determinant };
}

function intersectGeometry(
  originWorld,
  directionWorld,
  world,
  geometry,
  side = undefined,
) {
  const data = geometryData(geometry);
  if (!data) return null;
  const inverse = invertColumnMajor(world);
  if (!inverse) return null;
  const origin = transformPoint(
    inverse,
    originWorld[0],
    originWorld[1],
    originWorld[2],
  );
  const direction = transformDirection(
    inverse,
    directionWorld[0],
    directionWorld[1],
    directionWorld[2],
  );
  if (!raySphere(origin, direction, geometrySphere(geometry, data))) {
    return null;
  }
  const triangleCount = Math.floor(data.indexCount / 3);
  let closest = null;
  let closestFace = -1;
  for (let face = 0; face < triangleCount; face++) {
    const offset = face * 3;
    const aIndex = data.indexArray
      ? Math.trunc(Number(data.indexArray[offset]) || 0)
      : offset;
    const bIndex = data.indexArray
      ? Math.trunc(Number(data.indexArray[offset + 1]) || 0)
      : offset + 1;
    const cIndex = data.indexArray
      ? Math.trunc(Number(data.indexArray[offset + 2]) || 0)
      : offset + 2;
    if (aIndex >= data.count || bIndex >= data.count || cIndex >= data.count) {
      continue;
    }
    const hit = triangleIntersection(
      origin,
      direction,
      readPosition(data.position, aIndex),
      readPosition(data.position, bIndex),
      readPosition(data.position, cIndex),
    );
    if (hit) {
      const frontFace = hit.determinant > 0;
      if ((side === 0 && !frontFace) || (side === 1 && frontFace)) {
        continue;
      }
    }
    if (hit && (!closest || hit.distance < closest.distance)) {
      closest = hit;
      closestFace = face;
    }
  }
  if (!closest) return null;
  const point = [
    originWorld[0] + directionWorld[0] * closest.distance,
    originWorld[1] + directionWorld[1] * closest.distance,
    originWorld[2] + directionWorld[2] * closest.distance,
  ];
  const localNormal = [
    direction[1] * 0 + 0,
    0,
    0,
  ];
  const a = data.indexArray
    ? Math.trunc(Number(data.indexArray[closestFace * 3]) || 0)
    : closestFace * 3;
  const b = data.indexArray
    ? Math.trunc(Number(data.indexArray[closestFace * 3 + 1]) || 0)
    : closestFace * 3 + 1;
  const c = data.indexArray
    ? Math.trunc(Number(data.indexArray[closestFace * 3 + 2]) || 0)
    : closestFace * 3 + 2;
  const pa = readPosition(data.position, a);
  const pb = readPosition(data.position, b);
  const pc = readPosition(data.position, c);
  const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
  const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
  localNormal[0] = e1[1] * e2[2] - e1[2] * e2[1];
  localNormal[1] = e1[2] * e2[0] - e1[0] * e2[2];
  localNormal[2] = e1[0] * e2[1] - e1[1] * e2[0];
  let normal = normalizeDirection(
    createVector3(),
    inverse[0] * localNormal[0] +
      inverse[4] * localNormal[1] +
      inverse[8] * localNormal[2],
    inverse[1] * localNormal[0] +
      inverse[5] * localNormal[1] +
      inverse[9] * localNormal[2],
    inverse[2] * localNormal[0] +
      inverse[6] * localNormal[1] +
      inverse[10] * localNormal[2],
  );
  if (
    normal.x * directionWorld[0] +
      normal.y * directionWorld[1] +
      normal.z * directionWorld[2] > 0
  ) {
    normal = createVector3(-normal.x, -normal.y, -normal.z);
  }
  return {
    distance: closest.distance,
    point: createVector3(point[0], point[1], point[2]),
    normal,
    face: {
      a,
      b,
      c,
      normal: normal.clone(),
    },
    faceIndex: closestFace,
  };
}

function instanceWorldMatrices(object) {
  const world = elements(object.matrixWorld) ?? identity();
  if (
    object?.isInstancedMesh !== true ||
    !object.instanceMatrix?.array
  ) {
    return [{ matrix: world, instanceId: undefined }];
  }
  const count = Math.max(
    0,
    Math.trunc(Number(object.count ?? object.instanceMatrix.count) || 0),
  );
  const matrices = [];
  for (let instanceId = 0; instanceId < count; instanceId++) {
    const local = object.instanceMatrix.array.subarray(
      instanceId * 16,
      instanceId * 16 + 16,
    );
    matrices.push({
      matrix: multiplyMatrix(world, local),
      instanceId,
    });
  }
  return matrices;
}

function getBoundMesh(physicsWorld, bodyId) {
  if (typeof physicsWorld?.getBoundMesh === 'function') {
    return physicsWorld.getBoundMesh(bodyId) ?? null;
  }
  if (typeof physicsWorld?.getBoundObject === 'function') {
    return physicsWorld.getBoundObject(bodyId) ?? null;
  }
  for (const bindings of [
    physicsWorld?.bindings,
    physicsWorld?._bindings,
    physicsWorld?.boundMeshes,
  ]) {
    if (typeof bindings?.get === 'function') {
      const bound = bindings.get(bodyId);
      if (bound) return bound;
    } else if (
      bindings &&
      typeof bindings === 'object' &&
      Object.prototype.hasOwnProperty.call(bindings, bodyId)
    ) {
      return bindings[bodyId] ?? null;
    }
  }
  return null;
}

function knownBoundMeshes(physicsWorld) {
  if (typeof physicsWorld?.getBoundMeshes === 'function') {
    return new Set(physicsWorld.getBoundMeshes());
  }
  for (const bindings of [
    physicsWorld?.bindings,
    physicsWorld?._bindings,
    physicsWorld?.boundMeshes,
  ]) {
    if (typeof bindings?.values === 'function') {
      return new Set(bindings.values());
    }
    if (
      bindings &&
      typeof bindings === 'object' &&
      typeof bindings[Symbol.iterator] !== 'function'
    ) {
      return new Set(Object.values(bindings));
    }
  }
  return null;
}

function bodyCount(physicsWorld) {
  if (typeof physicsWorld?.bodyCount === 'number') {
    return physicsWorld.bodyCount;
  }
  for (const bindings of [
    physicsWorld?.bindings,
    physicsWorld?._bindings,
    physicsWorld?.boundMeshes,
  ]) {
    if (typeof bindings?.size === 'number') return bindings.size;
  }
  return null;
}

function canQueryNative(physicsWorld) {
  if (!physicsWorld || typeof physicsWorld.raycastBatch !== 'function') {
    return false;
  }
  if (physicsWorld.isNative === false) return false;
  const count = bodyCount(physicsWorld);
  return count === null || count > 0;
}

function hitInRange(hit, near, far) {
  return hit.distance >= near &&
    hit.distance <= far &&
    Number.isFinite(hit.distance);
}

function appendUnique(target, hit) {
  for (let index = target.length - 1; index >= 0; index--) {
    const existing = target[index];
    if (
      existing.object === hit.object &&
      existing.instanceId === hit.instanceId &&
      Math.abs(existing.distance - hit.distance) < 1e-5
    ) {
      if (hit.backend === 'jolt-bvh') target[index] = hit;
      return;
    }
  }
  target.push(hit);
}

/**
 * Three-style raycaster with a Jolt narrow-phase batch path and a safe
 * matrix-aware triangle fallback for visual-only or non-native scenes.
 */
export class CasimirRaycaster {
  constructor(
    origin = { x: 0, y: 0, z: 0 },
    direction = { x: 0, y: 0, z: -1 },
    near = 0,
    far = Infinity,
    options = {},
  ) {
    this.ray = {
      origin: createVector3(),
      direction: createVector3(0, 0, -1),
    };
    this.near = Math.max(0, finite(near));
    this.far = Math.max(this.near, finite(far, Infinity));
    this.camera = null;
    this.physicsWorld = null;
    this.fallbackRaycaster = options?.fallbackRaycaster ?? null;
    this._scratch = {
      count: 0,
      origins: null,
      directions: null,
      maxDistances: null,
      bodyIds: null,
      hits: null,
    };
    this.set(origin, direction);
    this.setPhysicsWorld(options?.physicsWorld ?? null);
  }

  set(origin, direction) {
    if (origin) {
      this.ray.origin.set(origin.x, origin.y, origin.z);
    }
    if (direction) {
      normalizeDirection(
        this.ray.direction,
        direction.x,
        direction.y,
        direction.z,
      );
    }
    if (typeof this.fallbackRaycaster?.set === 'function') {
      this.fallbackRaycaster.set(this.ray.origin, this.ray.direction);
    } else if (this.fallbackRaycaster?.ray) {
      this.fallbackRaycaster.ray.origin?.set?.(
        this.ray.origin.x,
        this.ray.origin.y,
        this.ray.origin.z,
      );
      this.fallbackRaycaster.ray.direction?.set?.(
        this.ray.direction.x,
        this.ray.direction.y,
        this.ray.direction.z,
      );
    }
    return this;
  }

  setFromCamera(coords, camera) {
    if (!camera) {
      throw new TypeError('CasimirRaycaster.setFromCamera requires a camera');
    }
    this.camera = camera;
    camera.updateMatrixWorld?.(true);
    const ndcX = finite(coords?.x);
    const ndcY = finite(coords?.y);
    const worldMatrix = elements(camera.matrixWorld) ?? identity();
    const perspective =
      camera.isPerspectiveCamera === true ||
      String(camera.type ?? '').includes('Perspective');
    if (perspective) {
      const origin = matrixTranslation(worldMatrix);
      const destination = unproject(camera, ndcX, ndcY, 0.5);
      if (!destination) {
        throw new TypeError(
          'CasimirRaycaster.setFromCamera requires projectionMatrixInverse',
        );
      }
      this.ray.origin.set(origin[0], origin[1], origin[2]);
      normalizeDirection(
        this.ray.direction,
        destination[0] - origin[0],
        destination[1] - origin[1],
        destination[2] - origin[2],
      );
    } else {
      const near = finite(camera.near, 0.1);
      const far = finite(camera.far, 2000);
      const origin = unproject(
        camera,
        ndcX,
        ndcY,
        (near + far) / (near - far),
      );
      if (!origin) {
        throw new TypeError(
          'CasimirRaycaster.setFromCamera requires projectionMatrixInverse',
        );
      }
      this.ray.origin.set(origin[0], origin[1], origin[2]);
      const cameraDirection = transformDirection(worldMatrix, 0, 0, -1);
      normalizeDirection(
        this.ray.direction,
        cameraDirection[0],
        cameraDirection[1],
        cameraDirection[2],
      );
    }
    if (typeof this.fallbackRaycaster?.setFromCamera === 'function') {
      this.fallbackRaycaster.setFromCamera(coords, camera);
    } else if (this.fallbackRaycaster) {
      this.set(this.ray.origin, this.ray.direction);
    }
    return this;
  }

  setPhysicsWorld(physicsWorld) {
    this.physicsWorld = physicsWorld ?? null;
    return this;
  }

  _ensureScratch(count) {
    const requiredCount = Math.max(1, Math.trunc(count));
    if (this._scratch.count >= requiredCount) return this._scratch;
    this._scratch.count = requiredCount;
    this._scratch.origins = new Float32Array(requiredCount * 3);
    this._scratch.directions = new Float32Array(requiredCount * 3);
    this._scratch.maxDistances = new Float32Array(requiredCount);
    this._scratch.bodyIds = new Uint32Array(requiredCount);
    this._scratch.hits = new Float32Array(requiredCount * 8);
    return this._scratch;
  }

  _nativeBatch(rays, targetSet) {
    if (!canQueryNative(this.physicsWorld) || rays.length === 0) {
      return rays.map(() => []);
    }
    const scratch = this._ensureScratch(rays.length);
    for (let index = 0; index < rays.length; index++) {
      const ray = rays[index];
      const offset3 = index * 3;
      const direction = normalizeDirection(
        createVector3(),
        ray.direction.x,
        ray.direction.y,
        ray.direction.z,
      );
      scratch.origins[offset3] = finite(ray.origin.x);
      scratch.origins[offset3 + 1] = finite(ray.origin.y);
      scratch.origins[offset3 + 2] = finite(ray.origin.z);
      scratch.directions[offset3] = direction.x;
      scratch.directions[offset3 + 1] = direction.y;
      scratch.directions[offset3 + 2] = direction.z;
      scratch.maxDistances[index] = Number.isFinite(ray.far)
        ? Math.max(0, ray.far)
        : FLT_MAX;
    }
    scratch.hits.fill(0, 0, rays.length * 8);
    scratch.bodyIds.fill(0, 0, rays.length);
    const reported = Number(this.physicsWorld.raycastBatch(
      scratch.origins.subarray(0, rays.length * 3),
      scratch.directions.subarray(0, rays.length * 3),
      scratch.maxDistances.subarray(0, rays.length),
      scratch.bodyIds.subarray(0, rays.length),
      scratch.hits.subarray(0, rays.length * 8),
    )) || 0;
    const results = rays.map(() => []);
    if (reported <= 0) return results;
    for (let index = 0; index < rays.length; index++) {
      const output = index * 8;
      const hitFlag = scratch.hits[output];
      const fraction = scratch.hits[output + 1];
      if (!(hitFlag > 0) || !(fraction >= 0 && fraction <= 1)) continue;
      const bodyId = scratch.bodyIds[index];
      const object = getBoundMesh(this.physicsWorld, bodyId);
      if (!object || (targetSet && !targetSet.has(object))) continue;
      const ray = rays[index];
      const point = createVector3(
        scratch.hits[output + 2],
        scratch.hits[output + 3],
        scratch.hits[output + 4],
      );
      let distance = Number.isFinite(ray.far)
        ? fraction * scratch.maxDistances[index]
        : Math.hypot(
            point.x - ray.origin.x,
            point.y - ray.origin.y,
            point.z - ray.origin.z,
          );
      if (!Number.isFinite(distance)) {
        distance = fraction * scratch.maxDistances[index];
      }
      if (distance < ray.near || distance > ray.far) continue;
      results[index].push({
        distance,
        point,
        normal: normalizeDirection(
          createVector3(),
          scratch.hits[output + 5],
          scratch.hits[output + 6],
          scratch.hits[output + 7],
        ),
        object,
        bodyId,
        backend: 'jolt-bvh',
      });
    }
    return results;
  }

  _fallbackHits(origin, direction, near, far, objects, recursive) {
    const fallback = this.fallbackRaycaster;
    if (!fallback) return null;
    const ray = {
      origin: createVector3(origin.x, origin.y, origin.z),
      direction: normalizeDirection(
        createVector3(),
        direction.x,
        direction.y,
        direction.z,
      ),
    };
    if (typeof fallback.set === 'function') {
      fallback.set(ray.origin, ray.direction);
    } else if (fallback.ray) {
      fallback.ray.origin?.set?.(ray.origin.x, ray.origin.y, ray.origin.z);
      fallback.ray.direction?.set?.(
        ray.direction.x,
        ray.direction.y,
        ray.direction.z,
      );
    }
    if ('near' in fallback) fallback.near = near;
    if ('far' in fallback) fallback.far = far;
    const hits = typeof fallback.intersectObjects === 'function'
      ? fallback.intersectObjects(objects, recursive, [])
      : [];
    const results = [];
    for (const hit of hits) {
      if (!hit || !(hit.distance >= near && hit.distance <= far)) continue;
      results.push({
        ...hit,
        backend: hit.backend ?? 'cpu-bvh',
      });
    }
    return results.sort((left, right) => left.distance - right.distance);
  }

  _cpuHits(origin, direction, near, far, targets, excludedObjects) {
    const results = [];
    const originArray = [
      finite(origin?.x),
      finite(origin?.y),
      finite(origin?.z),
    ];
    const directionArray = [
      finite(direction?.x),
      finite(direction?.y),
      finite(direction?.z),
    ];
    for (const object of targets) {
      if (
        excludedObjects?.has(object) ||
        object?.isMesh !== true ||
        object.material?.visible === false
      ) {
        continue;
      }
      for (const instance of instanceWorldMatrices(object)) {
        const hit = intersectGeometry(
          originArray,
          directionArray,
          instance.matrix,
          object.geometry,
          object.material?.side,
        );
        if (!hit || hit.distance < near || hit.distance > far) continue;
        results.push({
          ...hit,
          object,
          ...(instance.instanceId === undefined
            ? {}
            : { instanceId: instance.instanceId }),
          backend: 'cpu-bvh',
        });
      }
    }
    return results.sort((left, right) => left.distance - right.distance);
  }

  _intersectObjects(objects, recursive = true, optionalTarget = []) {
    if (Array.isArray(recursive)) {
      optionalTarget = recursive;
      recursive = true;
    }
    const target = Array.isArray(optionalTarget) ? optionalTarget : [];
    const roots = Array.isArray(objects) ? objects : [objects];
    const visible = visibleTargets(roots, recursive);
    if (visible.length === 0) return target;
    const targetSet = new Set(visible);
    const ray = this.ray;
    const direction = normalizeDirection(
      createVector3(),
      ray.direction.x,
      ray.direction.y,
      ray.direction.z,
    );
    const query = {
      origin: ray.origin,
      direction,
      near: this.near,
      far: this.far,
    };
    const nativeHits = this._nativeBatch([query], targetSet)[0];
    const nativeHit = nativeHits[0] ?? null;
    for (const hit of nativeHits) appendUnique(target, hit);
    const fallbackHits = this._fallbackHits(
      ray.origin,
      direction,
      this.near,
      this.far,
      roots,
      recursive,
    );
    const bounded = canQueryNative(this.physicsWorld)
      ? knownBoundMeshes(this.physicsWorld)
      : null;
    if (fallbackHits) {
      for (const hit of fallbackHits) {
        if (
          targetSet.has(hit.object) &&
          !(nativeHit && bounded?.has(hit.object))
        ) {
          appendUnique(target, hit);
        }
      }
    } else {
      for (const hit of this._cpuHits(
        ray.origin,
        direction,
        this.near,
        this.far,
        visible,
        nativeHit ? bounded : null,
      )) {
        appendUnique(target, hit);
      }
    }
    target.sort((left, right) => left.distance - right.distance);
    return target;
  }

  intersectObject(object, recursive = true, optionalTarget = []) {
    return this._intersectObjects(object, recursive, optionalTarget);
  }

  intersectObjects(objects, recursive = true, optionalTarget = []) {
    return this._intersectObjects(objects, recursive, optionalTarget);
  }

  intersectScene(scene, optionalTarget = []) {
    return this.intersectObject(scene, true, optionalTarget);
  }

  raycastBatch(rays, options = {}) {
    const inputs = Array.isArray(rays) ? rays : [];
    if (inputs.length === 0) return [];
    const recursive = options.recursive !== false;
    const rootObjects = options.objects ?? (
      options.scene ? [options.scene] : (
        options.object ? [options.object] : null
      )
    );
    const targets = rootObjects
      ? visibleTargets(rootObjects, recursive)
      : null;
    const targetSet = targets ? new Set(targets) : null;
    const queryRays = inputs.map((input) => {
      const source = input?.ray ?? input ?? {};
      const near = Math.max(
        0,
        finite(source.near ?? input?.near, finite(options.near, this.near)),
      );
      const far = Math.max(
        near,
        finite(source.far ?? input?.far, finite(options.far, this.far)),
      );
      return {
        origin: createVector3(
          source.origin?.x ?? source.x,
          source.origin?.y ?? source.y,
          source.origin?.z ?? source.z,
        ),
        direction: normalizeDirection(
          createVector3(),
          source.direction?.x,
          source.direction?.y,
          source.direction?.z,
        ),
        near,
        far,
      };
    });
    const results = this._nativeBatch(queryRays, targetSet);
    const bounded = canQueryNative(this.physicsWorld)
      ? knownBoundMeshes(this.physicsWorld)
      : null;
    for (let index = 0; index < queryRays.length; index++) {
      const ray = queryRays[index];
      const fallbackHits = targets
        ? this._fallbackHits(
            ray.origin,
            ray.direction,
            ray.near,
            ray.far,
            rootObjects,
            recursive,
          )
        : null;
      const candidates = fallbackHits ?? (
        targets
          ? this._cpuHits(
              ray.origin,
              ray.direction,
              ray.near,
              ray.far,
              targets,
              results[index].length > 0 ? bounded : null,
            )
          : []
      );
      for (const hit of candidates) {
        if (
          (!targetSet || targetSet.has(hit.object)) &&
          !(results[index].length > 0 && bounded?.has(hit.object))
        ) {
          appendUnique(results[index], hit);
        }
      }
      results[index].sort((left, right) => left.distance - right.distance);
    }
    return results;
  }
}
