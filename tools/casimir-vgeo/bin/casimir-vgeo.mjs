#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const require = createRequire( import.meta.url );

/**
 * Map from `${process.platform}-${process.arch}` to prebuilt npm optionalDependencies packages.
 * @type {Readonly<Record<string, string>>}
 */
export const PLATFORM_PACKAGES = Object.freeze( {
	'win32-x64': '@casimir-gpu/vgeo-cli-win32-x64',
	'linux-x64': '@casimir-gpu/vgeo-cli-linux-x64',
	'darwin-arm64': '@casimir-gpu/vgeo-cli-darwin-arm64',
	'darwin-x64': '@casimir-gpu/vgeo-cli-darwin-x64',
} );

/**
 * Returns the npm optionalDependencies package name for the specified platform and architecture.
 * @param {string} [platform=process.platform] - Node.js platform identifier.
 * @param {string} [arch=process.arch] - Node.js CPU architecture identifier.
 * @returns {string | null} Platform binary package name or null when unsupported.
 */
export function resolvePlatformPackageName( platform = process.platform, arch = process.arch ) {

	return PLATFORM_PACKAGES[ `${platform}-${arch}` ] || null;

}

/**
 * Resolves the native casimir-vgeo executable path from environment override,
 * installed npm optionalDependencies platform package, or local native build output.
 * @returns {string | null} Resolved binary path or null when not installed or built.
 */
export function resolveVgeoBinary() {

	const exeName = process.platform === 'win32' ? 'casimir-vgeo.exe' : 'casimir-vgeo';
	if ( process.env.CASIMIR_VGEO_BIN && fs.existsSync( process.env.CASIMIR_VGEO_BIN ) ) {

		return process.env.CASIMIR_VGEO_BIN;

	}

	const pkgName = resolvePlatformPackageName();
	if ( pkgName ) {

		try {

			const pkgJson = require.resolve( `${pkgName}/package.json` );
			const binPath = path.join( path.dirname( pkgJson ), 'bin', exeName );
			if ( fs.existsSync( binPath ) ) return binPath;

		} catch {

			// Platform optionalDependency not installed; fall back to local build.

		}

	}

	const localCandidates = [
		path.join( ROOT, 'build', exeName ),
		path.join( ROOT, 'build', 'Release', exeName ),
	];
	for ( const candidate of localCandidates ) {

		if ( fs.existsSync( candidate ) ) return candidate;

	}

	return null;

}

const entry = process.argv[ 1 ] ? path.resolve( process.argv[ 1 ] ) : '';
if ( entry === fileURLToPath( import.meta.url ) ) {

	const binary = resolveVgeoBinary();
	if ( ! binary ) {

		console.error( 'casimir-vgeo native binary not found. Install platform package or run `npm --prefix tools/casimir-vgeo run build:native`.' );
		process.exit( 1 );

	}

	const result = spawnSync( binary, process.argv.slice( 2 ), { stdio: 'inherit' } );
	process.exit( result.status ?? 1 );

}
