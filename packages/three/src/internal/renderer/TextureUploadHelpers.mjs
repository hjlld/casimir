import { FloatType, RGBFormat } from '../../renderer/cache-dependencies.mjs';
import { extractTextureBytes } from '../../renderer/TexturePixelExtractor.mjs';

const RED_FORMAT = 1028;
const UNSIGNED_BYTE_TYPE = 1009;

function bytesOf( data ) {

	if ( data instanceof ArrayBuffer ) return new Uint8Array( data );
	if ( ArrayBuffer.isView( data ) ) return new Uint8Array( data.buffer, data.byteOffset, data.byteLength );
	return Uint8Array.from( data || [] );

}

function flipRows( bytes, width, height, bpp ) {

	const rowBytes = width * bpp;
	if ( height <= 1 || rowBytes <= 0 || bytes.byteLength < rowBytes * height ) return bytes;
	const out = new Uint8Array( rowBytes * height );
	for ( let y = 0; y < height; y ++ ) {

		const src = y * rowBytes;
		const dst = ( height - 1 - y ) * rowBytes;
		out.set( bytes.subarray( src, src + rowBytes ), dst );

	}

	return out;

}

/**
 * Expands a single-channel 8-bit red buffer into RGBA8 `(r, 0, 0, 255)` matching `R8_UNORM` sampling semantics.
 * @param {Uint8Array} src - Single-channel source bytes.
 * @param {number} pixelCount - Number of pixels to expand.
 * @returns {Uint8Array} Expanded RGBA8 pixel buffer.
 */
export function expandRedToRgba8( src, pixelCount ) {

	const count = Math.min( pixelCount, src.byteLength );
	const out = new Uint8Array( pixelCount * 4 );
	for ( let i = 0; i < count; i ++ ) {

		const dst = i * 4;
		out[ dst ] = src[ i ];
		out[ dst + 3 ] = 255;

	}

	return out;

}

/**
 * Resolves the native GPU texture format for a Three.js Texture, including single-channel `RedFormat`.
 * @param {import('@casimir-gpu/three').Texture} texture - Source texture.
 * @returns {string} Native GPU texture format name.
 */
export function resolveTextureFormat( texture ) {

	if ( texture.colorSpace === 'srgb' ) return 'rgba8unorm-srgb';
	if ( texture.format === RED_FORMAT && texture.type === FloatType ) return 'r32float';
	if ( texture.type === FloatType ) return 'rgba32float';
	if ( texture.type === 1016 ) return texture.format === 1030 ? 'rg16float' : 'rgba16float';
	if ( texture.format === RGBFormat ) return 'rgba8unorm';
	return 'rgba8unorm';

}

/**
 * Reports whether a texture uses single-channel 8-bit `THREE.RedFormat` requiring expansion to RGBA8.
 * @param {import('@casimir-gpu/three').Texture} texture - Source texture.
 * @param {string} format - Resolved native texture format.
 * @returns {boolean} True when single-channel expansion is needed.
 */
export function needsRed8Expansion( texture, format ) {

	return texture?.format === RED_FORMAT &&
		( texture.type === undefined || texture.type === UNSIGNED_BYTE_TYPE ) &&
		( format === 'rgba8unorm' || format === 'rgba8unorm-srgb' );

}

/**
 * Builds per-layer upload descriptors for `DataArrayTexture` (`Texture2DArray`) resources.
 * @param {import('@casimir-gpu/three').Texture} texture - Source `DataArrayTexture`.
 * @param {number} width - Texture width in pixels.
 * @param {number} height - Texture height in pixels.
 * @param {number} depth - Number of array layers.
 * @param {string} format - Resolved native GPU format.
 * @param {number} bpp - Bytes per pixel of the native GPU format.
 * @returns {Array<{ mipLevel: number; arrayLayer: number; width: number; height: number; data: Uint8Array }>} Per-layer upload list.
 */
export function buildArrayTextureUploads( texture, width, height, depth, format, bpp ) {

	const raw = texture.image?.data ?? texture.image;
	const sourceBytes = raw ? bytesOf( raw ) : new Uint8Array( 0 );
	const expandRed = needsRed8Expansion( texture, format );
	const srcBpp = expandRed ? 1 : bpp;
	const srcLayerBytes = width * height * srcBpp;
	const flip = texture.flipY === true && height > 1;
	const uploads = [];
	for ( let layer = 0; layer < depth; layer ++ ) {

		const start = layer * srcLayerBytes;
		const end = Math.min( sourceBytes.byteLength, start + srcLayerBytes );
		if ( end <= start ) break;
		let slice = sourceBytes.subarray( start, end );
		if ( expandRed ) slice = expandRedToRgba8( slice, width * height );
		if ( flip ) slice = flipRows( slice, width, height, bpp );
		uploads.push( { mipLevel: 0, arrayLayer: layer, width, height, data: slice } );

	}

	return uploads;

}

/**
 * Extracts single-slice 2D upload bytes, handling single-channel `THREE.RedFormat` expansion and `flipY`.
 * @param {import('@casimir-gpu/three').Texture} texture - Source 2D texture.
 * @param {number} width - Texture width.
 * @param {number} height - Texture height.
 * @param {string} format - Resolved native GPU format.
 * @param {number} bpp - Native bytes per pixel.
 * @param {boolean} ignoreFlipY - Whether to ignore `texture.flipY`.
 * @returns {Uint8Array} Ready-to-upload pixel bytes.
 */
export function extractSingleSliceBytes( texture, width, height, format, bpp, ignoreFlipY = false ) {

	if ( needsRed8Expansion( texture, format ) ) {

		const raw = texture.image?.data ?? texture.image;
		const src = raw ? bytesOf( raw ) : new Uint8Array( 0 );
		if ( src.byteLength === 0 ) return src;
		let expanded = expandRedToRgba8( src, width * height );
		if ( ! ignoreFlipY && texture.flipY === true && height > 1 ) {

			expanded = flipRows( expanded, width, height, 4 );
			texture._casimirUploadedFlipY = true;

		} else {

			texture._casimirUploadedFlipY = false;

		}

		return expanded;

	}

	const extracted = extractTextureBytes( texture, width, height, {
		bytesPerPixel: bpp, ignoreFlipY,
	} );
	const data = extracted ?? ( texture.image?.data ?? texture.image );
	return data ? bytesOf( data ) : new Uint8Array();

}
