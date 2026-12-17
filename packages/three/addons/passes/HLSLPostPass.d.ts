import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Configuration values accepted by hlslpost pass.
 */

export interface HLSLPostPassOptions {
/**
 * Stable identifier.
 */

id?: string;
/**
 * Name used to identify this object in diagnostics.
 */

name?: string;
/**
 * Whether the feature is active.
 */

enabled?: boolean;
  /**
   * Text identifying HLSL source for HLSLPostPassOptions.
   */

  hlslSource?: string;
  /**
   * Text identifying fragment for HLSLPostPassOptions.
   */

  fragment?: string;
  /**
   * Named uniform values keyed by reflected shader name.
   */

  uniforms?: Record<string, number | boolean | number[] | Float32Array>; }
/**
 * Full-screen post pass authored as an HLSL color transform with typed uniforms.
 */

export class HLSLPostPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'HLSLPostPass';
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
   * Named uniform values keyed by reflected shader name.
   */

  readonly uniforms: Record<string, number | boolean | number[] | Float32Array>;
  /**
   * Creates a HLSLPostPass; supplied values configure options.
   * @param {HLSLPostPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: HLSLPostPassOptions);
  /**
   * Sets the uniform represented by this HLSLPostPass.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {number | boolean | number[] | Float32Array} value - Operand consumed by this operation.
   * @returns {this} Returns this HLSLPostPass for method chaining.
   */
  setUniform(name: string, value: number | boolean | number[] | Float32Array): this;
  /**
   * Invokes the attach operation on HLSLPostPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by HLSLPostPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through HLSLPostPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Sets the enabled represented by this HLSLPostPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this HLSLPostPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this HLSLPostPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default HLSLPostPass;
