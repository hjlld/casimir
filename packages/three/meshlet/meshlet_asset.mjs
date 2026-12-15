function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function identityMatrix() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function setSilently(target, source) {
  target._x = finite(source.x);
  target._y = finite(source.y);
  target._z = finite(source.z);
}

class EulerState {
  constructor(onChange) {
    this._x = 0;
    this._y = 0;
    this._z = 0;
    this._onChange = onChange;
  }

  get x() { return this._x; }
  set x(value) {
    this._x = finite(value);
    this._onChange();
  }

  get y() { return this._y; }
  set y(value) {
    this._y = finite(value);
    this._onChange();
  }

  get z() { return this._z; }
  set z(value) {
    this._z = finite(value);
    this._onChange();
  }

  set(x, y, z) {
    this._x = finite(x);
    this._y = finite(y);
    this._z = finite(z);
    this._onChange();
    return this;
  }

  copy(euler) {
    return this.set(euler?.x, euler?.y, euler?.z);
  }

  _setSilently(x, y, z) {
    this._x = finite(x);
    this._y = finite(y);
    this._z = finite(z);
  }
}

class QuaternionState {
  constructor(onChange) {
    this._x = 0;
    this._y = 0;
    this._z = 0;
    this._w = 1;
    this._onChange = onChange;
  }

  get x() { return this._x; }
  set x(value) {
    this._x = finite(value);
    this._onChange();
  }

  get y() { return this._y; }
  set y(value) {
    this._y = finite(value);
    this._onChange();
  }

  get z() { return this._z; }
  set z(value) {
    this._z = finite(value);
    this._onChange();
  }

  get w() { return this._w; }
  set w(value) {
    this._w = finite(value, 1);
    this._onChange();
  }

  set(x, y, z, w) {
    this._x = finite(x);
    this._y = finite(y);
    this._z = finite(z);
    this._w = finite(w, 1);
    this._onChange();
    return this;
  }

  copy(quaternion) {
    return this.set(
      quaternion?.x,
      quaternion?.y,
      quaternion?.z,
      quaternion?.w,
    );
  }

  setFromEuler(euler) {
    const x = finite(euler?.x);
    const y = finite(euler?.y);
    const z = finite(euler?.z);
    const c1 = Math.cos(x * 0.5);
    const c2 = Math.cos(y * 0.5);
    const c3 = Math.cos(z * 0.5);
    const s1 = Math.sin(x * 0.5);
    const s2 = Math.sin(y * 0.5);
    const s3 = Math.sin(z * 0.5);
    this._setSilently(
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3,
    );
    this._onChange();
    return this;
  }

  _setFromEulerSilently(euler) {
    const x = finite(euler?.x);
    const y = finite(euler?.y);
    const z = finite(euler?.z);
    const c1 = Math.cos(x * 0.5);
    const c2 = Math.cos(y * 0.5);
    const c3 = Math.cos(z * 0.5);
    const s1 = Math.sin(x * 0.5);
    const s2 = Math.sin(y * 0.5);
    const s3 = Math.sin(z * 0.5);
    this._setSilently(
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3,
    );
  }

  _setSilently(x, y, z, w) {
    this._x = finite(x);
    this._y = finite(y);
    this._z = finite(z);
    this._w = finite(w, 1);
  }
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
    toArray(target = [], offset = 0) {
      target[offset] = this.x;
      target[offset + 1] = this.y;
      target[offset + 2] = this.z;
      return target;
    },
  };
}

function matrixElements(value) {
  return value?.elements?.length >= 16 ? value.elements : value;
}

function matricesEqual(left, right, epsilon = 1e-7) {
  for (let index = 0; index < 16; index++) {
    if (Math.abs(left[index] - right[index]) > epsilon) return false;
  }
  return true;
}

function multiplyColumnMajor(left, right, target) {
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let value = 0;
      for (let k = 0; k < 4; k++) {
        value += left[k * 4 + row] * right[column * 4 + k];
      }
      target[column * 4 + row] = value;
    }
  }
  return target;
}

function eulerFromQuaternion(quaternion) {
  const x = quaternion.x;
  const y = quaternion.y;
  const z = quaternion.z;
  const w = quaternion.w;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  const m11 = 1 - (yy + zz);
  const m12 = xy - wz;
  const m13 = xz + wy;
  const m22 = 1 - (xx + zz);
  const m23 = yz - wx;
  const m32 = yz + wx;
  const m33 = 1 - (xx + yy);
  const clamped = Math.max(-1, Math.min(1, m13));
  const eulerY = Math.asin(clamped);
  let eulerX;
  let eulerZ;
  if (Math.abs(m13) < 0.9999999) {
    eulerX = Math.atan2(-m23, m33);
    eulerZ = Math.atan2(-m12, m11);
  } else {
    eulerX = Math.atan2(m32, m22);
    eulerZ = 0;
  }
  return [eulerX, eulerY, eulerZ];
}

