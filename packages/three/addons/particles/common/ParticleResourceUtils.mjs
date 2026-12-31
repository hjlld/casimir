import { GpuTextureFormat, TextureUsage } from '@casimir-gpu/gpu';
import { DataTexture } from '../../../src/upstream/textures/DataTexture.mjs';
import { ClampToEdgeWrapping, LinearFilter, RGBAFormat, UnsignedByteType } from '../../../src/upstream/constants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../../fluid/common/FluidResourceUtils.mjs';

export { retireGpuResource, safeDescriptorIndex };

/**
 * Resolves a bindless SRV descriptor index from either a native `TextureResource`
 * or a Three.js `Texture` / `DataTexture` without taking ownership.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice | null} device - Native GPU device.
 * @param {import('../../../index.d.ts').NativeRenderer | null} renderer - Optional NativeRenderer.
 * @param {import('../../../index.d.ts').Texture | import('@casimir-gpu/gpu').TextureResource | null | undefined} tex - Input texture.
 * @returns {number} Bindless SRV index or 0.
 */
export function resolveParticleTextureSrv( device, renderer, tex ) {

	if ( ! tex ) return 0;
	if ( tex.handle ) return safeDescriptorIndex( device, tex, 'srv' );
	const ensured = renderer?.cache?.ensureTexture?.( tex ) ?? renderer?._resourceCache?.ensureTexture?.( tex );
	if ( ensured?.handle ) return safeDescriptorIndex( device, ensured, 'srv' );
	const idx = renderer?._textureIndex?.( tex ) ?? tex.bindlessSrvIndex ?? 0;
	if ( Number( idx ) > 0 ) return Number( idx );
	return 0;

}

function clamp01( v ) {

	return v < 0 ? 0 : ( v > 1 ? 1 : v );

}

function hash2d( ix, iy, seed ) {

	let n = ( Math.imul( ix, 374761393 ) + Math.imul( iy, 668265263 ) + Math.imul( seed, 1442695041 ) ) | 0;
	n = ( n ^ ( n >>> 13 ) ) | 0;
	n = Math.imul( n, 1274126177 ) | 0;
	return ( ( n ^ ( n >>> 16 ) ) >>> 0 ) / 4294967295;

}

function valueNoise2d( x, y, period, seed ) {

	const fx = Math.floor( x );
	const fy = Math.floor( y );
	const tx = x - fx;
	const ty = y - fy;
	const sx = tx * tx * ( 3 - 2 * tx );
	const sy = ty * ty * ( 3 - 2 * ty );
	const x0 = ( ( fx % period ) + period ) % period;
	const y0 = ( ( fy % period ) + period ) % period;
	const x1 = ( x0 + 1 ) % period;
	const y1 = ( y0 + 1 ) % period;
	const a = hash2d( x0, y0, seed );
	const b = hash2d( x1, y0, seed );
	const c = hash2d( x0, y1, seed );
	const d = hash2d( x1, y1, seed );
	return ( a + ( b - a ) * sx ) + ( ( c + ( d - c ) * sx ) - ( a + ( b - a ) * sx ) ) * sy;

}

function fbm2d( u, v, baseFreq, octaves, seed ) {

	let sum = 0;
	let amp = 0.5;
	let freq = baseFreq;
	let norm = 0;
	for ( let o = 0; o < octaves; o ++ ) {

		sum += valueNoise2d( u * freq, v * freq, freq, seed + o * 17 ) * amp;
		norm += amp;
		amp *= 0.5;
		freq *= 2;

	}

	return norm > 0 ? sum / norm : 0;

}

