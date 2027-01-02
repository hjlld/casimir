import { CBufferPacker } from '@casimir-gpu/gpu';
import { Vector3 } from '../../math.mjs';
import { vectorValue } from './NodeMaterialHelpers.mjs';

const _cameraPos = new Vector3();

const SRC_UNIFORM_VALUE = 0;
const SRC_UNIFORM_TEX_SRV = 1;
const SRC_UNIFORM_TEX_UAV = 2;
const SRC_UNIFORM_BUF_UAV = 3;
const SRC_CAMERA_POSITION = 4;
const SRC_TIME = 5;
const SRC_DELTA_TIME = 6;
const SRC_LIGHTS_INDEX = 7;
const SRC_LIGHT_COUNT = 8;
const SRC_JITTER = 9;
const SRC_MRT_CURR_VP = 10;
const SRC_MRT_PREV_VP = 11;
const SRC_MRT_PREV_MODEL = 12;

function alignUp( value, boundary ) {

	return Math.ceil( value / boundary ) * boundary;

}

function writeTypedScalar( f32, i32, u32, wordOffset, varType, value ) {

	if ( varType === 'int' ) i32[ wordOffset ] = Number( value ) | 0;
	else if ( varType === 'uint' ) u32[ wordOffset ] = Number( value ) >>> 0;
	else if ( varType === 'bool' ) u32[ wordOffset ] = value === true || Number( value ) !== 0 ? 1 : 0;
	else f32[ wordOffset ] = Number( value ) || 0;

}

function readComponent( value, index ) {

	if ( value == null ) return 0;
	if ( value.elements && typeof value.elements.length === 'number' ) return value.elements[ index ] ?? 0;
	if ( Array.isArray( value ) || ArrayBuffer.isView( value ) ) return value[ index ] ?? 0;
	if ( typeof value.toArray === 'function' ) return value.toArray()[ index ] ?? 0;
	if ( typeof value === 'object' ) {

		return value[ [ 'r', 'g', 'b', 'a' ][ index ] ]
			?? value[ [ 'x', 'y', 'z', 'w' ][ index ] ] ?? 0;

	}

	return index === 0 ? value : 0;

}

function writeSlotValue( slot, value, f32, i32, u32 ) {

	if ( value === undefined || value === null ) return;
	const baseWord = slot.wordOffset;
	if ( slot.isScalar ) {

		const v = Array.isArray( value ) || ArrayBuffer.isView( value ) ? value[ 0 ] : value;
		writeTypedScalar( f32, i32, u32, baseWord, slot.varType, v );
		return;

	}

	if ( slot.isVector ) {

		const src = value.elements || ( value.isColor ? [ value.r, value.g, value.b ]
			: value.isVector4 ? [ value.x, value.y, value.z, value.w ]
				: value.isVector3 ? [ value.x, value.y, value.z ]
					: value.isVector2 ? [ value.x, value.y ] : value );
		if ( slot.varType === 'float' && ( Array.isArray( src ) || ArrayBuffer.isView( src ) ) ) {

			for ( let c = 0; c < slot.columns; c ++ ) f32[ baseWord + c ] = Number( src[ c ] ) || 0;

		} else {

			for ( let c = 0; c < slot.columns; c ++ ) {

				writeTypedScalar( f32, i32, u32, baseWord + c, slot.varType, readComponent( src, c ) );

			}

		}

		return;

	}

	// Matrix (column-major storage with 16-byte / 4-word column alignment per HLSL cbuffer layout)
	const src = value.elements || value;
	const colWords = slot.columnWords;
	const rows = slot.rows;
	const cols = slot.columns;
	if ( slot.varType === 'float' && ( Array.isArray( src ) || ArrayBuffer.isView( src ) ) ) {

		if ( rows === 4 && cols === 4 && colWords === 4 ) {

			for ( let i = 0; i < 16; i ++ ) f32[ baseWord + i ] = src[ i ] ?? 0;
			return;

		}

		for ( let col = 0; col < cols; col ++ ) {

			const dstCol = baseWord + col * colWords;
			const srcCol = col * rows;
			for ( let row = 0; row < rows; row ++ ) f32[ dstCol + row ] = src[ srcCol + row ] ?? 0;

		}

		return;

	}

	for ( let col = 0; col < cols; col ++ ) {

		const dstCol = baseWord + col * colWords;
		const srcCol = col * rows;
		for ( let row = 0; row < rows; row ++ ) {

			writeTypedScalar( f32, i32, u32, dstCol + row, slot.varType, readComponent( src, srcCol + row ) );

		}

	}

}

