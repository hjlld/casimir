import test from 'node:test';
import assert from 'node:assert/strict';
import {
	BinaryCommandEncoder, BufferUsage, CullMode, DepthFunc, GpuTextureFormat, VertexFormat,
	requestNativeDevice,
} from '../packages/gpu/index.mjs';
import {
	BoxGeometry, BufferGeometry, Mesh, MeshPhysicalMaterial, NativeRenderer, PerspectiveCamera,
	Scene, Uint8BufferAttribute,
} from '../packages/three/index.mjs';
import { NodeMaterial } from '../packages/three/tsl.mjs';
import { builtinVariant } from '../packages/three/src/renderer/BuiltinPipelines.mjs';
import { resolveMaterialDepthFunc, depthConventionKey } from '../packages/three/src/internal/renderer/DepthConvention.mjs';
import { NodeUniformRing } from '../packages/three/src/internal/renderer/NodeUniformRing.mjs';
import { GpuMipmapCompute } from '../packages/three/src/renderer/GpuMipmapCompute.mjs';
import { recordOffscreenView } from '../packages/three/src/internal/renderer/OffscreenViewPass.mjs';
import { normalizeGraphicsPipeline } from '../packages/gpu/src/device-binding-normalization.mjs';

test( 'G-17 + D-01R: BinaryCommandEncoder createBLAS writes 44B with vertexFormat and beginRenderPass rejects >4 colors', () => {

	const enc = new BinaryCommandEncoder();
	enc.createBLAS( {
		handle: { handle: 1 }, vertexBuffer: { handle: 2 }, vertexCount: 3, vertexStride: 12,
		indexBuffer: { handle: 3 }, indexCount: 3, vertexFormat: 2,
	} );
	const bytes = enc.finish();
	// 8B header + 11 * 4B payload = 52B
	assert.equal( bytes.byteLength, 52 );
	const view = new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );
	assert.equal( view.getUint32( 4, true ), 52 );
	assert.equal( view.getUint32( 48, true ), 2 );

	const badEnc = new BinaryCommandEncoder();
	assert.throws( () => badEnc.beginRenderPass( {
		colors: [ { texture: { handle: 1 } }, { texture: { handle: 2 } }, { texture: { handle: 3 } },
			{ texture: { handle: 4 } }, { texture: { handle: 5 } } ],
	} ), RangeError );

} );

test( 'G-08 + G-09 + G-18: BufferResource exposes sizeBytes, PipelineResource exposes bindless, nested rasterizer maps cleanly', () => {

	const norm = normalizeGraphicsPipeline( {
		vertexShader: { handle: 1 }, fragmentShader: { handle: 2 },
		rasterizer: { cullMode: 'back', depthBias: 4, slopeScaledDepthBias: 1.5 },
		depthStencil: { depthEnable: true, depthWriteEnable: true, stencilEnable: true },
	} );
	assert.equal( norm.cullMode, CullMode.BACK );
	assert.equal( norm.depthBias, 4 );
	assert.equal( norm.slopeScaledDepthBias, 1.5 );
	assert.equal( norm.stencilEnable, true );

	let nextHandle = 1;
	const raw = {
		isNative: true, backend: 'd3d12',
		createBuffer: () => nextHandle ++,
		writeBuffer: () => true,
		createGraphicsPipeline: () => nextHandle ++,
		destroy: () => true,
	};
	const prev = globalThis.casimir;
	globalThis.casimir = { gpu: raw };
	try {

		const device = requestNativeDevice();
		const buf = device.createBuffer( { sizeBytes: 128, usage: BufferUsage.COPY_DST } );
		assert.equal( buf.sizeBytes, 128 );
		assert.throws( () => device.writeBuffer( buf, 0, new Uint8Array( 256 ) ), RangeError );
		const pBindless = device.createGraphicsPipeline( { bindless: true, vertexShader: { handle: 1 }, fragmentShader: { handle: 2 } } );
		const pStd = device.createGraphicsPipeline( { vertexShader: { handle: 1 }, fragmentShader: { handle: 2 } } );
		assert.equal( pBindless.bindless, true );
		assert.equal( pStd.bindless, false );

	} finally {

		globalThis.casimir = prev;

	}

} );

