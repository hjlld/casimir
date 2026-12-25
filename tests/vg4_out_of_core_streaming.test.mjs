import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PerspectiveCamera, Scene } from '@casimir-gpu/three';
import {
	GpuPagePool,
	INVALID_PAGE_SLOT,
	PageStreamingManager,
	VG_PAGE_REQUEST_RING_BYTES,
	VG_TOUCHED_BITSET_OFFSET,
	VirtualGeometryAsset,
	VirtualGeometryLoader,
	VirtualGeometryMesh,
	VirtualGeometryPass,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

function makeMockDevice( { directStorage = false, readbackHook = null } = {} ) {

	let nextHandle = 10;
	const directCalls = [];
	const compiledShaders = [];
	const writes = [];
	const device = {
		isNative: true,
		directCalls,
		writes,
		getAdapterInfo() {

			return {
				valid: true,
				features: { meshShader: true, bindlessSm66: true, int64DescriptorHeapAtomics: true },
				apiSupport: { meshShader: true, bindlessSm66: true },
			};

		},
		createBuffer( desc ) {

			return { handle: nextHandle ++, kind: 'buffer', ...desc };

		},
		createTexture( desc ) {

			return { handle: nextHandle ++, kind: 'texture', ...desc };

		},
		writeBuffer( buf, offset, data ) {

			writes.push( { handle: buf.handle, label: buf.label, offset, byteLength: data.byteLength } );
			return true;

		},
		createShaderModule( desc ) {

			const mod = { handle: nextHandle ++, kind: 'shader', ...desc };
			compiledShaders.push( mod );
			return mod;

		},
		getShaderDiagnostic( shader ) {

			return { shaderHandle: shader?.handle ?? 0, ok: true, pending: false, message: '' };

		},
		getLastShaderDiag() {

			const last = compiledShaders.at( - 1 );
			return { shaderHandle: last?.handle ?? 0, ok: true, pending: false, message: '' };

		},
		createComputePipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'compute', ...desc };

		},
		createMeshPipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'mesh', ...desc };

		},
		getDescriptorIndex( resource, viewKind = 'srv' ) {

			return ( resource?.handle ?? 0 ) * 2 + ( viewKind === 'uav' ? 1 : 0 );

		},
		readbackBufferAsync( buf, offset, sizeBytes ) {

			if ( readbackHook ) return readbackHook( buf, offset, sizeBytes );
			return Promise.resolve( new Uint8Array( sizeBytes ) );

		},
		pumpFrame() {},
		destroy() {

			return true;

		},
	};
	if ( directStorage ) {

		device.loadAssetToBuffer = ( uri, dest, opts ) => {

			directCalls.push( { uri, destHandle: dest.handle, ...opts } );
			return true;

		};

		device.loadAssetToTexture = () => true;

	}

	return device;

}

function makeFeedbackBuffer( requests, touchedSlots = [] ) {

	const bytes = new Uint8Array( VG_PAGE_REQUEST_RING_BYTES );
	const view = new DataView( bytes.buffer );
	view.setUint32( 0, requests.length, true );
	for ( let i = 0; i < requests.length; i ++ ) {

		const base = 16 + i * 16;
		view.setUint32( base, requests[ i ].assetStreamId, true );
		view.setUint32( base + 4, requests[ i ].pageId, true );
		view.setFloat32( base + 8, requests[ i ].errorPx, true );
		view.setUint32( base + 12, 0, true );

	}

	for ( const packedSlot of touchedSlots ) {

		const bit = ( ( ( packedSlot >>> 20 ) << 11 ) | ( packedSlot & 0x7ff ) ) & 32767;
		const off = VG_TOUCHED_BITSET_OFFSET + ( bit >>> 5 ) * 4;
		view.setUint32( off, view.getUint32( off, true ) | ( 1 << ( bit & 31 ) ), true );

	}

	return bytes;

}

