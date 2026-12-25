import test from 'node:test';
import assert from 'node:assert/strict';
import {
	BinaryCommandEncoder,
	requestNativeDevice,
} from '@casimir-gpu/gpu';
import {
	AccelerationStructureManager,
	MeshStandardMaterial,
	Object3D,
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import { forwardPass } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';
import { PBR_HELPER } from '../packages/three/src/renderer/BuiltinPipelineShaders.mjs';
import { GBufferPipeline } from '../packages/three/src/renderer/GBufferPipeline.mjs';
import {
	PBR_COMMON_BRDF_HLSL,
	PBR_COMMON_ENV_HLSL,
} from '../packages/three/src/renderer/PbrCommonHlsl.mjs';

const u32 = ( bytes, offset ) => new DataView(
	bytes.buffer, bytes.byteOffset, bytes.byteLength,
).getUint32( offset, true );

function encoded( action ) {

	const encoder = new BinaryCommandEncoder( () => true );
	action( encoder );
	return encoder.finish();

}

test( 'VG-0: attachment-less beginRenderPass appends explicit renderWidth/renderHeight while preserving 140-byte standard ABI', () => {

	const standard = encoded( ( e ) => e.beginRenderPass( {
		colors: [ { texture: 11, loadOp: 'clear', clear: [ 0, 0, 0, 1 ] } ],
		depth: { texture: 12, loadOp: 'clear', clear: 1 },
	} ) );
	assert.equal( u32( standard, 0 ), 20 );
	assert.equal( u32( standard, 4 ), 140 );
	assert.equal( standard.byteLength, 140 );

	const attachmentless = encoded( ( e ) => e.beginRenderPass( {
		colors: [],
		depth: null,
		width: 1920,
		height: 1080,
	} ) );
	assert.equal( u32( attachmentless, 0 ), 20 );
	assert.equal( u32( attachmentless, 4 ), 148 );
	assert.equal( attachmentless.byteLength, 148 );
	assert.equal( u32( attachmentless, 8 ), 0 );
	assert.equal( u32( attachmentless, 108 ), 0 );
	assert.equal( u32( attachmentless, 140 ), 1920 );
	assert.equal( u32( attachmentless, 144 ), 1080 );

} );

test( 'VG-0: fallback adapter info exposes int64DescriptorHeapAtomics boolean', () => {

	const device = requestNativeDevice();
	const info = device.getAdapterInfo();
	assert.equal( typeof info.features.int64DescriptorHeapAtomics, 'boolean' );
	assert.equal( info.features.int64DescriptorHeapAtomics, false );

} );

test( 'VG-0: forwardPass honors targetsPrepopulated without altering default clear path', () => {

	const calls = [];
	const fakeEncoder = {
		beginRenderPass( desc ) {

			calls.push( desc );

		},
		setViewportScissor() {},
		endRenderPass() {},
	};
	const makeRenderer = ( prepopulated, mrt = false ) => ( {
		_frameTarget: { handle: 1, width: 64, height: 64 },
		_depthTarget: { handle: 2, width: 64, height: 64 },
		renderWidth: 64,
		renderHeight: 64,
		viewport: { x: 0, y: 0, width: 64, height: 64 },
		scissor: { x: 0, y: 0, width: 64, height: 64 },
		clearColor: 0x000000,
		clearAlpha: 1,
		gBuffer: mrt ? {
			mode: 'mrt',
			normalRoughness: { handle: 3 },
			albedoMetallic: { handle: 4 },
			motionVectors: { handle: 5 },
		} : null,
		_renderState: { colorTarget: { handle: 1 }, targetsPrepopulated: prepopulated },
		_currentFrame: {
			opaqueObjects: [],
			transparentObjects: [],
			mrtActive: mrt,
		},
	} );

	forwardPass( makeRenderer( false, false ), fakeEncoder, 'opaque' );
	assert.equal( calls[ 0 ].colors[ 0 ].loadOp, 'clear' );
	assert.equal( calls[ 0 ].depth.loadOp, 'clear' );

	forwardPass( makeRenderer( true, false ), fakeEncoder, 'opaque' );
	assert.equal( calls[ 1 ].colors[ 0 ].loadOp, 'load' );
	assert.equal( calls[ 1 ].depth.loadOp, 'load' );

	forwardPass( makeRenderer( true, true ), fakeEncoder, 'opaque' );
	assert.equal( calls[ 2 ].colors.length, 4 );
	assert.ok( calls[ 2 ].colors.every( ( entry ) => entry.loadOp === 'load' ) );
	assert.equal( calls[ 2 ].depth.loadOp, 'load' );

} );

test( 'VG-0: AccelerationStructureManager supports duck-typed getRayTracingGeometry() objects', () => {

	let nextHandle = 100;
	const createdBlas = [];
	const createdTlas = [];
	const updatedTlas = [];
	const fakeDevice = {
		createBLAS( desc ) {

			createdBlas.push( desc );
			return { handle: nextHandle ++, kind: 'blas' };

		},
		createTLAS( desc ) {

			createdTlas.push( desc );
			return { handle: nextHandle ++, kind: 'tlas', desc };

		},
		updateTLAS( tlas, instances ) {

			updatedTlas.push( { tlas, instances } );
			return true;

		},
		getDescriptorIndex( resource ) {

			return ( resource?.handle ?? 0 ) + 1000;

		},
		destroy() {

			return true;

		},
	};
	const manager = new AccelerationStructureManager( fakeDevice, {} );
	const scene = new Scene();
	const proxyObj = new Object3D();
	proxyObj.material = new MeshStandardMaterial();
	const vb = { handle: 11, kind: 'buffer' };
	const ib = { handle: 12, kind: 'buffer' };
	proxyObj.getRayTracingGeometry = () => ( {
		source: proxyObj,
		vertexBuffer: vb,
		vertexCount: 3,
		vertexStride: 48,
		indexBuffer: ib,
		indexCount: 3,
		indexFormat: 'uint32',
		version: 1,
	} );
	scene.add( proxyObj );
	scene.updateMatrixWorld( true );

	const first = manager.ensure( scene );
	assert.equal( createdBlas.length, 1 );
	assert.equal( createdBlas[ 0 ].vertexBuffer, vb );
	assert.equal( createdBlas[ 0 ].indexBuffer, ib );
	assert.equal( createdBlas[ 0 ].vertexStride, 48 );
	assert.equal( first.instances.length, 1 );
	assert.equal( createdTlas.length, 1 );
	assert.equal( updatedTlas.length, 0 );

	// Second ensure with unchanged version must reuse cached BLAS and TLAS.
	manager.ensure( scene );
	assert.equal( createdBlas.length, 1 );
	assert.equal( createdTlas.length, 1 );

	// Objects returning null from getRayTracingGeometry() must be skipped gracefully without throwing.
	const noProxyObj = new Object3D();
	noProxyObj.getRayTracingGeometry = () => null;
	scene.add( noProxyObj );
	scene.updateMatrixWorld( true );
	const withSkipped = manager.ensure( scene );
	assert.equal( withSkipped.instances.length, 1 );
	assert.equal( createdBlas.length, 1 );

	// Non-null malformed descriptors must still fail fast.
	const badProxyObj = new Object3D();
	badProxyObj.getRayTracingGeometry = () => ( {} );
	scene.add( badProxyObj );
	scene.updateMatrixWorld( true );
	assert.throws(
		() => manager.ensure( scene ),
		/getRayTracingGeometry\(\) must return a vertexBuffer and vertexCount/,
	);

} );

test( 'VG-0: PbrCommonHlsl shares identical core BRDF & environment helpers with BuiltinPipelineShaders', () => {

	assert.ok( PBR_COMMON_ENV_HLSL.includes( 'casimirSampleEnvDirection' ) );
	assert.ok( PBR_COMMON_BRDF_HLSL.includes( 'casimirEvaluatePbrSurface' ) );
	assert.ok( PBR_HELPER.includes( 'casimirEvaluatePbrSurface' ) );
	assert.ok( PBR_HELPER.includes( 'casimirSampleEnvDirection' ) );
	assert.ok( PBR_HELPER.includes( 'shadePbr(' ) );

} );

test( 'VG-0: GBufferPipeline.syncCameraMatrices computes exact invVP across all 360-deg pivot angles', () => {

	const gbp = new GBufferPipeline( null, null );
	const cam = new PerspectiveCamera( 50, 16 / 9, 0.12, 2200 );
	cam.position.set( 0.8, 5, 36.5 );
	for ( let deg = 0; deg < 360; deg += 15 ) {

		for ( const pitchDeg of [ - 45, 0, 45 ] ) {

			cam.rotation.order = 'YXZ';
			cam.rotation.y = deg * Math.PI / 180;
			cam.rotation.x = pitchDeg * Math.PI / 180;
			cam.updateMatrixWorld( true );
			const vp = gbp._viewProjection( cam );
			gbp.syncCameraMatrices( cam );
			const inv = gbp._viewProjectionInverse;
			let maxErr = 0;
			for ( let c = 0; c < 4; c ++ ) {

				for ( let r = 0; r < 4; r ++ ) {

					let sum = 0;
					for ( let k = 0; k < 4; k ++ ) sum += vp[ k * 4 + r ] * inv[ c * 4 + k ];
					maxErr = Math.max( maxErr, Math.abs( sum - ( r === c ? 1 : 0 ) ) );

				}

			}

			assert.ok( maxErr < 1e-3, `Expected exact invVP at yaw=${deg}, pitch=${pitchDeg}, got err=${maxErr}` );

		}

	}

} );
