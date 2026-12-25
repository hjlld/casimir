import type { BufferResource } from '@casimir-gpu/gpu';
import type { Material, Object3D } from '../../index.d.ts';
import type { VirtualGeometryAsset } from './VirtualGeometryAsset.d.ts';

/** Construction options for VirtualGeometryMesh. */
export interface VirtualGeometryMeshOptions {
  /** Enable GPU frustum culling for this instance (default true). */
  frustumCulled?: boolean;
  /** Enable backface normal-cone culling for this instance (default true). */
  coneCulling?: boolean;
  /** Per-instance LOD error multiplier (default 1.0). */
  errorScale?: number;
  /** Enable shadow casting for DXR proxy BLAS (default true). */
  castShadow?: boolean;
  /** Enable shadow receiving (default true). */
  receiveShadow?: boolean;
}

/** Embedded DXR proxy geometry descriptor returned by getRayTracingGeometry(). */
export interface RayTracingProxyGeometry {
  /** Cache identity source object. */
  source: VirtualGeometryAsset;
  /** Interleaved 48-byte proxy vertex buffer. */
  vertexBuffer: BufferResource;
  /** Proxy vertex count. */
  vertexCount: number;
  /** Proxy vertex byte stride (48). */
  vertexStride: number;
  /** Byte offset to first position. */
  vertexByteOffset: number;
  /** Byte offset to normal within vertex stride. */
  normalByteOffset: number;
  /** Byte offset to UV within vertex stride. */
  uvByteOffset: number;
  /** Uint32 proxy triangle index buffer. */
  indexBuffer: BufferResource;
  /** Proxy index count. */
  indexCount: number;
  /** Byte offset to first index. */
  indexByteOffset: number;
  /** Index element format. */
  indexFormat: 'uint32';
  /** Whether BLAS allows in-place refits. */
  allowUpdate: boolean;
  /** Asset upload version counter. */
  version: number;
}

/**
 * Scene graph object rendering a VirtualGeometryAsset through VirtualGeometryPass.
 */
export class VirtualGeometryMesh extends Object3D {
  /** Runtime type guard flag. */
  readonly isVirtualGeometryMesh: true;
  /** Underlying VirtualGeometryAsset. */
  asset: VirtualGeometryAsset;
  /** Material or per-slot material array. */
  material: Material | Material[];
  /** Enable GPU backface normal-cone culling. */
  coneCulling: boolean;
  /** Per-instance LOD error multiplier. */
  errorScale: number;

  /**
   * Creates a VirtualGeometryMesh.
   * @param {VirtualGeometryAsset} asset - Prepared VirtualGeometryAsset.
   * @param {Material | Material[]} [material] - Single material or per-slot material array.
   * @param {VirtualGeometryMeshOptions} [options] - Culling and LOD override options.
   */
  constructor( asset: VirtualGeometryAsset, material?: Material | Material[], options?: VirtualGeometryMeshOptions );
  /** Exposes the embedded watertight proxy mesh to AccelerationStructureManager (VG-0 protocol). */
  getRayTracingGeometry(): RayTracingProxyGeometry | null;
}
