import assert from 'node:assert/strict';
import test from 'node:test';
import { BinaryCommandEncoder, ResourceState } from '@casimir-gpu/gpu';
import {
	AccelerationStructureManager, BufferAttribute, BufferGeometry, DataArrayTexture, DataTexture,
	GpuResourceCache, InstancedBufferAttribute, InstancedBufferGeometry,
	InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute, Matrix3, Matrix4,
	Mesh, MeshBasicMaterial, MeshBasicNodeMaterial, NativeRenderer,
	PerspectiveCamera, RedFormat, Scene, Sphere, StorageBuffer, StorageBufferAttribute,
	UnsignedByteType, Vector3,
} from '@casimir-gpu/three';
import { HLSLNodeBuilder } from '../packages/three/src/tsl/HLSLNodeBuilder.mjs';
import { NodeMaterialRuntime } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import {
	attribute, inverse, mat3, mat4, storage, uniform, vec3, vec4,
} from '@casimir-gpu/three/tsl';
import { BloomPass } from '@casimir-gpu/three/addons/passes/BloomPass.mjs';
import { NodeUniformRing } from '../packages/three/src/internal/renderer/NodeUniformRing.mjs';
import { expandScalarSplats } from '../packages/three/src/tsl/HLSLNodeBuilderUtilities.mjs';
import { recordOffscreenView } from '../packages/three/src/internal/renderer/OffscreenViewPass.mjs';
import { RayTracingSceneTable } from '../packages/three/src/raytracing/RayTracingSceneTable.mjs';

function createMockDevice( overrides = {} ) {

	let nextHandle = 1;
	const destroyed = [];
	const createdBuffers = [];
	const createdTextures = [];
	const textureWrites = [];
	const bufferWrites = [];
	const blasCreates = [];
	const tlasCreates = [];
	const tlasUpdates = [];
	let gpuFramesExecuted = 1;
	let flushCalls = 0;
	let lastShaderHandle = 0;

	return {
		isNative: true,
		backend: 'd3d12',
		destroyed,
		createdBuffers,
		createdTextures,
		textureWrites,
		bufferWrites,
		blasCreates,
		tlasCreates,
		tlasUpdates,
		get flushCalls() { return flushCalls; },
		setGpuFramesExecuted( v ) { gpuFramesExecuted = v; },
		getAdapterInfo: () => ( { framesExecuted: gpuFramesExecuted, features: { rayTracing: true } } ),
		getLastError: () => ( { seq: 0, message: '' } ),
		getUploadQueueStats: () => ( { valid: true, usedBytes: 0, capacityBytes: 16 * 1024 * 1024 } ),
		flushUploadQueue: async () => { flushCalls ++; },
		pumpFrame: () => {},
		setTargetCanvasSize: () => true,
		whenCanvasReady: async () => true,
		createBuffer( desc ) {

			const res = { handle: nextHandle ++, sizeBytes: desc.sizeBytes, usage: desc.usage, label: desc.label };
			createdBuffers.push( res );
			return res;

		},
		writeBuffer( buf, offset, data ) {

			if ( overrides.writeBuffer ) return overrides.writeBuffer( buf, offset, data );
			bufferWrites.push( { handle: buf.handle, offset, byteLength: data.byteLength } );
			return true;

		},
		createTexture( desc ) {

			const res = { handle: nextHandle ++, ...desc };
			createdTextures.push( res );
			return res;

		},
		writeTexture( tex, desc, data ) {

			textureWrites.push( { handle: tex.handle, ...desc, byteLength: data.byteLength, data: Uint8Array.from( data ) } );
			return true;

		},
		createShaderModule( desc ) {

			const res = { handle: nextHandle ++, ...desc };
			lastShaderHandle = res.handle;
			return res;

		},
		getLastShaderDiag: ( shader ) => ( { valid: true, ok: true, shaderHandle: shader?.handle ?? lastShaderHandle, message: '' } ),
		getShaderDiagnostic: () => ( { ready: true, ok: true, message: '' } ),
		getShaderReflection: () => ( {
			ok: true,
			inputs: [],
			cbuffers: [ {
				name: 'CasimirNodeUniforms',
				sizeBytes: 256,
				vars: [
					{ name: 'cameraPosition', startOffset: 0, sizeBytes: 16, varType: 'float', rows: 1, columns: 4 },
					{ name: 'time', startOffset: 16, sizeBytes: 4, varType: 'float', rows: 1, columns: 1 },
					{ name: 'nodeUniform0', startOffset: 32, sizeBytes: 16, varType: 'float', rows: 1, columns: 4 },
				],
			} ],
		} ),
		createGraphicsPipeline( desc ) {

			return { handle: nextHandle ++, ...desc };

		},
		createComputePipeline( desc ) {

			return { handle: nextHandle ++, ...desc };

		},
		createBLAS( desc ) {

			const blas = { handle: nextHandle ++, ...desc };
			blasCreates.push( blas );
			return blas;

		},
		updateBLAS: () => true,
		createTLAS( desc ) {

			const tlas = { handle: nextHandle ++, instanceCount: desc.instances.length };
			tlasCreates.push( tlas );
			return tlas;

		},
		updateTLAS( tlas, instances ) {

			tlasUpdates.push( { handle: tlas.handle, instanceCount: instances.length } );
			return true;

		},
		getDescriptorIndex: ( res ) => ( res?.handle || 1 ) * 2,
		createCommandEncoder: () => new BinaryCommandEncoder( () => true ),
		destroy( res ) {

			if ( res ) destroyed.push( res );
			return true;

		},
		...overrides,
	};

}

