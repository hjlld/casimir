import assert from 'node:assert/strict';
import test from 'node:test';
import {
	BarrierKind,
	BinaryCommandEncoder,
	GpuTextureFormat,
	ResourceState,
	requestNativeDevice,
} from '@casimir-gpu/gpu';
import {
	normalizeTextureFormat,
	textureFormatEnum,
	textureFormatName,
} from '../packages/gpu/src/helpers.mjs';

const u32 = ( bytes, offset ) => new DataView(
	bytes.buffer, bytes.byteOffset, bytes.byteLength ).getUint32( offset, true );

function fakeCanvas() {

	const gl = {
		SCISSOR_TEST: 100, COLOR_BUFFER_BIT: 200,
		enable() {}, disable() {}, scissor() {}, clearColor() {}, clear() {},
		isContextLost() {

			return false;

		},
	};
	return { width: 64, height: 64, style: {}, getContext() {

		return gl;

	} };

}

test( 'texture format helpers map every numeric enum and aliased name both ways', () => {

	const names = [
		'rgba8unorm', 'rgba16float', 'r32float', 'rg16float', 'bgra8unorm',
		'r32uint', 'rg32uint', 'r8uint', 'depth32float', 'bc6h-uf16', 'bc7-unorm',
		'bc1-unorm', 'bc1-unorm-srgb', 'bc3-unorm', 'bc3-unorm-srgb', 'bc4-unorm',
		'bc5-unorm', 'bc7-unorm-srgb', 'bc2-unorm', 'bc2-unorm-srgb', 'bc6h-sf16',
		'rgba8unorm-srgb', 'depth32float-stencil8', 'rgba32float', 'rg32float',
	];
	for ( let value = 0; value < names.length; value ++ ) {

		assert.equal( textureFormatName( value ), names[ value ] );
		assert.equal( textureFormatEnum( names[ value ] ), value );
		assert.equal( textureFormatEnum( names[ value ].replaceAll( '-', '_' ).toUpperCase() ), value );
		assert.equal( normalizeTextureFormat( value ), value );

	}

	assert.equal( textureFormatName( GpuTextureFormat.INVALID ), 'invalid' );
	assert.equal( textureFormatEnum( 'D32_FLOAT_S8X24_UINT' ), GpuTextureFormat.D32_FLOAT_S8X24_UINT );
	assert.equal( textureFormatEnum( 'INVALID' ), GpuTextureFormat.INVALID );
	assert.equal( textureFormatName( - 1 ), 'invalid' );
	assert.equal( textureFormatName( 25 ), 'invalid' );
	assert.equal( textureFormatEnum( 1.5 ), GpuTextureFormat.INVALID );
	assert.equal( textureFormatEnum( 'not-a-format' ), GpuTextureFormat.INVALID );
	assert.equal( normalizeTextureFormat( 'not-a-format' ), 'not-a-format' );

} );

