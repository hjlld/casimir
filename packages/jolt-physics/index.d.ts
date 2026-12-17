/**
 * Type used for vec3 values in the Casimir SDK.
 */

export type Vec3 = readonly [number, number, number] | Float32Array;
/**
 * Type used for quat values in the Casimir SDK.
 */

export type Quat = readonly [number, number, number, number] | Float32Array;
/**
 * Type used for world ID values in the Casimir SDK.
 */

export type WorldId = number;
/**
 * Type used for shape ID values in the Casimir SDK.
 */

export type ShapeId = number;
/**
 * Type used for body ID values in the Casimir SDK.
 */

export type BodyId = number;
/**
 * Type used for constraint ID values in the Casimir SDK.
 */

export type ConstraintId = number;
/**
 * Type used for character ID values in the Casimir SDK.
 */

export type CharacterId = number;
/**
 * Type used for handle ID values in the Casimir SDK.
 */

export type HandleId<T> = T | { readonly id: T | 0 };

/**
 * Named numeric values exposed as MotionType.
 */

export const MotionType: Readonly<{ STATIC: 0; KINEMATIC: 1; DYNAMIC: 2 }>;
/**
 * Named numeric values exposed as ShapeType.
 */

export const ShapeType: Readonly<{
  BOX: 0; SPHERE: 1; CAPSULE: 2; CONVEX_HULL: 3; STATIC_MESH: 4;
}>;
/**
 * Named numeric values exposed as ConstraintType.
 */

export const ConstraintType: Readonly<{
  FIXED: 0; HINGE: 1; POINT: 2; DISTANCE: 3; SIX_DOF: 4;
}>;
/**
 * Named numeric values exposed as ContactEventType.
 */

export const ContactEventType: Readonly<{ ADDED: 1; PERSISTED: 2; REMOVED: 3 }>;
/**
 * Named numeric values exposed as GroundState.
 */

export const GroundState: Readonly<{
  ON_GROUND: 0; STEEP_GROUND: 1; NOT_SUPPORTED: 2; IN_AIR: 3;
}>;

/**
 * Related data structure.
 */

export interface PhysicsCapabilities {
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly structSize: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly abiVersion: number;
  /**
   * Text associated with the owning declaration.
   */

  readonly joltVersion: string;
  /**
   * deterministic bound used by PhysicsCapabilities.
   */

  readonly deterministic: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  readonly avx2: boolean;
  /**
   * max threads bound used by PhysicsCapabilities.
   */

  readonly maxThreads: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly supportedShapes: number;
}
/**
 * Configuration values accepted by world.
 */

export interface WorldOptions {
  /**
   * max bodies bound used by WorldOptions.
   */

  maxBodies?: number;
  /**
   * max body pairs bound used by WorldOptions.
   */

  maxBodyPairs?: number;
  /**
   * max contact constraints bound used by WorldOptions.
   */

  maxContactConstraints?: number;
  /**
   * The temp Allocator Bytes value in bytes for WorldOptions.
   */

  tempAllocatorBytes?: number;
  /**
   * max threads bound used by WorldOptions.
   */

  maxThreads?: number;
  /**
   * Value stored by the owning declaration.
   */

  gravity?: Vec3;
  /**
   * max rays bound used by WorldOptions.
   */

  maxRays?: number;
  /**
   * max contact events bound used by WorldOptions.
   */

  maxContactEvents?: number;
}
interface BodyCommon {
  motionType?: 'static' | 'kinematic' | 'dynamic';
  position?: Vec3; rotation?: Quat; mass?: number; friction?: number;
  restitution?: number; linearDamping?: number; angularDamping?: number; isSensor?: boolean;
}
/**
 * Type used for shape descriptor values in the Casimir SDK.
 */

export type ShapeDescriptor =
  | { shapeType: 'box'; halfExtents: Vec3 }
  | { shapeType: 'sphere'; radius: number }
  | { shapeType: 'capsule'; radius: number; halfHeight: number }
  | { shapeType: 'convex_hull'; vertices: Float32Array }
  | { shapeType: 'static_mesh'; vertices: Float32Array; indices: Uint32Array };
