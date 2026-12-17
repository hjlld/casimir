import type { BufferGeometry, Mesh, Object3D } from '@casimir-gpu/three';
import type {
  BodyDescriptor, BodyHandle, CharacterHandle, CharacterState, ConstraintHandle,
  JoltPhysics, JoltWorld, ShapeDescriptor, ShapeHandle, StepStats, Vec3, WorldOptions,
} from '@casimir-gpu/jolt-physics';

/** Geometry or collision descriptor accepted when adding a body. */
export type PhysicsGeometrySource = Object3D | Mesh | BufferGeometry | ShapeDescriptor;

/** Options for constructing an adapter around an existing or newly created native world. */
export interface PhysicsWorldOptions extends WorldOptions {
  /** Native physics factory used when no world is supplied. */
  physics?: JoltPhysics;
  /** Pre-existing native world that the adapter owns. */
  world?: JoltWorld;
}

/**
 * Configuration values accepted by physics body.
 */

export interface PhysicsBodyOptions {
  /**
   * Selected state of `motionType`.
   */

  motionType?: 'static' | 'kinematic' | 'dynamic' | 0 | 1 | 2;
  /**
   * Numeric setting or measurement for `shapeType`.
   */

  shapeType?: 'box' | 'sphere' | 'convexHull' | 'convex' | 'staticMesh' | 'mesh' | number;
  /**
   * Current value of `collisionShape`.
   */

  collisionShape?: PhysicsBodyOptions['shapeType'];
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position?: Vec3;
  /**
   * Rotation represented in the convention documented by the owner.
   */

  rotation?: readonly [number, number, number, number] | Float32Array;
  /**
   * Rigid-body mass in kilograms; zero denotes an immovable body.
   */

  mass?: number;
  /**
   * Numeric setting or measurement for `friction`.
   */

  friction?: number;
  /**
   * Numeric setting or measurement for `restitution`.
   */

  restitution?: number;
  /**
   * Numeric setting or measurement for `linearDamping`.
   */

  linearDamping?: number;
  /**
   * Numeric setting or measurement for `angularDamping`.
   */

  angularDamping?: number;
  /**
   * Read-only type-guard flag for the `isSensor` capability check.
   */

  isSensor?: boolean;
  /**
   * Whether the body reports contacts without participating in collision response.
   */

  sensor?: boolean;
  /**
   * Current value of `geometry`.
   */

  geometry?: PhysicsGeometrySource;
}

/**
 * Represents one physics body entry item returned by the API.
 */

export interface PhysicsBodyEntry {
  /**
   * Current value of `body`.
   */

  readonly body: BodyHandle;
  /**
   * Current value of `shape`.
   */

  readonly shape: ShapeHandle;
  /**
   * Current value of `object`.
   */

  readonly object: Object3D;
  /**
   * Selected state of `motionType`.
   */

  readonly motionType: 0 | 1 | 2;
  /**
   * Selected state of `motionName`.
   */

  readonly motionName: 'static' | 'kinematic' | 'dynamic';
  /**
   * Whether the body reports contacts without participating in collision response.
   */

  readonly sensor: boolean;
}

/**
 * Configuration values accepted by physics constraint.
 */

export interface PhysicsConstraintOptions {
  /**
   * Kind or type selected for this value.
   */

  type?: 'fixed' | 'hinge' | 'point' | 'distance' | 'sixDOF' | 0 | 1 | 2 | 3 | 4;
  /**
   * Selected state of `bodyA`.
   */

  bodyA?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Selected state of `bodyB`.
   */

  bodyB?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Current value of `pointA`.
   */

  pointA?: Vec3;
  /**
   * Current value of `pointB`.
   */

  pointB?: Vec3;
  /**
   * Current value of `axis`.
   */

  axis?: Vec3;
  /**
   * Current value of `secondaryAxis`.
   */

  secondaryAxis?: Vec3;
  /**
   * limit min bound used by PhysicsConstraintOptions.
   */

  limitMin?: number;
  /**
   * limit max bound used by PhysicsConstraintOptions.
   */

  limitMax?: number;
  /**
   * Desired joint velocity used by the enabled motor.
   */

  targetVelocity?: number;
  /**
   * max force bound used by PhysicsConstraintOptions.
   */

  maxForce?: number;
  /**
   * Whether joint limits are enforced during simulation.
   */

  enableLimits?: boolean;
  /**
   * Whether the joint motor drives toward targetVelocity.
   */

  enableMotor?: boolean;
}

/**
 * Configuration values accepted by physics character.
 */

export interface PhysicsCharacterOptions {
  /**
   * Radius in scene units.
   */

  radius?: number;
  /**
   * Half-height of the capsule segment in scene units.
   */

  halfHeight?: number;
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position?: Vec3;
  /**
   * max slope angle deg bound used by PhysicsCharacterOptions.
   */

  maxSlopeAngleDeg?: number;
  /**
   * Rigid-body mass in kilograms; zero denotes an immovable body.
   */

  mass?: number;
  /**
   * max strength bound used by PhysicsCharacterOptions.
   */

  maxStrength?: number;
  /**
   * Maximum obstacle height the character may step over.
   */

  stepUpHeight?: number;
}

/**
 * Record carrying the values associated with this declaration.
 */

