import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { CompressedTexture } from '@casimir-gpu/three';

/**
 * KTX2 texture loader backed by native Basis Universal transcoding and GPU upload.
 */

export class KTX2Loader {
  /**
   * Creates a KTX2Loader; supplied values configure device, options.
   * @param {NativeGpuDevice | null} [device] - Native Casimir GPU device that owns and executes the resource.
   * @param {{ maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string; }} [options] - Options controlling this operation.
   */
  constructor(device?: NativeGpuDevice | null, options?: {
    maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string;
  });
  /**
   * Controls whether KTX2Loader uses ktx2 loader.
   */

  readonly isKTX2Loader: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device: NativeGpuDevice | null;
  /**
   * Sets the device represented by this KTX2Loader.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @returns {this} Returns this KTX2Loader for method chaining.
   */
  setDevice(device: NativeGpuDevice): this;
  /**
   * Sets the transcoder path represented by this KTX2Loader.
   * @param {string} [path] - Text identifying path for this operation.
   * @returns {never} Returns the never value produced by the member.
   */
  setTranscoderPath(path?: string): never;
  /**
   * Loads and resolves the requested resource for KTX2Loader.
   * @param {string | ArrayBuffer | ArrayBufferView} urlOrBytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>} Resolves with the CompressedTexture result.
   */
  loadAsync(urlOrBytes: string | ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Invokes the transcode buffer async operation on KTX2Loader.
   * @param {ArrayBuffer | ArrayBufferView} bytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>} Resolves with the CompressedTexture result.
   */
  transcodeBufferAsync(bytes: ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Releases native resources held by this KTX2Loader.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default KTX2Loader;
