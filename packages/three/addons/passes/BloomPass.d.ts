/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
import type { TransientTexturePoolStats } from '@casimir-gpu/three/addons/passes/TransientTexturePool';
/**
 * HDR bloom pass built from threshold, downsample, upsample, and combine stages.
 */

export class BloomPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'BloomPass';
  /**
   * The id setting or value used by BloomPass.
   */

  readonly id: string;
  /**
   * Name used to identify this object in diagnostics.
   */

  readonly name: string;
  /**
   * Whether the feature is active.
   */

  enabled: boolean;
  /**
   * The threshold setting or value used by BloomPass.
   */

  threshold: number;
  /**
   * The strength setting or value used by BloomPass.
   */

  strength: number;
  /**
   * The radius setting or value used by BloomPass.
   */

  radius: number;
  /**
   * Creates a BloomPass using the supplied configuration.
   * @param {{ id?: string; name?: string; enabled?: boolean; threshold?: number; strength?: number; radius?: number }} options - Configuration consumed by this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    threshold?: number; strength?: number; radius?: number });
  /**
   * Performs attach for this BloomPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this BloomPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this BloomPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this BloomPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Sets the enabled represented by this BloomPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this BloomPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Returns the stats represented by this BloomPass.
   * @returns {TransientTexturePoolStats} Returns the result produced by the operation.
   */
  getStats(): TransientTexturePoolStats;
  /**
   * Releases native resources held by this BloomPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default BloomPass;
