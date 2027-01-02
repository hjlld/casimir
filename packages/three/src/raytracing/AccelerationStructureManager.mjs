import {
	buildGeometryDescriptor, ensureBlasIndices, ensureBlasVertices,
	isRayTracingObject, mixHash, prewarmSceneBlases, writeWorldTransform,
} from './AccelerationStructureHelpers.mjs';

const IDENTITY = Object.freeze( [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ] );
const sourceIds = new WeakMap();
let nextSourceId = 1;

/** Manages DXR 1.1 bottom-level geometry and top-level scene acceleration structures. */
export class AccelerationStructureManager {

	/**
		* Creates a manager.
		* @param {ConstructorParameters<typeof import('@casimir-gpu/three').AccelerationStructureManager>[0]} device - Native graphics device.
		* @param {ConstructorParameters<typeof import('@casimir-gpu/three').AccelerationStructureManager>[1]} cache - Geometry resource cache.
		*/
	constructor( device, cache ) {

		this.device = device;
		this.cache = cache;
		this.scenes = new WeakMap();
		this._liveScenes = new Set();
		this._blasBindings = new WeakMap();
		this._updateMode = 'auto';
		this._asyncBuild = false;
		this._dirtyObjects = new WeakSet();
		this._hasDirtyObjects = false;
		this.stats = {
			createBLAS: 0, updateBLAS: 0, createTLAS: 0, updateTLAS: 0,
			blasResources: 0, tlasResources: 0,
		};
		this._disposed = false;

	}

	/**
	 * Configures automatic full-scene traversal ('auto') or explicit dirty-only updates ('manual').
	 * @param {'auto' | 'manual'} mode - Update scheduling mode.
	 * @returns {this} This manager.
	 */
	setUpdateMode( mode ) {

		this._updateMode = mode === 'manual' ? 'manual' : 'auto';
		return this;

	}

	/**
	 * Enables or disables routing dynamic BLAS/TLAS updates onto the Async Compute Queue when an encoder is provided.
	 * @param {boolean} enabled - Whether ensure() routes updates to the Async Compute Queue by default.
	 * @returns {this} This manager.
	 */
	setAsyncBuild( enabled ) {

		this._asyncBuild = enabled === true;
		return this;

	}

	/**
	 * Marks one ray-traced object dirty so its BLAS and transform refresh on the next frame.
	 * @param {import('@casimir-gpu/three').Object3D} object - Scene object to refresh.
	 * @returns {this} This manager.
	 */
	markDirty( object ) {

		if ( object ) {

			this._dirtyObjects.add( object );
			this._hasDirtyObjects = true;
			for ( const s of this._liveScenes ) {

				const rec = this.scenes.get( s );
				if ( rec ) rec._staticClean = false;

			}

		}

		return this;

	}

	/**
	 * Marks scene object membership dirty so the next ensure() re-traverses visible meshes.
	 * @param {import('@casimir-gpu/three').Scene | null} [scene=null] - Optional target scene, or null for all tracked scenes.
	 * @returns {this} This manager.
	 */
	markStructureDirty( scene = null ) {

		if ( scene ) {

			const rec = this.scenes.get( scene );
			if ( rec ) {

				rec._structureDirty = true;
				rec._staticClean = false;

			}

		} else {

			for ( const s of this._liveScenes ) {

				const rec = this.scenes.get( s );
				if ( rec ) {

					rec._structureDirty = true;
					rec._staticClean = false;

				}

			}

		}

		return this;

	}

	/**
	 * Prewarms bottom-level acceleration structures in paced upload batches to prevent Frame 0 upload-ring saturation, then ensures the scene TLAS.
	 * @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["prewarm"]>[0]} scene - Scene or Object3D hierarchy.
	 * @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["prewarm"]>[1]} [options] - Batching, progress, and cancellation options.
	 * @returns {ReturnType<import('@casimir-gpu/three').AccelerationStructureManager["prewarm"]>} Promise resolving to the acceleration record or null.
	 */
	prewarm( scene, options = {} ) {

		return prewarmSceneBlases( this, scene, options );

	}

