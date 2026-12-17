/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { Object3D } from '@casimir-gpu/three';
import type {
  BodyDescriptor, BodyHandle, CharacterHandle, CharacterState, ConstraintHandle,
  JoltPhysics, JoltWorld, ShapeDescriptor, Vec3,
} from '@casimir-gpu/jolt-physics';

/**
 * Defines the fields required to configure or inspect physics body options.
 */

export interface PhysicsBodyOptions {
  /**
   * The motion type setting or value used by PhysicsBodyOptions.
   */

  motionType?: 'static' | 'kinematic' | 'dynamic' | 0 | 1 | 2;
  /**
   * The shape type setting or value used by PhysicsBodyOptions.
   */

  shapeType?: 'box' | 'sphere' | 'convexHull' | 'convex' | 'staticMesh' | 'mesh' | number;
  /**
   * The collision shape setting or value used by PhysicsBodyOptions.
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
   * The mass setting or value used by PhysicsBodyOptions.
   */

  mass?: number;
  /**
   * The friction setting or value used by PhysicsBodyOptions.
   */

  friction?: number;
  /**
   * The restitution setting or value used by PhysicsBodyOptions.
   */

  restitution?: number;
  /**
   * The linear damping setting or value used by PhysicsBodyOptions.
   */

  linearDamping?: number;
  /**
   * The angular damping setting or value used by PhysicsBodyOptions.
   */

  angularDamping?: number;
  /**
   * Controls whether PhysicsBodyOptions uses sensor.
   */

  isSensor?: boolean;
  /**
   * The sensor setting or value used by PhysicsBodyOptions.
   */

  sensor?: boolean;
  /**
   * The geometry setting or value used by PhysicsBodyOptions.
   */

  geometry?: JsonValue;
}

/**
 * Defines the fields required to configure or inspect physics body entry.
 */

export interface PhysicsBodyEntry {
  /**
   * The body setting or value used by PhysicsBodyEntry.
   */

  readonly body: BodyHandle;
  /**
   * The shape setting or value used by PhysicsBodyEntry.
   */

  readonly shape: JsonValue;
  /**
   * The object setting or value used by PhysicsBodyEntry.
   */

  readonly object: Object3D;
  /**
   * The motion type setting or value used by PhysicsBodyEntry.
   */

  readonly motionType: 0 | 1 | 2;
  /**
   * The motion name setting or value used by PhysicsBodyEntry.
   */

  readonly motionName: 'static' | 'kinematic' | 'dynamic';
  /**
   * The sensor setting or value used by PhysicsBodyEntry.
   */

  readonly sensor: boolean;
}

/**
 * Defines the fields required to configure or inspect physics constraint options.
 */

export interface PhysicsConstraintOptions {
  /**
   * Kind or type selected for this value.
   */

  type?: 'fixed' | 'hinge' | 'point' | 'distance' | 'sixDOF' | 0 | 1 | 2 | 3 | 4;
  /**
   * The body a setting or value used by PhysicsConstraintOptions.
   */

  bodyA?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * The body b setting or value used by PhysicsConstraintOptions.
   */

  bodyB?: PhysicsBodyEntry | BodyHandle | Object3D;
  /**
   * The point a setting or value used by PhysicsConstraintOptions.
   */

  pointA?: Vec3;
  /**
   * The point b setting or value used by PhysicsConstraintOptions.
   */

  pointB?: Vec3;
  /**
   * The axis setting or value used by PhysicsConstraintOptions.
   */

  axis?: Vec3;
  /**
   * The secondary axis setting or value used by PhysicsConstraintOptions.
   */

  secondaryAxis?: Vec3;
  /**
   * The limit min setting or value used by PhysicsConstraintOptions.
   */

  limitMin?: number;
  /**
   * The limit max setting or value used by PhysicsConstraintOptions.
   */

  limitMax?: number;
  /**
   * The target velocity setting or value used by PhysicsConstraintOptions.
   */

  targetVelocity?: number;
  /**
   * The max force setting or value used by PhysicsConstraintOptions.
   */

  maxForce?: number;
  /**
   * The enable limits setting or value used by PhysicsConstraintOptions.
   */

  enableLimits?: boolean;
  /**
   * The enable motor setting or value used by PhysicsConstraintOptions.
   */

  enableMotor?: boolean;
}

/**
 * Defines the fields required to configure or inspect physics character options.
 */

export interface PhysicsCharacterOptions {
  /**
   * The radius setting or value used by PhysicsCharacterOptions.
   */

  radius?: number;
  /**
   * The half height setting or value used by PhysicsCharacterOptions.
   */

  halfHeight?: number;
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position?: Vec3;
  /**
   * The max slope angle deg setting or value used by PhysicsCharacterOptions.
   */

  maxSlopeAngleDeg?: number;
  /**
   * The mass setting or value used by PhysicsCharacterOptions.
   */

  mass?: number;
  /**
   * The max strength setting or value used by PhysicsCharacterOptions.
   */

  maxStrength?: number;
  /**
   * The step up height setting or value used by PhysicsCharacterOptions.
   */

  stepUpHeight?: number;
}

/**
 * Defines the fields required to configure or inspect physics contact event.
 */

export interface PhysicsContactEvent {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 1 | 2 | 3;
  /**
   * The type name setting or value used by PhysicsContactEvent.
   */

  readonly typeName: 'added' | 'persisted' | 'removed' | 'JsonValue';
  /**
   * The body a setting or value used by PhysicsContactEvent.
   */