function worleyCellular2d( u, v, cells, seed ) {

	const px = u * cells;
	const py = v * cells;
	const ix = Math.floor( px );
	const iy = Math.floor( py );
	let minD2 = 10.0;
	for ( let dy = - 1; dy <= 1; dy ++ ) {

		for ( let dx = - 1; dx <= 1; dx ++ ) {

			const cx = ( ( ix + dx ) % cells + cells ) % cells;
			const cy = ( ( iy + dy ) % cells + cells ) % cells;
			const ox = hash2d( cx, cy, seed ) * 0.85 + 0.075;
			const oy = hash2d( cx, cy, seed + 97 ) * 0.85 + 0.075;
			const ddx = ( ix + dx + ox ) - px;
			const ddy = ( iy + dy + oy ) - py;
			const d2 = ddx * ddx + ddy * ddy;
			if ( d2 < minD2 ) minD2 = d2;

		}

	}

	return Math.sqrt( minD2 );

}

/**
 * Generates a procedural soft wispy puff sprite (`RGBA8_UNORM`: RGB=albedo density, A=soft cloud alpha).
 * @param {number} [size=128] - Square texture width/height.
 * @returns {Uint8Array} Packed RGBA8 bytes.
 */
export function generateProceduralSoftSpriteBytes( size = 128 ) {

	const s = Math.max( 16, Math.min( 512, Math.trunc( Number( size ) || 128 ) ) );
	const out = new Uint8Array( s * s * 4 );
	for ( let y = 0; y < s; y ++ ) {

		const ny = ( ( y + 0.5 ) / s ) * 2 - 1;
		for ( let x = 0; x < s; x ++ ) {

			const nx = ( ( x + 0.5 ) / s ) * 2 - 1;
			const r = Math.hypot( nx, ny );
			const radial = clamp01( 1 - r );
			const wisp = fbm2d( ( x + 0.5 ) / s, ( y + 0.5 ) / s, 4, 4, 31 );
			const core = Math.pow( radial, 1.45 );
			const edgeMask = clamp01( ( radial - 0.04 ) / 0.96 );
			const alpha = clamp01( core * ( 0.62 + 0.68 * wisp ) * Math.pow( edgeMask, 0.75 ) );
			const lum = clamp01( 0.84 + 0.16 * wisp );
			const idx = ( y * s + x ) * 4;
			const c = Math.round( lum * 255 );
			out[ idx + 0 ] = c;
			out[ idx + 1 ] = c;
			out[ idx + 2 ] = c;
			out[ idx + 3 ] = Math.round( alpha * 255 );

		}

	}

	return out;

}

/**
 * Generates a procedural 4x4 (16-frame) animated breaking water-splash & cellular breakup Flipbook (`RGBA8_UNORM`).
 * Channel packing designed for `GpuParticlePass` Alpha Erosion + UV Flow Distortion:
 * - `R`: Expanding jagged splash-sheet & lacy filament silhouette mask
 * - `G`: High-frequency cellular droplet breakup & erosion mask
 * - `B`: Encoded 2D curl flow X (`0.5` = zero)
 * - `A`: Encoded 2D curl flow Y (`0.5` = zero)
 * @param {number} [gridSize=4] - Flipbook rows & columns (`4` -> 16 frames).
 * @param {number} [cellSize=64] - Per-frame resolution (`64` -> `256x256` atlas).
 * @returns {{ data: Uint8Array, width: number, height: number, cols: number, rows: number }} Packed atlas payload.
 */
