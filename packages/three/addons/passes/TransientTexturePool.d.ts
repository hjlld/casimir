import type {
  NativeGpuDevice, TextureResource, TransientTextureDescriptor,
} from '@casimir-gpu/gpu';
export interface TransientTexturePoolStats {
  transientHeapBytes: number; transientSavedBytes: number; textureCount: number; reuseCount: number;
  allocations: number; acquisitions: number; releases: number; activeCount: number;
}
export class TransientTexturePool {
  readonly device: NativeGpuDevice; readonly textures: Map<string, unknown>;
  constructor(device: NativeGpuDevice, options?: Partial<TransientTextureDescriptor>);
  create(name: string, descriptor: TransientTextureDescriptor): TextureResource;
  register(name: string, descriptor: TransientTextureDescriptor): TextureResource;
  resolve(handle: string | TextureResource): TextureResource;
  get(name: TextureResource | string): unknown | null;
  acquire(encoder: unknown, handle: string | TextureResource): TextureResource;
  release(encoder: unknown, handle: string | TextureResource): TextureResource;
  getStats(): TransientTexturePoolStats; dispose(): void;
}
export default TransientTexturePool;
