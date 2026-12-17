import type { Object3D } from '@casimir-gpu/three';
export interface ProceduralAsset { id: string; kind: string; geometry: string; bounds: number[]; [key: string]: unknown; }
export declare function createProceduralAsset(asset: ProceduralAsset, options?: Record<string, unknown>): Object3D;
export declare function normalizeAnchor(input: Record<string, unknown>): Readonly<Record<string, unknown>>;
export declare function matchAnchor(anchor: Record<string, unknown>, filter?: Record<string, unknown>): boolean;
export declare function queryAnchors(anchors: Array<Record<string, unknown>>, filter?: Record<string, unknown>): Array<Record<string, unknown>>;
export declare class DirectorAssets {
  registerAsset(asset: Record<string, unknown>): Readonly<Record<string, unknown>>;
  listAssets(): Array<Record<string, unknown>>;
  getAsset(id: string): Record<string, unknown> | null;
  create(id: string, options?: Record<string, unknown>): Object3D;
}