export function generateProceduralSplashFlipbookBytes( gridSize = 4, cellSize = 64 ) {

	const grid = Math.max( 2, Math.min( 8, Math.trunc( Number( gridSize ) || 4 ) ) );
	const cell = Math.max( 32, Math.min( 128, Math.trunc( Number( cellSize ) || 64 ) ) );
	const width = grid * cell;
	const height = grid * cell;
	const data = new Uint8Array( width * height * 4 );
	const totalFrames = grid * grid;

	for ( let f = 0; f < totalFrames; f ++ ) {

		const t = totalFrames > 1 ? f / ( totalFrames - 1 ) : 0;
		const fx = f % grid;
		const fy = Math.floor( f / grid );
		const baseX = fx * cell;
		const baseY = fy * cell;
		const expand = 0.58 + 0.42 * Math.pow( t, 0.7 );

		for ( let ly = 0; ly < cell; ly ++ ) {

			const v = ( ly + 0.5 ) / cell;
			const ny = ( v * 2 - 1 ) / expand;
			for ( let lx = 0; lx < cell; lx ++ ) {

				const u = ( lx + 0.5 ) / cell;
				const nx = ( u * 2 - 1 ) / expand;
				const r = Math.hypot( nx, ny );
				const ang = Math.atan2( ny, nx );

				// Radial splash fingers + organic domain-warped filaments (no circular cotton balls!)
				const fingerNoise = fbm2d( ( ang / ( Math.PI * 2 ) + 0.5 ) % 1, t * 0.65 + 0.13, 6, 3, 53 );
				const warpX = ( fbm2d( u + t * 0.28, v - t * 0.15, 4, 3, 71 ) - 0.5 ) * 0.35;
				const warpY = ( fbm2d( u - t * 0.19, v + t * 0.32, 4, 3, 89 ) - 0.5 ) * 0.35;
				const warpedR = Math.hypot( nx + warpX, ny + warpY );

				const edgeDist = 0.88 - warpedR + ( fingerNoise - 0.5 ) * ( 0.48 + 0.28 * t );
				const radialSoft = clamp01( 1.0 - Math.hypot( u * 2 - 1, v * 2 - 1 ) );
				const outerMask = Math.pow( clamp01( edgeDist * 1.45 ) * Math.pow( radialSoft, 1.35 ), 1.25 );

				// Wispy turbulence + cellular holes break the spray into soft irregular mist tendrils (zero polka-dot circles!)
				const wispLo = fbm2d( ( u + warpX * 0.5 + 2 ) % 1, ( v + warpY * 0.5 + 2 ) % 1, 5, 4, 131 );
				const wispHi = fbm2d( ( u * 1.6 - t * 0.15 + 4 ) % 1, ( v * 1.6 + t * 0.2 + 4 ) % 1, 9, 3, 173 );
				const cellHi = worleyCellular2d( ( u * 1.4 - t * 0.12 + 4 ) % 1, ( v * 1.4 + t * 0.18 + 4 ) % 1, 7, 199 );
				const lacyWeb = clamp01( ( wispLo * 0.65 + wispHi * 0.35 ) * ( 0.55 + 0.55 * cellHi ) );
				const fineBeads = clamp01( wispHi * 1.25 - 0.22 );

				const sheetShape = clamp01( outerMask * ( ( 1.0 - 0.45 * t ) * lacyWeb + ( 0.28 + 0.52 * t ) * fineBeads ) * 1.35 );
				const breakupMask = clamp01( wispLo * 0.52 + wispHi * 0.38 + cellHi * 0.22 );

				// Divergence-free-ish radial + curl UV flow vector packed in B/A
				const invR = r > 1e-4 ? ( 1.0 / r ) : 0.0;
				const flowX = clamp01( 0.5 + ( nx * invR * 0.28 + warpX * 0.85 ) * 0.5 );
				const flowY = clamp01( 0.5 + ( ny * invR * 0.28 + warpY * 0.85 ) * 0.5 );

				const idx = ( ( baseY + ly ) * width + ( baseX + lx ) ) * 4;
				data[ idx + 0 ] = Math.round( sheetShape * 255 );
				data[ idx + 1 ] = Math.round( breakupMask * 255 );
				data[ idx + 2 ] = Math.round( flowX * 255 );
				data[ idx + 3 ] = Math.round( flowY * 255 );

			}

		}

	}

	return { data, width, height, cols: grid, rows: grid };

}

/**
 * Generates a procedural 4x4 (16-frame) evolving EmberGen/Niagara-compatible Six-Way Smoke Flipbook pair (`RGBA8_UNORM`).
 * - `positive`: R = +X, G = -X, B = +Y, A = Organic billowy alpha silhouette
 * - `negative`: R = -Y, G = +Z, B = -Z (back transmittance), A = Cellular erosion & core mask
 * @param {number} [gridSize=4] - Flipbook grid dimension (`4` -> 16 frames).
 * @param {number} [cellSize=64] - Per-frame pixel size (`64` -> `256x256`).
 * @returns {{ positive: Uint8Array, negative: Uint8Array, width: number, height: number, cols: number, rows: number }} Packed Six-Way flipbook pair.
 */
