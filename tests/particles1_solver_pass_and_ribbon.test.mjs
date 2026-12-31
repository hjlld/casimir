import assert from 'node:assert/strict';
import test from 'node:test';
import { requestNativeDevice } from '../packages/gpu/index.mjs';
import { BoxGeometry } from '../packages/three/index.mjs';
import {
	GpuParticlePass,
	GpuParticleSolver,
	GpuRibbonPass,
	GpuRibbonTrail,
	ParticleEmitterShape,
	ParticleForceFlags,
	ParticleLightingMode,
	ParticlePreset,
	buildParticleEmitHlsl,
	buildParticleSimulateHlsl,
	createParticleCurveLut,
} from '../packages/three/addons/particles/index.mjs';

test( 'particles1: GpuParticleSolver bitmask flags, custom HLSL hooks, mesh surface upload, and lifecycle', async () => {

	const customEmit = 'vel.y += 1.25f; // custom emit hook';
	const customSim = 'vel.x += sin(elapsed) * dt; // custom sim hook';
	assert.match( buildParticleEmitHlsl( customEmit ), /custom emit hook/ );
	assert.match( buildParticleSimulateHlsl( customSim ), /custom sim hook/ );

	const solver = new GpuParticleSolver( {
		preset: ParticlePreset.SPARK_SHOWER,
		maxParticles: 8192,
		depthCollisionEnabled: true,
		groundPlaneEnabled: true,
		vortexStrength: 2.5,
		attractorStrength: 1.2,
		customEmitHlsl: customEmit,
		customSimulateHlsl: customSim,
	} );

	const flags = solver.computeForceFlags();
	assert.ok( ( flags & ParticleForceFlags.GRAVITY ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.DRAG ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.CURL_NOISE ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.VORTEX ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.ATTRACTOR ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.DEPTH_COLLISION ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.GROUND_PLANE ) !== 0 );

	solver.setMeshSurfaceGeometry( new BoxGeometry( 1, 1, 1 ) );
	assert.equal( solver._meshSurface.triCount, 12 );

	solver.burst( 500 );
	solver.setEmitter( { shape: ParticleEmitterShape.CONE, emitRate: 1200 } );
	assert.equal( solver.shape, ParticleEmitterShape.CONE );
	assert.equal( solver.emitRate, 1200 );

	const device = requestNativeDevice();
	await solver.compile( device );
	assert.equal( solver.compiled, true );
	assert.equal( solver.step( {}, 1 / 60 ), false );
	solver.reset();
	solver.dispose();
	assert.equal( solver.compiled, false );

} );

test( 'particles1: GpuParticlePass multi-source registration, hot-swap, non-ownership disposal, and halfRes toggle', async () => {

	const device = requestNativeDevice();
	const s1 = new GpuParticleSolver( { maxParticles: 4096, preset: ParticlePreset.CAMPFIRE_SMOKE } );
	const s2 = new GpuParticleSolver( { maxParticles: 4096, preset: ParticlePreset.CAMPFIRE_EMBERS } );
	const userLut = createParticleCurveLut();
	let userLutDisposed = false;
	userLut.dispose = () => {

		userLutDisposed = true;

	};

	const pass = new GpuParticlePass( { maxTotalParticles: 16384, enableSort: true, halfResolution: false } );
	const e1 = pass.addSource( s1, {
		lightingMode: ParticleLightingMode.SIX_WAY_LIGHTMAP,
		useDefaultSixWay: true,
		curveLutTexture: userLut,
	} );
	const e2 = pass.addSource( s2, { additiveWeight: 0.96, emissiveScale: 5.0 } );
	assert.equal( pass.sources.length, 2 );
	assert.equal( e1.lightingMode, ParticleLightingMode.SIX_WAY_LIGHTMAP );
	assert.equal( e2.additiveWeight, 0.96 );

	// Runtime toggle with zero recompilation
	pass.halfResolution = true;
	pass.enableSort = false;
	assert.equal( pass.halfResolution, true );
	assert.equal( pass.enableSort, false );

	await pass.compile( device );
	assert.equal( pass.compiled, true );
	assert.equal( s1.compiled, true );
	assert.equal( s2.compiled, true );

	pass.dispose();
	assert.equal( userLutDisposed, false, 'GpuParticlePass must NEVER dispose user-owned textures' );
	assert.equal( pass.removeSource( s1 ), true );
	assert.equal( pass.sources.length, 1 );
	s1.dispose();
	s2.dispose();

} );

test( 'particles1: GpuRibbonTrail & GpuRibbonPass support anchor-driven & particle-linked modes safely', async () => {

	const device = requestNativeDevice();
	const solver = new GpuParticleSolver( { maxParticles: 2048 } );
	const linkedRibbon = new GpuRibbonTrail( { maxRibbons: 64, segmentsPerRibbon: 16, particleSolver: solver, particleStride: 2 } );
	const anchorRibbon = new GpuRibbonTrail( { maxRibbons: 8, segmentsPerRibbon: 24 } );
	anchorRibbon.setAnchors( [
		{ position: [ 1, 2, 3 ], width: 0.08, color: [ 0.2, 0.8, 1.0 ] },
		{ position: [ - 1, 2, 0 ], active: true },
	] );
	assert.equal( anchorRibbon._anchorsDirty, true );
	assert.equal( anchorRibbon._anchorF32[ 0 ], 1 );
	assert.ok( Math.abs( anchorRibbon._anchorF32[ 3 ] - 0.08 ) < 1e-6 );

	const ribbonPass = new GpuRibbonPass( { trails: [ linkedRibbon ] } );
	ribbonPass.addTrail( anchorRibbon );
	assert.equal( ribbonPass.trails.length, 2 );

	await ribbonPass.compile( device );
	assert.equal( ribbonPass.compiled, true );
	assert.equal( linkedRibbon.compiled, true );
	assert.equal( anchorRibbon.compiled, true );

	assert.equal( ribbonPass.removeTrail( anchorRibbon ), true );
	assert.equal( ribbonPass.trails.length, 1 );

	ribbonPass.dispose();
	linkedRibbon.dispose();
	anchorRibbon.dispose();
	solver.dispose();

} );
