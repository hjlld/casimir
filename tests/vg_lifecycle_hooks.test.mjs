import assert from 'node:assert/strict';
import test from 'node:test';
import {
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import {
	VG_PAGE_REQUEST_RING_BYTES,
	VirtualGeometryAsset,
	VirtualGeometryLifecycle,
	VirtualGeometryMesh,
	VirtualGeometryPass,
} from '@casimir-gpu/three/addons/virtual-geometry';

function makeReadbackBytes( requestCount, pageIdBase = 1, assetStreamId = 1 ) {

	const bytes = new Uint8Array( VG_PAGE_REQUEST_RING_BYTES );
	const view = new DataView( bytes.buffer );
	view.setUint32( 0, requestCount, true );
	for ( let i = 0; i < requestCount; i ++ ) {

		const base = 16 + i * 16;
		view.setUint32( base, assetStreamId, true );
		view.setUint32( base + 4, pageIdBase + i, true );
		view.setFloat32( base + 8, 8.0, true );
		view.setUint32( base + 12, 0, true );

	}

	return bytes;

}

function makeFakeDevice( readbackQueue = [] ) {

	let nextHandle = 1;
	let lastShaderHandle = 0;
	const device = {
		isNative: true,
		getAdapterInfo: () => ( {
			features: { meshShader: true, int64DescriptorHeapAtomics: true },
		} ),
		createShaderModule: () => {

			lastShaderHandle = nextHandle ++;
			return { handle: lastShaderHandle, kind: 'shader' };

		},
		getShaderDiagnostic: () => ( { ok: true, shaderHandle: lastShaderHandle, message: '' } ),
		getLastShaderDiag: () => ( { ok: true, shaderHandle: lastShaderHandle, message: '' } ),
		createComputePipeline: ( desc ) => ( { handle: nextHandle ++, kind: 'pipeline', type: 'compute', ...desc } ),
		createMeshPipeline: ( desc ) => ( { handle: nextHandle ++, kind: 'pipeline', type: 'mesh', ...desc } ),
		createBuffer: ( desc ) => ( { handle: nextHandle ++, kind: 'buffer', ...desc } ),
		createTexture: ( desc ) => ( { handle: nextHandle ++, kind: 'texture', ...desc } ),
		writeBuffer: () => true,
		getDescriptorIndex: ( res, kind = 'srv' ) => ( res?.handle ?? 0 ) * 2 + ( kind === 'uav' ? 1 : 0 ),
		readbackBufferAsync: () => {

			if ( readbackQueue.length > 0 ) {

				const entry = readbackQueue.shift();
				return typeof entry === 'function' ? entry() : Promise.resolve( entry );

			}

			return Promise.resolve( makeReadbackBytes( 0 ) );

		},
		pumpFrame: () => {},
		destroy: () => true,
	};
	return device;

}

function makeEncoder() {

	return {
		barrier() {},
		dispatchCompute() {},
		dispatchMesh() {},
		executeIndirect() {},
		beginRenderPass() {},
		setViewportScissor() {},
		endRenderPass() {},
	};

}

function makeFakeAsset( streamingMode = true, streamingPageCount = 4 ) {

	const totalPages = 1 + streamingPageCount;
	const pageDirectory = [];
	for ( let i = 0; i < totalPages; i ++ ) {

		pageDirectory.push( {
			pageId: i,
			fileOffset: i * 65536,
			compressedSize: 64,
			uncompressedSize: 64,
			compressionCodec: 0,
			clusterCount: 1,
		} );

	}

	const rawPages = new Map( [[ 0, new Uint8Array( 64 ) ]] );
	if ( ! streamingMode ) {

		for ( let i = 1; i < totalPages; i ++ ) rawPages.set( i, new Uint8Array( 64 ) );

	}

	return new VirtualGeometryAsset( {
		header: {
			version: 1,
			featureFlags: 0,
			rootPageCount: 1,
			streamingPageCount,
			totalGroupCount: 2,
			totalClusterCount: 4,
			bvhLevelCount: 2,
			materialSlotCount: 1,
			sourceTriangleCount: 100,
			boundsMin: [ - 1, - 1, - 1 ],
			boundsMax: [ 1, 1, 1 ],
			boundsCenter: [ 0, 0, 0 ],
			boundsRadius: 1.732,
			quantStep: 0.001,
			proxyVertexCount: 0,
			proxyIndexCount: 0,
		},
		pageDirectory,
		materials: [ { alphaMode: 0, alphaCutoff: 0.5, flags: 0 } ],
		bvhBytes: new Uint8Array( 64 ),
		groupTableBytes: new Uint8Array( 96 ),
		rawPages,
		sourceUri: null,
		streamingMode,
		fetchRange: streamingMode ? async () => new Uint8Array( 64 ) : null,
	} );

}

test( 'VG Lifecycle: supports both option callbacks, .on() listeners, and Promises across multi-wave streaming', async () => {

	const seenCallbacks = [];
	const seenListeners = [];
	const lifecycle = new VirtualGeometryLifecycle( {
		detailStableReadbacks: 3,
		onFirstPaint: ( e ) => seenCallbacks.push( [ 'fp', e.phase, e.isInitial ] ),
		onStreamingProgress: ( e ) => seenCallbacks.push( [ 'prog', e.phase, e.progress ] ),
		onDetailReady: ( e ) => seenCallbacks.push( [ 'ready', e.phase, e.isInitial, e.residentStreamingPages ] ),
	} );
	const unsub = lifecycle.on( 'detailReady', ( e ) => seenListeners.push( e.isInitial ) );

	const fpPromise = lifecycle.whenFirstPaint();
	const detailPromise = lifecycle.whenDetailReady();

	// Frame 0: root LOD recorded -> firstPaint fires, detailReady must stay pending.
	lifecycle.onFrameRecorded( {
		frame: 0,
		meshCount: 1,
		rootPages: 1,
		totalStreamingPages: 100,
		hasStreamingAssets: true,
		streamingStats: {
			residentStreamingPages: 0, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 0,
		},
	} );

	const fpEvent = await fpPromise;
	assert.equal( fpEvent.type, 'firstPaint' );
	assert.equal( fpEvent.phase, 'firstPaint' );
	assert.equal( fpEvent.isInitial, true );

	let settledEarly = false;
	detailPromise.then( () => {

		settledEarly = true;

	} );

	// Wave 1: GPU reports 4 missing pages -> must NOT resolve.
	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 1,
		rawRequestCount: 4,
		stats: { residentStreamingPages: 0, pendingRequests: 4, inFlightFetches: 2, readbacksCompleted: 1 },
	} );
	// Page commit on frame 3 resets consecutive idle counter.
	lifecycle.onStreamingActivity( {
		kind: 'commit',
		frameIndex: 3,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 1 },
	} );
	// Stale readback from frame 2 (<= commit frame 3) with 0 requests MUST NOT count as idle!
	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 2,
		rawRequestCount: 0,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 2 },
	} );
	await Promise.resolve();
	assert.equal( settledEarly, false );
	assert.equal( lifecycle.getState().consecutiveIdleReadbacks, 0 );

	// 2 fresh zero-request readbacks (frames 4, 5): still < 3 required!
	for ( const f of [ 4, 5 ] ) {

		lifecycle.onStreamingActivity( {
			kind: 'readback',
			frameIndex: f,
			rawRequestCount: 0,
			stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: f - 1 },
		} );

	}

	await Promise.resolve();
	assert.equal( settledEarly, false );

	// 3rd consecutive fresh zero-request readback (frame 6) -> detailReady fires!
	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 6,
		rawRequestCount: 0,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 5 },
	} );

	const detailEvent = await detailPromise;
	assert.equal( detailEvent.type, 'detailReady' );
	assert.equal( detailEvent.phase, 'ready' );
	assert.equal( detailEvent.isInitial, true );
	assert.equal( detailEvent.progress, 1 );
	assert.equal( detailEvent.residentStreamingPages, 4 );
	assert.deepEqual( seenListeners, [ true ] );
	assert.ok( seenCallbacks.some( ( c ) => c[ 0 ] === 'fp' ) );
	assert.ok( seenCallbacks.some( ( c ) => c[ 0 ] === 'prog' ) );
	assert.ok( seenCallbacks.some( ( c ) => c[ 0 ] === 'ready' && c[ 2 ] === true ) );

	// Immediate resolution once already ready.
	const cachedReady = await lifecycle.whenDetailReady();
	assert.equal( cachedReady.phase, 'ready' );
	assert.equal( cachedReady.isInitial, false );

	// Second convergence cycle after camera move (waitForNextCycle: true).
	// Advance recorded frame to 6 first so stale pre-teleport readbacks (<= 6) are rejected.
	lifecycle.onFrameRecorded( {
		frame: 6,
		meshCount: 1,
		rootPages: 1,
		totalStreamingPages: 100,
		hasStreamingAssets: true,
		streamingStats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 5 },
	} );
	unsub();
	const nextCycle = lifecycle.whenDetailReady( { waitForNextCycle: true, stableReadbacks: 2 } );
	assert.equal( lifecycle.getState().phase, 'streaming' );
	// Stale in-flight pre-teleport readbacks from frames 5 and 6 MUST NOT resolve nextCycle!
	for ( const staleFrame of [ 5, 6 ] ) {

		lifecycle.onStreamingActivity( {
			kind: 'readback',
			frameIndex: staleFrame,
			rawRequestCount: 0,
			stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: staleFrame },
		} );

	}

	assert.equal( lifecycle.getState().consecutiveIdleReadbacks, 0 );
	assert.equal( lifecycle.getState().phase, 'streaming' );

	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 7,
		rawRequestCount: 0,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 7 },
	} );
	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 8,
		rawRequestCount: 0,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 8 },
	} );
	const nextEvent = await nextCycle;
	assert.equal( nextEvent.isInitial, false );
	assert.equal( nextEvent.phase, 'ready' );
	// Unsubscribed listener should NOT have fired a second time.
	assert.deepEqual( seenListeners, [ true ] );

	// Dynamic mid-session streaming mesh addition automatically re-enters 'streaming'.
	lifecycle.onFrameRecorded( {
		frame: 9,
		meshCount: 2,
		rootPages: 2,
		totalStreamingPages: 180,
		hasStreamingAssets: true,
		streamingStats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 8 },
	} );
	assert.equal( lifecycle.getState().phase, 'streaming' );
	const addedMeshReady = lifecycle.whenDetailReady( { stableReadbacks: 1 } );
	lifecycle.onStreamingActivity( {
		kind: 'readback',
		frameIndex: 9,
		rawRequestCount: 0,
		stats: { residentStreamingPages: 4, pendingRequests: 0, inFlightFetches: 0, readbacksCompleted: 9 },
	} );
	assert.equal( ( await addedMeshReady ).phase, 'ready' );

} );

