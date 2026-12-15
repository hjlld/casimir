export type CasimirRaycastBackend = 'jolt-bvh' | 'cpu-bvh';

export interface CasimirRaycastVector3 {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): this;
  copy(value: { x: number; y: number; z: number }): this;
  clone(): CasimirRaycastVector3;
}

export interface CasimirRaycastRay {
  origin: CasimirRaycastVector3;
  direction: CasimirRaycastVector3;
}

export interface CasimirRaycastTarget {
  visible?: boolean;
  isMesh?: boolean;
  isInstancedMesh?: boolean;
  material?: unknown;
  geometry?: unknown;
  matrixWorld?: { elements: ArrayLike<number> };
  parent?: CasimirRaycastTarget | null;
  children?: CasimirRaycastTarget[];
  updateMatrixWorld?(force?: boolean): void;
}

export interface CasimirRaycastHit<TTarget = CasimirRaycastTarget> {
  distance: number;
  point: CasimirRaycastVector3;
  normal: CasimirRaycastVector3;
  object: TTarget;
  bodyId?: number;
  instanceId?: number;
  faceIndex?: number;
  face?: {
    a: number;
    b: number;
    c: number;
    normal: CasimirRaycastVector3;
  };
  backend: CasimirRaycastBackend;
}

export interface CasimirRaycastPhysicsWorld {
  readonly isNative?: boolean;
  readonly bodyCount?: number;
  raycastBatch(
    origins: Float32Array,
    directions: Float32Array,
    maxDistances: Float32Array,
    outBodyIds: Uint32Array,
    outHits: Float32Array,
  ): number;
  getBoundMesh?(bodyId: number): CasimirRaycastTarget | null;
  getBoundObject?(bodyId: number): CasimirRaycastTarget | null;
  getBoundMeshes?(): Iterable<CasimirRaycastTarget>;
}

export interface CasimirRaycasterFallback {
  set?(origin: { x: number; y: number; z: number }, direction: { x: number; y: number; z: number }): void;
  setFromCamera?(
    coords: { x: number; y: number },
    camera: CasimirRaycastCamera,
  ): void;
  intersectObjects?(
    objects: readonly CasimirRaycastTarget[],
    recursive: boolean,
    target: Array<Omit<CasimirRaycastHit, 'backend'> & {
      backend?: CasimirRaycastBackend;
    }>,
  ): readonly (Omit<CasimirRaycastHit, 'backend'> & {
    backend?: CasimirRaycastBackend;
  })[];
}

export interface CasimirRaycastCamera {
  readonly isPerspectiveCamera?: boolean;
  readonly type?: string;
  matrixWorld?: { elements: ArrayLike<number> };
  projectionMatrixInverse?: { elements: ArrayLike<number> };
  updateMatrixWorld?(force?: boolean): void;
}

export interface CasimirRaycasterOptions {
  physicsWorld?: CasimirRaycastPhysicsWorld | null;
  fallbackRaycaster?: CasimirRaycasterFallback | null;
}

export interface CasimirRaycasterBatchRay {
  origin: { x: number; y: number; z: number };
  direction: { x: number; y: number; z: number };
  near?: number;
  far?: number;
}

export interface CasimirRaycasterBatchOptions {
  object?: CasimirRaycastTarget;
  objects?: readonly CasimirRaycastTarget[];
  scene?: CasimirRaycastTarget;
  recursive?: boolean;
  near?: number;
  far?: number;
}

export class CasimirRaycaster {
  constructor(
    origin?: { x?: number; y?: number; z?: number },
    direction?: { x?: number; y?: number; z?: number },
    near?: number,
    far?: number,
    options?: CasimirRaycasterOptions,
  );
  readonly ray: CasimirRaycastRay;
  near: number;
  far: number;
  camera: CasimirRaycastCamera | null;
  physicsWorld: CasimirRaycastPhysicsWorld | null;
  fallbackRaycaster: CasimirRaycasterFallback | null;
  set(
    origin: { x?: number; y?: number; z?: number },
    direction: { x?: number; y?: number; z?: number },
  ): this;
  setFromCamera(
    coords: { x: number; y: number },
    camera: CasimirRaycastCamera,
  ): this;
  setPhysicsWorld(physicsWorld: CasimirRaycastPhysicsWorld | null): this;
  intersectObject<TTarget extends CasimirRaycastTarget = CasimirRaycastTarget>(
    object: TTarget,
    recursive?: boolean,
    optionalTarget?: CasimirRaycastHit<TTarget>[],
  ): CasimirRaycastHit<TTarget>[];
  intersectObjects<TTarget extends CasimirRaycastTarget = CasimirRaycastTarget>(
    objects: readonly TTarget[],
    recursive?: boolean,
    optionalTarget?: CasimirRaycastHit<TTarget>[],
  ): CasimirRaycastHit<TTarget>[];
  intersectScene<TTarget extends CasimirRaycastTarget = CasimirRaycastTarget>(
    scene: TTarget,
    optionalTarget?: CasimirRaycastHit<TTarget>[],
  ): CasimirRaycastHit<TTarget>[];
  raycastBatch(
    rays: readonly CasimirRaycasterBatchRay[],
    options?: CasimirRaycasterBatchOptions,
  ): CasimirRaycastHit[][];
}
