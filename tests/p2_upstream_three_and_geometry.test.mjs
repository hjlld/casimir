import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { BufferGeometry, Float32BufferAttribute } from '@casimir-gpu/three';

test( 'pinned upstream Three.js exports real core and addon modules', async () => {

	const manifest = JSON.parse( readFileSync( new URL( '../packages/three/UPSTREAM_THREE.json', import.meta.url ) ) );
	assert.equal( manifest.upstream.version, '0.187.0' );
	assert.match( manifest.upstream.integrity, /^sha512-/ );
	assert.ok( manifest.counts.core > 600 ); assert.ok( manifest.counts.addons >= 49 );
	const core = await import( '../packages/three/src/upstream/index.mjs' );
	const { CatmullRomCurve3, ExtrudeGeometry, GridHelper, MeshPhysicalMaterial, Shape } = core;
	assert.equal( new Shape().moveTo( 0, 0 ).constructor.name, 'Shape' );
	assert.ok( new CatmullRomCurve3( [] ) instanceof CatmullRomCurve3 );
	assert.ok( new ExtrudeGeometry( new Shape().moveTo( 0, 0 ).lineTo( 1, 0 ).lineTo( 0, 1 ) ).attributes.position );
	assert.ok( new GridHelper() instanceof GridHelper );
	assert.equal( new MeshPhysicalMaterial().isMeshPhysicalMaterial, true );
	const { OBJLoader } = await import( '../packages/three/addons/loaders/OBJLoader.mjs' );
	const { TransformControls } = await import( '../packages/three/addons/controls/TransformControls.mjs' );
	assert.equal( typeof OBJLoader, 'function' ); assert.equal( typeof TransformControls, 'function' );
	assert.equal( existsSync( new URL( '../packages/three/src/upstream/renderers/webxr', import.meta.url ) ), false );
	assert.equal( existsSync( new URL( '../packages/three/src/upstream/renderers/webgpu', import.meta.url ) ), false );

} );

test( 'non-indexed geometry gets cached sequential indices and honors drawRange', () => {

	const writes = []; let handle = 0;
	const device = {
		createBuffer( description ) {

			writes.push( { description, data: null } ); return { handle: ++ handle, description };

		},
		writeBuffer( buffer, offset, data ) {

			const entry = writes.find( ( value ) => value.description === buffer.description ); entry.data = data.slice(); return true;

		},
		destroy() {

			return true;

		},
	};
	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( [ 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1 ], 3 ) );
	geometry.setDrawRange( 1, 4 );
	const cache = new GpuResourceCache( device ); const record = cache.getGeometry( geometry );
	assert.equal( record.index.synthesized, true ); assert.equal( record.index.format, 'uint16' );
	assert.equal( record.index.offset, 2 ); assert.equal( record.index.count, 4 );
	const upload = writes.find( ( value ) => value.description.label === 'synthesized indices' ).data;
	assert.deepEqual( [ ...new Uint16Array( upload.buffer, upload.byteOffset, 6 ) ], [ 0, 1, 2, 3, 4, 5 ] );

} );

test( 'wide non-indexed geometry selects uint32 indices', () => {

	const device = {
		createBuffer() {

			return { handle: 1 };

		},
		writeBuffer() {

			return true;

		},
		destroy() {

			return true;

		},
	};
	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', { count: 65536, itemSize: 3, array: new Float32Array( 65536 * 3 ) } );
	const record = new GpuResourceCache( device ).getGeometry( geometry );
	assert.equal( record.index.format, 'uint32' ); assert.equal( record.index.count, 65536 );

} );
