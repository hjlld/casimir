import test from 'node:test';
import assert from 'node:assert/strict';
import { BinaryCommandEncoder, VertexFormat } from '../packages/gpu/index.mjs';
import {
	BufferAttribute, BufferGeometry, DataTexture, InstancedMesh, Matrix4,
	MeshBasicNodeMaterial, PerspectiveCamera, RGBAFormat, Scene,
} from '../packages/three/index.mjs';
import { ComputePass } from '../packages/three/src/renderer/ComputePass.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { NodeMaterialRuntime, nodeVertexFormat } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { extractTextureBytes } from '../packages/three/src/renderer/TexturePixelExtractor.mjs';
import { AccelerationStructureManager } from '../packages/three/src/raytracing/AccelerationStructureManager.mjs';
import { VirtualGeometryPass } from '../packages/three/addons/virtual-geometry/VirtualGeometryPass.mjs';

function createMockDevice() {

	let nextHandle = 1;
	const createdBuffers = [];
	const createdBlas = [];
	const createdPipelines = [];
	const submittedFlags = [];
	return {
		isNative: true,
		backend: 'd3d12',
		createdBuffers,
		createdBlas,
		createdPipelines,
		submittedFlags,
		createBuffer( desc ) {

			const res = { handle: nextHandle ++, kind: 'buffer', ...desc };
			createdBuffers.push( res );
			return res;

		},
		writeBuffer() {

			return true;

		},
		createTexture( desc ) {

			return { handle: nextHandle ++, kind: 'texture', ...desc };

		},
		writeTexture() {

			return true;

		},
		getDescriptorIndex( res ) {

			return 1000 + ( res?.handle ?? 0 );

		},
		destroy() {},
		createShaderModule( desc ) {

			return { handle: nextHandle ++, kind: 'shader', ...desc };

		},
		waitForShader() {

			return Promise.resolve( { ok: true, status: 'ready' } );

		},
		getShaderReflection() {

			return { ok: true, inputs: [], cbuffers: [] };

		},
		createGraphicsPipeline( desc ) {

			const res = { handle: nextHandle ++, kind: 'pipeline', ...desc };
			createdPipelines.push( res );
			return res;

		},
		createComputePipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', ...desc };

		},
		createBLAS( desc ) {

			const res = { handle: nextHandle ++, kind: 'blas', ...desc };
			createdBlas.push( res );
			return res;

		},
		createTLAS( desc ) {

			return { handle: nextHandle ++, kind: 'tlas', ...desc };

		},
		updateTLAS() {

			return true;

		},
		createCommandEncoder() {

			return {
				dispatchCompute() {

					return true;

				},
				submit( active ) {

					submittedFlags.push( active );
					return true;

				},
			};

		},
		getLastError() {

			return { seq: 0, message: '' };

		},
		getAdapterInfo() {

			return { valid: false, features: { meshShader: false }, apiSupport: { meshShader: false } };

		},
		pumpFrame() {},
	};

}

test( 'Phase 2 (#12): BinaryCommandEncoder.drawIndexed preserves 332 B compact wire for <=8 slots and emits 428 B extension for 9..16 slots', () => {

	const enc8 = new BinaryCommandEncoder();
	enc8.drawIndexed( {
		pipeline: 1,
		vertexBuffers: Array.from( { length: 8 }, ( _, i ) => ( { buffer: i + 10, offset: 0, stride: 16 } ) ),
		indexBuffer: 50,
		indexCount: 3,
	} );
	const bytes8 = enc8.finish();
	assert.equal( bytes8.byteLength, 332, '<=8 vertex buffers must remain 332 bytes for wire compatibility' );

	const enc12 = new BinaryCommandEncoder();
	enc12.drawIndexed( {
		pipeline: 1,
		vertexBuffers: Array.from( { length: 12 }, ( _, i ) => ( { buffer: i + 10, offset: i * 4, stride: 16 } ) ),
		indexBuffer: 50,
		indexCount: 3,
	} );
	const bytes12 = enc12.finish();
	assert.equal( bytes12.byteLength, 428, '9..16 vertex buffers must emit 428-byte extended packet' );
	const view = new DataView( bytes12.buffer, bytes12.byteOffset, bytes12.byteLength );
	assert.equal( view.getUint32( 4, true ), 428 );
	assert.equal( view.getUint32( 12, true ), 12, 'vertexBufferCount should be 12' );
	// Extended slot 8 handle sits at header(8) + basePayload(324) = byte 332
	assert.equal( view.getUint32( 332, true ), 18, 'slot 8 handle should be 10 + 8 = 18' );
	assert.equal( view.getUint32( 332 + 3 * 4, true ), 21, 'slot 11 handle should be 10 + 11 = 21' );

} );

test( 'Phase 2 (#6): nodeVertexFormat maps Int16/Uint8/normalized/Int32 attributes and AccelerationStructureManager handles Int16 quantized BLAS', () => {

	assert.equal( nodeVertexFormat( 'vec4', new BufferAttribute( new Int16Array( 4 ), 4, true ) ), VertexFormat.SHORT4_SNORM );
	assert.equal( nodeVertexFormat( 'vec2', new BufferAttribute( new Int16Array( 2 ), 2, true ) ), VertexFormat.SHORT2_SNORM );
	assert.equal( nodeVertexFormat( 'vec4', new BufferAttribute( new Uint8Array( 4 ), 4, true ) ), VertexFormat.UCHAR4_NORMALIZED );
	assert.equal( nodeVertexFormat( 'ivec3' ), VertexFormat.SINT3 );

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const geo = new BufferGeometry();
	// Quantized 3-component Int16 position (stride=6 originally -> padded to 8 in cache, unpacked to float32 for BLAS)
	geo.setAttribute( 'position', new BufferAttribute( new Int16Array( [ 0, 0, 0, 16384, 0, 0, 0, 16384, 0 ] ), 3, true ) );
	const cached = cache.getGeometry( geo );
	assert.equal( cached.attributes.get( 'position' ).stride, 8, '3-component Int16 attribute should be 4-component padded for D3D12' );

	const asm = new AccelerationStructureManager( device, cache );
	const mesh = { isMesh: true, geometry: geo, matrixWorld: new Matrix4(), visible: true, castShadow: true };
	const scene = { traverseVisible( fn ) {

		fn( mesh );

	} };
	asm.ensure( scene );
	assert.equal( device.createdBlas.length, 1 );
	assert.equal( device.createdBlas[ 0 ].vertexStride, 8 );
	assert.equal( device.createdBlas[ 0 ].vertexFormat, VertexFormat.SHORT4_SNORM );

} );

