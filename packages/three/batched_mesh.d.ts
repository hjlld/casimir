export class BatchedMesh {
  constructor(
    maxInstanceCount: number,
    maxVertexCount: number,
    maxIndexCount?: number,
    material?: unknown,
  );
  readonly isBatchedMesh: true;
  readonly instanceCount: number;
  readonly maxInstanceCount: number;
  perObjectFrustumCulled: boolean;
  sortObjects: boolean;
  customSort: ((list: unknown[], camera: unknown) => void) | null;
  addGeometry(
    geometry: unknown,
    reservedVertexCount?: number,
    reservedIndexCount?: number,
  ): number;
  addInstance(geometryId: number): number;
  getGeometryAt(geometryId: number): unknown | null;
  getGeometryIdAt(instanceId: number): number;
  getGeometryRangeAt(
    geometryId: number,
    target?: Record<string, number>,
  ): Record<string, number>;
  getMatrixAt(
    instanceId: number,
    matrix: { fromArray(array: ArrayLike<number>, offset: number): unknown },
  ): unknown;
  setMatrixAt(instanceId: number, matrix: unknown): this;
  getVisibleAt(instanceId: number): boolean;
  setVisibleAt(instanceId: number, visible: boolean): this;
  computeBoundingBox(): void;
  computeBoundingSphere(): void;
}
