/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { Object3D, PerspectiveCamera, Scene } from '@casimir-gpu/three';
import type { NativeRenderer } from '@casimir-gpu/three/renderer';

/**
 * Defines the fields required to configure or inspect director asset.
 */

export interface DirectorAsset {
  /**
   * The id setting or value used by DirectorAsset.
   */

  id: string;
  /**
   * The kind setting or value used by DirectorAsset.
   */

  kind?: 'prop' | 'character' | string;
  /**
   * The geometry setting or value used by DirectorAsset.
   */

  geometry?: 'box' | 'sphere' | 'cylinder' | 'character' | string;
  /**
   * The bounds setting or value used by DirectorAsset.
   */

  bounds?: [number, number, number];
  /**
   * The color setting or value used by DirectorAsset.
   */

  color?: number;
  /**
   * The roughness setting or value used by DirectorAsset.
   */

  roughness?: number;
  /**
   * The metalness setting or value used by DirectorAsset.
   */

  metalness?: number;
  /**
   * The uri setting or value used by DirectorAsset.
   */

  uri?: string | null;
}
/**
 * Defines the fields required to configure or inspect director anchor.
 */

export interface DirectorAnchor {
  /**
   * The id setting or value used by DirectorAnchor.
   */

  id: string;
  /**
   * Position vector in the coordinate space documented by the owner.
   */

  position?: [number, number, number];
  /**
   * Rotation represented in the convention documented by the owner.
   */

  rotation?: [number, number, number];
  /**
   * The tags setting or value used by DirectorAnchor.
   */

  tags?: string[];
  /**
   * The group setting or value used by DirectorAnchor.
   */

  group?: string | null;
}
/**
 * Defines the fields required to configure or inspect director stage options.
 */

export interface DirectorStageOptions {
  /**
   * The scene setting or value used by DirectorStageOptions.
   */

  scene?: Scene;
  /**
   * The camera setting or value used by DirectorStageOptions.
   */

  camera?: PerspectiveCamera;
  /**
   * Casimir renderer associated with the operation.
   */

  renderer?: NativeRenderer;
  /**
   * The physics world setting or value used by DirectorStageOptions.
   */

  physicsWorld?: JsonValue;
  /**
   * The physics setting or value used by DirectorStageOptions.
   */

  physics?: JsonValue;
  /**
   * The expose global setting or value used by DirectorStageOptions.
   */

  exposeGlobal?: boolean;
  /**
   * The call setting or value used by DirectorStageOptions.
   */

  [key: string]: JsonValue;
}
/**
 * Defines the fields required to configure or inspect director entity.
 */

export interface DirectorEntity {
/**
 * The id setting or value used by DirectorEntity.
 */

id: string;
/**
 * The entity id setting or value used by DirectorEntity.
 */

entityId: string;
/**
 * The asset setting or value used by DirectorEntity.
 */

asset: string;
/**
 * The kind setting or value used by DirectorEntity.
 */

kind: string;
/**
 * The call setting or value used by DirectorEntity.
 */

[key: string]: JsonValue; }

/**
 * Staged scene controller for camera shots, entities, physics, and lipsync.
 */

export declare class DirectorStage {
  /**
   * Creates a DirectorStage using the supplied configuration.
   * @param {DirectorStageOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: DirectorStageOptions);
  /**
   * The disposed setting or value used by DirectorStage.
   */

  readonly disposed: boolean;
  /**
   * The time sec setting or value used by DirectorStage.
   */

  readonly timeSec: number;
  /**
   * The frame setting or value used by DirectorStage.
   */

  readonly frame: number;
  /**
   * The entity count setting or value used by DirectorStage.
   */

  readonly entityCount: number;
  /**
   * The audio tracks setting or value used by DirectorStage.
   */

