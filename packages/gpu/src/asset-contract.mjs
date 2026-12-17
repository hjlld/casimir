function browserBaseUrl() {

	return globalThis.location?.href ?? globalThis.document?.baseURI ?? null;

}

/**
		* Resolves a relative or HTTP(S) asset URL against the current browser page.
		* @param {string} value - Relative or absolute asset URL.
		* @returns {string} Canonical HTTP(S) URL, or a validated relative URL outside a browser page.
		* @throws {TypeError} When the value is not a portable HTTP(S) asset URL.
		*/
export function resolveHttpAssetUrl( value ) {

	const requested = String( value ?? '' );
	if ( ! requested || requested.includes( '\0' ) || requested.includes( '\\' ) ) {

		throw new TypeError( 'Asset URI must be a relative or HTTP(S) URL' );

	}

	const rawPath = requested.split( /[?#]/, 1 )[ 0 ];
	let decodedPath = rawPath;
	try {

		decodedPath = rawPath.split( '/' ).map( ( segment ) => decodeURIComponent( segment ) ).join( '/' );

	} catch {

		throw new TypeError( 'Asset URI contains invalid percent encoding' );

	}

	if ( decodedPath.split( '/' ).includes( '..' ) || /\0/.test( decodedPath ) ) {

		throw new TypeError( 'Asset URI must not traverse parent directories' );

	}

	let resolved;
	const base = browserBaseUrl();
	if ( ! base && ! /^[A-Za-z][A-Za-z0-9+.-]*:/.test( requested ) ) return requested;
	try {

		resolved = base ? new URL( requested, base ) : new URL( requested );

	} catch {

		throw new TypeError( 'Asset URI must be relative to an HTTP(S) page or an absolute HTTP(S) URL' );

	}

	if ( resolved.protocol !== 'http:' && resolved.protocol !== 'https:' ) {

		throw new TypeError( 'Asset URI must use HTTP or HTTPS' );

	}

	return resolved.href;

}

/**
		* Validates a safe single-segment hardware recorder output filename.
		* @param {RecorderNameOptions} descriptor - Recorder options containing a fileName, outputPath, or outputUri filename.
		* @returns {string} Safe MP4 or MKV filename.
		* @throws {TypeError} When the value contains a path or an unsupported suffix.
		*/
export function normalizeExportFileName( descriptor ) {

	const fileName = String( descriptor.fileName ?? descriptor.outputPath ?? descriptor.outputUri ?? '' );
	if ( ! /^[A-Za-z0-9._-]+\.(?:mp4|mkv)$/i.test( fileName ) || fileName.includes( '..' ) ) {

		throw new TypeError( 'Hardware recorder fileName must be one safe .mp4 or .mkv filename' );

	}

	return fileName;

}
/**
		* Recorder output-name options accepted by the GPU facade.
		* @typedef {{ fileName?: string, outputPath?: string, outputUri?: string }} RecorderNameOptions
		*/

