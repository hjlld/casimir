// Tier 2 rigid-body bridge for Casimir's native physics ABI.
//
// The render loop performs one TypedArray snapshot per frame. Bodies are never
// queried one at a time from JavaScript.

const FIXED_STEP_SECONDS = 1 / 60;
const MAX_FRAME_DELTA_SECONDS = 0.25;
const DEFAULT_MAX_SUBSTEPS = 4;
const INVALID_HANDLE = 0;

function resolvePhysicsApi(api) {
  const native = api ?? globalThis.window?.casimir?.physics;
  if (!native || typeof native.createWorld !== 'function') {
    throw new Error(
      'window.casimir.physics is unavailable; run this example inside Casimir',
    );
  }
  return native;
}

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function setPosition(position, x, y, z) {
  if (!position) return;
  if (typeof position.set === 'function') {
    position.set(x, y, z);
    return;
  }
  position.x = x;
  position.y = y;
  position.z = z;
}

function setQuaternion(quaternion, x, y, z, w) {
  if (!quaternion) return;
  if (typeof quaternion.set === 'function') {
    quaternion.set(x, y, z, w);
    return;
  }
  quaternion.x = x;
  quaternion.y = y;
  quaternion.z = z;
  quaternion.w = w;
}

function writePhysicsMatrix(mesh, x, y, z, qx, qy, qz, qw) {
  const elements = mesh?.matrixWorld?.elements;
  if (!elements || elements.length < 16) return;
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
  elements[0] = 1 - (yy + zz);
  elements[1] = xy + wz;
  elements[2] = xz - wy;
  elements[3] = 0;
  elements[4] = xy - wz;
  elements[5] = 1 - (xx + zz);
  elements[6] = yz + wx;
  elements[7] = 0;
  elements[8] = xz + wy;
  elements[9] = yz - wx;
  elements[10] = 1 - (xx + yy);
  elements[11] = 0;
  elements[12] = x;
  elements[13] = y;
  elements[14] = z;
  elements[15] = 1;
}

function applyTransform(mesh, values, offset) {
  const x = values[offset];
  const y = values[offset + 1];
  const z = values[offset + 2];
  const qx = values[offset + 3];
  const qy = values[offset + 4];
  const qz = values[offset + 5];
  const qw = values[offset + 6];
  setPosition(mesh.position, x, y, z);
  setQuaternion(mesh.quaternion, qx, qy, qz, qw);
  if (typeof mesh.updateMatrixWorld === 'function') {
    mesh.updateMatrixWorld(true);
  } else {
    writePhysicsMatrix(mesh, x, y, z, qx, qy, qz, qw);
  }
}

export class CasimirPhysicsWorld {
  constructor(options = {}) {
    this._api = resolvePhysicsApi(options.api);
    this.maxBodies = Math.max(1, Math.trunc(finiteOr(options.maxBodies, 1024)));
    this.fixedTimeStep = Math.max(
      1e-4,
      finiteOr(options.fixedTimeStep, FIXED_STEP_SECONDS),
    );
    this.maxSubSteps = Math.max(
      1,
      Math.trunc(finiteOr(options.maxSubSteps, DEFAULT_MAX_SUBSTEPS)),
    );
    this._worldId = this._api.createWorld({
      maxBodies: this.maxBodies,
      maxBodyPairs: Math.max(
        this.maxBodies * 4,
        Math.trunc(finiteOr(options.maxBodyPairs, this.maxBodies * 4)),
      ),
      maxContactConstraints: Math.max(
        this.maxBodies * 2,
        Math.trunc(
          finiteOr(options.maxContactConstraints, this.maxBodies * 2),
        ),
      ),
      tempAllocatorBytes: Math.max(
        1024 * 1024,
        Math.trunc(
          finiteOr(options.tempAllocatorBytes, 16 * 1024 * 1024),
        ),
      ),
      maxThreads: Math.max(
        0,
        Math.trunc(finiteOr(options.maxThreads, 0)),
      ),
      gravity: options.gravity ?? [0, -9.81, 0],
    });
    if (!this._worldId) {
      throw new Error(
        `CasimirPhysicsWorld createWorld failed: ${
          this._api.getLastError?.()?.message || 'unknown error'
        }`,
      );
    }
    this._bodyIds = new Uint32Array(this.maxBodies);
    this._positions = new Float32Array(this.maxBodies * 7);
    this._bindings = new Map();
    this._accumulator = 0;
    this._disposed = false;
    this.lastStepStats = {
      activeCount: 0,
      totalBodies: 0,
      stepMs: 0,
      substeps: 0,
      errorSeq: 0,
    };
  }

  get worldId() {
    return this._worldId;
  }

  get disposed() {
    return this._disposed;
  }

