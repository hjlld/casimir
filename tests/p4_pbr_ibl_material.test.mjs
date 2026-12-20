import test from 'node:test';
import assert from 'node:assert/strict';
import { packBuiltinDraw, packLegacyBuiltinUniforms } from '../packages/three/src/renderer/BuiltinUniformEncoder.mjs';
import {
	buildMipUploadChain, buildPrefilteredEnvironment, shouldGenerateMipmaps,
} from '../packages/three/src/renderer/MipmapAndIblGenerator.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';

function halfToFloat( bits ) {

	const sign = ( bits & 0x8000 ) ? - 1 : 1;
	const exponent = ( bits >>> 10 ) & 0x1f, fraction = bits & 0x3ff;
	if ( exponent === 0 ) return sign * 2 ** - 14 * fraction / 1024;
	return sign * 2 ** ( exponent - 15 ) * ( 1 + fraction / 1024 );

}

test( 'emissive intensity scales both fast and legacy builtin packets', () => {

	const values = { emissive: [ 0.25, 0.5, 0.75, 0 ], emissiveIntensity: 4.6 };
	const legacy = packLegacyBuiltinUniforms( values );
	for ( const [ index, actual ] of legacy.emissive.entries() ) assert.ok( Math.abs( actual - [ 1.15, 2.3, 3.45, 0 ][ index ] ) < 1e-6 );
	const legacyColor = packLegacyBuiltinUniforms( { emissive: { r: 0.25, g: 0.5, b: 0.75 }, emissiveIntensity: 4.6 } );
	assert.equal( legacyColor.emissive.length, 4 );
	assert.ok( Math.abs( legacyColor.emissive[ 2 ] - 3.45 ) < 1e-6 );
	const floats = new Float32Array( 128 ), words = new Uint32Array( floats.buffer );
	const stride = packBuiltinDraw( floats, words, 0,
		{ matrixWorld: { elements: new Float32Array( 16 ) } },
		{ color: { r: 1, g: 1, b: 1 }, emissive: { r: 0.25, g: 0.5, b: 0.75 }, emissiveIntensity: 8.2 },
		{ viewProj: new Float32Array( 16 ), ambient: [ 0, 0, 0 ], cameraPos: [ 0, 0, 0 ],
			lights: { count: 0, srvIndex: 0 }, scene: { environmentIntensity: 1 } },
		{ geometryRecord: {}, skeletonIndex: 0, variantFlags: 0,
			renderer: { _textureIndex: () => 0 } } );
	assert.equal( stride, 256 );
	assert.ok( Math.abs( floats[ 40 ] - 2.05 ) < 1e-6 );
	assert.ok( Math.abs( floats[ 41 ] - 4.1 ) < 1e-6 );
	assert.ok( Math.abs( floats[ 42 ] - 6.15 ) < 1e-6 );

} );

test( 'texture mip upload chain covers every level and respects Three defaults', () => {

	assert.equal( shouldGenerateMipmaps( { generateMipmaps: false } ), false );
	assert.equal( shouldGenerateMipmaps( { generateMipmaps: true, isCompressedTexture: true } ), false );
	const width = 4, height = 2, source = new Float32Array( width * height * 4 );
	for ( let pixel = 0; pixel < width * height; pixel ++ ) source.set( [ 2, 0.5, 0.25, 1 ], pixel * 4 );
	const chain = buildMipUploadChain( { generateMipmaps: true, image: { data: source } }, width, height, 'rgba32float' );
	assert.equal( chain.mipLevelCount, 3 );
	assert.deepEqual( chain.levels.map( ( level ) => [ level.width, level.height ] ), [ [ 4, 2 ], [ 2, 1 ], [ 1, 1 ] ] );
	for ( const level of chain.levels ) {

		assert.ok( level.data instanceof Float32Array );
		assert.ok( Math.abs( level.data[ 0 ] - 2 ) < 1e-6 );
		assert.ok( Math.abs( level.data[ 3 ] - 1 ) < 1e-6 );

	}

} );

test( 'equirectangular IBL builds GGX levels and a normalized diffuse level', () => {

	const width = 4, height = 2, source = new Float32Array( width * height * 4 );
	for ( let pixel = 0; pixel < width * height; pixel ++ ) source.set( [ 2, 0.5, 0.25, 1 ], pixel * 4 );
	const pyramid = buildPrefilteredEnvironment( { mapping: 303, width, height, type: 1015, image: { data: source } } );
	assert.equal( pyramid.mipLevelCount, 6 );
	assert.deepEqual( pyramid.levels.map( ( level ) => [ level.width, level.height ] ),
		[ [ 256, 128 ], [ 128, 64 ], [ 64, 32 ], [ 32, 16 ], [ 16, 8 ], [ 8, 4 ] ] );
	for ( const level of pyramid.levels ) {

		assert.ok( Math.abs( halfToFloat( level.data[ 0 ] ) - 2 ) < 0.01 );
		assert.ok( Math.abs( halfToFloat( level.data[ 1 ] ) - 0.5 ) < 0.01 );
		assert.ok( Math.abs( halfToFloat( level.data[ 2 ] ) - 0.25 ) < 0.01 );
		assert.equal( level.data[ 3 ], 15360 );

	}

} );

test( 'resource cache uploads full mip chains and versions environment pyramids', () => {

	const created = [], writes = [], destroyed = [];
	let handle = 0;
	const device = {
		createTexture( desc ) {

			const resource = { handle: ++ handle, desc };
			created.push( resource ); return resource;

		},
		writeTexture( resource, desc, data ) {

			writes.push( { resource, desc, bytes: data.byteLength } ); return true;

		},
		getDescriptorIndex() {

			return 7;

		},
		destroy( resource ) {

			destroyed.push( resource ); return true;

		},
	};
	const cache = new GpuResourceCache( device );
	const texture = { isTexture: true, width: 4, height: 2, colorSpace: 'srgb', generateMipmaps: true,
		image: { data: new Uint8Array( 4 * 2 * 4 ).fill( 128 ) } };
	const resource = cache.ensureTexture( texture );
	assert.equal( resource.desc.mipLevelCount, 3 );
	assert.deepEqual( writes.filter( ( entry ) => entry.resource === resource ).map( ( entry ) => entry.desc.mipLevel ), [ 0, 1, 2 ] );
	assert.equal( cache.ensureTexture( texture ), resource );
	const environment = { isTexture: true, mapping: 303, width: 4, height: 2, type: 1015,
		version: 1, image: { data: new Float32Array( 4 * 2 * 4 ).fill( 0.5 ) } };
	const first = cache.ensureEnvironmentMap( environment );
	assert.equal( first.desc.width, 256 ); assert.equal( first.desc.mipLevelCount, 6 );
	assert.equal( writes.filter( ( entry ) => entry.resource === first ).length, 6 );
	assert.equal( cache.ensureEnvironmentMap( environment ), first );
	environment.version ++;
	const second = cache.ensureEnvironmentMap( environment );
	assert.notEqual( second, first ); assert.ok( destroyed.includes( first ) );
	cache.dispose();

} );
