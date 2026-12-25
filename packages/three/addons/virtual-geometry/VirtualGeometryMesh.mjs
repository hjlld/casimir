import { Object3D } from '../../src/scene.mjs';
import { MeshStandardMaterial } from '../../src/materials.mjs';
import { CVG_PROXY_VERTEX_BYTES } from './CvgFormat.mjs';

/**
 * Scene graph object rendering a VirtualGeometryAsset through VirtualGeometryPass.
 * Extends Object3D without setting isMesh so NativeRenderer forward passes skip it cleanly.
 */
export class VirtualGeometryMesh extends Object3D {

	/**
	 * Creates a VirtualGeometryMesh.
	 * @param {import('./VirtualGeometryAsset.mjs').VirtualGeometryAsset} asset - Prepared VirtualGeometryAsset.
	 * @param {import('../../index.d.ts').Material | import('../../index.d.ts').Material[]} [material] - Single material or per-slot material array.
	 * @param {import('./VirtualGeometryMesh.d.ts').VirtualGeometryMeshOptions} [options] - Culling and LOD override options.
	 */
	constructor( asset, material = new MeshStandardMaterial(), options = {} ) {

		super();
		if ( asset?.isVirtualGeometryAsset !== true ) {

			throw new TypeError( 'VirtualGeometryMesh requires a VirtualGeometryAsset' );

		}

		this.isVirtualGeometryMesh = true;
		this.type = 'VirtualGeometryMesh';
		this.asset = asset;
		this.material = material;
		this.frustumCulled = options.frustumCulled !== false;
		this.coneCulling = options.coneCulling !== false;
		this.errorScale = Math.max( 0.01, Number( options.errorScale ) || 1.0 );
		this.castShadow = options.castShadow !== false;
		this.receiveShadow = options.receiveShadow !== false;

	}

	/**
	 * Exposes the embedded watertight proxy mesh to AccelerationStructureManager (VG-0 protocol).
	 * @returns {import('./VirtualGeometryMesh.d.ts').RayTracingProxyGeometry | null} Proxy geometry descriptor or null if unavailable.
	 */
	getRayTracingGeometry() {

		const vBuf = this.asset?.gpu?.proxyVertices;
		const iBuf = this.asset?.gpu?.proxyIndices;
		const h = this.asset?.header;
		if ( ! vBuf?.handle || ! iBuf?.handle || ! h?.proxyVertexCount || ! h?.proxyIndexCount ) {

			return null;

		}

		return {
			source: this.asset,
			vertexBuffer: vBuf,
			vertexCount: h.proxyVertexCount,
			vertexStride: CVG_PROXY_VERTEX_BYTES,
			vertexByteOffset: 0,
			normalByteOffset: 16,
			uvByteOffset: 32,
			indexBuffer: iBuf,
			indexCount: h.proxyIndexCount,
			indexByteOffset: 0,
			indexFormat: 'uint32',
			allowUpdate: false,
			version: this.asset.version,
		};

	}

}
