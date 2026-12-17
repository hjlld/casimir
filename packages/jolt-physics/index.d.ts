/**
 * Names the vec3 values used by the Casimir SDK.
 */

export type Vec3 = readonly [number, number, number] | Float32Array;
/**
 * Names the quat values used by the Casimir SDK.
 */

export type Quat = readonly [number, number, number, number] | Float32Array;
/**
 * Names the world id values used by the Casimir SDK.
 */

export type WorldId = number;
/**
 * Names the shape id values used by the Casimir SDK.
 */

export type ShapeId = number;
/**
 * Names the body id values used by the Casimir SDK.
 */

export type BodyId = number;
/**
 * Names the constraint id values used by the Casimir SDK.
 */

export type ConstraintId = number;
/**
 * Names the character id values used by the Casimir SDK.
 */

export type CharacterId = number;
/**
 * Names the handle id values used by the Casimir SDK.
 */

export type HandleId<T> = T | { readonly id: T | 0 };

/**
 * Constants or factory values exported as MotionType.
 */

export const MotionType: Readonly<{ STATIC: 0; KINEMATIC: 1; DYNAMIC: 2 }>;
/**
 * Constants or factory values exported as ShapeType.
 */

export const ShapeType: Readonly<{
  BOX: 0; SPHERE: 1; CAPSULE: 2; CONVEX_HULL: 3; STATIC_MESH: 4;
}>;
/**
 * Constants or factory values exported as ConstraintType.
 */

export const ConstraintType: Readonly<{
  FIXED: 0; HINGE: 1; POINT: 2; DISTANCE: 3; SIX_DOF: 4;
}>;
/**
 * Constants or factory values exported as ContactEventType.
 */

export const ContactEventType: Readonly<{ ADDED: 1; PERSISTED: 2; REMOVED: 3 }>;
/**
 * Constants or factory values exported as GroundState.
 */

export const GroundState: Readonly<{
  ON_GROUND: 0; STEEP_GROUND: 1; NOT_SUPPORTED: 2; IN_AIR: 3;
}>;

/**
 * Defines the fields required to configure or inspect physics capabilities.
 */

export interface PhysicsCapabilities {
  /**
   * The struct size setting or value used by PhysicsCapabilities.
   */

  readonly structSize: number;
  /**
   * The abi version setting or value used by PhysicsCapabilities.
   */

  readonly abiVersion: number;
  /**
   * The jolt version setting or value used by PhysicsCapabilities.
   */

  readonly joltVersion: string;
  /**
   * The deterministic setting or value used by PhysicsCapabilities.
   */

  readonly deterministic: boolean;
  /**
   * The avx2 setting or value used by PhysicsCapabilities.
   */

  readonly avx2: boolean;
  /**
   * The max threads setting or value used by PhysicsCapabilities.
   */

  readonly maxThreads: number;
  /**
   * The supported shapes setting or value used by PhysicsCapabilities.
   */

  readonly supportedShapes: number;
}
/**
 * Defines the fields required to configure or inspect world options.
 */

export interface WorldOptions {
  /**
   * The max bodies setting or value used by WorldOptions.
   */

  maxBodies?: number;
  /**
   * The max body pairs setting or value used by WorldOptions.
   */

  maxBodyPairs?: number;
  /**
   * The max contact constraints setting or value used by WorldOptions.
   */

  maxContactConstraints?: number;
  /**
   * The temp Allocator Bytes value in bytes for WorldOptions.
   */

  tempAllocatorBytes?: number;
  /**
   * The max threads setting or value used by WorldOptions.
   */

  maxThreads?: number;
  /**
   * The gravity setting or value used by WorldOptions.
   */

  gravity?: Vec3;
  /**
   * The max rays setting or value used by WorldOptions.
   */

  maxRays?: number;
  /**
   * The max contact events setting or value used by WorldOptions.
   */

  maxContactEvents?: number;
}
interface BodyCommon {
  motionType?: 'static' | 'kinematic' | 'dynamic';
  position?: Vec3; rotation?: Quat; mass?: number; friction?: number;
  restitution?: number; linearDamping?: number; angularDamping?: number; isSensor?: boolean;
}
/**
 * Names the shape descriptor values used by the Casimir SDK.
 */

