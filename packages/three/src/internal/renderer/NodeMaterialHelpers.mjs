import { BufferUsage, CBufferPacker, VertexFormat } from '@casimir-gpu/gpu';

const vertexFormats = {
	float: VertexFormat.FLOAT, float2: VertexFormat.FLOAT2, float3: VertexFormat.FLOAT3, float4: VertexFormat.FLOAT4,
	int: VertexFormat.SINT, int2: VertexFormat.SINT2, int3: VertexFormat.SINT3, int4: VertexFormat.SINT4,
	uint: VertexFormat.UINT, uint2: VertexFormat.UINT2, uint3: VertexFormat.UINT3, uint4: VertexFormat.UINT4,
	vec2: VertexFormat.FLOAT2, vec3: VertexFormat.FLOAT3, vec4: VertexFormat.FLOAT4,
	ivec2: VertexFormat.SINT2, ivec3: VertexFormat.SINT3, ivec4: VertexFormat.SINT4,
	uvec2: VertexFormat.UINT2, uvec3: VertexFormat.UINT3, uvec4: VertexFormat.UINT4,
	color: VertexFormat.FLOAT3, mat4: VertexFormat.FLOAT4,
};

/**
 * Resolves a reflected NodeAttribute vector spelling and backing BufferAttribute
 * TypedArray/normalized flag to its native hardware VertexFormat.
 * @param {string} type - TSL node attribute type.
 * @param {import('../../upstream/core/BufferAttribute.mjs').BufferAttribute|null} [attribute=null] - Backing geometry attribute.
 * @returns {number} Native vertex format.
 */
export function nodeVertexFormat( type, attribute = null, fallbackItemSize = 0 ) {

	const array = attribute?.isInterleavedBufferAttribute ? attribute.data?.array : attribute?.array;
	if ( array ) {

		const inferredSize = /4$/.test( String( type ) ) ? 4 : /3$/.test( String( type ) ) ? 3 : /2$/.test( String( type ) ) ? 2 : 1;
		const itemSize = Number( attribute.itemSize || fallbackItemSize ) || inferredSize;
		const normalized = attribute.normalized === true;
		if ( array instanceof Int16Array ) {

			if ( normalized ) return itemSize <= 2 ? VertexFormat.SHORT2_SNORM : VertexFormat.SHORT4_SNORM;
			return itemSize <= 2 ? VertexFormat.SHORT2 : VertexFormat.SHORT4;

		}

		if ( array instanceof Uint16Array ) {

			if ( normalized ) return itemSize <= 2 ? VertexFormat.USHORT2_UNORM : VertexFormat.USHORT4_UNORM;
			return itemSize <= 2 ? VertexFormat.USHORT2 : VertexFormat.USHORT4;

		}

		if ( array instanceof Int8Array ) return normalized ? VertexFormat.BYTE4_SNORM : VertexFormat.BYTE4;
		if ( array instanceof Uint8Array || array instanceof Uint8ClampedArray ) {

			return normalized ? VertexFormat.UCHAR4_NORMALIZED : VertexFormat.UCHAR4;

		}

		if ( array instanceof Int32Array ) {

			return [ VertexFormat.SINT, VertexFormat.SINT2, VertexFormat.SINT3, VertexFormat.SINT4 ][ Math.min( 4, Math.max( 1, itemSize ) ) - 1 ];

		}

		if ( array instanceof Uint32Array ) {

			return [ VertexFormat.UINT, VertexFormat.UINT2, VertexFormat.UINT3, VertexFormat.UINT4 ][ Math.min( 4, Math.max( 1, itemSize ) ) - 1 ];

		}

		if ( typeof Float16Array !== 'undefined' && array instanceof Float16Array ) {

			return itemSize <= 2 ? VertexFormat.HALF2 : VertexFormat.HALF4;

		}

		if ( array instanceof Float32Array ) {

			return [ VertexFormat.FLOAT, VertexFormat.FLOAT2, VertexFormat.FLOAT3, VertexFormat.FLOAT4 ][ Math.min( 4, Math.max( 1, itemSize ) ) - 1 ];

		}

	}

	return vertexFormats[ type ] ?? VertexFormat.FLOAT;

}