const BUILTIN_SOURCES = Object.freeze( {
	cameraPosition: SRC_CAMERA_POSITION,
	time: SRC_TIME,
	deltaTime: SRC_DELTA_TIME,
	lightsIndex: SRC_LIGHTS_INDEX,
	lightCount: SRC_LIGHT_COUNT,
	casimirJitter: SRC_JITTER,
	casimirCurrUnjitteredVP: SRC_MRT_CURR_VP,
	casimirPrevUnjitteredVP: SRC_MRT_PREV_VP,
	casimirPrevModelMatrix: SRC_MRT_PREV_MODEL,
} );

/**
 * Precompiles a lightweight, zero-allocation uniform packer from a merged `CasimirNodeUniforms`
 * shader reflection and builder uniform list. Falls back cleanly for struct/array cbuffers.
 * @param {Record<string, any>} builder - Active HLSLNodeBuilder.
 * @param {Record<string, any>} reflection - Merged vertex + fragment shader reflection.
 * @returns {Record<string, any>} Compiled packer state.
 */
export function compileFastNodeUniformPacker( builder, reflection ) {

	const hasCbufferText = builder.getUniforms().includes( 'CasimirNodeUniforms' );
	if ( ! hasCbufferText ) return { empty: true, byteLength: 0, bytes: new Uint8Array( 0 ) };
	const cb = reflection?.cbuffers?.find( ( entry ) => entry.name === 'CasimirNodeUniforms' );
	if ( ! cb || ! Array.isArray( cb.vars ) ) return { empty: true, byteLength: 256, bytes: new Uint8Array( 256 ) };
	const allUniforms = builder._getAllUniforms();
	const uniformByName = new Map();
	for ( const uniform of allUniforms ) {

		if ( uniform.type === 'storageTexture' ) {

			uniformByName.set( `${ uniform.name }_srvIndex`, { kind: SRC_UNIFORM_TEX_UAV, uniform } );

		} else if ( uniform.type === 'texture' || uniform.type === 'depthTexture' ||
			uniform.type === 'cubeTexture' || uniform.type === 'texture3D' ) {

			uniformByName.set( `${ uniform.name }_srvIndex`, { kind: SRC_UNIFORM_TEX_SRV, uniform } );

		} else if ( uniform.type === 'buffer' || uniform.type === 'storageBuffer' || uniform.type === 'indirectStorageBuffer' ) {

			uniformByName.set( `${ uniform.name }_srvIndex`, { kind: SRC_UNIFORM_BUF_UAV, uniform } );

		} else {

			uniformByName.set( uniform.name, { kind: SRC_UNIFORM_VALUE, uniform } );

		}

	}

	const slots = [];
	let needsFallback = false;
	let variableEnd = 0;
	for ( const variable of cb.vars ) {

		const startOffset = Number( variable.startOffset ) || 0;
		const sizeBytes = Number( variable.sizeBytes ) || 0;
		if ( startOffset + sizeBytes > variableEnd ) variableEnd = startOffset + sizeBytes;
		const varType = String( variable.varType ?? 'float' ).toLowerCase();
		const elements = Math.max( 1, Number( variable.elements ) || 1 );
		if ( varType === 'struct' || elements > 1 || ( startOffset & 3 ) !== 0 ) {

			needsFallback = true;
			break;

		}

		const inferredCols = variable.columns == null && Number.isInteger( sizeBytes / 4 )
			? Math.max( 1, Math.min( 4, sizeBytes / 4 ) ) : 1;
		const inferredRows = variable.rows == null && sizeBytes === 64 ? 4
			: variable.rows == null && sizeBytes === 48 ? 3 : 1;
		const rows = Math.max( 1, Number( variable.rows ) || inferredRows );
		const columns = Math.max( 1, Number( variable.columns ) || inferredCols );
		const isMatrix = rows > 1 && columns > 1;
		const isVector = rows === 1 && columns > 1;
		const columnWords = Math.ceil( rows * 4 / 16 ) * 4;
		const name = variable.name;
		const builtinSrc = BUILTIN_SOURCES[ name ];
		const bound = uniformByName.get( name );
		let srcKind = - 1;
		let uniform = null;
		if ( builtinSrc !== undefined ) {

			srcKind = builtinSrc;
			if ( ( name === 'time' || name === 'deltaTime' ) && bound ) uniform = bound.uniform;

		} else if ( bound ) {

			srcKind = bound.kind;
			uniform = bound.uniform;

		} else {

			continue;

		}

		slots.push( {
			name, srcKind, uniform, wordOffset: startOffset >>> 2, varType,
			rows, columns, isScalar: ! isVector && ! isMatrix, isVector, isMatrix, columnWords,
		} );

	}

	if ( needsFallback ) return { fallback: true, reflection };
	const logicalSize = alignUp( Math.max( Number( cb.sizeBytes ) || 0, variableEnd ), 16 );
	const byteLength = alignUp( logicalSize, 256 );
	const buffer = new ArrayBuffer( byteLength );
	return {
		empty: false, fallback: false, byteLength, slots,
		bytes: new Uint8Array( buffer ),
		f32: new Float32Array( buffer ),
		i32: new Int32Array( buffer ),
		u32: new Uint32Array( buffer ),
		jitterScratch: new Float32Array( 4 ),
		camPosScratch: new Float32Array( 4 ),
	};

}

