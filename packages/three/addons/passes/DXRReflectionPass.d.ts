import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Configuration values accepted by dxrreflection pass.
 */

export interface DXRReflectionPassOptions {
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
   * max roughness bound used by DXRReflectionPassOptions.
   */

  maxRoughness?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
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
   * Output resource or value.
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
   * Structured needs gbuffer value retained by DXRReflectionPass.
   */

  readonly needsGBuffer: true;
  /**
   * max roughness bound used by DXRReflectionPass.
   */

  maxRoughness: number;
  /**
   * Native output resource GPU resource used by DXRReflectionPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a DXRReflectionPass; supplied values configure options.
   * @param {DXRReflectionPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: DXRReflectionPassOptions);
  /**
   * Compiles the shader and pipeline resources required by DXRReflectionPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through DXRReflectionPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this DXRReflectionPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