export function hashSource( source ) {

	let hash = 2166136261;
	for ( let index = 0; index < source.length; index ++ ) {

		hash ^= source.charCodeAt( index ); hash = Math.imul( hash, 16777619 );

	}

	return ( hash >>> 0 ).toString( 16 );

}

function resolveInstanceBufferStream( attribute, geometry, object, inputSlot, sharedInstanceMatrixSlot = null ) {

	const node = attribute.node;
	const refProp = node?.isReferenceBufferAttributeNode ? node.referenceNode?.property : null;
	if ( refProp === 'instanceMatrix' || ( ! refProp && object?.isInstancedMesh && geometry.instanceMatrix && attribute.type === 'vec4' && /^nodeAttribute\d+$/.test( attribute.name ) ) ) {

		if ( ! geometry.instanceMatrix ) return null;
		const floatOffset = Number( node?.bufferOffset ?? 0 );
		const floatStride = Number( node?.bufferStride ?? 16 ) || 16;
		const slot = sharedInstanceMatrixSlot !== null ? sharedInstanceMatrixSlot : inputSlot;
		return {
			semanticName: attribute.semanticName, semanticIndex: attribute.semanticIndex ?? 0,
			format: VertexFormat.FLOAT4, inputSlot: slot, alignedByteOffset: floatOffset * 4,
			stride: floatStride * 4, stepRate: 1, attributeName: attribute.name,
			sourceKind: 'instanceMatrix', bufferOffset: 0,
		};

	}

	if ( refProp === 'instanceColor' && geometry.instanceColor ) {

		const floatOffset = Number( node?.bufferOffset ?? 0 );
		const floatStride = Number( node?.bufferStride ?? 3 ) || 3;
		return {
			semanticName: attribute.semanticName, semanticIndex: attribute.semanticIndex ?? 0,
			format: VertexFormat.FLOAT3, inputSlot, alignedByteOffset: 0,
			stride: floatStride * 4, stepRate: 1, attributeName: attribute.name,
			sourceKind: 'instanceColor', bufferOffset: floatOffset * 4,
		};

	}

	return null;

}

/**
 * Reports whether a BufferAttribute or InterleavedBufferAttribute is instanced.
 * @param {import('../../upstream/core/BufferAttribute.mjs').BufferAttribute | import('../../upstream/core/InterleavedBufferAttribute.mjs').InterleavedBufferAttribute | null | undefined} attribute - Geometry attribute.
 * @returns {boolean} True when stepped per instance.
 */
export function isInstancedAttribute( attribute ) {

	return attribute?.isInstancedBufferAttribute === true ||
		attribute?.data?.isInstancedInterleavedBuffer === true;

}

/**
 * Returns the hardware D3D12 instance step rate (`0` for per-vertex, `>= 1` for per-instance).
 * @param {import('../../upstream/core/BufferAttribute.mjs').BufferAttribute | import('../../upstream/core/InterleavedBufferAttribute.mjs').InterleavedBufferAttribute | null | undefined} attribute - Geometry attribute.
 * @returns {number} Hardware InstanceDataStepRate.
 */
export function attributeStepRate( attribute ) {

	if ( ! isInstancedAttribute( attribute ) ) return 0;
	return Math.max( 1, Math.trunc( Number( attribute?.meshPerAttribute ?? attribute?.data?.meshPerAttribute ) || 1 ) );

}

/**
 * Computes the total instance count covered by an instanced BufferAttribute or InterleavedBufferAttribute.
 * @param {import('../../upstream/core/BufferAttribute.mjs').BufferAttribute | import('../../upstream/core/InterleavedBufferAttribute.mjs').InterleavedBufferAttribute | null | undefined} attribute - Instanced geometry attribute.
 * @returns {number} Instance capacity.
 */
