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
   * Selected value carried by the owning declaration.
   */

  motionType?: 'static' | 'kinematic' | 'dynamic' | 0 | 1 | 2;
  /**
   * Numeric value stored by the owning declaration.
   */

  shapeType?: 'box' | 'sphere' | 'convexHull' | 'convex' | 'staticMesh' | 'mesh' | number;
  /**
   * Value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  mass?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  friction?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  restitution?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  linearDamping?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  angularDamping?: number;
  /**
   * Boolean option for the owning declaration.
   */

  isSensor?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  sensor?: boolean;
  /**
   * Value stored by the owning declaration.
   */

  geometry?: PhysicsGeometrySource;
}

/**
 * Represents one physics body entry item returned by the API.
 */

export interface PhysicsBodyEntry {
  /**
   * Value stored by the owning declaration.
   */

  readonly body: BodyHandle;
  /**
   * Value stored by the owning declaration.
   */

  readonly shape: ShapeHandle;
  /**
   * Value stored by the owning declaration.
   */

  readonly object: Object3D;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly motionType: 0 | 1 | 2;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly motionName: 'static' | 'kinematic' | 'dynamic';
  /**
   * Boolean option for the owning declaration.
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
   * Selected value carried by the owning declaration.
   */

  bodyA?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Selected value carried by the owning declaration.
   */

  bodyB?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * Value stored by the owning declaration.
   */

  pointA?: Vec3;
  /**
   * Value stored by the owning declaration.
   */

  pointB?: Vec3;
  /**
   * Value stored by the owning declaration.
   */

  axis?: Vec3;
  /**
   * Value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  targetVelocity?: number;
  /**
   * max force bound used by PhysicsConstraintOptions.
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
 * Configuration values accepted by physics character.
 */

export interface PhysicsCharacterOptions {
  /**
   * Radius in scene units.
   */

  radius?: number;
  /**
   * Numeric value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  mass?: number;
  /**
   * max strength bound used by PhysicsCharacterOptions.
   */

  maxStrength?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  stepUpHeight?: number;
}

/**
 * Related data structure.
 */

export interface PhysicsContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly typeName: 'added' | 'persisted' | 'removed';
  /**
   * Selected value carried by the owning declaration.
   */

  readonly bodyA: PhysicsBodyEntry | null;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly bodyB: PhysicsBodyEntry | null;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly objectA: Object3D | null;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly objectB: Object3D | null;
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
 * Related data structure.
 */

export interface PhysicsRaycastHit {
  /**
   * Value stored by the owning declaration.
   */

  readonly hit: true;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly body: PhysicsBodyEntry | null;
  /**
   * Selected value carried by the owning declaration.
   */

  readonly object: Object3D | null;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly distance: number;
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
 * Three-scene adapter for owned rigid bodies, constraints, characters, and queries.
 */

export class PhysicsWorld {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {PhysicsWorldOptions} [options] - Options controlling this operation.
   */
  constructor(options?: PhysicsWorldOptions);
  /**
   * Value stored by the owning declaration.
   */

  readonly world: JoltWorld;
  /**
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Ordered values used by the owning declaration.
   */

  readonly bodies: readonly PhysicsBodyEntry[];
  /**
   * Boolean option for the owning declaration.
   */

  readonly disposed: boolean;
  /**
   * Value stored by the owning declaration.
   */

  readonly lastStepStats: StepStats;
  /**
   * Ordered values used by the owning declaration.
   */

  readonly lastContacts: readonly PhysicsContactEvent[];
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {Object3D} object3d - Input accepted by this operation.
   * @param {PhysicsBodyOptions} [options] - Options controlling this operation.
   * @returns {PhysicsBodyEntry} Returns the PhysicsBodyEntry value produced by the member.
   */
  addBody(object3d: Object3D, options?: PhysicsBodyOptions): PhysicsBodyEntry;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {PhysicsBodyEntry | BodyHandle} entry - Selected input accepted by this operation.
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
   * @param {ConstraintHandle | number} handle - Numeric input accepted by this operation.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  removeConstraint(handle: ConstraintHandle | number): boolean;
  /**
   * Creates a character for PhysicsWorld.
   * @param {Object3D} object3d - Input accepted by this operation.
   * @param {PhysicsCharacterOptions} [description] - Description of the object or operation.
   * @returns {CharacterHandle} Returns the CharacterHandle value produced by the member.
   */
  createCharacter(object3d: Object3D, description?: PhysicsCharacterOptions): CharacterHandle;
  /**
   * Updates the character state of this PhysicsWorld.
   * @param {CharacterHandle | number} handle - Numeric input accepted by this operation.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {Vec3} [velocity] - Input accepted by this operation.
   * @returns {CharacterState | null} Returns the CharacterState value, or null when unavailable.
   */
  updateCharacter(
    handle: CharacterHandle | number, deltaSeconds: number, velocity?: Vec3,
  ): CharacterState | null;
  /**
   * Performs the operation declared by this signature.
   * @param {(event: PhysicsContactEvent) => void} callback - Callback that handles callback for this operation.
   * @returns {() => boolean} Returns the () => boolean value produced by the member.
   */
  onContact(callback: (event: PhysicsContactEvent) => void): () => boolean;
  /**
   * Computes raycast results for PhysicsWorld.
   * @param {Vec3} origin - Input accepted by this operation.
   * @param {Vec3} direction - Input accepted by this operation.
   * @param {number} [maxDistance] - max distance bound used by this operation. supplied to this operation.
   * @returns {PhysicsRaycastHit | null} Returns the PhysicsRaycastHit value, or null when unavailable.
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance?: number): PhysicsRaycastHit | null;
  /**
   * Updates  on PhysicsWorld.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {number} [collisionSteps] - Numeric input accepted by this operation.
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