/**
 * Type used for body descriptor values in the Casimir SDK.
 */

export type BodyDescriptor =
  | (BodyCommon & { shapeId: HandleId<ShapeId>; shapeType?: never })
  | (BodyCommon & ShapeDescriptor);
/**
 * Type used for shape cast descriptor values in the Casimir SDK.
 */

export type ShapeCastDescriptor =
  | { shapeType: 'box'; position: Vec3; rotation?: Quat; direction: Vec3; halfExtents: Vec3 }
  | { shapeType: 'sphere'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number }
  | { shapeType: 'capsule'; position: Vec3; rotation?: Quat; direction: Vec3; radius: number; halfHeight: number }
  | { shapeId: HandleId<ShapeId>; shapeType?: never; position: Vec3; rotation?: Quat; direction: Vec3 };
/**
 * Describes the constraint values consumed by the native API.
 */

export interface ConstraintDescriptor {
  /**
   * Kind or type selected for this value.
   */

  type: 0 | 1 | 2 | 3 | 4;
  /**
   * Selected value carried by the owning declaration.
   */

  bodyA?: HandleId<BodyId> | 0;
  /**
   * Value stored by the owning declaration.
   */

  bodyB: HandleId<BodyId>;
  /**
   * Value stored by the owning declaration.
   */

  pointA: Vec3;
  /**
   * Value stored by the owning declaration.
   */

  pointB: Vec3;
  /**
   * Value stored by the owning declaration.
   */

  axis?: Vec3;
  /**
   * Value stored by the owning declaration.
   */

  secondaryAxis?: Vec3;
  /**
   * limit min bound used by ConstraintDescriptor.
   */

  limitMin?: number;
  /**
   * limit max bound used by ConstraintDescriptor.
   */

  limitMax?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  targetVelocity?: number;
  /**
   * max force bound used by ConstraintDescriptor.
   */

  maxForce?: number;
  /**
   * Boolean option for the owning declaration.
   */

  enableLimits?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  enableMotor?: boolean;
}
/**
 * Describes the character values consumed by the native API.
 */

export interface CharacterDescriptor {
  /**
   * Radius in scene units.
   */

  radius: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  halfHeight: number;
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position: Vec3;
  /**
   * max slope angle deg bound used by CharacterDescriptor.
   */

  maxSlopeAngleDeg?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  mass?: number;
  /**
   * max strength bound used by CharacterDescriptor.
   */

  maxStrength?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  stepUpHeight?: number;
}
/**
 * Result returned by this operation.
 */

