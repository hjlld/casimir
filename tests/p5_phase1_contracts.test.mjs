import test from 'node:test';
import assert from 'node:assert/strict';
import {
	AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, HemisphereLight,
	InstancedBufferAttribute, InstancedBufferGeometry, InterleavedBuffer, InterleavedBufferAttribute,
	Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PerspectiveCamera, Scene,
} from '../packages/three/index.mjs';
import { attribute, float, Fn, uv } from '../packages/three/tsl.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { HLSLNodeBuilder } from '../packages/three/src/tsl/HLSLNodeBuilder.mjs';
import { NodeMaterialRuntime } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { createLights } from '../packages/three/src/internal/renderer/NativeRendererLights.mjs';
import { drawObject } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';
import { MOTION_BLUR_SOURCE } from '../packages/three/addons/passes/PostShaders.mjs';
import { RADIANCE_RESOLVE_HLSL } from '../packages/three/addons/passes/RadianceResolveShader.mjs';
import { buildRestirGiShader } from '../packages/three/addons/passes/ReSTIRGIShader.mjs';

function createMockDevice() {

	let nextHandle = 1;
	const buffers = new Map();
	const writes = [];
	let shaderCompiles = 0;
	return {
		isNative: true,
		backend: 'd3d12',
		writes,
		get shaderCompiles() {

			return shaderCompiles;

		},
		createBuffer( desc ) {

			const resource = { handle: nextHandle ++, kind: 'buffer', sizeBytes: desc.sizeBytes, label: desc.label };
			buffers.set( resource.handle, new Uint8Array( desc.sizeBytes ) );
			return resource;

		},
		writeBuffer( resource, offset, bytes ) {

			const view = bytes instanceof Uint8Array
				? bytes
				: new Uint8Array( bytes.buffer, bytes.byteOffset, bytes.byteLength );
			writes.push( { handle: resource.handle, label: resource.label, offset, byteLength: view.byteLength, snapshot: view.slice() } );
			const target = buffers.get( resource.handle );
			if ( target ) target.set( view, offset );
			return true;

		},
		getDescriptorIndex( resource ) {

			return 1000 + ( resource?.handle ?? 0 );

		},
		destroy() {},
		createShaderModule( desc ) {

			shaderCompiles ++;
			return { handle: nextHandle ++, kind: 'shader', ...desc };

		},
		waitForShader() {

			return Promise.resolve( { ok: true, status: 'ready' } );

		},
		getShaderReflection() {

			return { ok: true, inputs: [], cbuffers: [] };

		},
		createGraphicsPipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', ...desc };

		},
		getLastError() {

			return { seq: 0, message: '' };

		},
		pumpFrame() {},
	};

}

test( 'Phase 1 (#7): NativeRendererDraw respects InstancedBufferGeometry.instanceCount on plain Mesh', () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const geo = new InstancedBufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	geo.setAttribute( 'offset', new InstancedBufferAttribute( new Float32Array( 15 ), 3 ) );
	geo.instanceCount = 5;
	const mesh = new Mesh( geo );
	mesh.material = { isMaterial: true };
	const draws = [];
	const encoder = { drawIndexed( cmd ) {

		draws.push( cmd );

	} };
	const renderer = {
		cache,
		info: { render: { calls: 0, triangles: 0 } },
		_frameGeometryRecords: new WeakMap(),
		_builtinVertexBuffers: new WeakMap(),
		_uniformOffsets: new WeakMap(),
		_prevModelOffsets: new WeakMap(),
		_uniformRingBuffer: { handle: 99 },
		_uniformStride: 256,
		_prevModelRingBuffer: null,
		_cameraMotionBuffer: null,
		_drawObjectNode( object, material, geometry ) {

			return {
				pipeline: { handle: 77 },
				cbvHandles: [ { handle: 88 } ],
				vertexInputs: [],
				vertexBuffers: [ { buffer: geometry.attributes.get( 'position' ).resource, offset: 0, stride: 12 } ],
			};

		},
		nodeMaterials: {
			prepareDraw( _r, _o, _m, geometry ) {

				return {
					pipeline: { handle: 77 },
					cbvHandles: [ { handle: 88 } ],
					vertexInputs: [],
					vertexBuffers: [ { buffer: geometry.attributes.get( 'position' ).resource, offset: 0, stride: 12 } ],
				};

			},
		},
	};
	mesh.material.isNodeMaterial = true;
	drawObject( renderer, encoder, mesh, { splitLightingActive: false, useMrt: false } );
	assert.equal( draws.length, 1 );
	assert.equal( draws[ 0 ].instanceCount, 5 );
	assert.equal( renderer.info.render.triangles, 5 );

} );

