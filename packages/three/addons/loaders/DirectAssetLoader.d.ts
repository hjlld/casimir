/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type {
  BufferResource, NativeGpuDevice, TextureResource,
} from '@casimir-gpu/gpu';

/**
 * Defines the fields required to configure or inspect direct transfer options.
 */

export interface DirectTransferOptions {
  /**
   * The compression setting or value used by DirectTransferOptions.
   */

  compression?: 'none' | 'gdeflate';
  /**
   * Offset within the owning range in the units defined by its type.
   */

  offset?: number;
  /**
   * The file offset setting or value used by DirectTransferOptions.
   */

  fileOffset?: number;
  /**
   * The byte Size value in bytes for DirectTransferOptions.
   */

  byteSize?: number;
  /**
   * Size in the unit specified by the owning declaration.
   */

  size?: number;
  /**
   * The uncompressed size setting or value used by DirectTransferOptions.
   */

  uncompressedSize?: number;
  /**
   * The buffer offset setting or value used by DirectTransferOptions.
   */

  bufferOffset?: number;
  /**
   * Allocation size in bytes.
   */

  sizeBytes?: number;
  /**
   * Bit mask of usage flags accepted by this resource.
   */

  usage?: number;
  /**
   * Distance in bytes between adjacent structured elements.
   */

  structureStride?: number;
  /**
   * The bindless setting or value used by DirectTransferOptions.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Defines the fields required to configure or inspect direct texture options.
 */

export interface DirectTextureOptions extends DirectTransferOptions {
  /**
   * The mip level setting or value used by DirectTextureOptions.
   */

  mipLevel?: number;
  /**
   * The array layer setting or value used by DirectTextureOptions.
   */

  arrayLayer?: number;
  /**
   * The origin x setting or value used by DirectTextureOptions.
   */

  originX?: number;
  /**
   * The origin y setting or value used by DirectTextureOptions.
   */

  originY?: number;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * The bytes Per Row value in bytes for DirectTextureOptions.
   */

  bytesPerRow?: number;
}
/**
 * Authorized asset loader using the device's native direct-transfer path, including optional GDeflate.
 */

export class DirectAssetLoader {
  /**
   * Creates a DirectAssetLoader using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {DirectTransferOptions} options - Configuration consumed by this operation.
   */
  constructor(device: NativeGpuDevice, options?: DirectTransferOptions);
  /**
   * Controls whether DirectAssetLoader uses direct asset loader.
   */

  readonly isDirectAssetLoader: true;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * Performs load asset to buffer for this DirectAssetLoader.
   * @param {string} uri - Input value consumed by this operation.
   * @param {BufferResource} destination - Input value consumed by this operation.
   * @param {DirectTransferOptions} options - Configuration consumed by this operation.
   * @returns {BufferResource} Returns the result produced by the operation.
   */
  loadAssetToBuffer(uri: string, destination: BufferResource, options?: DirectTransferOptions): BufferResource;
  /**
   * Performs load asset to texture for this DirectAssetLoader.
   * @param {string} uri - Input value consumed by this operation.
   * @param {TextureResource} destination - Input value consumed by this operation.
   * @param {DirectTextureOptions} options - Configuration consumed by this operation.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  loadAssetToTexture(uri: string, destination: TextureResource,
    options?: DirectTextureOptions, descriptor?: Record<string, JsonValue>): TextureResource;
  /**
   * Performs load to storage buffer for this DirectAssetLoader.
   * @param {string} uri - Input value consumed by this operation.
   * @param {DirectTransferOptions} options - Configuration consumed by this operation.
   * @returns {BufferResource} Returns the result produced by the operation.
   */
  loadToStorageBuffer(uri: string, options?: DirectTransferOptions): BufferResource;
  /**
   * Performs load to texture for this DirectAssetLoader.
   * @param {string} uri - Input value consumed by this operation.
   * @param {Record<string, JsonValue>} descriptor - Configuration consumed by this operation.
   * @param {DirectTextureOptions} options - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  loadToTexture(uri: string, descriptor: Record<string, JsonValue>,
    options?: DirectTextureOptions): TextureResource;
}
export default DirectAssetLoader;