async function startRangeServer( fileBytes ) {

	let rangeRequests = 0;
	let totalBytesServed = 0;
	const server = http.createServer( ( req, res ) => {

		const range = req.headers.range;
		if ( range ) {

			const match = /^bytes=(\d+)-(\d+)$/.exec( range );
			if ( match ) {

				const start = Number( match[ 1 ] );
				const end = Math.min( fileBytes.byteLength - 1, Number( match[ 2 ] ) );
				const slice = fileBytes.subarray( start, end + 1 );
				rangeRequests ++;
				totalBytesServed += slice.byteLength;
				res.writeHead( 206, {
					'Content-Type': 'application/octet-stream',
					'Content-Range': `bytes ${start}-${end}/${fileBytes.byteLength}`,
					'Content-Length': String( slice.byteLength ),
				} );
				res.end( slice );
				return;

			}

		}

		totalBytesServed += fileBytes.byteLength;
		res.writeHead( 200, { 'Content-Length': String( fileBytes.byteLength ) } );
		res.end( fileBytes );

	} );
	await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
	const addr = server.address();
	return {
		url: `http://127.0.0.1:${addr.port}/scene.cvg`,
		getStats: () => ( { rangeRequests, totalBytesServed } ),
		close: () => new Promise( ( resolve ) => server.close( resolve ) ),
	};

}