test( 'Demo fixes: resolveMaterialDepthFunc inverts Three.js LessEqualDepth under Reversed-Z and BuiltinPipelines respects normalized Uint8 colors', () => {

	const mat = new NodeMaterial();
	assert.equal( mat.depthFunc, 3 ); // Three.js LessEqualDepth
	assert.equal( resolveMaterialDepthFunc( mat, { reversedDepthBuffer: true } ), DepthFunc.GREATER_EQUAL );
	assert.equal( resolveMaterialDepthFunc( mat, { reversedDepthBuffer: false } ), DepthFunc.LESS_EQUAL );
	assert.equal( resolveMaterialDepthFunc( { depthFunc: 1 }, { reversedDepthBuffer: true } ), DepthFunc.ALWAYS );

	const camWebGpu = new PerspectiveCamera( 60, 1, 0.1, 100 );
	camWebGpu.coordinateSystem = 2001;
	camWebGpu._reversedDepth = true;
	assert.equal( depthConventionKey( camWebGpu ), '2001:true' );
	assert.equal( depthConventionKey( new PerspectiveCamera() ), '2000' );

	const geo = new BufferGeometry();
	const u8 = new Uint8BufferAttribute( new Uint8Array( [ 255, 80, 60, 10, 20, 30 ] ), 3, true );
	const variant = builtinVariant( {
		attributes: new Map( [
			[ 'position', { name: 'position', itemSize: 3, stride: 12, attribute: { array: new Float32Array( 6 ), itemSize: 3 } } ],
			[ 'color', { name: 'color', itemSize: 3, stride: 4, attribute: u8 } ],
		] ),
	} );
	const colorStream = variant.streams.find( ( s ) => s.semanticName === 'COLOR' );
	assert.equal( colorStream.format, VertexFormat.UCHAR4_NORMALIZED );
	assert.equal( variant.colorFloat3, false );
	geo.dispose();

} );

test( 'G-10 + G-04 + G-12: NodeUniformRing isolates sequential submissions, GpuMipmapCompute checks depthOrArrayLayers, clearColor() is callable', () => {

	const writes = [];
	const device = {
		isNative: true, backend: 'd3d12',
		createBuffer: ( d ) => ( { handle: 10, sizeBytes: d.sizeBytes, destroy: () => true } ),
		writeBuffer: ( _b, offset, data ) => { writes.push( { offset, byteLength: data.byteLength } ); return true; },
		destroy: () => true,
		getDescriptorIndex: () => 1,
		createCommandEncoder: () => new BinaryCommandEncoder(),
	};
	const ring = new NodeUniformRing( device );
	ring.beginFrame();
	const s1 = ring.allocate( new Uint8Array( 64 ) );
	ring.flush();
	ring.beginFrame();
	const s2 = ring.allocate( new Uint8Array( 64 ) );
	ring.flush();
	assert.notEqual( s1.offset, s2.offset );
	assert.notEqual( writes[ 0 ].offset, writes[ 1 ].offset );

	const mips = new GpuMipmapCompute( device );
	mips.pipelines.set( 'rgba16float', { pipeline: { handle: 1 } } );
	assert.throws( () => mips.generate( { handle: 9, depthOrArrayLayers: 6 }, 'rgba16float', 32, 32 ), /rgba16float:array/ );

	const renderer = new NativeRenderer( { device, width: 64, height: 64, allocateTargets: false, clearColor: 0x112233 } );
	assert.equal( typeof renderer.clearColor, 'function' );
	assert.doesNotThrow( () => renderer.clearColor() );
	renderer.setClearColor( 0x445566, 0.5 );
	assert.equal( renderer._clearColor, 0x445566 );
	assert.equal( renderer.clearAlpha, 0.5 );

} );

test( 'Red Canyon & three-05 fix: NodeMaterialRuntime.ready skips MeshletMesh and VirtualGeometryMesh without throwing getGeometry error', async () => {

	const device = {
		isNative: true, backend: 'd3d12',
		createTexture: () => ( { handle: 1, destroy: () => true } ),
		destroy: () => true,
	};
	const renderer = new NativeRenderer( { device, width: 64, height: 64, allocateTargets: false } );
	const scene = new Scene();
	const fakeMeshlet = { isMeshletMesh: true, material: new MeshPhysicalMaterial(), visible: true, traverse: ( fn ) => fn( fakeMeshlet ) };
	const fakeVg = { isVirtualGeometryMesh: true, material: new NodeMaterial(), visible: true, traverse: ( fn ) => fn( fakeVg ) };
	scene.children.push( fakeMeshlet, fakeVg );
	await assert.doesNotReject( () => renderer.nodeMaterials.ready( scene ) );

} );
