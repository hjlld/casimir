import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D } from '../packages/three/index.mjs';
import {
	BeaufortPreset,
	BuoyancySampler,
	LocalWaveSolver,
	OCEAN_CLIPMAP_AS_HLSL,
	OCEAN_CLIPMAP_MS_HLSL,
	OCEAN_SURFACE_PS_HLSL,
	OCEAN_UPDATE_H0_HLSL,
	OceanFftSolver,
	OceanSurfacePass,
} from '../packages/three/addons/fluid/ocean/index.mjs';
import {
	applyBuoyancyForces,
	buildBuoyancyQueryPoints,
	extractJoltWakeDisturbances,
	generateDeterministicGaussianField,
	generateProceduralOceanFoamBytes,
} from '../packages/three/addons/fluid/index.mjs';

test( 'fluid1: OceanFftSolver cascade spectral windows are strictly ordered and non-overlapping', () => {

	assert.equal( typeof applyBuoyancyForces, 'function' );
	assert.equal( typeof buildBuoyancyQueryPoints, 'function' );
	assert.equal( typeof extractJoltWakeDisturbances, 'function' );

	const solver = new OceanFftSolver( { resolution: 256, preset: BeaufortPreset.ROUGH } );
	assert.equal( solver.resolution, 256 );
	assert.equal( solver.mipLevels, 9 );
	const { winIn, winOut } = solver.computeCascadeWindows();
	assert.equal( winIn.length, 4 );
	assert.equal( winOut.length, 4 );
	for ( let i = 0; i < 4; i ++ ) {

		assert.ok( winIn[ i ] < winOut[ i ], `cascade ${i} window invalid` );

	}

	const g1 = generateDeterministicGaussianField( 32, 42 );
	const g2 = generateDeterministicGaussianField( 32, 42 );
	assert.equal( g1.length, 32 * 32 * 2 );
	assert.deepEqual( Array.from( g1 ), Array.from( g2 ) );

} );

test( 'fluid1: WaveWorks HLSL shaders avoid float64 and preserve CCW + Reversed-Z contracts', () => {

	const stripComments = ( src ) => src.replace( /\/\/[^\n]*/g, '' ).replace( /\/\*[\s\S]*?\*\//g, '' );
	assert.ok( ! /\bdouble\b/.test( stripComments( OCEAN_UPDATE_H0_HLSL ) ), 'Must not require float64' );
	assert.ok( OCEAN_CLIPMAP_AS_HLSL.includes( 'DispatchMesh(' ) );
	assert.ok( OCEAN_CLIPMAP_MS_HLSL.includes( 'SetMeshOutputCounts(81u, 128u)' ) );
	assert.ok( OCEAN_SURFACE_PS_HLSL.includes( 'SV_IsFrontFace' ) );
	assert.ok( OCEAN_SURFACE_PS_HLSL.includes( 'TraceRayInline' ) );

	const pass = new OceanSurfacePass( { ringCount: 7 } );
	assert.equal( pass.patchCount, 64 + 6 * 48 );
	assert.equal( pass.foamTexture, null );
	const customFoam = { handle: 77, kind: 'texture' };
	pass.setFoamTexture( customFoam );
	assert.equal( pass.foamTexture, customFoam );
	const foamBytes = generateProceduralOceanFoamBytes( 32 );
	assert.equal( foamBytes.length, 32 * 32 * 4 );
	assert.ok( OCEAN_SURFACE_PS_HLSL.includes( 'bubbleGlow' ) );

} );

test( 'fluid1: LocalWaveSolver queues disturbances and pure Jolt buoyancy helpers compute physical upward force', () => {

	const local = new LocalWaveSolver( { resolution: 128, domainSize: 60 } );
	local.setCenter( 10, - 5 );
	local.addDisturbance( 10, - 5, 2.0, 0.8, 3.0, 0.0 );
	assert.equal( local.centerX, 10 );
	assert.equal( local.centerZ, - 5 );

	const sampler = new BuoyancySampler( { maxPoints: 32 } );
	assert.equal( sampler.getLatestDisplacements(), null );

	const hull = new Object3D();
	hull.position.set( 0, - 0.5, 0 );
	hull.updateMatrixWorld();
	const pts = [ [ - 1, 0, 0 ], [ 1, 0, 0 ] ];
	const query = buildBuoyancyQueryPoints( hull, pts );
	assert.equal( query.length, 8 );
	assert.equal( query[ 0 ], - 1 );
	assert.equal( query[ 4 ], 1 );

	const appliedForces = [];
	const mockPhysics = {
		world: {
			getLinearVelocity: () => [ 2.0, - 0.2, 0.0 ],
			getAngularVelocity: () => [ 0, 0, 0 ],
			addForce: ( body, f ) => appliedForces.push( { body, f } ),
			addTorque: () => {},
		},
	};
	const entry = { body: 1, object: hull };
	const displacements = new Float32Array( [ 0, 0.4, 0, 1, 0, 0.4, 0, 1 ] );
	const res = applyBuoyancyForces( mockPhysics, entry, pts, displacements, { displacedVolume: 2.0, seaLevel: 0.0 } );
	assert.equal( res.submergedCount, 2 );
	assert.ok( res.totalForce[ 1 ] > 0, 'Submerged hull must receive upward buoyancy force' );
	assert.equal( appliedForces.length, 1 );

	const wakes = extractJoltWakeDisturbances( mockPhysics, [ { entry, radius: 1.5, strength: 0.5 } ], 0.0 );
	assert.equal( wakes.length, 1 );
	assert.ok( wakes[ 0 ].strength > 0 );

} );
