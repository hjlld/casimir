import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	PLATFORM_PACKAGES,
	resolvePlatformPackageName,
	resolveVgeoBinary,
} from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

const ROOT = path.resolve( import.meta.dirname, '..' );

test( 'VG-8: @casimir-gpu/three/addons/virtual-geometry package export resolves complete public API surface', async () => {

	const threePkg = JSON.parse( fs.readFileSync( path.join( ROOT, 'packages', 'three', 'package.json' ), 'utf8' ) );
	assert.deepEqual( threePkg.exports[ './addons/virtual-geometry' ], {
		types: './addons/virtual-geometry/index.d.ts',
		import: './addons/virtual-geometry/index.mjs',
	} );

	const vg = await import( '@casimir-gpu/three/addons/virtual-geometry' );
	for ( const symbol of [
		'CvgFeatureFlag',
		'GpuPagePool',
		'HzbPyramid',
		'PageStreamingManager',
		'VirtualGeometryAsset',
		'VirtualGeometryLoader',
		'VirtualGeometryMaterialTable',
		'VirtualGeometryMaterialBins',
		'VisBufferHLSLNodeBuilder',
		'VirtualGeometryMesh',
		'InstancedVirtualGeometryMesh',
		'SkinnedVirtualGeometryMesh',
		'ProxyBlasBackend',
		'probeClusterAccelerationBackend',
		'VirtualGeometryLifecycle',
		'VirtualGeometryPass',
		'buildReversedZViewProj',
	] ) {

		assert.ok( vg[ symbol ] !== undefined, `Missing public export ${symbol}` );

	}

} );

test( 'VG-8: @casimir-gpu/vgeo-cli npm optionalDependencies alignment and full CLI JSON round-trip', () => {

	const rootPkg = JSON.parse( fs.readFileSync( path.join( ROOT, 'package.json' ), 'utf8' ) );
	const cliPkg = JSON.parse( fs.readFileSync( path.join( ROOT, 'tools', 'casimir-vgeo', 'package.json' ), 'utf8' ) );
	assert.equal( cliPkg.version, rootPkg.version );
	for ( const [ key, pkgName ] of Object.entries( PLATFORM_PACKAGES ) ) {

		assert.equal( cliPkg.optionalDependencies[ pkgName ], rootPkg.version );
		const [ plat, arch ] = key.split( '-' );
		assert.equal( resolvePlatformPackageName( plat, arch ), pkgName );

	}

	const bin = resolveVgeoBinary();
	assert.ok( bin, 'Expected native casimir-vgeo binary' );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg8-cli-' ) );
	try {

		const outPath = path.join( tmpDir, 'release_check.cvg' );
		const buildRes = spawnSync( bin, [
			'bench-gen', '--tris', '20000', '--materials', '2', '--skinned', '--bones', '16',
			'--page-size', '64k', '--compress', 'none', '--verify', '--json', '--out', outPath,
		], { encoding: 'utf8' } );
		assert.equal( buildRes.status, 0, buildRes.stderr );
		const buildJson = JSON.parse( buildRes.stdout.trim() );
		assert.equal( buildJson.ok, true );
		assert.equal( buildJson.verified, true );

		const verifyRes = spawnSync( bin, [ 'verify', outPath, '--json' ], { encoding: 'utf8' } );
		assert.equal( verifyRes.status, 0, verifyRes.stderr );
		const verifyJson = JSON.parse( verifyRes.stdout.trim() );
		assert.equal( verifyJson.ok, true );
		assert.equal( verifyJson.errorCount, 0 );

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-8: 4 progressive examples exist with clean import maps and zero closed-source leaks in virtual-geometry addon', () => {

	const expectedExamples = [
		'vg_01_static_sculpture.html',
		'vg_02_streaming_city.html',
		'vg_03_tsl_wpo_forest.html',
		'vg_04_skinned_character_dxr_dlss.html',
	];
	for ( const name of expectedExamples ) {

		const full = path.join( ROOT, 'examples', name );
		assert.ok( fs.existsSync( full ), `Missing example ${name}` );
		const html = fs.readFileSync( full, 'utf8' );
		assert.ok( html.includes( '<script type="importmap">' ), `${name} missing importmap` );
		assert.ok( html.includes( '@casimir-gpu/three/addons/virtual-geometry' ), `${name} missing virtual-geometry import` );
		assert.equal( /[\u4e00-\u9fff]/.test( html ), false, `${name} must use English UI copy only` );

	}

	// Ensure zero closed-source engine identifiers leaked into open_sdk virtual-geometry addon.
	const vgDir = path.join( ROOT, 'packages', 'three', 'addons', 'virtual-geometry' );
	const joltPrefix = [ 'JPH', '::' ].join( '' );
	const forbidden = new RegExp( `\\b(${joltPrefix}|cu_gpu_cmd_ipc|dx12_native_gpu_executor|chromeUnlimited|window\\.casimir)\\b` );
	for ( const file of fs.readdirSync( vgDir ) ) {

		const text = fs.readFileSync( path.join( vgDir, file ), 'utf8' );
		assert.equal( forbidden.test( text ), false, `Closed-source or forbidden reference detected in ${file}` );

	}

} );
