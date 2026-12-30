import test from 'node:test';
import assert from 'node:assert/strict';
import {
	BoxGeometry, Color, EmissiveLightTable, InstancedMesh, Matrix4, Mesh,
	MeshStandardMaterial, PlaneGeometry, Scene, Texture,
	AccelerationStructureManager, buildWalkerAliasTable, RT_LIGHT_SAMPLING_HLSL,
} from '../packages/three/index.mjs';
import { BinaryCommandEncoder, requestNativeDevice } from '../packages/gpu/index.mjs';
import { PathTracingPass } from '../packages/three/addons/passes/PathTracingPass.mjs';
import { buildPathTracingShader } from '../packages/three/addons/passes/PathTracingShader.mjs';
import { buildRestirDiShader } from '../packages/three/addons/passes/ReSTIRDIShader.mjs';
import { WorldLightGridPass } from '../packages/three/addons/passes/WorldLightGridPass.mjs';
import { WORLD_LIGHT_GRID_BUILD_HLSL } from '../packages/three/addons/passes/WorldLightGridShader.mjs';
import { ATROUS_COMPOSE_SHADER } from '../packages/three/addons/passes/ATrousDenoiseShader.mjs';

function makeMockDevice() {

	let nextHandle = 1;
	let nextSrv = 100;
	let nextUav = 200;
	const srvMap = new Map();
	const uavMap = new Map();
	return {
		isNative: true,
		buffers: [],
		writes: [],
		destroyed: [],
		dispatches: [],
		createBuffer( desc ) {

			const resource = { handle: nextHandle ++, ...desc };
			this.buffers.push( resource );
			srvMap.set( resource.handle, nextSrv ++ );
			uavMap.set( resource.handle, nextUav ++ );
			return resource;

		},
		createTexture( desc ) {

			const resource = { handle: nextHandle ++, ...desc };
			srvMap.set( resource.handle, nextSrv ++ );
			uavMap.set( resource.handle, nextUav ++ );
			return resource;

		},
		createShaderModule( desc ) {

			return { handle: nextHandle ++, ...desc };

		},
		createComputePipeline( desc ) {

			return { handle: nextHandle ++, ...desc };

		},
		getLastShaderDiag( shader ) {

			return { shaderHandle: shader?.handle ?? 0, ok: true, errorCount: 0 };

		},
		getAdapterInfo() {

			return { framesExecuted: 1 };

		},
		writeBuffer( resource, offset, data ) {

			this.writes.push( { handle: resource.handle, offset, floats: new Float32Array( data.buffer, data.byteOffset, data.byteLength / 4 ).slice() } );
			return true;

		},
		getDescriptorIndex( resource, view ) {

			if ( ! resource?.handle ) return 0;
			return view === 'uav' ? ( uavMap.get( resource.handle ) || 0 ) : ( srvMap.get( resource.handle ) || 0 );

		},
		destroy( resource ) {

			if ( resource?.handle ) this.destroyed.push( resource.handle );
			return true;

		},
	};

}

test( 'buildWalkerAliasTable produces exact discrete distribution across 200k Monte Carlo draws', () => {

	const weights = [ 0.5, 2.0, 5.5, 0.25, 1.75 ];
	const { prob, alias, totalWeight } = buildWalkerAliasTable( weights );
	assert.equal( Math.abs( totalWeight - 10.0 ) < 1e-6, true );
	assert.equal( prob.length, weights.length );
	assert.equal( alias.length, weights.length );

	// Deterministic LCG for repeatable Monte Carlo verification
	let state = 0x12345678;
	const rand = () => {

		state = ( Math.imul( state, 1664525 ) + 1013904223 ) >>> 0;
		return ( state & 0x00ffffff ) / 16777216;

	};

	const counts = new Uint32Array( weights.length );
	const samples = 200000;
	for ( let i = 0; i < samples; i ++ ) {

		const bucket = Math.min( Math.floor( rand() * weights.length ), weights.length - 1 );
		const idx = rand() < prob[ bucket ] ? bucket : alias[ bucket ];
		counts[ idx ] ++;

	}

	for ( let i = 0; i < weights.length; i ++ ) {

		const expected = weights[ i ] / totalWeight;
		const empirical = counts[ i ] / samples;
		assert.equal( Math.abs( empirical - expected ) < 0.008, true,
			`Bucket ${i}: expected ${expected}, got ${empirical}` );

	}

	const empty = buildWalkerAliasTable( [] );
	assert.equal( empty.totalWeight, 0 );
	assert.equal( empty.prob.length, 0 );

} );

