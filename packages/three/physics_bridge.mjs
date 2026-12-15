// Tier 2 Three.js bridge built strictly on @casimir-gpu/jolt-physics.

import { requestCasimirPhysics } from '../jolt-physics/index.mjs';
import { publishRuntimeHealth } from '../sdk/index.mjs';

const FIXED_STEP_SECONDS = 1 / 60;
const MAX_FRAME_DELTA_SECONDS = 0.25;
const DEFAULT_MAX_SUBSTEPS = 4;
const INVALID_HANDLE = 0;

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function handleId(value) {
  if (value && typeof value === 'object') return Number(value.id) || 0;
  return Number(value) || 0;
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
    this._physics = options.physics ?? requestCasimirPhysics();
    this.maxBodies = Math.max(1, Math.trunc(finiteOr(options.maxBodies, 1024)));
    this.fixedTimeStep = Math.max(
      1e-4,
      finiteOr(options.fixedTimeStep, FIXED_STEP_SECONDS),
    );
    this.maxSubSteps = Math.max(
      1,
      Math.trunc(finiteOr(options.maxSubSteps, DEFAULT_MAX_SUBSTEPS)),
    );
    this._world = this._physics.createWorld({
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
      maxRays: Math.max(1, Math.trunc(finiteOr(options.maxRays, 256))),
      maxContactEvents: Math.max(
        1,
        Math.trunc(finiteOr(options.maxContactEvents, 256)),
      ),
    });
    this._worldId = this._world.id;
    this._shapeHandles = new Set();
    this._constraintHandles = new Set();
    this._characterBindings = new Map();
    this._bodyIds = new Uint32Array(this.maxBodies);
    this._positions = new Float32Array(this.maxBodies * 7);
    this._bindings = new Map();
    this._accumulator = 0;
    this._disposed = false;
    this.raycastScratch = this._world.raycastScratch;
    this.raycastHitCount = 0;
    this.contactEventCount = 0;
    this.contactDroppedCount = 0;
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

  get isNative() {
    return this._world?.isNative === true;
  }

  get bodyCount() {
    return this._bindings.size;
  }

  getBoundMesh(bodyId) {
    return this._bindings.get(Number(bodyId)) ?? null;
  }

  getBoundMeshes() {
    return Array.from(this._bindings.values());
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

  createShape(desc) {
    this._assertLive();
    const handle = this._world.createShape(desc);
    if (this._physics.isNative && !handle.id) {
      throw new Error(
        `CasimirPhysicsWorld createShape failed: ${
          this._physics.getLastError()?.message || 'unknown error'
        }`,
      );
    }
    if (handle.id) this._shapeHandles.add(handle);
    return handle.id;
  }

  destroyShape(shapeId) {
    this._assertLive();
    const id = handleId(shapeId);
    this._world.destroyShape(id);
    for (const handle of this._shapeHandles) {
      if (handle.id === id) this._shapeHandles.delete(handle);
    }
  }

  addBody(desc, mesh = null) {
    this._assertLive();
    const handle = this._world.createBody(desc);
    const bodyId = handle.id;
    if (!bodyId) {
      if (!this._physics.isNative) return 0;
      throw new Error(
        `CasimirPhysicsWorld createBody failed: ${
          this._physics.getLastError()?.message || 'unknown error'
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
    const id = handleId(bodyId);
    this._bindings.delete(id);
    this._world.removeBody(id);
  }

  setBodyTransform(bodyId, position, rotation, activate = true) {
    this._assertLive();
    this._world.setBodyTransform(
      handleId(bodyId),
      position,
      rotation,
      activate,
    );
  }

  setBodyVelocity(bodyId, linearVelocity, angularVelocity) {
    this._assertLive();
    this._world.setBodyVelocity(
      handleId(bodyId),
      linearVelocity,
      angularVelocity,
    );
  }

  applyImpulse(bodyId, impulse, worldPoint = null) {
    this._assertLive();
    this._world.applyImpulse(
      handleId(bodyId),
      impulse,
      worldPoint ?? undefined,
    );
  }

  applyForce(bodyId, force, worldPoint = null) {
    this._assertLive();
    this._world.applyForce(
      handleId(bodyId),
      force,
      worldPoint ?? undefined,
    );
  }

  raycastBatch(
    origins,
    directions,
    maxDistances,
    outBodyIds = null,
    outHits = null,
  ) {
    this._assertLive();
    this.raycastHitCount = this._world.raycastBatch(
      origins,
      directions,
      maxDistances,
      outBodyIds,
      outHits,
    );
    return this.raycastHitCount;
  }

  shapeCast(desc) {
    this._assertLive();
    return this._world.shapeCast(desc);
  }

  drainContactEvents() {
    this._assertLive();
    const result = this._world.drainContactEvents();
    this.contactEventCount = result.count;
    this.contactDroppedCount = result.droppedCount;
    return result;
  }

  getContactEvent(index) {
    return this._world.getContactEvent(index);
  }

  addConstraint(desc) {
    this._assertLive();
    const handle = this._world.createConstraint(desc);
    if (this._physics.isNative && !handle.id) {
      throw new Error(
        `CasimirPhysicsWorld createConstraint failed: ${
          this._physics.getLastError()?.message || 'unknown error'
        }`,
      );
    }
    if (handle.id) this._constraintHandles.add(handle);
    return handle.id;
  }

  removeConstraint(constraintId) {
    this._assertLive();
    const id = handleId(constraintId);
    this._world.removeConstraint(id);
    for (const handle of this._constraintHandles) {
      if (handle.id === id) this._constraintHandles.delete(handle);
    }
  }

  createCharacter(desc, mesh = null) {
    this._assertLive();
    const handle = this._world.createCharacter(desc);
    if (this._physics.isNative && !handle.id) {
      throw new Error(
        `CasimirPhysicsWorld createCharacter failed: ${
          this._physics.getLastError()?.message || 'unknown error'
        }`,
      );
    }
    if (mesh && handle.id) this._characterBindings.set(handle.id, mesh);
    return handle.id;
  }

  updateCharacter(characterId, fixedDeltaSeconds, desiredVelocity) {
    this._assertLive();
    const id = handleId(characterId);
    const state = this._world.updateCharacter(
      id,
      fixedDeltaSeconds,
      desiredVelocity,
    );
    const mesh = this._characterBindings.get(id);
    if (state && mesh) {
      setPosition(
        mesh.position,
        state.position[0],
        state.position[1],
        state.position[2],
      );
      const horizontalSpeed = Math.hypot(
        Number(desiredVelocity[0]) || 0,
        Number(desiredVelocity[2]) || 0,
      );
      let qx = Number(mesh.quaternion?.x) || 0;
      let qy = Number(mesh.quaternion?.y) || 0;
      let qz = Number(mesh.quaternion?.z) || 0;
      let qw = Number.isFinite(Number(mesh.quaternion?.w))
        ? Number(mesh.quaternion.w)
        : 1;
      if (horizontalSpeed > 1e-6) {
        const yaw = Math.atan2(desiredVelocity[0], desiredVelocity[2]);
        const halfYaw = yaw * 0.5;
        qx = 0;
        qy = Math.sin(halfYaw);
        qz = 0;
        qw = Math.cos(halfYaw);
        setQuaternion(mesh.quaternion, qx, qy, qz, qw);
      }
      if (typeof mesh.updateMatrixWorld === 'function') {
        mesh.updateMatrixWorld(true);
      } else {
        writePhysicsMatrix(
          mesh,
          state.position[0],
          state.position[1],
          state.position[2],
          qx,
          qy,
          qz,
          qw,
        );
      }
    }
    return state;
  }

  destroyCharacter(characterId) {
    this._assertLive();
    const id = handleId(characterId);
    this._characterBindings.delete(id);
    this._world.destroyCharacter(id);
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
      const stats = this._world.step(
        this.fixedTimeStep,
        1,
      );
      if (!stats) {
        this._accumulator = 0;
        throw new Error(
          `CasimirPhysicsWorld step failed: ${
            this._physics.getLastError()?.message || 'unknown error'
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
    publishRuntimeHealth({
      physicsErrorSeq: Number(this.lastStepStats?.errorSeq || 0),
    });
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
      this._world.readActiveTransforms(this._bodyIds, this._positions),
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
    this._shapeHandles.clear();
    this._constraintHandles.clear();
    this._characterBindings.clear();
    this._world.destroy();
  }

  _assertLive() {
    if (this._disposed) {
      throw new Error('CasimirPhysicsWorld has been disposed');
    }
  }
}
