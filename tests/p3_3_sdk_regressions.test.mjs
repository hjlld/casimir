import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VertexFormat } from '@casimir-gpu/gpu';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { BuiltinPipelines } from '../packages/three/src/renderer/BuiltinPipelines.mjs';
import { packLegacyBuiltinUniforms } from '../packages/three/src/renderer/BuiltinUniformEncoder.mjs';
import { nodeVertexFormat } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { isMeshletConeCulled } from '../packages/three/src/meshlet/MeshletAsset.mjs';
import { GltfParser } from '../packages/three/addons/loaders/gltf-parser.mjs';
import { HardwareVideoTexture } from '../packages/three/src/textures/HardwareVideoTexture.mjs';
import {
	BLOOM_COMBINE_SOURCE, DOF_SOURCE, MOTION_BLUR_SOURCE, UPSAMPLE_SOURCE,
} from '../packages/three/addons/passes/PostShaders.mjs';
import { buildRTShader } from '../packages/three/addons/passes/RTShaderLibrary.mjs';
import { buildRestirGiShader } from '../packages/three/addons/passes/ReSTIRGIShader.mjs';

test( 'TSL NodeAttribute vector aliases preserve dense vertex layouts', () => {

	assert.equal( nodeVertexFormat( 'vec3' ), nodeVertexFormat( 'float3' ) );
	assert.equal( nodeVertexFormat( 'vec2' ), nodeVertexFormat( 'float2' ) );
	assert.equal( nodeVertexFormat( 'uvec4' ), nodeVertexFormat( 'uint4' ) );
	// FLOAT3 + FLOAT3 + FLOAT2 is 32 bytes per vertex, not 12 bytes.
	const componentBytes = ( format ) => format === VertexFormat.FLOAT3 ? 12 :
		format === VertexFormat.FLOAT2 ? 8 : 0;
	const stride = [ 'vec3', 'vec3', 'vec2' ].reduce( ( total, type ) =>
		total + componentBytes( nodeVertexFormat( type ) ), 0 );
	assert.equal( stride, 32 );

} );

test( 'hardware video texture refuses to claim readiness without a decoder', async () => {

	let pumped = 0;
	const texture = new HardwareVideoTexture( {
		createVideoTexture() {

			return { handle: 7 };

		},
		getAdapterInfo() {

			return { apiSupport: { videoDecode: false }, features: { videoDecode: false } };

		},
		pumpFrame() {

			pumped ++;

		},
	}, 'missing-codec.mp4' );
	await assert.rejects( texture.ready( 2 ), /videoDecode is unavailable/ );
	assert.equal( texture._ready, false );
	assert.match( texture.error.message, /HardwareVideoTexture requires/ );
	assert.ok( pumped > 0 );

} );