test( 'EmissiveLightTable extracts flux-weighted triangles, skips emissiveMap, caches signature, and avoids empty allocation', () => {

	const device = makeMockDevice();
	const table = new EmissiveLightTable( device );

	// 1. Empty / non-emissive scene performs zero GPU allocations.
	const emptyScene = new Scene();
	emptyScene.add( new Mesh( new BoxGeometry( 1, 1, 1 ), new MeshStandardMaterial( { color: 0xffffff } ) ) );
	emptyScene.updateMatrixWorld( true );
	const emptySnap = table.sync( emptyScene );
	assert.equal( emptySnap.triangleCount, 0 );
	assert.equal( emptySnap.srvIndex, 0 );
	assert.equal( device.buffers.length, 0 );

	// 2. Scene with uniform emissive plane (2 tris), instanced emissive plane (2x2=4 tris),
	//    and an emissiveMap mesh (must be skipped to guarantee exact MIS parity).
	const scene = new Scene();
	const panelMat = new MeshStandardMaterial( {
		color: 0x000000,
		emissive: new Color( 1, 1, 1 ),
		emissiveIntensity: 4,
	} );
	const panel = new Mesh( new PlaneGeometry( 2, 1 ), panelMat ); // area = 2.0 (2 tris of area 1.0)
	panel.position.set( 0, 3, 0 );
	scene.add( panel );

	const instMat = new MeshStandardMaterial( {
		color: 0x000000,
		emissive: new Color( 1, 0, 0 ),
		emissiveIntensity: 2,
	} );
	const instMesh = new InstancedMesh( new PlaneGeometry( 1, 1 ), instMat, 2 );
	instMesh.setMatrixAt( 0, new Matrix4().makeTranslation( - 2, 1, 0 ) );
	instMesh.setMatrixAt( 1, new Matrix4().makeTranslation( 2, 1, 0 ) );
	scene.add( instMesh );

	const mappedMat = new MeshStandardMaterial( {
		emissive: new Color( 1, 1, 1 ),
		emissiveIntensity: 10,
		emissiveMap: new Texture(),
	} );
	scene.add( new Mesh( new PlaneGeometry( 1, 1 ), mappedMat ) );

	scene.updateMatrixWorld( true );
	const snap1 = table.sync( scene );
	assert.equal( snap1.triangleCount, 6 );
	assert.equal( snap1.srvIndex > 0, true );
	assert.equal( device.writes.length, 1 );

	// Expected flux: panel (area 2 * lum 4 * PI) + 2 instances (2 * area 1 * (0.2126*2) * PI)
	const expectedFlux = ( 2 * 4 + 2 * ( 2 * 0.2126 ) ) * Math.PI;
	assert.equal( Math.abs( snap1.totalFlux - expectedFlux ) < 1e-3, true );

	// Header slot 0 carries triangleCount in uint[0] and totalFlux in float[1]
	const headerFloats = device.writes[ 0 ].floats;
	const headerUints = new Uint32Array( headerFloats.buffer );
	assert.equal( headerUints[ 0 ], 6 );
	assert.equal( Math.abs( headerFloats[ 1 ] - expectedFlux ) < 1e-3, true );

	// 3. Re-syncing unchanged scene performs 0 additional uploads.
	const snap2 = table.sync( scene );
	assert.equal( snap2.signature, snap1.signature );
	assert.equal( device.writes.length, 1 );

	table.dispose();
	assert.equal( device.destroyed.includes( snap1.buffer.handle ), true );

} );

