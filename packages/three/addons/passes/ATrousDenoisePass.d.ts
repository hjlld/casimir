/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { NativeRenderer } from '@casimir-gpu/three';
import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource  } from '@casimir-gpu/gpu';
type RTPass = { outputResource: TextureResource | null };
/**
 * Defines the fields required to configure or inspect atrous denoise pass options.
 */

export interface ATrousDenoisePassOptions {
  /**
   * The id setting or value used by ATrousDenoisePassOptions.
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
   * The iterations setting or value used by ATrousDenoisePassOptions.
   */

  iterations?: 1 | 2 | 3 | 4;
  /**
   * The depth weight setting or value used by ATrousDenoisePassOptions.
   */

  depthWeight?: number;
  /**
   * The normal power setting or value used by ATrousDenoisePassOptions.
   */

  normalPower?: number;
  /**
   * The bias setting or value used by ATrousDenoisePassOptions.
   */

  bias?: number;
  /**
   * The compose setting or value used by ATrousDenoisePassOptions.
   */

  compose?: boolean;
  /**
   * The shadow pass setting or value used by ATrousDenoisePassOptions.
   */

  shadowPass?: RTPass;
  /**
   * The ao pass setting or value used by ATrousDenoisePassOptions.
   */

  aoPass?: RTPass;
  /**
   * The reflection pass setting or value used by ATrousDenoisePassOptions.
   */

  reflectionPass?: RTPass;
  /**
   * The restir di pass setting or value used by ATrousDenoisePassOptions.
   */

  restirDiPass?: RTPass;
  /**
   * The restir gi pass setting or value used by ATrousDenoisePassOptions.
   */

  restirGiPass?: RTPass;
  /**
   * The input pass setting or value used by ATrousDenoisePassOptions.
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
   * The id setting or value used by ATrousDenoisePass.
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
   * The needs gbuffer setting or value used by ATrousDenoisePass.
   */

  readonly needsGBuffer: true;
  /**
   * The iterations setting or value used by ATrousDenoisePass.
   */

  iterations: number;
  /**
   * The shadow pass setting or value used by ATrousDenoisePass.
   */

  shadowPass: RTPass | null;
  /**
   * The ao pass setting or value used by ATrousDenoisePass.
   */

  aoPass: RTPass | null;
  /**
   * The reflection pass setting or value used by ATrousDenoisePass.
   */

  reflectionPass: RTPass | null;
  /**
   * The compose setting or value used by ATrousDenoisePass.
   */

  compose: boolean;
  /**
   * The restir di pass setting or value used by ATrousDenoisePass.
   */

  restirDiPass: RTPass | null;
  /**
   * The restir gi pass setting or value used by ATrousDenoisePass.
   */

  restirGiPass: RTPass | null;
  /**
   * The output resource setting or value used by ATrousDenoisePass.
   */

  outputResource: TextureResource | null;
  /**
   * Creates a ATrousDenoisePass using the supplied configuration.
   * @param {ATrousDenoisePassOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: ATrousDenoisePassOptions);
  /**
   * Performs compile for this ATrousDenoisePass.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {JsonValue} renderer - Casimir renderer associated with the operation.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  compile(device: NativeGpuDevice, renderer: NativeRenderer): Promise<this>;
  /**
   * Performs record for this ATrousDenoisePass.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} context - Input value consumed by this operation.
   * @returns {this} Returns this ATrousDenoisePass for method chaining.
   */
  record(encoder: BinaryCommandEncoder, context?: Record<string, JsonValue>): this;
  /**
   * Releases native resources held by this ATrousDenoisePass.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
