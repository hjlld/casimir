/**
		* Default recording frame rate.
		* @type {number}
		*/
export const DEFAULT_FPS = 60;
/**
		* Default number of frames rendered before recording.
		* @type {number}
		*/
export const DEFAULT_WARMUP_FRAMES = 12;
/**
		* Default recording codec.
		* @type {string}
		*/
export const DEFAULT_CODEC = 'hevc-10bit';
/**
		* Maximum audio tracks accepted by one export.
		* @type {number}
		*/
export const MAX_AUDIO_TRACKS = 8;
/**
		* Maximum native-operation wait in milliseconds.
		* @type {number}
		*/
export const MAX_WAIT_MS = 30000;
const CODECS = new Map( [
	[ 'h264', 'h264' ], [ 'hevc', 'hevc' ],
	[ 'hevc10', 'hevc-10bit' ], [ 'hevc-10bit', 'hevc-10bit' ],
	[ 'hdr10', 'hevc-10bit' ],
] );

/**
		* Returns a monotonic timestamp in milliseconds.
		* @returns {number} Current high-resolution time.
		*/
export function nowMs() {

	return globalThis.performance?.now?.() ??
		Number( globalThis.process?.hrtime?.bigint?.() / 1000000n );

}

/**
		* Waits for a duration.
		* @param {number} milliseconds - Delay in milliseconds.
		* @returns {Promise<void>} Promise resolved after the delay.
		*/
export function delay( milliseconds ) {

	return new Promise( ( resolve ) => setTimeout( resolve, milliseconds ) );

}


export function positiveInteger( value, fallback, label ) {

	const number = Number( value ?? fallback );
	if ( ! Number.isSafeInteger( number ) || number <= 0 ) {

		throw new TypeError( `${label} must be a positive integer` );

	}

	return number;

}


export function nonNegativeInteger( value, fallback, label ) {

	const number = Number( value ?? fallback );
	if ( ! Number.isSafeInteger( number ) || number < 0 ) {

		throw new TypeError( `${label} must be a non-negative integer` );

	}

	return number;

}


export function positiveNumber( value, fallback, label ) {

	const number = Number( value ?? fallback );
	if ( ! Number.isFinite( number ) || number <= 0 ) {

		throw new TypeError( `${label} must be a positive finite number` );

	}

	return number;

}

/**
		* Resolves a supported recording codec.
		* @param {string} [value] - Requested codec name.
		* @returns {string} Canonical codec name.
		* @throws {TypeError} When the codec is unsupported.
		*/
export function normalizeCodec( value ) {

	const codec = CODECS.get( String( value ?? DEFAULT_CODEC ).toLowerCase() );
	if ( ! codec ) throw new TypeError( `Unsupported codec: ${value}` );
	return codec;

}