export function generateProceduralSixWaySmokeFlipbookBytes( gridSize = 4, cellSize = 64 ) {

	const grid = Math.max( 2, Math.min( 8, Math.trunc( Number( gridSize ) || 4 ) ) );
	const cell = Math.max( 32, Math.min( 128, Math.trunc( Number( cellSize ) || 64 ) ) );
	const width = grid * cell;
	const height = grid * cell;
	const positive = new Uint8Array( width * height * 4 );
	const negative = new Uint8Array( width * height * 4 );
	const hField = new Float32Array( cell * cell );
	const totalFrames = grid * grid;

	for ( let f = 0; f < totalFrames; f ++ ) {

		const t = totalFrames > 1 ? f / ( totalFrames - 1 ) : 0;
		const fx = f % grid;
		const fy = Math.floor( f / grid );
		const baseX = fx * cell;
		const baseY = fy * cell;

		for ( let ly = 0; ly < cell; ly ++ ) {

			const v = ( ly + 0.5 ) / cell;
			const ny = v * 2 - 1;
			for ( let lx = 0; lx < cell; lx ++ ) {

				const u = ( lx + 0.5 ) / cell;
				const nx = u * 2 - 1;
				const wx = ( fbm2d( ( u + t * 0.22 + 2 ) % 1, ( v - t * 0.14 + 2 ) % 1, 4, 3, 223 ) - 0.5 ) * 0.28;
				const wy = ( fbm2d( ( u - t * 0.17 + 2 ) % 1, ( v + t * 0.25 + 2 ) % 1, 4, 3, 251 ) - 0.5 ) * 0.28;
				const r2 = ( nx + wx ) * ( nx + wx ) + ( ny + wy ) * ( ny + wy );
				const sphere = r2 < 0.96 ? Math.sqrt( Math.max( 0, 0.96 - r2 ) ) : 0;
				const billow = fbm2d( ( u + t * 0.12 + 2 ) % 1, ( v - t * 0.18 + 2 ) % 1, 4, 4, 107 );
				const crinkle = fbm2d( ( u - t * 0.08 + 2 ) % 1, ( v + t * 0.14 + 2 ) % 1, 8, 3, 211 );
				const borderClamp = clamp01( ( 0.98 - Math.hypot( nx, ny ) ) * 4.5 );
				hField[ ly * cell + lx ] = clamp01( sphere * ( 0.42 + 0.72 * billow + 0.26 * crinkle ) * borderClamp );

			}

		}

		const sampleH = ( x, y ) => {

			const cx = x < 0 ? 0 : ( x >= cell ? cell - 1 : x );
			const cy = y < 0 ? 0 : ( y >= cell ? cell - 1 : y );
			return hField[ cy * cell + cx ];

		};

		for ( let ly = 0; ly < cell; ly ++ ) {

			const ny = ( ( ly + 0.5 ) / cell ) * 2 - 1;
			for ( let lx = 0; lx < cell; lx ++ ) {

				const nx = ( ( lx + 0.5 ) / cell ) * 2 - 1;
				const h = hField[ ly * cell + lx ];
				const dx = ( sampleH( lx + 2, ly ) - sampleH( lx - 2, ly ) ) * 3.1;
				const dy = ( sampleH( lx, ly - 2 ) - sampleH( lx, ly + 2 ) ) * 3.1;
				const nz = Math.sqrt( Math.max( 0.08, 1 - clamp01( nx * nx + ny * ny ) ) );
				const invLen = 1 / Math.hypot( - dx + nx * 0.55, - dy - ny * 0.55, nz );
				const sx = ( - dx + nx * 0.55 ) * invLen;
				const sy = ( - dy - ny * 0.55 ) * invLen;
				const sz = nz * invLen;

				const rPlusX = clamp01( Math.max( 0, sx ) * 0.92 + 0.08 * h );
				const rMinusX = clamp01( Math.max( 0, - sx ) * 0.92 + 0.08 * h );
				const rPlusY = clamp01( Math.max( 0, sy ) * 0.92 + 0.08 * h );
				const rMinusY = clamp01( Math.max( 0, - sy ) * 0.92 + 0.08 * h );
				const rFrontZ = clamp01( Math.max( 0, sz ) * 0.82 + 0.18 * h );
				const rBackZ = clamp01( Math.pow( 1 - h, 1.35 ) * ( h > 0.02 ? 0.95 : 0 ) + 0.1 * h );
				const alpha = clamp01( Math.pow( h, 0.78 ) * 1.52 );
				const breakup = clamp01( 0.35 * h + 0.65 * fbm2d( ( lx + 0.5 ) / cell, ( ly + 0.5 ) / cell, 6, 3, 277 ) );

				const idx = ( ( baseY + ly ) * width + ( baseX + lx ) ) * 4;
				positive[ idx + 0 ] = Math.round( rPlusX * 255 );
				positive[ idx + 1 ] = Math.round( rMinusX * 255 );
				positive[ idx + 2 ] = Math.round( rPlusY * 255 );
				positive[ idx + 3 ] = Math.round( alpha * 255 );

				negative[ idx + 0 ] = Math.round( rMinusY * 255 );
				negative[ idx + 1 ] = Math.round( rFrontZ * 255 );
				negative[ idx + 2 ] = Math.round( rBackZ * 255 );
				negative[ idx + 3 ] = Math.round( breakup * 255 );

			}

		}

	}

	return { positive, negative, width, height, cols: grid, rows: grid };

}