test( 'Phase 1 (#8): GpuResourceCache incrementally syncs non-position, InstancedBufferAttribute, and InterleavedBufferAttribute updates', () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const geo = new InstancedBufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	const site = new InstancedBufferAttribute( new Float32Array( [ 1, 2, 3, 4, 5, 6 ] ), 3 );
	geo.setAttribute( 'site', site );
	const interleavedBuf = new InterleavedBuffer( new Float32Array( [ 10, 20, 30, 40, 50, 60 ] ), 2 );
	geo.setAttribute( 'customUv', new InterleavedBufferAttribute( interleavedBuf, 2, 0 ) );

	const first = cache.getGeometry( geo );
	const initialWrites = device.writes.length;

	// Mutate InstancedBufferAttribute without touching position
	site.array[ 0 ] = 99;
	site.needsUpdate = true;
	const second = cache.getGeometry( geo );
	assert.equal( second, first, 'should reuse cached geometry record without rebuilding' );
	assert.equal( device.writes.length, initialWrites + 1 );
	assert.equal( new Float32Array( device.writes.at( - 1 ).snapshot.buffer )[ 0 ], 99 );

	// Mutate InterleavedBufferAttribute data
	interleavedBuf.array[ 0 ] = 777;
	interleavedBuf.needsUpdate = true;
	const third = cache.getGeometry( geo );
	assert.equal( third, first );
	assert.equal( device.writes.length, initialWrites + 2 );
	assert.equal( new Float32Array( device.writes.at( - 1 ).snapshot.buffer )[ 0 ], 777 );

} );

test( 'Phase 1 (#9 & #19): HLSLNodeBuilder deduplicates custom attributes starting at TEXCOORD2, maps mod to CasimirMod, and escapes point keyword', () => {

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( 9 ), 3 ) );
	geo.setAttribute( 'uv', new BufferAttribute( new Float32Array( 6 ), 2 ) );
	geo.setAttribute( 'customA', new BufferAttribute( new Float32Array( 9 ), 3 ) );
	geo.setAttribute( 'customB', new BufferAttribute( new Float32Array( 6 ), 2 ) );
	geo.setAttribute( 'point', new BufferAttribute( new Float32Array( 9 ), 3 ) );

	const mat = new MeshBasicNodeMaterial();
	mat.colorNode = Fn( () => {

		const a = attribute( 'customA', 'vec3' );
		const aAgain = attribute( 'customA', 'vec3' );
		const b = attribute( 'customB', 'vec2' );
		const pt = attribute( 'point', 'vec3' );
		const localPoint = float( 1.5 ).mod( 0.5 ).toVar( 'point' );
		return a.add( aAgain ).add( pt ).add( b.x ).add( uv().x ).add( localPoint );

	} )();

	const mesh = new Mesh( geo, mat );
	const builder = new HLSLNodeBuilder( mesh, {} );
	builder.camera = new PerspectiveCamera( 60, 1, 0.1, 100 );
	builder.scene = new Scene();
	builder.build();

	// #9: uv stays TEXCOORD0, custom attributes get distinct TEXCOORD2+ semantics and dedup by name
	assert.match( builder.vertexShader, /\buv\s*:\s*TEXCOORD0\b/ );
	assert.match( builder.vertexShader, /\bcustomA\s*:\s*TEXCOORD2\b/ );
	assert.match( builder.vertexShader, /\bcustomB\s*:\s*TEXCOORD[34]\b/ );
	const customAAttrs = builder.attributes.filter( ( attr ) => ( attr.sourceName ?? attr.name ) === 'customA' );
	assert.equal( customAAttrs.length, 1 );

	// #19: mod emits CasimirMod (not raw mod or fmod) and HLSL reserved keyword 'point' is escaped
	assert.match( builder.fragmentShader + builder.vertexShader, /CasimirMod\(/ );
	assert.doesNotMatch( builder.fragmentShader + builder.vertexShader, /\bmod\s*\(/ );
	assert.doesNotMatch( builder.vertexShader + builder.fragmentShader, /\bfloat3?\s+point\b/ );

	// sourceName preserves original geometry attribute key even when HLSL identifier is escaped
	const ptAttr = builder.attributes.find( ( attr ) => attr.sourceName === 'point' );
	assert.ok( ptAttr, 'attribute.sourceName should preserve original geometry attribute name' );
	assert.notEqual( ptAttr.name, 'point', 'HLSL identifier should be escaped away from reserved keyword point' );

} );

