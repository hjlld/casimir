import { BufferUsage, VertexFormat } from '@casimir-gpu/gpu';
import { flushUploadQueue } from '../internal/renderer/ResourceUploadBackpressure.mjs';
import { waitNextFrame } from '../renderer/UniformPacker.mjs';

const HASH_FLOAT = new Float32Array( 1 );
const HASH_WORD = new Uint32Array( HASH_FLOAT.buffer );

export function isRayTracingObject( object ) {

	if ( object?.userData?.rtExclude === true || object?.userData?.rayTracing === false ) return false;
	return object?.isMesh === true || object?.isMeshletMesh === true ||
		typeof object?.getRayTracingGeometry === 'function';

}

export function signature( parts ) {

	let hash = 2166136261;
	const mix = ( value ) => {

		const number = Number( value ) || 0;
		HASH_FLOAT[ 0 ] = number;
		hash ^= HASH_WORD[ 0 ]; hash = Math.imul( hash, 16777619 ) >>> 0;

	};

	for ( const part of parts ) {

		if ( ArrayBuffer.isView( part ) || Array.isArray( part ) ) {

			mix( part.length );
			for ( let index = 0; index < part.length; index ++ ) mix( part[ index ] );

		} else if ( typeof part === 'string' ) {

			mix( part.length );
			for ( let index = 0; index < part.length; index ++ ) mix( part.charCodeAt( index ) );

		} else {

			mix( part );

		}

	}

	return hash;

}

export function mixHash( hash, value ) {

	HASH_FLOAT[ 0 ] = Number( value ) || 0;
	hash ^= HASH_WORD[ 0 ];
	return Math.imul( hash, 16777619 ) >>> 0;

}

export function writeWorldTransform( target, parent, local = null, localOffset = 0 ) {

	if ( ! local ) {

		target[ 0 ] = parent[ 0 ]; target[ 1 ] = parent[ 4 ]; target[ 2 ] = parent[ 8 ]; target[ 3 ] = parent[ 12 ];
		target[ 4 ] = parent[ 1 ]; target[ 5 ] = parent[ 5 ]; target[ 6 ] = parent[ 9 ]; target[ 7 ] = parent[ 13 ];
		target[ 8 ] = parent[ 2 ]; target[ 9 ] = parent[ 6 ]; target[ 10 ] = parent[ 10 ]; target[ 11 ] = parent[ 14 ];
		return;

	}

	for ( let row = 0; row < 3; row ++ ) {

		for ( let column = 0; column < 4; column ++ ) {

			target[ row * 4 + column ] =
				parent[ row ] * local[ localOffset + column * 4 ] +
				parent[ 4 + row ] * local[ localOffset + column * 4 + 1 ] +
				parent[ 8 + row ] * local[ localOffset + column * 4 + 2 ] +
				parent[ 12 + row ] * local[ localOffset + column * 4 + 3 ];

		}

	}

}

