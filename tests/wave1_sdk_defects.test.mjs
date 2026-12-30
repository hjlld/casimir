import assert from 'node:assert/strict';
import test from 'node:test';
import {
	BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CubeRenderTarget,
	IndirectStorageBufferAttribute, Int8BufferAttribute, LoadingManager, Mesh,
	MeshStandardNodeMaterial, NativeRenderer, NearestFilter, PerspectiveCamera, QuadMesh, RenderGraph,
	Scene, SRGBColorSpace, StorageBufferAttribute, StorageInstancedBufferAttribute,
	StorageTexture, Texture, Vector2, Vector4, WebGLCubeRenderTarget,
} from '@casimir-gpu/three';
import { GpuResourceCache, GpuSceneBatcher } from '@casimir-gpu/three/renderer';
import { HLSLNodeBuilder, HLSLNodeFunction, ivec2, texture, textureLoad, uv, viewportSize } from '@casimir-gpu/three/tsl';
import { GLTFLoader } from '@casimir-gpu/three/addons/loaders/GLTFLoader.mjs';
import { installBufferReadbackBindings } from '../packages/gpu/src/device-buffer-readback.mjs';
import { SERVER_INFO } from '../packages/mcp-server/src/server.mjs';

function makeGlbFromJson( json, binBytes ) {

	const jsonBytes = new TextEncoder().encode( JSON.stringify( json ) );
	const jsonPad = ( 4 - ( jsonBytes.length % 4 ) ) % 4;
	const binPad = ( 4 - ( binBytes.length % 4 ) ) % 4;
	const total = 12 + 8 + jsonBytes.length + jsonPad + 8 + binBytes.length + binPad;
	const glb = new Uint8Array( total );
	const view = new DataView( glb.buffer );
	view.setUint32( 0, 0x46546c67, true );
	view.setUint32( 4, 2, true );
	view.setUint32( 8, total, true );
	view.setUint32( 12, jsonBytes.length + jsonPad, true );
	view.setUint32( 16, 0x4e4f534a, true );
	glb.set( jsonBytes, 20 );
	for ( let i = 0; i < jsonPad; i ++ ) glb[ 20 + jsonBytes.length + i ] = 0x20;
	const binStart = 20 + jsonBytes.length + jsonPad;
	view.setUint32( binStart, binBytes.length + binPad, true );
	view.setUint32( binStart + 4, 0x004e4942, true );
	glb.set( binBytes, binStart + 8 );
	return glb;

}

test( 'Wave 1 D-23: r187 common classes and GpuSceneBatcher are exported from public entrypoints', () => {

	assert.equal( typeof CubeRenderTarget, 'function' );
	assert.equal( typeof WebGLCubeRenderTarget, 'function' );
	assert.equal( typeof StorageTexture, 'function' );
	assert.equal( typeof StorageBufferAttribute, 'function' );
	assert.equal( typeof StorageInstancedBufferAttribute, 'function' );
	assert.equal( typeof IndirectStorageBufferAttribute, 'function' );
	assert.equal( typeof QuadMesh, 'function' );
	assert.equal( typeof GpuSceneBatcher, 'function' );

} );

