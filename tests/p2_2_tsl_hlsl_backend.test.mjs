import test from 'node:test';
import assert from 'node:assert/strict';
import {
	AmbientLight, BoxGeometry, BufferGeometry, DataTexture, DirectionalLight, Float32BufferAttribute, Mesh,
	PerspectiveCamera, PlaneGeometry, RGBAFormat, Scene, UnsignedByteType, Vector3,
} from '@casimir-gpu/three';
import {
	Fn, HLSLNodeBuilder, HLSLNodeParser, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial,
	MeshStandardNodeMaterial, float, hlslFn, instanceIndex, storage, texture, uniform, uv, vec4,
} from '@casimir-gpu/three/tsl';
import StorageBufferAttribute from '../packages/three/src/upstream/renderers/common/StorageBufferAttribute.mjs';
import LightsNode from '../packages/three/src/upstream/nodes/lighting/LightsNode.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { NodeMaterialRuntime, packComputeRootConstants } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { expandScalarSplats } from '../packages/three/src/tsl/HLSLNodeBuilder.mjs';

function graphicsDevice() {

	let handle = 0;
	return {
		created: [], destroyed: new Set(),
		createBuffer( description ) {

			const resource = { handle: ++ handle, description }; this.created.push( resource ); return resource;

		},
		writeBuffer() {

			return true;

		},
		destroy( resource ) {

			this.destroyed.add( resource ); return true;

		},
	};

}

function buildMaterial( material, geometry = new BoxGeometry() ) {

	const builder = new HLSLNodeBuilder( new Mesh( geometry, material ), {} );
	builder.camera = new PerspectiveCamera( 45, 1, 0.1, 100 ); builder.build();
	return builder;

}

test( 'GpuResourceCache skips per-frame ribbon, point, and sprite allocations on hit', () => {

	const device = graphicsDevice(), cache = new GpuResourceCache( device );
	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( [ 0, 0, 0, 1, 0, 0, 1, 1, 0 ], 3 ) );
	const owners = [
		{ isLine: true, geometry, material: {} },
		{ isLineSegments: true, geometry, material: {} },
		{ isPoints: true, geometry, material: { size: 2 } },
		{ isSprite: true, material: {} },
	];
	const first = owners.map( ( owner ) => cache.getGeometry( owner ) );
	const NativeFloat32Array = globalThis.Float32Array; let allocations = 0;
	globalThis.Float32Array = new Proxy( NativeFloat32Array, {
		construct( Target, argumentsList, NewTarget ) {

			allocations ++; return Reflect.construct( Target, argumentsList, NewTarget );

		},
	} );
	try {

		for ( const [ index, owner ] of owners.entries() ) assert.equal( cache.getGeometry( owner ), first[ index ] );

	} finally {

		globalThis.Float32Array = NativeFloat32Array;

	}

	assert.equal( allocations, 0 );
	const points = owners[ 2 ], previous = first[ 2 ]; points.material.size = 4;
	assert.notEqual( cache.getGeometry( points ), previous );
	assert.equal( device.destroyed.has( previous.views[ 0 ].resource ), false );
	cache.releaseRetired(); assert.ok( device.destroyed.has( previous.views[ 0 ].resource ) );
	geometry.attributes.position.needsUpdate = true;
	assert.notEqual( cache.getGeometry( owners[ 0 ] ), first[ 0 ] );

} );

