import assert from 'node:assert/strict';
import test from 'node:test';
import {
	GAS_ADVECTION_COMBUSTION_HLSL,
	GAS_RAYMARCH_CS_HLSL,
	GAS_SYNC_HALO_HLSL,
	GAS_TEMPORAL_RESOLVE_CS_HLSL,
	GAS_VORTICITY_PRESSURE_HLSL,
	GasPreset,
	GasRaymarchPass,
	GasVolume,
	SparseGasSolver,
} from '../packages/three/addons/fluid/index.mjs';

test( 'fluid3: SparseGasSolver computes 18^3 halo Texture3D atlas dimensions and emitter queues', () => {

	const solver = new SparseGasSolver( {
		atlasBricks: [ 4, 3, 2 ],
		voxelSize: 0.1,
		preset: GasPreset.EXPLOSION,
	} );
	assert.equal( solver.maxBricks, 24 );
	assert.deepEqual( solver.atlasTexelDims, [ 72, 54, 36 ] );
	assert.ok( Math.abs( solver.fixedTimeStep - ( 1 / 120 ) ) < 1e-6 );
	assert.equal( solver.maxSubsteps, 4 );
	const rawDtSolver = new SparseGasSolver( { fixedTimeStep: 0 } );
	assert.equal( rawDtSolver.fixedTimeStep, 0 );
	solver.setEmitters( [
		{ position: [ 0, 1, 0 ], radius: 0.8, temperature: 1.0, fuel: 1.0, smoke: 1.0 },
	] );

	// Verify NVIDIA Flow BSD-3-Clause kernels use native Texture3D / RWTexture3D
	assert.ok( GAS_SYNC_HALO_HLSL.includes( 'RWTexture3D<float4>' ) );
	assert.ok( GAS_ADVECTION_COMBUSTION_HLSL.includes( 'FlowCombustSimulate' ) );
	assert.ok( GAS_VORTICITY_PRESSURE_HLSL.includes( 'PressureJacobiCS' ) );
	assert.ok( GAS_VORTICITY_PRESSURE_HLSL.includes( 'curlPsi' ) );
	assert.ok( GAS_RAYMARCH_CS_HLSL.includes( 'EvalNvFlowFireColormap' ) );
	assert.ok( GAS_RAYMARCH_CS_HLSL.includes( 'SampleTricubicClamped' ) );
	assert.ok( GAS_TEMPORAL_RESOLVE_CS_HLSL.includes( 'prevVp' ) );

} );

test( 'fluid3: GasRaymarchPass supports both SparseGasSolver and external dense Texture3D volumes', () => {

	const denseTex3d = { handle: 55, kind: 'texture', dimension: '3d', width: 32, height: 32, depth: 32 };
	const pass = new GasRaymarchPass( {
		denseTexture3D: denseTex3d,
		volumeMin: [ - 2, 0, - 2 ],
		volumeMax: [ 2, 4, 2 ],
		preset: GasPreset.STEAM,
	} );
	assert.equal( pass.denseTexture3D, denseTex3d );
	assert.equal( pass.emissionScale, 0.0 );
	assert.equal( pass.tricubicFiltering, true );
	assert.equal( pass.temporalStabilization, true );
	assert.equal( pass.selfIlluminationStrength, 1.0 );
	assert.equal( pass.needsGBuffer, true );
	assert.equal( pass.needsDepthOnly, true );

	const vol = new GasVolume();
	assert.equal( vol.isGasVolume, true );
	assert.equal( vol.isMesh, undefined );

} );
