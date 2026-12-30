import assert from 'node:assert/strict';
import test from 'node:test';
import {
	BoxGeometry, Color, DirectionalLight, Matrix4, Mesh, MeshStandardNodeMaterial,
	NativeRenderer, PerspectiveCamera, Scene,
} from '@casimir-gpu/three';
import { GpuResourceCache } from '@casimir-gpu/three/renderer';
import { NodeMaterialRuntime } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { color } from '@casimir-gpu/three/tsl';
import { InstancedVirtualGeometryMesh } from '@casimir-gpu/three/addons/virtual-geometry/InstancedVirtualGeometryMesh.mjs';
import { VG_BATCH_STRIDE_BYTES, packAndUploadDrawBatches } from '@casimir-gpu/three/addons/virtual-geometry/VirtualGeometryPassPipeline.mjs';
import { OfflineExporter } from '@casimir-gpu/three/addons/exporters/OfflineExporter.mjs';
import { normalizeAudioTracks } from '@casimir-gpu/three/addons/exporters/OfflineExportValidation.mjs';
import { remapProjectionToD3D12 } from '../packages/three/src/internal/renderer/DepthConvention.mjs';

function createMockNodeDevice() {

	let next = 1;
	const writes = [];
	const createdBuffers = [];
	const createdTextures = [];
	return {
		isNative: true,
		backend: 'd3d12',
		writes,
		createdBuffers,
		createdTextures,
		createShaderModule( desc ) { return { handle: next ++, desc }; },
		getLastShaderDiag( s ) { return { shaderHandle: s.handle, ok: true, errorCount: 0 }; },
		getShaderReflection() {
			return {
				ok: true,
				inputs: [ { semanticName: 'POSITION', semanticIndex: 0 } ],
				cbuffers: [],
			};
		},
		createGraphicsPipeline( desc ) { return { handle: next ++, desc }; },
		createBuffer( desc ) { const b = { handle: next ++, ...desc }; createdBuffers.push( b ); return b; },
		createTexture( desc ) { const t = { handle: next ++, ...desc }; createdTextures.push( t ); return t; },
		writeBuffer( buffer, offset, data ) { writes.push( { buffer, offset, bytes: data.byteLength } ); return true; },
		getDescriptorIndex( res ) { return res.handle; },
		getLastError() { return { seq: 0, message: '' }; },
		destroy() {},
	};

}

test( 'Wave 4 D-09 + D-12: NodeMaterialRuntime batches per-frame uniforms into one ring writeBuffer and honors ready/compileAsync progress & AbortSignal', async () => {

	const device = createMockNodeDevice();
	const cache = new GpuResourceCache( device );
	const fakeRenderer = { device, cache, _uniforms: new Map(), _uniformEntries: new Set(), _previousModels: new Map(), renderWidth: 1280, renderHeight: 720 };
	const runtime = new NodeMaterialRuntime( device, cache, fakeRenderer );

	const scene = new Scene();
	scene.add( new DirectionalLight( 0xffffff, 2 ) );
	const cam = new PerspectiveCamera( 60, 16 / 9, 0.1, 100 );
	cam.updateMatrixWorld();
	const m1 = new Mesh( new BoxGeometry(), new MeshStandardNodeMaterial( { colorNode: color( 0xff0000 ) } ) );
	const m2 = new Mesh( new BoxGeometry(), new MeshStandardNodeMaterial( { colorNode: color( 0x00ff00 ) } ) );
	scene.add( m1, m2 );

	const progress = [];
	await runtime.ready( scene, cam, { concurrency: 2, onProgress: ( p ) => progress.push( p ) } );
	assert.equal( progress.length, 2 );
	assert.equal( progress[ 1 ].completed, 2 );
	assert.equal( progress[ 1 ].total, 2 );

	const ac = new AbortController();
	ac.abort();
	await assert.rejects( runtime.ready( scene, cam, { signal: ac.signal } ), ( err ) => err.name === 'AbortError' );

	// Ring-batched frame uploads: 2 NodeMaterial draws -> 1 writeBuffer call with 256B-aligned offsets
	device.writes.length = 0;
	const vp = new Float32Array( 16 );
	const frame = { scene, camera: cam, time: 0, deltaSeconds: 0.016, viewProj: vp, lights: { srvIndex: 0, count: 1 }, jitter: [ 0.25, - 0.25 ], renderWidth: 1280, renderHeight: 720 };
	runtime.beginUniformFrame();
	const d1 = runtime.prepareDraw( fakeRenderer, m1, m1.material, cache.getGeometry( m1 ), frame, false );
	const d2 = runtime.prepareDraw( fakeRenderer, m2, m2.material, cache.getGeometry( m2 ), frame, false );
	assert.equal( device.writes.length, 0 );
	const uploaded = runtime.flushUniformRing();
	assert.equal( uploaded, 512 );
	assert.equal( device.writes.length, 1 );
	assert.equal( d1.cbvHandles[ 0 ], d2.cbvHandles[ 0 ] );
	assert.equal( d1.cbvOffsets[ 0 ], 0 );
	assert.equal( d2.cbvOffsets[ 0 ], 256 );

} );

