import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { CompressedTexture } from '@casimir-gpu/three';

/**
 * KTX2 texture loader backed by native Basis Universal transcoding and GPU upload.
 */

export class KTX2Loader {
  /**
   * Creates an instance configured by the supplied values.
   * @param {NativeGpuDevice | null} [device] - Native Casimir GPU device that owns and executes the resource.
   * @param {{ maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string; }} [options] - Configuration values for this operation.
   */
  constructor(device?: NativeGpuDevice | null, options?: {
    maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string;
  });
  /**
   * Read-only type-guard flag for the `isKTX2Loader` capability check.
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
   * @param {string} [path] - Value supplied for `path`.
   * @returns {never}
   */
  setTranscoderPath(path?: string): never;
  /**
   * Loads and resolves the requested resource for KTX2Loader.
   * @param {string | ArrayBuffer | ArrayBufferView} urlOrBytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>}
   */
  loadAsync(urlOrBytes: string | ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Performs the operation declared by this signature.
   * @param {ArrayBuffer | ArrayBufferView} bytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>}
   */
  transcodeBufferAsync(bytes: ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Releases native resources held by this KTX2Loader.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default KTX2Loader;
