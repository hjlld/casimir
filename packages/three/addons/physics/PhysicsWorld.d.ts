import type { Object3D } from '@casimir-gpu/three';
import type {
  BodyDescriptor, BodyHandle, CharacterHandle, CharacterState, ConstraintHandle,
  JoltPhysics, JoltWorld, ShapeDescriptor, Vec3,
} from '@casimir-gpu/jolt-physics';

export interface PhysicsBodyOptions {
  motionType?: 'static' | 'kinematic' | 'dynamic' | 0 | 1 | 2;
  shapeType?: 'box' | 'sphere' | 'convexHull' | 'convex' | 'staticMesh' | 'mesh' | number;
  collisionShape?: PhysicsBodyOptions['shapeType'];
  position?: Vec3;
  rotation?: readonly [number, number, number, number] | Float32Array;
  mass?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  isSensor?: boolean;
  sensor?: boolean;
  geometry?: unknown;
}

export interface PhysicsBodyEntry {
  readonly body: BodyHandle;
  readonly shape: unknown;
  readonly object: Object3D;
  readonly motionType: 0 | 1 | 2;
  readonly motionName: 'static' | 'kinematic' | 'dynamic';
  readonly sensor: boolean;
}

export interface PhysicsConstraintOptions {
  type?: 'fixed' | 'hinge' | 'point' | 'distance' | 'sixDOF' | 0 | 1 | 2 | 3 | 4;
  bodyA?: PhysicsBodyEntry | BodyHandle | Object3D;
  bodyB?: PhysicsBodyEntry | BodyHandle | Object3D;
  pointA?: Vec3;
  pointB?: Vec3;
  axis?: Vec3;
  secondaryAxis?: Vec3;
  limitMin?: number;
  limitMax?: number;
  targetVelocity?: number;
  maxForce?: number;
  enableLimits?: boolean;
  enableMotor?: boolean;
}

export interface PhysicsCharacterOptions {
  radius?: number;
  halfHeight?: number;
  position?: Vec3;
  maxSlopeAngleDeg?: number;
  mass?: number;
  maxStrength?: number;
  stepUpHeight?: number;
}

export interface PhysicsContactEvent {
  readonly type: 1 | 2 | 3;
  readonly typeName: 'added' | 'persisted' | 'removed' | 'unknown';
  readonly bodyA: PhysicsBodyEntry | null;
  readonly bodyB: PhysicsBodyEntry | null;
  readonly objectA: Object3D | null;
  readonly objectB: Object3D | null;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
  readonly impulse: number;
}

export interface PhysicsRaycastHit {
  readonly hit: true;
  readonly body: PhysicsBodyEntry | null;
  readonly object: Object3D | null;
  readonly distance: number;
  readonly fraction: number;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export class PhysicsWorld {
  constructor(options?: Record<string, unknown> & { physics?: JoltPhysics; world?: JoltWorld });
  readonly world: JoltWorld;
  readonly isNative: boolean;
  readonly bodies: readonly PhysicsBodyEntry[];
  readonly disposed: boolean;
  readonly lastStepStats: unknown;
  readonly lastContacts: readonly PhysicsContactEvent[];
  addBody(object3d: Object3D, options?: PhysicsBodyOptions): PhysicsBodyEntry;
  removeBody(entry: PhysicsBodyEntry | BodyHandle): boolean;
  addConstraint(description: PhysicsConstraintOptions): ConstraintHandle;
  removeConstraint(handle: ConstraintHandle | number): boolean;
  createCharacter(object3d: Object3D, description?: PhysicsCharacterOptions): CharacterHandle;
  updateCharacter(
    handle: CharacterHandle | number, deltaSeconds: number, velocity?: Vec3,
  ): CharacterState | null;
  onContact(callback: (event: PhysicsContactEvent) => void): () => boolean;
  raycast(origin: Vec3, direction: Vec3, maxDistance?: number): PhysicsRaycastHit | null;
  step(deltaSeconds: number, collisionSteps?: number): {
    syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number;
  };
  dispose(): void;
}

export default PhysicsWorld;