test( 'HLSLNodeBuilder lowers upstream TSL types, methods, matrices, and live uniforms', () => {

	const value = uniform( 0.25 ), material = new MeshBasicNodeMaterial();
	material.colorNode = vec4( value, uv().xy, 1 );
	const builder = buildMaterial( material );
	assert.match( builder.vertexShader, /vs_6|float4x4|cameraViewMatrix/ );
	assert.match( builder.fragmentShader, /cbuffer CasimirNodeUniforms : register\( b0 \)/ );
	assert.match( builder.fragmentShader, /float nodeUniform\d+;/ );
	assert.match( builder.fragmentShader, /CasimirMul\(/ );
	assert.match( builder.fragmentShader, /float4\(\s*nodeUniform\d+/ );
	const source = builder.fragmentShader; value.value = 0.9;
	const rebuilt = buildMaterial( material );
	assert.equal( rebuilt.fragmentShader, source ); assert.match( rebuilt.fragmentShader, /float nodeUniform\d+;/ );

} );

test( 'hlslFn parses and inlines native Shader Model 6.6 function declarations', () => {

	const description = new HLSLNodeParser().parseFunction(
		'float3 myWave( float2 p, float t ) { return float3( p, saturate( t ) ); }'
	);
	assert.equal( description.name, 'myWave' ); assert.equal( description.type, 'vec3' );
	assert.deepEqual( description.inputs.map( ( input ) => [ input.type, input.name ] ), [[ 'vec2', 'p' ], [ 'float', 't' ]] );
	const wave = hlslFn( 'float3 myWave( float2 p, float t ) { return float3( p, saturate( t ) ); }' );
	const material = new MeshBasicNodeMaterial(); material.colorNode = wave( { p: uv(), t: 0.5 } );
	const shader = buildMaterial( material, new PlaneGeometry() ).fragmentShader;
	assert.match( shader, /float3 myWave\( float2 p, float t \)/ ); assert.match( shader, /myWave\( nodeVarying\d+, 0\.5 \)/ );

} );

test( 'texture nodes carry reflected bindless SRV indices and physical material inputs lower', () => {

	const textureNode = texture( new DataTexture( new Uint8Array( [ 255, 128, 64, 255 ] ), 1, 1, RGBAFormat, UnsignedByteType ) );
	const basic = new MeshBasicNodeMaterial(); basic.colorNode = textureNode;
	const shader = buildMaterial( basic, new PlaneGeometry() ).fragmentShader;
	assert.match( shader, /uint nodeUniform\d+_srvIndex;/ );
	assert.match( shader, /ResourceDescriptorHeap\[ NonUniformResourceIndex\( srvIndex \) \]/ );
	const physical = new MeshPhysicalNodeMaterial(); physical.clearcoatNode = uniform( 0.6 );
	physical.iorNode = uniform( 1.45 ); physical.roughnessNode = uniform( 0.3 );
	const physicalShader = buildMaterial( physical ).fragmentShader;
	assert.match( physicalShader, /float nodeUniform\d+;/ ); assert.match( physicalShader, /normalize\(/ );

} );

test( 'compute nodes lower storage access to HLSL LoadN and StoreN operations', () => {

	const input = new StorageBufferAttribute( new Float32Array( 64 ), 4 );
	const output = new StorageBufferAttribute( new Float32Array( 64 ), 4 );
	const kernel = Fn( () => {

		const source = storage( input, 'vec4', 16 ).element( instanceIndex );
		storage( output, 'vec4', 16 ).element( instanceIndex ).assign( source.add( vec4( float( instanceIndex ), 0, 0, 0 ) ) );

	} )().compute( 16 );
	const builder = new HLSLNodeBuilder( null, {} ); builder.compute = kernel; builder.build();
	assert.match( builder.computeShader, /\[ numthreads\( 64, 1, 1 \) \]/ );
	assert.match( builder.computeShader, /SV_DispatchThreadID/ );
	assert.match( builder.computeShader, /RWStructuredBuffer<float4> nodeUniform\d+ = ResourceDescriptorHeap/ );
	assert.match( builder.computeShader, /nodeUniform\d+\[ casimirDispatchThreadId\.x \] = .*float4\(/ );
	assert.doesNotMatch( builder.computeShader, /\.Store4\(/ );
	assert.doesNotMatch( builder.computeShader, /float4x4 (?:model|view|projection|modelView|normal)Matrix/ );
	assert.equal( new Vector3( 1, 2, 3 ).length(), Math.sqrt( 14 ) );

} );

test( 'compute root constants fit the 64-word dispatch limit and reject overflow', () => {

	const reflection = ( count ) => ( { ok: true, cbuffers: [ { name: 'CasimirNodeUniforms', bindPoint: 0,
		sizeBytes: count * 4, vars: Array.from( { length: count }, ( _, index ) => ( {
			name: `word${index}`, startOffset: index * 4, sizeBytes: 4, varType: 'uint', rows: 1, columns: 1, elements: 1,
		} ) ) } ] } );
	const fitted = packComputeRootConstants( reflection( 2 ), { word0: 17, word1: 16 } );
	assert.ok( fitted.byteLength <= 64 ); assert.ok( fitted.byteLength <= 256 );
	assert.throws( () => packComputeRootConstants( reflection( 65 ),
		Object.fromEntries( Array.from( { length: 65 }, ( _, index ) => [ `word${index}`, index ] ) ) ), RangeError );

} );

test( 'nested scalar splats and RG16F procedural textures lower on native contracts', () => {

	assert.equal( expandScalarSplats( 'float3( max( a, b ) )' ),
		'float3( max( a, b ), max( a, b ), max( a, b ) )' );
	let created = null, upload = null;
	const cache = new GpuResourceCache( {
		createTexture( description ) {

			created = description; return { handle: 1 };

		},
		writeTexture( resource, description, data ) {

			upload = { description, length: data.byteLength }; return true;

		},
		destroy() {

			return true;

		},
	} );
	cache.ensureTexture( { isTexture: true, width: 16, height: 16, type: 1016, format: 1030, image: { data: new Uint16Array( 512 ) } } );
	assert.equal( created.format, 'rg16float' ); assert.equal( upload.description.bytesPerRow, 64 );
	assert.equal( upload.length, 1024 );

} );

test( 'native scene lights lower through upstream PhysicalLightingModel', () => {

	assert.equal( typeof NodeMaterialRuntime, 'function' );
	const scene = new Scene(), ambient = new AmbientLight( 0xffffff, 1 ), directional = new DirectionalLight( 0xffffff, 3 );
	directional.castShadow = false; scene.add( ambient, directional );
	const material = new MeshPhysicalNodeMaterial(); material.colorNode = uniform( 0.4 );
	const builder = new HLSLNodeBuilder( new Mesh( new BoxGeometry(), material ), { lighting: { enabled: true } } );
	builder.camera = new PerspectiveCamera(); builder.lightsNode = new LightsNode().setLights( [ ambient, directional ] );
	builder.build();
	assert.match( builder.fragmentShader, /multiScattering/ );
	assert.match( builder.fragmentShader, /directSpecular/ ); assert.match( builder.fragmentShader, /totalSpecular/ );

} );