/**
 * Generates a single-frame procedural Six-Way Lightmap texture pair (`RGBA8_UNORM`).
 * Preserved for backwards compatibility with V1 callers.
 * @param {number} [size=128] - Square texture width/height.
 * @returns {{ positive: Uint8Array, negative: Uint8Array, size: number }} Six-way byte buffers.
 */
export function generateProceduralSixWaySmokeBytes( size = 128 ) {

	const s = Math.max( 16, Math.min( 512, Math.trunc( Number( size ) || 128 ) ) );
	const positive = new Uint8Array( s * s * 4 );
	const negative = new Uint8Array( s * s * 4 );
	const heightField = new Float32Array( s * s );

	for ( let y = 0; y < s; y ++ ) {

		const ny = ( ( y + 0.5 ) / s ) * 2 - 1;
		for ( let x = 0; x < s; x ++ ) {

			const nx = ( ( x + 0.5 ) / s ) * 2 - 1;
			const r2 = nx * nx + ny * ny;
			const sphere = r2 < 1 ? Math.sqrt( 1 - r2 ) : 0;
			const billow = fbm2d( ( x + 0.5 ) / s, ( y + 0.5 ) / s, 4, 4, 107 );
			const detail = fbm2d( ( x + 0.5 ) / s + 0.17, ( y + 0.5 ) / s + 0.31, 8, 3, 211 );
			const lobe = clamp01( sphere * ( 0.58 + 0.55 * billow + 0.18 * detail ) );
			heightField[ y * s + x ] = lobe;

		}

	}

	const sampleH = ( x, y ) => {

		const cx = x < 0 ? 0 : ( x >= s ? s - 1 : x );
		const cy = y < 0 ? 0 : ( y >= s ? s - 1 : y );
		return heightField[ cy * s + cx ];

	};

	for ( let y = 0; y < s; y ++ ) {

		const ny = ( ( y + 0.5 ) / s ) * 2 - 1;
		for ( let x = 0; x < s; x ++ ) {

			const nx = ( ( x + 0.5 ) / s ) * 2 - 1;
			const h = heightField[ y * s + x ];
			const dx = ( sampleH( x + 2, y ) - sampleH( x - 2, y ) ) * 2.4;
			const dy = ( sampleH( x, y - 2 ) - sampleH( x, y + 2 ) ) * 2.4;
			const nz = Math.sqrt( Math.max( 0.08, 1 - clamp01( nx * nx + ny * ny ) ) );
			const invLen = 1 / Math.hypot( - dx + nx * 0.65, - dy - ny * 0.65, nz );
			const sx = ( - dx + nx * 0.65 ) * invLen;
			const sy = ( - dy - ny * 0.65 ) * invLen;
			const sz = nz * invLen;

			const rPlusX = clamp01( Math.max( 0, sx ) * 0.85 + 0.15 * h );
			const rMinusX = clamp01( Math.max( 0, - sx ) * 0.85 + 0.15 * h );
			const rPlusY = clamp01( Math.max( 0, sy ) * 0.85 + 0.15 * h );
			const rMinusY = clamp01( Math.max( 0, - sy ) * 0.85 + 0.15 * h );
			const rFrontZ = clamp01( Math.max( 0, sz ) * 0.78 + 0.22 * h );
			const rBackZ = clamp01( Math.pow( 1 - h, 1.35 ) * ( h > 0.02 ? 0.92 : 0 ) + 0.12 * h );
			const alpha = clamp01( Math.pow( h, 0.82 ) * 1.48 );
			const emissiveMask = clamp01( Math.pow( Math.max( 0, h - 0.25 ) / 0.75, 1.6 ) );

			const idx = ( y * s + x ) * 4;
			positive[ idx + 0 ] = Math.round( rPlusX * 255 );
			positive[ idx + 1 ] = Math.round( rMinusX * 255 );
			positive[ idx + 2 ] = Math.round( rPlusY * 255 );
			positive[ idx + 3 ] = Math.round( alpha * 255 );

			negative[ idx + 0 ] = Math.round( rMinusY * 255 );
			negative[ idx + 1 ] = Math.round( rFrontZ * 255 );
			negative[ idx + 2 ] = Math.round( rBackZ * 255 );
			negative[ idx + 3 ] = Math.round( emissiveMask * 255 );

		}

	}

	return { positive, negative, size: s };

}