  readonly bodyA: PhysicsBodyEntry | null;
  /**
   * The body b setting or value used by PhysicsContactEvent.
   */

  readonly bodyB: PhysicsBodyEntry | null;
  /**
   * The object a setting or value used by PhysicsContactEvent.
   */

  readonly objectA: Object3D | null;
  /**
   * The object b setting or value used by PhysicsContactEvent.
   */

  readonly objectB: Object3D | null;
  /**
   * The point setting or value used by PhysicsContactEvent.
   */

  readonly point: readonly [number, number, number];
  /**
   * The normal setting or value used by PhysicsContactEvent.
   */

  readonly normal: readonly [number, number, number];
  /**
   * The impulse setting or value used by PhysicsContactEvent.
   */

  readonly impulse: number;
}

/**
 * Defines the fields required to configure or inspect physics raycast hit.
 */

export interface PhysicsRaycastHit {
  /**
   * The hit setting or value used by PhysicsRaycastHit.
   */

  readonly hit: true;
  /**
   * The body setting or value used by PhysicsRaycastHit.
   */

  readonly body: PhysicsBodyEntry | null;
  /**
   * The object setting or value used by PhysicsRaycastHit.
   */

  readonly object: Object3D | null;
  /**
   * The distance setting or value used by PhysicsRaycastHit.
   */

  readonly distance: number;
  /**
   * The fraction setting or value used by PhysicsRaycastHit.
   */

  readonly fraction: number;
  /**
   * The point setting or value used by PhysicsRaycastHit.
   */

  readonly point: readonly [number, number, number];
  /**
   * The normal setting or value used by PhysicsRaycastHit.
   */

  readonly normal: readonly [number, number, number];
}

/**
 * Three-scene adapter for owned rigid bodies, constraints, characters, and queries.
 */

export class PhysicsWorld {
  /**
   * Creates a PhysicsWorld using the supplied configuration.
   * @param {Record<string, JsonValue> & { physics?: JoltPhysics; world?: JoltWorld }} options - Configuration consumed by this operation.
   */
  constructor(options?: Record<string, JsonValue> & { physics?: JoltPhysics; world?: JoltWorld });
  /**
   * The world setting or value used by PhysicsWorld.
   */

  readonly world: JoltWorld;
  /**
   * Controls whether PhysicsWorld uses native.
   */

  readonly isNative: boolean;
  /**
   * The bodies setting or value used by PhysicsWorld.
   */

  readonly bodies: readonly PhysicsBodyEntry[];
  /**
   * The disposed setting or value used by PhysicsWorld.
   */

  readonly disposed: boolean;
  /**
   * The last step stats setting or value used by PhysicsWorld.
   */

  readonly lastStepStats: JsonValue;
  /**
   * The last contacts setting or value used by PhysicsWorld.
   */

  readonly lastContacts: readonly PhysicsContactEvent[];
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {Object3D} object3d - Input value consumed by this operation.
   * @param {PhysicsBodyOptions} options - Configuration consumed by this operation.
   * @returns {PhysicsBodyEntry} Returns the result produced by the operation.
   */
  addBody(object3d: Object3D, options?: PhysicsBodyOptions): PhysicsBodyEntry;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {PhysicsBodyEntry | BodyHandle} entry - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  removeBody(entry: PhysicsBodyEntry | BodyHandle): boolean;
  /**
   * Adds the supplied input to this PhysicsWorld.
   * @param {PhysicsConstraintOptions} description - Input value consumed by this operation.
   * @returns {ConstraintHandle} Returns the result produced by the operation.
   */
  addConstraint(description: PhysicsConstraintOptions): ConstraintHandle;
  /**
   * Removes the identified item from this PhysicsWorld.
   * @param {ConstraintHandle | number} handle - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  removeConstraint(handle: ConstraintHandle | number): boolean;
  /**
   * Performs create character for this PhysicsWorld.
   * @param {Object3D} object3d - Input value consumed by this operation.
   * @param {PhysicsCharacterOptions} description - Input value consumed by this operation.
   * @returns {CharacterHandle} Returns the result produced by the operation.
   */
  createCharacter(object3d: Object3D, description?: PhysicsCharacterOptions): CharacterHandle;
  /**
   * Updates the character state of this PhysicsWorld.
   * @param {CharacterHandle | number} handle - Input value consumed by this operation.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {Vec3} velocity - Input value consumed by this operation.
   * @returns {CharacterState | null} Returns the result produced by the operation.
   */
  updateCharacter(
    handle: CharacterHandle | number, deltaSeconds: number, velocity?: Vec3,
  ): CharacterState | null;
  /**
   * Performs on contact for this PhysicsWorld.
   * @param {(event: PhysicsContactEvent) => void} callback - Input value consumed by this operation.
   * @returns {() => boolean} Returns the result produced by the operation.
   */
  onContact(callback: (event: PhysicsContactEvent) => void): () => boolean;
  /**
   * Performs raycast for this PhysicsWorld.
   * @param {Vec3} origin - Input value consumed by this operation.
   * @param {Vec3} direction - Input value consumed by this operation.
   * @param {number} maxDistance - Input value consumed by this operation.
   * @returns {PhysicsRaycastHit | null} Returns the result produced by the operation.
   */
  raycast(origin: Vec3, direction: Vec3, maxDistance?: number): PhysicsRaycastHit | null;
  /**
   * Performs step for this PhysicsWorld.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {number} collisionSteps - Input value consumed by this operation.
   * @returns {{ syncedBodies: number; contacts: PhysicsContactEvent[]; droppedContacts: number; }} Returns the result produced by the operation.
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