test( 'Wave 1 (#1): InterleavedBuffer attributes coalesce onto one shared inputSlot with alignedByteOffset', async () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const runtime = new NodeMaterialRuntime( device, cache, { info: { render: { frame: 1 } } } );

	const interleaved = new InterleavedBuffer( new Float32Array( 3 * 5 ), 5 );
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new InterleavedBufferAttribute( interleaved, 3, 0 ) );
	geo.setAttribute( 'uv', new InterleavedBufferAttribute( interleaved, 2, 3 ) );
	const mat = new MeshBasicNodeMaterial();
	mat.colorNode = vec4( attribute( 'uv', 'vec2' ), 0, 1 );
	const mesh = new Mesh( geo, mat );
	const scene = new Scene();
	scene.add( mesh );
	const camera = new PerspectiveCamera( 60, 1, 0.1, 100 );

	await runtime.ready( scene, camera );
	const draw = runtime.prepareDraw(
		{ _uniforms: new WeakMap(), _uniformEntries: new Set() },
		mesh, mat, cache.getGeometry( mesh ), { scene, camera, time: 0, deltaSeconds: 0.016 },
	);
	assert.equal( draw.vertexBuffers.length, 1, 'Interleaved position+uv must bind 1 shared vertex buffer slot' );
	assert.equal( draw.vertexBuffers[ 0 ].offset, 0 );
	const posStream = draw.vertexInputs.find( ( s ) => s.attributeName === 'position' );
	const uvStream = draw.vertexInputs.find( ( s ) => s.attributeName === 'uv' );
	assert.equal( posStream.inputSlot, uvStream.inputSlot );
	assert.equal( posStream.alignedByteOffset, 0 );
	assert.equal( uvStream.alignedByteOffset, 12 );
	assert.equal( draw.vertexBufferHandles.length, 1 );

} );

