import { createHash } from 'node:crypto';
import fs from 'node:fs';

function finite( value, fallback = 0 ) {

	const n = Number( value ); return Number.isFinite( n ) ? n : fallback;

}

/**
		* Computes numeric luminance, channel means, non-black coverage, and a digest for pixel data.
		* @param {Parameters<typeof import('@casimir-gpu/mcp').analyzeFrame>[0]} [input] - Width, height, channel count, and bytes.
		* @returns {ReturnType<typeof import('@casimir-gpu/mcp').analyzeFrame>} Frame metrics.
		* @throws {Error} When no pixels are available.
		*/
export function analyzeFrame( input = {} ) {

	const width = Math.max( 0, Math.trunc( finite( input.width ) ) );
	const height = Math.max( 0, Math.trunc( finite( input.height ) ) );
	const channels = Math.max( 1, Math.trunc( finite( input.channels, input.pixels?.length ? input.pixels.length / Math.max( 1, width * height ) : 3 ) ) );
	const pixels = input.pixels instanceof Uint8Array || input.pixels instanceof Uint8ClampedArray
		? input.pixels : new Uint8Array( input.pixels ?? [] );
	const count = Math.min( Math.floor( pixels.length / channels ), width * height );
	if ( ! width || ! height || ! count ) throw new Error( 'capture_frame returned no numeric pixel buffer' );
	let luminance = 0; let rgb = 0; let maxLuminance = 0; let nonBlack = 0; let nanCount = 0;
	for ( let index = 0; index < count; index ++ ) {

		const offset = index * channels;
		const r = finite( pixels[ offset ] ) / 255;
		const g = finite( pixels[ offset + Math.min( 1, channels - 1 ) ] ) / 255;
		const b = finite( pixels[ offset + Math.min( 2, channels - 1 ) ] ) / 255;
		if ( ! Number.isFinite( r ) || ! Number.isFinite( g ) || ! Number.isFinite( b ) ) nanCount ++;
		const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		luminance += lum; rgb += r + g + b; maxLuminance = Math.max( maxLuminance, lum );
		if ( lum > 0.01 ) nonBlack ++;

	}

	const digest = `sha256:${createHash( 'sha256' ).update( pixels.subarray( 0, count * channels ) ).digest( 'hex' )}`;
	return {
		width, height, channels, pixelCount: count,
		luminance: luminance / count, meanRGB: rgb / ( count * 3 ),
		maxLuminance, nonBlackPixels: nonBlack, nanCount, digest,
	};

}

/**
		* Returns an in-page function source that captures the current numeric frame.
		* @returns {string} Function expression for browser evaluation.
		*/
export function captureInPageExpression() {

	return `() => {
		const state = globalThis.__sampleState || globalThis.__casimirDirectorStage || {};
		if (typeof state.captureFrame === 'function') return state.captureFrame();
		if (typeof state.capturePreview === 'function') return state.capturePreview();
		const renderer = state.renderer || state.stage?.renderer || globalThis.__casimirRenderer;
		const device = renderer?.device || globalThis.__casimirDevice;
		if (device?.dumpFrame) {
		const frame = device.dumpFrame();
		return { width: frame.width, height: frame.height, channels: frame.channels || 4, pixels: Array.from(frame.pixels) };
		}
		throw new Error('Page does not expose captureFrame() or a dumpFrame-capable device');
		}`;

}

/**
		* Reads an uncompressed 24-bit or 32-bit BMP and computes frame metrics.
		* @param {string} filePath - BMP file path.
		* @returns {ReturnType<typeof import('@casimir-gpu/mcp').readBmpNumericBuffer>} Frame metrics and file metadata.
		* @throws {Error} When the header, encoding, or pixel data is invalid.
		*/
export function readBmpNumericBuffer( filePath ) {

	const file = fs.readFileSync( filePath );
	if ( file.length < 54 || file.toString( 'ascii', 0, 2 ) !== 'BM' ) {

		throw new Error( 'dump_frame returned an invalid BMP header' );

	}

	const offset = file.readUInt32LE( 10 );
	const signedWidth = file.readInt32LE( 18 );
	const signedHeight = file.readInt32LE( 22 );
	const width = Math.abs( signedWidth );
	const height = Math.abs( signedHeight );
	const bitsPerPixel = file.readUInt16LE( 28 );
	const compression = file.readUInt32LE( 30 );
	if ( ! width || ! height || ! ( bitsPerPixel === 24 || bitsPerPixel === 32 ) ||
		compression !== 0 ) {

		throw new Error( `Unsupported BMP encoding: ${width}x${height} ${bitsPerPixel}bpp` );

	}

	const bytesPerPixel = bitsPerPixel / 8;
	const stride = Math.ceil( ( width * bitsPerPixel ) / 32 ) * 4;
	if ( offset + stride * height > file.length ) {

		throw new Error( 'BMP pixel data is truncated' );

	}

	const pixels = new Uint8Array( width * height * 3 );
	for ( let y = 0; y < height; y ++ ) {

		const sourceRow = offset + ( signedHeight > 0 ? height - 1 - y : y ) * stride;
		let target = y * width * 3;
		for ( let x = 0; x < width; x ++ ) {

			const source = sourceRow + x * bytesPerPixel;
			pixels[ target ++ ] = file[ source + 2 ];
			pixels[ target ++ ] = file[ source + 1 ];
			pixels[ target ++ ] = file[ source ];

		}

	}

	return {
		...analyzeFrame( { width, height, channels: 3, pixels } ),
		filePath,
		fileSizeBytes: file.length,
		bitsPerPixel,
	};

}
