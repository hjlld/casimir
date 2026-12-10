export const CASIMIR_PHYSICS_MOTION: Readonly<{
  STATIC: 0;
  KINEMATIC: 1;
  DYNAMIC: 2;
}>;

export const CASIMIR_PHYSICS_SHAPE: Readonly<{
  BOX: 0;
  SPHERE: 1;
  CAPSULE: 2;
  CONVEX_HULL: 3;
  STATIC_MESH: 4;
}>;

export const CASIMIR_PHYSICS_CONSTRAINT: Readonly<{
  FIXED: 0;
  HINGE: 1;
  POINT: 2;
  DISTANCE: 3;
  SIX_DOF: 4;
}>;

export const CASIMIR_PHYSICS_CONTACT_EVENT: Readonly<{
  ADDED: 1;
  PERSISTED: 2;
  REMOVED: 3;
}>;

export const CASIMIR_PHYSICS_GROUND_STATE: Readonly<{
  ON_GROUND: 0;
  STEEP_GROUND: 1;
  NOT_SUPPORTED: 2;
  IN_AIR: 3;
}>;

export type CasimirPhysicsWorldId = number & {
  readonly __brand: 'CasimirPhysicsWorldId';
};

export type CasimirPhysicsShapeId = number & {
  readonly __brand: 'CasimirPhysicsShapeId';
};

export type CasimirPhysicsBodyId = number & {
  readonly __brand: 'CasimirPhysicsBodyId';
};

export type CasimirPhysicsConstraintId = number & {
  readonly __brand: 'CasimirPhysicsConstraintId';
};

export type CasimirPhysicsCharacterId = number & {
  readonly __brand: 'CasimirPhysicsCharacterId';
};

export type CasimirPhysicsVec3 =
  | readonly [number, number, number]
  | Float32Array;

export type CasimirPhysicsQuat =
  | readonly [number, number, number, number]
  | Float32Array;

export interface CasimirPhysicsCaps {
  readonly structSize: number;
  readonly abiVersion: number;
  readonly joltVersion: string;
  readonly deterministic: boolean;
  readonly avx2: boolean;
  readonly maxThreads: number;
  readonly supportedShapes: number;
}

export interface CasimirPhysicsLastError {
  readonly seq: number;
  readonly message: string;
}

export interface CasimirPhysicsWorldOptions {
  maxBodies?: number;
  maxBodyPairs?: number;
  maxContactConstraints?: number;
  tempAllocatorBytes?: number;
  maxThreads?: number;
  gravity?: CasimirPhysicsVec3;
  maxRays?: number;
  maxContactEvents?: number;
}

interface CasimirPhysicsShapeCommon {
  motionType?: 'static' | 'kinematic' | 'dynamic';
  position?: CasimirPhysicsVec3;
  rotation?: CasimirPhysicsQuat;
  mass?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  isSensor?: boolean;
}

export type CasimirPhysicsShapeDesc =
  | {
      shapeType: 'box';
      halfExtents: CasimirPhysicsVec3;
    }
  | {
      shapeType: 'sphere';
      radius: number;
    }
  | {
      shapeType: 'capsule';
      radius: number;
      halfHeight: number;
    }
  | {
      shapeType: 'convex_hull';
      vertices: Float32Array;
    }
  | {
      shapeType: 'static_mesh';
      vertices: Float32Array;
      indices: Uint32Array;
    };

export type CasimirPhysicsBodyDesc =
  | (CasimirPhysicsShapeCommon & {
      shapeId: CasimirPhysicsShapeId;
      shapeType?: never;
    })
  | (CasimirPhysicsShapeCommon & CasimirPhysicsShapeDesc);