export function buildGeometryDescriptor( cache, object ) {

	if ( typeof object.getRayTracingGeometry === 'function' ) {

		const provided = object.getRayTracingGeometry();
		if ( provided == null ) return null;
		if ( ! provided.vertexBuffer || ! provided.vertexCount ) {

			throw new Error( 'getRayTracingGeometry() must return a vertexBuffer and vertexCount' );

		}

		const indexBuffer = provided.indexBuffer ?? null;
		const indexCount = Math.max( 0, Math.trunc( Number( provided.indexCount ?? provided.vertexCount ) || 0 ) );
		return {
			source: provided.source ?? object,
			vertexBuffer: provided.vertexBuffer,
			vertexCount: Math.max( 0, Math.trunc( Number( provided.vertexCount ) || 0 ) ),
			vertexStride: Math.max( 12, Math.trunc( Number( provided.vertexStride ) || 12 ) ),
			vertexByteOffset: Math.max( 0, Math.trunc( Number( provided.vertexByteOffset ) || 0 ) ),
			indexBuffer,
			indexCount,
			indexByteOffset: Math.max( 0, Math.trunc( Number( provided.indexByteOffset ) || 0 ) ),
			indexFormat: provided.indexFormat ?? ( indexBuffer ? 'uint32' : 'generated' ),
			allowUpdate: provided.allowUpdate === true,
			signature: provided.signature ?? signature( [
				provided.version ?? 0, provided.vertexCount, indexCount,
				provided.topologyVersion ?? 0,
			] ),
		};

	}

	if ( object.isMeshletMesh ) {

		const asset = object.asset ?? object.geometry?.meshletAsset;
		if ( ! asset?.gpuBuffers?.vertexData || ! asset?.gpuBuffers?.triangleIndices ) {

			throw new Error( 'MeshletMesh must upload its MeshletAsset before ray tracing' );

		}

		return {
			source: asset,
			vertexBuffer: asset.gpuBuffers.vertexData,
			vertexCount: asset.vertexCount,
			vertexStride: 48,
			vertexByteOffset: 0,
			indexBuffer: asset.gpuBuffers.triangleIndices,
			indexCount: asset.triangleCount * 3,
			indexByteOffset: 0,
			indexFormat: 'uint32',
			allowUpdate: asset.options?.allowUpdate === true,
			signature: signature( [
				asset.version ?? 0, asset.vertexCount, asset.triangleCount,
				asset.topologyVersion ?? asset.version ?? 0,
			] ),
		};

	}

	const record = cache.getGeometry( object );
	const position = record.attributes.get( 'position' );
	if ( ! position ) throw new Error( 'Ray tracing geometry requires a position attribute' );
	const index = record.index;
	const indexBuffer = index?.resource;
	const indexCount = index?.count ?? position.count;
	const indexByteOffset = index?.offset ?? 0;
	const topology = object.geometry.userData?.allowUpdate === true ||
		position.attribute?.gpuBuffer?.isStorageBuffer === true;
	const posAttr = position.attribute;
	const posArray = posAttr?.isInterleavedBufferAttribute ? posAttr.data?.array : posAttr?.array;
	let vertexFormat = VertexFormat.FLOAT3;
	let needsFloat32Unpack = false;
	if ( posArray && ! ( posArray instanceof Float32Array ) ) {

		if ( posArray instanceof Int16Array && posAttr.normalized === true && position.stride === 8 && ( position.offset & 1 ) === 0 ) {

			vertexFormat = VertexFormat.SHORT4_SNORM;

		} else if ( typeof Float16Array !== 'undefined' && posArray instanceof Float16Array && position.stride === 8 && ( position.offset & 1 ) === 0 ) {

			vertexFormat = VertexFormat.HALF4;

		} else {

			needsFloat32Unpack = true;

		}

	} else if ( position.stride < 12 || ( position.stride & 3 ) !== 0 || ( position.offset & 3 ) !== 0 ) {

		needsFloat32Unpack = true;

	}

	return {
		source: object.geometry,
		vertexBuffer: position.resource,
		vertexAttribute: posAttr,
		vertexFormat,
		needsFloat32Unpack,
		vertexCount: position.count,
		vertexStride: position.stride,
		vertexByteOffset: position.offset,
		indexBuffer,
		indexCount,
		indexByteOffset,
		indexFormat: index?.format ?? 'generated',
		allowUpdate: topology,
		signature: signature( [
			position.attribute?.version ?? 0,
			position.attribute?.gpuBuffer?.version ?? 0,
			object.geometry.index?.attribute?.version ?? 0,
			object.geometry.userData?.topologyVersion ?? 0,
			position.count, indexCount,
		] ),
	};

}

export function ensureBlasVertices( device, descriptor, record ) {

	if ( ! descriptor.needsFloat32Unpack ) {

		return {
			vertexBuffer: descriptor.vertexBuffer,
			vertexStride: descriptor.vertexStride,
			vertexByteOffset: descriptor.vertexByteOffset,
			vertexFormat: descriptor.vertexFormat ?? VertexFormat.FLOAT3,
		};

	}

	const attr = descriptor.vertexAttribute;
	const count = descriptor.vertexCount;
	const unpacked = new Float32Array( count * 3 );
	for ( let i = 0; i < count; i ++ ) {

		unpacked[ i * 3 ] = attr.getX( i );
		unpacked[ i * 3 + 1 ] = attr.getY( i );
		unpacked[ i * 3 + 2 ] = attr.getZ( i );

	}

	if ( ! record.generatedVertex || record.generatedVertex.sizeBytes < unpacked.byteLength ) {

		if ( record.generatedVertex ) device.destroy( record.generatedVertex );
		record.generatedVertex = device.createBuffer( {
			sizeBytes: Math.max( unpacked.byteLength, 12 ),
			usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
			bindless: true,
			label: 'Ray tracing unpacked positions',
		} );

	}

	if ( ! record.generatedVertex?.handle || ! device.writeBuffer( record.generatedVertex, 0, unpacked ) ) {

		throw new Error( 'Failed to upload unpacked ray tracing vertex buffer' );

	}

	return {
		vertexBuffer: record.generatedVertex,
		vertexStride: 12,
		vertexByteOffset: 0,
		vertexFormat: VertexFormat.FLOAT3,
	};

}

