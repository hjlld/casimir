import {
  CASIMIR_GPU_USAGE,
} from '../gpu/index.mjs';

function finite(value, fallback = 0) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function vector3(value, fallback = [0, 0, 0]) {
  return Array.isArray(value) && value.length >= 3
    ? value.slice(0, 3).map((component, index) =>
      finite(component, fallback[index]))
    : fallback.slice();
}

function packedColor(value, fallback) {
  const color = Array.isArray(value) && value.length >= 4
    ? value
    : fallback;
  const component = (index) =>
    Math.round(Math.max(0, Math.min(1, finite(color[index]))) * 255);
  return (
    component(0) |
    (component(1) << 8) |
    (component(2) << 16) |
    (component(3) << 24)
  ) >>> 0;
}

function vectorObject(x = 0, y = 0, z = 0) {
  return {
    x,
    y,
    z,
    set(nextX, nextY, nextZ) {
      this.x = finite(nextX);
      this.y = finite(nextY);
      this.z = finite(nextZ);
    },
  };
}

function nestedVector(source, fallback = 0) {
  return vectorObject(
    finite(source?.x, fallback),
    finite(source?.y, fallback),
    finite(source?.z, fallback),
  );
}

export class CasimirGpuParticleSystem {
  constructor(options = {}) {
    this.isObject3D = true;
    this.isCasimirGpuParticleSystem = true;
    this.type = 'CasimirGpuParticleSystem';
    this.name = String(options.name || 'CasimirGpuParticleSystem');
    this.visible = true;
    this.parent = null;
    this.children = [];
    this._listeners = new Map();
    this.position = vectorObject(
      ...vector3(options.position, [0, 0, 0]),
    );
    this.rotation = Array.isArray(options.rotation)
      ? vectorObject(...vector3(options.rotation))
      : nestedVector(options.rotation);
    this.quaternion = { x: 0, y: 0, z: 0, w: 1 };
    this.scale = Array.isArray(options.scale)
      ? vectorObject(...vector3(options.scale, [1, 1, 1]))
      : nestedVector(options.scale, 1);
    this.matrix = { elements: new Float32Array(16) };
    this.matrixWorld = { elements: new Float32Array(16) };
    this.matrixAutoUpdate = true;
    this.matrixWorldNeedsUpdate = true;
    this.maxParticles = Math.max(
      1,
      Math.trunc(finite(options.maxParticles, 100000)),
    );
    this.blending = options.blending === 'alpha' ? 'alpha' : 'additive';
    this.gravity = vector3(options.gravity, [0, -9.8, 0]);
    this.drag = Math.max(0, finite(options.drag, 0.08));
    this.turbulence = Math.max(0, finite(options.turbulence, 0.6));
    this.emitRadius = Math.max(0.001, finite(options.emitRadius, 0.35));
    this.speedMin = Math.max(0, finite(options.speedMin, 2.0));
    this.speedMax = Math.max(
      this.speedMin,
      finite(options.speedMax, 6.5),
    );
    this.lifetimeMin = Math.max(0.01, finite(options.lifetimeMin, 0.8));
    this.lifetimeMax = Math.max(
      this.lifetimeMin,
      finite(options.lifetimeMax, 2.4),
    );
    this.sizeStart = Math.max(0.0001, finite(options.sizeStart, 0.06));
    this.sizeEnd = Math.max(0.0001, finite(options.sizeEnd, 0.01));
    this.colorStart = options.colorStart ??
      [1.0, 0.72, 0.28, 1.0];
    this.colorEnd = options.colorEnd ??
      [0.95, 0.18, 0.05, 0.0];
    this.map = options.map ?? null;
    this.depthCollision = options.depthCollision !== false;
    this.restitution = Math.max(0, Math.min(1, finite(
      options.restitution,
      0.45,
    )));
    this.softFadeRange = Math.max(0.001, finite(
      options.softFadeRange,
      0.25,
    ));
    this.collisionThickness = Math.max(0.001, finite(
      options.collisionThickness,
      0.35,
    ));
    this.emitterSeed = Number(options.seed ?? 0x4a3f21) >>> 0;
    this._gpu = null;
    this._uploader = null;
    this._simBuffer = null;
    this._renderBuffer = null;
    this._configBuffer = null;
    this._configBytes = new Uint8Array(160);
    this._configSnapshot = null;
    this._configDirty = true;
    this._resetRequested = false;
    this._disposed = false;
    this._stats = {
      particleCount: 0,
      cpuBytesUploadedPerFrame: 0,
      configUploads: 0,
      simDispatches: 0,
    };
    this._updateMatrix();
  }