export type CasimirPhysicsShapeCastDesc =
  | {
      shapeType: 'box';
      position: CasimirPhysicsVec3;
      rotation?: CasimirPhysicsQuat;
      direction: CasimirPhysicsVec3;
      halfExtents: CasimirPhysicsVec3;
    }
  | {
      shapeType: 'sphere';
      position: CasimirPhysicsVec3;
      rotation?: CasimirPhysicsQuat;
      direction: CasimirPhysicsVec3;
      radius: number;
    }
  | {
      shapeType: 'capsule';
      position: CasimirPhysicsVec3;
      rotation?: CasimirPhysicsQuat;
      direction: CasimirPhysicsVec3;
      radius: number;
      halfHeight: number;
    }
  | {
      shapeId: CasimirPhysicsShapeId;
      shapeType?: never;
      position: CasimirPhysicsVec3;
      rotation?: CasimirPhysicsQuat;
      direction: CasimirPhysicsVec3;
    };

interface CasimirPhysicsConstraintCommon {
  bodyA?: CasimirPhysicsBodyId | 0;
  bodyB: CasimirPhysicsBodyId;
  pointA: CasimirPhysicsVec3;
  pointB: CasimirPhysicsVec3;
  axis?: CasimirPhysicsVec3;
  secondaryAxis?: CasimirPhysicsVec3;
  limitMin?: number;
  limitMax?: number;
  targetVelocity?: number;
  maxForce?: number;
  enableLimits?: boolean;
  enableMotor?: boolean;
}

export type CasimirPhysicsConstraintDesc =
  | (CasimirPhysicsConstraintCommon & {
      type: typeof CASIMIR_PHYSICS_CONSTRAINT.FIXED;
    })
  | (CasimirPhysicsConstraintCommon & {
      type: typeof CASIMIR_PHYSICS_CONSTRAINT.HINGE;
    })
  | (CasimirPhysicsConstraintCommon & {
      type: typeof CASIMIR_PHYSICS_CONSTRAINT.POINT;
    })
  | (CasimirPhysicsConstraintCommon & {
      type: typeof CASIMIR_PHYSICS_CONSTRAINT.DISTANCE;
    })
  | (CasimirPhysicsConstraintCommon & {
      type: typeof CASIMIR_PHYSICS_CONSTRAINT.SIX_DOF;
    });

export interface CasimirPhysicsCharacterDesc {
  radius: number;
  halfHeight: number;
  position: CasimirPhysicsVec3;
  maxSlopeAngleDeg?: number;
  mass?: number;
  maxStrength?: number;
  stepUpHeight?: number;
}

export interface CasimirPhysicsCharacterState {
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
  readonly groundNormal: readonly [number, number, number];
  readonly groundState:
    | typeof CASIMIR_PHYSICS_GROUND_STATE.ON_GROUND
    | typeof CASIMIR_PHYSICS_GROUND_STATE.STEEP_GROUND
    | typeof CASIMIR_PHYSICS_GROUND_STATE.NOT_SUPPORTED
    | typeof CASIMIR_PHYSICS_GROUND_STATE.IN_AIR;
  readonly groundBodyId: CasimirPhysicsBodyId | 0;
}

