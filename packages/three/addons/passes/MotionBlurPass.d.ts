import type { BinaryCommandEncoder, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Motion-blur post pass using camera-relative motion vectors and depth.
 */

export class MotionBlurPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'MotionBlurPass';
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
   * Structured needs gbuffer value retained by MotionBlurPass.
   */

  readonly needsGBuffer: true;
  /**
   * Numeric velocity scale parameter retained by MotionBlurPass.
   */

  velocityScale: number;
  /**
   * Number of sample values represented by MotionBlurPass.
   */

  sampleCount: number;
  /**
   * max velocity bound used by MotionBlurPass.
   */

  maxVelocity: number;
  /**
   * Creates a MotionBlurPass; supplied values configure options.
   * @param {{ id?: string; name?: string; enabled?: boolean; velocityScale?: number; sampleCount?: number; maxVelocity?: number }} [options] - Options controlling this operation.
   */
  constructor(options?: { id?: string; name?: string; enabled?: boolean;
    velocityScale?: number; sampleCount?: number; maxVelocity?: number });
  /**
   * Invokes the attach operation on MotionBlurPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by MotionBlurPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through MotionBlurPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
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
