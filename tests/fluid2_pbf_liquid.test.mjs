import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D } from '../packages/three/index.mjs';
import {
	LIQUID_DELTA_POS_COLLIDE_HLSL,
	LIQUID_IMPLICIT_VISCOSITY_HLSL,
	LIQUID_NARROW_RANGE_FILTER_CS_HLSL,
	LIQUID_PARTICLE_SPHERE_MS_HLSL,
	LIQUID_WHITEWATER_MS_HLSL,
	LiquidMaterialPreset,
	LiquidVolume,
	PbfLiquidSolver,
	SsfrLiquidPass,
	packJoltRigidBodyColliders,
} from '../packages/three/addons/fluid/index.mjs';

test( 'fluid2: PbfLiquidSolver seeds dam-break particles within bounds and respects capacity', () => {

	const solver = new PbfLiquidSolver( {
		maxParticles: 4096,
		particleRadius: 0.08,
		preset: LiquidMaterialPreset.WATER,
	} );
	const count = solver.seedBox( [ - 1, 0.2, - 1 ], [ 0, 1.2, 0 ] );
	assert.ok( count > 0 && count <= 4096 );
	assert.equal( solver.particleCount, count );

	// Verify HLSL kernels include Macklin s_corr, Implicit Viscosity, Akinci Cohesion, Whitewater MS, and Narrow-Range filter
	assert.ok( LIQUID_DELTA_POS_COLLIDE_HLSL.includes( 'scorr' ) );
	assert.ok( LIQUID_IMPLICIT_VISCOSITY_HLSL.includes( 'sumWV' ) );
	assert.ok( LIQUID_NARROW_RANGE_FILTER_CS_HLSL.includes( 'rangeThreshold' ) );
	assert.ok( LIQUID_PARTICLE_SPHERE_MS_HLSL.includes( 'SetMeshOutputCounts' ) );
	assert.ok( LIQUID_WHITEWATER_MS_HLSL.includes( 'SetMeshOutputCounts' ) );

	// Verify physically distinct dynamics across Water, Honey, and Mercury presets
	solver.applyPreset( LiquidMaterialPreset.HONEY );
	assert.ok( solver.viscosityIterations >= 4 );
	assert.equal( solver.whitewaterEnabled, false );
	solver.applyPreset( LiquidMaterialPreset.MERCURY );
	assert.ok( solver.cohesion > LiquidMaterialPreset.WATER.cohesion * 4 );
	assert.equal( solver.restDensity, 13546 );
	solver.applyPreset( LiquidMaterialPreset.WATER );
	assert.equal( solver.viscosityIterations, 0 );
	assert.equal( solver.whitewaterEnabled, true );

} );

test( 'fluid2: SsfrLiquidPass accepts arbitrary external particle buffers and packJoltRigidBodyColliders packs 16 floats/body', () => {

	const customBuf = { handle: 99, kind: 'buffer', sizeBytes: 1024 };
	const pass = new SsfrLiquidPass( {
		positionsBuffer: customBuf,
		particleCount: 64,
		particleRadius: 0.05,
		preset: LiquidMaterialPreset.HONEY,
	} );
	assert.equal( pass.positionsBuffer, customBuf );
	assert.equal( pass.particleCount, 64 );
	assert.equal( pass.needsGBuffer, true );
	assert.equal( pass.needsDepthOnly, true );

	const sphereObj = new Object3D();
	sphereObj.position.set( 1, 2, 3 );
	sphereObj.updateMatrixWorld();
	const mockPhysics = {
		bodies: [ { body: 7, object: sphereObj, options: { shape: 'sphere', radius: 0.75 } } ],
		world: { getLinearVelocity: () => [ 0.5, 0, - 0.5 ] },
	};
	const packed = packJoltRigidBodyColliders( mockPhysics );
	assert.equal( packed.count, 1 );
	assert.equal( packed.data[ 0 ], 1 );
	assert.equal( packed.data[ 1 ], 2 );
	assert.equal( packed.data[ 2 ], 3 );
	assert.equal( packed.data[ 3 ], 0 ); // sphere
	assert.equal( packed.data[ 7 ], 0.75 );

	const vol = new LiquidVolume();
	assert.equal( vol.isLiquidVolume, true );
	assert.equal( vol.isMesh, undefined );

} );
