import assert from 'node:assert/strict';
import test from 'node:test';
import { BinaryCommandEncoder } from '@casimir-gpu/gpu/binary-command-encoder';
import { CONST_FLAG_INDIRECT_STRIDE_20, OP } from '../packages/gpu/binary-command-common.mjs';
import { installResourceBindings } from '../packages/gpu/src/resource-bindings.mjs';
import { KTX2Loader } from '../packages/three/addons/loaders/KTX2Loader.mjs';

test( 'Wave 2 E-10: BinaryCommandEncoder encodes subresource arrayLayer and mipLevel only when non-zero', () => {

	let plainBytes = null;
	const plainEnc = new BinaryCommandEncoder( ( bytes ) => { plainBytes = bytes.slice(); return true; } );
	plainEnc.beginRenderPass( {
		colors: [ { texture: { handle: 10 }, loadOp: 'clear', clear: [ 0, 0, 0, 1 ] } ],
		depth: { texture: { handle: 11 }, loadOp: 'clear', clear: 0 },
	} );
	plainEnc.submit( false );

	let subBytes = null;
	const subEnc = new BinaryCommandEncoder( ( bytes ) => { subBytes = bytes.slice(); return true; } );
	subEnc.beginRenderPass( {
		colors: [ { texture: { handle: 10 }, loadOp: 'clear', clear: [ 0, 0, 0, 1 ], arrayLayer: 3, mipLevel: 2 } ],
		depth: { texture: { handle: 11 }, loadOp: 'clear', clear: 0, arrayLayer: 4, mipLevel: 1 },
	} );
	subEnc.submit( false );

	// Subresource extension adds 12 uint32s (renderW, renderH, 4 colorLayers, 4 colorMips, depthLayer, depthMip) = 48 bytes
	assert.equal( subBytes.byteLength - plainBytes.byteLength, 48 );
	const view = new DataView( subBytes.buffer, subBytes.byteOffset, subBytes.byteLength );
	assert.equal( view.getUint32( 0, true ), OP.BEGIN_RENDER_PASS );
	const tailStart = subBytes.byteLength - 40; // 4 colorLayers + 4 colorMips + depthLayer + depthMip
	assert.equal( view.getUint32( tailStart, true ), 3 );      // colorArrayLayers[0]
	assert.equal( view.getUint32( tailStart + 16, true ), 2 ); // colorMipLevels[0]
	assert.equal( view.getUint32( tailStart + 32, true ), 4 ); // depthArrayLayer
	assert.equal( view.getUint32( tailStart + 36, true ), 1 ); // depthMipLevel

} );

test( 'Wave 2 D-10: BinaryCommandEncoder encodes clearBuffer and 20-byte argsStride executeIndirectDrawIndexed', () => {

	let bytes = null;
	const enc = new BinaryCommandEncoder( ( b ) => { bytes = b.slice(); return true; } );
	enc.clearBuffer( { handle: 42 }, 4, 16, { queue: 'compute' } );
	enc.executeIndirectDrawIndexed( {
		pipeline: { handle: 7 },
		indexBuffer: { handle: 8 },
		indexFormat: 'uint32',
		argsBuffer: { handle: 9 },
		argsStride: 20,
		maxCommandCount: 5,
		constants: [ 1, 2, 3 ],
	} );
	enc.submit( false );

	const view = new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );
	assert.equal( view.getUint32( 0, true ), OP.CLEAR_BUFFER );
	const cmd1Size = view.getUint32( 4, true );
	assert.equal( view.getUint32( 8, true ), 42 );
	assert.equal( view.getUint32( 12, true ), 4 );
	assert.equal( view.getUint32( 16, true ), 16 );
	assert.equal( view.getUint32( 20, true ), 1 ); // compute queue

	assert.equal( view.getUint32( cmd1Size, true ), OP.EXECUTE_INDIRECT_DRAW_INDEXED );
	// constantCount sits at header(8) + 9 u32 fields(36) = +44
	const constFlags = view.getUint32( cmd1Size + 44, true );
	assert.equal( ( constFlags & CONST_FLAG_INDIRECT_STRIDE_20 ) !== 0, true );
	assert.equal( constFlags & 0xFFFF, 3 );

} );

test( 'Wave 2 D-09 + D-05: writeBuffer validates alignment/bounds and KTX2Loader forwards explicit format/srgb options', async () => {

	const calls = [];
	const device = { isNative: true };
	installResourceBindings( device, {
		raw: {
			writeBuffer( h, off, data ) { calls.push( { h, off, len: data.byteLength } ); return true; },
			transcodeAndUploadCompressedTexture( data, opts ) { calls.push( { ktx: true, opts } ); return 99; },
			getCompressedTextureState() {
				return { valid: true, ready: true, failed: false, width: 64, height: 64, mipLevels: 1, arrayLayers: 1, format: 'bc5-unorm', colorSpace: 'linear' };
			},
		},
	} );

	assert.throws( () => device.writeBuffer( { handle: 1, sizeBytes: 16 }, 2, new Uint8Array( 4 ) ), RangeError );
	assert.throws( () => device.writeBuffer( { handle: 1, sizeBytes: 16 }, 0, new Uint8Array( 3 ) ), RangeError );
	assert.throws( () => device.writeBuffer( { handle: 1, sizeBytes: 16 }, 0, new Uint8Array( 20 ) ), RangeError );
	assert.equal( device.writeBuffer( { handle: 1, sizeBytes: 16 }, 4, new Uint8Array( 12 ) ), true );

	const fakeKtx2 = new Uint8Array( 80 );
	fakeKtx2.set( [ 0xAB, 0x4B, 0x54, 0x58, 0x20, 0x32, 0x30, 0xBB, 0x0D, 0x0A, 0x1A, 0x0A ], 0 );
	const loader = new KTX2Loader( device );
	const tex = await loader.transcodeBufferAsync( fakeKtx2, { format: 'bc5', srgb: false } );
	assert.equal( tex.format, 'bc5-unorm' );
	assert.deepEqual( calls.at( - 1 ).opts, { format: 'bc5', srgb: false } );

} );