test( 'device and pipeline bindings canonicalize numeric formats before the native boundary', () => {

	const previous = globalThis.casimir;
	const textures = [], transients = [], meshes = [], graphics = [];
	const raw = {
		createTexture( desc ) {

			textures.push( desc ); return textures.length;

		},
		createTransientTexture( desc ) {

			transients.push( desc ); return transients.length;

		},
		createMeshPipeline( desc ) {

			meshes.push( desc ); return meshes.length;

		},
		createGraphicsPipeline( desc ) {

			graphics.push( desc ); return graphics.length;

		},
	};
	globalThis.casimir = { gpu: raw };
	try {

		const device = requestNativeDevice();
		device.createTexture( { width: 4, height: 4, format: GpuTextureFormat.R32_FLOAT } );
		device.createTexture( { width: 4, height: 4, format: GpuTextureFormat.RG16_FLOAT } );
		device.createTexture( { width: 4, height: 4, format: GpuTextureFormat.RGBA16_FLOAT } );
		const transient = device.createTransientTexture( {
			width: 4, height: 4, format: GpuTextureFormat.RGBA16_FLOAT,
		} );
		assert.equal( textures[ 0 ].format, 'r32float' );
		assert.equal( textures[ 1 ].format, 'rg16float' );
		assert.equal( textures[ 2 ].format, 'rgba16float' );
		assert.equal( transient.format, 'rgba16float' );
		assert.equal( transients[ 0 ].format, 'rgba16float' );
		device.createMeshPipeline( {
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT, GpuTextureFormat.RG16_FLOAT ],
			depthFormat: GpuTextureFormat.R32_FLOAT,
		} );
		assert.deepEqual( meshes[ 0 ].colorFormats, [ 'rgba16float', 'rg16float' ] );
		assert.equal( meshes[ 0 ].depthFormat, 'r32float' );
		device.createGraphicsPipeline( {
			colorFormats: [ 'R32_FLOAT', 3 ], depthFormat: 'D32_FLOAT',
		} );
		assert.deepEqual( graphics[ 0 ].colorFormats, [
			GpuTextureFormat.R32_FLOAT, GpuTextureFormat.RG16_FLOAT,
		] );
		assert.equal( graphics[ 0 ].depthFormat, GpuTextureFormat.D32_FLOAT );

	} finally {

		globalThis.casimir = previous;

	}

} );

test( 'binary transient texture encoding uses the mapped numeric GpuTextureFormat', () => {

	const encoder = new BinaryCommandEncoder( () => true );
	encoder.createTransientTexture( {
		handle: 5, width: 64, height: 32, format: 'RGBA16_FLOAT', usage: 2,
	} );
	const bytes = encoder.finish();
	assert.equal( u32( bytes, 0 ), 28 );
	assert.equal( u32( bytes, 20 ), GpuTextureFormat.RGBA16_FLOAT );
	assert.notEqual( u32( bytes, 20 ), GpuTextureFormat.RGBA8_UNORM );

} );

test( 'pumpFrame activates pending binary commands before pumping the one-slot fence', () => {

	const previous = globalThis.casimir;
	const calls = [];
	const raw = {
		submitBinaryCommands( bytes, active ) {

			calls.push( [ 'submit', bytes.slice(), active ] ); return true;

		},
		pumpFrame() {

			calls.push( [ 'pump' ] );

		},
	};
	globalThis.casimir = { gpu: raw };
	try {

		const device = requestNativeDevice( { canvas: fakeCanvas() } );
		const encoder = device.createCommandEncoder();
		encoder.createTransientTexture( {
			handle: 1, width: 8, height: 8, format: GpuTextureFormat.RGBA16_FLOAT, usage: 2,
		} ).submit( false );
		assert.equal( calls.length, 0 );
		const generation = device._presentGeneration;
		assert.equal( device.pumpFrame(), true );
		assert.equal( calls[ 0 ][ 0 ], 'submit' );
		assert.equal( calls[ 0 ][ 2 ], true );
		assert.equal( u32( calls[ 0 ][ 1 ], 20 ), GpuTextureFormat.RGBA16_FLOAT );
		assert.equal( calls[ 1 ][ 0 ], 'pump' );
		assert.equal( device._pendingBinaryCommands.length, 0 );
		assert.equal( device._presentGeneration, generation + 1 );

	} finally {

		globalThis.casimir = previous;

	}

} );