test( 'Wave 1 (#2 + #3): GpuResourceCache defers frame retirement and NodeUniformRing flushes + retires old buffer on mid-frame growth', () => {

	let failOnce = true;
	const writes = [];
	const device = createMockDevice( {
		writeBuffer( buf, offset, data ) {

			if ( failOnce && data.byteLength === 256 ) {

				failOnce = false;
				return false;

			}

			writes.push( { handle: buf.handle, offset, byteLength: data.byteLength } );
			return true;

		},
	} );
	const cache = new GpuResourceCache( device );
	const fakeBuf = device.createBuffer( { sizeBytes: 64, usage: 1, label: 'retired' } );
	cache._retire( fakeBuf );
	cache.releaseRetired( 0, 1 );
	assert.equal( device.destroyed.includes( fakeBuf ), false, 'Must not destroy on retirement frame 0' );
	cache.releaseRetired( 2, 2 );
	assert.equal( device.destroyed.includes( fakeBuf ), false, 'Must not destroy before frame + GPU age threshold' );
	cache.releaseRetired( 3, 4 );
	assert.equal( device.destroyed.includes( fakeBuf ), true, 'Must destroy once CPU and GPU frame thresholds pass' );

	// NodeUniformRing mid-frame growth must flush staged bytes into old buffer, defer destroy, and retry backpressure
	const ring = new NodeUniformRing( device );
	ring.beginFrame();
	const s0 = ring.allocate( new Uint8Array( 256 ) );
	const firstHandle = s0.buffer.handle;
	// Trigger growth past 64 KiB
	const s1 = ring.allocate( new Uint8Array( 70 * 1024 ) );
	assert.notEqual( s1.buffer.handle, firstHandle, 'Growth must allocate a new ring buffer' );
	assert.equal( device.destroyed.some( ( r ) => r.handle === firstHandle ), false, 'Old ring buffer must be retired, not destroyed immediately' );
	assert.ok( writes.some( ( w ) => w.handle === firstHandle && w.byteLength === 256 ), 'Staged draws in old buffer must be flushed before switching' );
	ring.flush();
	assert.ok( writes.some( ( w ) => w.handle === s1.buffer.handle ), 'New buffer slice must be flushed' );
	ring.dispose();
	assert.ok( device.destroyed.some( ( r ) => r.handle === firstHandle ), 'dispose() must release retired ring buffers' );

} );

