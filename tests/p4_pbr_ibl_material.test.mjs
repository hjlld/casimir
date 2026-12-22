import test from 'node:test';
import assert from 'node:assert/strict';
import { packBuiltinDraw, packLegacyBuiltinUniforms } from '../packages/three/src/renderer/BuiltinUniformEncoder.mjs';
import {
	buildMipUploadChain, buildPrefilteredEnvironment, shouldGenerateMipmaps,
} from '../packages/three/src/renderer/MipmapAndIblGenerator.mjs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { BinaryCommandEncoder } from '../packages/gpu/binary-command-encoder.mjs';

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
	for ( const minFilter of [ 1004, 1005, 1007, 1008 ] ) {

		assert.equal( shouldGenerateMipmaps( { generateMipmaps: false, minFilter } ), true );

	}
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

test( 'DOM-like image objects extract RGBA bytes for mip generation', () => {

	const pixels = new Uint8Array( 2 * 2 * 4 );
	for ( let pixel = 0; pixel < 4; pixel ++ ) pixels.set( [ 64, 128, 255, 255 ], pixel * 4 );
	let draws = 0;
	const source = {
		width: 2, height: 2,
		getContext() {

			return { getImageData: () => ( { data: pixels } ) };

		},
	};
	const chain = buildMipUploadChain( { generateMipmaps: false, minFilter: 1008,
		image: source }, 2, 2, 'rgba8unorm' );
	assert.equal( chain.mipLevelCount, 2 );
	assert.deepEqual( Array.from( chain.levels[0].data.subarray( 0, 4 ) ), [ 64, 128, 255, 255 ] );
	assert.deepEqual( Array.from( chain.levels[1].data.subarray( 0, 4 ) ), [ 64, 128, 255, 255 ] );
	globalThis.OffscreenCanvas = class {

		getContext() {

			return { drawImage() { draws ++; },
				getImageData: () => ( { data: pixels } ) };

		}

	};
	try {

		const bitmapLike = {};
		const domChain = buildMipUploadChain( { minFilter: 1008, image: bitmapLike }, 2, 2, 'rgba8unorm' );
		assert.equal( domChain.mipLevelCount, 2 );
		assert.equal( draws, 1 );

	} finally {

		delete globalThis.OffscreenCanvas;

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

test( 'native compute prefilter writes a six-mip GPU environment pyramid', async () => {

	const created = [], dispatches = [], writes = [];
	const device = {
		isNative: true,
		createShaderModule: () => ( { handle: 1 } ),
		async waitForShader( shader ) {

			return { diagnostic: { ok: true, shaderHandle: shader.handle } };

		},
		createComputePipeline: () => ( { handle: 2 } ),
		createTexture( desc ) {

			const resource = { handle: created.length + 10, desc };
			created.push( resource ); return resource;

		},
		writeTexture( resource, desc ) {

			writes.push( { resource, desc } ); return true;

		},
		getDescriptorIndex( _resource, view, mip = 0 ) {

			return view === 'uav' ? 21 + mip : 12;

		},
		createCommandEncoder() {

			return { dispatchCompute( desc ) { dispatches.push( desc ); return this; },
				submit( active ) { return active === false; } };

		},
		destroy() {

			return true;

		},
	};
	const cache = new GpuResourceCache( device );
	const environment = { isTexture: true, mapping: 303, width: 4, height: 2, type: 1015, version: 1,
		image: { data: new Float32Array( 4 * 2 * 4 ).fill( 0.5 ) } };
	await cache.prepareEnvironmentMap( environment );
	const output = cache.ensureEnvironmentMap( environment );
	assert.equal( output.desc.width, 128 );
	assert.equal( output.desc.height, 128 );
	assert.equal( output.desc.arrayLayers, 6 );
	assert.equal( output.desc.isCube, true );
	assert.equal( output.desc.mipLevelCount, 6 );
	assert.equal( cache.isEnvironmentMapArray( output ), false );
	assert.equal( dispatches.length, 6 );
	assert.deepEqual( dispatches.map( ( entry ) => entry.workgroups ),
		[ [ 16, 16, 6 ], [ 8, 8, 6 ], [ 4, 4, 6 ], [ 2, 2, 6 ], [ 1, 1, 6 ], [ 1, 1, 6 ] ] );
	for ( let level = 0; level < 6; level++ ) {

		assert.deepEqual( Array.from( dispatches[ level ].constants ),
			[ 21 + level, 12, 128 >> level, level ] );

	}
	assert.equal( writes.filter( ( entry ) => entry.resource === output ).length, 0 );
	cache.dispose();

} );

test( 'native compute generates mip levels synchronously into single-mip UAVs', async () => {

	const writes = [], dispatches = [], sources = [];
	const device = {
		isNative: true,
		createShaderModule( desc ) {

			sources.push( desc.source ); return { handle: 1 };

		},
		async waitForShader( shader ) {

			return { diagnostic: { ok: true, shaderHandle: shader.handle } };

		},
		createComputePipeline: () => ( { handle: 2 } ),
		createTexture( desc ) {

			const resource = { handle: 10, desc };
			return resource;

		},
		writeTexture( resource, desc, bytes ) {

			writes.push( { resource, desc, bytes: new Uint8Array( bytes ) } ); return true;

		},
		getDescriptorIndex( _resource, view, mip ) {

			return ( view === 'uav' ? 30 : 30 ) + ( mip ?? 0 );

		},
		createCommandEncoder() {

			const encoder = {
				dispatchCompute( desc ) { dispatches.push( desc ); return encoder; },
				submit() { return true; },
			};
			return encoder;

		},
		destroy: () => true,
	};
	const cache = new GpuResourceCache( device );
	const texture = { isTexture: true, width: 2, height: 2, generateMipmaps: false, minFilter: 1008,
		image: { data: new Uint8Array( 2 * 2 * 4 ).fill( 128 ) } };
	const resource = await cache.prepareTexture( texture );
	assert.equal( resource.desc.mipLevelCount, 2 );
	assert.deepEqual( writes.map( ( entry ) => entry.desc.mipLevel ), [ 0 ] );
	assert.equal( dispatches.length, 1 );
	assert.deepEqual( Array.from( dispatches[ 0 ].constants ), [ 30, 31, 1, 1 ] );
	assert.deepEqual( dispatches[ 0 ].workgroups, [ 1, 1, 1 ] );
	assert.match( sources[ 0 ], /output\[id\.xy\] = c;/ );
	assert.doesNotMatch( sources[ 0 ], /0x3c00u/ );
	assert.equal( cache.ensureTexture( texture ), resource );
	cache.dispose();

} );

test( 'copyBufferToTexture encodes the aligned direct-copy payload', () => {

	const encoder = new BinaryCommandEncoder( () => true );
	encoder.copyBufferToTexture( 11, 22, { mipLevel: 3, originY: 4, width: 64, height: 8,
		bytesPerRow: 256, arrayLayer: 0 } );
	const bytes = encoder.finish();
	const words = new Uint32Array( bytes.buffer, bytes.byteOffset, bytes.byteLength / 4 );
	assert.deepEqual( Array.from( words ), [ 48, 40, 11, 22, 3, 4, 64, 8, 256, 0 ] );

} );