export function attributeInstanceCount( attribute ) {

	const count = Number( attribute?.data?.count ?? attribute?.count ) || 0;
	const meshPerAttribute = Math.max( 1, Number( attribute?.meshPerAttribute ?? attribute?.data?.meshPerAttribute ) || 1 );
	return Math.max( 0, Math.floor( count * meshPerAttribute ) );

}

export function streamsFor( builder, geometry, object = null ) {

	builder._ensureBufferAttributeSemantics?.();
	const interleavedSlots = new Map();
	let instanceMatrixSlot = null;
	let nextSlot = 0;
	return builder.getAttributesArray().map( ( attribute ) => {

		const attrName = attribute.sourceName ?? attribute.name;
		const view = geometry.attributes.get( attrName );
		if ( view ) {

			const stepRate = view.instance ? ( view.stepRate || 1 ) : 0;
			const interleavedData = view.attribute?.isInterleavedBufferAttribute ? view.attribute.data : null;
			if ( interleavedData ) {

				let slot = interleavedSlots.get( interleavedData );
				if ( slot === undefined ) {

					slot = nextSlot ++;
					interleavedSlots.set( interleavedData, slot );

				}

				return {
					semanticName: attribute.semanticName, semanticIndex: attribute.semanticIndex ?? 0,
					format: nodeVertexFormat( attribute.type, view.attribute ), inputSlot: slot,
					alignedByteOffset: view.offset ?? 0,
					stride: view.stride, stepRate, attributeName: attrName,
					interleaved: true,
				};

			}

			const slot = nextSlot ++;
			return {
				semanticName: attribute.semanticName, semanticIndex: attribute.semanticIndex ?? 0,
				format: nodeVertexFormat( attribute.type, view.attribute ), inputSlot: slot, alignedByteOffset: 0,
				stride: view.stride, stepRate, attributeName: attrName,
			};

		}

		const probe = resolveInstanceBufferStream( attribute, geometry, object, nextSlot, instanceMatrixSlot );
		if ( probe ) {

			if ( probe.sourceKind === 'instanceMatrix' ) {

				if ( instanceMatrixSlot === null ) {

					instanceMatrixSlot = nextSlot ++;
					probe.inputSlot = instanceMatrixSlot;

				}

			} else {

				probe.inputSlot = nextSlot ++;

			}

			return probe;

		}

		throw new Error( `NodeMaterial geometry is missing ${attrName}` );

	} );

}

export function buildNodeVertexBuffers( streams, geometry ) {

	const slotCount = streams.reduce( ( maxSlot, stream ) => Math.max( maxSlot, ( stream.inputSlot ?? 0 ) + 1 ), 0 );
	const buffers = new Array( slotCount );
	for ( const stream of streams ) {

		const slot = stream.inputSlot ?? 0;
		if ( buffers[ slot ] !== undefined ) continue;
		if ( stream.sourceKind === 'instanceMatrix' ) {

			if ( ! geometry.instanceMatrix ) throw new Error( 'NodeMaterial requires InstancedMesh instanceMatrix buffer' );
			buffers[ slot ] = { buffer: geometry.instanceMatrix, offset: stream.bufferOffset ?? 0, stride: stream.stride };

		} else if ( stream.sourceKind === 'instanceColor' ) {

			if ( ! geometry.instanceColor ) throw new Error( 'NodeMaterial requires InstancedMesh instanceColor buffer' );
			buffers[ slot ] = { buffer: geometry.instanceColor, offset: stream.bufferOffset ?? 0, stride: stream.stride };

		} else {

			const view = geometry.attributes.get( stream.attributeName );
			if ( ! view ) throw new Error( `NodeMaterial requires geometry attribute ${stream.attributeName}` );
			buffers[ slot ] = { buffer: view.resource, offset: stream.interleaved ? 0 : view.offset, stride: view.stride };

		}

	}

	return buffers;

}

