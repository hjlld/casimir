import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { requestNativeDevice } from '../packages/gpu/index.mjs';
import {
	GPU_PARTICLE_STRIDE_BYTES,
	GpuParticlePass,
	GpuRadixSort,
	GpuRibbonPass,
	ParticleBlendMode,
	ParticleEmitterShape,
	ParticleForceFlags,
	ParticleLightingMode,
	ParticleOrientation,
	ParticlePreset,
	RADIX_DOWNSWEEP_HLSL,
	RADIX_GLOBAL_SCAN_HLSL,
	RADIX_INIT_ARGS_HLSL,
	RADIX_PASS_SCAN_HLSL,
	RADIX_UPSWEEP_HLSL,
	createParticleCurveLut,
	generateProceduralSixWaySmokeBytes,
	generateProceduralSoftSpriteBytes,
	particleFloatToU32,
} from '../packages/three/addons/particles/index.mjs';
import { GpuRadixSort as GpuRadixSortSubpath } from '../packages/three/addons/particles/sort/index.mjs';
import { GpuRibbonPass as GpuRibbonPassSubpath, GpuRibbonTrail as GpuRibbonTrailSubpath } from '../packages/three/addons/particles/ribbon/index.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );

test( 'particles0: package subpath exports and THIRD_PARTY_NOTICES match contract', () => {

	assert.equal( GpuRadixSort, GpuRadixSortSubpath );
	assert.equal( GpuRibbonPass, GpuRibbonPassSubpath );
	assert.equal( typeof GpuRibbonTrailSubpath, 'function' );
	assert.equal( GPU_PARTICLE_STRIDE_BYTES, 64 );

	const pkg = JSON.parse( fs.readFileSync( path.join( ROOT, 'packages/three/package.json' ), 'utf8' ) );
	assert.ok( pkg.exports[ './addons/particles' ] );
	assert.ok( pkg.exports[ './addons/particles/sort' ] );
	assert.ok( pkg.exports[ './addons/particles/ribbon' ] );

	const notices = fs.readFileSync( path.join( ROOT, 'packages/three/addons/particles/THIRD_PARTY_NOTICES.md' ), 'utf8' );
	assert.match( notices, /Wicked Engine/ );
	assert.match( notices, /GPUSorting/ );
	assert.match( notices, /MIT License/ );

} );

test( 'particles0: GpuRadixSort shaders contain all 5 DeviceRadixSort kernels & WaveActiveBallot', () => {

	for ( const src of [
		RADIX_INIT_ARGS_HLSL,
		RADIX_UPSWEEP_HLSL,
		RADIX_GLOBAL_SCAN_HLSL,
		RADIX_PASS_SCAN_HLSL,
		RADIX_DOWNSWEEP_HLSL,
	] ) {

		assert.match( src, /void CSMain\(/ );
		assert.match( src, /ResourceDescriptorHeap/ );

	}

	assert.match( RADIX_DOWNSWEEP_HLSL, /WaveActiveBallot/ );
	assert.match( RADIX_DOWNSWEEP_HLSL, /WaveGetLaneCount/ );

} );

test( 'particles0: GpuRadixSort non-native lifecycle, capacity growth, and safe no-op sort', async () => {

	const device = requestNativeDevice();
	const sort = new GpuRadixSort( { maxElements: 4096 } );
	assert.equal( sort.maxElements, 4096 );
	assert.equal( sort.maxBlocks, 4 );
	await sort.compile( device );
	assert.equal( sort.compiled, true );

	sort.ensureCapacity( 65536 );
	assert.equal( sort.maxElements, 65536 );
	assert.equal( sort.maxBlocks, 64 );

	const fakeK = { handle: 0 };
	const res = sort.sort( {}, { keysA: fakeK, keysB: fakeK, count: 128, bitCount: 16 } );
	assert.equal( res.keysBuffer, fakeK );
	sort.dispose();
	assert.equal( sort.compiled, false );

} );

test( 'particles0: procedural sprites, Six-Way smoke pair, Curve LUT DataTexture, and constants', () => {

	const soft = generateProceduralSoftSpriteBytes( 64 );
	assert.equal( soft.byteLength, 64 * 64 * 4 );
	assert.ok( soft[ ( 32 * 64 + 32 ) * 4 + 3 ] > 100, 'center alpha should be opaque' );
	assert.equal( soft[ 3 ], 0, 'corner alpha should be 0' );

	const six = generateProceduralSixWaySmokeBytes( 64 );
	assert.equal( six.size, 64 );
	assert.equal( six.positive.byteLength, 64 * 64 * 4 );
	assert.equal( six.negative.byteLength, 64 * 64 * 4 );
	assert.ok( six.positive[ ( 32 * 64 + 32 ) * 4 + 3 ] > 120 );

	const lut = createParticleCurveLut( [
		{ t: 0, color: [ 1, 0.5, 0 ], opacity: 0.2, size: 0.5, emissive: 2.0, additiveWeight: 1.0 },
		{ t: 1, color: [ 0, 0.5, 1 ], opacity: 1.0, size: 2.0, emissive: 0.0, additiveWeight: 0.0 },
	], 32 );
	assert.equal( lut.image.width, 32 );
	assert.equal( lut.image.height, 2 );
	assert.equal( lut.image.data[ 0 ], 255 );
	assert.equal( lut.image.data[ 2 ], 0 );
	assert.equal( lut.image.data[ ( 31 ) * 4 + 2 ], 255 );
	assert.equal( lut.image.data[ ( 32 + 0 ) * 4 + 2 ], 255, 'additiveWeight at t=0' );

	assert.equal( particleFloatToU32( 1.0 ), 0x3f800000 );
	assert.equal( ParticleBlendMode.PREMULTIPLIED, 'premultiplied' );
	assert.equal( ParticleLightingMode.SIX_WAY_LIGHTMAP, 2 );
	assert.equal( ParticleOrientation.VELOCITY_STRETCH, 1 );
	assert.equal( ParticleEmitterShape.OCEAN_FOAM, 5 );
	assert.ok( ( ParticleForceFlags.CURL_NOISE & ParticleForceFlags.DEPTH_COLLISION ) === 0 );
	assert.ok( ParticlePreset.OCEAN_SPRAY && ParticlePreset.CAMPFIRE_EMBERS && ParticlePreset.SPARK_SHOWER );

} );

test( 'particles0: particle & ribbon passes enforce needsGBuffer=true, needsDepthOnly=true, non-RT default', () => {

	const passes = [ new GpuParticlePass(), new GpuRibbonPass() ];
	for ( const p of passes ) {

		assert.equal( p.needsGBuffer, true );
		assert.equal( p.needsDepthOnly, true );
		assert.notEqual( p.isRayTracingPass, true );

	}

} );