export interface PhysicsContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * Selected state of `typeName`.
   */

  readonly typeName: 'added' | 'persisted' | 'removed';
  /**
   * Selected state of `bodyA`.
   */

  readonly bodyA: PhysicsBodyEntry | null;
  /**
   * Selected state of `bodyB`.
   */

  readonly bodyB: PhysicsBodyEntry | null;
  /**
   * Selected state of `objectA`.
   */

  readonly objectA: Object3D | null;
  /**
   * Selected state of `objectB`.
   */

  readonly objectB: Object3D | null;
  /**
   * Hit position in world space as x, y, z components.
   */

  readonly point: readonly [number, number, number];
  /**
   * Surface normal at the intersection in world space.
   */

  readonly normal: readonly [number, number, number];
  /**
   * Contact impulse magnitude applied during the simulation step.
   */

  readonly impulse: number;
}

/**
 * Whether the query found an intersection.
 */

export interface PhysicsRaycastHit {
  /**
   * Current value of `hit`.
   */

  readonly hit: true;
  /**
   * Selected state of `body`.
   */

  readonly body: PhysicsBodyEntry | null;
  /**
   * Selected state of `object`.
   */

  readonly object: Object3D | null;
  /**
   * Distance along the ray from its origin to the intersection.
   */

  readonly distance: number;
  /**
   * Normalized distance to the first hit along the cast segment.
   */

  readonly fraction: number;
  /**
   * Hit position in world space as x, y, z components.
   */

  readonly point: readonly [number, number, number];
  /**
   * Surface normal at the intersection in world space.
   */

  readonly normal: readonly [number, number, number];
}

/**
 * Three-scene adapter for owned rigid bodies, constraints, characters, and queries.
 */

export class PhysicsWorld {
  /**
   * Creates an instance configured by the supplied values.
   * @param {PhysicsWorldOptions} [options] - Configuration values for this operation.
   */
  constructor(options?: PhysicsWorldOptions);
  /**
   * Current value of `world`.
   */

  readonly world: JoltWorld;
  /**
   * Whether this facade is backed by the native implementation.
   */

  readonly isNative: boolean;
  /**
   * Ordered entries exposed through `bodies`.
   */

  readonly bodies: readonly PhysicsBodyEntry[];
  /**
   * Current boolean state of `disposed`.
   */

  readonly disposed: boolean;
  /**
   * Current value of `lastStepStats`.
   */

  readonly lastStepStats: StepStats;
  /**
   * Ordered entries exposed through `lastContacts`.
   */

  readonly lastContacts: readonly PhysicsContactEvent[];
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {Object3D} object3d - Value supplied for `object3d`.
   * @param {PhysicsBodyOptions} [options] - Configuration values for this operation.
   * @returns {PhysicsBodyEntry}
   */
  addBody(object3d: Object3D, options?: PhysicsBodyOptions): PhysicsBodyEntry;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {PhysicsBodyEntry | BodyHandle} entry - Value supplied for `entry`.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  removeBody(entry: PhysicsBodyEntry | BodyHandle): boolean;
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {PhysicsConstraintOptions} description - Description of the object or operation.
   * @returns {ConstraintHandle}
   */
  addConstraint(description: PhysicsConstraintOptions): ConstraintHandle;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {ConstraintHandle | number} handle - Value supplied for `handle`.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  removeConstraint(handle: ConstraintHandle | number): boolean;
  /**
   * Creates a character for PhysicsWorld.
   * @param {Object3D} object3d - Value supplied for `object3d`.
   * @param {PhysicsCharacterOptions} [description] - Description of the object or operation.
   * @returns {CharacterHandle}
   */
  createCharacter(object3d: Object3D, description?: PhysicsCharacterOptions): CharacterHandle;
  /**
   * Updates the character state of this PhysicsWorld.
   * @param {CharacterHandle | number} handle - Value supplied for `handle`.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {Vec3} [velocity] - Value supplied for `velocity`.
   * @returns {CharacterState | null} Returns the CharacterState value, or null when unavailable.
   */
  updateCharacter(
    handle: CharacterHandle | number, deltaSeconds: number, velocity?: Vec3,
  ): CharacterState | null;
  /**
   * Performs the operation declared by this signature.
   * @param {(event: PhysicsContactEvent) => void} callback - Callback that handles callback for this operation.
   * @returns {() => boolean}
   */
  onContact(callback: (event: PhysicsContactEvent) => void): () => boolean;
  /**
   * Computes raycast results for PhysicsWorld.
   * @param {Vec3} origin - Value supplied for `origin`.
   * @param {Vec3} direction - Value supplied for `direction`.
   * @param {number} [maxDistance] - max distance bound used by this operation.
   * @returns {PhysicsRaycastHit | null} Returns the PhysicsRaycastHit value, or null when unavailable.
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance?: number): PhysicsRaycastHit | null;
  /**
   * Updates  on PhysicsWorld.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {number} [collisionSteps] - Value supplied for `collisionSteps`.
   * @returns {{ syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number; }}
   */
  step(deltaSeconds: number, collisionSteps?: number): {
    syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number;
  };
  /**
   * Releases native resources held by this PhysicsWorld.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}

export default PhysicsWorld;
