/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Defines the fields required to configure or inspect taapass options.
 */

export interface TAAPassOptions {
/**
 * The id setting or value used by TAAPassOptions.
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
   * The history blend setting or value used by TAAPassOptions.
   */

  historyBlend?: number;
  /**
   * The velocity weight setting or value used by TAAPassOptions.
   */

  velocityWeight?: number;
  /**
   * The camera jump threshold setting or value used by TAAPassOptions.
   */

  cameraJumpThreshold?: number; }
/**
 * Temporal antialiasing pass using projection jitter and motion-vector history reprojection.
 */

export class TAAPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'TAAPass';
  /**
   * The id setting or value used by TAAPass.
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
   * The needs gbuffer setting or value used by TAAPass.
   */

  readonly needsGBuffer: true;
  /**
   * Creates a TAAPass using the supplied configuration.
   * @param {TAAPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: TAAPassOptions);
  /**
   * Performs reset for this TAAPass.
   * @returns {this} Returns this TAAPass for method chaining.
   */
  reset(): this;
  /**
   * Performs attach for this TAAPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this TAAPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this TAAPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this TAAPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Sets the enabled represented by this TAAPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this TAAPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this TAAPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default TAAPass;
