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
   * Selection for motion type accepted by PhysicsBodyOptions.
   */

  motionType?: 'static' | 'kinematic' | 'dynamic' | 0 | 1 | 2;
  /**
   * Numeric shape type parameter retained by PhysicsBodyOptions.
   */

  shapeType?: 'box' | 'sphere' | 'convexHull' | 'convex' | 'staticMesh' | 'mesh' | number;
  /**
   * Structured collision shape value retained by PhysicsBodyOptions.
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
   * Numeric mass parameter retained by PhysicsBodyOptions.
   */

  mass?: number;
  /**
   * Numeric friction parameter retained by PhysicsBodyOptions.
   */

  friction?: number;
  /**
   * Numeric restitution parameter retained by PhysicsBodyOptions.
   */

  restitution?: number;
  /**
   * Numeric linear damping parameter retained by PhysicsBodyOptions.
   */

  linearDamping?: number;
  /**
   * Numeric angular damping parameter retained by PhysicsBodyOptions.
   */

  angularDamping?: number;
  /**
   * Controls whether PhysicsBodyOptions uses sensor.
   */

  isSensor?: boolean;
  /**
   * Whether sensor is enabled for PhysicsBodyOptions.
   */

  sensor?: boolean;
  /**
   * Structured geometry value retained by PhysicsBodyOptions.
   */

  geometry?: PhysicsGeometrySource;
}

/**
 * Represents one physics body entry item returned by the API.
 */

export interface PhysicsBodyEntry {
  /**
   * Structured body value retained by PhysicsBodyEntry.
   */

  readonly body: BodyHandle;
  /**
   * Structured shape value retained by PhysicsBodyEntry.
   */

  readonly shape: ShapeHandle;
  /**
   * Structured object value retained by PhysicsBodyEntry.
   */

  readonly object: Object3D;
  /**
   * Selection for motion type accepted by PhysicsBodyEntry.
   */

  readonly motionType: 0 | 1 | 2;
  /**
   * Selection for motion name accepted by PhysicsBodyEntry.
   */

  readonly motionName: 'static' | 'kinematic' | 'dynamic';
  /**
   * Whether sensor is enabled for PhysicsBodyEntry.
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
   * Selection for body a accepted by PhysicsConstraintOptions.
   */

  bodyA?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Selection for body b accepted by PhysicsConstraintOptions.
   */

  bodyB?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Structured point a value retained by PhysicsConstraintOptions.
   */

  pointA?: Vec3;
  /**
   * Structured point b value retained by PhysicsConstraintOptions.
   */

  pointB?: Vec3;
  /**
   * Structured axis value retained by PhysicsConstraintOptions.
   */

  axis?: Vec3;
  /**
   * Structured secondary axis value retained by PhysicsConstraintOptions.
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
   * Numeric target velocity parameter retained by PhysicsConstraintOptions.
   */

  targetVelocity?: number;
  /**
   * max force bound used by PhysicsConstraintOptions.
   */

  maxForce?: number;
  /**
   * Whether enable limits is enabled for PhysicsConstraintOptions.
   */

  enableLimits?: boolean;
  /**
   * Whether enable motor is enabled for PhysicsConstraintOptions.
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
   * Numeric half height parameter retained by PhysicsCharacterOptions.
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
   * Numeric mass parameter retained by PhysicsCharacterOptions.
   */

  mass?: number;
  /**
   * max strength bound used by PhysicsCharacterOptions.
   */

  maxStrength?: number;
  /**
   * Numeric step up height parameter retained by PhysicsCharacterOptions.
   */

  stepUpHeight?: number;
}

/**
 * Describes physics contact event data exchanged with the Casimir SDK.
 */

export interface PhysicsContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * Selection for type name accepted by PhysicsContactEvent.
   */

  readonly typeName: 'added' | 'persisted' | 'removed';
  /**
   * Selection for body a accepted by PhysicsContactEvent.
   */

  readonly bodyA: PhysicsBodyEntry | null;
  /**
   * Selection for body b accepted by PhysicsContactEvent.
   */

  readonly bodyB: PhysicsBodyEntry | null;
  /**
   * Selection for object a accepted by PhysicsContactEvent.
   */

  readonly objectA: Object3D | null;
  /**
   * Selection for object b accepted by PhysicsContactEvent.
   */

  readonly objectB: Object3D | null;
  /**
   * Numeric point parameter retained by PhysicsContactEvent.
   */

  readonly point: readonly [number, number, number];
  /**
   * Numeric normal parameter retained by PhysicsContactEvent.
   */

  readonly normal: readonly [number, number, number];
  /**
   * Numeric impulse parameter retained by PhysicsContactEvent.
   */

  readonly impulse: number;
}

