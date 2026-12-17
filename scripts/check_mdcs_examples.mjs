import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const examples = path.join( root, 'examples' );
const temporary = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-mdcs-' ) );
const files = fs.readdirSync( examples ).filter( ( name ) => /^(?:gpu|three|rt|sim)_\d\d_.*\.html$/.test( name ) ).sort();

try {

	for ( const file of files ) {

		const html = fs.readFileSync( path.join( examples, file ), 'utf8' );

		if ( /^[ ]+\S/m.test( html.replace( /<script type="module">[\s\S]*?<\/script>/, '' ) ) ) {

			throw new Error( `${file} contains space-indented HTML or CSS` );

		}

		const module = html.match( /<script type="module">([\s\S]*?)<\/script>/ )?.[ 1 ];
		if ( ! module ) throw new Error( `${file} has no inline module` );
		const lines = module.split( '\n' );
		const minimum = Math.min( ...lines.filter( ( line ) => line.trim() ).map( ( line ) => line.match( /^\t*/ )?.[ 0 ].length ?? 0 ) );
		const source = lines.map( ( line ) => line.slice( Math.min( minimum, line.match( /^\t*/ )?.[ 0 ].length ?? 0 ) ) ).join( '\n' );
		fs.writeFileSync( path.join( temporary, file.replace( '.html', '.mjs' ) ), source, 'utf8' );

	}

	const eslint = path.join( root, 'node_modules', 'eslint', 'bin', 'eslint.js' );
	const extracted = fs.readdirSync( temporary ).map( ( name ) => path.join( temporary, name ) );
	const config = path.join( root, '.eslintrc.cjs' );
	const run = spawnSync( process.execPath, [ eslint, '--no-eslintrc', '--config', config, '--no-ignore', '--quiet', ...extracted ], {
		cwd: root, encoding: 'utf8', windowsHide: true,
	} );
	if ( run.status !== 0 ) throw new Error( `Inline examples violate Mr.doob style:\n${run.stdout}\n${run.stderr}` );
	process.stdout.write( `Checked ${files.length} inline tutorial modules with eslint-config-mdcs.\n` );

} finally {

	fs.rmSync( temporary, { recursive: true, force: true } );

}
