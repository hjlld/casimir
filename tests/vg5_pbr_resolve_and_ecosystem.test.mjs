import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	TextureUsage,
} from '@casimir-gpu/gpu';
import {
	AccelerationStructureManager,
	DoubleSide,
	MeshStandardMaterial,
	NativeRenderer,
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import {
	GpuPagePool,
	ProxyBlasBackend,
	VG_MATERIAL_RECORD_BYTES,
	VgMaterialFlag,
	VirtualGeometryAsset,
	VirtualGeometryMaterialTable,
	VirtualGeometryMesh,
	VirtualGeometryPass,
	probeClusterAccelerationBackend,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

function makeMockDevice( { int64Heap = true } = {} ) {

	let nextHandle = 10;
	const compiledShaders = [];
	const writes = [];
	return {
		isNative: true,
		writes,
		getAdapterInfo() {

			return {
				valid: true,
				features: { meshShader: true, bindlessSm66: true, int64DescriptorHeapAtomics: int64Heap },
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

			writes.push( { handle: buf.handle, label: buf.label, offset, bytes: new Uint8Array( data ) } );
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
		createGraphicsPipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'graphics', ...desc };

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

			ops.push( { op: 'dispatchCompute', pipeline: desc.pipeline, workgroups: desc.workgroups, constants: desc.constants } );

		},
		executeIndirect( desc ) {

			ops.push( {
				op: 'executeIndirect', kind: desc.kind, pipeline: desc.pipeline,
				argsOffsetBytes: desc.argsOffsetBytes, constants: desc.constants,
			} );

		},
		beginRenderPass( desc ) {

			ops.push( {
				op: 'beginRenderPass',
				colors: desc.colors?.length ?? 0,
				depthTexture: desc.depth?.texture ?? null,
				depthLoadOp: desc.depth?.loadOp ?? null,
			} );

		},
		setViewportScissor( desc ) {

			ops.push( { op: 'setViewportScissor', width: desc.width, height: desc.height } );

		},
		dispatchMesh( desc ) {

			ops.push( { op: 'dispatchMesh', pipeline: desc.pipeline, workgroups: desc.workgroups, constants: desc.constants } );

		},
		endRenderPass() {

			ops.push( { op: 'endRenderPass' } );

		},
	};

}

test( 'VG-5: VirtualGeometryMaterialTable packs multi-slot PBR records, glTF packed MR flags, and alphaTest masking', () => {

	const device = makeMockDevice();
	const table = new VirtualGeometryMaterialTable( device );
	const sharedMrTex = { id: 'mr-tex', bindlessSrvIndex: 31 };
	const albedoTex = { id: 'albedo', bindlessSrvIndex: 17 };
	const normalTex = { id: 'normal', bindlessSrvIndex: 23 };

	const opaqueMat = new MeshStandardMaterial( {
		color: 0xff8040, roughness: 0.35, metalness: 0.85,
	} );
	opaqueMat.map = albedoTex;
	opaqueMat.normalMap = normalTex;
	opaqueMat.roughnessMap = sharedMrTex;
	opaqueMat.metalnessMap = sharedMrTex;

	const foliageMat = new MeshStandardMaterial( {
		color: 0x33aa44, alphaTest: 0.5, side: DoubleSide,
	} );

	const fakeMesh = {
		asset: { header: { materialSlotCount: 2 }, materials: [] },
		material: [ opaqueMat, foliageMat ],
	};

	const spans = table.sync( [ fakeMesh ] );
	assert.equal( spans.length, 1 );
	assert.equal( spans[ 0 ].materialBase, 0 );
	assert.equal( spans[ 0 ].materialCount, 2 );
	assert.equal( spans[ 0 ].hasMasked, true );

	const lastWrite = device.writes.at( - 1 );
	assert.equal( lastWrite.bytes.byteLength, 2 * VG_MATERIAL_RECORD_BYTES );
	const dv = new DataView( lastWrite.bytes.buffer, lastWrite.bytes.byteOffset, lastWrite.bytes.byteLength );

	// Slot 0: opaque with glTF packed metallicRoughness (.g/.b)
	assert.equal( dv.getUint32( 48, true ), 17 );
	assert.equal( dv.getUint32( 52, true ), 23 );
	assert.equal( dv.getUint32( 56, true ), 31 );
	assert.equal( dv.getUint32( 60, true ), 31 );
	assert.equal( dv.getUint32( 68, true ), VgMaterialFlag.PACKED_MR_GB );

	// Slot 1: alpha-masked + double-sided
	const off1 = VG_MATERIAL_RECORD_BYTES;
	assert.ok( Math.abs( dv.getFloat32( off1 + 28, true ) - 0.5 ) < 1e-5 );
	assert.equal( dv.getUint32( off1 + 68, true ), VgMaterialFlag.ALPHA_MASKED | VgMaterialFlag.DOUBLE_SIDED );

	table.dispose();

} );

test( 'VG-5: VirtualGeometryPass runs Depth Export, Bin 0 Uber-PBR Resolve + G-Buffer, Alpha-Masked HW queue, and Proxy BLAS', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg5-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'pbr.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '10000', '--materials', '2',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '800',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const fileBytes = fs.readFileSync( cvgPath );

		const device = makeMockDevice( { int64Heap: true } );
		const rtBackend = probeClusterAccelerationBackend( device );
		assert.ok( rtBackend instanceof ProxyBlasBackend );
		assert.equal( rtBackend.backendName, 'proxy-blas' );
		assert.equal( rtBackend.supportsClusterBlas, false );

		const pass = new VirtualGeometryPass( { pagePoolBudgetMB: 32 } );
		assert.equal( pass.renderMode, 'pbr', 'VG-5 defaults to Bin 0 Uber-PBR resolve mode' );
		await pass.compile( device );

		const asset = VirtualGeometryAsset.fromBuffer( fileBytes );
		const foliageMat = new MeshStandardMaterial( { color: 0x44aa55, alphaTest: 0.45 } );
		const mesh = new VirtualGeometryMesh( asset, [ new MeshStandardMaterial(), foliageMat ] );
		mesh.position.set( 1, 2, 3 );
		const scene = new Scene();
		scene.add( mesh );
		scene.updateMatrixWorld( true );

		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 10 );
		camera.lookAt( 0, 0, 0 );

		const depthTex = { handle: 801, width: 1280, height: 720 };
		const nrTex = { handle: 802, width: 1280, height: 720 };
		const amTex = { handle: 803, width: 1280, height: 720 };
		const mvTex = { handle: 804, width: 1280, height: 720 };
		const frameTarget = { handle: 800, width: 1280, height: 720 };

		const enc = makeMockEncoder();
		const renderState = { targetsPrepopulated: false, jitter: [ 0.25, - 0.25 ] };
		const recorded = pass.record( enc, {
			scene, camera, frameTarget,
			gBuffer: { depth: depthTex, normalRoughness: nrTex, albedoMetallic: amTex, motionVectors: mvTex },
			lights: { srvIndex: 55, count: 3, ambient: [ 0.1, 0.12, 0.14 ] },
			viewport: { width: 1280, height: 720 },
			renderer: { clearColor: 0x0e1218, info: { render: { frame: 1 } } },
			renderState,
		} );
		assert.equal( recorded, true );
		assert.equal( renderState.targetsPrepopulated, true );

		// 1. Alpha-Test Masked HW queue (argsOffsetBytes === 96) must be dispatched!
		const maskedDraw = enc.ops.find( ( o ) => o.op === 'executeIndirect' && o.argsOffsetBytes === 96 );
		assert.ok( maskedDraw, 'Alpha-masked material must trigger HW masked mesh indirect draw at offset 96' );

		// 2. Fullscreen Standard-Z Depth Export pass must write into gBuffer.depth via bindless dispatchMesh(1,1,1)!
		const depthPass = enc.ops.find( ( o ) => o.op === 'beginRenderPass' && o.depthTexture === depthTex );
		assert.ok( depthPass, 'Standard-Z Depth Export must target NativeRenderer/GBuffer depth texture' );
		assert.ok( enc.ops.some( ( o ) => o.op === 'dispatchMesh' && o.pipeline === pass._pipelines.depthExport ) );

		// 3. Bin 0 Uber-PBR Resolve must receive all 4 output UAVs + lights + materials!
		const resolveDispatch = enc.ops.find( ( o ) => o.op === 'dispatchCompute' && o.pipeline === pass._pipelines.pbrResolve );
		assert.ok( resolveDispatch, 'PbrResolveCS must execute in pbr renderMode' );
		assert.equal( resolveDispatch.constants[ 49 ], pass.materialTable.srvIndex );
		assert.equal( resolveDispatch.constants[ 50 ], 55 );
		assert.equal( resolveDispatch.constants[ 52 ], device.getDescriptorIndex( frameTarget, 'uav' ) );
		assert.equal( resolveDispatch.constants[ 53 ], device.getDescriptorIndex( nrTex, 'uav' ) );
		assert.equal( resolveDispatch.constants[ 54 ], device.getDescriptorIndex( amTex, 'uav' ) );
		assert.equal( resolveDispatch.constants[ 55 ], device.getDescriptorIndex( mvTex, 'uav' ) );
		assert.equal( resolveDispatch.constants[ 56 ], 3 );

		// 4. Motion vector transform history: after frame 1 commit, moving mesh keeps frame 1 as previous matrix!
		mesh.position.set( 4, 5, 6 );
		mesh.updateMatrixWorld( true );
		assert.equal( mesh.getPreviousWorldMatrix().elements[ 12 ], 1 );
		assert.equal( mesh.matrixWorld.elements[ 12 ], 4 );

		// 5. Proxy BLAS seamlessly integrates with DXR AccelerationStructureManager.
		const pool = new GpuPagePool( device, { budgetMB: 16 } );
		const accel = new AccelerationStructureManager( device, {} );
		const rtScene = accel.ensure( scene );
		assert.equal( rtScene.instances.length, 1 );
		pool.dispose();

		// 6. Frame-0 streaming VG + DXR: beforeRender() must upload Proxy BLAS before record() runs.
		const streamAsset = VirtualGeometryAsset.fromBuffer( fileBytes, null, { streamingMode: true } );
		const streamMesh = new VirtualGeometryMesh( streamAsset, new MeshStandardMaterial() );
		const streamScene = new Scene();
		streamScene.add( streamMesh );
		streamScene.updateMatrixWorld( true );
		assert.equal( streamMesh.getRayTracingGeometry(), null );
		pass.beforeRender( { scene: streamScene } );
		const streamAccel = new AccelerationStructureManager( device, {} );
		const streamRt = streamAccel.ensure( streamScene );
		assert.equal( streamRt.instances.length, 1 );
		streamAccel.dispose();
		streamAsset.dispose();

		asset.dispose();
		pass.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-5: NativeRenderer._ensureMrtTargets allocates STORAGE+RENDER_ATTACHMENT+SAMPLED for VG UAV resolve', () => {

	const created = [];
	const fakeDevice = {
		isNative: true,
		backend: 'd3d12',
		createTexture( desc ) {

			const tex = { handle: created.length + 1, kind: 'texture', ...desc };
			created.push( tex );
			return tex;

		},
		setTargetCanvasSize() {},
		getAdapterInfo() {

			return { valid: true, features: {} };

		},
	};
	const renderer = new NativeRenderer( { device: fakeDevice, width: 320, height: 180 } );
	created.length = 0;
	const g = renderer._ensureMrtTargets();
	assert.equal( created.length, 3 );
	const expected = TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED | TextureUsage.STORAGE;
	for ( const tex of [ g.normalRoughness, g.albedoMetallic, g.motionVectors ] ) {

		assert.equal( ( tex.usage & expected ), expected, `${tex.label} must include STORAGE for compute G-Buffer writes` );

	}

} );
