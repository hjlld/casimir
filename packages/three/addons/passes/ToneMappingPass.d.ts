import type { BinaryCommandEncoder, NativeGpuDevice, BufferResource  } from '@casimir-gpu/gpu';
import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
/**
 * Type used for tone mapping mode values in the Casimir SDK.
 */

export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'reinhard' | 'linear';
/**
 * Configuration values accepted by tone mapping pass.
 */

export interface ToneMappingPassOptions {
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
 * Mode selected for this operation.
 */

mode?: ToneMappingMode;
  /**
   * Numeric exposure parameter retained by ToneMappingPassOptions.
   */

  exposure?: number | { readonly isAutoExposurePass: true };
  /**
   * Numeric saturation parameter retained by ToneMappingPassOptions.
   */

  saturation?: number;
  /**
   * Numeric gamma parameter retained by ToneMappingPassOptions.
   */

  gamma?: number; }
/**
 * HDR tone-mapping pass supporting ACES, AgX, neutral, Reinhard, and linear transforms.
 */

export class ToneMappingPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'ToneMappingPass';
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
   * Mode selected for this operation.
   */

  mode: ToneMappingMode;
  /**
   * Numeric exposure parameter retained by ToneMappingPass.
   */

  exposure: number | BufferResource | { readonly isAutoExposurePass: true };
  /**
   * Creates a ToneMappingPass; supplied values configure options.
   * @param {ToneMappingPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: ToneMappingPassOptions);
  /**
   * Sets the mode represented by this ToneMappingPass.
   * @param {ToneMappingMode} mode - Mode selected for this operation. supplied to this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setMode(mode: ToneMappingMode): this;
  /**
   * Sets the exposure represented by this ToneMappingPass.
   * @param {number | BufferResource | { readonly isAutoExposurePass: true }} value - Operand consumed by this operation.
   * @returns {this} Returns this ToneMappingPass for method chaining.
   */
  setExposure(value: number | BufferResource | { readonly isAutoExposurePass: true }): this;
  /**
   * Invokes the attach operation on ToneMappingPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this instance for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Compiles the shader and pipeline resources required by ToneMappingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} [renderer] - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Resolves with the void result.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Records the record command through ToneMappingPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} context - Structured context value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: PassRecordContext): void;
  /**
   * Releases native resources held by this ToneMappingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default ToneMappingPass;
