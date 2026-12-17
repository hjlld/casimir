/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Motion-blur post pass using camera-relative motion vectors and depth.
 */

export class MotionBlurPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'MotionBlurPass';
  /**
   * The id setting or value used by MotionBlurPass.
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
   * The needs gbuffer setting or value used by MotionBlurPass.
   */

  readonly needsGBuffer: true;
  /**
   * The velocity scale setting or value used by MotionBlurPass.
   */

  velocityScale: number;
  /**
   * The sample count setting or value used by MotionBlurPass.
   */

  sampleCount: number;
  /**
   * The max velocity setting or value used by MotionBlurPass.
   */

  maxVelocity: number;
  /**
   * Creates a MotionBlurPass using the supplied configuration.
   * @param {{ id?: string; name?: string; enabled?: boolean; velocityScale?: number; sampleCount?: number; maxVelocity?: number }} options - Configuration consumed by this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    velocityScale?: number; sampleCount?: number; maxVelocity?: number });
  /**
   * Performs attach for this MotionBlurPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this MotionBlurPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this MotionBlurPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this MotionBlurPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Sets the enabled represented by this MotionBlurPass.
   * @param {boolean} enabled - Whether the feature is active.
   * @returns {this} Returns this MotionBlurPass for method chaining.
   */
  setEnabled(enabled: boolean): this;
  /**
   * Releases native resources held by this MotionBlurPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default MotionBlurPass;
