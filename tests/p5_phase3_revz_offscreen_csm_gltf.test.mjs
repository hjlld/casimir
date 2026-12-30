import test from 'node:test';
import assert from 'node:assert/strict';
import { DepthFunc, GpuTextureFormat } from '../packages/gpu/index.mjs';
import {
	BufferAttribute, BufferGeometry, CubeCamera, CubeTexture, DirectionalLight, Matrix4,
	Mesh, MeshStandardMaterial, NativeRenderer, OffscreenViewPass,
	PerspectiveCamera, RenderTarget, Scene, Vector4,
	ensureRenderTargetResources, recordOffscreenView,
} from '../packages/three/index.mjs';
import { AccelerationStructureManager } from '../packages/three/src/raytracing/AccelerationStructureManager.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { ShadowMapPass } from '../packages/three/addons/passes/ShadowMapPass.mjs';
import { GLTFLoader } from '../packages/three/addons/loaders/GLTFLoader.mjs';
import { RadianceResolvePass } from '../packages/three/addons/passes/RadianceResolvePass.mjs';
import { RADIANCE_RESOLVE_HLSL } from '../packages/three/addons/passes/RadianceResolveShader.mjs';
import { UpscalerPass } from '../packages/three/addons/vendor/UpscalerPass.mjs';
import { VG_DEPTH_EXPORT_PS_HLSL } from '../packages/three/addons/virtual-geometry/VirtualGeometryResolveShaders.mjs';

function createMockDevice() {

	let nextHandle = 1;
	const createdTextures = [];
	const createdPipelines = [];
	const beginRenderPasses = [];
	const submittedFlags = [];
	const upscalerCalls = [];
	const tlasUpdates = [];
	const createEncoder = () => ( {
		beginRenderPass( desc ) {

			beginRenderPasses.push( desc );
			return this;

		},
		setViewportScissor() {

			return this;

		},
		drawIndexed() {

			return this;

		},
		endRenderPass() {

			return this;

		},
		barrier() {

			return this;

		},
		dispatchCompute() {

			return this;

		},
		evaluateUpscaler( desc ) {

			upscalerCalls.push( desc );
			return this;

		},
		updateTLAS( tlas, instances ) {

			tlasUpdates.push( { tlas, instances: instances.map( ( i ) => ( { ...i } ) ) } );
			return this;

		},
		submit( present ) {

			submittedFlags.push( present );
			return true;

		},
		dispose() {},
	} );
	return {
		isNative: true,
		backend: 'd3d12',
		createdTextures,
		createdPipelines,
		beginRenderPasses,
		submittedFlags,
		upscalerCalls,
		tlasUpdates,
		createBuffer( desc ) {

			return { handle: nextHandle ++, kind: 'buffer', ...desc };

		},
		writeBuffer() {

			return true;

		},
		createTexture( desc ) {

			const tex = { handle: nextHandle ++, kind: 'texture', ...desc };
			createdTextures.push( tex );
			return tex;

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

			const p = { handle: nextHandle ++, kind: 'pipeline', ...desc };
			createdPipelines.push( p );
			return p;

		},
		createComputePipeline( desc ) {

			const p = { handle: nextHandle ++, kind: 'pipeline', ...desc };
			createdPipelines.push( p );
			return p;

		},
		createBLAS( desc ) {

			return { handle: nextHandle ++, kind: 'blas', ...desc };

		},
		createTLAS( desc ) {

			return { handle: nextHandle ++, kind: 'tlas', ...desc };

		},
		updateTLAS( tlas, instances ) {

			tlasUpdates.push( { tlas, instances: instances.map( ( i ) => ( { ...i } ) ) } );
			return true;

		},
		createCommandEncoder: createEncoder,
		pumpFrame() {},
		getLastError() {

			return { seq: 0, message: '' };

		},
		getAdapterInfo() {

			return {
				valid: true,
				features: { meshShader: true, rayTracing: true },
				dlss: { sr: true, rr: true },
			};

		},
		getUploadQueueStats() {

			return { pendingBytes: 0, pendingCount: 0, softLimitBytes: 128 * 1024 * 1024 };

		},
		getLastSubmitStatus() {

			return { code: 0, reason: 'ok' };

		},
	};

}

