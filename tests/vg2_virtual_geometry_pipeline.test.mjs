import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	AccelerationStructureManager,
	PerspectiveCamera,
	Scene,
	Vector4,
} from '@casimir-gpu/three';
import {
	GpuPagePool,
	INVALID_PAGE_SLOT,
	VirtualGeometryAsset,
	VirtualGeometryMesh,
	VirtualGeometryPass,
	VisBufferHLSLNodeBuilder,
	buildReversedZViewProj,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { isForwardObject } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

function makeMockDevice( { int64Heap = true } = {} ) {

	let nextHandle = 10;
	const createdBuffers = [];
	const createdTextures = [];
	const createdPipelines = [];
	const compiledShaders = [];
	const writes = [];
	return {
		isNative: true,
		createdBuffers,
		createdTextures,
		createdPipelines,
		compiledShaders,
		writes,
		getAdapterInfo() {

			return {
				valid: true,
				features: {
					meshShader: true,
					bindlessSm66: true,
					int64DescriptorHeapAtomics: int64Heap,
				},
				apiSupport: { meshShader: true, bindlessSm66: true },
			};

		},
		createBuffer( desc ) {

			const buf = { handle: nextHandle ++, kind: 'buffer', ...desc };
			createdBuffers.push( buf );
			return buf;

		},
		createTexture( desc ) {

			const tex = { handle: nextHandle ++, kind: 'texture', ...desc };
			createdTextures.push( tex );
			return tex;

		},
		writeBuffer( buf, offset, data ) {

			writes.push( { handle: buf.handle, offset, byteLength: data.byteLength } );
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

			const pso = { handle: nextHandle ++, kind: 'pipeline', type: 'compute', ...desc };
			createdPipelines.push( pso );
			return pso;

		},
		createMeshPipeline( desc ) {

			const pso = { handle: nextHandle ++, kind: 'pipeline', type: 'mesh', ...desc };
			createdPipelines.push( pso );
			return pso;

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
		pumpFrame() {},
		destroy() {

			return true;

		},
	};

}

function makeMockEncoder() {

	const ops = [];
	return {
		ops,
		barrier( entries ) {

			ops.push( { op: 'barrier', count: entries.length } );

		},
		dispatchCompute( desc ) {

			ops.push( { op: 'dispatchCompute', pipeline: desc.pipeline, workgroups: desc.workgroups } );

		},
		executeIndirect( desc ) {

			ops.push( { op: 'executeIndirect', kind: desc.kind, pipeline: desc.pipeline, argsOffsetBytes: desc.argsOffsetBytes } );

		},
		beginRenderPass( desc ) {

			ops.push( { op: 'beginRenderPass', colors: desc.colors?.length ?? 0, hasDepth: Boolean( desc.depth ), width: desc.width, height: desc.height } );

		},
		setViewportScissor( desc ) {

			ops.push( { op: 'setViewportScissor', width: desc.width, height: desc.height } );

		},
		endRenderPass() {

			ops.push( { op: 'endRenderPass' } );

		},
	};

}

test( 'VG-2: buildReversedZViewProj maps near->1 and far->0 without mutating camera', () => {

	const camera = new PerspectiveCamera( 60, 16 / 9, 0.5, 500.0 );
	camera.position.set( 0, 0, 0 );
	camera.lookAt( 0, 0, - 1 );
	camera.updateMatrixWorld( true );
	const beforeProj = Array.from( camera.projectionMatrix.elements );

	const revZ = buildReversedZViewProj( camera );
	assert.deepEqual( Array.from( camera.projectionMatrix.elements ), beforeProj );

	const project = ( x, y, z ) => {

		const v = new Vector4( x, y, z, 1 );
		const cx = revZ[ 0 ] * v.x + revZ[ 4 ] * v.y + revZ[ 8 ] * v.z + revZ[ 12 ];
		const cy = revZ[ 1 ] * v.x + revZ[ 5 ] * v.y + revZ[ 9 ] * v.z + revZ[ 13 ];
		const cz = revZ[ 2 ] * v.x + revZ[ 6 ] * v.y + revZ[ 10 ] * v.z + revZ[ 14 ];
		const cw = revZ[ 3 ] * v.x + revZ[ 7 ] * v.y + revZ[ 11 ] * v.z + revZ[ 15 ];
		return { x: cx / cw, y: cy / cw, z: cz / cw };

	};

	const nearPt = project( 0, 0, - 0.5 );
	const farPt = project( 0, 0, - 500.0 );
	const midPt = project( 0, 0, - 10.0 );
	assert.ok( Math.abs( nearPt.z - 1.0 ) < 1e-5, `Expected near Z=1, got ${nearPt.z}` );
	assert.ok( Math.abs( farPt.z - 0.0 ) < 1e-5, `Expected far Z=0, got ${farPt.z}` );
	assert.ok( midPt.z > 0.0 && midPt.z < 1.0 );

	// Sub-pixel jitter must shift NDC by (+2*jx/W, -2*jy/H) uniformly across depths
	// so screen UV shifts by (+jx/W, +jy/H) for exact DLSS/FSR3 motion-vector cancellation.
	const w = 1280, h = 720, jx = 0.25, jy = - 0.375;
	const jitRevZ = buildReversedZViewProj( camera, [ jx, jy ], w, h );
	const projectJit = ( x, y, z ) => {

		const cx = jitRevZ[ 0 ] * x + jitRevZ[ 4 ] * y + jitRevZ[ 8 ] * z + jitRevZ[ 12 ];
		const cy = jitRevZ[ 1 ] * x + jitRevZ[ 5 ] * y + jitRevZ[ 9 ] * z + jitRevZ[ 13 ];
		const cz = jitRevZ[ 2 ] * x + jitRevZ[ 6 ] * y + jitRevZ[ 10 ] * z + jitRevZ[ 14 ];
		const cw = jitRevZ[ 3 ] * x + jitRevZ[ 7 ] * y + jitRevZ[ 11 ] * z + jitRevZ[ 15 ];
		return { x: cx / cw, y: cy / cw, z: cz / cw };

	};

	for ( const pt of [[ 1.2, - 0.4, - 2.0 ], [ - 5.0, 3.0, - 40.0 ], [ 12.0, - 8.0, - 250.0 ]] ) {

		const base = project( pt[ 0 ], pt[ 1 ], pt[ 2 ] );
		const jit = projectJit( pt[ 0 ], pt[ 1 ], pt[ 2 ] );
		assert.ok( Math.abs( ( jit.x - base.x ) - ( jx * 2 / w ) ) < 1e-5 );
		assert.ok( Math.abs( ( jit.y - base.y ) - ( - jy * 2 / h ) ) < 1e-5 );
		assert.ok( Math.abs( jit.z - base.z ) < 1e-6 );

	}

	const customBin = VisBufferHLSLNodeBuilder.buildFromHlslMaterial( { vgSurfaceHlsl: 'float4 VgEvalCustomSurface(VgSurfaceInput surf) { return float4(1,1,1,1); }' }, true );
	assert.ok( customBin.resolveShader.includes( 'VgUnpackJitterUv(binSrvs.z, invVp)' ) );
	assert.ok( customBin.resolveShader.includes( 'VgUnpackJitterUv(binSrvs.w, invVp)' ) );

} );

test( 'VG-2: GpuPagePool enforces chunked allocation and 2-frame delayed slot retirement', () => {

	const device = makeMockDevice();
	const pool = new GpuPagePool( device, { budgetMB: 16, chunkBytes: 1024 * 1024, slotSizeBytes: 65536 } );
	pool.ensureInitialized();
	const slotA = pool.allocateSlot( 'asset1:0' );
	assert.notEqual( slotA, INVALID_PAGE_SLOT );
	assert.equal( pool.allocateSlot( 'asset1:0' ), slotA );

	// Retiring at frame 5 must not make the slot reusable until frame 7.
	assert.equal( pool.retireSlot( 'asset1:0', 5 ), true );
	assert.equal( pool.reclaimRetired( 5 ), 0 );
	assert.equal( pool.reclaimRetired( 6 ), 0 );
	assert.equal( pool.reclaimRetired( 7 ), 1 );
	const reallocated = pool.allocateSlot( 'asset1:1' );
	assert.equal( reallocated, slotA );
	pool.dispose();

} );

test( 'VG-2: VirtualGeometryPass records hybrid SW+HW 64-bit path, HW fallback path, and DXR proxy BLAS cleanly', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary, 'casimir-vgeo native binary required' );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg2-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'scene.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '12000', '--materials', '2',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '1000',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const fileBytes = fs.readFileSync( cvgPath );

		// 1. Primary 64-bit Hybrid SW+HW path
		const device64 = makeMockDevice( { int64Heap: true } );
		const pass64 = new VirtualGeometryPass( { pagePoolBudgetMB: 32, debugView: 'rasterMode' } );
		await pass64.compile( device64 );
		assert.equal( pass64.useInt64Atomics, true );

		const asset = VirtualGeometryAsset.fromBuffer( fileBytes );
		const vgMesh = new VirtualGeometryMesh( asset );
		assert.equal( isForwardObject( vgMesh ), false, 'NativeRenderer forward passes must ignore VirtualGeometryMesh' );

		const scene = new Scene();
		scene.add( vgMesh );
		scene.updateMatrixWorld( true );
		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 8 );
		camera.lookAt( 0, 0, 0 );

		const encoder64 = makeMockEncoder();
		const renderState = { targetsPrepopulated: false };
		const recorded = pass64.record( encoder64, {
			scene, camera,
			frameTarget: { handle: 99, width: 1280, height: 720 },
			viewport: { width: 1280, height: 720 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState,
		} );
		assert.equal( recorded, true );
		assert.equal( renderState.targetsPrepopulated, true );
		assert.ok( encoder64.ops.some( ( o ) => o.op === 'executeIndirect' && o.kind === 'compute' && o.argsOffsetBytes === 0 ) );
		assert.ok( encoder64.ops.some( ( o ) => o.op === 'beginRenderPass' && o.colors === 0 && ! o.hasDepth && o.width === 1280 && o.height === 720 ) );
		assert.ok( encoder64.ops.some( ( o ) => o.op === 'executeIndirect' && o.kind === 'mesh' && o.argsOffsetBytes === 16 ) );

		// Verify DXR proxy BLAS handoff via VG-0 getRayTracingGeometry() protocol.
		const accel = new AccelerationStructureManager( device64, {} );
		const rtScene = accel.ensure( scene );
		assert.equal( rtScene.instances.length, 1 );
		assert.equal( vgMesh.getRayTracingGeometry().vertexStride, 48 );

		// 2. Fallback HW-only D32+R32 path (no Options11 64-bit atomics)
		const deviceFb = makeMockDevice( { int64Heap: false } );
		const passFb = new VirtualGeometryPass( { pagePoolBudgetMB: 32, debugView: 'cluster' } );
		await passFb.compile( deviceFb );
		assert.equal( passFb.useInt64Atomics, false );
		const assetFb = VirtualGeometryAsset.fromBuffer( fileBytes );
		const sceneFb = new Scene();
		sceneFb.add( new VirtualGeometryMesh( assetFb ) );
		sceneFb.updateMatrixWorld( true );
		const encoderFb = makeMockEncoder();
		const recordedFb = passFb.record( encoderFb, {
			scene: sceneFb, camera,
			frameTarget: { handle: 199, width: 640, height: 360 },
			viewport: { width: 640, height: 360 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState: {},
		} );
		assert.equal( recordedFb, true );
		assert.equal( encoderFb.ops.some( ( o ) => o.op === 'executeIndirect' && o.kind === 'compute' && o.argsOffsetBytes === 0 ), false );
		assert.ok( encoderFb.ops.some( ( o ) => o.op === 'beginRenderPass' && o.colors === 1 && o.hasDepth ) );
		assert.ok( encoderFb.ops.some( ( o ) => o.op === 'executeIndirect' && o.kind === 'mesh' ) );

		asset.dispose();
		pass64.dispose();
		assetFb.dispose();
		passFb.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
