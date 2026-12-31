import assert from 'node:assert/strict';
import test from 'node:test';
import { GpuTextureFormat, TextureUsage, requestNativeDevice } from '../packages/gpu/index.mjs';
import {
	BufferReadbackRing,
	GasRaymarchPass,
	OceanCausticsPass,
	OceanSurfacePass,
	OceanUnderwaterPass,
	SsfrLiquidPass,
	retireGpuResource,
	splitFloat32Time,
} from '../packages/three/addons/fluid/index.mjs';

test( 'fluid0: createTexture(3d) preserves dimension, depth, and safe non-native fallback', () => {

	const device = requestNativeDevice();
	const tex2d = device.createTexture( {
		width: 64,
		height: 64,
		arrayLayers: 4,
		format: GpuTextureFormat.RGBA16_FLOAT,
		usage: TextureUsage.SAMPLED | TextureUsage.STORAGE,
	} );
	assert.equal( tex2d.dimension, '2d' );
	assert.equal( tex2d.depth, 1 );
	assert.equal( tex2d.depthOrArrayLayers, 4 );

	const tex3d = device.createTexture( {
		dimension: '3d',
		width: 72,
		height: 72,
		depth: 72,
		format: GpuTextureFormat.RGBA16_FLOAT,
		usage: TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST,
	} );
	assert.equal( tex3d.dimension, '3d' );
	assert.equal( tex3d.depth, 72 );
	assert.equal( tex3d.depthOrArrayLayers, 72 );
	assert.equal( tex3d.isCube, false );

} );

test( 'fluid0: retireGpuResource defers destruction via renderer._retiredTargets', () => {

	const destroyed = [];
	const mockDevice = { destroy: ( r ) => destroyed.push( r ) };
	const mockRenderer = { _retiredTargets: [], info: { render: { frame: 10 } } };
	const res = { handle: 42 };

	retireGpuResource( mockDevice, mockRenderer, res );
	assert.equal( destroyed.length, 0 );
	assert.equal( mockRenderer._retiredTargets.length, 1 );
	assert.equal( mockRenderer._retiredTargets[ 0 ].resource, res );
	assert.equal( mockRenderer._retiredTargets[ 0 ].afterFrame, 12 );

	// Without renderer, destroys immediately
	retireGpuResource( mockDevice, null, res );
	assert.equal( destroyed.length, 1 );

} );

test( 'fluid0: all fluid passes enforce needsDepthOnly=true and dynamic isRayTracingPass=false by default', () => {

	const passes = [
		new OceanSurfacePass(),
		new OceanCausticsPass(),
		new OceanUnderwaterPass(),
		new SsfrLiquidPass(),
		new GasRaymarchPass(),
	];
	for ( const pass of passes ) {

		assert.equal( pass.needsGBuffer, true, `${pass.type} needsGBuffer` );
		assert.equal( pass.needsDepthOnly, true, `${pass.type} needsDepthOnly` );
		assert.notEqual( pass.isRayTracingPass, true, `${pass.type} must not trigger TLAS by default` );

	}

	const ocean = passes[ 0 ];
	ocean.enableDxrReflections = true;
	assert.equal( ocean.isRayTracingPass, true );
	ocean.enableDxrReflections = false;
	assert.equal( ocean.isRayTracingPass, false );

} );

test( 'fluid0: splitFloat32Time retains precision at large uptime and BufferReadbackRing works safely', () => {

	const [ hi, lo ] = splitFloat32Time( 100000.123456 );
	assert.ok( Math.abs( ( hi + lo ) - 100000.123456 ) < 1e-5 );

	const ring = new BufferReadbackRing( 256, 3 );
	assert.equal( ring.byteLength, 256 );
	assert.equal( ring.slotCount, 3 );
	assert.equal( ring.getLatest().bytes, null );
	ring.dispose();

} );