test( 'Wave 4 D-14: InstancedVirtualGeometryMesh setColorAt/getColorAt syncs colorSrv into 224-byte VgDrawBatch', () => {

	const device = createMockNodeDevice();
	const fakeAsset = {
		isVirtualGeometryAsset: true,
		id: 7,
		header: { boundsMin: [ 0, 0, 0 ], quantStep: 0.01, totalGroupCount: 1, boundsCenter: [ 0, 0, 0 ], boundsRadius: 1 },
		srvIndices: { groupTable: 11, pageTable: 12 },
	};
	const mesh = new InstancedVirtualGeometryMesh( fakeAsset, undefined, 4 );
	assert.equal( mesh.instanceColor, null );
	mesh.setColorAt( 2, new Color( 0.25, 0.5, 0.75 ) );
	const out = mesh.getColorAt( 2, new Color() );
	assert.ok( Math.abs( out.r - 0.25 ) < 1e-5 );
	assert.ok( Math.abs( out.g - 0.5 ) < 1e-5 );
	assert.ok( Math.abs( out.b - 0.75 ) < 1e-5 );

	const synced = mesh.syncInstanceBuffers( device );
	assert.ok( synced.colorSrv > 0 );
	assert.equal( VG_BATCH_STRIDE_BYTES, 224 );

	const batchF32 = new Float32Array( 56 );
	const batchU32 = new Uint32Array( batchF32.buffer );
	packAndUploadDrawBatches( device, [ mesh ], [ { materialBase: 0, materialCount: 1, maxWpoDisplacement: 0 } ], batchF32, batchU32, { handle: 99 } );
	assert.equal( batchU32[ 52 ], synced.colorSrv );
	mesh.dispose();

} );

test( 'Wave 4 D-15 + D-21 + F-01: OfflineExporter accepts decoupled renderFrame/recordTarget, rejects unsupported PCM explicitly, allocateTargets=false skips targets, and WebGPU camera skips double remap', () => {

	const pcm = new Float32Array( [ 0, 0.5, - 0.5, 1.0 ] );
	assert.throws(
		() => normalizeAudioTracks( [ { pcm, sampleRate: 48000 } ] ),
		/pcm is not supported by the hardware recorder/i,
	);
	const tracks = normalizeAudioTracks( [ { assetUri: './speech.wav', startSec: 0, volume: 1 } ] );
	assert.equal( tracks.length, 1 );

	const device = createMockNodeDevice();
	const customTarget = { handle: 777 };
	const exporter = new OfflineExporter( null, null, null, {
		device,
		width: 640,
		height: 360,
		codec: 'av1-10',
		hdrTransfer: 'pq',
		fileName: 'clip.mp4',
		renderFrame: () => true,
		recordTarget: () => customTarget,
		audioTracks: [ { assetUri: './speech.wav' } ],
	} );
	assert.equal( exporter.isNative, true );
	assert.equal( exporter.codec, 'av1-10' );
	assert.equal( exporter.hdrTransfer, 'pq' );

	// D-21: allocateTargets: false does not allocate internal frame/display/depth textures
	const renderer = new NativeRenderer( { device, width: 640, height: 360, allocateTargets: false } );
	assert.equal( device.createdTextures.length, 0 );
	assert.equal( renderer.getCommandStreamStats().maxFrameCommandBytes, 2 * 1024 * 1024 );

	// F-01: WebGPU Reversed-Z camera is not double-remapped
	const cam = new PerspectiveCamera( 60, 1, 0.1, 100 );
	cam.coordinateSystem = 2001;
	cam._reversedDepth = true;
	const orig = new Matrix4().set( 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.001, - 1, 0, 0, 0.1, 0 );
	const cloned = orig.clone();
	remapProjectionToD3D12( cloned, true, cam );
	assert.deepEqual( Array.from( cloned.elements ), Array.from( orig.elements ) );

} );
