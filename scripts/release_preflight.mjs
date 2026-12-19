import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
	root, repositoryUrl, publicPackages, resolvePackageJson, readJson,
} from './release_utils.mjs';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmCli = process.env.npm_execpath ??
	( existsSync( path.join( path.dirname( process.execPath ), 'node_modules', 'npm', 'bin', 'npm-cli.js' ) ) ?
		path.join( path.dirname( process.execPath ), 'node_modules', 'npm', 'bin', 'npm-cli.js' ) : null );
const maxPackedBytes = 16 * 1024 * 1024;
const maxUnpackedBytes = 64 * 1024 * 1024;
const leakPattern = /(?:^|\/)(?:__tests__|tests?|fixtures?|temp|tmp|coverage|\.cache)(?:\/|$)|(?:^|\/)(?:\.DS_Store|Thumbs\.db|npm-debug\.log)$|\.(?:test|spec)\.[^/]+$|\.(?:tgz|log)$/i;

function fail( message ) {

	throw new Error( message );

}

function run( command, args, cwd, label, maxBuffer = 64 * 1024 * 1024 ) {

	const result = spawnSync( command, args, {
		cwd, encoding: 'utf8', maxBuffer, shell: false,
		env: { ...process.env, npm_config_color: 'false' },
	} );
	if ( result.error ) throw result.error;
	if ( result.status !== 0 ) {

		fail( `${ label } failed (${ result.status }):\n${ result.stdout }${ result.stderr }` );

	}

	return result.stdout;

}

function runNpm( args, cwd, label ) {

	if ( npmCli ) return run( process.execPath, [ npmCli, ...args ], cwd, label );
	return run( npm, args, cwd, label );

}

function parseJson( value, label ) {

	try {

		return JSON.parse( value );

	} catch ( error ) {

		fail( `${ label } did not return JSON: ${ error.message }\n${ value }` );

	}

}

function validateMetadata( manifest, packageInfo, expectedVersion ) {

	for ( const field of [ 'name', 'version', 'description', 'license', 'homepage', 'types' ] ) {

		assert.equal( typeof manifest[ field ], 'string', `${ packageInfo.name }: ${ field } must be a string` );
		assert.ok( manifest[ field ].trim().length > 0, `${ packageInfo.name }: ${ field } must not be empty` );

	}

	assert.ok( manifest.description.length >= 24, `${ packageInfo.name }: description is not substantive` );
	assert.equal( manifest.name, packageInfo.name, `${ packageInfo.name }: package name mismatch` );
	assert.equal( manifest.version, expectedVersion, `${ packageInfo.name }: version drift` );
	assert.equal( manifest.homepage, 'https://casimir.graphics', `${ packageInfo.name }: homepage mismatch` );
	assert.equal( manifest.repository?.type, 'git', `${ packageInfo.name }: repository.type mismatch` );
	assert.equal( manifest.repository?.url, repositoryUrl, `${ packageInfo.name }: repository.url mismatch` );
	assert.equal( manifest.repository?.directory, packageInfo.directory, `${ packageInfo.name }: repository.directory mismatch` );
	assert.equal( manifest.publishConfig?.access, 'public', `${ packageInfo.name }: public access is required` );
	assert.equal( manifest.publishConfig?.provenance, true, `${ packageInfo.name }: provenance is required` );
	assert.ok( manifest.exports && typeof manifest.exports === 'object', `${ packageInfo.name }: exports are required` );
	assert.ok( Array.isArray( manifest.files ) && manifest.files.length > 0, `${ packageInfo.name }: files are required` );

}