export function compactInputStreamSlots( inputStreams, reflectedInputs ) {

	const filtered = inputStreams.filter( ( stream ) => reflectedInputs.length === 0 || reflectedInputs.some( ( input ) =>
		String( input.semanticName || '' ).toUpperCase() === String( stream.semanticName ).toUpperCase() &&
		Number( input.semanticIndex || 0 ) === stream.semanticIndex ) );
	const slotRemap = new Map();
	let compactSlot = 0;
	return filtered.map( ( stream ) => {

		const oldSlot = stream.inputSlot ?? 0;
		let mappedSlot = slotRemap.get( oldSlot );
		if ( mappedSlot === undefined ) {

			mappedSlot = compactSlot ++;
			slotRemap.set( oldSlot, mappedSlot );

		}

		return { ...stream, inputSlot: mappedSlot };

	} );

}

export function drainRetiredResources( retired, device, info, currentFrame = null, gpuFrame = null, force = false ) {

	if ( retired.length === 0 ) return;
	if ( force === true || currentFrame === null || currentFrame === undefined ) {

		for ( const entry of retired ) {

			const resource = entry?.resource ?? entry;
			if ( resource ) {

				device.destroy( resource );
				info.buffers = Math.max( 0, info.buffers - 1 );

			}

		}

		retired.length = 0;
		return;

	}

	const frame = Math.max( 0, Number( currentFrame ) || 0 );
	const executed = Math.max( 0, Number( gpuFrame ?? device?.getAdapterInfo?.()?.framesExecuted ) || 0 );
	for ( let index = retired.length - 1; index >= 0; index -- ) {

		const entry = retired[ index ];
		const resource = entry?.resource ?? entry;
		if ( ! resource ) {

			retired.splice( index, 1 );
			continue;

		}

		if ( entry.afterFrame === null || entry.afterFrame === undefined ) {

			entry.afterFrame = frame + 3;
			entry.afterGpuFrame = executed > 0 ? executed + 3 : 0;
			continue;

		}

		const gpuReady = ! entry.afterGpuFrame || executed >= entry.afterGpuFrame || frame >= entry.afterFrame + 120;
		if ( frame >= entry.afterFrame && gpuReady ) {

			device.destroy( resource );
			info.buffers = Math.max( 0, info.buffers - 1 );
			retired.splice( index, 1 );

		}

	}

}

export function vectorValue( value ) {

	if ( value?.elements ) return value.elements;
	if ( value?.isColor ) return [ value.r, value.g, value.b ];
	if ( value?.isVector4 ) return [ value.x, value.y, value.z, value.w ];
	if ( value?.isVector3 ) return [ value.x, value.y, value.z ];
	if ( value?.isVector2 ) return [ value.x, value.y ];
	return value;

}

/**
 * Computes a deterministic vertex-attribute layout signature for a geometry record.
 * @param {Map<string, { attribute?: { array?: ArrayBufferView | null; normalized?: boolean }; itemSize: number; stride: number; instance?: boolean }>} attributes - Geometry attribute views.
 * @param {boolean} hasInstanceMatrix - Whether the geometry carries an instanced transform buffer.
 * @param {boolean} hasInstanceColor - Whether the geometry carries an instanced color buffer.
 * @returns {string} Canonical layout key.
 */
