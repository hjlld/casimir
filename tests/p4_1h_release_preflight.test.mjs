import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
	assertInstalledRelativeImportsComplete, collectRelativeModuleSpecifiers,
} from '../scripts/release_preflight.mjs';

test( 'P4.1H relative import scan collects static, re-export, and dynamic edges', () => {

	const source = `
import value from './static.mjs';
export { other } from '../parent.mjs';
const dynamic = await import( './dynamic.mjs' );
const ignored = await import( value );
`;
	assert.deepEqual( collectRelativeModuleSpecifiers( source, 'index.mjs' ), [
		'./static.mjs',
		'../parent.mjs',
		'./dynamic.mjs',
	] );

} );

test( 'P4.1H installed tarball gate rejects the historical missing SDK graphics module', async ( context ) => {

	const work = await mkdtemp( path.join( tmpdir(), 'casimir-p4-1h-relative-import-' ) );
	context.after( () => rm( work, { recursive: true, force: true } ) );
	const sdk = path.join( work, 'node_modules', '@casimir-gpu', 'sdk' );
	await mkdir( sdk, { recursive: true } );
	await writeFile( path.join( sdk, 'index.mjs' ),
		"export { GRAPHICS_SETTINGS_KEYS } from './src/graphics-settings.mjs';\n" );
	await assert.rejects(
		() => assertInstalledRelativeImportsComplete( [ sdk ] ),
		/unresolved relative imports:[\s\S]*\.\/src\/graphics-settings\.mjs \(file missing\)/,
	);

} );
