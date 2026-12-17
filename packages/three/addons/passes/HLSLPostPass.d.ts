/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Defines the fields required to configure or inspect hlslpost pass options.
 */

export interface HLSLPostPassOptions {
/**
 * The id setting or value used by HLSLPostPassOptions.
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
   * The hlsl source setting or value used by HLSLPostPassOptions.
   */

  hlslSource?: string;
  /**
   * The fragment setting or value used by HLSLPostPassOptions.
   */

  fragment?: string;
  /**
   * The uniforms setting or value used by HLSLPostPassOptions.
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
   * The id setting or value used by HLSLPostPass.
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
   * The uniforms setting or value used by HLSLPostPass.
   */

  readonly uniforms: Record<string, number | boolean | number[] | Float32Array>;
  /**
   * Creates a HLSLPostPass using the supplied configuration.
   * @param {HLSLPostPassOptions} options - Configuration consumed by this operation.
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
   * Performs attach for this HLSLPostPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this HLSLPostPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this HLSLPostPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this HLSLPostPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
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