test( 'VG-4: VirtualGeometryLoader streaming init + HTTP Range 206 + 2-frame safe LRU eviction under tight pool budget', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg4-http-' ) );
	let server = null;
	try {

		const cvgPath = path.join( tmpDir, 'stream.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '80000', '--materials', '2',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '1000',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const fileBytes = fs.readFileSync( cvgPath );
		server = await startRangeServer( fileBytes );

		// 1. Streaming load must fetch ONLY header + compact metadata + root pages via HTTP Range 206.
		const loader = new VirtualGeometryLoader( { mode: 'streaming' } );
		const asset = await loader.load( server.url );
		assert.equal( asset.streamingMode, true );
		assert.ok( asset.header.streamingPageCount >= 4, `Expected >=4 streaming pages, got ${asset.header.streamingPageCount}` );
		const initStats = server.getStats();
		assert.ok( initStats.rangeRequests >= 2 );
		assert.ok(
			initStats.totalBytesServed < fileBytes.byteLength,
			`Expected streaming init (${initStats.totalBytesServed}) < full file (${fileBytes.byteLength})`,
		);

		// 2. Upload into a tiny pool that fits ONLY rootPageCount + 2 streaming pages to force LRU churn.
		const device = makeMockDevice( { directStorage: false } );
		const slotSize = 131072;
		const rootCount = asset.header.rootPageCount;
		const maxSlots = rootCount + 2;
		const pool = new GpuPagePool( device, {
			budgetMB: 16, chunkBytes: maxSlots * slotSize, slotSizeBytes: slotSize,
		} );
		// Cap pool to exactly 1 chunk of maxSlots to enforce hard VRAM ceiling in test.
		pool.maxChunks = 1;
		pool.slotsPerChunk = maxSlots;
		pool.ensureInitialized();
		asset.uploadResident( device, pool );

		for ( let p = 0; p < rootCount; p ++ ) {

			assert.notEqual( asset.pageTable[ p ], INVALID_PAGE_SLOT, 'Root pages must be immediately resident' );

		}

		for ( let p = rootCount; p < asset.pageTable.length; p ++ ) {

			assert.equal( asset.pageTable[ p ], INVALID_PAGE_SLOT, 'Streaming pages must start non-resident' );

		}

		// 3. Stream 2 highest-priority pages first (1 page/frame rate limit verification).
		const streaming = new PageStreamingManager( device, pool, { maxPagesPerFrame: 2 } ).ensureInitialized();
		const streamId = streaming.registerAsset( asset );
		const pA = rootCount;
		const pB = rootCount + 1;
		const pC = rootCount + 2;

		streaming.ingestReadbackBytes( makeFeedbackBuffer( [
			{ assetStreamId: streamId, pageId: pA, errorPx: 12.5 },
			{ assetStreamId: streamId, pageId: pB, errorPx: 30.0 },
		] ), 1 );
		assert.equal( streaming.processPending( 1 ), 2 );
		await new Promise( ( r ) => setTimeout( r, 40 ) );
		assert.notEqual( asset.pageTable[ pA ], INVALID_PAGE_SLOT );
		assert.notEqual( asset.pageTable[ pB ], INVALID_PAGE_SLOT );
		assert.equal( streaming.getStats().httpRangeTransfers, 2 );

		// 4. Touch pB on frame 5 (making pA the LRU victim) and request pC while pool is full.
		// Root pages must NEVER be evicted, pA must be unmapped at frame 5, and slot becomes reusable at frame 7!
		const slotB = asset.pageTable[ pB ];
		streaming.ingestReadbackBytes( makeFeedbackBuffer( [
			{ assetStreamId: streamId, pageId: pC, errorPx: 50.0 },
		], [ slotB ] ), 5 );

		// Frame 5: pool full -> evicts pA immediately into 2-frame cooldown (cannot overwrite in-flight slot yet).
		assert.equal( streaming.processPending( 5 ), 0 );
		assert.equal( asset.pageTable[ pA ], INVALID_PAGE_SLOT, 'LRU victim pA must be unmapped on GPU immediately' );
		assert.notEqual( asset.pageTable[ pB ], INVALID_PAGE_SLOT, 'Touched page pB must be preserved' );
		for ( let p = 0; p < rootCount; p ++ ) {

			assert.notEqual( asset.pageTable[ p ], INVALID_PAGE_SLOT, 'Pinned root pages must never be evicted' );

		}

		// Frame 6: still inside 2-frame safety window -> slot not reclaimed yet.
		assert.equal( streaming.processPending( 6 ), 0 );
		assert.equal( asset.pageTable[ pC ], INVALID_PAGE_SLOT );

		// Frame 7: 2-frame cooldown elapsed -> slot reclaimed and pC streams in over HTTP Range!
		assert.equal( streaming.processPending( 7 ), 1 );
		await new Promise( ( r ) => setTimeout( r, 40 ) );
		assert.notEqual( asset.pageTable[ pC ], INVALID_PAGE_SLOT );
		assert.equal( streaming.getStats().evictedPages, 1 );
		assert.equal( streaming.getStats().httpRangeTransfers, 3 );

		streaming.dispose();
		asset.dispose( 8 );
		pool.dispose();

	} finally {

		if ( server ) await server.close();
		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-4: DirectStorage 1.2 fast path transfers compressed/raw pages directly into GpuPagePool chunks', () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg4-ds-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'local.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '60000', '--materials', '1',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '600',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );

		const asset = VirtualGeometryAsset.fromBuffer(
			fs.readFileSync( cvgPath ),
			'casimir-asset://models/local.cvg',
			{ streamingMode: true, fetchRange: null },
		);
		// Clear memory fetchRange to test native DirectStorage DMA transport path.
		asset.fetchRange = null;

		const device = makeMockDevice( { directStorage: true } );
		const pool = new GpuPagePool( device, { budgetMB: 32, slotSizeBytes: 131072 } ).ensureInitialized();
		asset.uploadResident( device, pool );

		const streaming = new PageStreamingManager( device, pool, { maxPagesPerFrame: 2 } ).ensureInitialized();
		const streamId = streaming.registerAsset( asset );
		const r = asset.header.rootPageCount;
		streaming.ingestReadbackBytes( makeFeedbackBuffer( [
			{ assetStreamId: streamId, pageId: r, errorPx: 4.0 },
			{ assetStreamId: streamId, pageId: r + 1, errorPx: 95.0 },
			{ assetStreamId: streamId, pageId: r + 2, errorPx: 25.0 },
		] ), 1 );

		// maxPagesPerFrame = 2 must dispatch highest screen error pages first (r+1 then r+2).
		assert.equal( streaming.processPending( 1 ), 2 );
		assert.equal( device.directCalls.length, 2 );
		assert.equal( device.directCalls[ 0 ].fileOffset, asset.pageDirectory[ r + 1 ].fileOffset );
		assert.equal( device.directCalls[ 1 ].fileOffset, asset.pageDirectory[ r + 2 ].fileOffset );
		assert.notEqual( asset.pageTable[ r + 1 ], INVALID_PAGE_SLOT );
		assert.notEqual( asset.pageTable[ r + 2 ], INVALID_PAGE_SLOT );
		assert.equal( asset.pageTable[ r ], INVALID_PAGE_SLOT );
		assert.equal( streaming.getStats().directStorageTransfers, 2 );

		streaming.dispose();
		asset.dispose( 2 );
		pool.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-4: VirtualGeometryPass wires ClearPageSeenCS, feedback UAVs, and 3-frame non-blocking async readback cap', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg4-pass-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'pass.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '12000', '--materials', '1',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '500',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );

		const pendingResolvers = [];
		const device = makeMockDevice( {
			readbackHook: ( _buf, _off, sizeBytes ) => new Promise( ( resolve ) => {

				pendingResolvers.push( () => resolve( new Uint8Array( sizeBytes ) ) );

			} ),
		} );
		const pass = new VirtualGeometryPass( { pagePoolBudgetMB: 32, enableStreaming: true } );
		await pass.compile( device );
		const asset = VirtualGeometryAsset.fromBuffer( fs.readFileSync( cvgPath ), null, { streamingMode: true } );
		const scene = new Scene();
		scene.add( new VirtualGeometryMesh( asset ) );
		scene.updateMatrixWorld( true );
		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 8 );
		camera.lookAt( 0, 0, 0 );

		const ops = [];
		const encoder = {
			barrier() {},
			dispatchCompute( d ) {

				ops.push( { op: 'dispatchCompute', pipeline: d.pipeline, workgroups: d.workgroups, constants: d.constants } );

			},
			executeIndirect( d ) {

				ops.push( { op: 'executeIndirect', argsOffsetBytes: d.argsOffsetBytes, constants: d.constants } );

			},
			beginRenderPass() {},
			setViewportScissor() {},
			endRenderPass() {},
		};

		// Record 5 consecutive frames without resolving GPU readbacks -> must cap at 3 in-flight readbacks (zero stall).
		for ( let frame = 1; frame <= 5; frame ++ ) {

			pass.record( encoder, {
				scene, camera,
				frameTarget: { handle: 700, width: 640, height: 360 },
				viewport: { width: 640, height: 360 },
				renderer: { clearColor: 0x101822, info: { render: { frame } } },
				renderState: {},
			} );

		}

		assert.equal( pendingResolvers.length, 3, 'Async readback ring must cap at 3 in-flight readbacks' );
		assert.equal( pass.streaming.getStats().activeReadbacks, 3 );
		assert.ok( ops.some( ( o ) => o.op === 'dispatchCompute' && o.workgroups[ 0 ] === 64 ) );
		const cullGroupsOp = ops.find( ( o ) => o.op === 'executeIndirect' && o.argsOffsetBytes === 32 );
		assert.equal( cullGroupsOp.constants[ 34 ], pass.streaming.pageSeenUav );
		assert.equal( cullGroupsOp.constants[ 35 ], pass.streaming.pageRequestUav );

		// Resolve all 3 readbacks and verify clean drain.
		while ( pendingResolvers.length ) pendingResolvers.shift()();
		await new Promise( ( r ) => setTimeout( r, 10 ) );
		assert.equal( pass.streaming.getStats().activeReadbacks, 0 );
		assert.equal( pass.streaming.getStats().readbacksCompleted, 3 );

		asset.dispose( 6 );
		pass.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