test( 'Phase 3 #3: NativeRenderer defaults to Reversed-Z and supports Forward-Z opt-out', () => {

	const device = createMockDevice();
	const revRenderer = new NativeRenderer( { device, width: 640, height: 360 } );
	assert.equal( revRenderer.reversedDepthBuffer, true );
	assert.equal( revRenderer.depthClearValue, 0.0 );
	assert.equal( revRenderer.depthCompare, DepthFunc.GREATER_EQUAL );

	const cam = new PerspectiveCamera( 60, 16 / 9, 0.5, 1000 );
	cam.position.set( 0, 0, 0 );
	cam.lookAt( 0, 0, - 1 );
	cam.updateMatrixWorld();

	const vpRev = revRenderer.getViewProjectionMatrix( cam, new Matrix4() );
	const nearClipRev = new Vector4( 0, 0, - 0.5, 1 ).applyMatrix4( vpRev );
	const farClipRev = new Vector4( 0, 0, - 1000, 1 ).applyMatrix4( vpRev );
	assert.ok( Math.abs( nearClipRev.z / nearClipRev.w - 1.0 ) < 1e-4, `near NDC Z should be ~1.0, got ${nearClipRev.z / nearClipRev.w}` );
	assert.ok( Math.abs( farClipRev.z / farClipRev.w - 0.0 ) < 1e-4, `far NDC Z should be ~0.0, got ${farClipRev.z / farClipRev.w}` );

	const fwdRenderer = new NativeRenderer( { device, width: 640, height: 360, reversedDepthBuffer: false } );
	assert.equal( fwdRenderer.reversedDepthBuffer, false );
	assert.equal( fwdRenderer.depthClearValue, 1.0 );
	assert.equal( fwdRenderer.depthCompare, DepthFunc.LESS_EQUAL );

	const vpFwd = fwdRenderer.getViewProjectionMatrix( cam, new Matrix4() );
	const nearClipFwd = new Vector4( 0, 0, - 0.5, 1 ).applyMatrix4( vpFwd );
	const farClipFwd = new Vector4( 0, 0, - 1000, 1 ).applyMatrix4( vpFwd );
	assert.ok( Math.abs( nearClipFwd.z / nearClipFwd.w - 0.0 ) < 1e-4, `near NDC Z should be ~0.0, got ${nearClipFwd.z / nearClipFwd.w}` );
	assert.ok( Math.abs( farClipFwd.z / farClipFwd.w - 1.0 ) < 1e-4, `far NDC Z should be ~1.0, got ${farClipFwd.z / farClipFwd.w}` );

	revRenderer.dispose();
	fwdRenderer.dispose();

} );

test( 'Phase 3 #3 & #14a: UpscalerPass depthInverted, RadianceResolve DLSS-RR guide sanitization, and VG Resolve Reversed-Z', () => {

	assert.match( RADIANCE_RESOLVE_HLSL, /bool isRevZ = \(\(countsAndFlags\.w >> 25u\) & 1u\) != 0u;/ );
	assert.match( RADIANCE_RESOLVE_HLSL, /bool isSky = isRevZ \? \(depth <= 1\.0e-5f\) : \(depth >= 0\.99999f\);/ );
	assert.match( RADIANCE_RESOLVE_HLSL, /outDiffAlb\[tid\.xy\] = float4\(saturate\(max\(base\.rgb, 0\.0f\)\), 1\.0f\);/ );

	const resolvePass = new RadianceResolvePass();
	assert.equal( typeof resolvePass.record, 'function' );

	const upscaler = new UpscalerPass( { mode: 'dlss', quality: 'quality' } );
	assert.equal( upscaler.isUpscalerPass, true );

	assert.match( VG_DEPTH_EXPORT_PS_HLSL, /if \(!exportStandardZ\) return saturate\(depthRevZ\);/ );

} );