export type ShapeDescriptor =
  | { shapeType: 'box'; halfExtents: Vec3 }
  | { shapeType: 'sphere'; radius: number }
  | { shapeType: 'capsule'; radius: number; halfHeight: number }
  | { shapeType: 'convex_hull'; vertices: Float32Array }
  | { shapeType: 'static_mesh'; vertices: Float32Array; indices: Uint32Array };
/**
 * Names the body descriptor values used by the Casimir SDK.
 */

export type BodyDescriptor =
  | (BodyCommon & { shapeId: HandleId<ShapeId>; shapeType?: never })
  | (BodyCommon & ShapeDescriptor);
/**
 * Names the shape cast descriptor values used by the Casimir SDK.
 */

export type ShapeCastDescriptor =
  | { shapeType: 'box'; position: Vec3; rotation?: Quat; direction: Vec3; halfExtents: Vec3 }
  | { shapeType: 'sphere'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number }
  | { shapeType: 'capsule'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number; halfHeight: number }
  | { shapeId: HandleId<ShapeId>; shapeType?: never; position: Vec3; rotation?: Quat; direction: Vec3 };
/**
 * Defines the fields required to configure or inspect constraint descriptor.
 */

export interface ConstraintDescriptor {
  /**
   * Kind or type selected for this value.
   */

  type: 0 | 1 | 2 | 3 | 4;
  /**
   * The body a setting or value used by ConstraintDescriptor.
   */

  bodyA?: HandleId<BodyId> | 0;
  /**
   * The body b setting or value used by ConstraintDescriptor.
   */

  bodyB: HandleId<BodyId>;
  /**
   * The point a setting or value used by ConstraintDescriptor.
   */

  pointA: Vec3;
  /**
   * The point b setting or value used by ConstraintDescriptor.
   */

  pointB: Vec3;
  /**
   * The axis setting or value used by ConstraintDescriptor.
   */

  axis?: Vec3;
  /**
   * The secondary axis setting or value used by ConstraintDescriptor.
   */

  secondaryAxis?: Vec3;
  /**
   * The limit min setting or value used by ConstraintDescriptor.
   */

  limitMin?: number;
  /**
   * The limit max setting or value used by ConstraintDescriptor.
   */

  limitMax?: number;
  /**
   * The target velocity setting or value used by ConstraintDescriptor.
   */

  targetVelocity?: number;
  /**
   * The max force setting or value used by ConstraintDescriptor.
   */

  maxForce?: number;
  /**
   * The enable limits setting or value used by ConstraintDescriptor.
   */

  enableLimits?: boolean;
  /**
   * The enable motor setting or value used by ConstraintDescriptor.
   */

  enableMotor?: boolean;
}
/**
 * Defines the fields required to configure or inspect character descriptor.
 */

export interface CharacterDescriptor {
  /**
   * The radius setting or value used by CharacterDescriptor.
   */

  radius: number;
  /**
   * The half height setting or value used by CharacterDescriptor.
   */

  halfHeight: number;
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position: Vec3;
  /**
   * The max slope angle deg setting or value used by CharacterDescriptor.
   */

  maxSlopeAngleDeg?: number;
  /**
   * The mass setting or value used by CharacterDescriptor.
   */

  mass?: number;
  /**
   * The max strength setting or value used by CharacterDescriptor.
   */

  maxStrength?: number;
  /**
   * The step up height setting or value used by CharacterDescriptor.
   */

  stepUpHeight?: number;
}
/**
 * Defines the fields required to configure or inspect character state.
 */

export interface CharacterState {
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  readonly position: readonly [number, number, number];
  /**
   * The velocity setting or value used by CharacterState.
   */

  readonly velocity: readonly [number, number, number];
  /**
   * The ground normal setting or value used by CharacterState.
   */

  readonly groundNormal: readonly [number, number, number];
  /**
   * The ground state setting or value used by CharacterState.
   */

  readonly groundState: 0 | 1 | 2 | 3;
  /**
   * The ground body id setting or value used by CharacterState.
   */

