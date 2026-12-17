/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { BinaryCommandEncoder,
  NativeGpuDevice, TextureResource, TransientTextureDescriptor,
 } from '@casimir-gpu/gpu';
/**
 * Defines the fields required to configure or inspect transient texture pool stats.
 */

export interface TransientTexturePoolStats {
  /**
   * The transient Heap Bytes value in bytes for TransientTexturePoolStats.
   */

  transientHeapBytes: number;
  /**
   * The transient Saved Bytes value in bytes for TransientTexturePoolStats.
   */

  transientSavedBytes: number;
  /**
   * The texture count setting or value used by TransientTexturePoolStats.
   */

  textureCount: number;
  /**
   * The reuse count setting or value used by TransientTexturePoolStats.
   */

  reuseCount: number;
  /**
   * The allocations setting or value used by TransientTexturePoolStats.
   */

  allocations: number;
  /**
   * The acquisitions setting or value used by TransientTexturePoolStats.
   */

  acquisitions: number;
  /**
   * The releases setting or value used by TransientTexturePoolStats.
   */

  releases: number;
  /**
   * The active count setting or value used by TransientTexturePoolStats.
   */

  activeCount: number;
}
/**
 * Named pool for temporary textures with explicit acquire and release tracking.
 */

export class TransientTexturePool {
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  readonly device: NativeGpuDevice;
  /**
   * The textures setting or value used by TransientTexturePool.
   */

  readonly textures: Map<string, JsonValue>;
  /**
   * Creates a TransientTexturePool using the supplied configuration.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {Partial<TransientTextureDescriptor>} options - Configuration consumed by this operation.
   */
  constructor(device: NativeGpuDevice, options?: Partial<TransientTextureDescriptor>);
  /**
   * Performs create for this TransientTexturePool.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {TransientTextureDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  create(name: string, descriptor: TransientTextureDescriptor): TextureResource;
  /**
   * Performs register for this TransientTexturePool.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {TransientTextureDescriptor} descriptor - Configuration consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  register(name: string, descriptor: TransientTextureDescriptor): TextureResource;
  /**
   * Performs resolve for this TransientTexturePool.
   * @param {string | TextureResource} handle - Input value consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  resolve(handle: string | TextureResource): TextureResource;
  /**
   * Performs get for this TransientTexturePool.
   * @param {TextureResource | string} name - Name used to identify this object in diagnostics.
   * @returns {JsonValue | null} Returns the result produced by the operation.
   */
  get(name: TextureResource | string): JsonValue | null;
  /**
   * Performs acquire for this TransientTexturePool.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {string | TextureResource} handle - Input value consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  acquire(encoder: BinaryCommandEncoder, handle: string | TextureResource): TextureResource;
  /**
   * Releases native resources held by this TransientTexturePool.
   * @param {JsonValue} encoder - Input value consumed by this operation.
   * @param {string | TextureResource} handle - Input value consumed by this operation.
   * @returns {TextureResource} Returns the result produced by the operation.
   */
  release(encoder: BinaryCommandEncoder, handle: string | TextureResource): TextureResource;
  /**
   * Returns the stats represented by this TransientTexturePool.
   * @returns {TransientTexturePoolStats} Returns the result produced by the operation.
   */
  getStats(): TransientTexturePoolStats;
  /**
   * Releases native resources held by this TransientTexturePool.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default TransientTexturePool;