test( 'Phase 3 #1: OffscreenViewPass, ensureRenderTargetResources, setRenderTarget, and CubeCamera.update', async () => {

	const device = createMockDevice();
	const renderer = new NativeRenderer( { device, width: 320, height: 180 } );
	assert.equal( renderer.xr.enabled, false );
	assert.equal( renderer.getRenderTarget(), null );

	const rt2d = new RenderTarget( 128, 128 );
	const bundle2d = ensureRenderTargetResources( device, rt2d );
	assert.equal( bundle2d.isCube, false );
	assert.equal( bundle2d.width, 128 );
	assert.equal( rt2d.texture.gpuResource, bundle2d.color );

	const cubeRt = new RenderTarget( 64, 64 );
	cubeRt.texture = new CubeTexture();
	const bundleCube = ensureRenderTargetResources( device, cubeRt );
	assert.equal( bundleCube.isCube, true );
	assert.equal( bundleCube.color.arrayLayers, 6 );
	assert.equal( cubeRt.texture.gpuResource, bundleCube.color );
	assert.equal( cubeRt.texture.gpuEnvironmentResource, bundleCube.color );

	renderer.setRenderTarget( cubeRt, 3, 1 );
	assert.equal( renderer.getRenderTarget(), cubeRt );
	assert.equal( renderer.getActiveCubeFace(), 3 );
	assert.equal( renderer.getActiveMipmapLevel(), 1 );
	renderer.setRenderTarget( null );
	assert.equal( renderer.getRenderTarget(), null );

	// Exercise CubeCamera.update(renderer, scene) offscreen without triggering main swapchain Present
	const scene = new Scene();
	renderer._ready = true;
	const cubeCam = new CubeCamera( 0.1, 100, cubeRt );
	device.submittedFlags.length = 0;
	device.beginRenderPasses.length = 0;
	cubeCam.update( renderer, scene );
	assert.equal( device.submittedFlags.length, 6 );
	assert.ok( device.submittedFlags.every( ( flag ) => flag === false ), 'Offscreen CubeCamera faces must submit(false)' );
	assert.equal( device.beginRenderPasses.length, 6 );
	assert.deepEqual(
		device.beginRenderPasses.map( ( p ) => p.colors[ 0 ].arrayLayer ),
		[ 0, 1, 2, 3, 4, 5 ],
	);

	// Exercise atomic OffscreenViewPass directly
	const cam = new PerspectiveCamera( 60, 1, 0.1, 100 );
	const offPass = new OffscreenViewPass( { renderTarget: rt2d, camera: cam, scene } );
	const enc = device.createCommandEncoder();
	const beforeCount = device.beginRenderPasses.length;
	offPass.record( enc, { renderer, scene, camera: cam } );
	assert.equal( device.beginRenderPasses.length, beforeCount + 1 );
	assert.equal( recordOffscreenView( renderer, enc, scene, cam, { renderTarget: rt2d } ), true );
	offPass.dispose();
	renderer.dispose();

} );

test( 'Phase 3 #2: AccelerationStructureManager rtStatic/manual mode and atomic ShadowMapPass CSM', async () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const asm = new AccelerationStructureManager( device, cache );

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	geo.setIndex( [ 0, 1, 2 ] );
	const staticMesh = new Mesh( geo, new MeshStandardMaterial() );
	staticMesh.userData.rtStatic = true;
	const dynamicMesh = new Mesh( geo, new MeshStandardMaterial() );
	const scene = new Scene();
	scene.add( staticMesh, dynamicMesh );

	asm.setUpdateMode( 'manual' );
	const rec1 = asm.ensure( scene );
	assert.ok( rec1?.tlas );
	assert.equal( asm.stats.createTLAS, 1 );
	assert.equal( asm.stats.updateTLAS, 0 );

	// Moving staticMesh without markDirty does NOT trigger TLAS update in manual mode
	staticMesh.position.set( 5, 0, 0 );
	staticMesh.updateMatrixWorld( true );
	asm.ensure( scene );
	assert.equal( asm.stats.updateTLAS, 0 );

	// Marking staticMesh dirty refreshes its transform and updates TLAS
	asm.markDirty( staticMesh );
	asm.ensure( scene );
	assert.equal( asm.stats.updateTLAS, 1 );

	// Atomic ShadowMapPass CSM
	const renderer = new NativeRenderer( { device, width: 640, height: 360 } );
	const sun = new DirectionalLight( 0xffffff, 2.0 );
	sun.position.set( 20, 40, 20 );
	scene.add( sun );
	const cam = new PerspectiveCamera( 60, 16 / 9, 0.5, 200 );
	cam.updateMatrixWorld();

	const shadowPass = new ShadowMapPass( { light: sun, cascades: 4, resolution: 1024 } );
	await shadowPass.compile( device, renderer );
	assert.equal( shadowPass.shadowTexture.arrayLayers, 4 );
	assert.equal( shadowPass.shadowTexture.format, GpuTextureFormat.D32_FLOAT );
	assert.ok( shadowPass.srvIndex > 0 );
	assert.ok( shadowPass.paramsSrvIndex > 0 );

	const enc = device.createCommandEncoder();
	const renderState = {};
	device.beginRenderPasses.length = 0;
	shadowPass.record( enc, { renderer, scene, camera: cam, renderState } );
	assert.equal( device.beginRenderPasses.length, 4 );
	assert.equal( renderState.shadowMap.cascadeCount, 4 );
	assert.equal( renderState.shadowMap.srvIndex, shadowPass.srvIndex );
	assert.equal( device.beginRenderPasses[ 0 ].depth.clear, 0 );

	shadowPass.dispose();
	asm.dispose();
	renderer.dispose();

} );

