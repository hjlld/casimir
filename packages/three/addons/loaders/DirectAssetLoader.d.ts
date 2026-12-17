import type {
  BufferResource, NativeGpuDevice, TextureDescriptor, TextureResource,
} from '@casimir-gpu/gpu';

/**
 * Configuration values accepted by direct transfer.
 */

export interface DirectTransferOptions {
  /**
   * Selection for compression accepted by DirectTransferOptions.
   */

  compression?: 'none' | 'gdeflate';
  /**
   * Offset within the owning range in the units defined by its type.
   */

  offset?: number;
  /**
   * Byte offset within the source file.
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
   * Numeric uncompressed size parameter retained by DirectTransferOptions.
   */

  uncompressedSize?: number;
  /**
   * Numeric buffer offset parameter retained by DirectTransferOptions.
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
   * Whether bindless is true for DirectTransferOptions.
   */

  bindless?: boolean;
  /**
   * Human-readable label retained for diagnostics.
   */

  label?: string;
}
/**
 * Configuration values accepted by direct texture.
 */

export interface DirectTextureOptions extends DirectTransferOptions {
  /**
   * Numeric mip level parameter retained by DirectTextureOptions.
   */

  mipLevel?: number;
  /**
   * Numeric array layer parameter retained by DirectTextureOptions.
   */

  arrayLayer?: number;
  /**
   * Numeric origin x parameter retained by DirectTextureOptions.
   */

  originX?: number;
  /**
   * Numeric origin y parameter retained by DirectTextureOptions.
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
   * Creates a DirectAssetLoader; supplied values configure device, options.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {DirectTransferOptions} [options] - Options controlling this operation.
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
   * Load asset to buffers data into DirectAssetLoader.
   * @param {string} uri - Authorized asset URI.
   * @param {BufferResource} destination - Native destination GPU resource used by this operation.
   * @param {DirectTransferOptions} [options] - Options controlling this operation.
   * @returns {BufferResource} Returns the BufferResource value produced by the member.
   */
  loadAssetToBuffer(uri: string, destination: BufferResource, options?: DirectTransferOptions): BufferResource;
  /**
   * Load asset to textures data into DirectAssetLoader.
   * @param {string} uri - Authorized asset URI.
   * @param {TextureResource} destination - Native destination GPU resource used by this operation.
   * @param {DirectTextureOptions} [options] - Options controlling this operation.
   * @param {TextureDescriptor} [descriptor] - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  loadAssetToTexture(uri: string, destination: TextureResource,
    options?: DirectTextureOptions, descriptor?: TextureDescriptor): TextureResource;
  /**
   * Load to storage buffers data into DirectAssetLoader.
   * @param {string} uri - Authorized asset URI.
   * @param {DirectTransferOptions} [options] - Options controlling this operation.
   * @returns {BufferResource} Returns the BufferResource value produced by the member.
   */
  loadToStorageBuffer(uri: string, options?: DirectTransferOptions): BufferResource;
  /**
   * Load to textures data into DirectAssetLoader.
   * @param {string} uri - Authorized asset URI.
   * @param {TextureDescriptor} descriptor - Descriptor for the object or operation.
   * @param {DirectTextureOptions} [options] - Options controlling this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  loadToTexture(uri: string, descriptor: TextureDescriptor,
    options?: DirectTextureOptions): TextureResource;
}
export default DirectAssetLoader;