  readonly audioTracks: Array<Record<string, JsonValue>>;
  /**
   * Performs register asset for this DirectorStage.
   * @param {DirectorAsset} asset - Input value consumed by this operation.
   * @returns {Readonly<DirectorAsset>} Returns the result produced by the operation.
   */
  registerAsset(asset: DirectorAsset): Readonly<DirectorAsset>;
  /**
   * Performs list assets for this DirectorStage.
   * @returns {DirectorAsset[]} Returns the result produced by the operation.
   */
  listAssets(): DirectorAsset[];
  /**
   * Performs register anchor for this DirectorStage.
   * @param {DirectorAnchor} anchor - Input value consumed by this operation.
   * @returns {Readonly<DirectorAnchor>} Returns the result produced by the operation.
   */
  registerAnchor(anchor: DirectorAnchor): Readonly<DirectorAnchor>;
  /**
   * Performs query anchors for this DirectorStage.
   * @param {Record<string, JsonValue>} filter - Input value consumed by this operation.
   * @returns {DirectorAnchor[]} Returns the result produced by the operation.
   */
  queryAnchors(filter?: Record<string, JsonValue>): DirectorAnchor[];
  /**
   * Performs spawn entity for this DirectorStage.
   * @param {Record<string, JsonValue>} spec - Input value consumed by this operation.
   * @returns {DirectorEntity} Returns the result produced by the operation.
   */
  spawnEntity(spec?: Record<string, JsonValue>): DirectorEntity;
  /**
   * Removes the identified item from this DirectorStage.
   * @param {string} entityId - Input value consumed by this operation.
   * @returns {boolean} Returns the result produced by the operation.
   */
  removeEntity(entityId: string): boolean;
  /**
   * Returns the entity represented by this DirectorStage.
   * @param {string} entityId - Input value consumed by this operation.
   * @returns {DirectorEntity | null} Returns the result produced by the operation.
   */
  getEntity(entityId: string): DirectorEntity | null;
  /**
   * Performs attach jolt body for this DirectorStage.
   * @param {string} entityId - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} description - Input value consumed by this operation.
   * @returns {Record<string, JsonValue>} Returns the result produced by the operation.
   */
  attachJoltBody(entityId: string, description?: Record<string, JsonValue>): Record<string, JsonValue>;
  /**
   * Sets the anim pose represented by this DirectorStage.
   * @param {string} entityId - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} spec - Input value consumed by this operation.
   * @returns {Record<string, JsonValue>} Returns the result produced by the operation.
   */
  setAnimPose(entityId: string, spec?: Record<string, JsonValue>): Record<string, JsonValue>;
  /**
   * Sets the look at represented by this DirectorStage.
   * @param {string} entityId - Input value consumed by this operation.
   * @param {[number, number, number] | null} target - Operand consumed by this operation.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {Record<string, JsonValue>} Returns the result produced by the operation.
   */
  setLookAt(entityId: string, target: [number, number, number] | null, options?: Record<string, JsonValue>): Record<string, JsonValue>;
  /**
   * Adds the supplied input to this DirectorStage.
   * @param {Record<string, JsonValue>} spec - Input value consumed by this operation.
   * @returns {Promise<Record<string, JsonValue>>} Returns the result produced by the operation.
   */
  addAudioLipsync(spec?: Record<string, JsonValue>): Promise<Record<string, JsonValue>>;
  /**
   * Sets the camera shot represented by this DirectorStage.
   * @param {Record<string, JsonValue>} spec - Input value consumed by this operation.
   * @returns {Record<string, JsonValue>} Returns the result produced by the operation.
   */
  setCameraShot(spec?: Record<string, JsonValue>): Record<string, JsonValue>;
  /**
   * Performs render offscreen for this DirectorStage.
   * @param {Record<string, JsonValue>} options - Configuration consumed by this operation.
   * @returns {Promise<Record<string, JsonValue>>} Returns the result produced by the operation.
   */
  renderOffscreen(options?: Record<string, JsonValue>): Promise<Record<string, JsonValue>>;
  /**
   * Performs step for this DirectorStage.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @param {number} timeSec - Input value consumed by this operation.
   * @returns {{ frame: number; timeSec: number }} Returns the result produced by the operation.
   */
  step(deltaSeconds?: number, timeSec?: number): { frame: number; timeSec: number };
  /**
   * Returns the telemetry represented by this DirectorStage.
   * @returns {Record<string, JsonValue>} Returns the result produced by the operation.
   */
  getTelemetry(): Record<string, JsonValue>;
  /**
   * Performs compute state hash for this DirectorStage.
   * @returns {string} Returns the result produced by the operation.
   */
  computeStateHash(): string;
  /**
   * Releases native resources held by this DirectorStage.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default DirectorStage;
