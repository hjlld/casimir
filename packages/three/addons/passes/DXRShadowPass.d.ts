import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
/**
 * Configuration values accepted by dxrshadow pass.
 */

export interface DXRShadowPassOptions {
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

  mode?: 'rayquery' | 'rtpso';
  /**
   * light radius in scene units.
   */

  lightRadius?: number;
  /**
   * Numeric samples per pixel parameter retained by DXRShadowPassOptions.
   */

  samplesPerPixel?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias?: number;
  /**
   * Zero-based light index used by DXRShadowPassOptions.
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
   * Output resource or value.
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
   * Structured needs gbuffer value retained by DXRShadowPass.
   */

  readonly needsGBuffer: true;
  /**
   * Mode selected for this operation.
   */

  mode: 'rayquery' | 'rtpso';
  /**
   * Numeric samples per pixel parameter retained by DXRShadowPass.
   */

  samplesPerPixel: number;
  /**
   * light radius in scene units.
   */

  lightRadius: number;
  /**
   * Native output resource GPU resource used by DXRShadowPass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a DXRShadowPass; supplied values configure options.
   * @param {DXRShadowPassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: DXRShadowPassOptions);
  /**
   * Compiles the shader and pipeline resources required by DXRShadowPass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through DXRShadowPass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Structured context value retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this DXRShadowPass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
