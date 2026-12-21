import assert from 'node:assert/strict';
import test from 'node:test';
import { uploadCacheBuffer } from '../packages/three/src/renderer/GpuBufferUpload.mjs';
import { TextureResourceStore } from '../packages/three/src/renderer/TextureResourceStore.mjs';
import {
	UPLOAD_FLUSH_THRESHOLD,
	pumpUploadBudget,
} from '../packages/three/src/internal/renderer/ResourceUploadBackpressure.mjs';

test( 'failed buffer and texture writes flush, pump, and retry exactly once', () => {

	let attempts = 0, bufferAttempts = 0, textureAttempts = 0, flushes = 0, pumps = 0;
	const device = {
		createBuffer: () => ( { handle: 1 } ),
		createTexture: () => ( { handle: 2 } ),
		writeBuffer() { attempts ++; return ++ bufferAttempts > 1; },
		writeTexture() { attempts ++; return ++ textureAttempts > 1; },
		_flushPendingBinaryCommands() { flushes ++; },
		pumpFrame() { pumps ++; },
	};
	const cache = { device, info: { buffers: 0, textures: 0 },
		_textures: new Map(), _disposed: false };
	const bytes = new Uint8Array( 16 );
	uploadCacheBuffer( cache, { sizeBytes: 16, label: 'retry test' }, bytes );
	const textures = new TextureResourceStore( device, cache );
	assert.equal( textures._writeTexture( { handle: 2 }, {
		mipLevel: 0, width: 2, height: 2, bytesPerRow: 8,
	}, bytes ), true );
	assert.equal( attempts, 4 );
	assert.equal( flushes, 2 );
	assert.equal( pumps, 2 );
	assert.equal( cache._casimirUploadBytesSincePump, 32 );

} );

test( 'the asynchronous preparation budget drains at sixteen MiB', async () => {

	let flushes = 0, pumps = 0;
	const renderer = {
		device: {
			_flushPendingBinaryCommands() { flushes ++; },
			pumpFrame() { pumps ++; },
			_casimirUploadBytesSincePump: UPLOAD_FLUSH_THRESHOLD,
		},
		cache: { _casimirUploadBytesSincePump: UPLOAD_FLUSH_THRESHOLD },
	};
	assert.equal( await pumpUploadBudget( renderer ), true );
	assert.equal( renderer.cache._casimirUploadBytesSincePump, 0 );
	assert.ok( flushes >= 1 && pumps >= 1 );
	assert.equal( await pumpUploadBudget( renderer ), false );

} );
