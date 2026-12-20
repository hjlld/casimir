import assert from 'node:assert/strict';
import test from 'node:test';
import { BinaryCommandEncoder } from '../packages/gpu/binary-command-encoder.mjs';
import { CBufferPacker } from '../packages/gpu/cbuffer-packer.mjs';
import { GpuTextureFormat } from '../packages/gpu/index.mjs';
import { normalizeTextureFormat } from '../packages/gpu/src/helpers.mjs';
import { HLSLPostPass } from '../packages/three/addons/passes/HLSLPostPass.mjs';
import {
	packBuiltinDraw, packLegacyBuiltinUniforms,
} from '../packages/three/src/renderer/BuiltinUniformEncoder.mjs';
import { RayTracingSceneTable } from '../packages/three/src/raytracing/RayTracingSceneTable.mjs';

function reflection( vars ) {

	return { ok: true, cbuffers: [ { name: 'Params', bindPoint: 0, sizeBytes: 256, vars } ] };

}

function variable( name, varType, sizeBytes, startOffset ) {

	return { name, varType, sizeBytes, startOffset, elements: 1 };

}

test( 'CBufferPacker infers DXC scalar, vector, uint4, and matrix widths', () => {

	const packer = new CBufferPacker( reflection( [
		variable( 'scalar', 'float', 4, 0 ),
		variable( 'vec2', 'float', 8, 16 ),
		variable( 'vec3', 'float', 12, 32 ),
		variable( 'vec4', 'float', 16, 48 ),
		variable( 'uvec4', 'uint', 16, 64 ),
		variable( 'matrix', 'float', 64, 80 ),
	] ), { cbuffer: 'Params' } );
	packer.set( 'scalar', 2.5 ).set( 'vec2', [ 3, 4 ] ).set( 'vec3', [ 5, 6, 7 ] )
		.set( 'vec4', [ 8, 9, 10, 11 ] ).set( 'uvec4', [ 12, 13, 14, 15 ] )
		.set( 'matrix', [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 ] );
	const bytes = packer.toUint8Array(), floats = new Float32Array( bytes.buffer ), words = new Uint32Array( bytes.buffer );
	assert.equal( floats[ 0 ], 2.5 );
	assert.deepEqual( Array.from( floats.subarray( 4, 6 ) ), [ 3, 4 ] );
	assert.deepEqual( Array.from( floats.subarray( 8, 11 ) ), [ 5, 6, 7 ] );
	assert.deepEqual( Array.from( floats.subarray( 12, 16 ) ), [ 8, 9, 10, 11 ] );
	assert.deepEqual( Array.from( words.subarray( 16, 20 ) ), [ 12, 13, 14, 15 ] );
	assert.deepEqual( Array.from( floats.subarray( 20, 36 ) ),
		[ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 ] );

} );

test( 'HLSLPostPass uses sizeBytes when DXC omits vector columns', () => {

	const cbuffer = reflection( [ variable( 'uLive', 'float', 16, 0 ) ] ).cbuffers[ 0 ];
	cbuffer.name = 'PostUniforms';
	const pass = Object.create( HLSLPostPass.prototype );
	pass._reflection = { cbuffers: [ cbuffer ] };
	pass.uniforms = { uLive: [ 2.5, 0.5, 1.25, 1 ] };
	const words = pass.constants( new Uint32Array( [ 1, 2, 64, 32 ] ) );
	assert.deepEqual( Array.from( words.subarray( 0, 4 ) ), [ 2.5, 0.5, 1.25, 1 ].map( ( value ) =>
		new Uint32Array( new Float32Array( [ value ] ).buffer )[ 0 ] ) );

} );