  readonly groundBodyId: BodyId | 0;
}
/**
 * Defines the fields required to configure or inspect shape cast hit.
 */

export interface ShapeCastHit {
  /**
   * The hit setting or value used by ShapeCastHit.
   */

  readonly hit: boolean;
  /**
   * The body id setting or value used by ShapeCastHit.
   */

  readonly bodyId: BodyId | 0;
  /**
   * The fraction setting or value used by ShapeCastHit.
   */

  readonly fraction: number;
  /**
   * The point setting or value used by ShapeCastHit.
   */

  readonly point: readonly [number, number, number];
  /**
   * The normal setting or value used by ShapeCastHit.
   */

  readonly normal: readonly [number, number, number];
}
/**
 * Defines the fields required to configure or inspect contact event.
 */

export interface ContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * The body a setting or value used by ContactEvent.
   */

  readonly bodyA: BodyId;
  /**
   * The body b setting or value used by ContactEvent.
   */

  readonly bodyB: BodyId;
  /**
   * The point setting or value used by ContactEvent.
   */

  readonly point: readonly [number, number, number];
  /**
   * The normal setting or value used by ContactEvent.
   */

  readonly normal: readonly [number, number, number];
  /**
   * The impulse setting or value used by ContactEvent.
   */

  readonly impulse: number;
}
/**
 * Defines the fields required to configure or inspect step stats.
 */

export interface StepStats {
  /**
   * The active count setting or value used by StepStats.
   */

  readonly activeCount: number;
  /**
   * The total bodies setting or value used by StepStats.
   */

  readonly totalBodies: number;
  /**
   * The step ms setting or value used by StepStats.
   */

  readonly stepMs: number;
  /**
   * The error seq setting or value used by StepStats.
   */

  readonly errorSeq: number;
}
/**
 * Defines the fields required to configure or inspect raycast scratch.
 */

export interface RaycastScratch {
  /**
   * The origins setting or value used by RaycastScratch.
   */

  readonly origins: Float32Array;
  /**
   * The directions setting or value used by RaycastScratch.
   */

  readonly directions: Float32Array;
  /**
   * The max distances setting or value used by RaycastScratch.
   */

  readonly maxDistances: Float32Array;
  /**
   * The body ids setting or value used by RaycastScratch.
   */

  readonly bodyIds: Uint32Array;
  /**
   * The hits setting or value used by RaycastScratch.
   */

  readonly hits: Float32Array;
}

/**
 * Owned reference to a collision shape.
 */

export class ShapeHandle {
  /**
   * The id setting or value used by ShapeHandle.
   */

  readonly id: ShapeId | 0;
  /**
   * The destroyed setting or value used by ShapeHandle.
   */

  readonly destroyed: boolean;
  /**
   * Releases native resources held by this ShapeHandle.
   * @returns {void} Completes without returning a value.
   */
  destroy(): void;
}
/**
 * Owned reference to a rigid body.
 */

export class BodyHandle {
  /**
   * The id setting or value used by BodyHandle.
   */

  readonly id: BodyId | 0;
  /**
   * The destroyed setting or value used by BodyHandle.
   */

  readonly destroyed: boolean;
  /**
   * Releases native resources held by this BodyHandle.
   * @returns {void} Completes without returning a value.
   */
  destroy(): void;
}
/**
 * Owned reference to a joint or constraint.
 */

export class ConstraintHandle {
  /**
   * The id setting or value used by ConstraintHandle.
   */

  readonly id: ConstraintId | 0;
  /**
   * The destroyed setting or value used by ConstraintHandle.
   */

  readonly destroyed: boolean;
  /**
   * Releases native resources held by this ConstraintHandle.
   * @returns {void} Completes without returning a value.
   */
  destroy(): void;
}
/**
 * Owned reference to a virtual character.
 */

export class CharacterHandle {
  /**
   * The id setting or value used by CharacterHandle.
   */

  readonly id: CharacterId | 0;
  /**
   * The destroyed setting or value used by CharacterHandle.
   */

  readonly destroyed: boolean;
  /**
   * Releases native resources held by this CharacterHandle.
   * @returns {void} Completes without returning a value.
   */
  destroy(): void;
}

