import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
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
   * Stable identifier.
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
   * Numeric threshold parameter retained by BloomPass.
   */

  threshold: number;
  /**
   * Numeric strength parameter retained by BloomPass.
   */

  strength: number;
  /**
   * Radius in scene units.
   */

  radius: number;
  /**
   * Creates a BloomPass; supplied values configure options.
   * @param {{ id?: string; name?: string; enabled?: boolean; threshold?: number; strength?: number; radius?: number }} [options] - Options controlling this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    threshold?: number; strength?: number; radius?: number });
  /**
   * Invokes the attach operation on BloomPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by BloomPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through BloomPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Sets the enabled represented by this BloomPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this BloomPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Returns the stats represented by this BloomPass.
   * @returns {TransientTexturePoolStats} Returns the TransientTexturePoolStats value produced by the member.
   */
  getStats(): TransientTexturePoolStats;
  /**
   * Releases native resources held by this BloomPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default BloomPass;
