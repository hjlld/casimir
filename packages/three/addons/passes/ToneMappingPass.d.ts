/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder, NativeGpuDevice, BufferResource  } from '@casimir-gpu/gpu';
import type { NativeRenderer } from '@casimir-gpu/three';
/**
 * Names the tone mapping mode values used by the Casimir SDK.
 */

export type ToneMappingMode = 'aces' | 'agx' | 'neutral' | 'reinhard' | 'linear';
/**
 * Defines the fields required to configure or inspect tone mapping pass options.
 */

export interface ToneMappingPassOptions {
/**
 * The id setting or value used by ToneMappingPassOptions.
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
 * The mode setting or value used by ToneMappingPassOptions.
 */

mode?: ToneMappingMode;
  /**
   * The exposure setting or value used by ToneMappingPassOptions.
   */

  exposure?: number | { readonly isAutoExposurePass: true };
  /**
   * The saturation setting or value used by ToneMappingPassOptions.
   */

  saturation?: number;
  /**
   * The gamma setting or value used by ToneMappingPassOptions.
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
   * The id setting or value used by ToneMappingPass.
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
   * The mode setting or value used by ToneMappingPass.
   */

  mode: ToneMappingMode;
  /**
   * The exposure setting or value used by ToneMappingPass.
   */

  exposure: number | BufferResource | { readonly isAutoExposurePass: true };
  /**
   * Creates a ToneMappingPass using the supplied configuration.
   * @param {ToneMappingPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: ToneMappingPassOptions);
  /**
   * Sets the mode represented by this ToneMappingPass.
   * @param {ToneMappingMode} mode - Input value consumed by this operation.
   * @returns {this} Returns this ToneMappingPass for method chaining.
   */
  setMode(mode: ToneMappingMode): this;
  /**
   * Sets the exposure represented by this ToneMappingPass.
   * @param {number | BufferResource | { readonly isAutoExposurePass: true }} value - Operand consumed by this operation.
   * @returns {this} Returns this ToneMappingPass for method chaining.
   */
  setExposure(value: number | BufferResource | { readonly isAutoExposurePass: true }): this;
  /**
   * Performs attach for this ToneMappingPass.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {this} Returns this ToneMappingPass for method chaining.
   */
  attach(renderer: NativeRenderer): this;
  /**
   * Performs compile for this ToneMappingPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer?: NativeRenderer): Promise<void>;
  /**
   * Performs record for this ToneMappingPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  record(encoder: BinaryCommandEncoder, context: Record<string, JsonValue>): void;
  /**
   * Releases native resources held by this ToneMappingPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default ToneMappingPass;