	_geometryDescriptor( object ) {

		return buildGeometryDescriptor( this.cache, object );

	}

	_ensureBlasVertices( descriptor, record ) {

		return ensureBlasVertices( this.device, descriptor, record );

	}

	_ensureIndices( descriptor, record ) {

		return ensureBlasIndices( this.device, descriptor, record );

	}

	_ensureBlas( object, sceneRecord ) {

		const hasCustomGeometry = typeof object.getRayTracingGeometry === 'function';
		const geometry = object.geometry, attributes = geometry?.attributes;
		const position = attributes?.position ?? attributes?.get?.( 'position' );
		const indexAttribute = geometry?.index?.attribute;
		const asset = object.isMeshletMesh ? ( object.asset ?? geometry?.meshletAsset ) : null;
		const alphaCutout = Number( object.material?.alphaTest ) > 0 || object.userData?.opaque === false;
		const vertexVersion = object.isMeshletMesh ? asset?.version : position?.attribute?.version ?? 0;
		const bufferVersion = object.isMeshletMesh ? asset?.topologyVersion : position?.gpuBuffer?.version ?? 0;
		const indexVersion = object.isMeshletMesh ? asset?.triangleCount : indexAttribute?.version ?? 0;
		const topologyVersion = geometry?.userData?.topologyVersion ?? 0;
		const binding = ! hasCustomGeometry ? this._blasBindings.get( object ) : null;
		if ( binding?.record.blas && binding.alphaCutout === alphaCutout && binding.geometry === geometry &&
			binding.vertexVersion === vertexVersion && binding.bufferVersion === bufferVersion &&
			binding.indexVersion === indexVersion && binding.topologyVersion === topologyVersion &&
			binding.vertexBuffer === ( asset?.gpuBuffers?.vertexData ?? position?.resource ) &&
			binding.indexBuffer === ( asset?.gpuBuffers?.triangleIndices ?? geometry?.index?.resource ) ) {

			return binding.record;

		}

		const descriptor = this._geometryDescriptor( object );
		if ( ! descriptor ) return null;
		descriptor.opaque = ! alphaCutout;
		if ( ! sourceIds.has( descriptor.source ) ) sourceIds.set( descriptor.source, nextSourceId ++ );
		const cacheKey = `${sourceIds.get( descriptor.source )}|${alphaCutout ? 0 : 1}`;
		let record = sceneRecord.blas.get( cacheKey );
		if ( ! record ) {

			record = { blas: null, descriptor: null, signature: 0, generatedIndex: null };
			sceneRecord.blas.set( cacheKey, record );

		}

		if ( record.blas && record.signature === descriptor.signature ) return record;
		const indexBuffer = this._ensureIndices( descriptor, record );
		const vertexData = this._ensureBlasVertices( descriptor, record );
		const build = { vertexBuffer: vertexData.vertexBuffer, vertexCount: descriptor.vertexCount, vertexStride: vertexData.vertexStride,
			vertexByteOffset: vertexData.vertexByteOffset, vertexFormat: vertexData.vertexFormat, indexBuffer, indexByteOffset: descriptor.indexByteOffset,
			indexCount: descriptor.indexCount, allowUpdate: descriptor.allowUpdate, opaque: ! alphaCutout,
			geometryFlags: alphaCutout ? 1 : 0 };
		if ( ! record.blas ) {

			record.blas = this.device.createBLAS( build );
			if ( ! record.blas?.handle ) throw new Error( 'Native GPU failed to create a BLAS' );
			this.stats.createBLAS ++;
			this.stats.blasResources ++;

		} else if ( descriptor.allowUpdate ) {

			let updated = false;
			if ( sceneRecord.pendingEncoder ) {

				const updateDesc = sceneRecord.pendingQueue === 'compute'
					? { ...build, queue: 'compute' } : build;
				sceneRecord.pendingEncoder.updateBLAS( record.blas, updateDesc );
				updated = true;

			} else {

				updated = this.device.updateBLAS( record.blas, build );

			}

			if ( ! updated ) throw new Error( 'Native GPU failed to refit a BLAS' );
			this.stats.updateBLAS ++;

		} else {

			this.device.destroy( record.blas );
			record.blas = this.device.createBLAS( build );
			if ( ! record.blas?.handle ) throw new Error( 'Native GPU failed to rebuild a BLAS' );
			this.stats.createBLAS ++;
			this.stats.blasResources --;

		}

		record.descriptor = descriptor;
		record.signature = descriptor.signature;
		this._blasBindings.set( object, { record, alphaCutout, geometry, vertexVersion, bufferVersion, indexVersion, topologyVersion,
			vertexBuffer: descriptor.vertexBuffer, indexBuffer: descriptor.indexBuffer } );
		return record;

	}