test( 'headless readback fallback submits queued background work before the readback command', async () => {

	const previous = globalThis.casimir;
	const submissions = [];
	const requestId = 77;
	let ready = false;
	const raw = {
		submitBinaryCommands( bytes, active ) {

			submissions.push( [ bytes.slice(), active ] );
			if ( active ) ready = true;
			return true;

		},
		pumpFrame() {},
		getBufferReadback() {

			return ready ? {
				valid: true, requestId, status: 1, data: Uint8Array.from( [ 9, 8, 7, 6 ] ),
			} : null;

		},
	};
	globalThis.casimir = { gpu: raw };
	try {

		const device = requestNativeDevice( { canvas: fakeCanvas() } );
		device.createCommandEncoder().createTransientTexture( {
			handle: 1, width: 8, height: 8, format: GpuTextureFormat.RGBA16_FLOAT, usage: 2,
		} ).submit( false );
		const data = await device.readbackBufferAsync( 3, 0, 4, {
			requestId, intervalMs: 1, maxAttempts: 20,
		} );
		assert.deepEqual( Array.from( data ), [ 9, 8, 7, 6 ] );
		assert.equal( submissions.length, 1 );
		const [ bytes, active ] = submissions[ 0 ];
		assert.equal( active, true );
		assert.equal( u32( bytes, 0 ), 28 );
		assert.equal( u32( bytes, 52 ), 41 );
		assert.equal( device._pendingBinaryCommands.length, 0 );

	} finally {

		globalThis.casimir = previous;

	}

} );

test( 'BinaryCommandEncoder.barrier encodes numeric ResourceState passed via entry.state', () => {

	let captured = null;
	const encoder = new BinaryCommandEncoder( ( bytes ) => {

		captured = bytes.slice();
		return true;

	} );
	encoder.barrier( [
		{ kind: BarrierKind.TRANSITION, buffer: { handle: 11, kind: 'buffer' }, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: { handle: 12, kind: 'buffer' }, state: ResourceState.INDIRECT_ARGUMENT },
		{ kind: BarrierKind.TRANSITION, buffer: { handle: 13, kind: 'buffer' }, stateAfter: ResourceState.SHADER_READ_ALL },
	] );
	encoder.submit();
	assert.ok( captured instanceof Uint8Array );
	// Header (8B) + count/queue (8B) = offset 16; each entry is 24 bytes: [kind, resKind, handle, subres, stateAfter, pad]
	assert.equal( u32( captured, 16 + 16 ), ResourceState.UNORDERED_ACCESS );
	assert.equal( u32( captured, 16 + 24 + 16 ), ResourceState.INDIRECT_ARGUMENT );
	assert.equal( u32( captured, 16 + 48 + 16 ), ResourceState.SHADER_READ_ALL );

} );

test( 'readbackBufferAsync serializes concurrent calls against the single native readback slot', async () => {

	const previous = globalThis.casimir;
	let activeSlot = null;
	let inFlightCount = 0;
	let maxConcurrent = 0;
	const raw = {
		submitBinaryCommands( bytes, active ) {

			if ( active && bytes.byteLength >= 24 && u32( bytes, 0 ) === 41 ) {

				const reqId = u32( bytes, 20 );
				const payload = reqId === 101 ? [ 1, 2, 3, 4 ] : [ 5, 6, 7, 8 ];
				inFlightCount ++;
				maxConcurrent = Math.max( maxConcurrent, inFlightCount );
				activeSlot = { valid: true, requestId: reqId, status: 1, data: Uint8Array.from( payload ) };
				inFlightCount --;

			}

			return true;

		},
		pumpFrame() {},
		getBufferReadback() {

			return activeSlot;

		},
	};
	globalThis.casimir = { gpu: raw };
	try {

		const device = requestNativeDevice( { canvas: fakeCanvas() } );
		const [ first, second ] = await Promise.all( [
			device.readbackBufferAsync( 3, 0, 4, { requestId: 101, intervalMs: 1, maxAttempts: 40 } ),
			device.readbackBufferAsync( 4, 0, 4, { requestId: 202, intervalMs: 1, maxAttempts: 40 } ),
		] );
		assert.deepEqual( Array.from( first ), [ 1, 2, 3, 4 ] );
		assert.deepEqual( Array.from( second ), [ 5, 6, 7, 8 ] );
		assert.equal( maxConcurrent, 1 );

	} finally {

		globalThis.casimir = previous;

	}

} );
