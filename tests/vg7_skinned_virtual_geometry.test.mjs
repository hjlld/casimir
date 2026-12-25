import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	Matrix4,
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import {
	CvgFeatureFlag,
	SkinnedVirtualGeometryMesh,
	VG_CULL_CLUSTERS_HLSL,
	VG_CULL_INSTANCES_HLSL,
	VG_HW_MASKED_MESH_HLSL,
	VG_HW_MESH_HLSL,
	VG_PBR_RESOLVE_HLSL,
	VG_POST_CULL_CLUSTERS_HLSL,
	VG_SW_RASTER_HLSL,
	VirtualGeometryAsset,
	VirtualGeometryPass,
	parseCvgPageHeader,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { isForwardObject } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

const DXC_PATH = 'C:/cu_x/third_party/dxc/bin/x64/dxc.exe';

function makeMockDevice() {

	let nextHandle = 10;
	const compiledShaders = [];
	const writes = [];
	return {
		isNative: true,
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
		getDescriptorIndex( resource, viewKind = 'srv' ) {

			return ( resource?.handle ?? 0 ) * 2 + ( viewKind === 'uav' ? 1 : 0 );

		},
		pumpFrame() {},
		destroy() {

			return true;

		},
	};

}

test( 'VG-7: casimir-vgeo bakes verified PerClusterBoneBounds + 4-bone weights with 0-byte overhead on static assets', () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg7-cli-' ) );
	try {

		const staticPath = path.join( tmpDir, 'static.cvg' );
		const skinnedPath = path.join( tmpDir, 'skinned.cvg' );

		const runStatic = spawnSync( binary, [
			'bench-gen', '--tris', '12000', '--materials', '1',
			'--page-size', '64k', '--compress', 'none', '--verify', '--out', staticPath,
		], { encoding: 'utf8' } );
		assert.equal( runStatic.status, 0, runStatic.stderr );

		const runSkinned = spawnSync( binary, [
			'bench-gen', '--tris', '12000', '--materials', '1',
			'--skinned', '--bones', '24', '--page-size', '64k', '--compress', 'none',
			'--verify', '--out', skinnedPath,
		], { encoding: 'utf8' } );
		assert.equal( runSkinned.status, 0, runSkinned.stderr );

		const staticAsset = VirtualGeometryAsset.fromBuffer( fs.readFileSync( staticPath ) );
		const skinnedAsset = VirtualGeometryAsset.fromBuffer( fs.readFileSync( skinnedPath ) );

		// Static asset: zero skinning flags and skinningOffset === 0 on every page.
		assert.equal( staticAsset.header.featureFlags & CvgFeatureFlag.HAS_SKINNING, 0 );
		for ( const [ , pageBytes ] of staticAsset.rawPages ) {

			const ph = parseCvgPageHeader( pageBytes );
			assert.equal( ph.skinningOffset, 0, 'Static pages must carry 0 skinning bytes' );

		}

		// Skinned asset: HAS_SKINNING set, valid CvgClusterSkinBounds & exact-255 quantized vertex weights.
		assert.notEqual( skinnedAsset.header.featureFlags & CvgFeatureFlag.HAS_SKINNING, 0 );
		let checkedVerts = 0;
		for ( const [ , pageBytes ] of skinnedAsset.rawPages ) {

			const ph = parseCvgPageHeader( pageBytes );
			assert.ok( ph.skinningOffset > 0 );
			const dv = new DataView( pageBytes.buffer, pageBytes.byteOffset, pageBytes.byteLength );
			for ( let c = 0; c < ph.clusterCount; c ++ ) {

				const off = ph.skinningOffset + c * 16;
				const bCount = dv.getUint16( off + 8, true ) & 0x7fff;
				const maxRad = dv.getFloat32( off + 12, true );
				assert.ok( bCount >= 1 && bCount <= 4 );
				assert.ok( maxRad > 0 );
				for ( let b = 0; b < bCount; b ++ ) {

					assert.ok( dv.getUint16( off + b * 2, true ) < 24 );

				}

			}

			const vertBase = ph.skinningOffset + ph.clusterCount * 16;
			for ( let v = 0; v < ph.totalVertexCount; v ++ ) {

				const off = vertBase + v * 12;
				const sum = pageBytes[ off + 8 ] + pageBytes[ off + 9 ] + pageBytes[ off + 10 ] + pageBytes[ off + 11 ];
				assert.equal( sum, 255 );
				checkedVerts ++;

			}

		}

		assert.ok( checkedVerts > 1000 );

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );

test( 'VG-7: SkinnedVirtualGeometryMesh uploads dual-frame bone palettes and compiles all skinned SM 6.6 DXIL shaders', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg7-rt-' ) );
	try {

		const skinnedPath = path.join( tmpDir, 'char.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '8000', '--materials', '1',
			'--skinned', '--bones', '16', '--page-size', '64k', '--compress', 'none',
			'--out', skinnedPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );

		const device = makeMockDevice();
		const pass = new VirtualGeometryPass( { pagePoolBudgetMB: 32, twoPassOcclusion: false } );
		await pass.compile( device );

		const asset = VirtualGeometryAsset.fromBuffer( fs.readFileSync( skinnedPath ) );
		const charMesh = new SkinnedVirtualGeometryMesh( asset, undefined, { boneCount: 16 } );
		assert.equal( charMesh.isVirtualGeometryMesh, true );
		assert.equal( charMesh.isSkinnedVirtualGeometryMesh, true );
		assert.equal( isForwardObject( charMesh ), false );

		const pose1 = new Matrix4().makeTranslation( 0, 1.5, 0 );
		charMesh.setBoneMatrixAt( 3, pose1 );
		const outMat = new Matrix4();
		charMesh.getBoneMatrixAt( 3, outMat );
		assert.equal( outMat.elements[ 13 ], 1.5 );

		const scene = new Scene();
		scene.add( charMesh );
		scene.updateMatrixWorld( true );
		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 10 );
		camera.lookAt( 0, 0, 0 );

		const encoder = {
			barrier() {},
			dispatchCompute() {},
			executeIndirect() {},
			beginRenderPass() {},
			setViewportScissor() {},
			setPipeline() {},
			setConstants() {},
			draw() {},
			endRenderPass() {},
		};

		// Frame 1
		pass.record( encoder, {
			scene, camera,
			frameTarget: { handle: 950, width: 640, height: 360 },
			viewport: { width: 640, height: 360 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState: {},
		} );

		// Inspect uploaded VgDrawBatch: bit 2 (4) IS_SKINNED must be set with currBonesSrv & prevBonesSrv!
		const batchWrite = [ ...device.writes ].reverse().find( ( w ) => w.label === 'VG DrawBatch Table' );
		assert.ok( batchWrite );
		const dv = new DataView( batchWrite.bytes.buffer, batchWrite.bytes.byteOffset, batchWrite.bytes.byteLength );
		const flags = dv.getUint32( 39 * 4, true );
		const currBonesSrv = dv.getUint32( 40 * 4, true );
		const prevBonesSrv = dv.getUint32( 41 * 4, true );
		assert.notEqual( flags & 4, 0, 'IS_SKINNED flag bit must be set in VgDrawBatch' );
		assert.ok( currBonesSrv > 0 && prevBonesSrv > 0 && currBonesSrv !== prevBonesSrv );

		// Frame 2: move bone 3 -> prevBones must retain pose1 (y=1.5) while currBones gets pose2 (y=3.0).
		charMesh.setBoneMatrixAt( 3, new Matrix4().makeTranslation( 0, 3.0, 0 ) );
		pass.record( encoder, {
			scene, camera,
			frameTarget: { handle: 950, width: 640, height: 360 },
			viewport: { width: 640, height: 360 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 2 } } },
			renderState: {},
		} );
		const prevBoneWrite = [ ...device.writes ].reverse().find( ( w ) => w.label === 'VG PrevBones (16)' );
		const currBoneWrite = [ ...device.writes ].reverse().find( ( w ) => w.label === 'VG CurrBones (16)' );
		const prevF32 = new Float32Array( prevBoneWrite.bytes.buffer, prevBoneWrite.bytes.byteOffset, 16 * 16 );
		const currF32 = new Float32Array( currBoneWrite.bytes.buffer, currBoneWrite.bytes.byteOffset, 16 * 16 );
		assert.equal( prevF32[ 3 * 16 + 13 ], 1.5, 'PrevBones must hold Frame-1 bone pose for motion vectors' );
		assert.equal( currF32[ 3 * 16 + 13 ], 3.0, 'CurrBones must hold Frame-2 bone pose' );

		// Compile all skinning-enabled SM 6.6 shaders with real DXC when available.
		if ( fs.existsSync( DXC_PATH ) ) {

			const jobs = [
				[ 'CullInstancesCS', 'cs_6_6', VG_CULL_INSTANCES_HLSL, []],
				[ 'CullGroupsCS', 'cs_6_6', VG_CULL_CLUSTERS_HLSL, []],
				[ 'PostCullClustersCS', 'cs_6_6', VG_POST_CULL_CLUSTERS_HLSL, []],
				[ 'SwRasterCS', 'cs_6_6', VG_SW_RASTER_HLSL, []],
				[ 'HwRasterMS', 'ms_6_6', VG_HW_MESH_HLSL, []],
				[ 'HwRasterMaskedMS', 'ms_6_6', VG_HW_MASKED_MESH_HLSL, []],
				[ 'PbrResolveCS', 'cs_6_6', VG_PBR_RESOLVE_HLSL, [ '-DVG_USE_INT64_VISBUF=1' ]],
			];
			for ( const [ name, target, src, defs ] of jobs ) {

				const f = path.join( tmpDir, `${name}.hlsl` );
				const out = path.join( tmpDir, `${name}.dxil` );
				fs.writeFileSync( f, src, 'utf8' );
				execFileSync( DXC_PATH, [ '-T', target, '-E', name, '-HV', '2021', '-O3', '-WX', ...defs, '-Fo', out, f ], { stdio: 'pipe' } );
				assert.ok( fs.statSync( out ).size > 0 );

			}

		}

		charMesh.dispose();
		asset.dispose();
		pass.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
