import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	root, versionedPackages, publicPackageNames, resolvePackageJson, writeJson,
} from './release_utils.mjs';

const semverPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const dateTagPattern = /^v(\d{4})(\d{2})(\d{2})(?:\.([1-9]\d*))?$/;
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

export function npmVersionFromArgs( args ) {

	if ( args.length === 1 && semverPattern.test( args[ 0 ] ) ) return args[ 0 ];
	if ( args.length === 2 && args[ 0 ] === '--from-date-tag' ) {

		const match = dateTagPattern.exec( args[ 1 ] );
		if ( match ) {

			const [ , year, month, day, suffix = '0' ] = match;
			const calendarDate = new Date( `${ year }-${ month }-${ day }T00:00:00Z` );
			const validDate = ! Number.isNaN( calendarDate.valueOf() ) &&
				calendarDate.getUTCFullYear() === Number( year ) &&
				calendarDate.getUTCMonth() + 1 === Number( month ) &&
				calendarDate.getUTCDate() === Number( day );
			const version = `0.${ year }${ month }${ day }.${ suffix }`;
			if ( validDate && semverPattern.test( version ) ) return version;

		}

		fail( 'Invalid date tag. Expected vYYYYMMDD or vYYYYMMDD.N with a valid calendar date.' );

	}

	fail( 'Usage: npm run version:bump -- <semver> | --from-date-tag vYYYYMMDD[.N]' );

}

async function main() {

	const version = npmVersionFromArgs( process.argv.slice( 2 ) );

	const rootPackagePath = path.join( root, 'package.json' );
	const lockPath = path.join( root, 'package-lock.json' );
	const rootPackage = JSON.parse( await readFile( rootPackagePath, 'utf8' ) );
	const lock = JSON.parse( await readFile( lockPath, 'utf8' ) );
	const packageFiles = versionedPackages.map( resolvePackageJson );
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
	lock.version = version;
	updateLockPackage( lock.packages[ '' ], version );
	for ( const packageInfo of versionedPackages ) {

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

	console.log( `Bumped root and ${ packages.length } workspace packages to ${ version }.` );

}

if ( process.argv[ 1 ] &&
	path.resolve( process.argv[ 1 ] ).toLowerCase() === fileURLToPath( import.meta.url ).toLowerCase() ) {

	main().catch( ( error ) => {

		console.error( error.message );
		process.exitCode = 1;

	} );

}