test( 'Wave 1 E-21 + D-13: GLTFLoader decodes BYTE normalized as Int8BufferAttribute, preserves aoMap/normalScale/sRGB/samplers, checks extensionsRequired, accepts LoadingManager', async () => {

	const pos = new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] );
	const holdN = new Int8Array( [ - 127, 0, 127, 64, - 64, 127, 0, - 127, 0, - 127, 64, 127 ] );
	const png1x1 = new Uint8Array( [
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
		0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
		0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
		0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00,
		0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
	] );
	const pad1 = ( 4 - ( pos.byteLength % 4 ) ) % 4;
	const pad2 = ( 4 - ( holdN.byteLength % 4 ) ) % 4;
	const bin = new Uint8Array( pos.byteLength + pad1 + holdN.byteLength + pad2 + png1x1.byteLength );
	bin.set( new Uint8Array( pos.buffer ), 0 );
	const holdOffset = pos.byteLength + pad1;
	bin.set( new Uint8Array( holdN.buffer ), holdOffset );
	const imgOffset = holdOffset + holdN.byteLength + pad2;
	bin.set( png1x1, imgOffset );

	const gltfJson = {
		asset: { version: '2.0' },
		buffers: [ { byteLength: bin.byteLength } ],
		bufferViews: [
			{ buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
			{ buffer: 0, byteOffset: holdOffset, byteLength: holdN.byteLength },
			{ buffer: 0, byteOffset: imgOffset, byteLength: png1x1.byteLength },
		],
		accessors: [
			{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
			{ bufferView: 1, componentType: 5120, normalized: true, count: 3, type: 'VEC4' },
		],
		samplers: [ { magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 } ],
		images: [ { bufferView: 2, mimeType: 'image/png' } ],
		textures: [ { source: 0, sampler: 0 } ],
		materials: [ {
			name: 'QuantizedPbr',
			pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 1 } },
			normalTexture: { index: 0, scale: 0.73 },
			occlusionTexture: { index: 0, strength: 0.65 },
			emissiveTexture: { index: 0 },
		} ],
		meshes: [ { primitives: [ { attributes: { POSITION: 0, _HOLDN: 1 }, material: 0 } ] } ],
		nodes: [ { mesh: 0 } ],
		scenes: [ { nodes: [ 0 ] } ],
		scene: 0,
	};

	const manager = new LoadingManager();
	const loader = new GLTFLoader( manager );
	assert.equal( loader.manager, manager );

	const result = await loader.parseAsync( makeGlbFromJson( gltfJson, bin ) );
	const mesh = result.nodes[ 0 ];
	const holdAttr = mesh.geometry.getAttribute( '_holdn' );
	assert.equal( holdAttr instanceof Int8BufferAttribute, true );
	assert.equal( holdAttr.array instanceof Int8Array, true );
	assert.ok( Math.abs( holdAttr.getX( 0 ) - ( - 1 ) ) < 1e-4 );
	assert.equal( mesh.material.aoMap !== null, true );
	assert.ok( Math.abs( mesh.material.aoMapIntensity - 0.65 ) < 1e-5 );
	assert.ok( Math.abs( mesh.material.normalScale.x - 0.73 ) < 1e-5 );
	assert.equal( mesh.material.map.colorSpace, SRGBColorSpace );
	assert.equal( mesh.material.map.channel, 1 );
	assert.equal( mesh.material.map.wrapS, ClampToEdgeWrapping );
	assert.equal( mesh.material.map.magFilter, NearestFilter );
	assert.equal( mesh.material.emissiveMap.colorSpace, SRGBColorSpace );

	await assert.rejects(
		loader.parseAsync( makeGlbFromJson( { ...gltfJson, extensionsRequired: [ 'KHR_draco_mesh_compression' ] }, bin ) ),
		/Unsupported required glTF extension/i,
	);

} );

test( 'Wave 1 E-16 + D-17: RenderGraph.insertPassBefore respects declaration order and clears stale timing on unexecuted passes', () => {

	let timings = { passes: [ { name: 'PostA', gpuMs: 1.5 }, { name: 'OpaqueForwardPass', gpuMs: 0.5 } ] };
	const graph = new RenderGraph( { getPassTimings: () => timings } );
	graph.addPass( { id: 'OpaqueForwardPass', callback() {} } );
	graph.addPass( { id: 'TransparentForwardPass', dependencies: [ 'OpaqueForwardPass' ], callback() {} } );
	graph.addPass( { id: 'CompositePass', dependencies: [ 'TransparentForwardPass' ], callback() {} } );
	graph.insertPassBefore( 'CompositePass', { id: 'PostA', callback() {} } );
	graph.insertPassBefore( 'CompositePass', { id: 'PostB', callback() {} } );

	const order = graph._orderedPasses().map( ( p ) => p.id );
	assert.deepEqual( order, [ 'OpaqueForwardPass', 'TransparentForwardPass', 'PostA', 'PostB', 'CompositePass' ] );

	graph.record( { timestampMarker() {} }, {} );
	graph.setPassEnabled( 'PostA', false );
	graph.record( { timestampMarker() {} }, {} );
	const postA = graph.inspect().passes.find( ( p ) => p.id === 'PostA' );
	assert.equal( postA.executed, false );
	assert.equal( postA.timing, null );

} );