test( 'VG Lifecycle: supports timeoutMs, AbortSignal, and clean dispose rejection', async () => {

	const lifecycle = new VirtualGeometryLifecycle();
	await assert.rejects(
		lifecycle.whenFirstPaint( { timeoutMs: 15 } ),
		/Timed out waiting for VirtualGeometry firstPaint/,
	);

	const ac = new AbortController();
	const abortedWait = lifecycle.whenDetailReady( { signal: ac.signal } );
	ac.abort();
	await assert.rejects( abortedWait, ( err ) => err.name === 'AbortError' );

	const pendingOnDispose = lifecycle.whenDetailReady();
	lifecycle.dispose();
	await assert.rejects( pendingOnDispose, /disposed/ );

} );

test( 'VG Lifecycle: VirtualGeometryPass integrates resident fast-path and streaming convergence end-to-end', async () => {

	// 1. Resident (non-streaming) asset resolves firstPaint + detailReady on Frame 0.
	const residentEvents = [];
	const residentPass = new VirtualGeometryPass( {
		enableStreaming: false,
		onFirstPaint: ( e ) => residentEvents.push( e.type ),
		onDetailReady: ( e ) => residentEvents.push( e.type ),
	} );
	await residentPass.compile( makeFakeDevice() );
	const scene1 = new Scene();
	const camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	camera.position.set( 0, 0, 5 );
	camera.updateMatrixWorld();
	scene1.add( new VirtualGeometryMesh( makeFakeAsset( false, 0 ) ) );
	const resFp = residentPass.whenFirstPaint();
	const resDetail = residentPass.whenDetailReady();
	residentPass.record( makeEncoder(), {
		scene: scene1, camera, viewport: { width: 64, height: 64 },
		renderer: { info: { render: { frame: 0 } } },
	} );
	assert.equal( ( await resFp ).phase, 'ready' );
	assert.equal( ( await resDetail ).progress, 1 );
	assert.deepEqual( residentEvents, [ 'firstPaint', 'detailReady' ] );
	residentPass.dispose();

	// 2. Streaming asset waits for GPU feedback readbacks to fetch missing page and stabilize.
	const streamAsset = makeFakeAsset( true, 2 );
	const readbacks = [
		makeReadbackBytes( 1, 1, streamAsset.id ),
		makeReadbackBytes( 0 ),
		makeReadbackBytes( 0 ),
	];
	const streamEvents = [];
	const streamPass = new VirtualGeometryPass( {
		enableStreaming: true,
		detailStableReadbacks: 2,
		onFirstPaint: () => streamEvents.push( 'firstPaint' ),
		onDetailReady: ( e ) => streamEvents.push( `detailReady:${e.residentStreamingPages}` ),
	} );
	await streamPass.compile( makeFakeDevice( readbacks ) );
	const scene2 = new Scene();
	scene2.add( new VirtualGeometryMesh( streamAsset ) );
	const detailDone = streamPass.whenDetailReady( { timeoutMs: 2000 } );

	// Standalone record() without renderer.info.render.frame still advances monotonic frames cleanly.
	for ( let frame = 0; frame < 6; frame ++ ) {

		streamPass.record( makeEncoder(), {
			scene: scene2, camera, viewport: { width: 64, height: 64 },
		} );
		await new Promise( ( r ) => setTimeout( r, 10 ) );

	}

	const finalDetail = await detailDone;
	assert.equal( finalDetail.phase, 'ready' );
	assert.equal( finalDetail.residentStreamingPages, 1 );
	assert.equal( finalDetail.progress, 1 );
	assert.deepEqual( streamEvents, [ 'firstPaint', 'detailReady:1' ] );
	streamPass.dispose();

} );
