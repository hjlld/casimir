export type Vec3 = readonly [number, number, number] | Float32Array;
export type Quat = readonly [number, number, number, number] | Float32Array;
export type WorldId = number;
export type ShapeId = number;
export type BodyId = number;
export type ConstraintId = number;
export type CharacterId = number;
export type HandleId<T> = T | { readonly id: T | 0 };

export const MotionType: Readonly<{ STATIC: 0; KINEMATIC: 1; DYNAMIC: 2 }>;
export const ShapeType: Readonly<{
  BOX: 0; SPHERE: 1; CAPSULE: 2; CONVEX_HULL: 3; STATIC_MESH: 4;
}>;
export const ConstraintType: Readonly<{
  FIXED: 0; HINGE: 1; POINT: 2; DISTANCE: 3; SIX_DOF: 4;
}>;
export const ContactEventType: Readonly<{ ADDED: 1; PERSISTED: 2; REMOVED: 3 }>;
export const GroundState: Readonly<{
  ON_GROUND: 0; STEEP_GROUND: 1; NOT_SUPPORTED: 2; IN_AIR: 3;
}>;

export interface PhysicsCapabilities {
  readonly structSize: number; readonly abiVersion: number;
  readonly joltVersion: string; readonly deterministic: boolean;
  readonly avx2: boolean; readonly maxThreads: number;
  readonly supportedShapes: number;
}
export interface WorldOptions {
  maxBodies?: number; maxBodyPairs?: number; maxContactConstraints?: number;
  tempAllocatorBytes?: number; maxThreads?: number; gravity?: Vec3;
  maxRays?: number; maxContactEvents?: number;
}
interface BodyCommon {
  motionType?: 'static' | 'kinematic' | 'dynamic';
  position?: Vec3; rotation?: Quat; mass?: number; friction?: number;
  restitution?: number; linearDamping?: number; angularDamping?: number; isSensor?: boolean;
}
export type ShapeDescriptor =
  | { shapeType: 'box'; halfExtents: Vec3 }
  | { shapeType: 'sphere'; radius: number }
  | { shapeType: 'capsule'; radius: number; halfHeight: number }
  | { shapeType: 'convex_hull'; vertices: Float32Array }
  | { shapeType: 'static_mesh'; vertices: Float32Array; indices: Uint32Array };
export type BodyDescriptor =
  | (BodyCommon & { shapeId: HandleId<ShapeId>; shapeType?: never })
  | (BodyCommon & ShapeDescriptor);
export type ShapeCastDescriptor =
  | { shapeType: 'box'; position: Vec3; rotation?: Quat; direction: Vec3; halfExtents: Vec3 }
  | { shapeType: 'sphere'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number }
  | { shapeType: 'capsule'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number; halfHeight: number }
  | { shapeId: HandleId<ShapeId>; shapeType?: never; position: Vec3; rotation?: Quat; direction: Vec3 };
export interface ConstraintDescriptor {
  type: 0 | 1 | 2 | 3 | 4; bodyA?: HandleId<BodyId> | 0; bodyB: HandleId<BodyId>;
  pointA: Vec3; pointB: Vec3; axis?: Vec3; secondaryAxis?: Vec3;
  limitMin?: number; limitMax?: number; targetVelocity?: number; maxForce?: number;
  enableLimits?: boolean; enableMotor?: boolean;
}
export interface CharacterDescriptor {
  radius: number; halfHeight: number; position: Vec3;
  maxSlopeAngleDeg?: number; mass?: number; maxStrength?: number; stepUpHeight?: number;
}
export interface CharacterState {
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
  readonly groundNormal: readonly [number, number, number];
  readonly groundState: 0 | 1 | 2 | 3;
  readonly groundBodyId: BodyId | 0;
}
export interface ShapeCastHit {
  readonly hit: boolean; readonly bodyId: BodyId | 0;
  readonly fraction: number; readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}
export interface ContactEvent {
  readonly type: 1 | 2 | 3; readonly bodyA: BodyId; readonly bodyB: BodyId;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number]; readonly impulse: number;
}
export interface StepStats {
  readonly activeCount: number; readonly totalBodies: number;
  readonly stepMs: number; readonly errorSeq: number;
}
export interface RaycastScratch {
  readonly origins: Float32Array; readonly directions: Float32Array;
  readonly maxDistances: Float32Array; readonly bodyIds: Uint32Array;
  readonly hits: Float32Array;
}

export class ShapeHandle {
  readonly id: ShapeId | 0; readonly destroyed: boolean; destroy(): void;
}
export class BodyHandle {
  readonly id: BodyId | 0; readonly destroyed: boolean; destroy(): void;
}
export class ConstraintHandle {
  readonly id: ConstraintId | 0; readonly destroyed: boolean; destroy(): void;
}
export class CharacterHandle {
  readonly id: CharacterId | 0; readonly destroyed: boolean; destroy(): void;
}

export class JoltWorld {
  readonly id: WorldId | 0;
  readonly isNative: boolean;
  readonly destroyed: boolean;
  readonly maxRays: number;
  readonly maxContactEvents: number;
  readonly raycastScratch: RaycastScratch;
  readonly lastContactCount: number;
  readonly lastContactDroppedCount: number;
  readonly lastStepStats: StepStats;
  createShape(descriptor: ShapeDescriptor): ShapeHandle;
  destroyShape(shape: HandleId<ShapeId>): void;
  createBody(descriptor: BodyDescriptor): BodyHandle;
  removeBody(body: HandleId<BodyId>): void;
  setBodyTransform(body: HandleId<BodyId>, position: Vec3, rotation: Quat, activate?: boolean): void;
  setBodyVelocity(body: HandleId<BodyId>, linearVelocity: Vec3, angularVelocity: Vec3): void;
  applyImpulse(body: HandleId<BodyId>, impulse: Vec3, worldPoint?: Vec3 | null): void;
  applyForce(body: HandleId<BodyId>, force: Vec3, worldPoint?: Vec3 | null): void;
  raycastBatch(
    origins: Float32Array, directions: Float32Array, maxDistances: Float32Array,
    outBodyIds?: Uint32Array | null, outHits?: Float32Array | null,
  ): number;
  shapeCast(descriptor: ShapeCastDescriptor): ShapeCastHit | null;
  createConstraint(descriptor: ConstraintDescriptor): ConstraintHandle;
  removeConstraint(constraint: HandleId<ConstraintId>): void;
  drainContactEvents(): Readonly<{ count: number; droppedCount: number }>;
  getContactEvent(index: number): ContactEvent | null;
  createCharacter(descriptor: CharacterDescriptor): CharacterHandle;
  updateCharacter(character: HandleId<CharacterId>, fixedDeltaSeconds: number, desiredVelocity: Vec3): CharacterState | null;
  destroyCharacter(character: HandleId<CharacterId>): void;
  step(fixedDeltaSeconds: number, collisionSteps?: number): StepStats;
  readActiveTransforms(bodyIds: Uint32Array, transforms: Float32Array): number;
  getLastError(): Readonly<{ seq: number; message: string }>;
  destroy(): void;
}
export class JoltPhysics {
  readonly isNative: boolean;
  readonly capabilities: PhysicsCapabilities | null;
  createWorld(options?: WorldOptions): JoltWorld;
  getLastError(): Readonly<{ seq: number; message: string }>;
}
export function isNativePhysicsSupported(): boolean;
export function getPhysicsCapabilities(): PhysicsCapabilities | null;
export function requestPhysics(): JoltPhysics;