  _updateMatrix() {
    const rotationX = finite(this.rotation.x);
    const rotationY = finite(this.rotation.y);
    const rotationZ = finite(this.rotation.z);
    const cx = Math.cos(rotationX * 0.5);
    const sx = Math.sin(rotationX * 0.5);
    const cy = Math.cos(rotationY * 0.5);
    const sy = Math.sin(rotationY * 0.5);
    const cz = Math.cos(rotationZ * 0.5);
    const sz = Math.sin(rotationZ * 0.5);
    this.quaternion.x = sx * cy * cz + cx * sy * sz;
    this.quaternion.y = cx * sy * cz - sx * cy * sz;
    this.quaternion.z = cx * cy * sz + sx * sy * cz;
    this.quaternion.w = cx * cy * cz - sx * sy * sz;
    const qx = this.quaternion.x;
    const qy = this.quaternion.y;
    const qz = this.quaternion.z;
    const qw = this.quaternion.w;
    const x2 = qx + qx;
    const y2 = qy + qy;
    const z2 = qz + qz;
    const xx = qx * x2;
    const xy = qx * y2;
    const xz = qx * z2;
    const yy = qy * y2;
    const yz = qy * z2;
    const zz = qz * z2;
    const wx = qw * x2;
    const wy = qw * y2;
    const wz = qw * z2;
    const scaleX = finite(this.scale.x, 1);
    const scaleY = finite(this.scale.y, 1);
    const scaleZ = finite(this.scale.z, 1);
    const elements = this.matrix.elements;
    elements[0] = (1 - (yy + zz)) * scaleX;
    elements[1] = (xy + wz) * scaleX;
    elements[2] = (xz - wy) * scaleX;
    elements[3] = 0;
    elements[4] = (xy - wz) * scaleY;
    elements[5] = (1 - (xx + zz)) * scaleY;
    elements[6] = (yz + wx) * scaleY;
    elements[7] = 0;
    elements[8] = (xz + wy) * scaleZ;
    elements[9] = (yz - wx) * scaleZ;
    elements[10] = (1 - (xx + yy)) * scaleZ;
    elements[11] = 0;
    elements[12] = finite(this.position.x);
    elements[13] = finite(this.position.y);
    elements[14] = finite(this.position.z);
    elements[15] = 1;
    this.matrixWorldNeedsUpdate = true;
  }

  updateMatrix() {
    this._updateMatrix();
    return this.matrix;
  }

  updateMatrixWorld() {
    if (this.matrixAutoUpdate) this._updateMatrix();
    const world = this.matrixWorld.elements;
    if (!this.parent?.matrixWorld?.elements) {
      world.set(this.matrix.elements);
    } else {
      const local = this.matrix.elements;
      const parent = this.parent.matrixWorld.elements;
      for (let column = 0; column < 4; column++) {
        for (let row = 0; row < 4; row++) {
          let value = 0;
          for (let k = 0; k < 4; k++) {
            value += parent[k * 4 + row] * local[column * 4 + k];
          }
          world[column * 4 + row] = value;
        }
      }
    }
    for (const child of this.children) child.updateMatrixWorld?.(false);
    this.matrixWorldNeedsUpdate = false;
    return this.matrixWorld;
  }

  add(...objects) {
    for (const object of objects) {
      if (!object || object === this) continue;
      if (object.parent && typeof object.parent.remove === 'function') {
        object.parent.remove(object);
      }
      object.parent = this;
      this.children.push(object);
    }
    return this;
  }