export function geometryLayoutSignature( attributes, hasInstanceMatrix = false, hasInstanceColor = false ) {

	if ( ! attributes ) return 'none';
	const parts = [];
	const interleavedIds = new Map();
	let nextInterleavedId = 0;
	for ( const [ name, v ] of attributes ) {

		const attr = v.attribute;
		const array = attr?.isInterleavedBufferAttribute ? attr.data?.array : attr?.array;
		const kind = array?.constructor?.name || 'gpu';
		let groupTag = '';
		if ( attr?.isInterleavedBufferAttribute && attr.data ) {

			let id = interleavedIds.get( attr.data );
			if ( id === undefined ) {

				id = nextInterleavedId ++;
				interleavedIds.set( attr.data, id );

			}

			groupTag = `:il${id}@${v.offset ?? 0}`;

		}

		parts.push( `${name}:${kind}:${v.itemSize}:${v.stride}:${attr?.normalized ? 'n' : 'u'}:${v.instance ? 1 : 0}${groupTag}` );

	}

	if ( hasInstanceMatrix ) parts.push( 'instMat' );
	if ( hasInstanceColor ) parts.push( 'instCol' );
	return parts.sort().join( ',' );

}

/**
 * Resolves a geometry index attribute, supporting both CPU-backed arrays and GPU-generated StorageBufferAttributes (`array === null`).
 * @param {import('../../renderer/GpuResourceCache.mjs').GpuResourceCache} cache - Owning resource cache.
 * @param {import('@casimir-gpu/three').BufferGeometry} geometry - Source geometry with `.index`.
 * @param {{ resources: unknown[] }} record - Geometry cache record receiving newly allocated GPU resources.
 * @param {(attribute: import('@casimir-gpu/three').BufferAttribute) => Uint8Array} rawBytesFn - Byte extractor for CPU-backed attributes.
 * @returns {{ attribute: import('@casimir-gpu/three').BufferAttribute; resource: unknown; format: 'uint16' | 'uint32'; offset: number; count: number }} Index view descriptor.
 */
export function resolveGeometryIndex( cache, geometry, record, rawBytesFn ) {

	const attribute = geometry.index;
	const range = geometry.drawRange || { start: 0, count: Infinity };
	const start = Math.max( 0, Math.min( attribute.count, Math.floor( range.start || 0 ) ) );
	const available = Math.max( 0, attribute.count - start );
	const count = Math.min( available, Math.max( 0, Math.floor( range.count ?? Infinity ) ) );
	const existingGpu = attribute.gpuBuffer?.resource || ( attribute.gpuBuffer?.handle ? attribute.gpuBuffer : null );
	if ( existingGpu ) {

		const bytesPerIndex = attribute.array?.BYTES_PER_ELEMENT || ( attribute.itemSize === 1 && attribute.gpuBuffer?.stride === 2 ? 2 : 4 );
		return {
			attribute, resource: existingGpu, format: bytesPerIndex === 2 ? 'uint16' : 'uint32',
			offset: ( attribute.byteOffset ?? 0 ) + start * bytesPerIndex, count,
		};

	}

	if ( attribute.array == null ) {

		const byteLength = Math.max( 4, Math.max( attribute.count || 0, count ) * 4 );
		const gpuIndex = cache._buffer( {
			sizeBytes: byteLength, usage: BufferUsage.INDEX | BufferUsage.STORAGE | BufferUsage.COPY_DST,
			bindless: true, label: 'gpu-generated indices',
		} );
		attribute.gpuBuffer = gpuIndex;
		record.resources.push( gpuIndex );
		return { attribute, resource: gpuIndex, format: 'uint32', offset: ( attribute.byteOffset ?? 0 ) + start * 4, count };

	}

	const data = rawBytesFn( attribute );
	const bytesPerIndex = attribute.array.BYTES_PER_ELEMENT || 2;
	const resource = cache._buffer( { sizeBytes: data.byteLength, usage: BufferUsage.INDEX | BufferUsage.COPY_DST, bindless: true, label: 'indices' }, data );
	record.resources.push( resource );
	return {
		attribute, resource, format: attribute.array instanceof Uint32Array ? 'uint32' : 'uint16',
		offset: ( attribute.byteOffset ?? 0 ) + start * bytesPerIndex, count,
	};

}