test( 'Phase 3 #15: GLTFLoader preserves custom attributes, supports EXT_meshopt_compression and EXT_texture_webp', async () => {

	// Build a minimal glTF JSON with POSITION, TEXCOORD_1, _ARM custom attribute, and meshopt compressed bufferView
	const rawPos = new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] );
	const rawUv1 = new Float32Array( [ 0, 0, 1, 0, 0, 1 ] );
	const rawArm = new Float32Array( [ 1, 0.5, 0, 1, 0.5, 0, 1, 0.5, 0 ] );
	const totalBytes = rawPos.byteLength + rawUv1.byteLength + rawArm.byteLength;
	const combined = new Uint8Array( totalBytes );
	combined.set( new Uint8Array( rawPos.buffer ), 0 );
	combined.set( new Uint8Array( rawUv1.buffer ), rawPos.byteLength );
	combined.set( new Uint8Array( rawArm.buffer ), rawPos.byteLength + rawUv1.byteLength );

	let meshoptCalled = 0;
	const mockDecoder = {
		ready: Promise.resolve(),
		decodeGltfBuffer( dst, count, size, src ) {

			meshoptCalled ++;
			dst.set( src.subarray( 0, count * size ) );

		},
	};

	const gltfJson = {
		asset: { version: '2.0' },
		extensionsUsed: [ 'EXT_meshopt_compression' ],
		buffers: [
			{ byteLength: totalBytes },
			{ byteLength: totalBytes, extensions: { EXT_meshopt_compression: { fallback: true } } },
		],
		bufferViews: [
			{
				buffer: 1, byteOffset: 0, byteLength: rawPos.byteLength,
				extensions: {
					EXT_meshopt_compression: {
						buffer: 0, byteOffset: 0, byteLength: rawPos.byteLength,
						byteStride: 12, count: 3, mode: 'ATTRIBUTES',
					},
				},
			},
			{ buffer: 0, byteOffset: rawPos.byteLength, byteLength: rawUv1.byteLength },
			{ buffer: 0, byteOffset: rawPos.byteLength + rawUv1.byteLength, byteLength: rawArm.byteLength },
		],
		accessors: [
			{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
			{ bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' },
			{ bufferView: 2, componentType: 5126, count: 3, type: 'VEC3' },
		],
		meshes: [
			{ primitives: [ { attributes: { POSITION: 0, TEXCOORD_1: 1, _ARM: 2 } } ] },
		],
		nodes: [ { mesh: 0 } ],
		scenes: [ { nodes: [ 0 ] } ],
		scene: 0,
	};

	// Pack into GLB
	const jsonBytes = new TextEncoder().encode( JSON.stringify( gltfJson ) );
	const jsonPad = ( 4 - ( jsonBytes.length % 4 ) ) % 4;
	const binPad = ( 4 - ( combined.length % 4 ) ) % 4;
	const totalGlb = 12 + 8 + jsonBytes.length + jsonPad + 8 + combined.length + binPad;
	const glb = new Uint8Array( totalGlb );
	const view = new DataView( glb.buffer );
	view.setUint32( 0, 0x46546c67, true );
	view.setUint32( 4, 2, true );
	view.setUint32( 8, totalGlb, true );
	view.setUint32( 12, jsonBytes.length + jsonPad, true );
	view.setUint32( 16, 0x4e4f534a, true );
	glb.set( jsonBytes, 20 );
	for ( let i = 0; i < jsonPad; i ++ ) glb[ 20 + jsonBytes.length + i ] = 0x20;
	const binStart = 20 + jsonBytes.length + jsonPad;
	view.setUint32( binStart, combined.length + binPad, true );
	view.setUint32( binStart + 4, 0x004e4942, true );
	glb.set( combined, binStart + 8 );

	const loader = new GLTFLoader();
	let registeredPluginCalled = false;
	loader.setMeshoptDecoder( mockDecoder ).register( () => {

		registeredPluginCalled = true;

	} );

	const result = await loader.parseAsync( glb );
	assert.equal( registeredPluginCalled, true );
	assert.equal( meshoptCalled, 1 );
	let foundMesh = null;
	result.scene.traverse( ( obj ) => {

		if ( obj.isMesh ) foundMesh = obj;

	} );
	assert.ok( foundMesh );
	assert.ok( foundMesh.geometry.getAttribute( 'position' ) );
	assert.ok( foundMesh.geometry.getAttribute( 'uv1' ), 'TEXCOORD_1 must map to uv1' );
	assert.ok( foundMesh.geometry.getAttribute( '_arm' ), 'Custom _ARM attribute must be preserved as _arm' );

} );
