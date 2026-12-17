/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect dxrshadow pass options.
 */

export interface DXRShadowPassOptions {
  /**
   * The id setting or value used by DXRShadowPassOptions.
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
   * The mode setting or value used by DXRShadowPassOptions.
   */

  mode?: 'rayquery' | 'rtpso';
  /**
   * The light radius setting or value used by DXRShadowPassOptions.
   */

  lightRadius?: number;
  /**
   * The samples per pixel setting or value used by DXRShadowPassOptions.
   */

  samplesPerPixel?: number;
  /**
   * The bias setting or value used by DXRShadowPassOptions.
   */

  bias?: number;
  /**
   * The light index setting or value used by DXRShadowPassOptions.
   */

  lightIndex?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The output setting or value used by DXRShadowPassOptions.
   */

  output?: TextureResource;
}
/**
 * Provides dxrshadow pass operations and state for the Casimir SDK.
 */

export declare class DXRShadowPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'DXRShadowPass';
  /**
   * The id setting or value used by DXRShadowPass.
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
   * The needs gbuffer setting or value used by DXRShadowPass.
   */

  readonly needsGBuffer: true;
  /**
   * The mode setting or value used by DXRShadowPass.
   */

  mode: 'rayquery' | 'rtpso';
  /**
   * The samples per pixel setting or value used by DXRShadowPass.
   */

  samplesPerPixel: number;
  /**
   * The light radius setting or value used by DXRShadowPass.
   */

  lightRadius: number;
  /**
   * The output resource setting or value used by DXRShadowPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a DXRShadowPass using the supplied configuration.
   * @param {DXRShadowPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: DXRShadowPassOptions);
  /**
   * Performs compile for this DXRShadowPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this DXRShadowPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this DXRShadowPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this DXRShadowPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