test( 'Phase 1 (#10 & #11): NodeMaterialRuntime dedups shared materials, traverses hidden objects, and isolates material.opacity across materials', async () => {

	const device = createMockDevice();
	const cache = new GpuResourceCache( device );
	const runtime = new NodeMaterialRuntime( device, cache, { info: { render: { frame: 1 } } } );

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( 9 ), 3 ) );
	const sharedGlass = new MeshBasicNodeMaterial( { transparent: true, opacity: 0.044, color: 0xff0000 } );
	const opaqueOther = new MeshStandardNodeMaterial( { opacity: 1.0, color: 0x00ff00 } );

	const scene = new Scene();
	const m1 = new Mesh( geo, sharedGlass );
	const m2 = new Mesh( geo, sharedGlass );
	const hiddenMesh = new Mesh( geo, opaqueOther );
	hiddenMesh.visible = false;
	scene.add( m1, m2, hiddenMesh );

	const camera = new PerspectiveCamera( 60, 1, 0.1, 100 );
	await runtime.ready( scene, camera, { concurrency: 2 } );

	// #10: hiddenMesh compiled despite visible=false; sharedGlass compiled only once (2 materials total = 4 shader modules)
	assert.ok( runtime.materials.get( sharedGlass ), 'shared material compiled' );
	assert.ok( runtime.materials.get( opaqueOther ), 'hidden material compiled via traverse()' );
	assert.equal( device.shaderCompiles, 4, 'shared material must only compile once (2 materials x VS/PS = 4)' );

	// #11: after compiling opaqueOther (opacity=1), updating sharedGlass must restore opacity=0.044 via updateReference()
	const glassCompiled = runtime.materials.get( sharedGlass );
	runtime._updateNodes( glassCompiled.builder, m1, sharedGlass, scene, camera, { time: 0, deltaSeconds: 0.016 } );
	const opacityRef = glassCompiled.builder.updateNodes.find( ( n ) => n?.property === 'opacity' );
	assert.ok( opacityRef, 'transparent MeshBasicNodeMaterial should track opacity MaterialReferenceNode' );
	assert.equal( opacityRef.reference, sharedGlass, 'updateReference must rebind singleton MaterialReferenceNode to sharedGlass' );
	assert.ok( Math.abs( opacityRef.node.value - 0.044 ) < 1e-5, `expected opacity 0.044, got ${opacityRef.node.value}` );

} );

test( 'Phase 1 (#13): HemisphereLight encoded in slot 128 without shifting direct lights or breaking dark-scene zero floor', () => {

	const device = createMockDevice();
	const renderer = { device, _lightsData: new Float32Array( 16 * 129 ), _lightsBuffer: null };
	const scene = new Scene();
	const sun = new DirectionalLight( 0xffffff, 2.0 );
	sun.position.set( 0, 10, 0 );
	const amb1 = new AmbientLight( 0x202020, 1.0 );
	const amb2 = new AmbientLight( 0x101010, 1.0 );
	const hemi = new HemisphereLight( new Color( 0.4, 0.6, 1.0 ), new Color( 0.2, 0.15, 0.1 ), 0.5 );
	scene.add( sun, amb1, amb2, hemi );

	const res = createLights( renderer, scene );
	assert.equal( res.count, 1, 'direct light count must exclude HemisphereLight' );
	assert.equal( res.hasHemisphere, true );
	assert.ok( res.ambient[ 0 ] > amb1.color.r, 'multiple AmbientLights must accumulate' );

	const hemiBase = 128 * 16;
	assert.equal( renderer._lightsData[ hemiBase + 3 ], 1, 'slot 128 w flag marks active HemisphereLight' );
	assert.ok( Math.abs( renderer._lightsData[ hemiBase + 0 ] - 0.1 ) < 1e-5, 'groundColor.r * intensity' );
	assert.ok( Math.abs( renderer._lightsData[ hemiBase + 8 ] - 0.2 ) < 1e-5, 'skyColor.r * intensity' );
	assert.equal( renderer._lightsData[ hemiBase + 11 ], 3, 'slot 128 type = 3' );

	// Verify dark scene without HemisphereLight zeroes slot 128
	const darkScene = new Scene();
	darkScene.add( sun.clone() );
	const darkRes = createLights( renderer, darkScene );
	assert.equal( darkRes.hasHemisphere, false );
	assert.equal( renderer._lightsData[ hemiBase + 3 ], 0 );

	// Shaders reference casimirSampleHemisphereLight cleanly
	assert.match( RADIANCE_RESOLVE_HLSL, /casimirSampleHemisphereLight/ );
	assert.match( buildRestirGiShader(), /casimirSampleHemisphereLight/ );

} );

test( 'Phase 1 (#14b): MotionBlurPass shader maps display UVs to render-res MotionTexture & SceneDepth via GetDimensions', () => {

	assert.match( MOTION_BLUR_SOURCE, /MotionTexture\.GetDimensions\(/ );
	assert.match( MOTION_BLUR_SOURCE, /SceneDepth\.GetDimensions\(/ );
	assert.doesNotMatch( MOTION_BLUR_SOURCE, /MotionTexture\.Load\(int3\(p,0\)\)/ );

} );
