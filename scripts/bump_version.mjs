import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
	root, publicPackages, publicPackageNames, resolvePackageJson, writeJson,
} from './release_utils.mjs';

const semverPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const dependencySections = [ 'dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies' ];

function fail( message ) {

	throw new Error( message );

}

function pinInternalDependencies( manifest, version ) {

	for ( const section of dependencySections ) {

		const dependencies = manifest[ section ];
		if ( ! dependencies ) continue;

		for ( const name of Object.keys( dependencies ) ) {

			if ( publicPackageNames.has( name ) ) dependencies[ name ] = version;

		}

	}

}

function updateLockPackage( entry, version ) {

	if ( ! entry ) fail( 'package-lock.json is missing a workspace package entry' );
	entry.version = version;
	pinInternalDependencies( entry, version );

}

async function main() {

	const version = process.argv[ 2 ];
	if ( ! version || process.argv.length !== 3 || ! semverPattern.test( version ) ) {

		fail( 'Usage: npm run version:bump -- <semver>' );

	}

	const rootPackagePath = path.join( root, 'package.json' );
	const lockPath = path.join( root, 'package-lock.json' );
	const rootPackage = JSON.parse( await readFile( rootPackagePath, 'utf8' ) );
	const lock = JSON.parse( await readFile( lockPath, 'utf8' ) );
	const packageFiles = publicPackages.map( resolvePackageJson );
	const packages = await Promise.all( packageFiles.map( async ( file ) => JSON.parse( await readFile( file, 'utf8' ) ) ) );
	const versions = new Set( [ rootPackage.version, ...packages.map( ( manifest ) => manifest.version ) ] );

	if ( versions.size !== 1 ) {

		fail( `Refusing to bump mixed versions: ${ [ ...versions ].join( ', ' ) }` );

	}

	rootPackage.version = version;
	for ( const manifest of packages ) {

		manifest.version = version;
		pinInternalDependencies( manifest, version );

	}

	if ( ! lock.packages?.[ '' ] ) fail( 'package-lock.json is missing its root package entry' );
	updateLockPackage( lock.packages[ '' ], version );
	for ( const packageInfo of publicPackages ) {

		updateLockPackage( lock.packages[ packageInfo.directory ], version );

	}

	const files = [ rootPackagePath, ...packageFiles, lockPath ];
	const values = [ rootPackage, ...packages, lock ];
	const backups = await Promise.all( files.map( ( file ) => readFile( file, 'utf8' ) ) );

	try {

		for ( let index = 0; index < files.length; index ++ ) {

			await writeJson( files[ index ], values[ index ] );

		}

	} catch ( error ) {

		for ( let index = 0; index < files.length; index ++ ) {

			await writeFile( files[ index ], backups[ index ] );

		}

		throw error;

	}

	console.log( `Bumped root and ${ packages.length } public packages to ${ version }.` );

}

main().catch( ( error ) => {

	console.error( error.message );
	process.exitCode = 1;

} );
