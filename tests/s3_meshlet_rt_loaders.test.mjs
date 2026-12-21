import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { AccelerationStructureManager } from '../packages/three/src/raytracing/AccelerationStructureManager.mjs';
import {
	BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4,
	AnimationMixer, HLSLMaterial, Mesh, MeshBasicMaterial, MeshletMesh, PerspectiveCamera,
	RayTracingPass, Scene, SphereGeometry, TorusGeometry,
	Vector3,
} from '../packages/three/index.mjs';
import { MeshletAsset } from '../packages/three/src/meshlet/MeshletAsset.mjs';
import { GLTFLoader } from '../packages/three/addons/loaders/GLTFLoader.mjs';

function createMockDevice() {

	let handle = 1;
	const stats = { createBLAS: 0, updateBLAS: 0, createTLAS: 0, updateTLAS: 0 };
	return {
		stats,
		createBuffer() {

			return { handle: handle ++ };

		},
		writeBuffer() {

			return true;

		},
		createBLAS() {

			stats.createBLAS ++; return { handle: handle ++ };

		},
		updateBLAS() {

			stats.updateBLAS ++; return true;

		},
		createTLAS( desc ) {

			stats.createTLAS ++; this.lastTlas = desc.instances; return { handle: handle ++ };

		},
		updateTLAS() {

			stats.updateTLAS ++; return true;

		},
		getDescriptorIndex() {

			return 17;

		},
		destroy() {

			return true;

		},
	};

}

function mockCache() {

	return {
		getGeometry() {

			return {
				attributes: new Map( [[ 'position', {
					resource: { handle: 100 }, stride: 12, offset: 0, count: 3,
					attribute: { isStorageBufferAttribute: true, gpuBuffer: { version: 0 } },
				} ]] ),
				index: { resource: { handle: 101 }, offset: 0, count: 3, format: 'uint16' },
			};

		},
	};

}

test( 'acceleration structures stay lazy and refit opt-in dynamic geometry', () => {

	const device = createMockDevice();
	const manager = new AccelerationStructureManager( device, mockCache() );
	assert.deepEqual( device.stats, { createBLAS: 0, updateBLAS: 0, createTLAS: 0, updateTLAS: 0 } );
	const scene = new Scene();
	const geometry = new BufferGeometry();
	geometry.userData.allowUpdate = true;
	geometry.setAttribute( 'position', new Float32BufferAttribute( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ], 3 ) );
	scene.add( new Mesh( geometry, new MeshBasicMaterial() ) );
	assert.equal( manager.ensure( scene ).tlas.handle > 0, true );
	assert.equal( device.stats.createBLAS, 1 );
	assert.equal( device.stats.createTLAS, 1 );
	manager.ensure( scene );
	assert.equal( device.stats.createBLAS, 1 );
	assert.equal( device.stats.updateBLAS, 0 );
	geometry.userData.topologyVersion = 1;
	const encoder = { updateBLAS() {

		device.stats.updateBLAS ++;

	} };
	manager.ensure( scene, { encoder } );
	assert.equal( device.stats.updateBLAS, 1 );
	manager.dispose();

} );

test( 'instanced acceleration instances use row-major 3x4 world transforms', () => {

	const device = createMockDevice();
	const manager = new AccelerationStructureManager( device, mockCache() );
	const scene = new Scene();
	const mesh = new InstancedMesh( new BufferGeometry(), new MeshBasicMaterial(), 1 );
	mesh.position.set( 1, 2, 3 );
	mesh.setMatrixAt( 0, new Matrix4().makeTranslation( 4, 5, 6 ) );
	scene.add( mesh );
	manager.ensure( scene );
	assert.deepEqual( Array.from( device.lastTlas[ 0 ].transform ), [
		1, 0, 0, 5, 0, 1, 0, 7, 0, 0, 1, 9,
	] );
	assert.equal( manager.resolveInstance( scene, 0 ).object, mesh );
	manager.dispose();

} );

test( 'TLAS transforms and instance mappings reuse slots across rigid updates', () => {

	const device = createMockDevice();
	const manager = new AccelerationStructureManager( device, mockCache() );
	const scene = new Scene();
	const mesh = new InstancedMesh( new BufferGeometry(), new MeshBasicMaterial(), 4 );
	for ( let index = 0; index < 4; index ++ ) mesh.setMatrixAt( index, new Matrix4() );
	scene.add( mesh );
	const first = manager.ensure( scene );
	const transform = first.instances[ 0 ].transform;
	const mapping = first.mapping.get( 0 );
	mesh.position.set( 2, 3, 4 );
	manager.ensure( scene );
	const updated = manager.ensure( scene );
	assert.equal( updated.instances[ 0 ].transform, transform );
	assert.equal( updated.mapping.get( 0 ), mapping );
	assert.equal( device.stats.updateTLAS, 1 );
	assert.equal( device.stats.createTLAS, 1 );
	manager.dispose();

} );