	_instancesForObject( object, blas, blasRecord, pool, start ) {

		const parent = object.matrixWorld?.elements;
		if ( ! parent ) return 0;
		const source = object.isInstancedMesh ? object.instanceMatrix?.array : null;
		const count = object.isInstancedMesh
			? Math.max( 0, Math.min( object.count ?? 0, object.geometry?.instanceCount ?? Infinity,
				Math.floor( ( source?.length ?? 0 ) / 16 ) ) ) : 1;
		const mask = Math.max( 1, Number( object.userData?.instanceMask ??
			( object.userData?.rayTracingShadow === false || object.castShadow === false ? 0xfd : 0xff ) ) ) & 0xff;
		const flags = Number( object.material?.alphaTest ) > 0 ||
			object.userData?.opaque === false || blasRecord?.descriptor?.opaque === false ? 0x01 : 0;
		for ( let index = 0; index < count; index ++ ) {

			const slot = start + index;
			let entry = pool[ slot ];
			if ( ! entry ) entry = pool[ slot ] = { blas, instanceId: slot, mask, flags,
				transform: new Float32Array( 12 ), object, instanceIndex: 0, blasRecord };
			entry.blas = blas; entry.instanceId = slot; entry.mask = mask; entry.flags = flags;
			entry.object = object; entry.instanceIndex = object.isInstancedMesh ? index : ( object.isMeshletMesh ? 0 : - 1 );
			entry.blasRecord = blasRecord;
			writeWorldTransform( entry.transform, parent,
				object.isInstancedMesh ? source : null, index * 16 );

		}

		return count;

	}