test( 'readback and GPU picking piggyback without an empty presented frame', () => {

	const deviceSource = readFileSync( 'packages/gpu/src/device-bindings.mjs', 'utf8' );
	const rendererSource = readFileSync( 'packages/three/src/renderer/NativeRenderer.mjs', 'utf8' );
	const frameSource = readFileSync( 'packages/three/src/internal/renderer/NativeRendererFrame.mjs', 'utf8' );
	const raycasterSource = readFileSync( 'packages/three/src/raytracing/GpuRaycaster.mjs', 'utf8' );
	assert.match( deviceSource, /_enqueueFrameTask\(/ );
	assert.match( deviceSource, /_drainFrameTasks\(/ );
	assert.match( rendererSource, /renderFrame\( this, scene, camera, deltaSeconds, options \)/ );
	assert.match( frameSource, /renderer\.device\._drainFrameTasks\?\.\( encoder \)/ );
	assert.match( raycasterSource, /device\._enqueueFrameTask\( \( encoder \) =>/ );
	assert.match( raycasterSource, /encoder\.readbackBuffer\( hitBuffer/ );
	assert.doesNotMatch( raycasterSource, /encoder\.submit\( true \)/ );

} );

test( 'ray tracing and cinematic post sources retain typed, physical sampling contracts', () => {

	const reflection = buildRTShader( 'reflection' );
	const restir = buildRestirGiShader();
	const ao = buildRTShader( 'ao' );
	assert.match( reflection, /reflectionSamples = 4u/ );
	assert.match( reflection, /alpha2/ );
	assert.match( reflection, /RTGlossyEnvironment/ );
	assert.match( restir, /RTLoad2\(g1\.y/ );
	assert.match( ao, /previousPixel/ );
	assert.match( ao, /dot\(previousNormal,currentNormal\)/ );
	assert.match( UPSAMPLE_SOURCE, /AccumTexture/ );
	assert.match( UPSAMPLE_SOURCE, /c \/ 16\.0/ );
	assert.match( BLOOM_COMBINE_SOURCE, /SampleLevel\(CasimirLinearClampSampler/ );
	assert.match( DOF_SOURCE, /24/ );
	assert.match( DOF_SOURCE, /cocSigned/ );
	assert.match( MOTION_BLUR_SOURCE, /IgnNoise/ );
	assert.match( MOTION_BLUR_SOURCE, /clamp\(int\(asfloat\(gParams\[4\]\.z\)\),1,32\)/ );

} );

test( 'builtin uniform ring packs directly into caller-owned words', () => {

	const cache = { getDescriptorIndex( resource ) {

		return resource.handle === 91 ? 77 : 88;

	} };
	const pipelines = new BuiltinPipelines( {}, cache );
	const floats = new Float32Array( 64 );
	const uints = new Uint32Array( floats.buffer );
	const matrix = new Float32Array( 16 );
	for ( let index = 0; index < 16; index ++ ) matrix[ index ] = index + 1;
	const mesh = { matrixWorld: { elements: matrix }, geometry: {} };
	const geometryRecord = { instanceMatrix: { handle: 91 }, instanceColor: { handle: 92 } };
	const material = { color: { r: 0.25, g: 0.5, b: 0.75 }, opacity: 0.8, roughness: 0.34,
		metalness: 0.6, emissive: { r: 0.1, g: 0.2, b: 0.3 }, normalScale: { x: 0.7, y: 0.8 },
		envMapIntensity: 1.25 };
	const view = new Float32Array( 16 );
	for ( let index = 0; index < 16; index ++ ) view[ index ] = 20 + index;
	const frame = { viewProj: view, ambient: [ 0.01, 0.02, 0.03 ], cameraPos: [ 4, 5, 6 ],
		lights: { srvIndex: 31, count: 2 }, environmentMapIndex: 0xffffffff,
		scene: { environmentIntensity: 1 } };
	let nextTexture = 40;
	const resources = { renderer: { _textureIndex: () => nextTexture ++ }, cache, variantFlags: 8,
		geometryRecord, skeletonIndex: 55 };
	const stride = pipelines.packInto( floats, uints, 0, mesh, material, frame, resources );
	assert.equal( stride, 256 );
	assert.deepEqual( Array.from( floats.slice( 0, 5 ) ), [ 1, 2, 3, 4, 5 ] );
	assert.ok( Math.abs( floats[ 32 ] - 0.25 ) < 1e-6 );
	assert.ok( Math.abs( floats[ 35 ] - 0.8 ) < 1e-6 );
	assert.equal( uints[ 39 ], 77 ); assert.equal( uints[ 47 ], 55 ); assert.equal( uints[ 51 ], 88 );
	assert.equal( uints[ 61 ], 31 );
	assert.equal( uints[ 62 ] & 0xffff, 2 );
	assert.equal( uints[ 62 ] >>> 16, 320 );
	assert.equal( uints[ 63 ] >>> 16, 0xffff );
	const normalXBits = uints[ 38 ] & 0xffff;
	const normalYBits = uints[ 38 ] >>> 16;
	assert.ok( Math.abs( ( normalXBits - 32768 ) / 4096 - 0.7 ) < 0.001 );
	assert.ok( Math.abs( ( normalYBits - 32768 ) / 4096 - 0.8 ) < 0.001 );
	const source = readFileSync( new URL( '../packages/three/src/renderer/BuiltinPipelines.mjs', import.meta.url ), 'utf8' );
	const shaders = readFileSync( new URL( '../packages/three/src/renderer/BuiltinPipelineShaders.mjs', import.meta.url ), 'utf8' );
	assert.match( source + shaders, /uint instanceIndex = asuint\(materialParams\.w\)/ );
	assert.match( source + shaders, /uint skinIndex = asuint\(ambient\.w\)/ );
	assert.match( source + shaders, /uint instanceColorIndex = asuint\(cameraPos\.w\)/ );
	assert.match( source + shaders, /ByteAddressBuffer instanceColors/ );

} );

test( 'instanced buffers update in place without per-frame allocation churn', () => {

	const created = [], writes = [], destroyed = [];
	let handle = 0;
	const device = {
		createBuffer( desc ) {

			const resource = { handle: ++ handle, sizeBytes: desc.sizeBytes, label: desc.label };
			created.push( { resource, desc } ); return resource;

		},
		writeBuffer( resource, offset, bytes ) {

			writes.push( { resource, offset, bytes: bytes.slice() } ); return true;

		},
		destroy( resource ) {

			destroyed.push( resource );

		},
	};
	const matrix = new Float32Array( 16 * 3 ); matrix[ 0 ] = matrix[ 5 ] = matrix[ 10 ] = matrix[ 15 ] = 1;
	const colors = new Float32Array( 3 * 3 ).fill( 0.5 );
	const geometry = { isBufferGeometry: true, drawRange: { start: 0, count: Infinity },
		attributes: {
			position: { count: 3, itemSize: 3, array: new Float32Array( 9 ), version: 0 },
		},
		index: { count: 3, itemSize: 1, array: new Uint16Array( [ 0, 1, 2 ] ), version: 0 } };
	const mesh = { isMesh: true, isInstancedMesh: true, count: 3, geometry,
		instanceMatrix: { array: matrix, version: 0 }, instanceColor: { array: colors, itemSize: 3, version: 0 } };
	const cache = new GpuResourceCache( device );
	const record = cache.getGeometry( mesh );
	const matrixBuffer = record.instanceMatrix, colorBuffer = record.instanceColor;
	const matrixResource = created.find( ( entry ) => entry.desc.label === 'instance matrices' );
	const colorResource = created.find( ( entry ) => entry.desc.label === 'instance colors' );
	assert.equal( matrixResource.desc.structureStride, 64 );
	assert.equal( matrixResource.desc.bindless, true );
	assert.equal( colorResource.desc.bindless, true );
	for ( let frame = 0; frame < 10; frame ++ ) {

		matrix[ 12 ] = frame + 1; colors[ 0 ] = frame / 10;
		mesh.instanceMatrix.version ++; mesh.instanceColor.version ++;
		assert.equal( cache.getGeometry( mesh ).instanceMatrix, matrixBuffer );

	}

	assert.equal( created.filter( ( entry ) => entry.desc.label === 'instance matrices' ).length, 1 );
	assert.equal( created.filter( ( entry ) => entry.desc.label === 'instance colors' ).length, 1 );
	assert.equal( destroyed.length, 0 );
	assert.equal( writes.filter( ( entry ) => entry.resource === matrixBuffer ).length, 11 );
	assert.equal( writes.filter( ( entry ) => entry.resource === colorBuffer ).length, 11 );
	assert.equal( record.instanceMatrixVersion, 10 ); assert.equal( record.instanceColorVersion, 10 );
	cache.dispose();

} );

test( 'legacy builtin packing preserves raw descriptor bit conventions', () => {

	const packed = packLegacyBuiltinUniforms( {
		materialParams: [ 0.34, 0.6, 55, 77 ], ambient: [ 0.1, 0.2, 0.3, 1 ], cameraPos: [ 4, 5, 6, 1 ],
		normalAndEnv: [ 0.7, 0.8, 1.25, 0 ], envMapIndex: 0x1122, lightCount: 2, flags: 8, instanceColorIndex: 88,
	} );
	const asFloat = ( word ) => new Float32Array( new Uint32Array( [ word ] ).buffer )[ 0 ];
	const asWord = ( value ) => new Uint32Array( new Float32Array( [ value ] ).buffer )[ 0 ];
	assert.equal( asWord( packed.materialParams[ 3 ] ), 77 );
	assert.equal( asWord( packed.ambient[ 3 ] ), 55 );
	assert.equal( asWord( packed.cameraPos[ 3 ] ), 88 );
	assert.equal( packed.materialParams[ 3 ], asFloat( 77 ) );
	assert.equal( packed.lightCount & 0xffff, 2 );
	assert.equal( packed.lightCount >>> 16, 320 );
	assert.equal( packed.flags & 0xffff, 8 );
	assert.equal( packed.flags >>> 16, 0x1122 );

} );

test( 'meshlet cone rejection never culls front-facing close spheres', () => {

	// Close sphere: even a backward cone cannot reject the entire sphere.
	assert.equal( isMeshletConeCulled( [ 0, 0, - 1 ], 0.95, [ 0, 0, 0 ], 1, [ 0, 0, 2 ] ), false );
	assert.equal( isMeshletConeCulled( [ 0, 0, 1 ], 0.95, [ 0, 0, 0 ], 1, [ 0, 0, 2 ] ), false );
	// Far, small, uniformly back-facing cluster can be rejected conservatively.
	assert.equal( isMeshletConeCulled( [ 0, 0, 1 ], 0.95, [ 0, 0, 0 ], 0.05, [ 0, 0, - 10 ] ), true );

} );

test( 'glTF morph targets parse weights and deform a preallocated vertex buffer', async () => {

	const data = new Float32Array( [
		- 1, 0, 0, 1, 0, 0, 0, 1, 0,
		0, 0, 0, 0, 0, 2, 0, - 1, 0,
	] );
	const json = {
		asset: { version: '2.0' },
		buffers: [ { byteLength: data.byteLength } ], bufferViews: [ { buffer: 0, byteOffset: 0, byteLength: data.byteLength } ],
		accessors: [
			{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [ - 1, 0, 0 ], max: [ 1, 1, 0 ] },
			{ bufferView: 0, byteOffset: 36, componentType: 5126, count: 3, type: 'VEC3' },
		],
		meshes: [ { name: 'MorphMesh', weights: [ 0.25 ], extras: { targetNames: [ 'Smile' ] },
			primitives: [ { attributes: { POSITION: 0 }, targets: [ { POSITION: 1 } ] } ] } ],
		nodes: [ { name: 'MorphNode', mesh: 0, weights: [ 0.25 ] } ],
		scenes: [ { nodes: [ 0 ] } ], scene: 0,
	};
	const parsed = await new GltfParser( json, [ new Uint8Array( data.buffer ) ] ).parse();
	const mesh = parsed.nodes[ 0 ];
	assert.deepEqual( mesh.morphTargetInfluences, [ 0.25 ] );
	assert.equal( mesh.morphTargetDictionary.Smile, 0 );
	assert.equal( mesh.geometry.morphAttributes.position.length, 1 );
	const writes = new Map();
	let handle = 0;
	const device = {
		createBuffer() {

			return { handle: ++ handle };

		},
		writeBuffer( resource, offset, bytes ) {

			writes.set( resource.handle, bytes.slice() );
			return true;

		},
		destroy() {},
	};
	const cache = new GpuResourceCache( device );
	const record = cache.getGeometry( mesh );
	const positionHandle = record.attributes.get( 'position' ).resource.handle;
	const decode = ( bytes ) => Array.from( new Float32Array( bytes.buffer.slice(
		bytes.byteOffset, bytes.byteOffset + bytes.byteLength ) ) ).slice( 0, 9 );
	const initial = decode( writes.get( positionHandle ) );
	assert.ok( Math.abs( initial[ 5 ] - 0.5 ) < 1e-4 );
	const writeCount = writes.size;
	mesh.morphTargetInfluences[ 0 ] = 0.5;
	cache.getGeometry( mesh );
	const deformed = decode( writes.get( positionHandle ) );
	assert.ok( Math.abs( deformed[ 5 ] - 1 ) < 1e-4 );
	const updatedWrites = writes.size;
	cache.getGeometry( mesh );
	assert.equal( writes.size, updatedWrites );
	assert.ok( writeCount > 0 );

} );