/**
 * Builds a 2-row (`width x 2`) RGBA8 `DataTexture` LUT for hot-swappable over-life curves:
 * - Row 0 (`v = 0.25`): `rgb = color multiplier`, `a = opacity multiplier`
 * - Row 1 (`v = 0.75`): `r = size multiplier (0..4 mapped to 0..1)`, `g = emissive multiplier (0..4)`, `b = additiveWeight (0..1)`, `a = 1`
 * @param {Array<import('./ParticleResourceUtils.d.ts').ParticleCurveStop>} [stops] - Ordered normalized `[0..1]` curve stops.
 * @param {number} [width=128] - Horizontal sample resolution.
 * @returns {DataTexture} Reusable Three.js DataTexture.
 */
export function createParticleCurveLut( stops = null, width = 128 ) {

	const w = Math.max( 16, Math.min( 512, Math.trunc( Number( width ) || 128 ) ) );
	const sorted = Array.isArray( stops ) && stops.length > 0
		? stops.slice().sort( ( a, b ) => Number( a.t ?? 0 ) - Number( b.t ?? 0 ) )
		: [
			{ t: 0.0, color: [ 1, 1, 1 ], opacity: 0.0, size: 0.45, emissive: 1.0, additiveWeight: 0.0 },
			{ t: 0.15, color: [ 1, 1, 1 ], opacity: 1.0, size: 0.9, emissive: 1.0, additiveWeight: 0.0 },
			{ t: 0.75, color: [ 0.92, 0.94, 0.97 ], opacity: 0.7, size: 1.25, emissive: 0.65, additiveWeight: 0.0 },
			{ t: 1.0, color: [ 0.8, 0.85, 0.9 ], opacity: 0.0, size: 1.6, emissive: 0.0, additiveWeight: 0.0 },
		];

	const data = new Uint8Array( w * 2 * 4 );
	const sampleStop = ( t ) => {

		if ( t <= Number( sorted[ 0 ].t ?? 0 ) ) return sorted[ 0 ];
		const last = sorted[ sorted.length - 1 ];
		if ( t >= Number( last.t ?? 1 ) ) return last;
		for ( let i = 0; i < sorted.length - 1; i ++ ) {

			const a = sorted[ i ];
			const b = sorted[ i + 1 ];
			const ta = Number( a.t ?? 0 );
			const tb = Number( b.t ?? 1 );
			if ( t >= ta && t <= tb ) {

				const f = tb > ta ? ( t - ta ) / ( tb - ta ) : 0;
				const ac = a.color || [ 1, 1, 1 ];
				const bc = b.color || [ 1, 1, 1 ];
				return {
					color: [
						ac[ 0 ] + ( bc[ 0 ] - ac[ 0 ] ) * f,
						ac[ 1 ] + ( bc[ 1 ] - ac[ 1 ] ) * f,
						ac[ 2 ] + ( bc[ 2 ] - ac[ 2 ] ) * f,
					],
					opacity: Number( a.opacity ?? 1 ) + ( Number( b.opacity ?? 1 ) - Number( a.opacity ?? 1 ) ) * f,
					size: Number( a.size ?? 1 ) + ( Number( b.size ?? 1 ) - Number( a.size ?? 1 ) ) * f,
					emissive: Number( a.emissive ?? 1 ) + ( Number( b.emissive ?? 1 ) - Number( a.emissive ?? 1 ) ) * f,
					additiveWeight: Number( a.additiveWeight ?? 0 ) + ( Number( b.additiveWeight ?? 0 ) - Number( a.additiveWeight ?? 0 ) ) * f,
				};

			}

		}

		return last;

	};

	for ( let x = 0; x < w; x ++ ) {

		const t = w > 1 ? x / ( w - 1 ) : 0;
		const s = sampleStop( t );
		const col = s.color || [ 1, 1, 1 ];
		const i0 = x * 4;
		data[ i0 + 0 ] = Math.round( clamp01( col[ 0 ] ) * 255 );
		data[ i0 + 1 ] = Math.round( clamp01( col[ 1 ] ) * 255 );
		data[ i0 + 2 ] = Math.round( clamp01( col[ 2 ] ) * 255 );
		data[ i0 + 3 ] = Math.round( clamp01( s.opacity ?? 1 ) * 255 );

		const i1 = ( w + x ) * 4;
		data[ i1 + 0 ] = Math.round( clamp01( ( Number( s.size ?? 1 ) ) * 0.25 ) * 255 );
		data[ i1 + 1 ] = Math.round( clamp01( ( Number( s.emissive ?? 1 ) ) * 0.25 ) * 255 );
		data[ i1 + 2 ] = Math.round( clamp01( s.additiveWeight ?? 0 ) * 255 );
		data[ i1 + 3 ] = 255;

	}

	const tex = new DataTexture( data, w, 2, RGBAFormat, UnsignedByteType );
	tex.wrapS = ClampToEdgeWrapping;
	tex.wrapT = ClampToEdgeWrapping;
	tex.minFilter = LinearFilter;
	tex.magFilter = LinearFilter;
	tex.generateMipmaps = false;
	tex.needsUpdate = true;
	return tex;

}

/**
 * Helper creating a native RGBA8 2D GPU texture from raw bytes.
 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
 * @param {number} width - Texture width.
 * @param {number} height - Texture height.
 * @param {Uint8Array} bytes - RGBA8 pixel payload.
 * @param {string} label - Diagnostic GPU label.
 * @returns {import('@casimir-gpu/gpu').TextureResource | null} Created texture resource.
 */
export function createNativeRgba8Texture( device, width, height, bytes, label ) {

	if ( ! device?.isNative ) return null;
	const tex = device.createTexture( {
		width,
		height,
		format: GpuTextureFormat.RGBA8_UNORM,
		usage: TextureUsage.SAMPLED | TextureUsage.COPY_DST,
		bindless: true,
		label,
	} );
	if ( tex?.handle ) {

		device.writeTexture( tex, { mipLevel: 0, width, height, bytesPerRow: width * 4 }, bytes );

	}

	return tex;

}