function checkedAssetUri( value, label, extensions ) {

	const uri = String( value ?? '' );
	if ( ! uri.startsWith( 'casimir-asset://' ) || uri.includes( '\0' ) ||
		uri.includes( '\\' ) ) {

		throw new TypeError( `${label} must be an authorized casimir-asset:// URI` );

	}

	const remainder = uri.slice( 'casimir-asset://'.length );
	const slash = remainder.indexOf( '/' );
	const rawPath = slash < 0 ? '' : remainder.slice( slash );
	if ( ! rawPath || /[?#]/.test( remainder ) ) {

		throw new TypeError( `${label} must name one mounted asset without a query` );

	}

	let rawSegments;
	try {

		rawSegments = rawPath.split( '/' ).map( ( part ) => decodeURIComponent( part ) );

	} catch {

		throw new TypeError( `${label} contains invalid URI encoding` );

	}

	if ( rawSegments.some( ( part ) => part === '..' || part === '.' ) ) {

		throw new TypeError( `${label} must not traverse outside its mount` );

	}

	let parsed;
	try {

		parsed = new URL( uri );

	} catch {

		throw new TypeError( `${label} is not a valid asset URI` );

	}

	if ( ! parsed.hostname || parsed.search || parsed.hash ) {

		throw new TypeError( `${label} must name one mounted asset without a query` );

	}

	if ( ! new RegExp( `\\.(?:${extensions.join( '|' )})$`, 'i' ).test( parsed.pathname ) ) {

		throw new TypeError( `${label} must end in .${extensions.join( '|.' )}` );

	}

	return uri;

}

/**
		* Validates and normalizes a recording destination URI.
		* @param {string} value - Destination URI.
		* @returns {string} Authorized URI.
		* @throws {TypeError} When the URI is missing or unauthorized.
		*/
export function normalizeOutputUri( value ) {

	return checkedAssetUri( value, 'outputPath', [ 'mp4', 'mkv' ] );

}

/**
		* Normalizes recorder audio-track descriptions.
		* @param {Parameters<typeof import('@casimir-gpu/three/addons/exporters/OfflineExportValidation').normalizeAudioTracks>[0]} [value] - Audio track inputs.
		* @returns {ReturnType<typeof import('@casimir-gpu/three/addons/exporters/OfflineExportValidation').normalizeAudioTracks>} Validated track descriptions.
		* @throws {TypeError} When a track is malformed.
		*/
export function normalizeAudioTracks( value ) {

	if ( value == null ) return Object.freeze( [] );
	if ( ! Array.isArray( value ) || value.length > MAX_AUDIO_TRACKS ) {

		throw new TypeError( `audioTracks must be an array of at most ${
			MAX_AUDIO_TRACKS} tracks` );

	}

	return Object.freeze( value.map( ( track, index ) => {

		if ( ! track || typeof track !== 'object' ) {

			throw new TypeError( `audioTracks[${index}] must be an object` );

		}

		const assetUri = checkedAssetUri(
			track.assetUri ?? track.uri, `audioTracks[${index}].uri`, [ 'wav', 'mp3' ],
		);
		const startSec = Number( track.startSec ?? 0 );
		const volume = Number( track.volume ?? 1 );
		if ( ! Number.isFinite( startSec ) || startSec < 0 ) {

			throw new TypeError( `audioTracks[${index}].startSec must be non-negative` );

		}

		if ( ! Number.isFinite( volume ) || volume < 0 || volume > 4 ) {

			throw new TypeError( `audioTracks[${index}].volume must be in [0, 4]` );

		}

		return Object.freeze( {
			assetUri, startSec, volume, loop: track.loop === true,
		} );

	} ) );

}


export function emptyStats() {

	return Object.freeze( {
		backend: 'unavailable', zeroCopyInput: false, cpuPixelReadback: false,
		encodedFrames: 0, droppedFrames: 0, audioTrackCount: 0,
		avgEncodeMs: 0, codec: '', hdr10Bit: false,
	} );

}

/**
		* Copies the projection matrices needed for deterministic recording.
		* @param {Parameters<typeof import('@casimir-gpu/three/addons/exporters/OfflineExportValidation').copyProjection>[0]} camera - Source camera.
		* @returns {ReturnType<typeof import('@casimir-gpu/three/addons/exporters/OfflineExportValidation').copyProjection>} Projection snapshot.
		*/
export function copyProjection( camera ) {

	const elements = camera?.projectionMatrix?.elements;
	if ( ! elements || typeof elements.length !== 'number' ) return null;
	return Array.from( elements, ( value ) => Number( value ) );

}


export function pumpDevice( device ) {

	try {

		device?.pumpFrame?.();

	} catch {
		// A later poll of framesExecuted/getLastError reports the real failure.
	}

}


export function framesExecuted( device ) {

	const value = Number( device?.getAdapterInfo?.()?.framesExecuted );
	if ( ! Number.isFinite( value ) ) {

		throw new Error( 'Native adapter info does not expose framesExecuted' );

	}

	return value;

}


export async function waitForNativeFrame( device, previous, label,
	timeoutMs = MAX_WAIT_MS ) {

	const deadline = nowMs() + timeoutMs;
	await delay( 16 );
	while ( nowMs() < deadline ) {

		const executed = Number( device?.getAdapterInfo?.()?.framesExecuted );
		if ( Number.isFinite( executed ) && executed > previous ) return executed;
		await delay( 1 );

	}

	throw new Error( `${label} did not advance the native GPU frame sequence` );

}


export function gpuErrorSequence( device ) {

	return Number( device?.getLastError?.()?.seq ) || 0;

}


export function throwOnNewGpuError( device, previousSequence, label ) {

	const error = device?.getLastError?.() ?? {};
	if ( Number( error.seq || 0 ) > Number( previousSequence || 0 ) ) {

		throw Object.assign( new Error( `${label}: ${error.message || error.code ||
		`GPU error sequence ${error.seq}`}` ), { fatal: true } );

	}

	return error;

}


export async function pollExporter( exporter, check, label, timeoutMs = MAX_WAIT_MS ) {

	const deadline = nowMs() + timeoutMs;
	let lastError = null;
	while ( nowMs() < deadline ) {

		try {

			const result = await check();
			if ( result ) return result;

		} catch ( error ) {

			if ( error?.fatal === true ) throw error;
			lastError = error;

		}

		if ( typeof exporter._pumpHardwareFrame === 'function' ) exporter._pumpHardwareFrame();
		else pumpDevice( exporter._gpu );
		await delay( 1 );

	}

	throw lastError ?? new Error( `${label} timed out` );

}


export async function refreshRecorderStats( exporter ) {

	if ( exporter._recorder ) {

		const stats = exporter._recorder.getStats?.();
		if ( stats && typeof stats === 'object' ) {

			exporter._recorderStats = Object.freeze( { ...stats } );

		}

	}

	return exporter._recorderStats;

}


export function recorderReady( stats ) {

	return !! stats && stats.valid !== false && Boolean( stats.backend ) &&
		stats.backend !== 'unavailable';

}


export function audioLeasesReady( exporter, stats ) {

	const reported = stats.valid === undefined
		? exporter._recorder?.audioTrackCount
		: stats.audioTrackCount;
	return Number( reported ?? 0 ) >= exporter.audioTrackCount;

}


export function ensureRecordResolution( renderer ) {

	if ( ! ( Number( renderer.renderScale ) < 1 ) ) return false;
	const upscaler = ( renderer.renderGraph?.passes ?? [] ).some( ( entry ) => {

		const pass = entry.pass ?? entry;
		return entry.enabled !== false && pass.enabled !== false &&
		( pass.isUpscalerPass === true ||
		pass.type === 'DLSS' || pass.type === 'FSR3' || pass.type === 'MetalFX' );

	} );
	if ( upscaler ) return false;
	renderer.setRenderScale?.( 1 );
	return true;

}