/**
 * Packs root constants with a strict 64-word D3D12 dispatch limit.
 * @param {import('@casimir-gpu/gpu').ShaderReflection} reflection - Compute shader reflection.
 * @param {Record<string, unknown>} values - Reflected cbuffer values keyed by field name.
 * @returns {Uint8Array} Packed bytes, at most 256 bytes.
 */
export function packComputeRootConstants( reflection, values ) {

	const packer = new CBufferPacker( reflection, { cbuffer: 'CasimirNodeUniforms', alignment: 16 } );
	for ( const [ name, value ] of Object.entries( values ) ) {

		if ( value !== undefined && value !== null ) packer.set( name, value );

	}

	const bytes = packer.toUint8Array();
	if ( bytes.byteLength > 256 ) {

		throw new RangeError( `TSL compute root constants require ${bytes.byteLength} bytes; D3D12 dispatchCompute accepts at most 256 bytes (64 uint32 words).` );

	}

	return bytes;

}

/**
 * Combines the stage-specialized reflections of a NodeMaterial so VS and PS share one complete cbuffer layout.
 * @param {Record<string, unknown>} vertexReflection - Vertex shader reflection.
 * @param {Record<string, unknown>} fragmentReflection - Fragment shader reflection.
 * @returns {Record<string, unknown>} Merged reflection containing the union of CasimirNodeUniforms members.
 */
export function mergeNodeMaterialReflections( vertexReflection, fragmentReflection ) {

	const vertex = vertexReflection?.cbuffers?.find( ( entry ) => entry.name === 'CasimirNodeUniforms' );
	const fragment = fragmentReflection?.cbuffers?.find( ( entry ) => entry.name === 'CasimirNodeUniforms' );
	const source = [ vertex, fragment ].filter( Boolean );
	if ( source.length === 0 ) return fragmentReflection || vertexReflection || {};
	const vars = new Map();
	for ( const cbuffer of source ) {

		for ( const variable of cbuffer.vars || [] ) {

			const key = `${variable.startOffset || 0}:${variable.name}`;
			if ( ! vars.has( key ) ) vars.set( key, variable );

		}

	}

	const cbuffer = {
		...( fragment || vertex ), name: 'CasimirNodeUniforms',
		sizeBytes: Math.max( ...source.map( ( entry ) => Number( entry.sizeBytes ) || 0 ) ),
		vars: [ ...vars.values() ].sort( ( a, b ) => Number( a.startOffset || 0 ) - Number( b.startOffset || 0 ) ),
	};
	return { ...( fragmentReflection || vertexReflection || {} ),
		ok: fragmentReflection?.ok !== false && vertexReflection?.ok !== false,
		cbuffers: [ ...( ( fragmentReflection || vertexReflection )?.cbuffers || [] )
			.filter( ( entry ) => entry.name !== 'CasimirNodeUniforms' ), cbuffer ] };

}

/** Computes a stable layout cache key for NodeMaterial compile options. */
export function materialLayoutKey( options = {}, defaultDepthFormat = 10 ) {

	const customFormats = Array.isArray( options?.colorFormats ) && options.colorFormats.length > 0 ? options.colorFormats : null;
	const depthFormat = options?.depthFormat;
	const blendStates = Array.isArray( options?.blendStates ) && options.blendStates.length > 0 ? options.blendStates : null;
	if ( ! customFormats && ! blendStates && depthFormat === undefined ) return 'default';
	return `${ customFormats ? customFormats.join( ',' ) : 'default' }:${ depthFormat ?? defaultDepthFormat }:${ blendStates ? JSON.stringify( blendStates ) : '' }`;

}

