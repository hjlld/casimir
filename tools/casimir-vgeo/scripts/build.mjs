#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const BUILD_DIR = path.join( ROOT, 'build' );
const OBJ_DIR = path.join( BUILD_DIR, 'obj' );
const MOPT_DIR = path.join( ROOT, 'third_party', 'meshoptimizer', 'src' );
const SRC_DIR = path.join( ROOT, 'src' );

const MOPT_SOURCES = fs.readdirSync( MOPT_DIR )
	.filter( ( f ) => f.endsWith( '.cpp' ) )
	.map( ( f ) => path.join( MOPT_DIR, f ) );
const APP_SOURCES = [ 'main.cpp', 'mesh_importer.cpp', 'cvg_builder.cpp', 'cvg_verifier.cpp' ]
	.map( ( f ) => path.join( SRC_DIR, f ) );

fs.mkdirSync( OBJ_DIR, { recursive: true } );

function buildWindowsMsvc() {

	const vswhere = path.join(
		process.env[ 'ProgramFiles(x86)' ] || 'C:\\Program Files (x86)',
		'Microsoft Visual Studio', 'Installer', 'vswhere.exe',
	);
	let vsPath = '';
	if ( fs.existsSync( vswhere ) ) {

		const probe = spawnSync( vswhere, [ '-latest', '-property', 'installationPath' ], { encoding: 'utf8' } );
		vsPath = ( probe.stdout || '' ).trim();

	}

	const vcvars = vsPath ? path.join( vsPath, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat' ) : '';
	if ( ! vcvars || ! fs.existsSync( vcvars ) ) {

		throw new Error( `Visual Studio vcvars64.bat not found (vsPath=${vsPath})` );

	}

	const outExe = path.join( BUILD_DIR, 'casimir-vgeo.exe' );
	const moptLib = path.join( BUILD_DIR, 'meshoptimizer.lib' );
	const moptObjs = MOPT_SOURCES.map( ( s ) => path.join( OBJ_DIR, path.basename( s, '.cpp' ) + '.obj' ) );
	const appObjs = APP_SOURCES.map( ( s ) => path.join( OBJ_DIR, path.basename( s, '.cpp' ) + '.obj' ) );

	const q = ( p ) => `"${p}"`;
	const batPath = path.join( BUILD_DIR, 'build_vgeo.cmd' );
	const objOut = OBJ_DIR.replace( /\\/g, '/' ) + '/';
	const lines = [
		'@echo off',
		`call ${q( vcvars )} >nul || exit /b 1`,
		`cl /nologo /c /O2 /std:c++20 /EHsc /DNDEBUG /MD /MP /Fo${q( objOut )} ${MOPT_SOURCES.map( q ).join( ' ' )} || exit /b 1`,
		`lib /nologo /OUT:${q( moptLib )} ${moptObjs.map( q ).join( ' ' )} || exit /b 1`,
		`cl /nologo /c /O2 /std:c++20 /EHsc /DNDEBUG /MD /utf-8 /W4 /WX /MP /I${q( SRC_DIR )} /Fo${q( objOut )} ${APP_SOURCES.map( q ).join( ' ' )} || exit /b 1`,
		`link /nologo /OUT:${q( outExe )} ${appObjs.map( q ).join( ' ' )} ${q( moptLib )} || exit /b 1`,
	];
	fs.writeFileSync( batPath, lines.join( '\r\n' ) + '\r\n', 'utf8' );
	const res = spawnSync( 'cmd.exe', [ '/d', '/c', batPath ], { stdio: 'inherit', cwd: ROOT } );
	if ( res.status !== 0 ) process.exit( res.status ?? 1 );
	console.log( `[casimir-vgeo] Built ${outExe}` );

}

function buildPosix() {

	const outExe = path.join( BUILD_DIR, 'casimir-vgeo' );
	const args = [
		'-std=c++20', '-O3', '-DNDEBUG',
		'-I', SRC_DIR,
		...MOPT_SOURCES, ...APP_SOURCES,
		'-o', outExe,
	];
	const res = spawnSync( process.env.CXX || 'c++', args, { stdio: 'inherit', cwd: ROOT } );
	if ( res.status !== 0 ) process.exit( res.status ?? 1 );
	console.log( `[casimir-vgeo] Built ${outExe}` );

}

if ( process.platform === 'win32' ) buildWindowsMsvc();
else buildPosix();