test( 'emissiveIntensity scales built-in and ray-tracing material records', () => {

	const emissive = { r: 0.2, g: 0.4, b: 0.6 };
	for ( const intensity of [ 0, 1, 4.6, 8.2 ] ) {

		const material = { color: { r: 1, g: 1, b: 1 }, emissive, emissiveIntensity: intensity,
			roughness: 1, metalness: 0, opacity: 1, alphaTest: 0, isMeshStandardMaterial: true };
		const floats = new Float32Array( 64 ), words = new Uint32Array( floats.buffer );
		const renderer = { _textureIndex: () => 0 };
		const cache = { getDescriptorIndex: () => 0 };
		packBuiltinDraw( floats, words, 0, { matrixWorld: { elements: new Float32Array( 16 ) } },
			material, { viewProj: new Float32Array( 16 ), ambient: [ 0, 0, 0 ], cameraPos: [ 0, 0, 0 ],
				lights: { count: 0, srvIndex: 0 }, scene: {} },
			{ geometryRecord: { attributes: new Map() }, renderer, cache } );
		assert.ok( Math.abs( floats[ 40 ] - 0.2 * intensity ) < 1e-6 );
		assert.ok( Math.abs( floats[ 41 ] - 0.4 * intensity ) < 1e-6 );
		assert.ok( Math.abs( floats[ 42 ] - 0.6 * intensity ) < 1e-6 );
		assert.ok( Math.abs( packLegacyBuiltinUniforms( { materialParams: [ 1, 0, 0, 0 ],
			emissive: [ 0.2, 0.4, 0.6 ], emissiveIntensity: intensity } ).emissive[ 2 ] -
			0.6 * intensity ) < 1e-6 );

	}

	const writes = [], gpu = { createBuffer: () => ( { handle: 1 } ),
		writeBuffer( _buffer, _offset, data ) { writes.push( data.slice() ); return true; }, getDescriptorIndex: () => 1 };
	const table = new RayTracingSceneTable( gpu, { cache: { getGeometry: () => null,
		ensureTexture: () => null, getDescriptorIndex: () => 0 } } );
	const object = { material: { emissive, emissiveIntensity: 4.6, color: { r: 1, g: 1, b: 1 }, roughness: 1,
		metalness: 0, opacity: 1, alphaTest: 0 }, matrixWorld: { elements: new Float32Array( 16 ) } };
	table.update( { instances: [ { object, instanceIndex: -1, mask: 0xff, flags: 0 } ] } );
	const tableFloats = new Float32Array( writes[ 0 ].buffer );
	assert.ok( Math.abs( tableFloats[ 24 ] - 0.92 ) < 1e-6 );
	assert.ok( Math.abs( tableFloats[ 25 ] - 1.84 ) < 1e-6 );
	assert.ok( Math.abs( tableFloats[ 26 ] - 2.76 ) < 1e-6 );

} );

test( 'texture format aliases are canonical and numeric enums stay unchanged', () => {

	const cases = {
		'rgba8unorm-srgb': 'rgba8unorm-srgb', 'rgba8_unorm_srgb': 'rgba8unorm-srgb',
		'bc1-unorm-srgb': 'bc1-unorm-srgb', 'BC3 UNORM SRGB': 'bc3-unorm-srgb',
		'bc7unorm_srgb': 'bc7-unorm-srgb', 'RGBA16_FLOAT': 'rgba16float',
		'depth32float': 'depth32float',
	};
	for ( const [ input, expected ] of Object.entries( cases ) ) assert.equal( normalizeTextureFormat( input ), expected );
	assert.equal( normalizeTextureFormat( GpuTextureFormat.RGBA8_UNORM_SRGB ), GpuTextureFormat.RGBA8_UNORM_SRGB );

} );

test( 'encoder and scene-table steady state avoid small per-command buffers', () => {

	const table = new RayTracingSceneTable( { createBuffer: () => ( { handle: 1 } ),
		writeBuffer: () => true, getDescriptorIndex: () => 1 }, { cache: {
		getGeometry: () => null, ensureTexture: () => null, getDescriptorIndex: () => 0 } } );
	const object = { material: {}, matrixWorld: { elements: new Float32Array( 16 ) } };
	const acceleration = { instances: [ { object, instanceIndex: -1, mask: 0xff, flags: 0 } ] };
	table.update( acceleration );
	const OriginalArrayBuffer = globalThis.ArrayBuffer, sizes = [];
	globalThis.ArrayBuffer = new Proxy( OriginalArrayBuffer, {
		construct( target, args ) { sizes.push( Number( args[ 0 ] ) || 0 ); return Reflect.construct( target, args ); },
	} );
	try {

		const encoder = new BinaryCommandEncoder( () => true );
		for ( let frame = 0; frame < 50; frame ++ ) {

			for ( let draw = 0; draw < 300; draw ++ ) encoder.drawIndexed( { pipeline: 1, indexCount: 3 } );
			for ( let dispatch = 0; dispatch < 20; dispatch ++ ) encoder.dispatchCompute( { pipeline: 1 } );

		}
		assert.ok( sizes.every( ( size ) => size >= 64 * 1024 ), `small backing buffers: ${sizes}` );
		assert.ok( sizes.length <= 16, `unexpected arena growth count: ${sizes.length}` );
		object.matrixWorld.elements[ 12 ] = 3;
		table.update( acceleration );
		assert.ok( sizes.every( ( size ) => size >= 64 * 1024 ), `scene table allocated ArrayBuffer(4): ${sizes}` );

	} finally {

		globalThis.ArrayBuffer = OriginalArrayBuffer;

	}

} );
