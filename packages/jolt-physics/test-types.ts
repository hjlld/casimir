import {
  CASIMIR_PHYSICS_CONSTRAINT,
  CASIMIR_PHYSICS_GROUND_STATE,
  CASIMIR_PHYSICS_SHAPE,
  type CasimirPhysicsBodyId,
  type CasimirPhysicsCharacterState,
  type CasimirPhysicsWorldId,
  isNativePhysicsAvailable,
  requestCasimirPhysics,
} from './index.js';

const physics = requestCasimirPhysics();
const native: boolean = isNativePhysicsAvailable();
const world = physics.createWorld({
  maxBodies: 1024,
  maxRays: 256,
  maxContactEvents: 1024,
});
const worldId: CasimirPhysicsWorldId | 0 = world.id;
void worldId;

const shape = world.createShape({
  shapeType: 'box',
  halfExtents: [0.5, 0.5, 0.5],
});
if (!shape.id) throw new Error('native shape unavailable');
const body = world.createBody({
  shapeId: shape.id,
  motionType: 'dynamic',
  position: [0, 2, 0],
  rotation: [0, 0, 0, 1],
  mass: 1,
});
const bodyId: CasimirPhysicsBodyId | 0 = body.id;
void bodyId;
if (!body.id) throw new Error('native body unavailable');
world.applyForce(body, [1, 0, 0]);
world.applyImpulse(body, [0, 1, 0]);
world.step(1 / 60);

const origins = new Float32Array([0, 3, 0]);
const directions = new Float32Array([0, -1, 0]);
const distances = new Float32Array(1);
const hitCount: number = world.raycastBatch(
  origins,
  directions,
  distances,
);
void hitCount;

const hinge = world.createConstraint({
  type: CASIMIR_PHYSICS_CONSTRAINT.HINGE,
  bodyA: 0,
  bodyB: body.id,
  pointA: [0, 2, 0],
  pointB: [0, 2, 0],
  axis: [0, 0, 1],
});
hinge.destroy();

const character = world.createCharacter({
  radius: 0.3,
  halfHeight: 0.45,
  position: [0, 0.1, 0],
  stepUpHeight: 0.35,
});
const state: CasimirPhysicsCharacterState | null =
  world.updateCharacter(character, 1 / 60, [1, 0, 0]);
if (state) {
  const grounded: boolean =
    state.groundState === CASIMIR_PHYSICS_GROUND_STATE.ON_GROUND;
  void grounded;
}
world.drainContactEvents();
world.destroyShape(shape);
world.removeBody(body);
world.destroyCharacter(character);
world.destroy();

const sphere = CASIMIR_PHYSICS_SHAPE.SPHERE;
void sphere;
void native;

// @ts-expect-error Static meshes require both vertices and indices.
world.createShape({ shapeType: 'static_mesh', vertices: new Float32Array() });
