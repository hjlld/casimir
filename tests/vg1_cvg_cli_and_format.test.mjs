import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	CVG_DISK_ALIGNMENT,
	CVG_FILE_MAGIC,
	CVG_PAGE_MAGIC,
	CVG_VERSION,
	CvgCompressionCodec,
	CvgFeatureFlag,
	parseCvgClusterDescriptors,
	parseCvgHeader,
	parseCvgMaterialTable,
	parseCvgPageDirectory,
	parseCvgPageHeader,
} from '../packages/three/addons/virtual-geometry/CvgFormat.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const DSTORAGE_DIR = path.resolve( ROOT, '..', 'engine', 'storage', 'dstorage_sdk', 'bin', 'x64' );

test( 'VG-1: casimir-vgeo CLI builds, verifies, and round-trips Raw & GDeflate .cvg containers with JS CvgFormat parser', () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary, 'casimir-vgeo native binary must be built before running VG-1 tests' );

	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg1-' ) );
	try {

		// 1. Procedural multi-material high-poly build (RAW mode) so JS parser can inspect page internals directly.
		const rawCvgPath = path.join( tmpDir, 'proc_raw.cvg' );
		const rawRun = spawnSync( binary, [
			'bench-gen', '--tris', '80000', '--materials', '3',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '4000',
			'--out', rawCvgPath, '--verify', '--json',
		], { encoding: 'utf8' } );
		assert.equal( rawRun.status, 0, rawRun.stderr || rawRun.stdout );
		const rawReport = JSON.parse( rawRun.stdout.trim() );
		assert.equal( rawReport.ok, true );
		assert.equal( rawReport.verified, true );
		assert.ok( rawReport.sourceTriangles >= 75000 );
		assert.ok( rawReport.totalClusters > 500 );
		assert.ok( rawReport.bvhLevels >= 2 );
		assert.ok( rawReport.rootPages >= 1 );
		assert.ok( rawReport.streamingPages >= 1 );
		assert.ok( rawReport.proxyTriangles > 0 && rawReport.proxyTriangles <= 6000 );

		// Parse with JS CvgFormat.mjs and assert exact byte-level parity with C++ CLI report.
		const rawFile = fs.readFileSync( rawCvgPath );
		const header = parseCvgHeader( rawFile );
		assert.equal( header.magic, CVG_FILE_MAGIC );
		assert.equal( header.version, CVG_VERSION );
		assert.equal( header.totalClusterCount, rawReport.totalClusters );
		assert.equal( header.totalGroupCount, rawReport.totalGroups );
		assert.equal( header.rootPageCount, rawReport.rootPages );
		assert.equal( header.streamingPageCount, rawReport.streamingPages );
		assert.equal( header.materialSlotCount, 3 );
		assert.ok( ( header.featureFlags & CvgFeatureFlag.HAS_PROXY_MESH ) !== 0 );

		const pageCount = header.rootPageCount + header.streamingPageCount;
		const pageDir = parseCvgPageDirectory(
			rawFile.subarray( header.sections.pageDirectory.offset,
				header.sections.pageDirectory.offset + header.sections.pageDirectory.sizeBytes ),
			pageCount,
		);
		assert.equal( pageDir.length, pageCount );
		for ( const entry of pageDir ) {

			assert.equal( entry.fileOffset % CVG_DISK_ALIGNMENT, 0, 'Every page must be 4KB aligned' );
			assert.equal( entry.compressionCodec, CvgCompressionCodec.RAW );

		}

		const mats = parseCvgMaterialTable(
			rawFile.subarray( header.sections.materialTable.offset,
				header.sections.materialTable.offset + header.sections.materialTable.sizeBytes ),
			header.materialSlotCount,
		);
		assert.equal( mats.length, 3 );
		assert.equal( mats[ 0 ].name, 'proc_mat_0' );

		// Inspect root page 0 and first streaming page in JS.
		const p0 = pageDir[ 0 ];
		const p0Bytes = rawFile.subarray( p0.fileOffset, p0.fileOffset + p0.uncompressedSize );
		const p0Header = parseCvgPageHeader( p0Bytes );
		assert.equal( p0Header.magic, CVG_PAGE_MAGIC );
		assert.equal( p0Header.pageId, 0 );
		const p0Clusters = parseCvgClusterDescriptors( p0Bytes, p0Header );
		assert.equal( p0Clusters.length, p0.clusterCount );
		assert.ok( p0Clusters.every( ( c ) => c.vertexCount <= 64 && c.triangleCount <= 124 ) );

		// 2. Test OBJ importer round-trip + optional DirectStorage GDeflate compression when DLL is present.
		const objPath = path.join( tmpDir, 'tetra_grid.obj' );
		const lines = [ 'usemtl stone' ];
		const n = 24;
		for ( let y = 0; y <= n; y ++ ) {

			for ( let x = 0; x <= n; x ++ ) {

				lines.push( `v ${x * 0.1} ${Math.sin( x * 0.3 ) * Math.cos( y * 0.3 )} ${y * 0.1}` );
				lines.push( `vt ${x / n} ${y / n}` );

			}

		}

		for ( let y = 0; y < n; y ++ ) {

			for ( let x = 0; x < n; x ++ ) {

				const a = y * ( n + 1 ) + x + 1;
				const b = a + 1;
				const c = ( y + 1 ) * ( n + 1 ) + x + 1;
				const d = c + 1;
				lines.push( `f ${a}/${a} ${c}/${c} ${b}/${b}` );
				lines.push( `f ${b}/${b} ${c}/${c} ${d}/${d}` );

			}

		}

		fs.writeFileSync( objPath, lines.join( '\n' ), 'utf8' );
		const objCvgPath = path.join( tmpDir, 'tetra_grid.cvg' );
		const hasDStorage = fs.existsSync( path.join( DSTORAGE_DIR, 'dstorage.dll' ) );
		const objArgs = [
			'build', objPath, '--out', objCvgPath,
			'--compress', hasDStorage ? 'gdeflate' : 'none',
			'--verify', '--json',
		];
		if ( hasDStorage ) objArgs.push( '--dstorage-dir', DSTORAGE_DIR );
		const objRun = spawnSync( binary, objArgs, { encoding: 'utf8' } );
		assert.equal( objRun.status, 0, objRun.stderr || objRun.stdout );
		const objReport = JSON.parse( objRun.stdout.trim() );
		assert.equal( objReport.ok, true );
		assert.equal( objReport.verified, true );
		if ( hasDStorage ) {

			assert.ok( objReport.gdeflatePages > 0, 'Expected GDeflate-compressed pages when dstorage.dll is present' );
			assert.ok( objReport.compressionRatio < 0.9, `Expected compression ratio < 0.9, got ${objReport.compressionRatio}` );

		}

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
