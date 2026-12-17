import type {
  BufferResource, NativeGpuDevice, TextureDescriptor, TextureResource,
} from '@casimir-gpu/gpu';

/**
 * Configuration values accepted by direct transfer.
 */

export interface DirectTransferOptions {
  /**
   * Selected value carried by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  uncompressedSize?: number;
  /**
   * Numeric value stored by the owning declaration.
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
   * Boolean state for the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  mipLevel?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  arrayLayer?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  originX?: number;
  /**
   * Numeric value stored by the owning declaration.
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
   * Initializes a new instance with the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {DirectTransferOptions} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, options?: DirectTransferOptions);
  /**
   * Boolean option for the owning declaration.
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
