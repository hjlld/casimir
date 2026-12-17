import type { BinaryCommandEncoder,
  NativeGpuDevice, TextureResource, TransientTextureDescriptor,
 } from '@casimir-gpu/gpu';

/** One pooled texture and its reuse counters. */
export interface TransientTextureEntry {
  /** Pool key. */
  readonly name: string;
  /** Allocated texture resource. */
  readonly resource: TextureResource;
  /** Descriptor used to allocate the texture. */
  readonly descriptor: TransientTextureDescriptor;
  /** Number of acquire operations. */
  acquireCount: number;
  /** Number of acquisitions that reused an earlier allocation. */
  reuseCount: number;
}
/**
 * Reports transient texture pool stats values returned by the operation.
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
   * Number of texture values represented by TransientTexturePoolStats.
   */

  textureCount: number;
  /**
   * Number of reuse values represented by TransientTexturePoolStats.
   */

  reuseCount: number;
  /**
   * Numeric allocations parameter retained by TransientTexturePoolStats.
   */

  allocations: number;
  /**
   * Numeric acquisitions parameter retained by TransientTexturePoolStats.
   */

  acquisitions: number;
  /**
   * Numeric releases parameter retained by TransientTexturePoolStats.
   */

  releases: number;
  /**
   * Number of active values represented by TransientTexturePoolStats.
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
   * Text identifying textures for TransientTexturePool.
   */

  readonly textures: Map<string, TransientTextureEntry>;
  /**
   * Creates a TransientTexturePool; supplied values configure device, options.
   * @param {NativeGpuDevice} device - Native Casimir GPU device that owns and executes the resource.
   * @param {Partial<TransientTextureDescriptor>} [options] - Options controlling this operation.
   */
  constructor(device: NativeGpuDevice, options?: Partial<TransientTextureDescriptor>);
  /**
   * Creates a  for TransientTexturePool.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {TransientTextureDescriptor} [descriptor] - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  create(name: string, descriptor?: TransientTextureDescriptor): TextureResource;
  /**
   * Registers the supplied entry in TransientTexturePool.
   * @param {string} name - Name used to identify this object in diagnostics.
   * @param {TransientTextureDescriptor} [descriptor] - Descriptor for the object or operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  register(name: string, descriptor?: TransientTextureDescriptor): TextureResource;
  /**
   * Resolves a resource reference to the owned resource in TransientTexturePool.
   * @param {string | TextureResource} handle - Text identifying handle for this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  resolve(handle: string | TextureResource): TextureResource;
  /**
   * Returns the current value from TransientTexturePool.
   * @param {TextureResource | string} name - Name used to identify this object in diagnostics.
   * @returns {TransientTextureEntry | null} Returns the TransientTextureEntry value, or null when unavailable.
   */
  get(name: TextureResource | string): TransientTextureEntry | null;
  /**
   * Invokes the acquire operation on TransientTexturePool.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {string | TextureResource} handle - Text identifying handle for this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  acquire(encoder: BinaryCommandEncoder, handle: string | TextureResource): TextureResource;
  /**
   * Releases native resources held by this TransientTexturePool.
   * @param {BinaryCommandEncoder} encoder - Command encoder receiving the recorded commands.
   * @param {string | TextureResource} handle - Text identifying handle for this operation.
   * @returns {TextureResource} Returns the TextureResource value produced by the member.
   */
  release(encoder: BinaryCommandEncoder, handle: string | TextureResource): TextureResource;
  /**
   * Returns the stats represented by this TransientTexturePool.
   * @returns {TransientTexturePoolStats} Returns the TransientTexturePoolStats value produced by the member.
   */
  getStats(): TransientTexturePoolStats;
  /**
   * Releases native resources held by this TransientTexturePool.
   * @returns {void} Completes without returning a value.
   */
  dispose(): void;
}
export default TransientTexturePool;