/**
 * Physics world containing owned bodies, constraints, characters, and query storage.
 */

export class JoltWorld {
  /**
   * The id setting or value used by JoltWorld.
   */

  readonly id: WorldId | 0;
  /**
   * Controls whether JoltWorld uses native.
   */

  readonly isNative: boolean;
  /**
   * The destroyed setting or value used by JoltWorld.
   */

  readonly destroyed: boolean;
  /**
   * The max rays setting or value used by JoltWorld.
   */

  readonly maxRays: number;
  /**
   * The max contact events setting or value used by JoltWorld.
   */

  readonly maxContactEvents: number;
  /**
   * The raycast scratch setting or value used by JoltWorld.
   */

  readonly raycastScratch: RaycastScratch;
  /**
   * The last contact count setting or value used by JoltWorld.
   */

  readonly lastContactCount: number;
  /**
   * The last contact dropped count setting or value used by JoltWorld.
   */

  readonly lastContactDroppedCount: number;
  /**
   * The last step stats setting or value used by JoltWorld.
   */

  readonly lastStepStats: StepStats;
  /**
   * Performs create shape for this JoltWorld.
   * @param {ShapeDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {ShapeHandle} Returns the result produced by the operation.
   */
  createShape(descriptor: ShapeDescriptor): ShapeHandle;
  /**
   * Releases native resources held by this JoltWorld.
   * @param {HandleId<ShapeId>} shape - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  destroyShape(shape: HandleId<ShapeId>): void;
  /**
   * Performs create body for this JoltWorld.
   * @param {BodyDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {BodyHandle} Returns the result produced by the operation.
   */
  createBody(descriptor: BodyDescriptor): BodyHandle;
  /**
   * Removes the identified item from this JoltWorld.
   * @param {HandleId<BodyId>} body - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeBody(body: HandleId<BodyId>): void;
  /**
   * Sets the body transform represented by this JoltWorld.
   * @param {HandleId<BodyId>} body - Input value consumed by this operation.
   * @param {Vec3} position - Position vector in the coordinate space documented by the owner.
   * @param {Quat} rotation - Rotation represented in the convention documented by the owner.
   * @param {boolean} activate - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  setBodyTransform(body: HandleId<BodyId>, position: Vec3, rotation: Quat, activate?: boolean): void;
  /**
   * Sets the body velocity represented by this JoltWorld.
   * @param {HandleId<BodyId>} body - Input value consumed by this operation.
   * @param {Vec3} linearVelocity - Input value consumed by this operation.
   * @param {Vec3} angularVelocity - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  setBodyVelocity(body: HandleId<BodyId>, linearVelocity: Vec3, angularVelocity: Vec3): void;
  /**
   * Performs apply impulse for this JoltWorld.
   * @param {HandleId<BodyId>} body - Input value consumed by this operation.
   * @param {Vec3} impulse - Input value consumed by this operation.
   * @param {Vec3 | null} worldPoint - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  applyImpulse(body: HandleId<BodyId>, impulse: Vec3, worldPoint?: Vec3 | null): void;
  /**
   * Performs apply force for this JoltWorld.
   * @param {HandleId<BodyId>} body - Input value consumed by this operation.
   * @param {Vec3} force - Input value consumed by this operation.
   * @param {Vec3 | null} worldPoint - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  applyForce(body: HandleId<BodyId>, force: Vec3, worldPoint?: Vec3 | null): void;
  /**
   * Performs raycast batch for this JoltWorld.
   * @param {Float32Array} origins - Input value consumed by this operation.
   * @param {Float32Array} directions - Input value consumed by this operation.
   * @param {Float32Array} maxDistances - Input value consumed by this operation.
   * @param {Uint32Array | null} outBodyIds - Input value consumed by this operation.
   * @param {Float32Array | null} outHits - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  raycastBatch(
    origins: Float32Array, directions: Float32Array, maxDistances: Float32Array,
    outBodyIds?: Uint32Array | null, outHits?: Float32Array | null,
  ): number;
  /**
   * Performs shape cast for this JoltWorld.
   * @param {ShapeCastDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {ShapeCastHit | null} Returns the result produced by the operation.
   */
  shapeCast(descriptor: ShapeCastDescriptor): ShapeCastHit | null;
  /**
   * Performs create constraint for this JoltWorld.
   * @param {ConstraintDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {ConstraintHandle} Returns the result produced by the operation.
   */
  createConstraint(descriptor: ConstraintDescriptor): ConstraintHandle;
  /**
   * Removes the identified item from this JoltWorld.
   * @param {HandleId<ConstraintId>} constraint - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeConstraint(constraint: HandleId<ConstraintId>): void;
  /**
   * Performs drain contact events for this JoltWorld.
   * @returns {Readonly<{ count: number; droppedCount: number }>} Returns the result produced by the operation.
   */
  drainContactEvents(): Readonly<{ count: number; droppedCount: number }>;
  /**
   * Returns the contact event represented by this JoltWorld.
   * @param {number} index - Input value consumed by this operation.
   * @returns {ContactEvent | null} Returns the result produced by the operation.
   */
  getContactEvent(index: number): ContactEvent | null;
  /**
   * Performs create character for this JoltWorld.
   * @param {CharacterDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {CharacterHandle} Returns the result produced by the operation.
   */
  createCharacter(descriptor: CharacterDescriptor): CharacterHandle;
  /**
   * Updates the character state of this JoltWorld.
   * @param {HandleId<CharacterId>} character - Input value consumed by this operation.
   * @param {number} fixedDeltaSeconds - Duration or time value in seconds.
   * @param {Vec3} desiredVelocity - Input value consumed by this operation.
   * @returns {CharacterState | null} Returns the result produced by the operation.
   */
  updateCharacter(character: HandleId<CharacterId>, fixedDeltaSeconds: number, desiredVelocity: Vec3): CharacterState | null;
  /**
   * Releases native resources held by this JoltWorld.
   * @param {HandleId<CharacterId>} character - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  destroyCharacter(character: HandleId<CharacterId>): void;
  /**
   * Performs step for this JoltWorld.
   * @param {number} fixedDeltaSeconds - Duration or time value in seconds.
   * @param {number} collisionSteps - Input value consumed by this operation.
   * @returns {StepStats} Returns the result produced by the operation.
   */
  step(fixedDeltaSeconds: number, collisionSteps?: number): StepStats;
  /**
   * Performs read active transforms for this JoltWorld.
   * @param {Uint32Array} bodyIds - Input value consumed by this operation.
   * @param {Float32Array} transforms - Input value consumed by this operation.
   * @returns {number} Returns the result produced by the operation.
   */
  readActiveTransforms(bodyIds: Uint32Array, transforms: Float32Array): number;
  /**
   * Returns the last error represented by this JoltWorld.
   * @returns {Readonly<{ seq: number; message: string }>} Returns the result produced by the operation.
   */
  getLastError(): Readonly<{ seq: number; message: string }>;
  /**
   * Releases native resources held by this JoltWorld.
   * @returns {void} Completes without returning a value.
   */
  destroy(): void;
}
/**
 * Factory for independent Jolt simulation worlds.
 */

export class JoltPhysics {
  /**
   * Controls whether JoltPhysics uses native.
   */

  readonly isNative: boolean;
  /**
   * The capabilities setting or value used by JoltPhysics.
   */

  readonly capabilities: PhysicsCapabilities | null;
  /**
   * Performs create world for this JoltPhysics.
   * @param {WorldOptions} options - Configuration consumed by this operation.
   * @returns {JoltWorld} Returns the result produced by the operation.
   */
  createWorld(options?: WorldOptions): JoltWorld;
  /**
   * Returns the last error represented by this JoltPhysics.
   * @returns {Readonly<{ seq: number; message: string }>} Returns the result produced by the operation.
   */
  getLastError(): Readonly<{ seq: number; message: string }>;
}
/**
 * Reports whether the current host provides native physics.
 */

export function isNativePhysicsSupported(): boolean;
/**
 * Returns native physics capabilities.
 */

export function getPhysicsCapabilities(): PhysicsCapabilities | null;
/**
 * Returns the shared physics factory.
 */

export function requestPhysics(): JoltPhysics;
