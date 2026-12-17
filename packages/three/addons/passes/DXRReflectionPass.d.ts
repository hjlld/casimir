/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect dxrreflection pass options.
 */

export interface DXRReflectionPassOptions {
  /**
   * The id setting or value used by DXRReflectionPassOptions.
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
   * The max roughness setting or value used by DXRReflectionPassOptions.
   */

  maxRoughness?: number;
  /**
   * The bias setting or value used by DXRReflectionPassOptions.
   */

  bias?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The output setting or value used by DXRReflectionPassOptions.
   */

  output?: TextureResource;
}
/**
 * Provides dxrreflection pass operations and state for the Casimir SDK.
 */

export declare class DXRReflectionPass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'DXRReflectionPass';
  /**
   * The id setting or value used by DXRReflectionPass.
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
   * The needs gbuffer setting or value used by DXRReflectionPass.
   */

  readonly needsGBuffer: true;
  /**
   * The max roughness setting or value used by DXRReflectionPass.
   */

  maxRoughness: number;
  /**
   * The output resource setting or value used by DXRReflectionPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a DXRReflectionPass using the supplied configuration.
   * @param {DXRReflectionPassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: DXRReflectionPassOptions);
  /**
   * Performs compile for this DXRReflectionPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this DXRReflectionPass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this DXRReflectionPass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this DXRReflectionPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