export function ensureBlasIndices( device, descriptor, record ) {

	if ( descriptor.indexBuffer && descriptor.indexFormat === 'uint32' ) return descriptor.indexBuffer;
	if ( ! record.generatedIndex ) {

		const data = new Uint32Array( descriptor.indexCount );
		const source = descriptor.indexBuffer ? descriptor.source?.index?.array : null;
		if ( source ) {

			data.set( source.subarray
				? source.subarray( 0, data.length ) : Array.from( source ).slice( 0, data.length ) );

		} else {

			for ( let index = 0; index < data.length; index ++ ) data[ index ] = index;

		}

		const buffer = device.createBuffer( {
			sizeBytes: data.byteLength,
			usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
			bindless: true,
			label: 'Ray tracing generated indices',
		} );
		if ( ! buffer?.handle || ! device.writeBuffer( buffer, 0, data ) ) {

			if ( buffer ) device.destroy( buffer );
			throw new Error( 'Failed to create ray tracing index buffer' );

		}

		record.generatedIndex = buffer;

	}

	return record.generatedIndex;

}

export async function prewarmSceneBlases( manager, scene, options = {} ) {

	if ( manager._disposed ) throw new Error( 'AccelerationStructureManager is disposed' );
	if ( ! scene?.traverseVisible ) throw new TypeError( 'prewarm requires a Scene or Object3D' );
	const batchSize = Math.max( 1, Math.floor( Number( options.batchSize ) || 16 ) );
	const maxUploadBytes = Math.max( 1024 * 1024, Math.floor( Number( options.maxUploadBytes ) || 12 * 1024 * 1024 ) );
	const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
	const signal = options.signal || null;
	const checkAbort = () => {

		if ( signal?.aborted ) throw Object.assign( new Error( 'BLAS prewarm aborted' ), { name: 'AbortError' } );

	};

	checkAbort();
	scene.updateMatrixWorld?.();
	const objects = [];
	scene.traverseVisible( ( object ) => {

		if ( isRayTracingObject( object ) ) objects.push( object );

	} );
	const existing = manager.scenes.get( scene );
	const record = existing ?? {
		blas: new Map(), tlas: null, instances: [], mapping: new Map(),
		signature: 0, pendingEncoder: null, pendingQueue: 'direct', _instanceCount: 0,
		_collectVisible: null, _visibleObjects: [], _slots: new WeakMap(),
		_initialized: false, _structureDirty: true, _allStatic: false, _staticClean: false, _version: 0,
	};
	manager.scenes.set( scene, record );
	manager._liveScenes.add( scene );
	let batchCount = 0;
	for ( let i = 0; i < objects.length; i ++ ) {

		checkAbort();
		const object = objects[ i ];
		const prevCreates = manager.stats.createBLAS;
		manager._ensureBlas( object, record );
		if ( manager.stats.createBLAS !== prevCreates ) batchCount ++;
		onProgress?.( { completed: i + 1, total: objects.length, object } );
		const usedBytes = Number( manager.device.getUploadQueueStats?.()?.usedBytes ) || 0;
		if ( batchCount >= batchSize || usedBytes >= maxUploadBytes ) {

			batchCount = 0;
			if ( typeof manager.device.flushUploadQueue === 'function' ) {

				await manager.device.flushUploadQueue();

			} else {

				flushUploadQueue( manager.device );
				await waitNextFrame( manager.device );

			}

		}

	}

	if ( typeof manager.device.flushUploadQueue === 'function' ) await manager.device.flushUploadQueue();
	record._structureDirty = true;
	record._staticClean = false;
	return manager.ensure( scene );

}
