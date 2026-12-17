/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { Object3D } from '@casimir-gpu/three';
/**
 * Defines the fields required to configure or inspect procedural asset.
 */

export interface ProceduralAsset {
/**
 * The id setting or value used by ProceduralAsset.
 */

id: string;
/**
 * The kind setting or value used by ProceduralAsset.
 */

kind: string;
/**
 * The geometry setting or value used by ProceduralAsset.
 */

geometry: string;
/**
 * The bounds setting or value used by ProceduralAsset.
 */

bounds: number[];
/**
 * The call setting or value used by ProceduralAsset.
 */

[key: string]: JsonValue; }
/**
 * Builds a procedural scene object from an asset descriptor.
 */

export declare function createProceduralAsset(asset: ProceduralAsset, options?: Record<string, JsonValue>): Object3D;
/**
 * Normalizes a named scene anchor.
 */

export declare function normalizeAnchor(input: Record<string, JsonValue>): Readonly<Record<string, JsonValue>>;
/**
 * Tests anchor group and tag requirements.
 */

export declare function matchAnchor(anchor: Record<string, JsonValue>, filter?: Record<string, JsonValue>): boolean;
/**
 * Finds anchors matching group, tag, and proximity filters.
 */

export declare function queryAnchors(anchors: Array<Record<string, JsonValue>>, filter?: Record<string, JsonValue>): Array<Record<string, JsonValue>>;
/**
 * Registry of built-in and custom procedural scene assets.
 */

export declare class DirectorAssets {
  /**
   * Performs register asset for this DirectorAssets.
   * @param {Record<string, JsonValue>} asset - Input value consumed by this operation.
   * @returns {Readonly<Record<string, JsonValue>>} Returns the result produced by the operation.
   */
  registerAsset(asset: Record<string, JsonValue>): Readonly<Record<string, JsonValue>>;
  /**
   * Performs list assets for this DirectorAssets.
   * @returns {Array<Record<string, JsonValue>>} Returns the result produced by the operation.
   */
  listAssets(): Array<Record<string, JsonValue>>;
  /**
   * Returns the asset represented by this DirectorAssets.
   * @param {string} id - Input value consumed by this operation.
   * @returns {Record<string, JsonValue> | null} Returns the result produced by the operation.
   */
  getAsset(id: string): Record<string, JsonValue> | null;
  /**
   * Performs create for this DirectorAssets.
   * @param {string} id - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {Object3D} Returns the result produced by the operation.
   */
  create(id: string, options?: Record<string, JsonValue>): Object3D;
}