function collectEntrypoints( manifest ) {

	const entrypoints = new Set();
	function collect( value ) {

		if ( typeof value === 'string' ) entrypoints.add( value.replace( /^\.\//, '' ) );
		else if ( value && typeof value === 'object' ) for ( const child of Object.values( value ) ) collect( child );

	}

	for ( const field of [ 'main', 'types', 'bin', 'exports' ] ) collect( manifest[ field ] );
	return entrypoints;

}

function escapeRegExp( value ) {

	return value.replace( /[.*+?^${}()|[\]\\]/g, '\\$&' );

}

function validateEntrypoints( manifest, files, packageInfo ) {

	const packedPaths = new Set( files.map( ( file ) => file.path.replace( /\\/g, '/' ) ) );
	for ( const entrypoint of collectEntrypoints( manifest ) ) {

		const normalized = path.posix.normalize( entrypoint );
		if ( normalized.startsWith( '../' ) || path.posix.isAbsolute( normalized ) ) {

			fail( `${ packageInfo.name }: entrypoint escapes the package: ${ entrypoint }` );

		}

		if ( normalized.includes( '*' ) ) {

			const wildcard = normalized.indexOf( '*' );
			const prefix = normalized.slice( 0, wildcard );
			const suffix = normalized.slice( wildcard + 1 );
			const expression = new RegExp( `^${ escapeRegExp( prefix ) }.*${ escapeRegExp( suffix ) }$` );
			if ( ! [ ...packedPaths ].some( ( file ) => expression.test( file ) ) ) {

				fail( `${ packageInfo.name }: wildcard entrypoint has no packed files: ${ entrypoint }` );

			}

		} else if ( ! packedPaths.has( normalized ) ) {

			fail( `${ packageInfo.name }: missing packed entrypoint: ${ entrypoint }` );

		}

	}

}

function validateFilesEntries( manifest, files, packageInfo ) {

	const packedPaths = files.map( ( file ) => file.path.replace( /\\/g, '/' ) );
	for ( const entry of manifest.files ) {

		assert.equal( typeof entry, 'string', `${ packageInfo.name }: files entries must be strings` );
		const normalized = path.posix.normalize( entry.replace( /^\.\//, '' ) );
		assert.ok( normalized.length > 0 && normalized !== '.', `${ packageInfo.name }: invalid files entry` );
		const expression = new RegExp( `^${ escapeRegExp( normalized ).replace( /\\\*/g, '.*' ) }(?:/.*)?$` );
		assert.ok( packedPaths.some( ( file ) => expression.test( file ) ),
			`${ packageInfo.name }: files entry is missing from the tarball: ${ entry }` );

	}

}

function validatePack( manifest, packOutput, packageInfo, expectedVersion ) {

	const [ pack ] = parseJson( packOutput, `npm pack ${ packageInfo.name }` );
	assert.equal( pack.name, packageInfo.name, `${ packageInfo.name }: packed name mismatch` );
	assert.equal( pack.version, expectedVersion, `${ packageInfo.name }: packed version mismatch` );
	assert.ok( pack.size > 0, `${ packageInfo.name }: packed tarball is empty` );
	assert.ok( pack.unpackedSize > 0, `${ packageInfo.name }: unpacked tarball is empty` );
	assert.ok( pack.entryCount === pack.files.length, `${ packageInfo.name }: entry count mismatch` );
	assert.ok( pack.size <= maxPackedBytes, `${ packageInfo.name }: packed tarball exceeds ${ maxPackedBytes } bytes` );
	assert.ok( pack.unpackedSize <= maxUnpackedBytes, `${ packageInfo.name }: unpacked tarball exceeds ${ maxUnpackedBytes } bytes` );
	const leaks = pack.files.map( ( file ) => file.path ).filter( ( file ) => leakPattern.test( file ) );
	assert.deepEqual( leaks, [], `${ packageInfo.name }: tarball contains test/temp artifacts: ${ leaks.join( ', ' ) }` );
	validateFilesEntries( manifest, pack.files, packageInfo );
	validateEntrypoints( manifest, pack.files, packageInfo );
	return pack;

}

export function collectRelativeModuleSpecifiers( sourceText, fileName ) {

	const extension = path.extname( fileName ).toLowerCase();
	const source = ts.createSourceFile(
		fileName,
		sourceText,
		ts.ScriptTarget.Latest,
		true,
		extension === '.jsx' ? ts.ScriptKind.JSX : ts.ScriptKind.JS,
	);
	const specifiers = [];
	function record( literal ) {

		if ( literal && ( ts.isStringLiteral( literal ) || ts.isNoSubstitutionTemplateLiteral( literal ) ) &&
			( literal.text.startsWith( './' ) || literal.text.startsWith( '../' ) ) ) {

			specifiers.push( literal.text );

		}

	}

	function visit( node ) {

		if ( ts.isImportDeclaration( node ) ) record( node.moduleSpecifier );
		else if ( ts.isExportDeclaration( node ) ) record( node.moduleSpecifier );
		else if ( ts.isCallExpression( node ) && node.expression.kind === ts.SyntaxKind.ImportKeyword ) {

			record( node.arguments[ 0 ] );

		}

		ts.forEachChild( node, visit );

	}

	visit( source );
	return specifiers;

}

async function listJavaScriptFiles( directory ) {

	const files = [];
	async function visit( current ) {

		for ( const entry of await readdir( current, { withFileTypes: true } ) ) {

			const location = path.join( current, entry.name );
			if ( entry.isDirectory() ) await visit( location );
			else if ( entry.isFile() && /\.(?:mjs|js)$/i.test( entry.name ) ) files.push( location );

		}

	}

	await visit( directory );
	return files;

}

export async function assertInstalledRelativeImportsComplete( packageDirectories ) {

	const missing = [];
	for ( const packageDirectory of packageDirectories ) {

		for ( const importer of await listJavaScriptFiles( packageDirectory ) ) {

			const sourceText = await readFile( importer, 'utf8' );
			for ( const specifier of collectRelativeModuleSpecifiers( sourceText, importer ) ) {

				const cleanSpecifier = specifier.replace( /[?#].*$/, '' );
				const target = path.resolve( path.dirname( importer ), cleanSpecifier );
				const relativeTarget = path.relative( packageDirectory, target );
				const escapesPackage = relativeTarget.startsWith( '..' ) || path.isAbsolute( relativeTarget );
				let isFile = false;
				try {

					isFile = statSync( target ).isFile();

				} catch {

					// A missing target is reported below with the importing edge.

				}

				if ( escapesPackage || ! isFile ) {

					missing.push( `${ path.relative( packageDirectories[ 0 ], importer ) }: ${ specifier }` +
						( escapesPackage ? ' (escapes its installed package)' : ' (file missing)' ) );

				}

			}

		}

	}

	assert.deepEqual( missing, [], `Installed tarballs contain unresolved relative imports:\n${ missing.join( '\n' ) }` );

}

async function createConsumer( work, tarballs ) {

	const consumer = path.join( work, 'consumer' );
	await mkdir( consumer );
	const packageJson = path.join( consumer, 'package.json' );
	await writeFile( packageJson, '{"private":true,"type":"module"}\n' );
	runNpm( [
		'install', '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=false', '--offline',
		...tarballs.map( ( item ) => path.join( work, item.filename ) ),
	], consumer, 'isolated tarball install' );
	const forbiddenTypes = path.join( consumer, 'node_modules', '@types', 'three' );
	let typesPresent = true;
	try {

		await lstat( forbiddenTypes );

	} catch ( error ) {

		if ( error.code === 'ENOENT' ) typesPresent = false;
		else throw error;

	}

	assert.equal( typesPresent, false, 'isolated consumer unexpectedly received external @types/three' );
	for ( const item of tarballs ) {

		const installed = path.join( consumer, 'node_modules', ...item.name.split( '/' ), 'package.json' );
		const installedManifest = await readJson( installed );
		assert.equal( installedManifest.name, item.name );
		assert.equal( installedManifest.dependencies?.[ '@types/three' ], undefined );

	}

	return consumer;

}

async function runRuntimeConsumer( consumer ) {

	const source = `
import assert from 'node:assert/strict';
import createClient, {
	createClient as createClientNamed,
	isCasimirRuntime,
	getRuntimeHealth,
	publishRuntimeHealth,
	GRAPHICS_SETTINGS_KEYS,
} from '@casimir-gpu/sdk';

const runtimeImports = [
	'@casimir-gpu/gpu',
	'@casimir-gpu/gpu/binary-command-encoder',
	'@casimir-gpu/gpu/cbuffer-packer',
	'@casimir-gpu/jolt-physics',
	'@casimir-gpu/three',
	'@casimir-gpu/three/renderer',
	'@casimir-gpu/three/tsl',
	'@casimir-gpu/three/addons/passes/DXRShadowPass',
	'@casimir-gpu/three/addons/exporters/OfflineExporter',
];

assert.equal( typeof createClient, 'function' );
assert.equal( typeof createClientNamed, 'function' );
assert.equal( typeof isCasimirRuntime, 'function' );
assert.equal( typeof getRuntimeHealth, 'function' );
assert.equal( typeof publishRuntimeHealth, 'function' );
assert.ok( Array.isArray( GRAPHICS_SETTINGS_KEYS ) );
assert.equal( createClient().isNative, false );
for ( const specifier of runtimeImports ) await import( specifier );

const mcp = await import( '@casimir-gpu/mcp' );
assert.ok( Array.isArray( mcp.TOOLS ) );
assert.equal( typeof mcp.startStdioServer, 'function' );
`;
	const runtimeSource = path.join( consumer, 'runtime-consumer.mjs' );
	await writeFile( runtimeSource, source );
	run( process.execPath, [ runtimeSource ], consumer, 'isolated Node ESM runtime consumer' );

}

async function compileConsumer( consumer, tarballs ) {

	const addons = tarballs.find( ( item ) => item.name === '@casimir-gpu/three' ).files
		.map( ( file ) => file.path.replace( /\\/g, '/' ) )
		.filter( ( file ) => file.startsWith( 'addons/' ) && ! file.startsWith( 'addons/libs/' ) && file.endsWith( '.d.ts' ) )
		.map( ( file ) => file.slice( 'addons/'.length, - '.d.ts'.length ) );
	const addonImports = addons.map( ( file, index ) =>
		`import type * as Addon${ index } from '@casimir-gpu/three/addons/${ file }';` ).join( '\n' );
	const source = `
import type { BinaryCommandEncoder, CBufferPacker, NativeGpuDevice } from '@casimir-gpu/gpu';
import type { JoltPhysics } from '@casimir-gpu/jolt-physics';
import type { DataTexture, MeshStandardNodeMaterial, NativeRenderer, Scene } from '@casimir-gpu/three';
import type { Fn, MeshPhysicalNodeMaterial, hlslFn, uniform, uv } from '@casimir-gpu/three/tsl';
import type { DXRShadowPass, DXRShadowPassOptions } from '@casimir-gpu/three/addons/passes/DXRShadowPass';
import type { DXRShadowPass as ExplicitShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import type { OfflineExporter } from '@casimir-gpu/three/addons/exporters/OfflineExporter';
import type { Client, GraphicsSettings } from '@casimir-gpu/sdk';
import type { McpTool, McpToolResult } from '@casimir-gpu/mcp';
${ addonImports }

type AllPackages = [
	BinaryCommandEncoder, CBufferPacker, NativeGpuDevice, JoltPhysics, DataTexture,
	MeshStandardNodeMaterial, NativeRenderer, Scene, typeof Fn, MeshPhysicalNodeMaterial,
	typeof hlslFn, typeof uniform, typeof uv, DXRShadowPass, DXRShadowPassOptions,
	ExplicitShadowPass, OfflineExporter, Client, GraphicsSettings, McpTool, McpToolResult,
];
declare const types: AllPackages[ number ][];
void types;
`;
	const consumerSource = path.join( consumer, 'consumer.ts' );
	await writeFile( consumerSource, source );
	const tsconfig = path.join( consumer, 'tsconfig.json' );
	await writeFile( tsconfig, `${ JSON.stringify( {
		compilerOptions: {
			target: 'ES2022', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true,
			noEmit: true, skipLibCheck: false, lib: [ 'ES2022', 'DOM', 'DOM.Iterable' ], types: [],
		},
		include: [ 'consumer.ts' ],
	}, null, 2 ) }\n` );
	run( process.execPath, [
		path.join( root, 'node_modules', 'typescript', 'bin', 'tsc' ),
		'--project', tsconfig, '--pretty', 'false',
	], consumer, 'external TypeScript consumer check' );

}

async function main() {

	const args = process.argv.slice( 2 );
	let expectedVersion;
	for ( let index = 0; index < args.length; index ++ ) {

		if ( args[ index ] !== '--expect-tag' || ! args[ index + 1 ] || expectedVersion !== undefined ) {

			fail( 'Usage: npm run release:preflight [-- --expect-tag vX.Y.Z]' );

		}

		const tag = args[ ++ index ];
		if ( ! tag.startsWith( 'v' ) ) fail( '--expect-tag must be a v-prefixed version tag' );
		expectedVersion = tag.slice( 1 );

	}

	const rootPackage = await readJson( path.join( root, 'package.json' ) );
	const version = rootPackage.version;
	assert.match( version, /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/ );
	if ( expectedVersion !== undefined ) assert.equal( expectedVersion, version, `release tag does not match package version ${ version }` );

	const manifests = [];
	for ( const packageInfo of publicPackages ) {

		const manifest = await readJson( resolvePackageJson( packageInfo ) );
		validateMetadata( manifest, packageInfo, version );
		manifests.push( manifest );

	}

	const temporary = await mkdtemp( path.join( tmpdir(), 'casimir-sdk-release-preflight-' ) );
	const relative = path.relative( root, temporary );
	if ( relative && ! relative.startsWith( '..' ) && ! path.isAbsolute( relative ) ) {

		fail( `temporary consumer is inside the workspace: ${ temporary }` );

	}

	try {

		const tarballs = [];
		for ( let index = 0; index < publicPackages.length; index ++ ) {

			const packageInfo = publicPackages[ index ];
			const cwd = path.join( root, packageInfo.directory );
			const dryRunOutput = runNpm( [ 'pack', '--dry-run', '--json' ], cwd, `dry-run pack ${ packageInfo.name }` );
			const dryRun = validatePack( manifests[ index ], dryRunOutput, packageInfo, version );
			const packOutput = runNpm( [
				'pack', '--json', '--ignore-scripts', '--pack-destination', temporary,
			], cwd, `pack ${ packageInfo.name }` );
			const [ tarball ] = parseJson( packOutput, `npm pack ${ packageInfo.name }` );
			assert.equal( tarball.filename, dryRun.filename, `${ packageInfo.name }: dry-run and packed filenames differ` );
			assert.equal( tarball.size, dryRun.size, `${ packageInfo.name }: dry-run and packed sizes differ` );
			assert.equal( tarball.entryCount, dryRun.entryCount, `${ packageInfo.name }: dry-run and file counts differ` );
			assert.equal( await readFile( path.join( temporary, tarball.filename ) ).then( ( bytes ) => {

				return bytes.length > 0;

			} ), true );
			tarballs.push( {
				name: packageInfo.name, filename: tarball.filename, size: tarball.size,
				unpackedSize: tarball.unpackedSize, fileCount: tarball.entryCount, files: tarball.files,
			} );

		}

		const consumer = await createConsumer( temporary, tarballs );
		await assertInstalledRelativeImportsComplete( publicPackages.map( ( packageInfo ) => {

			return path.join( consumer, 'node_modules', ...packageInfo.name.split( '/' ) );

		} ) );
		await compileConsumer( consumer, tarballs );
		await runRuntimeConsumer( consumer );
		console.log( `Release preflight passed for ${ version }.` );
		for ( const item of tarballs ) {

			console.log( `${ item.name }: ${ item.fileCount } files, ${ item.size } bytes packed, ${ item.unpackedSize } bytes unpacked` );

		}

		console.log( 'External TypeScript consumer passed without @types/three.' );
		console.log( 'Installed tarball relative imports and Node ESM runtime consumer passed.' );

	} finally {

		await rm( temporary, { recursive: true, force: true } );

	}

}

if ( process.argv[ 1 ] &&
	path.resolve( process.argv[ 1 ] ).toLowerCase() === fileURLToPath( import.meta.url ).toLowerCase() ) {

	main().catch( ( error ) => {

		console.error( error.stack || error.message );
		process.exitCode = 1;

	} );

}