  _ensureCapacity(required) {
    if (!Number.isFinite(required) || required <= this._bodyIds.length) return;
    let capacity = Math.max(1, this._bodyIds.length);
    while (capacity < required) capacity *= 2;
    this.maxBodies = capacity;
    const bodyIds = new Uint32Array(capacity);
    bodyIds.set(this._bodyIds);
    this._bodyIds = bodyIds;
    const positions = new Float32Array(capacity * 7);
    positions.set(this._positions);
    this._positions = positions;
  }

  addBody(desc, mesh = null) {
    this._assertLive();
    const bodyId = Number(this._api.createBody(this._worldId, desc));
    if (!bodyId) {
      throw new Error(
        `CasimirPhysicsWorld createBody failed: ${
          this._api.getLastError?.()?.message || 'unknown error'
        }`,
      );
    }
    this._ensureCapacity(this._bindings.size + 1);
    if (mesh) this.bindMesh(bodyId, mesh);
    return bodyId;
  }

  bindMesh(bodyId, mesh) {
    this._assertLive();
    if (!bodyId || !mesh) {
      throw new TypeError('bindMesh requires a positive bodyId and mesh');
    }
    this._bindings.set(Number(bodyId), mesh);
    return mesh;
  }

  unbindMesh(bodyId) {
    this._assertLive();
    return this._bindings.delete(Number(bodyId));
  }

  removeBody(bodyId) {
    this._assertLive();
    this._bindings.delete(Number(bodyId));
    this._api.removeBody(this._worldId, Number(bodyId));
  }

  setBodyTransform(bodyId, position, rotation, activate = true) {
    this._assertLive();
    this._api.setBodyTransform(
      this._worldId,
      Number(bodyId),
      position,
      rotation,
      activate,
    );
  }

  setBodyVelocity(bodyId, linearVelocity, angularVelocity) {
    this._assertLive();
    this._api.setBodyVelocity(
      this._worldId,
      Number(bodyId),
      linearVelocity,
      angularVelocity,
    );
  }

  applyImpulse(bodyId, impulse, worldPoint = null) {
    this._assertLive();
    this._api.applyImpulse(
      this._worldId,
      Number(bodyId),
      impulse,
      worldPoint ?? undefined,
    );
  }

  step(frameDeltaSeconds) {
    this._assertLive();
    const frameDelta = Math.min(
      MAX_FRAME_DELTA_SECONDS,
      Math.max(0, finiteOr(frameDeltaSeconds, 0)),
    );
    this._accumulator += frameDelta;
    let substeps = 0;
    let activeCount = this.lastStepStats.activeCount;
    let totalBodies = this.lastStepStats.totalBodies;
    let stepMs = 0;
    while (
      this._accumulator + 1e-9 >= this.fixedTimeStep &&
      substeps < this.maxSubSteps
    ) {
      const stats = this._api.step(
        this._worldId,
        this.fixedTimeStep,
        1,
      );
      if (!stats) {
        this._accumulator = 0;
        throw new Error(
          `CasimirPhysicsWorld step failed: ${
            this._api.getLastError?.()?.message || 'unknown error'
          }`,
        );
      }
      activeCount = Number(stats.activeCount || 0);
      totalBodies = Number(stats.totalBodies || 0);
      stepMs += Number(stats.stepMs || 0);
      this._accumulator -= this.fixedTimeStep;
      substeps++;
    }
    if (
      this._accumulator >= this.fixedTimeStep &&
      substeps === this.maxSubSteps
    ) {
      this._accumulator %= this.fixedTimeStep;
    }
    this.lastStepStats.activeCount = activeCount;
    this.lastStepStats.totalBodies = totalBodies;
    this.lastStepStats.stepMs = stepMs;
    this.lastStepStats.substeps = substeps;
    this.lastStepStats.errorSeq = Number(
      globalThis.__casimirPhysicsDiagnostics?.errorSeq || 0,
    );
    return this.lastStepStats;
  }

  syncTransforms() {
    this._assertLive();
    if (this._bindings.size === 0) return 0;
    const capacity = Math.min(
      this._bodyIds.length,
      this._positions.length / 7,
    );
    const written = Number(
      this._api.readActiveTransforms(
        this._worldId,
        this._bodyIds,
        this._positions,
      ),
    );
    const count = Math.min(
      Math.max(0, Math.trunc(Number.isFinite(written) ? written : 0)),
      capacity,
    );
    for (let index = 0; index < count; index++) {
      const mesh = this._bindings.get(this._bodyIds[index]);
      if (mesh) applyTransform(mesh, this._positions, index * 7);
    }
    return count;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._bindings.clear();
    this._api.destroyWorld(this._worldId);
  }

  _assertLive() {
    if (this._disposed) {
      throw new Error('CasimirPhysicsWorld has been disposed');
    }
  }
}