/** Stores a compiled NodeMaterial record into default or custom layout maps without clobbering default variants. */
export function storeCompiledMaterialRecord( materials, material, record, hasCustomLayout, layoutSig, layoutKey, wantMrtSplit ) {

	const existing = materials.get( material );
	if ( existing && existing.version === material.version && existing.splitFlag === wantMrtSplit ) {

		if ( hasCustomLayout ) {

			( existing.customLayouts ??= new Map() ).set( `${ layoutSig }|${ layoutKey }`, record );
			return;

		}

		if ( ! existing.layoutVariants ) existing.layoutVariants = new Map( existing.customLayout ? [] : [ [ existing.layoutSig, existing ] ] );
		existing.layoutVariants.set( layoutSig, record );
		if ( existing.customLayout ) {

			record.layoutVariants = existing.layoutVariants;
			record.customLayouts = existing.customLayouts;
			materials.set( material, record );

		}

		return;

	}

	record.layoutVariants = hasCustomLayout ? new Map() : new Map( [ [ layoutSig, record ] ] );
	record.customLayouts = hasCustomLayout ? new Map( [ [ `${ layoutSig }|${ layoutKey }`, record ] ] ) : new Map();
	materials.set( material, record );

}

/** Selects the matching compiled NodeMaterial record for a draw call and layout key. */
export function selectCompiledMaterialRecord( baseCompiled, layoutSig, layout, useMrt, frame, defaultDepthFormat = 10 ) {

	const requestedLayout = layout || frame?.layoutKey || frame?.layout || null;
	const resolvedKey = typeof requestedLayout === 'string'
		? requestedLayout
		: ( requestedLayout ? materialLayoutKey( requestedLayout, defaultDepthFormat ) : 'default' );
	const defaultRecord = baseCompiled.layoutVariants?.get( layoutSig ) || ( ! baseCompiled.customLayout ? baseCompiled : null );
	const compiled = resolvedKey !== 'default'
		? ( baseCompiled.customLayouts?.get( `${ layoutSig }|${ resolvedKey }` ) || defaultRecord || baseCompiled )
		: ( defaultRecord || baseCompiled );
	const mrtSource = defaultRecord || compiled;
	return ( useMrt && frame?.splitLightingActive === true && mrtSource.mrtSplit )
		? mrtSource.mrtSplit : compiled;

}

/** Waits for an in-flight HTMLImageElement to finish decoding or fail before texture upload. */
export function awaitTextureImageReady( texture ) {

	const img = texture?.image;
	if ( ! img || img.complete !== false || typeof img.addEventListener !== 'function' ) return null;
	return new Promise( ( resolve ) => {

		const done = () => {

			img.removeEventListener( 'load', done );
			img.removeEventListener( 'error', done );
			resolve();

		};

		img.addEventListener( 'load', done, { once: true } );
		img.addEventListener( 'error', done, { once: true } );

	} );

}

/** Collects unique `(NodeMaterial, Object3D)` compilation targets for `NodeMaterialRuntime.ready()`. */
export function collectReadyNodeTargets( scene, options, layoutSigOf ) {

	const uniqueTargets = [];
	const seenKeys = new Set();
	const visit = ( object ) => {

		if ( ! object?.material || object.isMeshletMesh === true || object.isVirtualGeometryMesh === true ) return;
		const mats = Array.isArray( object.material ) ? object.material : [ object.material ];
		if ( ! mats.some( ( material ) => material?.isNodeMaterial === true ) ) return;
		if ( object.geometry?.isBufferGeometry !== true && object.isSprite !== true ) return;
		const layoutSig = layoutSigOf( object );
		for ( const material of mats ) {

			if ( ! material?.isNodeMaterial ) continue;
			const targetKey = `${material.uuid || material.id || uniqueTargets.length}:${layoutSig}`;
			if ( ! seenKeys.has( targetKey ) ) {

				seenKeys.add( targetKey );
				uniqueTargets.push( [ material, object ] );

			}

		}

	};

	if ( options.visibleOnly === true && typeof scene.traverseVisible === 'function' ) scene.traverseVisible( visit );
	else if ( typeof scene.traverse === 'function' ) scene.traverse( visit );
	return uniqueTargets;

}
