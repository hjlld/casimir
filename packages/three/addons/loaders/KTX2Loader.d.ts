import type { NativeGpuDevice } from '@casimir-gpu/gpu';
import type { CompressedTexture } from '@casimir-gpu/three';

/**
 * KTX2 texture loader backed by native Basis Universal transcoding and GPU upload.
 */

export class KTX2Loader {
  /**
   * Creates a KTX2Loader using the supplied configuration.
   * @param {NativeGpuDevice | null} device - Native Casimir GPU device that owns and executes the resource.
   * @param {{ maxAttempts?: number; pollIntervalMs?: number; name?: string; colorSpace?: string; }} options - Configuration consumed by this operation.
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
   * @param {string} path - Input value consumed by this operation.
   * @returns {never} Returns the result produced by the operation.
   */
  setTranscoderPath(path?: string): never;
  /**
   * Performs load async for this KTX2Loader.
   * @param {string | ArrayBuffer | ArrayBufferView} urlOrBytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>} Returns the result produced by the operation.
   */
  loadAsync(urlOrBytes: string | ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Performs transcode buffer async for this KTX2Loader.
   * @param {ArrayBuffer | ArrayBufferView} bytes - Size or offset in bytes.
   * @returns {Promise<CompressedTexture>} Returns the result produced by the operation.
   */
  transcodeBufferAsync(bytes: ArrayBuffer | ArrayBufferView): Promise<CompressedTexture>;
  /**
   * Releases native resources held by this KTX2Loader.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default KTX2Loader;