	_collect( scene, encoder, queue = null ) {

		const existing = this.scenes.get( scene );
		const record = existing ?? {
			blas: new Map(), tlas: null, instances: [], mapping: new Map(),
			signature: 0, pendingEncoder: null, pendingQueue: 'direct', _instanceCount: 0,
			_collectVisible: null, _visibleObjects: [], _slots: new WeakMap(),
			_initialized: false, _structureDirty: true, _allStatic: false, _staticClean: false, _version: 0,
		};
		this.scenes.set( scene, record );
		this._liveScenes.add( scene );
		record.pendingEncoder = encoder ?? null;
		record.pendingQueue = queue ?? ( this._asyncBuild ? 'compute' : 'direct' );

		if ( this._updateMode === 'manual' && record._initialized && ! record._structureDirty ) {

			if ( record._allStatic && ! this._hasDirtyObjects ) {

				record.pendingEncoder = null;
				return record;

			}

			let anyTouched = false;
			for ( const object of record._visibleObjects ) {

				const isStatic = object.userData?.rtStatic === true;
				const dirty = this._dirtyObjects.has( object );
				if ( isStatic && ! dirty ) continue;
				anyTouched = true;
				if ( dirty ) this._dirtyObjects.delete( object );
				object.updateWorldMatrix?.( false, false );
				const slot = record._slots.get( object );
				if ( ! slot ) continue;
				const blasRecord = this._ensureBlas( object, record );
				if ( blasRecord ) this._instancesForObject( object, blasRecord.blas, blasRecord, record.instances, slot.start );

			}

			this._hasDirtyObjects = false;
			record._staticClean = ! anyTouched && record._allStatic;
			record.pendingEncoder = null;
			return record;

		}

		scene.updateMatrixWorld?.();
		record._collectVisible ??= ( object ) => {

			if ( isRayTracingObject( object ) ) record._visibleObjects.push( object );

		};

		record._visibleObjects.length = 0;
		scene.traverseVisible?.( record._collectVisible );
		const objects = record._visibleObjects;
		let instanceCount = 0;
		let allStatic = objects.length > 0;
		for ( const object of objects ) {

			const prevSlot = record._slots.get( object );
			const isStatic = object.userData?.rtStatic === true;
			if ( ! isStatic ) allStatic = false;
			const dirty = this._dirtyObjects.has( object );
			if ( isStatic && ! dirty && prevSlot && prevSlot.start === instanceCount &&
				record.instances[ instanceCount ]?.object === object && prevSlot.blasRecord?.blas ) {

				instanceCount += prevSlot.count;
				continue;

			}

			if ( dirty ) this._dirtyObjects.delete( object );
			const blasRecord = this._ensureBlas( object, record );
			if ( ! blasRecord ) continue;
			const added = this._instancesForObject( object, blasRecord.blas, blasRecord,
				record.instances, instanceCount );
			record._slots.set( object, { start: instanceCount, count: added, blasRecord } );
			instanceCount += added;

		}

		record.instances.length = instanceCount;
		record._instanceCount = instanceCount;
		record._initialized = true;
		record._structureDirty = false;
		record._allStatic = allStatic;
		record._staticClean = false;
		this._hasDirtyObjects = false;
		record.pendingEncoder = null;
		record.objects = objects;
		return record;

	}