/**
 * Executes a precompiled fast NodeMaterial uniform pack into its reusable typed view.
 * @param {Record<string, any>} fastPacker - Precompiled packer from `compileFastNodeUniformPacker`.
 * @param {Record<string, any>} runtime - Owning NodeMaterialRuntime.
 * @param {Record<string, any>} builder - Active HLSLNodeBuilder.
 * @param {Record<string, any>} object - Rendered Object3D.
 * @param {Record<string, any>} material - Rendered NodeMaterial.
 * @param {Record<string, any>} scene - Active Scene.
 * @param {Record<string, any>} camera - Active Camera.
 * @param {Record<string, any>} frame - Active frame context.
 * @returns {Uint8Array} Packed constant-buffer bytes (valid until the next pack call on this pipeline).
 */
export function runFastNodeUniformPack( fastPacker, runtime, builder, object, material, scene, camera, frame ) {

	if ( fastPacker.empty ) return fastPacker.bytes;
	if ( fastPacker.fallback ) {

		return runtime._packFallback( builder, object, material, scene, camera, frame );

	}

	const { bytes, f32, i32, u32, slots, jitterScratch, camPosScratch } = fastPacker;
	bytes.fill( 0 );
	let hasCamPos = false;
	for ( let i = 0; i < slots.length; i ++ ) {

		const slot = slots[ i ];
		let value;
		switch ( slot.srcKind ) {

			case SRC_UNIFORM_VALUE:
				value = slot.uniform.node.value;
				break;
			case SRC_UNIFORM_TEX_SRV:
				value = runtime.cache.getDescriptorIndex( runtime.cache.ensureTexture( slot.uniform.node.value ), 'srv' );
				break;
			case SRC_UNIFORM_TEX_UAV:
				value = runtime.cache.getDescriptorIndex( runtime.cache.ensureTexture( slot.uniform.node.value ), 'uav' );
				break;
			case SRC_UNIFORM_BUF_UAV:
				value = runtime._bufferIndex( slot.uniform );
				break;
			case SRC_CAMERA_POSITION:
				if ( ! hasCamPos ) {

					if ( camera?.getWorldPosition ) {

						camera.getWorldPosition( _cameraPos );
						camPosScratch[ 0 ] = _cameraPos.x; camPosScratch[ 1 ] = _cameraPos.y;
						camPosScratch[ 2 ] = _cameraPos.z; camPosScratch[ 3 ] = 1;

					} else {

						camPosScratch[ 0 ] = 0; camPosScratch[ 1 ] = 0; camPosScratch[ 2 ] = 0; camPosScratch[ 3 ] = 1;

					}

					hasCamPos = true;

				}

				value = camPosScratch;
				break;
			case SRC_TIME:
				value = Number( frame.time ?? slot.uniform?.node?.value ?? 0 );
				break;
			case SRC_DELTA_TIME:
				value = Number( frame.deltaSeconds ?? slot.uniform?.node?.value ?? 0 );
				break;
			case SRC_LIGHTS_INDEX:
				value = frame.lights?.srvIndex ?? 0;
				break;
			case SRC_LIGHT_COUNT:
				value = frame.lights?.count ?? 0;
				break;
			case SRC_JITTER: {

				const jx = material?.receiveJitter === false ? 0 : Number( frame.jitter?.[ 0 ] ) || 0;
				const jy = material?.receiveJitter === false ? 0 : Number( frame.jitter?.[ 1 ] ) || 0;
				if ( jx || jy ) {

					const rw = Math.max( 1, Number( frame.renderWidth ?? runtime.renderer?.renderWidth ?? 1 ) );
					const rh = Math.max( 1, Number( frame.renderHeight ?? runtime.renderer?.renderHeight ?? 1 ) );
					jitterScratch[ 0 ] = jx * 2 / rw; jitterScratch[ 1 ] = - jy * 2 / rh;
					jitterScratch[ 2 ] = jx; jitterScratch[ 3 ] = jy;

				} else {

					jitterScratch[ 0 ] = 0; jitterScratch[ 1 ] = 0; jitterScratch[ 2 ] = 0; jitterScratch[ 3 ] = 0;

				}

				value = jitterScratch;
				break;

			}

			case SRC_MRT_CURR_VP:
				value = builder.mrtSplitLighting === true ? ( frame.unjitteredViewProj || frame.viewProj ) : undefined;
				break;
			case SRC_MRT_PREV_VP:
				value = builder.mrtSplitLighting === true
					? ( frame.previousUnjitteredViewProj || frame.unjitteredViewProj || frame.viewProj ) : undefined;
				break;
			case SRC_MRT_PREV_MODEL:
				value = builder.mrtSplitLighting === true
					? ( runtime.renderer?._previousModels?.get( object ) || object.matrixWorld.elements ) : undefined;
				break;

		}

		writeSlotValue( slot, value, f32, i32, u32 );

	}

	return bytes;

}

