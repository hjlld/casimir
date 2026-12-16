import type {
  BufferResource, NativeGpuDevice, TextureResource,
} from '@casimir-gpu/gpu';

export interface DirectTransferOptions {
  compression?: 'none' | 'gdeflate';
  offset?: number;
  fileOffset?: number;
  byteSize?: number;
  size?: number;
  uncompressedSize?: number;
  bufferOffset?: number;
  sizeBytes?: number;
  usage?: number;
  structureStride?: number;
  bindless?: boolean;
  label?: string;
}
export interface DirectTextureOptions extends DirectTransferOptions {
  mipLevel?: number; arrayLayer?: number; originX?: number; originY?: number;
  width?: number; height?: number; bytesPerRow?: number;
}
export class DirectAssetLoader {
  constructor(device: NativeGpuDevice, options?: DirectTransferOptions);
  readonly isDirectAssetLoader: true;
  readonly device: NativeGpuDevice;
  loadAssetToBuffer(uri: string, destination: BufferResource, options?: DirectTransferOptions): BufferResource;
  loadAssetToTexture(uri: string, destination: TextureResource,
    options?: DirectTextureOptions, descriptor?: Record<string, unknown>): TextureResource;
  loadToStorageBuffer(uri: string, options?: DirectTransferOptions): BufferResource;
  loadToTexture(uri: string, descriptor: Record<string, unknown>,
    options?: DirectTextureOptions): TextureResource;
}
export default DirectAssetLoader;