test( 'Wave 2 (#5, #6, #7, #8, #9, #10, #11): Offscreen barrier, BloomPass deps, TSL matrices/inverse/local storage, even scaled targets, layers + culling', () => {

	// #6 BloomPass honors custom options.dependencies
	const bloom = new BloomPass( { dependencies: [ 'PostHdrPrepPass' ] } );
	assert.deepEqual( bloom.dependencies, [ 'PostHdrPrepPass' ] );
	assert.equal( bloom._explicitDependencies, true );

	// #9 expandScalarSplats handles non-string safely
	assert.equal( expandScalarSplats( null ), null );
	assert.equal( expandScalarSplats( undefined ), undefined );

	// #7 + #8 TSL matrix constructor, column indexing, constant matrix, inverse(), and function-scoped storage buffer
	const sbAttr = new StorageBufferAttribute( new Float32Array( 16 ), 4 );
	sbAttr.gpuBuffer = new StorageBuffer( sbAttr.array, { stride: 16, itemSize: 4, count: 4 } );
	const mat = new MeshBasicNodeMaterial();
	const constMat = new Matrix3().set( 1, 2, 3, 4, 5, 6, 7, 8, 9 );
	const joinedMat = mat3( vec3( 1, 0, 0 ), vec3( 0, 1, 0 ), vec3( 0, 0, 1 ) );
	const invMat = inverse( joinedMat );
	const col0 = invMat.element( 0 );
	const bufRead = storage( sbAttr, 'vec4', 4 ).element( 0 );
	mat.colorNode = vec4( col0.add( vec3( uniform( constMat ).element( 0 ) ) ).add( bufRead.xyz ), 1 );
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	const mesh = new Mesh( geo, mat );
	const builder = new HLSLNodeBuilder( mesh, { isNative: true, reversedDepthBuffer: true } );
	builder.camera = new PerspectiveCamera( 60, 1, 0.1, 100 );
	builder.build();
	assert.match( builder.fragmentShader, /CasimirInverse\(/ );
	assert.match( builder.fragmentShader, /transpose\(\s*float3x3\(/ );
	assert.match( builder.fragmentShader, /transpose\([^)]*\)\[\s*0u?\s*\]/ );
	assert.match( builder.fragmentShader, /float3x3 CasimirInverse\(/ );
	// #8 Storage buffer must be declared INSIDE PSMain, not before PSMain
	const psMainIdx = builder.fragmentShader.indexOf( 'CasimirPSOutput PSMain(' );
	const storageDeclIdx = builder.fragmentShader.indexOf( 'RWStructuredBuffer<float4>' );
	assert.ok( psMainIdx > 0 && storageDeclIdx > psMainIdx, 'Storage buffer ResourceDescriptorHeap binding must be inside PSMain function scope' );
	// generateConst matrix transpose check
	assert.match( builder.generateConst( 'mat4', new Matrix4() ), /^transpose\(\s*float4x4\(/ );

	// #10 Scaled internal render targets align to multiples of 2 without mutating display physicalSize
	const device = createMockDevice();
	const renderer = new NativeRenderer( { device, width: 1279, height: 719, allocateTargets: true } );
	assert.equal( renderer._physicalSize[ 0 ], 1279, 'Physical canvas width must stay exact at renderScale=1' );
	assert.equal( renderer._physicalSize[ 1 ], 719, 'Physical canvas height must stay exact at renderScale=1' );
	renderer.setRenderScale( 0.67 );
	assert.equal( renderer.renderWidth % 2, 0, 'Scaled internal renderWidth must align to even integer' );
	assert.equal( renderer.renderHeight % 2, 0, 'Scaled internal renderHeight must align to even integer' );

	// #5 OffscreenViewPass emits SHADER_READ_ALL barrier after endRenderPass
	const barriers = [];
	const fakeEncoder = {
		beginRenderPass: () => {},
		setViewportScissor: () => {},
		endRenderPass: () => {},
		barrier: ( list ) => barriers.push( ...list ),
	};
	const offColor = device.createTexture( { width: 32, height: 32, format: 'rgba16float' } );
	const emptyScene = new Scene();
	const cam = new PerspectiveCamera( 60, 1, 0.1, 100 );
	recordOffscreenView( renderer, fakeEncoder, emptyScene, cam, { colorTarget: offColor } );
	assert.ok( barriers.some( ( b ) => b.resource === offColor && b.stateAfter === ResourceState.SHADER_READ_ALL ),
		'OffscreenViewPass must transition color target to SHADER_READ_ALL after endRenderPass' );

	// #11 InstancedBufferGeometry default instanceCount=Infinity clamps to InstancedBufferAttribute count
	const ibg = new InstancedBufferGeometry();
	ibg.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	ibg.setAttribute( 'offset', new InstancedBufferAttribute( new Float32Array( 5 * 3 ), 3 ) );
	assert.equal( ibg.instanceCount, Infinity );
	const ibgMesh = new Mesh( ibg, new MeshBasicMaterial() );
	const instScene = new Scene();
	// Layer-filtered mesh + frustum-culled InstancedMesh with boundingSphere
	const hiddenLayerMesh = new Mesh( geo, new MeshBasicMaterial() );
	hiddenLayerMesh.layers.set( 2 );
	const culledInst = new InstancedMesh( geo, new MeshBasicMaterial(), 4 );
	culledInst.boundingSphere = new Sphere( new Vector3( 0, 0, 500 ), 1 );
	instScene.add( ibgMesh, hiddenLayerMesh, culledInst );
	cam.position.set( 0, 0, 5 );
	cam.lookAt( 0, 0, 0 );
	cam.updateMatrixWorld();
	cam.updateProjectionMatrix();
	const drawn = [];
	const origDraw = renderer._forwardPass;
	renderer._ready = true;
	renderer.builtins.pipeline = () => ( { handle: 99 } );
	renderer.builtins.variant = () => ( { streams: [ { semanticName: 'POSITION', attributeName: 'position', inputSlot: 0 } ], flags: 0 } );
	renderer._forwardPass = ( _enc, stage, ctx ) => {

		if ( stage === 'opaque' ) drawn.push( ...ctx.objects );

	};

	renderer.render( instScene, cam );
	renderer._forwardPass = origDraw;
	assert.ok( drawn.includes( ibgMesh ), 'Default layer 0 mesh should render' );
	assert.equal( drawn.includes( hiddenLayerMesh ), false, 'Layer 2 mesh must be filtered by camera.layers' );
	assert.equal( drawn.includes( culledInst ), false, 'InstancedMesh with out-of-frustum boundingSphere must be culled' );
	renderer.dispose();

} );

test( 'Wave 3 (#12 + #13): TextureResourceStore supports DataArrayTexture & RedFormat; AccelerationStructureManager supports rtExclude, prewarm, and O(1) manual static cache', async () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );

	// #12 DataArrayTexture (3 layers of 2x2 RGBA8)
	const arrData = new Uint8Array( 2 * 2 * 4 * 3 );
	for ( let layer = 0; layer < 3; layer ++ ) arrData.fill( ( layer + 1 ) * 40, layer * 16, ( layer + 1 ) * 16 );
	const arrTex = new DataArrayTexture( arrData, 2, 2, 3 );
	const arrRes = cache.ensureTexture( arrTex );
	assert.equal( arrRes.arrayLayers, 3 );
	const arrWrites = device.textureWrites.filter( ( w ) => w.handle === arrRes.handle );
	assert.equal( arrWrites.length, 3 );
	assert.deepEqual( arrWrites.map( ( w ) => w.arrayLayer ), [ 0, 1, 2 ] );
	assert.equal( arrWrites[ 2 ].data[ 0 ], 120 );

	// #12 Single-channel RedFormat (1028) expands to (r, 0, 0, 255)
	const redTex = new DataTexture( new Uint8Array( [ 10, 20, 30, 40 ] ), 2, 2, RedFormat, UnsignedByteType );
	const redRes = cache.ensureTexture( redTex );
	const redWrite = device.textureWrites.find( ( w ) => w.handle === redRes.handle );
	assert.equal( redWrite.byteLength, 16 );
	assert.deepEqual( Array.from( redWrite.data.subarray( 0, 8 ) ), [ 10, 0, 0, 255, 20, 0, 0, 255 ] );

	// #13 rtExclude, prewarm(), and O(1) manual static caching
	const asm = new AccelerationStructureManager( device, cache );
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	const included = new Mesh( geo, new MeshBasicMaterial() );
	included.userData.rtStatic = true;
	const excluded = new Mesh( geo, new MeshBasicMaterial() );
	excluded.userData.rtExclude = true;
	const scene = new Scene();
	scene.add( included, excluded );

	const progress = [];
	const record = await asm.prewarm( scene, { batchSize: 1, onProgress: ( p ) => progress.push( p ) } );
	assert.equal( record.instances.length, 1, 'rtExclude object must be skipped from BLAS/TLAS' );
	assert.equal( progress.length, 1 );
	assert.ok( device.flushCalls >= 1, 'prewarm() must flush upload queue between batches' );

	asm.setUpdateMode( 'manual' );
	const rec1 = asm.ensure( scene );
	assert.equal( rec1._staticClean, true );
	const table = new RayTracingSceneTable( device, { cache } );
	table.update( rec1 );
	const writesBefore = device.bufferWrites.length;
	const rec2 = asm.ensure( scene );
	table.update( rec2 );
	assert.equal( rec2, rec1 );
	assert.equal( device.bufferWrites.length, writesBefore, 'Static manual mode must skip redundant uploads in O(1)' );
	assert.equal( device.tlasUpdates.length, 0 );

} );