test( 'Phase 2 (#4): NodeMaterialRuntime compiles and binds InstancedMesh with MeshBasicNodeMaterial without missing nodeAttribute0', async () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const runtime = new NodeMaterialRuntime( device, cache, { info: { render: { frame: 1 } } } );

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	const mat = new MeshBasicNodeMaterial( { color: 0x33aa55 } );
	const inst = new InstancedMesh( geo, mat, 4 );
	const scene = new Scene();
	scene.add( inst );
	const camera = new PerspectiveCamera( 60, 1, 0.1, 100 );

	await runtime.ready( scene, camera );
	const compiled = runtime.materials.get( mat );
	assert.ok( compiled, 'InstancedMesh NodeMaterial should compile cleanly' );

	// Verify unique non-colliding TEXCOORD semantics for nodeAttribute0..3
	const semKeys = compiled.streams.map( ( s ) => `${s.semanticName}${s.semanticIndex}` );
	assert.equal( new Set( semKeys ).size, semKeys.length, `all input stream semantics must be unique, got ${semKeys.join( ',' )}` );
	assert.ok( compiled.streams.some( ( s ) => s.stepRate === 1 && s.sourceKind === 'instanceMatrix' ), 'should bind instanceMatrix with stepRate=1' );

	// Prepare draw should succeed with coalesced vertexBuffers covering all unique inputSlots
	const encoderState = { _uniforms: new WeakMap(), _uniformEntries: new Set() };
	const draw = runtime.prepareDraw( encoderState, inst, mat, cache.getGeometry( inst ), { scene, camera, time: 0, deltaSeconds: 0.016 } );
	const uniqueSlots = new Set( draw.vertexInputs.map( ( s ) => s.inputSlot ) );
	assert.equal( draw.vertexBuffers.length, uniqueSlots.size );
	const instStreams = draw.vertexInputs.filter( ( s ) => s.sourceKind === 'instanceMatrix' );
	assert.equal( instStreams.length, 4 );
	assert.equal( new Set( instStreams.map( ( s ) => s.inputSlot ) ).size, 1, 'instanceMatrix rows should coalesce onto one shared inputSlot' );
	assert.deepEqual( instStreams.map( ( s ) => s.alignedByteOffset ).sort( ( a, b ) => a - b ), [ 0, 16, 32, 48 ] );

} );

test( 'Phase 2 (#5): extractTextureBytes flips rows vertically when flipY=true and preserves verbatim when flipY=false or ignoreFlipY=true', () => {

	// 1x2 RGBA texture: row 0 = red [255,0,0,255], row 1 = blue [0,0,255,255]
	const pixels = new Uint8Array( [ 255, 0, 0, 255, 0, 0, 255, 255 ] );
	const texFlip = new DataTexture( pixels, 1, 2, RGBAFormat );
	texFlip.flipY = true;
	const outFlipped = extractTextureBytes( texFlip, 1, 2, { bytesPerPixel: 4 } );
	assert.deepEqual( Array.from( outFlipped.subarray( 0, 4 ) ), [ 0, 0, 255, 255 ], 'row 0 must become bottom row when flipY=true' );
	assert.deepEqual( Array.from( outFlipped.subarray( 4, 8 ) ), [ 255, 0, 0, 255 ], 'row 1 must become top row when flipY=true' );
	assert.equal( texFlip._casimirUploadedFlipY, true );

	const outIgnored = extractTextureBytes( texFlip, 1, 2, { bytesPerPixel: 4, ignoreFlipY: true } );
	assert.deepEqual( Array.from( outIgnored.subarray( 0, 4 ) ), [ 255, 0, 0, 255 ], 'ignoreFlipY preserves original row order for IBL' );

	const texNoFlip = new DataTexture( pixels, 1, 2, RGBAFormat );
	texNoFlip.flipY = false;
	const outVerbatim = extractTextureBytes( texNoFlip, 1, 2, { bytesPerPixel: 4 } );
	assert.deepEqual( Array.from( outVerbatim.subarray( 0, 4 ) ), [ 255, 0, 0, 255 ] );

} );

test( 'Phase 2 (#17): ComputePass.dispatch defaults to submit(false) and VirtualGeometryPass distinguishes invalid adapterInfo from missing ms_6_6', async () => {

	const device = createMockDevice();
	const pass = new ComputePass( { hlslSource: '[numthreads(1,1,1)] void CSMain() {}' } );
	await pass.compile( device );
	assert.equal( pass.dispatch( { device } ), true );
	assert.deepEqual( device.submittedFlags, [ false ], 'off-frame ComputePass.dispatch must default to submit(false)' );

	const vg = new VirtualGeometryPass();
	await assert.rejects(
		() => vg.compile( device ),
		/could not read valid native GPU adapter info/,
		'must not misreport invalid adapterInfo as missing ms_6_6',
	);

} );
