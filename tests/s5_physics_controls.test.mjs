import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, PerspectiveCamera, Vector3,
} from '@casimir-gpu/three';
import PhysicsWorld from '@casimir-gpu/three/addons/physics/PhysicsWorld';
import OrbitControls from '@casimir-gpu/three/addons/controls/OrbitControls';

class FakeWorld {
  constructor() {
    this.isNative = true;
    this.lastStepStats = { activeCount: 1, totalBodies: 1, stepMs: 0.1, errorSeq: 0 };
    this.shapes = [];
    this.bodies = [];
    this.constraints = [];
    this.characters = [];
    this.pose = new Float32Array([1.5, -0.5, 2, 0, 0, 0, 1]);
    this.destroyed = false;
  }

  createShape(desc) {
    const id = this.shapes.length + 1;
    this.shapes.push(desc);
    return { id, destroy: () => {} };
  }

  createBody(desc) {
    const id = this.bodies.length + 1;
    this.bodies.push(desc);
    return { id, destroy: () => {} };
  }

  createConstraint(desc) {
    const id = this.constraints.length + 1;
    this.constraints.push(desc);
    return { id, destroy: () => {} };
  }

  createCharacter(desc) {
    const id = this.characters.length + 1;
    this.characters.push(desc);
    return { id, destroy: () => {} };
  }

  updateCharacter() {
    return {
      position: [3, 1, -2], velocity: [0, 0, 0], groundNormal: [0, 1, 0],
      groundState: 0, groundBodyId: 1,
    };
  }

  step() { return this.lastStepStats; }

  readActiveTransforms(ids, output) {
    output.set(this.pose);
    ids[0] = 2;
    return 1;
  }

  drainContactEvents() { return { count: 1, droppedCount: 0 }; }

  getContactEvent() {
    return {
      type: 1, bodyA: 1, bodyB: 2, point: [0.5, 0, 0],
      normal: [0, 1, 0], impulse: 2.5,
    };
  }

  raycastBatch(origins, directions, distances, ids, hits) {
    ids[0] = 2;
    hits.set([1, 0.25, origins[0], origins[1], origins[2] - 2.5, 0, 1, 0]);
    return 1;
  }

  destroy() { this.destroyed = true; }
}

function syntheticElement() {
  const listeners = new Map();
  return {
    clientHeight: 600,
    listeners,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
    emit(type, event = {}) {
      for (const listener of listeners.get(type) || []) listener(event);
    },
  };
}

test('PhysicsWorld extracts shapes, syncs poses, constraints, contacts and raycasts', () => {
  const world = new FakeWorld();
  const physics = new PhysicsWorld({ physics: {}, world });
  const floor = new Mesh(new BoxGeometry(4, 1, 4));
  floor.position.set(0, -1, 0);
  const floorEntry = world && physics.addBody(floor, {
    motionType: 'static', friction: 0.8, isSensor: true,
  });
  assert.deepEqual(world.shapes[0].halfExtents, [2, 0.5, 2]);
  assert.equal(world.bodies[0].isSensor, true);
  assert.equal(floorEntry.motionName, 'static');
  assert.equal(physics.bodyCount, 1);

  const triangles = new BufferGeometry();
  triangles.setAttribute('position', new Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1,
  ], 3));
  triangles.setIndex([0, 1, 2]);
  const solid = new Mesh(triangles);
  const solidEntry = physics.addBody(solid, { shapeType: 'convexHull' });
  assert.equal(world.shapes[1].shapeType, 'convex_hull');
  const terrain = new Mesh(triangles);
  physics.addBody(terrain, { motionType: 'static' });
  assert.equal(world.shapes[2].shapeType, 'static_mesh');

  const events = [];
  const stop = physics.onContact((event) => events.push(event));
  const stats = physics.step(1 / 60, 2);
  assert.equal(stats.syncedBodies, 1);
  assert.ok(Math.abs(solidEntry.object.position.x - 1.5) < 1e-6);
  assert.ok(Math.abs(solidEntry.object.position.y + 0.5) < 1e-6);
  assert.equal(events.length, 1);
  assert.equal(events[0].typeName, 'added');
  assert.equal(events[0].objectA, floor);
  assert.equal(events[0].objectB, solid);
  assert.equal(events[0].impulse, 2.5);
  stop();

  const joint = physics.addConstraint({
    type: 'hinge', bodyA: solidEntry, bodyB: floorEntry, axis: [0, 1, 0],
  });
  assert.equal(world.constraints[0].type, 1);
  assert.equal(world.constraints[0].bodyA.id, solidEntry.body.id);
  assert.ok(joint.id > 0);
  assert.equal(physics.constraintCount, 1);

  const hit = physics.raycast([0, 0, 0], [0, 0, -1], 10);
  assert.equal(hit.object, solid);
  assert.equal(hit.distance, 2.5);
  assert.deepEqual(hit.normal, [0, 1, 0]);

  const characterObject = new Mesh();
  const character = physics.createCharacter(characterObject, { radius: 0.4 });
  const state = physics.updateCharacter(character, 1 / 60, [1, 0, 0]);
  assert.equal(state.groundState, 0);
  assert.equal(characterObject.position.x, 3);
  assert.equal(characterObject.position.z, -2);

  assert.equal(physics.removeConstraint(joint), true);
  assert.equal(physics.constraintCount, 0);
  assert.equal(physics.removeBody(solidEntry), true);
  assert.equal(physics.bodyCount, 2);
  physics.dispose();
  assert.equal(world.destroyed, true);
  assert.equal(physics.disposed, true);
  assert.throws(() => physics.step(1 / 60), /disposed/);
});

