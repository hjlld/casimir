/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect rtaopass options.
 */

export interface RTAOPassOptions {
  /**
   * The id setting or value used by RTAOPassOptions.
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
   * The radius setting or value used by RTAOPassOptions.
   */

  radius?: number;
  /**
   * The bias setting or value used by RTAOPassOptions.
   */

  bias?: number;
  /**
   * The samples per pixel setting or value used by RTAOPassOptions.
   */

  samplesPerPixel?: number;
  /**
   * The intensity setting or value used by RTAOPassOptions.
   */

  intensity?: number;
  /**
   * The temporal blend setting or value used by RTAOPassOptions.
   */

  temporalBlend?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The output setting or value used by RTAOPassOptions.
   */

  output?: TextureResource;
}
/**
 * Ray-traced ambient-occlusion pass with configurable samples per pixel.
 */

export declare class RTAOPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'RTAOPass';
  /**
   * The id setting or value used by RTAOPass.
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
   * The needs gbuffer setting or value used by RTAOPass.
   */

  readonly needsGBuffer: true;
  /**
   * The radius setting or value used by RTAOPass.
   */

  radius: number;
  /**
   * The bias setting or value used by RTAOPass.
   */

  bias: number;
  /**
   * The samples per pixel setting or value used by RTAOPass.
   */

  samplesPerPixel: number;
  /**
   * The intensity setting or value used by RTAOPass.
   */

  intensity: number;
  /**
   * The output resource setting or value used by RTAOPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a RTAOPass using the supplied configuration.
   * @param {RTAOPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: RTAOPassOptions);
  /**
   * Performs compile for this RTAOPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this RTAOPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this RTAOPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this RTAOPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