test( 'geometry meshlets stay within hardware limits and preserve every triangle', () => {

	for ( const geometry of [ new SphereGeometry( 1, 24, 16 ), new TorusGeometry( 1, 0.35, 12, 24 ) ] ) {

		const source = geometry.index.array;
		const asset = MeshletAsset.fromGeometry( geometry, { maxVertices: 64, maxTriangles: 124 } );
		assert.ok( asset.meshletCount >= 2 );
		assert.equal( asset.triangleCount, source.length / 3 );
		assert.equal( asset.triangleIndices.length / 3, asset.triangleCount );
		let triangles = 0;
		const view = new DataView( asset.meshlets.buffer );
		for ( let cluster = 0; cluster < asset.meshletCount; cluster ++ ) {

			const offset = cluster * 48;
			const vertexOffset = view.getUint32( offset, true );
			const triangleOffset = view.getUint32( offset + 4, true );
			const vertexCount = view.getUint32( offset + 8, true );
			const triangleCount = view.getUint32( offset + 12, true );
			const center = [ view.getFloat32( offset + 16, true ), view.getFloat32( offset + 20, true ), view.getFloat32( offset + 24, true ) ];
			const radius = view.getFloat32( offset + 28, true );
			assert.ok( vertexCount > 0 && vertexCount <= 64 );
			assert.ok( triangleCount > 0 && triangleCount <= 124 );
			assert.ok( Number.isFinite( radius ) && radius >= 0 );
			triangles += triangleCount;
			for ( let local = 0; local < vertexCount; local ++ ) {

				const global = asset.vertexIndices[ vertexOffset + local ];
				const point = [ asset.vertexData[ global * 12 ], asset.vertexData[ global * 12 + 1 ], asset.vertexData[ global * 12 + 2 ] ];
				const distance = Math.hypot( point[ 0 ] - center[ 0 ], point[ 1 ] - center[ 1 ], point[ 2 ] - center[ 2 ] );
				assert.ok( distance <= radius + 1e-5 );

			}

			for ( let local = 0; local < triangleCount; local ++ ) {

				const packed = asset.triangles[ triangleOffset + local ];
				assert.ok( ( packed & 0xff ) < vertexCount );
				assert.ok( ( ( packed >> 8 ) & 0xff ) < vertexCount );
				assert.ok( ( ( packed >> 16 ) & 0xff ) < vertexCount );

			}

		}

		assert.equal( triangles, asset.triangleCount );

	}

} );