test('OrbitControls supports synthetic pointer, wheel, damping, limits and cleanup', () => {
  const camera = new PerspectiveCamera(60, 4 / 3, 0.1, 100);
  camera.position.set(0, 0, 5);
  const element = syntheticElement();
  const controls = new OrbitControls(camera, element);
  let changes = 0;
  controls.addEventListener('change', () => { changes++; });
  controls.enableDamping = true;
  controls.dampingFactor = 0.2;
  controls.minDistance = 2;
  controls.maxDistance = 8;
  controls.maxPolarAngle = Math.PI * 0.75;

  element.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
  element.emit('pointermove', { pointerId: 1, clientX: 110, clientY: -10 });
  element.emit('pointerup', { pointerId: 1 });
  assert.equal(controls.update(1 / 60), true);
  assert.ok(camera.position.x < -0.1, 'horizontal rotation must move the camera');
  const rotated = camera.position.clone();
  for (let i = 0; i < 240; i++) controls.update(1 / 60);
  assert.ok(camera.position.distanceTo(rotated) > 0.05, 'damping must continue converging');

  const radiusBefore = camera.position.length();
  element.emit('wheel', { deltaY: -100, preventDefault() {} });
  controls.update(1 / 60);
  assert.ok(camera.position.length() < radiusBefore, 'negative wheel delta must zoom in');
  controls.wheel({ deltaY: 100000 });
  controls.update(1 / 60);
  assert.ok(camera.position.distanceTo(controls.target) <= controls.maxDistance + 1e-6);
  controls.minDistance = 3;
  controls.wheel({ deltaY: -100000 });
  controls.update(1 / 60);
  assert.ok(camera.position.distanceTo(controls.target) >= 3 - 1e-6);

  const targetBefore = controls.target.clone();
  const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  controls.enableDamping = false;
  controls.pan(20, 0);
  controls.update();
  assert.ok(controls.target.clone().sub(targetBefore).dot(right) < -0.01);

  const targetBeforeMousePan = controls.target.clone();
  element.emit('pointerdown', { pointerId: 2, button: 2, clientX: 20, clientY: 20 });
  element.emit('pointermove', { pointerId: 2, clientX: 50, clientY: 20 });
  element.emit('pointerup', { pointerId: 2 });
  controls.update();
  assert.ok(controls.target.distanceTo(targetBeforeMousePan) > 0.01);

  controls.maxDistance = 100;
  controls.minDistance = 1;
  const pinchRadius = camera.position.distanceTo(controls.target);
  element.emit('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 100, clientY: 100 });
  element.emit('pointerdown', { pointerId: 4, pointerType: 'touch', clientX: 200, clientY: 100 });
  element.emit('pointermove', { pointerId: 4, pointerType: 'touch', clientX: 120, clientY: 100 });
  element.emit('pointermove', { pointerId: 4, pointerType: 'touch', clientX: 140, clientY: 100 });
  element.emit('pointerup', { pointerId: 3 });
  element.emit('pointerup', { pointerId: 4 });
  controls.update();
  assert.ok(camera.position.distanceTo(controls.target) < pinchRadius);

  controls.autoRotate = true;
  const beforeAuto = camera.position.clone();
  controls.update(0.25);
  assert.ok(camera.position.distanceTo(beforeAuto) > 0.01);
  assert.ok(changes > 0);
  controls.dispose();
  let listenerCount = 0;
  for (const set of element.listeners.values()) listenerCount += set.size;
  assert.equal(listenerCount, 0);
  assert.equal(controls.update(), false);
});
