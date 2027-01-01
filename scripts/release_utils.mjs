import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const root = path.resolve( import.meta.dirname, '..' );
export const repositoryUrl = 'git+https://github.com/hjlld/casimir.git';

export const publicPackages = [
	{ name: '@casimir-gpu/gpu', directory: 'packages/gpu' },
	{ name: '@casimir-gpu/jolt-physics', directory: 'packages/jolt-physics' },
	{ name: '@casimir-gpu/gamepad', directory: 'packages/gamepad' },
	{ name: '@casimir-gpu/three', directory: 'packages/three' },
	{ name: '@casimir-gpu/sdk', directory: 'packages/sdk' },
	{ name: '@casimir-gpu/mcp', directory: 'packages/mcp-server' },
];

export const versionedPackages = [
	...publicPackages,
	{ name: '@casimir-gpu/asset-plugin-abi', directory: 'packages/asset-plugin-abi' },
	{ name: 'casimir-pix-mcp', directory: 'tools/casimir-pix-mcp' },
];

export const publicPackageNames = new Set( publicPackages.map( ( item ) => item.name ) );

export function resolvePackageJson( packageInfo ) {

	return path.join( root, packageInfo.directory, 'package.json' );

}

export async function readJson( file ) {

	return JSON.parse( await readFile( file, 'utf8' ) );

}

export async function writeJson( file, value ) {

	await writeFile( file, `${ JSON.stringify( value, null, 2 ) }\n` );

}