	/**
		* Creates or updates acceleration structures for visible ray-tracing objects.
		* @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["ensure"]>[0]} scene - Scene or object hierarchy.
		* @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["ensure"]>[1]} [options] - Optional command encoder or update callbacks.
		* @returns {ReturnType<import('@casimir-gpu/three').AccelerationStructureManager["ensure"]>} Scene acceleration record or null when no geometry is eligible.
		* @throws {Error} When disposed or structure creation fails.
		* @throws {TypeError} When scene traversal is unavailable.
		*/
	ensure( scene, options = {} ) {

		if ( this._disposed ) throw new Error( 'AccelerationStructureManager is disposed' );
		if ( ! scene?.traverseVisible ) throw new TypeError( 'ensure requires a Scene or Object3D' );
		const encoder = typeof options.updateBLAS === 'function' || typeof options.updateTLAS === 'function'
			? options : options.encoder;
		const queue = options?.queue === 'compute' ? 'compute'
			: ( options?.queue === 'direct' ? 'direct' : ( this._asyncBuild ? 'compute' : 'direct' ) );
		const existingRec = this.scenes.get( scene );
		if ( this._updateMode === 'manual' && existingRec?.tlas && existingRec._initialized &&
			! existingRec._structureDirty && existingRec._allStatic && ! this._hasDirtyObjects ) {

			existingRec._staticClean = true;
			return existingRec;

		}

		const record = this._collect( scene, encoder, queue ), instances = record.instances;
		if ( ! instances.length ) return null;
		if ( this._updateMode === 'manual' && record.tlas && record._staticClean ) return record;
		let tlasSignature = 2166136261;
		for ( let index = 0; index < instances.length; index ++ ) {

			const entry = instances[ index ];
			tlasSignature = mixHash( tlasSignature, entry.blas.handle );
			tlasSignature = mixHash( tlasSignature, entry.mask );
			tlasSignature = mixHash( tlasSignature, entry.flags );
			tlasSignature = mixHash( tlasSignature, entry.object.userData?.instanceVersion ?? 0 );
			for ( let component = 0; component < 12; component ++ ) {

				tlasSignature = mixHash( tlasSignature, entry.transform[ component ] );

			}

		}

		if ( ! record.tlas ) {

			record.tlas = this.device.createTLAS( { instances } );
			if ( ! record.tlas?.handle ) throw new Error( 'Native GPU failed to create a TLAS' );
			this.stats.createTLAS ++;
			this.stats.tlasResources ++;
			record._version ++;

		} else if ( record.signature !== tlasSignature ) {

			const updated = encoder
				? ( encoder.updateTLAS( record.tlas, instances, queue === 'compute' ? { queue: 'compute' } : undefined ), true )
				: this.device.updateTLAS( record.tlas, instances );
			if ( ! updated ) throw new Error( 'Native GPU failed to update a TLAS' );
			this.stats.updateTLAS ++;
			record._version ++;

		}

		record.signature = tlasSignature;
		record.instances = instances;
		record._staticClean = this._updateMode === 'manual' && record._allStatic;
		for ( let index = 0; index < instances.length; index ++ ) {

			const entry = instances[ index ], descriptor = entry.blasRecord?.descriptor ?? null;
			const generatedIndex = entry.blasRecord?.generatedIndex ?? null;
			let mapping = record.mapping.get( index );
			if ( ! mapping ) {

				mapping = { object: entry.object, instanceIndex: entry.instanceIndex, blas: entry.blas,
					descriptor, generatedIndex };
				record.mapping.set( index, mapping );

			} else if ( mapping.object !== entry.object || mapping.instanceIndex !== entry.instanceIndex ||
				mapping.blas !== entry.blas || mapping.descriptor !== descriptor ||
				mapping.generatedIndex !== generatedIndex ) {

				mapping.object = entry.object; mapping.instanceIndex = entry.instanceIndex;
				mapping.blas = entry.blas; mapping.descriptor = descriptor; mapping.generatedIndex = generatedIndex;

			}

		}

		for ( const key of record.mapping.keys() ) if ( key >= instances.length ) record.mapping.delete( key );
		record.srvIndex = this.device.getDescriptorIndex( record.tlas, 'srv' );
		return record;

	}

	/**
		* Resolves a ray-hit instance identifier to its object and source geometry.
		* @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["resolveInstance"]>[0]} scene - Queried scene.
		* @param {number} instanceId - GPU instance identifier.
		* @returns {ReturnType<import('@casimir-gpu/three').AccelerationStructureManager["resolveInstance"]>} Instance mapping or null.
		*/
	resolveInstance( scene, instanceId ) {

		const record = this.scenes.get( scene );
		return record?.mapping.get( Number( instanceId ) & 0xffffffff ) ?? null;

	}

	/**
		* Returns cached acceleration data for a scene.
		* @param {Parameters<import('@casimir-gpu/three').AccelerationStructureManager["get"]>[0]} scene - Scene key.
		* @returns {ReturnType<import('@casimir-gpu/three').AccelerationStructureManager["get"]>} Acceleration record or null.
		*/
	get( scene ) {

		return this.scenes.get( scene ) ?? null;

	}

	/** Destroys all acceleration structures and generated index buffers. */
	dispose() {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const scene of this._liveScenes ) {

			const record = this.scenes.get( scene );
			if ( ! record ) continue;
			for ( const blas of record.blas.values() ) {

				if ( blas.generatedVertex ) this.device.destroy( blas.generatedVertex );
				if ( blas.generatedIndex ) this.device.destroy( blas.generatedIndex );
				if ( blas.blas ) this.device.destroy( blas.blas );

			}

			if ( record.tlas ) this.device.destroy( record.tlas );

		}

		this._liveScenes.clear();

	}

}

/**
		* Identity transform for top-level instances.
		* @type {ReadonlyArray<number>}
		*/
export { IDENTITY as IDENTITY_TLAS_TRANSFORM };
