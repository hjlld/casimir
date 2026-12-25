#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const EXE_NAME = process.platform === 'win32' ? 'casimir-vgeo.exe' : 'casimir-vgeo';
const CANDIDATES = [
	process.env.CASIMIR_VGEO_BIN,
	path.join( ROOT, 'build', EXE_NAME ),
	path.join( ROOT, 'build', 'Release', EXE_NAME ),
].filter( Boolean );

/**
 * Resolves the native casimir-vgeo executable path.
 * @returns {string | null} Resolved binary path or null when not built yet.
 */
export function resolveVgeoBinary() {

	for ( const candidate of CANDIDATES ) {

		if ( fs.existsSync( candidate ) ) return candidate;

	}

	return null;

}

const entry = process.argv[ 1 ] ? path.resolve( process.argv[ 1 ] ) : '';
if ( entry === fileURLToPath( import.meta.url ) ) {

	const binary = resolveVgeoBinary();
	if ( ! binary ) {

		console.error( 'casimir-vgeo native binary not found. Run `npm --prefix tools/casimir-vgeo run build:native` first.' );
		process.exit( 1 );

	}

	const result = spawnSync( binary, process.argv.slice( 2 ), { stdio: 'inherit' } );
	process.exit( result.status ?? 1 );

}