test( 'WorldLightGridPass packs bounds, keeps unbounded lights in global mask, and publishes bindless SRV', async () => {

	assert.match( WORLD_LIGHT_GRID_BUILD_HLSL, /isDirectional \|\| range <= 0\.0f/ );
	assert.match( WORLD_LIGHT_GRID_BUILD_HLSL, /SetBit128\(globalMask, i\)/ );
	assert.match( RT_LIGHT_SAMPLING_HLSL, /WaveActiveBitOr\(cellMask\.x\)/ );

	const device = makeMockDevice();
	const gridPass = new WorldLightGridPass( {
		dimX: 16, dimY: 8, dimZ: 16,
		boundsMin: [ - 16, - 8, - 16 ],
		boundsMax: [ 16, 8, 16 ],
	} );
	const renderer = { _worldLightGrid: null };
	await gridPass.compile( device, renderer );

	assert.equal( gridPass.totalCells, 16 * 8 * 16 );
	assert.equal( gridPass.gridBuffer.sizeBytes, ( 3 + 16 * 8 * 16 ) * 16 );
	assert.equal( gridPass.gridSrvIndex > 0, true );
	assert.equal( renderer._worldLightGrid, gridPass );

	let dispatched = null;
	const encoder = {
		barriers: [],
		barrier( list ) {

			this.barriers.push( list );

		},
		dispatchCompute( desc ) {

			dispatched = desc;

		},
	};
	const renderState = {};
	gridPass.beforeRender( { renderer } );
	gridPass.record( encoder, { lights: { count: 42, srvIndex: 77 }, renderState } );
	assert.equal( renderState.worldLightGrid, gridPass );
	assert.equal( dispatched !== null, true );
	assert.equal( dispatched.constants[ 0 ], 77 );
	assert.equal( dispatched.constants[ 2 ], 42 );
	assert.equal( dispatched.constants[ 3 ], 16 * 8 * 16 );
	const floats = new Float32Array( dispatched.constants.buffer );
	assert.equal( floats[ 8 ], - 16 );
	assert.equal( floats[ 11 ], 2 ); // cellSizeX = 32 / 16
	assert.equal( encoder.barriers.length, 2 );

	gridPass.dispose();
	assert.equal( renderer._worldLightGrid, null );

} );