function makeGlb( mutate = null ) {

	const parts = [];
	const views = [];
	const addView = ( bytes, stride ) => {

		while ( parts.reduce( ( sum, part ) => sum + part.length, 0 ) % 4 ) parts.push( new Uint8Array( 1 ) );
		const offset = parts.reduce( ( sum, part ) => sum + part.length, 0 );
		parts.push( bytes );
		views.push( { buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, ...( stride ? { byteStride: stride } : {} ) } );
		return views.length - 1;

	};

	const interleaved = new Float32Array( [
		0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0,
	] );
	const positionNormal = addView( new Uint8Array( interleaved.buffer ), 24 );
	const uv = addView( new Uint8Array( new Float32Array( [ 0, 0, 1, 0, 0, 1 ] ).buffer ) );
	const color = addView( new Uint8Array( [ 255, 128, 64, 255, 255, 128, 64, 255, 255, 128, 64, 255 ] ) );
	const joints = addView( new Uint8Array( new Uint16Array( [ 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0 ] ).buffer ) );
	const weights = addView( new Uint8Array( new Float32Array( [ 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0 ] ).buffer ) );
	const indices = addView( new Uint8Array( new Uint16Array( [ 0, 1, 2 ] ).buffer ) );
	const identity = new Float32Array( [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ] );
	const inverseBinds = addView( new Uint8Array( new Float32Array( [ ...identity, ...identity ] ).buffer ) );
	const times = addView( new Uint8Array( new Float32Array( [ 0, 1 ] ).buffer ) );
	const translations = addView( new Uint8Array( new Float32Array( [ 1, 0, 0, 2, 0, 0 ] ).buffer ) );
	const json = {
		asset: { version: '2.0', generator: 'S3 unit' }, scene: 0, scenes: [ { nodes: [ 0 ] } ],
		buffers: [ { byteLength: parts.reduce( ( sum, part ) => sum + part.length, 0 ) } ],
		bufferViews: views,
		accessors: [
			{ bufferView: positionNormal, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3' },
			{ bufferView: positionNormal, byteOffset: 12, componentType: 5126, count: 3, type: 'VEC3' },
			{ bufferView: uv, componentType: 5126, count: 3, type: 'VEC2' },
			{ bufferView: color, componentType: 5121, normalized: true, count: 3, type: 'VEC4' },
			{ bufferView: joints, componentType: 5123, count: 3, type: 'VEC4' },
			{ bufferView: weights, componentType: 5126, count: 3, type: 'VEC4' },
			{ bufferView: indices, componentType: 5123, count: 3, type: 'SCALAR' },
			{ bufferView: inverseBinds, componentType: 5126, count: 2, type: 'MAT4' },
			{ bufferView: times, componentType: 5126, count: 2, type: 'SCALAR', min: [ 0 ], max: [ 1 ] },
			{ bufferView: translations, componentType: 5126, count: 2, type: 'VEC3' },
		],
		nodes: [
			{ name: 'Root', translation: [ 1, 0, 0 ], children: [ 1, 2, 3 ] },
			{ name: 'Skinned', mesh: 0, skin: 0 },
			{ name: 'JointA', translation: [ 0, - 1, 0 ] },
			{ name: 'JointB', translation: [ 0, 1, 0 ] },
		],
		skins: [ { joints: [ 2, 3 ], inverseBindMatrices: 7 } ],
		meshes: [ { name: 'Triangle', primitives: [ {
			attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3, JOINTS_0: 4, WEIGHTS_0: 5 },
			indices: 6, material: 0,
		} ] } ],
		materials: [ { name: 'Pbr', pbrMetallicRoughness: {
			baseColorFactor: [ 0.3, 0.6, 0.2, 0.8 ], metallicFactor: 0.25, roughnessFactor: 0.7,
		} } ],
		animations: [ { name: 'Move', channels: [ { sampler: 0, target: { node: 0, path: 'translation' } } ],
			samplers: [ { input: 8, output: 9, interpolation: 'LINEAR' } ] } ],
	};
	mutate?.( json );
	const binary = new Uint8Array( parts.reduce( ( sum, part ) => sum + part.length, 0 ) );
	let cursor = 0; for ( const part of parts ) {

		binary.set( part, cursor ); cursor += part.length;

	}

	const encoded = new TextEncoder().encode( JSON.stringify( json ) );
	const jsonLength = Math.ceil( encoded.length / 4 ) * 4;
	const binaryLength = Math.ceil( binary.length / 4 ) * 4;
	const glb = new Uint8Array( 12 + 8 + jsonLength + 8 + binaryLength );
	const view = new DataView( glb.buffer );
	view.setUint32( 0, 0x46546c67, true ); view.setUint32( 4, 2, true ); view.setUint32( 8, glb.length, true );
	view.setUint32( 12, jsonLength, true ); view.setUint32( 16, 0x4e4f534a, true ); glb.fill( 32, 20, 20 + jsonLength );
	glb.set( encoded, 20 );
	const binHeader = 20 + jsonLength;
	view.setUint32( binHeader, binaryLength, true ); view.setUint32( binHeader + 4, 0x004e4942, true );
	glb.set( binary, binHeader + 8 );
	return glb;

}

test( 'GLB loader restores hierarchy, interleaved geometry, skin, material and animation', async () => {

	const result = await new GLTFLoader().parseAsync( makeGlb() );
	assert.equal( result.scene.children[ 0 ].name, 'Root' );
	assert.deepEqual( result.scene.children[ 0 ].position.toArray(), [ 1, 0, 0 ] );
	const mesh = result.nodes[ 1 ];
	assert.equal( mesh.isSkinnedMesh, true );
	assert.equal( mesh.skeleton.bones.length, 2 );
	assert.equal( mesh.geometry.attributes.position.count, 3 );
	assert.equal( mesh.geometry.attributes.normal.getZ( 1 ), 1 );
	assert.equal( mesh.geometry.attributes.uv.getX( 2 ), 0 );
	assert.equal( mesh.geometry.index.count, 3 );
	assert.equal( mesh.material.metalness, 0.25 );
	assert.equal( mesh.material.roughness, 0.7 );
	assert.equal( mesh.material.opacity, 0.8 );
	assert.equal( result.animations.length, 1 );
	assert.equal( result.animations[ 0 ].name, 'Move' );
	assert.deepEqual( Array.from( result.animations[ 0 ].tracks[ 0 ].createInterpolant().evaluate( 0.5 ) ), [ 1.5, 0, 0 ] );

} );