  addEventListener(type, listener) {
    if (typeof listener !== 'function') return;
    const key = String(type || '');
    let listeners = this._listeners.get(key);
    if (!listeners) {
      listeners = new Set();
      this._listeners.set(key, listeners);
    }
    listeners.add(listener);
  }

  removeEventListener(type, listener) {
    this._listeners.get(String(type || ''))?.delete(listener);
  }

  dispatchEvent(event = {}) {
    const type = String(event.type || '');
    const listeners = this._listeners.get(type);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      listener.call(this, { ...event, target: this });
    }
  }

  remove(...objects) {
    for (const object of objects) {
      const index = this.children.indexOf(object);
      if (index >= 0) this.children.splice(index, 1);
      if (object?.parent === this) {
        object.parent = null;
        object.dispatchEvent?.({ type: 'removed', parent: this });
      }
    }
    return this;
  }

  removeFromParent() {
    this.parent?.remove?.(this);
    return this;
  }

  traverse(callback) {
    callback(this);
    for (const child of this.children) child.traverse?.(callback);
  }

  getObjectByProperty(name, value) {
    if (this[name] === value) return this;
    for (const child of this.children) {
      const result = child.getObjectByProperty?.(name, value);
      if (result) return result;
    }
    return undefined;
  }

  getObjectByName(name) {
    return this.getObjectByProperty('name', name);
  }

  setEmitterConfig(partial = {}) {
    if (!partial || typeof partial !== 'object') return this;
    if (partial.blending !== undefined) {
      this.blending = partial.blending === 'alpha' ? 'alpha' : 'additive';
    }
    if (partial.gravity !== undefined) {
      this.gravity = vector3(partial.gravity, this.gravity);
    }
    const assignFinite = (key, minimum = -Infinity, maximum = Infinity) => {
      if (partial[key] === undefined) return;
      this[key] = Math.max(
        minimum,
        Math.min(maximum, finite(partial[key], this[key])),
      );
    };
    assignFinite('drag', 0);
    assignFinite('turbulence', 0);
    assignFinite('emitRadius', 0.001);
    assignFinite('speedMin', 0);
    assignFinite('speedMax', 0);
    assignFinite('lifetimeMin', 0.01);
    assignFinite('lifetimeMax', 0.01);
    assignFinite('sizeStart', 0.0001);
    assignFinite('sizeEnd', 0.0001);
    assignFinite('restitution', 0, 1);
    assignFinite('softFadeRange', 0.001);
    assignFinite('collisionThickness', 0.001);
    if (partial.colorStart !== undefined) this.colorStart = partial.colorStart;
    if (partial.colorEnd !== undefined) this.colorEnd = partial.colorEnd;
    if (partial.map !== undefined) this.map = partial.map;
    if (partial.depthCollision !== undefined) {
      this.depthCollision = partial.depthCollision !== false;
    }
    this.speedMax = Math.max(this.speedMin, this.speedMax);
    this.lifetimeMax = Math.max(this.lifetimeMin, this.lifetimeMax);
    this._configDirty = true;
    return this;
  }

  _ensureGpu(gpu, uploader) {
    if (!gpu?.isNative || this._disposed) return false;
    this._gpu = gpu;
    this._uploader = uploader;
    const usage = CASIMIR_GPU_USAGE.STORAGE |
      CASIMIR_GPU_USAGE.COPY_DST;
    const byteLength = this.maxParticles * 64;
    if (!this._simBuffer) {
      this._simBuffer = gpu.createBuffer({
        size: byteLength,
        usage,
        data: new Uint8Array(byteLength),
      });
      if (!this._simBuffer?.handle) {
        throw new Error('CasimirGpuParticleSystem simulation allocation rejected');
      }
      this._simUav = gpu.getDescriptorIndex(this._simBuffer, 'uav');
    }
    if (!this._renderBuffer) {
      this._renderBuffer = gpu.createBuffer({
        size: byteLength,
        usage,
      });
      if (!this._renderBuffer?.handle) {
        throw new Error('CasimirGpuParticleSystem render allocation rejected');
      }
      this._renderUav = gpu.getDescriptorIndex(this._renderBuffer, 'uav');
      this._renderSrv = gpu.getDescriptorIndex(this._renderBuffer, 'srv');
      this._stats.particleCount = this.maxParticles;
    }
    if (!this._configBuffer) {
      this._configBuffer = gpu.createBuffer({
        size: this._configBytes.byteLength,
        usage,
        data: this._configBytes,
      });
      if (!this._configBuffer?.handle) {
        throw new Error('CasimirGpuParticleSystem config allocation rejected');
      }
      this._configSrv = gpu.getDescriptorIndex(this._configBuffer, 'srv');
    }
    this._updateConfig();
    if (this._resetRequested) {
      gpu.writeBuffer(this._simBuffer, 0, new Uint8Array(byteLength));
      this._resetRequested = false;
    }
    return true;
  }

  _updateConfig() {
    const config = new DataView(this._configBytes.buffer);
    this.updateMatrixWorld();
    const world = this.matrixWorld.elements;
    for (let component = 0; component < 3; component++) {
      config.setFloat32(component * 4, world[12 + component], true);
    }
    config.setFloat32(12, this.emitRadius, true);
    for (let component = 0; component < 3; component++) {
      config.setFloat32(16 + component * 4, this.gravity[component], true);
    }
    config.setFloat32(28, this.drag, true);
    config.setFloat32(32, this.turbulence, true);
    config.setFloat32(36, this.speedMin, true);
    config.setFloat32(40, this.speedMax, true);
    config.setFloat32(44, this.lifetimeMin, true);
    config.setFloat32(48, this.lifetimeMax, true);
    config.setFloat32(52, this.sizeStart, true);
    config.setFloat32(56, this.sizeEnd, true);
    config.setFloat32(60, this.softFadeRange, true);
    const textureSrv = this._uploader?.resolveColorTexture(this.map)?.srv ?? 0;
    config.setUint32(64, packedColor(
      this.colorStart,
      [1, 0.72, 0.28, 1],
    ), true);
    config.setUint32(68, packedColor(
      this.colorEnd,
      [0.95, 0.18, 0.05, 0],
    ), true);
    config.setUint32(72, textureSrv, true);
    const flags =
      (textureSrv ? 1 : 0) |
      2 |
      (this.depthCollision ? 4 : 0) |
      (this.blending === 'additive' ? 8 : 0);
    config.setUint32(76, flags >>> 0, true);
    config.setFloat32(80, this.restitution, true);
    config.setFloat32(84, this.collisionThickness, true);
    config.setFloat32(88, 0, true);
    config.setUint32(92, this.emitterSeed, true);
    for (let component = 0; component < 16; component++) {
      config.setFloat32(96 + component * 4, world[component], true);
    }
    if (!this._configSnapshot ||
        this._configSnapshot.length !== this._configBytes.length ||
        this._configSnapshot.some(
          (value, index) => value !== this._configBytes[index],
        )) {
      this._gpu?.writeBuffer(this._configBuffer, 0, this._configBytes);
      this._configSnapshot = new Uint8Array(this._configBytes);
      this._stats.configUploads++;
    }
    this._configDirty = false;
    return { textureSrv, flags };
  }

  _getFrameState(deltaTime) {
    if (!this._simBuffer || !this._configBuffer) return null;
    this._updateConfig();
    return {
      system: this,
      maxParticles: this.maxParticles,
      simUav: this._simUav,
      renderUav: this._renderUav,
      renderSrv: this._renderSrv,
      configSrv: this._configSrv,
      deltaTime: Math.max(0, Math.min(0.05, finite(deltaTime))),
      blending: this.blending,
    };
  }

  reset() {
    this._resetRequested = true;
    return this;
  }

  getStats() {
    return {
      ...this._stats,
      initialized: !!this._simBuffer,
      blending: this.blending,
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._gpu?.destroy?.(this._simBuffer);
    this._gpu?.destroy?.(this._renderBuffer);
    this._gpu?.destroy?.(this._configBuffer);
    this._simBuffer = null;
    this._renderBuffer = null;
    this._configBuffer = null;
    this._simUav = 0;
    this._renderUav = 0;
    this._renderSrv = 0;
    this._configSrv = 0;
    this._configSnapshot = null;
  }
}