test( 'PathTracingPass preserves default zero-regression contract and encodes atomic flags cleanly', () => {

	const defaultPass = new PathTracingPass();
	assert.equal( defaultPass.primaryVisibility, 'ray' );
	assert.equal( defaultPass.accumulation, 'progressive' );
	assert.equal( defaultPass.lightCandidates, 8 );
	assert.equal( defaultPass.sampleEmissiveLights, true );
	assert.equal( defaultPass.useWorldRadianceCache, false );
	assert.equal( defaultPass.emissiveLightTable, null );
	assert.equal( defaultPass.worldLightGrid, null );

	// Verify shared developer-owned EmissiveLightTable is NOT disposed by PathTracingPass.dispose()
	const device = makeMockDevice();
	const sharedTable = new EmissiveLightTable( device );
	let sharedDisposed = false;
	const origDispose = sharedTable.dispose.bind( sharedTable );
	sharedTable.dispose = () => {

		sharedDisposed = true;
		origDispose();

	};

	const customPass = new PathTracingPass( {
		primaryVisibility: 'gbuffer',
		accumulation: 'none',
		lightCandidates: 16,
		emissiveLightTable: sharedTable,
		useWorldRadianceCache: true,
	} );
	assert.equal( customPass.primaryVisibility, 'gbuffer' );
	assert.equal( customPass.accumulation, 'none' );
	assert.equal( customPass.lightCandidates, 16 );
	assert.equal( customPass.useWorldRadianceCache, true );
	customPass.dispose();
	assert.equal( sharedDisposed, false );
	sharedTable.dispose();

	// Verify neutral shader contracts (Streaming RIS, Walker Alias MIS, environment parity, SHaRC tail)
	const ptShader = buildPathTracingShader();
	assert.match( ptShader, /RTStreamingRisAnalytic\(/ );
	assert.match( ptShader, /RTSampleEmissiveAlias\(/ );
	assert.match( ptShader, /RTPowerHeuristic\(/ );
	assert.match( ptShader, /RTEmissiveHitSolidAnglePdf\(/ );
	assert.match( ptShader, /RTEnvironmentRadiance\(direction, roughness\)/ );
	assert.match( ptShader, /SHARCQuery\(s\.position, N, cameraPosition\.xyz\)/ );

	const diShader = buildRestirDiShader();
	assert.match( diShader, /RTProxyBrdfWeight\(/ );
	assert.match( diShader, /RTQueryWorldLightGrid\(/ );
	assert.match( diShader, /\(proxySum \/ chosenProxy\) \* exactPdf/ );

	// Guard against undeclared cameraPosition regression in ATrousCompose
	assert.match( ATROUS_COMPOSE_SHADER, /bool isRevZ = camera\.w > 0\.5f;/ );
	assert.doesNotMatch( ATROUS_COMPOSE_SHADER, /\bcameraPosition\b/ );

} );

test( 'PathTracingPass.record packs primaryVisibility, accumulation, lightCandidates, emissiveSrv, and lightGridSrv into cbuffer', async () => {

	const device = makeMockDevice();
	const scene = new Scene();
	const panel = new Mesh( new PlaneGeometry( 2, 2 ), new MeshStandardMaterial( {
		emissive: new Color( 1, 1, 1 ),
		emissiveIntensity: 3,
	} ) );
	scene.add( panel );
	scene.updateMatrixWorld( true );

	const gridPass = new WorldLightGridPass( { dimX: 8, dimY: 8, dimZ: 8 } );
	const renderer = {
		device,
		viewport: { width: 64, height: 64 },
		renderWidth: 64,
		renderHeight: 64,
		reversedDepthBuffer: true,
		gBuffer: {
			depth: device.createTexture( { width: 64, height: 64 } ),
			normalRoughness: device.createTexture( { width: 64, height: 64 } ),
			albedoMetallic: device.createTexture( { width: 64, height: 64 } ),
			motionVectors: device.createTexture( { width: 64, height: 64 } ),
		},
		accelerationStructures: {
			get() {

				return { tlas: { handle: 901 }, srvIndex: 55, instances: [] };

			},
		},
		gBufferPipeline: { table: { buffer: { handle: 902 }, srvIndex: 56, signature: 1 } },
		renderGraph: { passes: [] },
		_worldLightGrid: null,
		_worldRadianceCache: null,
	};

	await gridPass.compile( device, renderer );
	const ptPass = new PathTracingPass( {
		samplesPerFrame: 2,
		primaryVisibility: 'gbuffer',
		accumulation: 'none',
		lightCandidates: 12,
		sampleEmissiveLights: true,
		useWorldRadianceCache: true,
	} );
	await ptPass.compile( device, renderer );

	const encoder = {
		dispatched: null,
		barrier() {},
		dispatchCompute( desc ) {

			this.dispatched = desc;

		},
	};
	gridPass.beforeRender( { renderer } );
	ptPass.record( encoder, { scene, lights: { count: 4, srvIndex: 88 }, renderState: {} } );

	assert.equal( ptPass.sampleCount, 1 );
	assert.equal( encoder.dispatched !== null, true );
	const c14 = encoder.dispatched.constants[ 14 ];
	const c22 = encoder.dispatched.constants[ 22 ];
	assert.equal( c14 & 7, 2 );
	assert.equal( ( c14 & 0x10 ) !== 0, true ); // primaryVisibility === 'gbuffer'
	assert.equal( ( c14 & 0x20 ) !== 0, true ); // accumulation === 'none'
	assert.equal( ( c14 & 0x40 ) !== 0, true ); // useWorldRadianceCache === true
	assert.equal( ( c14 >> 8 ) & 0x3f, 12 );    // lightCandidates
	assert.equal( ( c14 >>> 16 ) > 0, true );   // emissiveSrvIndex
	assert.equal( c22 >>> 16, gridPass.gridSrvIndex ); // lightGridSrvIndex

	ptPass.dispose();
	gridPass.dispose();

} );

test( 'Wave 2 Async BVH binary encoding preserves ABI sizes and normalizes DXR 1.2 / SER / OMM adapter capabilities', () => {

	// 1. Neutral capability flags on fallback adapter (and normalization helper)
	const fallback = requestNativeDevice().getAdapterInfo();
	assert.equal( typeof fallback.features.dxr12, 'boolean' );
	assert.equal( typeof fallback.features.shaderExecutionReordering, 'boolean' );
	assert.equal( typeof fallback.features.opacityMicroMaps, 'boolean' );
	assert.equal( typeof fallback.features.asyncBvhBuild, 'boolean' );

	// 2. BinaryCommandEncoder.updateBLAS & updateTLAS pack bit 31 for queue='compute' with unchanged ABI sizes
	const enc = new BinaryCommandEncoder( { submit() { return true; } } );
	enc.updateBLAS( { handle: 5 }, {
		vertexBuffer: { handle: 1 }, vertexCount: 3, vertexStride: 12,
		indexBuffer: { handle: 2 }, indexCount: 3, geometryFlags: 1, queue: 'compute',
	} );
	enc.updateTLAS( { handle: 6 }, [
		{ blas: { handle: 5 }, instanceId: 0, mask: 0xff, flags: 0, transform: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ] },
	], { queue: 'compute' } );
	const bytes = enc.finish();
	const view = new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );

	// First command: header(8B) + CuGpuUpdateBlasPayload(36B) = 44B total
	const blasTotal = view.getUint32( 4, true );
	assert.equal( blasTotal, 44 );
	const blasGeomFlags = view.getUint32( 8 + 8 * 4, true );
	assert.equal( blasGeomFlags, ( 0x80000000 | 1 ) >>> 0 );

	// Second command: header(8B) + CuGpuCreateOrUpdateTlasPayload(12B) + 1*CuGpuTlasInstance(64B) = 84B total
	const tlasTotal = view.getUint32( blasTotal + 4, true );
	assert.equal( tlasTotal, 84 );
	const tlasBindlessToken = view.getUint32( blasTotal + 8 + 8, true );
	assert.equal( tlasBindlessToken, 0x80000000 >>> 0 );

	// 3. AccelerationStructureManager forwards queue='compute' on TLAS update when opted in
	const device = makeMockDevice();
	device.createBLAS = () => ( { handle: 501 } );
	device.createTLAS = () => ( { handle: 601 } );
	const mgr = new AccelerationStructureManager( device, {
		getGeometry() {

			return {
				attributes: new Map( [ [ 'position', {
					resource: { handle: 50 }, stride: 12, offset: 0, count: 3,
					attribute: { version: 0, gpuBuffer: { version: 0 } },
				} ] ] ),
				index: { resource: { handle: 51 }, offset: 0, count: 3, format: 'uint32' },
			};

		},
	} );
	const scene = new Scene();
	const mesh = new Mesh( new PlaneGeometry( 1, 1 ), new MeshStandardMaterial() );
	scene.add( mesh );
	scene.updateMatrixWorld( true );

	let recordedTlasOpts = null;
	const recEnc = {
		updateBLAS() {},
		updateTLAS( _tlas, _insts, opts ) { recordedTlasOpts = opts; },
	};
	mgr.setAsyncBuild( true );
	mgr.ensure( scene, { encoder: recEnc } );
	mesh.position.x = 2.5;
	scene.updateMatrixWorld( true );
	mgr.ensure( scene, { encoder: recEnc } );
	assert.deepEqual( recordedTlasOpts, { queue: 'compute' } );
	mgr.dispose();

} );
