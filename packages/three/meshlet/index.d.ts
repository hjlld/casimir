export type CasimirMeshletVec3 = {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): CasimirMeshletVec3;
  copy(value: { x: number; y: number; z: number }): CasimirMeshletVec3;
};

export type CasimirMeshletEuler = {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): CasimirMeshletEuler;
};

export type CasimirMeshletQuaternion = {
  x: number;
  y: number;
  z: number;
  w: number;
  set(x: number, y: number, z: number, w: number): CasimirMeshletQuaternion;
  setFromEuler(euler: { x: number; y: number; z: number }): CasimirMeshletQuaternion;
};

export type CasimirMeshletMatrix = {
  elements: Float32Array;
};

export interface CasimirMeshletAssetDescriptor {
  name?: string;
  visible?: boolean;
  position?: Partial<CasimirMeshletVec3>;
  rotation?: Partial<CasimirMeshletEuler>;
  quaternion?: Partial<CasimirMeshletQuaternion>;
  scale?: Partial<CasimirMeshletVec3>;
  matrix?: Partial<CasimirMeshletMatrix>;
  matrixWorld?: Partial<CasimirMeshletMatrix>;
  matrixAutoUpdate?: boolean;
  meshletCount?: number;
  triangleCount?: number;
  textureCount?: number;
  instanceCount?: number;
  allTexturesReady?: boolean;
  staticVersion?: number;
  worldBounds?: Readonly<{
    min: readonly [number, number, number];
    max: readonly [number, number, number];
    center: readonly [number, number, number];
    radius: number;
  }> | null;
  resources?: { dispose(): void } | null;
  scene?: Record<string, unknown>;
  sceneUri?: `casimir-asset://${string}`;
  stats?: Readonly<Record<string, unknown>>;
  cpuHeaderBytesRead?: number;
  [key: string]: unknown;
}

export class CasimirMeshletAsset {
  constructor(descriptor?: CasimirMeshletAssetDescriptor);
  readonly isObject3D: true;
  readonly isCasimirMeshletAsset: true;
  readonly type: 'CasimirMeshletAsset' | 'CasimirMeshletMesh';
  visible: boolean;
  name: string;
  position: CasimirMeshletVec3;
  rotation: CasimirMeshletEuler;
  quaternion: CasimirMeshletQuaternion;
  scale: CasimirMeshletVec3;
  matrix: CasimirMeshletMatrix;
  matrixWorld: CasimirMeshletMatrix;
  matrixAutoUpdate: boolean;
  matrixWorldNeedsUpdate: boolean;
  matrixVersion: number;
  children: CasimirMeshletAsset[];
  parent: CasimirMeshletAsset | null;
  meshletCount: number;
  triangleCount: number;
  textureCount: number;
  instanceCount: number;
  allTexturesReady: boolean;
  staticVersion: number;
  worldBounds: CasimirMeshletAssetDescriptor['worldBounds'];
  resources: { dispose(): void } | null;
  assetDirty: boolean;
  sceneUri?: `casimir-asset://${string}`;
  scene?: Record<string, unknown>;
  stats?: Readonly<Record<string, unknown>>;
  cpuHeaderBytesRead?: number;
  add(object: CasimirMeshletAsset): this;
  remove(object: CasimirMeshletAsset): this;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
  dispatchEvent(event: { type: string; [key: string]: unknown }): void;
  traverse(callback: (object: CasimirMeshletAsset) => void): void;
  traverseVisible(callback: (object: CasimirMeshletAsset) => void): void;
  updateMatrix(): this;
  updateMatrixWorld(force?: boolean): CasimirMeshletMatrix;
  copyTransform(source: CasimirMeshletAsset): this;
  clone(): CasimirMeshletAsset | CasimirMeshletMesh;
  dispose(): void;
}

export interface CasimirMeshletMeshDescriptor
  extends CasimirMeshletAssetDescriptor {
  lodErrorThreshold?: number;
  frustumCulled?: boolean;
  hiZCulling?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  materialOverride?: unknown;
}

export interface CasimirMeshletLoadOptions {
  name?: string;
  position?: Partial<CasimirMeshletVec3>;
  rotation?: Partial<CasimirMeshletEuler>;
  scale?: Partial<CasimirMeshletVec3>;
  lodErrorThreshold?: number;
  frustumCulled?: boolean;
  hiZCulling?: boolean;
}

export interface CasimirMeshletStats {
  meshletCount: number;
  triangleCount: number;
  instanceCount: number;
  textureCount: number;
  lodErrorThreshold: number;
  allTexturesReady: boolean;
}

export class CasimirMeshletMesh extends CasimirMeshletAsset {
  constructor(descriptor?: CasimirMeshletMeshDescriptor);
  readonly isObject3D: true;
  readonly isCasimirMeshletAsset: true;
  readonly isCasimirMeshletMesh: true;
  readonly type: 'CasimirMeshletMesh';
  lodErrorThreshold: number;
  frustumCulled: boolean;
  hiZCulling: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  materialOverride: unknown;
  getMeshletStats(): CasimirMeshletStats;
  clone(): CasimirMeshletMesh;
}