test( 'GLB loader rejects malformed animation sampler inputs before mixer evaluation', async () => {

	await assert.rejects( new GLTFLoader().parseAsync( makeGlb( ( json ) => {

		json.accessors[ 8 ].type = 'VEC3';

	} ) ), /sampler input.*must be SCALAR/i );
	await assert.rejects( new GLTFLoader().parseAsync( makeGlb( ( json ) => {

		json.accessors[ 8 ].bufferView = json.accessors[ 9 ].bufferView;

	} ) ), /monotonically non-decreasing/i );

} );

test( 'articulated arm sampler advances AnimationMixer without a monotonic-search loop', async () => {

	const bytes = readFileSync( new URL( '../examples/assets/articulated_arm.glb', import.meta.url ) );
	const result = await new GLTFLoader().parseAsync( bytes );
	const mixer = new AnimationMixer( result.scene );
	const elbow = result.nodes.find( ( node ) => node.name === 'ElbowJoint' );
	const before = elbow.getWorldPosition( new Vector3() );
	mixer.clipAction( result.animations[ 0 ] ).play();
	const started = performance.now();
	mixer.update( 0.75 );
	result.scene.updateMatrixWorld( true );
	const elapsed = performance.now() - started;
	const after = elbow.getWorldPosition( new Vector3() );
	assert.ok( elapsed < 10, `mixer update took ${elapsed} ms` );
	assert.ok( after.distanceTo( before ) > 0.001 );

} );

test( 'RayTracingPass records bindless buffer output and forwards the encoder for updates', () => {

	const pass = new RayTracingPass( { width: 64, height: 32, output: {
		isStorageBuffer: true,
		ensure: () => ( { handle: 31, kind: 'buffer' } ),
	} } );
	const device = { getDescriptorIndex: () => 44 };
	const pipeline = { handle: 51 };
	pass._compiled = { device, pipeline };
	pass._device = device;
	let capturedEnsure = null, capturedDispatch = null;
	pass.accelerationStructures = { ensure( _scene, options ) {

		capturedEnsure = options; return { srvIndex: 22, tlas: { handle: 9 } };

	} };
	const encoder = { dispatchRays( desc ) {

		capturedDispatch = desc;

	} };
	pass.record( encoder, { scene: new Scene() } );
	assert.equal( capturedEnsure.encoder, encoder );
	assert.equal( capturedDispatch.output, undefined );
	assert.equal( capturedDispatch.width, 64 );
	assert.deepEqual( capturedDispatch.constants, [ 22, 44, 64, 32 ] );

	pass.mode = 'rayquery'; pass.asyncCompute = true;
	let asyncDispatch = null; let directDispatch = null;
	pass.record( {
		dispatchAsyncCompute( desc ) {

			asyncDispatch = desc;

		},
		dispatchCompute( desc ) {

			directDispatch = desc;

		},
	}, { scene: new Scene() } );
	assert.ok( asyncDispatch?.pipeline );
	assert.equal( directDispatch, null );

} );

test( 'MeshletMaterial contract accepts fragment-only pixelSource and serializes culling flags', () => {

	const material = new HLSLMaterial( {
		pixelSource: 'float4 CustomPixel() : SV_TARGET { return 1; }', pixelEntry: 'CustomPixel',
	} );
	assert.equal( material.pixelSource, material.fragmentSource );
	assert.equal( material.pixelEntry, 'CustomPixel' );
	const asset = MeshletAsset.fromGeometry( new SphereGeometry( 0.2, 6, 4 ) );
	asset.upload = () => asset;
	const mesh = new MeshletMesh( asset, material, { frustumCulled: false, coneCulling: true } );
	let packed = null, dispatched = null;
	mesh._pipeline = { pipeline: { handle: 7 }, pack( values ) {

		packed = values; return [ 1, 2, 3 ];

	} };
	mesh.record( { dispatchMesh( desc ) {

		dispatched = desc;

	} }, {
		camera: new PerspectiveCamera(), scene: new Scene(),
		lights: { srvIndex: 0, count: 0 }, textureIndexer: () => 0,
	} );
	assert.equal( packed.cullingFlags, 2 );
	assert.equal( dispatched.pipeline.handle, 7 );

} );
