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
   * Numeric setting or measurement for `threshold`.
   */

  threshold: number;
  /**
   * Numeric setting or measurement for `strength`.
   */

  strength: number;
  /**
   * Radius in scene units.
   */

  radius: number;
  /**
   * Creates an instance configured by the supplied values.
   * @param {{ id?: string; name?: string; enabled?: boolean; threshold?: number; strength?: number; radius?: number }} [options] - Configuration values for this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    threshold?: number; strength?: number; radius?: number });
  /**
   * Performs the operation declared by this signature.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by BloomPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>}
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Encodes this pass into the command stream through BloomPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Value supplied for `context`.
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
   * @returns {TransientTexturePoolStats}
   */
  getStats(): TransientTexturePoolStats;
  /**
   * Releases native resources held by this BloomPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default BloomPass;
