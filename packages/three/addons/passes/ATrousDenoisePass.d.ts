import type { NativeRenderer , PassRecordContext } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
type RTPass = { outputResource: TextureResource | null };
/**
 * Configuration values accepted by atrous denoise pass.
 */

export interface ATrousDenoisePassOptions {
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
   * Selected value carried by the owning declaration.
   */

  iterations?: 1 | 2 | 3 | 4;
  /**
   * Numeric value stored by the owning declaration.
   */

  depthWeight?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  normalPower?: number;
  /**
   * Bias applied in scene units or the owner-defined range.
   */

  bias?: number;
  /**
   * Boolean option for the owning declaration.
   */

  compose?: boolean;
  /**
   * Value stored by the owning declaration.
   */

  shadowPass?: RTPass;
  /**
   * Value stored by the owning declaration.
   */

  aoPass?: RTPass;
  /**
   * Value stored by the owning declaration.
   */

  reflectionPass?: RTPass;
  /**
   * Value stored by the owning declaration.
   */

  restirDiPass?: RTPass;
  /**
   * Value stored by the owning declaration.
   */

  restirGiPass?: RTPass;
  /**
   * Value stored by the owning declaration.
   */

  inputPass?: RTPass;
}
/**
 * Edge-aware à-trous denoiser for ray-traced shadows, reflections, ReSTIR, and path-traced signals.
 */

export declare class ATrousDenoisePass {
  /**
   * Kind or type selected for this value.
   */

  readonly type: 'ATrousDenoisePass';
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
   * Value stored by the owning declaration.
   */

  readonly needsGBuffer: true;
  /**
   * Numeric value stored by the owning declaration.
   */

  iterations: number;
  /**
   * Selected value carried by the owning declaration.
   */

  shadowPass: RTPass | null;
  /**
   * Selected value carried by the owning declaration.
   */

  aoPass: RTPass | null;
  /**
   * Selected value carried by the owning declaration.
   */

  reflectionPass: RTPass | null;
  /**
   * Boolean option for the owning declaration.
   */

  compose: boolean;
  /**
   * Selected value carried by the owning declaration.
   */

  restirDiPass: RTPass | null;
  /**
   * Selected value carried by the owning declaration.
   */

  restirGiPass: RTPass | null;
  /**
   * Native output resource GPU resource used by ATrousDenoisePass.
   */

  outputResource: TextureResource | null;
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {ATrousDenoisePassOptions} [options] - Options controlling this operation.
   */
  constructor(options?: ATrousDenoisePassOptions);
  /**
   * Compiles the shader and pipeline resources required by ATrousDenoisePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {NativeRenderer} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Resolves with the this result.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Records the record command through ATrousDenoisePass.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {PassRecordContext} [context] - Input accepted by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: PassRecordContext): this;
  /**
   * Releases native resources held by this ATrousDenoisePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