export interface CharacterState {
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  readonly position: readonly [number, number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly velocity: readonly [number, number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly groundNormal: readonly [number, number, number];
  /**
   * Selected value carried by the owning declaration.
   */

  readonly groundState: 0 | 1 | 2 | 3;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly groundBodyId: BodyId | 0;
}
/**
 * Related data structure.
 */

export interface ShapeCastHit {
  /**
   * Boolean option for the owning declaration.
   */

  readonly hit: boolean;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly bodyId: BodyId | 0;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly fraction: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly point: readonly [number, number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly normal: readonly [number, number, number];
}
/**
 * Related data structure.
 */

export interface ContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * Value stored by the owning declaration.
   */

  readonly bodyA: BodyId;
  /**
   * Value stored by the owning declaration.
   */

  readonly bodyB: BodyId;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly point: readonly [number, number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly normal: readonly [number, number, number];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly impulse: number;
}
/**
 * Result returned by this operation.
 */

export interface StepStats {
  /**
   * Number of active values represented by StepStats.
   */

  readonly activeCount: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly totalBodies: number;
  /**
   * step time in milliseconds.
   */

  readonly stepMs: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly errorSeq: number;
}
/**
 * Related data structure.
 */

export interface RaycastScratch {
  /**
   * Value stored by the owning declaration.
   */

  readonly origins: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly directions: Float32Array;
  /**
   * max distances bound used by RaycastScratch.
   */

  readonly maxDistances: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly bodyIds: Uint32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly hits: Float32Array;
}

/**
 * Owned reference to a collision shape.
 */

export class ShapeHandle {
  /**
   * Stable identifier.
   */

  readonly id: ShapeId | 0;
  /**
   * Boolean option for the owning declaration.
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
   * Stable identifier.
   */

  readonly id: BodyId | 0;
  /**
   * Boolean option for the owning declaration.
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
   * Stable identifier.
   */

  readonly id: ConstraintId | 0;
  /**
   * Boolean option for the owning declaration.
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
   * Stable identifier.
   */

  readonly id: CharacterId | 0;
  /**
   * Boolean option for the owning declaration.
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
   * Stable identifier.
   */

  readonly id: WorldId | 0;
  /**
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  readonly destroyed: boolean;
  /**
   * max rays bound used by JoltWorld.
   */

  readonly maxRays: number;
  /**
   * max contact events bound used by JoltWorld.
   */

  readonly maxContactEvents: number;
  /**
   * Value stored by the owning declaration.
   */

  readonly raycastScratch: RaycastScratch;
  /**
   * Number of last contact values represented by JoltWorld.
   */

  readonly lastContactCount: number;
  /**
   * Number of last contact dropped values represented by JoltWorld.
   */

  readonly lastContactDroppedCount: number;
  /**
   * Value stored by the owning declaration.
   */

  readonly lastStepStats: StepStats;
  /**
   * Creates a shape for JoltWorld.
   * @param {ShapeDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {ShapeHandle} Returns the ShapeHandle value produced by the member.
   */
  createShape(descriptor: ShapeDescriptor): ShapeHandle;
  /**
   * Releases native resources held by this JoltWorld.
   * @param {HandleId<ShapeId>} shape - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  destroyShape(shape: HandleId<ShapeId>): void;
  /**
   * Creates a body for JoltWorld.
   * @param {BodyDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {BodyHandle} Returns the BodyHandle value produced by the member.
   */
  createBody(descriptor: BodyDescriptor): BodyHandle;
  /**
   * Removes the identified item from this JoltWorld.
   * @param {HandleId<BodyId>} body - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeBody(body: HandleId<BodyId>): void;
  /**
   * Sets the body transform represented by this JoltWorld.
   * @param {HandleId<BodyId>} body - Input accepted by this operation.
   * @param {Vec3} position - Position vector in the coordinate space documented by the owner.
   * @param {Quat} rotation - Rotation represented in the convention documented by the owner.
   * @param {boolean} [activate] - Whether activate is enabled for this operation.
   * @returns {void} Completes without returning a value.
   */
  setBodyTransform(body: HandleId<BodyId>, position: Vec3, rotation: Quat, activate?: boolean): void;
  /**
   * Sets the body velocity represented by this JoltWorld.
   * @param {HandleId<BodyId>} body - Input accepted by this operation.
   * @param {Vec3} linearVelocity - Input accepted by this operation.
   * @param {Vec3} angularVelocity - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  setBodyVelocity(body: HandleId<BodyId>, linearVelocity: Vec3, angularVelocity: Vec3): void;
  /**
   * Applies impulse to the values held by JoltWorld.
   * @param {HandleId<BodyId>} body - Input accepted by this operation.
   * @param {Vec3} impulse - Input accepted by this operation.
   * @param {Vec3 | null} [worldPoint] - Selected input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  applyImpulse(body: HandleId<BodyId>, impulse: Vec3, worldPoint?: Vec3 | null): void;
  /**
   * Applies force to the values held by JoltWorld.
   * @param {HandleId<BodyId>} body - Input accepted by this operation.
   * @param {Vec3} force - Input accepted by this operation.
   * @param {Vec3 | null} [worldPoint] - Selected input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  applyForce(body: HandleId<BodyId>, force: Vec3, worldPoint?: Vec3 | null): void;
  /**
   * Computes raycast batch results for JoltWorld.
   * @param {Float32Array} origins - Input accepted by this operation.
   * @param {Float32Array} directions - Input accepted by this operation.
   * @param {Float32Array} maxDistances - max distances bound used by this operation. supplied to this operation.
   * @param {Uint32Array | null} [outBodyIds] - Selected input accepted by this operation.
   * @param {Float32Array | null} [outHits] - Selected input accepted by this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  raycastBatch(
    origins: Float32Array, directions: Float32Array, maxDistances: Float32Array,
    outBodyIds?: Uint32Array | null, outHits?: Float32Array | null,
  ): number;
  /**
   * Computes shape cast results for JoltWorld.
   * @param {ShapeCastDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {ShapeCastHit | null} Returns the ShapeCastHit value, or null when unavailable.
   */
  shapeCast(descriptor: ShapeCastDescriptor): ShapeCastHit | null;
  /**
   * Creates a constraint for JoltWorld.
   * @param {ConstraintDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {ConstraintHandle} Returns the ConstraintHandle value produced by the member.
   */
  createConstraint(descriptor: ConstraintDescriptor): ConstraintHandle;
  /**
   * Removes the identified item from this JoltWorld.
   * @param {HandleId<ConstraintId>} constraint - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  removeConstraint(constraint: HandleId<ConstraintId>): void;
  /**
   * Removes and returns queued contact events records for JoltWorld.
   * @returns {Readonly<{ count: number; droppedCount: number }>} Returns the Readonly<{ count: number; droppedCount: number }> value produced by the member.
   */
  drainContactEvents(): Readonly<{ count: number; droppedCount: number }>;
  /**
   * Returns the contact event represented by this JoltWorld.
   * @param {number} index - Zero-based position in the owning collection. supplied to this operation.
   * @returns {ContactEvent | null} Returns the ContactEvent value, or null when unavailable.
   */
  getContactEvent(index: number): ContactEvent | null;
  /**
   * Creates a character for JoltWorld.
   * @param {CharacterDescriptor} descriptor - Descriptor for the object or operation.
   * @returns {CharacterHandle} Returns the CharacterHandle value produced by the member.
   */
  createCharacter(descriptor: CharacterDescriptor): CharacterHandle;
  /**
   * Updates the character state of this JoltWorld.
   * @param {HandleId<CharacterId>} character - Input accepted by this operation.
   * @param {number} fixedDeltaSeconds - Duration or time value in seconds.
   * @param {Vec3} desiredVelocity - Input accepted by this operation.
   * @returns {CharacterState | null} Returns the CharacterState value, or null when unavailable.
   */
  updateCharacter(character: HandleId<CharacterId>, fixedDeltaSeconds: number, desiredVelocity: Vec3): CharacterState | null;
  /**
   * Releases native resources held by this JoltWorld.
   * @param {HandleId<CharacterId>} character - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  destroyCharacter(character: HandleId<CharacterId>): void;
  /**
   * Updates  on JoltWorld.
   * @param {number} fixedDeltaSeconds - Duration or time value in seconds.
   * @param {number} [collisionSteps] - Numeric input accepted by this operation.
   * @returns {StepStats} Returns the StepStats value produced by the member.
   */
  step(fixedDeltaSeconds: number, collisionSteps?: number): StepStats;
  /**
   * Returns the active transforms for JoltWorld.
   * @param {Uint32Array} bodyIds - Input accepted by this operation.
   * @param {Float32Array} transforms - transforms time in milliseconds. supplied to this operation.
   * @returns {number} Returns the numeric result in the unit documented by the member.
   */
  readActiveTransforms(bodyIds: Uint32Array, transforms: Float32Array): number;
  /**
   * Returns the last error represented by this JoltWorld.
   * @returns {Readonly<{ seq: number; message: string }>} Returns the Readonly<{ seq: number; message: string }> value produced by the member.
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
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly capabilities: PhysicsCapabilities | null;
  /**
   * Creates a world for JoltPhysics.
   * @param {WorldOptions} [options] - Options controlling this operation.
   * @returns {JoltWorld} Returns the JoltWorld value produced by the member.
   */
  createWorld(options?: WorldOptions): JoltWorld;
  /**
   * Returns the last error represented by this JoltPhysics.
   * @returns {Readonly<{ seq: number; message: string }>} Returns the Readonly<{ seq: number; message: string }> value produced by the member.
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