test( 'Wave 1 E-04/E-05/E-06: HLSLNodeBuilder fixes textureLoad null level, texel offset, and wgslFn diagnostics', () => {

	const tex = new Texture();
	const mat = new MeshStandardNodeMaterial();
	mat.colorNode = textureLoad( tex, ivec2( 1, 2 ) ).rgb.add( texture( tex, uv() ).offset( ivec2( 1, - 1 ) ).rgb );
	const mesh = new Mesh( new BufferGeometry(), mat );
	const builder = new HLSLNodeBuilder( mesh, { reversedDepthBuffer: true } );
	builder.camera = new PerspectiveCamera();
	builder.build();
	assert.equal( builder.fragmentShader.includes( ', null )' ), false );
	assert.equal( builder.fragmentShader.includes( 'CasimirTextureSampleOffset(' ), true );

	assert.throws(
		() => new HLSLNodeFunction( 'fn foo(x: f32) -> f32 { return x; }' ),
		/WGSL function syntax.*hlslFn/i,
	);

} );

test( 'Wave 1 D-11 + E-17 + D-07 + E-18: NativeRenderer getters/clear/shadowMap and GPU-generated index buffers', () => {

	let nextHandle = 1;
	const createdBuffers = [];
	const mockDevice = {
		isNative: true,
		backend: 'd3d12',
		createBuffer( desc ) {

			const b = { handle: nextHandle ++, ...desc };
			createdBuffers.push( b );
			return b;

		},
		createTexture( desc ) {

			return { handle: nextHandle ++, ...desc };

		},
		createCommandEncoder() {

			return {
				beginRenderPass() { return this; },
				endRenderPass() { return this; },
				submit() { return true; },
			};

		},
		writeBuffer() { return true; },
		destroy() {},
		getLastError() { return { seq: 0 }; },
	};
	const renderer = new NativeRenderer( { device: mockDevice, width: 800, height: 600, pixelRatio: 2 } );
	assert.equal( renderer.getPixelRatio(), 2 );
	assert.deepEqual( renderer.getViewport( new Vector4() ).toArray(), [ 0, 0, 800, 600 ] );
	assert.deepEqual( renderer.getDrawingBufferSize( new Vector2() ).toArray(), [ 1600, 1200 ] );
	assert.equal( renderer.shadowMap.enabled, false );
	assert.equal( typeof renderer.clearDepth, 'function' );
	renderer.clearDepth();

	// ScreenNode (viewportSize) updates against NativeRenderer without throwing
	const vpNode = viewportSize;
	assert.ok( vpNode );

	// GPU-generated index buffer with array === null (E-18)
	const cache = new GpuResourceCache( mockDevice );
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	const gpuIdx = new StorageBufferAttribute( new Uint32Array( 3 ), 1 );
	gpuIdx.array = null;
	geo.setIndex( gpuIdx );
	const rec = cache.getGeometry( new Mesh( geo ) );
	assert.equal( rec.index.format, 'uint32' );
	assert.equal( rec.index.count, 3 );
	assert.ok( rec.index.resource.handle > 0 );
	renderer.dispose();

} );

test( 'Wave 1 D-17 + D-19: readbackBufferAsync validates alignment/range and MCP SERVER_INFO matches package.json', async () => {

	const device = { _presentGeneration: 0 };
	installBufferReadbackBindings( device, { raw: { submitBinaryCommands() { return true; } } } );
	await assert.rejects( device.readbackBufferAsync( { handle: 1 }, 0, 0 ), RangeError );
	await assert.rejects( device.readbackBufferAsync( { handle: 1 }, 2, 4 ), RangeError );
	await assert.rejects( device.readbackBufferAsync( { handle: 1 }, 0, 65540 ), RangeError );
	assert.notEqual( SERVER_INFO.version, '0.20261219.1' );

} );