/**
 * Describes physics raycast hit data exchanged with the Casimir SDK.
 */

export interface PhysicsRaycastHit {
  /**
   * Structured hit value retained by PhysicsRaycastHit.
   */

  readonly hit: true;
  /**
   * Selection for body accepted by PhysicsRaycastHit.
   */

  readonly body: PhysicsBodyEntry | null;
  /**
   * Selection for object accepted by PhysicsRaycastHit.
   */

  readonly object: Object3D | null;
  /**
   * Numeric distance parameter retained by PhysicsRaycastHit.
   */

  readonly distance: number;
  /**
   * Numeric fraction parameter retained by PhysicsRaycastHit.
   */

  readonly fraction: number;
  /**
   * Numeric point parameter retained by PhysicsRaycastHit.
   */

  readonly point: readonly [number, number, number];
  /**
   * Numeric normal parameter retained by PhysicsRaycastHit.
   */

  readonly normal: readonly [number, number, number];
}

/**
 * Three-scene adapter for owned rigid bodies, constraints, characters, and queries.
 */

export class PhysicsWorld {
  /**
   * Creates a PhysicsWorld; supplied values configure options.
   * @param {PhysicsWorldOptions} [options] - Options controlling this operation.
   */
  constructor(options?: PhysicsWorldOptions);
  /**
   * Structured world value retained by PhysicsWorld.
   */

  readonly world: JoltWorld;
  /**
   * Controls whether PhysicsWorld uses native.
   */

  readonly isNative: boolean;
  /**
   * Ordered bodies values consumed by PhysicsWorld.
   */

  readonly bodies: readonly PhysicsBodyEntry[];
  /**
   * Whether disposed is enabled for PhysicsWorld.
   */

  readonly disposed: boolean;
  /**
   * Structured last step stats value retained by PhysicsWorld.
   */

  readonly lastStepStats: StepStats;
  /**
   * Ordered last contacts values consumed by PhysicsWorld.
   */

  readonly lastContacts: readonly PhysicsContactEvent[];
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {Object3D} object3d - Structured object3d value retained by this operation.
   * @param {PhysicsBodyOptions} [options] - Options controlling this operation.
   * @returns {PhysicsBodyEntry} Returns the PhysicsBodyEntry value produced by the member.
   */
  addBody(object3d: Object3D, options?: PhysicsBodyOptions): PhysicsBodyEntry;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {PhysicsBodyEntry | BodyHandle} entry - Selection for entry accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  removeBody(entry: PhysicsBodyEntry | BodyHandle): boolean;
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {PhysicsConstraintOptions} description - Description of the object or operation.
   * @returns {ConstraintHandle} Returns the ConstraintHandle value produced by the member.
   */
  addConstraint(description: PhysicsConstraintOptions): ConstraintHandle;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {ConstraintHandle | number} handle - Numeric handle parameter retained by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  removeConstraint(handle: ConstraintHandle | number): boolean;
  /**
   * Creates a character for PhysicsWorld.
   * @param {Object3D} object3d - Structured object3d value retained by this operation.
   * @param {PhysicsCharacterOptions} [description] - Description of the object or operation.
   * @returns {CharacterHandle} Returns the CharacterHandle value produced by the member.
   */
  createCharacter(object3d: Object3D, description?: PhysicsCharacterOptions): CharacterHandle;
  /**
   * Updates the character state of this PhysicsWorld.
   * @param {CharacterHandle | number} handle - Numeric handle parameter retained by this operation.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {Vec3} [velocity] - Structured velocity value retained by this operation.
   * @returns {CharacterState | null} Returns the CharacterState value, or null when unavailable.
   */
  updateCharacter(
    handle: CharacterHandle | number, deltaSeconds: number, velocity?: Vec3,
  ): CharacterState | null;
  /**
   * Invokes the on contact operation on PhysicsWorld.
   * @param {(event: PhysicsContactEvent) => void} callback - Callback that handles callback for this operation.
   * @returns {() => boolean} Returns the () => boolean value produced by the member.
   */
  onContact(callback: (event: PhysicsContactEvent) => void): () => boolean;
  /**
   * Computes raycast results for PhysicsWorld.
   * @param {Vec3} origin - Structured origin value retained by this operation.
   * @param {Vec3} direction - Structured direction value retained by this operation.
   * @param {number} [maxDistance] - max distance bound used by this operation. supplied to this operation.
   * @returns {PhysicsRaycastHit | null} Returns the PhysicsRaycastHit value, or null when unavailable.
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance?: number): PhysicsRaycastHit | null;
  /**
   * Updates  on PhysicsWorld.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {number} [collisionSteps] - Numeric collision steps parameter retained by this operation.
   * @returns {{ syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number; }} Returns the { syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number; } value produced by the member.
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