/**
 * CPU-side Casimir mesh asset description. The GPU payload stays opaque to
 * this base class; native renderers consume `sceneTables` and the packed
 * resources, while the transform hierarchy remains useful in every runtime.
 */
export class CasimirMeshletAsset {
  constructor(descriptor = {}) {
    this.isObject3D = true;
    this.isCasimirMeshletAsset = true;
    this.type = 'CasimirMeshletAsset';
    this.visible = descriptor.visible !== false;
    this.name = typeof descriptor.name === 'string' ? descriptor.name : '';
    this.position = createVector3(
      descriptor.position?.x,
      descriptor.position?.y,
      descriptor.position?.z,
    );
    this.scale = createVector3(
      descriptor.scale?.x ?? 1,
      descriptor.scale?.y ?? 1,
      descriptor.scale?.z ?? 1,
    );
    this.matrix = { elements: identityMatrix() };
    this.matrixWorld = { elements: identityMatrix() };
    this.matrixAutoUpdate = descriptor.matrixAutoUpdate !== false;
    this.matrixWorldNeedsUpdate = true;
    this.matrixVersion = 0;
    this.children = [];
    this.parent = null;
    this._listeners = new Map();
    this._worldScratch = new Float32Array(16);
    this._syncingRotation = false;
    this.rotation = new EulerState(() => this._rotationChanged());
    this.quaternion = new QuaternionState(() => this._quaternionChanged());
    if (descriptor.quaternion) {
      this.quaternion._setSilently(
        descriptor.quaternion.x,
        descriptor.quaternion.y,
        descriptor.quaternion.z,
        descriptor.quaternion.w,
      );
      const euler = eulerFromQuaternion(this.quaternion);
      this.rotation._setSilently(euler[0], euler[1], euler[2]);
    } else if (descriptor.rotation) {
      this.rotation._setSilently(
        descriptor.rotation.x,
        descriptor.rotation.y,
        descriptor.rotation.z,
      );
      this.quaternion._setFromEulerSilently(this.rotation);
    }
    if (descriptor.matrix?.elements?.length >= 16) {
      this.matrix.elements.set(descriptor.matrix.elements);
    }
    if (descriptor.matrixWorld?.elements?.length >= 16) {
      this.matrixWorld.elements.set(descriptor.matrixWorld.elements);
    }
    this.meshletCount = finite(descriptor.meshletCount);
    this.triangleCount = finite(descriptor.triangleCount);
    this.textureCount = finite(descriptor.textureCount);
    this.instanceCount = finite(descriptor.instanceCount);
    this.allTexturesReady = descriptor.allTexturesReady === true;
    this.staticVersion = finite(descriptor.staticVersion);
    this.worldBounds = descriptor.worldBounds ?? null;
    this.resources = descriptor.resources ?? null;
    this.assetDirty = true;
    this._disposed = false;

    for (const key of [
      'scene',
      'sceneUri',
      'meshPack',
      'texturePack',
      'materialTable',
      'sceneTables',
      'submeshBlas',
      'tlas',
      'tlasInstances',
      'stats',
      'cpuHeaderBytesRead',
    ]) {
      if (descriptor[key] !== undefined) this[key] = descriptor[key];
    }
  }

  _rotationChanged() {
    if (this._syncingRotation) return;
    this._syncingRotation = true;
    this.quaternion._setFromEulerSilently(this.rotation);
    this._syncingRotation = false;
    this._localTransformChanged();
  }

  _quaternionChanged() {
    if (this._syncingRotation) return;
    this._syncingRotation = true;
    const euler = eulerFromQuaternion(this.quaternion);
    this.rotation._setSilently(euler[0], euler[1], euler[2]);
    this._syncingRotation = false;
    this._localTransformChanged();
  }

  _localTransformChanged() {
    this.matrixVersion++;
    this.matrixWorldNeedsUpdate = true;
  }

  addEventListener(type, listener) {
    if (typeof listener !== 'function') return;
    let listeners = this._listeners.get(type);
    if (!listeners) {
      listeners = [];
      this._listeners.set(type, listeners);
    }
    if (!listeners.includes(listener)) listeners.push(listener);
  }

  removeEventListener(type, listener) {
    const listeners = this._listeners.get(type);
    if (!listeners) return;
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  }