/**
 * Fallback CBufferPacker path for NodeMaterials containing reflected structs or array uniforms.
 * @param {Record<string, any>} runtime - Owning NodeMaterialRuntime.
 * @param {Record<string, any>} builder - Active HLSLNodeBuilder.
 * @param {Record<string, any>} object - Rendered Object3D.
 * @param {Record<string, any>} material - Rendered NodeMaterial.
 * @param {Record<string, any>} camera - Active Camera.
 * @param {Record<string, any>} frame - Active frame context.
 * @returns {Uint8Array} Packed bytes.
 */
export function packNodeUniformsFallback( runtime, builder, object, material, camera, frame ) {

	const uniforms = {};
	for ( const uniform of builder._getAllUniforms() ) {

		if ( uniform.type === 'storageTexture' ) {

			uniforms[ `${ uniform.name }_srvIndex` ] = runtime.cache.getDescriptorIndex( runtime.cache.ensureTexture( uniform.node.value ), 'uav' );

		} else if ( uniform.type === 'texture' || uniform.type === 'depthTexture' || uniform.type === 'cubeTexture' ||
			uniform.type === 'texture3D' ) {

			uniforms[ `${ uniform.name }_srvIndex` ] = runtime.cache.getDescriptorIndex( runtime.cache.ensureTexture( uniform.node.value ), 'srv' );

		} else if ( uniform.type === 'buffer' || uniform.type === 'storageBuffer' || uniform.type === 'indirectStorageBuffer' ) {

			uniforms[ `${ uniform.name }_srvIndex` ] = runtime._bufferIndex( uniform );

		} else {

			uniforms[ uniform.name ] = vectorValue( uniform.node.value );

		}

	}

	if ( camera?.getWorldPosition ) {

		camera.getWorldPosition( _cameraPos );
		uniforms.cameraPosition = [ _cameraPos.x, _cameraPos.y, _cameraPos.z, 1 ];

	} else {

		uniforms.cameraPosition = [ 0, 0, 0, 1 ];

	}

	uniforms.time = Number( frame.time ?? uniforms.time ?? 0 );
	uniforms.deltaTime = Number( frame.deltaSeconds ?? uniforms.deltaTime ?? 0 );
	uniforms.lightsIndex = frame.lights?.srvIndex ?? 0; uniforms.lightCount = frame.lights?.count ?? 0;
	const jx = material?.receiveJitter === false ? 0 : Number( frame.jitter?.[ 0 ] ) || 0;
	const jy = material?.receiveJitter === false ? 0 : Number( frame.jitter?.[ 1 ] ) || 0;
	const rw = Math.max( 1, Number( frame.renderWidth ?? runtime.renderer?.renderWidth ?? 1 ) );
	const rh = Math.max( 1, Number( frame.renderHeight ?? runtime.renderer?.renderHeight ?? 1 ) );
	uniforms.casimirJitter = ( jx || jy ) ? [ jx * 2 / rw, - jy * 2 / rh, jx, jy ] : [ 0, 0, 0, 0 ];
	if ( builder.mrtSplitLighting === true ) {

		uniforms.casimirCurrUnjitteredVP = frame.unjitteredViewProj || frame.viewProj;
		uniforms.casimirPrevUnjitteredVP = frame.previousUnjitteredViewProj || frame.unjitteredViewProj || frame.viewProj;
		uniforms.casimirPrevModelMatrix = runtime.renderer?._previousModels?.get( object ) || object.matrixWorld.elements;

	}

	const packer = new CBufferPacker( builder._reflection, { cbuffer: 'CasimirNodeUniforms', alignment: 256 } );
	for ( const [ name, value ] of Object.entries( uniforms ) ) {

		if ( value !== undefined && value !== null ) packer.set( name, value );

	}

	return packer.toUint8Array();

}
