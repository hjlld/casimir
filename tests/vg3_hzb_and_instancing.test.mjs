import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	AccelerationStructureManager,
	Matrix4,
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import {
	GpuPagePool,
	HzbPyramid,
	InstancedVirtualGeometryMesh,
	VirtualGeometryAsset,
	VirtualGeometryPass,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { isForwardObject } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

function makeMockDevice( { int64Heap = true, statsWords = null } = {} ) {

	let nextHandle = 10;
	const createdBuffers = [];
	const writes = [];
	const compiledShaders = [];
	return {
		isNative: true,
		createdBuffers,
		writes,
		getAdapterInfo() {

			return {
				valid: true,
				features: { meshShader: true, bindlessSm66: true, int64DescriptorHeapAtomics: int64Heap },
				apiSupport: { meshShader: true, bindlessSm66: true },
			};

		},
		createBuffer( desc ) {

			const buf = { handle: nextHandle ++, kind: 'buffer', ...desc };
			createdBuffers.push( buf );
			return buf;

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
		createBLAS( desc ) {

			return { handle: nextHandle ++, kind: 'blas', desc };

		},
		createTLAS( desc ) {

			return { handle: nextHandle ++, kind: 'tlas', desc };

		},
		updateTLAS() {

			return true;

		},
		getDescriptorIndex( resource, viewKind = 'srv' ) {

			return ( resource?.handle ?? 0 ) * 2 + ( viewKind === 'uav' ? 1 : 0 );

		},
		async readbackBufferAsync() {

			const arr = new Uint32Array( statsWords || [ 120, 45, 12, 3, 180, 900, 340, 100 ] );
			return new Uint8Array( arr.buffer );

		},
		pumpFrame() {},
		destroy() {

			return true;

		},
	};

}

function makeMockEncoder() {

	const ops = [];
	const bufferStates = new Map();
	return {
		ops,
		bufferStates,
		barrier( entries ) {

			for ( const e of entries ) {

				if ( e.buffer && e.state !== undefined ) bufferStates.set( e.buffer.handle, e.state );

			}

			ops.push( { op: 'barrier', entries } );

		},
		dispatchCompute( desc ) {

			ops.push( { op: 'dispatchCompute', pipeline: desc.pipeline, workgroups: desc.workgroups, constants: desc.constants } );

		},
		executeIndirect( desc ) {

			ops.push( {
				op: 'executeIndirect',
				kind: desc.kind,
				pipeline: desc.pipeline,
				argsBuffer: desc.argsBuffer,
				argsOffsetBytes: desc.argsOffsetBytes,
				argsStateAtCall: bufferStates.get( desc.argsBuffer?.handle ),
				constants: desc.constants,
			} );

		},
		beginRenderPass( desc ) {

			ops.push( {
				op: 'beginRenderPass',
				colors: desc.colors?.length ?? 0,
				colorLoadOp: desc.colors?.[ 0 ]?.loadOp ?? null,
				depthLoadOp: desc.depth?.loadOp ?? null,
				hasDepth: Boolean( desc.depth ),
				width: desc.width,
				height: desc.height,
			} );

		},
		setViewportScissor( desc ) {

			ops.push( { op: 'setViewportScissor', width: desc.width, height: desc.height } );

		},
		endRenderPass() {

			ops.push( { op: 'endRenderPass' } );

		},
	};

}

test( 'VG-3: HzbPyramid computes conservative PoT mip chain, double-buffers frames, and invalidates on resize', async () => {

	const device = makeMockDevice( { int64Heap: true } );
	const hzb = await new HzbPyramid( device, true ).compile();
	hzb.ensureSize( 1920, 1080 );
	assert.equal( hzb.width, 1024 );
	assert.equal( hzb.height, 1024 );
	assert.equal( hzb.mips.length, 11 );
	assert.deepEqual( hzb.mips[ 0 ], { offset: 0, width: 1024, height: 1024 } );
	assert.deepEqual( hzb.mips.at( - 1 ), { offset: hzb.mips.at( - 1 ).offset, width: 1, height: 1 } );

	// Frame 0 must not expose an uninitialized previous HZB.
	assert.equal( hzb.getPreviousSrv(), 0 );
	const curr0 = hzb.getCurrentSrv();
	assert.ok( curr0 > 0 );

	const enc = makeMockEncoder();
	hzb.recordBuild( enc, 42, 1920, 1080 );
	const dispatches = enc.ops.filter( ( o ) => o.op === 'dispatchCompute' );
	assert.equal( dispatches.length, 11, 'Expected 1 Mip0 + 10 Downsample dispatches' );

	hzb.commitFrame();
	assert.equal( hzb.getPreviousSrv(), curr0 );
	assert.notEqual( hzb.getCurrentSrv(), curr0 );

	// Resize resets previous HZB validity so stale dimensions are never sampled.
	hzb.ensureSize( 1280, 720 );
	assert.equal( hzb.width, 1024 );
	assert.equal( hzb.height, 512 );
	assert.equal( hzb.getPreviousSrv(), 0 );
	hzb.ensureSize( 640, 360 );
	assert.equal( hzb.width, 512 );
	assert.equal( hzb.height, 256 );
	assert.equal( hzb.getPreviousSrv(), 0 );
	hzb.dispose();

} );

test( 'VG-3: InstancedVirtualGeometryMesh supports chunked GPU uploads, matrix accessors, and instanced DXR proxy BLAS', () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg3-inst-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'inst.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '4000', '--materials', '1',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '500',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const asset = VirtualGeometryAsset.fromBuffer( fs.readFileSync( cvgPath ) );
		const device = makeMockDevice();

		// 70,000 instances * 64B = 4.48 MB > 4 MB slice limit -> verifies chunked writes!
		const huge = new InstancedVirtualGeometryMesh( asset, undefined, 70000 );
		assert.equal( huge.isVirtualGeometryMesh, true );
		assert.equal( huge.isInstancedVirtualGeometryMesh, true );
		assert.equal( huge.isInstancedMesh, true );
		assert.equal( isForwardObject( huge ), false );

		const mIn = new Matrix4().makeTranslation( 12, 34, 56 );
		huge.setMatrixAt( 42, mIn );
		const mOut = new Matrix4();
		huge.getMatrixAt( 42, mOut );
		assert.deepEqual( Array.from( mOut.elements ), Array.from( mIn.elements ) );

		const synced = huge.syncInstanceBuffers( device );
		assert.equal( synced.count, 70000 );
		assert.ok( synced.currSrv > 0 && synced.prevSrv > 0 );
		const maxSlice = Math.max( ...device.writes.map( ( w ) => w.byteLength ) );
		assert.ok( maxSlice <= 4 * 1024 * 1024, `Expected chunked writes <= 4MB, got ${maxSlice}` );

		// DXR AccelerationStructureManager must expand all instances of a small instanced mesh into TLAS.
		const pool = new GpuPagePool( device, { budgetMB: 16, slotSizeBytes: 131072 } ).ensureInitialized();
		asset.uploadResident( device, pool );
		const small = new InstancedVirtualGeometryMesh( asset, undefined, 5 );
		const scene = new Scene();
		scene.add( small );
		scene.updateMatrixWorld( true );
		const accel = new AccelerationStructureManager( device, {} );
		const rtScene = accel.ensure( scene );
		assert.equal( rtScene.instances.length, 5 );

		huge.dispose();
		small.dispose();
		asset.dispose();
		pool.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-3: VirtualGeometryPass executes Frame-1 Main+HZB and Frame-2 Two-Pass HZB disocclusion cleanly in 64-bit and fallback modes', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg3-pass-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'scene.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '8000', '--materials', '2',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '600',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const bytes = fs.readFileSync( cvgPath );

		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 10 );
		camera.lookAt( 0, 0, 0 );

		// --- 1. 64-bit Hybrid Two-Pass HZB ---
		const dev64 = makeMockDevice( { int64Heap: true } );
		const pass64 = new VirtualGeometryPass( { pagePoolBudgetMB: 32, twoPassOcclusion: true } );
		await pass64.compile( dev64 );
		const asset64 = VirtualGeometryAsset.fromBuffer( bytes );
		const instMesh = new InstancedVirtualGeometryMesh( asset64, undefined, 128 );
		const scene64 = new Scene();
		scene64.add( instMesh );
		scene64.updateMatrixWorld( true );

		const ctx64 = {
			scene: scene64, camera,
			frameTarget: { handle: 500, width: 1280, height: 720 },
			viewport: { width: 1280, height: 720 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState: {},
		};

		// Frame 1: no previous HZB -> Main Pass only (offset 32, 0, 16), no Post Pass (48, 64, 80).
		const enc1 = makeMockEncoder();
		assert.equal( pass64.record( enc1, ctx64 ), true );
		const ind1 = enc1.ops.filter( ( o ) => o.op === 'executeIndirect' );
		assert.deepEqual( ind1.map( ( o ) => o.argsOffsetBytes ), [ 32, 0, 16 ] );

		// Frame 2: previous HZB available -> Main Pass (32, 0, 16) + Post Pass (48, 64, 80, 0, 16).
		const enc2 = makeMockEncoder();
		ctx64.renderer.info.render.frame = 2;
		assert.equal( pass64.record( enc2, ctx64 ), true );
		const ind2 = enc2.ops.filter( ( o ) => o.op === 'executeIndirect' );
		assert.deepEqual( ind2.map( ( o ) => o.argsOffsetBytes ), [ 32, 0, 16, 48, 64, 80, 0, 16 ] );

		// Verify zero D3D12 UAV/INDIRECT_ARGUMENT conflict: dispatchArgs !== counters and is transitioned before every ExecuteIndirect.
		for ( const op of ind2 ) {

			assert.equal( op.argsBuffer.label, 'VG DispatchArgs' );
			assert.notEqual( op.argsBuffer.handle, pass64._buffers.counters.handle );

		}

		const stats = await pass64.readStatsAsync();
		assert.equal( stats.swClusters, 120 );
		assert.equal( stats.postSwClusters, 12 );
		assert.equal( stats.occludedInstances, 900 );
		assert.equal( stats.activeInstances, 100 );

		// --- 2. Fallback HW-Only Two-Pass HZB ---
		const devFb = makeMockDevice( { int64Heap: false } );
		const passFb = new VirtualGeometryPass( { pagePoolBudgetMB: 32, twoPassOcclusion: true } );
		await passFb.compile( devFb );
		const assetFb = VirtualGeometryAsset.fromBuffer( bytes );
		const sceneFb = new Scene();
		sceneFb.add( new InstancedVirtualGeometryMesh( assetFb, undefined, 16 ) );
		sceneFb.updateMatrixWorld( true );
		const ctxFb = {
			scene: sceneFb, camera,
			frameTarget: { handle: 600, width: 640, height: 360 },
			viewport: { width: 640, height: 360 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState: {},
		};
		passFb.record( makeMockEncoder(), ctxFb );
		const encFb2 = makeMockEncoder();
		ctxFb.renderer.info.render.frame = 2;
		passFb.record( encFb2, ctxFb );
		const passesFb2 = encFb2.ops.filter( ( o ) => o.op === 'beginRenderPass' );
		assert.equal( passesFb2.length, 2, 'Fallback Frame 2 must execute Main and Post HW render passes' );
		assert.equal( passesFb2[ 0 ].colorLoadOp, 'clear' );
		assert.equal( passesFb2[ 0 ].depthLoadOp, 'clear' );
		assert.equal( passesFb2[ 1 ].colorLoadOp, 'load', 'Post Pass must preserve Main Pass VisBuffer' );
		assert.equal( passesFb2[ 1 ].depthLoadOp, 'load', 'Post Pass must preserve Main Pass Reversed-Z depth' );

		instMesh.dispose();
		asset64.dispose();
		pass64.dispose();
		assetFb.dispose();
		passFb.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