export interface CasimirPhysicsShapeCastHit {
  readonly hit: boolean;
  readonly bodyId: CasimirPhysicsBodyId | 0;
  readonly fraction: number;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export interface CasimirPhysicsContactEvent {
  readonly type:
    | typeof CASIMIR_PHYSICS_CONTACT_EVENT.ADDED
    | typeof CASIMIR_PHYSICS_CONTACT_EVENT.PERSISTED
    | typeof CASIMIR_PHYSICS_CONTACT_EVENT.REMOVED;
  readonly bodyA: CasimirPhysicsBodyId;
  readonly bodyB: CasimirPhysicsBodyId;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
  readonly impulse: number;
}

export interface CasimirPhysicsStepStats {
  readonly activeCount: number;
  readonly totalBodies: number;
  readonly stepMs: number;
  readonly errorSeq: number;
}

export interface CasimirPhysicsRaycastScratch {
  readonly origins: Float32Array;
  readonly directions: Float32Array;
  readonly maxDistances: Float32Array;
  readonly bodyIds: Uint32Array;
  readonly hits: Float32Array;
}

export class CasimirShapeHandle {
  readonly id: CasimirPhysicsShapeId | 0;
  readonly destroyed: boolean;
  destroy(): void;
}

export class CasimirBodyHandle {
  readonly id: CasimirPhysicsBodyId | 0;
  readonly destroyed: boolean;
  destroy(): void;
}

export class CasimirConstraintHandle {
  readonly id: CasimirPhysicsConstraintId | 0;
  readonly destroyed: boolean;
  destroy(): void;
}

export class CasimirCharacterHandle {
  readonly id: CasimirPhysicsCharacterId | 0;
  readonly destroyed: boolean;
  destroy(): void;
}

export class CasimirPhysicsWorld {
  readonly id: CasimirPhysicsWorldId | 0;
  readonly isNative: boolean;
  readonly destroyed: boolean;
  readonly maxRays: number;
  readonly maxContactEvents: number;
  readonly raycastScratch: CasimirPhysicsRaycastScratch;
  readonly lastContactCount: number;
  readonly lastContactDroppedCount: number;
  readonly lastStepStats: CasimirPhysicsStepStats;
  createShape(desc: CasimirPhysicsShapeDesc): CasimirShapeHandle;
  destroyShape(shapeId: CasimirPhysicsShapeId | CasimirShapeHandle): void;
  createBody(desc: CasimirPhysicsBodyDesc): CasimirBodyHandle;
  removeBody(bodyId: CasimirPhysicsBodyId | CasimirBodyHandle): void;
  setBodyTransform(
    bodyId: CasimirPhysicsBodyId | CasimirBodyHandle,
    position: CasimirPhysicsVec3,
    rotation: CasimirPhysicsQuat,
    activate?: boolean,
  ): void;
  setBodyVelocity(
    bodyId: CasimirPhysicsBodyId | CasimirBodyHandle,
    linearVelocity: CasimirPhysicsVec3,
    angularVelocity: CasimirPhysicsVec3,
  ): void;
  applyImpulse(
    bodyId: CasimirPhysicsBodyId | CasimirBodyHandle,
    impulse: CasimirPhysicsVec3,
    worldPoint?: CasimirPhysicsVec3 | null,
  ): void;
  applyForce(
    bodyId: CasimirPhysicsBodyId | CasimirBodyHandle,
    force: CasimirPhysicsVec3,
    worldPoint?: CasimirPhysicsVec3 | null,
  ): void;
  step(
    fixedDeltaSeconds: number,
    collisionSteps?: number,
  ): CasimirPhysicsStepStats;
  readActiveTransforms(
    bodyIds: Uint32Array,
    transforms: Float32Array,
  ): number;
  raycastBatch(
    origins: Float32Array,
    directions: Float32Array,
    maxDistances: Float32Array,
    outBodyIds?: Uint32Array | null,
    outHits?: Float32Array | null,
  ): number;
  shapeCast(desc: CasimirPhysicsShapeCastDesc): CasimirPhysicsShapeCastHit | null;
  drainContactEvents(): Readonly<{
    count: number;
    droppedCount: number;
  }>;
  getContactEvent(index: number): CasimirPhysicsContactEvent | null;
  createConstraint(
    desc: CasimirPhysicsConstraintDesc,
  ): CasimirConstraintHandle;
  removeConstraint(
    constraintId: CasimirPhysicsConstraintId | CasimirConstraintHandle,
  ): void;
  createCharacter(desc: CasimirPhysicsCharacterDesc): CasimirCharacterHandle;
  updateCharacter(
    characterId: CasimirPhysicsCharacterId | CasimirCharacterHandle,
    fixedDeltaSeconds: number,
    desiredVelocity: CasimirPhysicsVec3,
  ): CasimirPhysicsCharacterState | null;
  destroyCharacter(
    characterId: CasimirPhysicsCharacterId | CasimirCharacterHandle,
  ): void;
  destroy(): void;
}

export class CasimirPhysics {
  readonly isNative: boolean;
  readonly capabilities: CasimirPhysicsCaps | null;
  createWorld(options?: CasimirPhysicsWorldOptions): CasimirPhysicsWorld;
  getLastError(): CasimirPhysicsLastError;
}

export function isNativePhysicsAvailable(): boolean;
export function requestCasimirPhysics(): CasimirPhysics;