  dispatchEvent(event) {
    const normalized = typeof event === 'string' ? { type: event } : event;
    if (!normalized?.type) return;
    normalized.target = this;
    for (const listener of [...(this._listeners.get(normalized.type) ?? [])]) {
      listener.call(this, normalized);
    }
  }

  traverse(callback) {
    if (typeof callback !== 'function') return;
    callback(this);
    for (const child of [...this.children]) {
      if (typeof child?.traverse === 'function') {
        child.traverse(callback);
      } else {
        callback(child);
      }
    }
  }

  traverseVisible(callback) {
    if (this.visible === false || typeof callback !== 'function') return;
    callback(this);
    for (const child of [...this.children]) {
      child?.traverseVisible?.(callback);
    }
  }

  add(object) {
    if (!object || object === this) return this;
    if (object.parent && object.parent !== this) {
      object.parent.remove?.(object);
    }
    if (!this.children.includes(object)) {
      object.parent = this;
      this.children.push(object);
      object.dispatchEvent?.({ type: 'added' });
    }
    return this;
  }

  remove(object) {
    const index = this.children.indexOf(object);
    if (index >= 0) {
      this.children.splice(index, 1);
      object.parent = null;
      object.dispatchEvent?.({ type: 'removed' });
    }
    return this;
  }

  updateMatrix() {
    const elements = this.matrix.elements;
    const { x, y, z, w } = this.quaternion;
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    const sx = finite(this.scale.x, 1);
    const sy = finite(this.scale.y, 1);
    const sz = finite(this.scale.z, 1);
    elements[0] = (1 - (yy + zz)) * sx;
    elements[1] = (xy + wz) * sx;
    elements[2] = (xz - wy) * sx;
    elements[3] = 0;
    elements[4] = (xy - wz) * sy;
    elements[5] = (1 - (xx + zz)) * sy;
    elements[6] = (yz + wx) * sy;
    elements[7] = 0;
    elements[8] = (xz + wy) * sz;
    elements[9] = (yz - wx) * sz;
    elements[10] = (1 - (xx + yy)) * sz;
    elements[11] = 0;
    elements[12] = finite(this.position.x);
    elements[13] = finite(this.position.y);
    elements[14] = finite(this.position.z);
    elements[15] = 1;
    this.matrixWorldNeedsUpdate = true;
    return this;
  }

  updateMatrixWorld(force = false, _visited = new Set()) {
    if (_visited.has(this)) return this.matrixWorld;
    _visited.add(this);
    if (this.matrixAutoUpdate) this.updateMatrix();
    let worldChanged = false;
    if (this.matrixWorldNeedsUpdate || force) {
      const world = this._worldScratch;
      const local = matrixElements(this.matrix);
      const parentWorld = matrixElements(this.parent?.matrixWorld);
      if (parentWorld?.length >= 16) {
        multiplyColumnMajor(parentWorld, local, world);
      } else {
        world.set(local);
      }
      const current = matrixElements(this.matrixWorld);
      worldChanged = !matricesEqual(current, world);
      if (worldChanged) {
        current.set(world);
        this.assetDirty = true;
      }
      this.matrixWorldNeedsUpdate = false;
    }
    for (const child of this.children) {
      child?.updateMatrixWorld?.(
        force || worldChanged,
        _visited,
      );
    }
    _visited.delete(this);
    return this.matrixWorld;
  }

  copyTransform(source) {
    if (!source) return this;
    this.position.copy(source.position);
    this.quaternion.copy(source.quaternion);
    this.scale.copy(source.scale);
    this.matrixAutoUpdate = source.matrixAutoUpdate !== false;
    this.matrixWorldNeedsUpdate = true;
    return this;
  }

  clone() {
    const cloned = new this.constructor(this);
    cloned.copyTransform(this);
    cloned.visible = this.visible;
    cloned.assetDirty = true;
    cloned.matrixWorldNeedsUpdate = true;
    for (const child of this.children) {
      if (typeof child?.clone === 'function') {
        cloned.add(child.clone());
      }
    }
    return cloned;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.resources?.dispose?.();
  }
}

export function collectVisibleMeshletAssets(root) {
  const assets = [];
  if (!root) return assets;
  const visited = new Set();
  const visit = (object) => {
    if (!object || visited.has(object) || object.visible === false) return;
    visited.add(object);
    if (object.isCasimirMeshletAsset === true) {
      object.updateMatrixWorld?.(true);
      assets.push(object);
    }
    const children = Array.isArray(object.children)
      ? object.children
      : [];
    for (const child of children) visit(child);
  };
  visit(root);
  return assets;
}
