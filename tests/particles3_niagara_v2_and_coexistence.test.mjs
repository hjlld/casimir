import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, NativeRenderer } from '../packages/three/index.mjs';
import { VirtualGeometryPass } from '../packages/three/addons/virtual-geometry/index.mjs';
import {
	GasRaymarchPass,
	OceanFftSolver,
	OceanSurfacePass,
	PbfLiquidSolver,
	SparseGasSolver,
	SsfrLiquidPass,
} from '../packages/three/addons/fluid/index.mjs';
import {
	GPU_PARTICLE_AUX_STRIDE_BYTES,
	GpuMicroDropletPass,
	GpuParticleEventBus,
	GpuParticleMeshPass,
	GpuParticlePass,
	GpuParticleSolver,
	GpuRibbonPass,
	GpuRibbonTrail,
	ParticleEmitterShape,
	ParticleForceFlags,
	ParticleLightingMode,
	ParticlePreset,
	bindImportanceEmitter,
	bindParticleEventBus,
	createOceanImportanceEmitter,
	createPbfWhitewaterParticleSource,
	generateProceduralSixWaySmokeFlipbookBytes,
	generateProceduralSplashFlipbookBytes,
} from '../packages/three/addons/particles/index.mjs';

test( 'V2 procedural 4x4 Splash & Six-Way Smoke flipbooks produce valid non-empty RGBA8 sheets', () => {

	const splash = generateProceduralSplashFlipbookBytes( 4, 64 );
	assert.equal( splash.width, 256 );
	assert.equal( splash.height, 256 );
	assert.equal( splash.cols, 4 );
	assert.equal( splash.rows, 4 );
	assert.equal( splash.data.byteLength, 256 * 256 * 4 );
	let nonZeroSplash = 0;
	for ( let i = 0; i < splash.data.length; i += 4 ) {

		if ( splash.data[ i ] > 20 ) nonZeroSplash ++;

	}

	assert.ok( nonZeroSplash > 1000, 'Splash flipbook should contain bright alpha filaments' );

	const sixWay = generateProceduralSixWaySmokeFlipbookBytes( 4, 64 );
	assert.equal( sixWay.width, 256 );
	assert.equal( sixWay.height, 256 );
	assert.equal( sixWay.positive.byteLength, 256 * 256 * 4 );
	assert.equal( sixWay.negative.byteLength, 256 * 256 * 4 );

} );

test( 'GpuParticleEventBus, GpuImportanceEmitterMap, and GpuParticleSolver V2 flags & bridges', async () => {

	const mockDevice = { isNative: false };
	const bus = new GpuParticleEventBus( { maxEvents: 1024 } );
	await bus.compile( mockDevice );
	assert.equal( bus.compiled, true );
	assert.equal( bus.maxEvents, 1024 );

	const oceanSolver = new OceanFftSolver( { resolution: 64 } );
	const impMap = createOceanImportanceEmitter( oceanSolver, {
		gridResolution: 32,
		impactBoxes: [[ - 5, - 3, 5, 3 ]],
	} );
	await impMap.compile( mockDevice );
	assert.equal( impMap.compiled, true );
	assert.equal( impMap.gridResolution, 32 );
	assert.equal( impMap.impactBoxes.length, 1 );

	const parent = new GpuParticleSolver( {
		preset: ParticlePreset.SPARK_SHOWER,
		maxParticles: 4096,
		rayQueryCollisionEnabled: true,
	} );
	const child = new GpuParticleSolver( {
		preset: ParticlePreset.LIQUID_DROPLETS,
		maxParticles: 2048,
	} );

	bindImportanceEmitter( parent, impMap );
	assert.equal( parent.shape, ParticleEmitterShape.IMPORTANCE_MAP );
	assert.equal( parent.importanceEmitterMap, impMap );

	bindParticleEventBus( parent, child, bus, { onCollision: true, spawnMultiplier: 4, minSpeed: 2.0 } );
	assert.equal( parent.emitEventBus, bus );
	assert.equal( parent.emitCollisionEvents, true );
	assert.equal( child.consumeEventBus, bus );
	assert.equal( child.shape, ParticleEmitterShape.EVENT_BUS );
	assert.equal( child.eventSpawnMultiplier, 4 );

	const flags = parent.computeForceFlags();
	assert.ok( ( flags & ParticleForceFlags.RAYQUERY_COLLISION ) !== 0 );
	assert.ok( ( flags & ParticleForceFlags.SUBFRAME_INTERPOLATION ) !== 0 );
	// Simulate native handle on event bus to verify EMIT_COLLISION_EVENTS gating
	bus._eventsBuf = { handle: 1 };
	const nativeFlags = parent.computeForceFlags();
	assert.ok( ( nativeFlags & ParticleForceFlags.EMIT_COLLISION_EVENTS ) !== 0 );
	bus._eventsBuf = null;
	assert.equal( GPU_PARTICLE_AUX_STRIDE_BYTES, 32 );

	parent.dispose();
	child.dispose();
	impMap.dispose();
	bus.dispose();

} );

test( 'Dynamic isRayTracingPass defaults to false and preserves needsDepthOnly across all V2 particle passes', () => {

	const solver = new GpuParticleSolver( { maxParticles: 1024 } );
	const particlePass = new GpuParticlePass();
	const entry = particlePass.addSource( solver, { lightingMode: ParticleLightingMode.WATER_MIE } );

	assert.equal( particlePass.needsGBuffer, true );
	assert.equal( particlePass.needsDepthOnly, true );
	assert.equal( particlePass.isRayTracingPass, false, 'Default GpuParticlePass must NOT force TLAS/full G-Buffer' );

	entry.useRayQuerySunShadow = true;
	assert.equal( particlePass.isRayTracingPass, true );
	entry.useRayQuerySunShadow = false;
	assert.equal( particlePass.isRayTracingPass, false );

	solver.rayQueryCollisionEnabled = true;
	assert.equal( particlePass.isRayTracingPass, true );
	solver.rayQueryCollisionEnabled = false;
	assert.equal( particlePass.isRayTracingPass, false );

	const dropletPass = new GpuMicroDropletPass();
	dropletPass.addSource( solver, { mode: 'water' } );
	assert.equal( dropletPass.needsGBuffer, true );
	assert.equal( dropletPass.needsDepthOnly, true );
	assert.equal( dropletPass.isRayTracingPass, false );
	dropletPass.enableRayQueryShadows = true;
	assert.equal( dropletPass.isRayTracingPass, true );

	const meshPass = new GpuParticleMeshPass();
	const geo = new BoxGeometry( 0.2, 0.2, 0.2 );
	meshPass.addSource( solver, geo, { roughness: 0.4, metalness: 0.6 } );
	assert.equal( meshPass.needsGBuffer, true );
	assert.equal( meshPass.needsDepthOnly, true );
	assert.equal( meshPass.isRayTracingPass, false );
	solver.rayQueryCollisionEnabled = true;
	assert.equal( meshPass.isRayTracingPass, true );

	particlePass.dispose();
	dropletPass.dispose();
	meshPass.dispose();
	solver.dispose();

} );

test( 'Full RenderGraph coexistence: VG + Ocean + PBF Liquid + Sparse Gas + V2 Particle/MicroDroplet/Mesh/Ribbon passes', () => {

	const renderer = new NativeRenderer( { canvas: { width: 640, height: 360, style: {} } } );

	const vgPass = new VirtualGeometryPass();
	renderer.renderGraph.insertPassBefore( 'OpaqueForwardPass', { id: vgPass.id || 'VirtualGeometryPass', name: 'VirtualGeometryPass', pass: vgPass } );

	const fftSolver = new OceanFftSolver( { resolution: 64 } );
	const oceanPass = new OceanSurfacePass( { fftSolver, enableDxrReflections: false } );
	oceanPass.attach( renderer, { before: 'TransparentForwardPass' } );

	const pbfSolver = new PbfLiquidSolver( { maxParticles: 1024 } );
	const liquidPass = new SsfrLiquidPass( { solver: pbfSolver, dependencies: [ oceanPass.id ] } );
	liquidPass.attach( renderer, { before: 'TransparentForwardPass' } );

	const gasSolver = new SparseGasSolver( { atlasBricks: [ 2, 2, 2 ] } );
	const gasPass = new GasRaymarchPass( { solver: gasSolver, dependencies: [ 'TransparentForwardPass' ] } );
	gasPass.attach( renderer, { before: 'CompositePass' } );

	const debrisSolver = new GpuParticleSolver( { maxParticles: 256 } );
	const meshPass = new GpuParticleMeshPass( { dependencies: [ gasPass.id ] } );
	meshPass.addSource( debrisSolver, new BoxGeometry( 0.1, 0.1, 0.1 ) );
	meshPass.attach( renderer, { before: 'CompositePass' } );

	const spraySolver = new GpuParticleSolver( { maxParticles: 1024 } );
	const particlePass = new GpuParticlePass( { halfResolution: true, dependencies: [ meshPass.id ] } );
	particlePass.addSource( spraySolver, { lightingMode: ParticleLightingMode.WATER_MIE } );
	particlePass.attach( renderer, { before: 'CompositePass' } );

	const dropletPass = new GpuMicroDropletPass( { dependencies: [ particlePass.id ] } );
	dropletPass.addSource( createPbfWhitewaterParticleSource( pbfSolver ), { mode: 'water' } );
	dropletPass.attach( renderer, { before: 'CompositePass' } );

	const ribbon = new GpuRibbonTrail( { maxRibbons: 8, segmentsPerRibbon: 16, particleSolver: spraySolver } );
	const ribbonPass = new GpuRibbonPass( { trails: [ ribbon ], dependencies: [ dropletPass.id ] } );
	ribbonPass.attach( renderer, { before: 'CompositePass' } );

	const ordered = renderer.renderGraph._orderedPasses().map( ( p ) => p.id );
	const idxOcean = ordered.indexOf( oceanPass.id );
	const idxLiquid = ordered.indexOf( liquidPass.id );
	const idxGas = ordered.indexOf( gasPass.id );
	const idxMesh = ordered.indexOf( meshPass.id );
	const idxPart = ordered.indexOf( particlePass.id );
	const idxDrop = ordered.indexOf( dropletPass.id );
	const idxRib = ordered.indexOf( ribbonPass.id );
	const idxComp = ordered.indexOf( 'CompositePass' );

	assert.ok( idxOcean >= 0 && idxLiquid > idxOcean );
	assert.ok( idxGas > idxLiquid && idxMesh > idxGas );
	assert.ok( idxPart > idxMesh && idxDrop > idxPart && idxRib > idxDrop );
	assert.ok( idxComp > idxRib, 'All V2 particle passes must execute before CompositePass' );

	// Verify none of these passes accidentally force ray tracing or full G-Buffer when opt-in RT flags are off
	assert.equal( meshPass.isRayTracingPass, false );
	assert.equal( particlePass.isRayTracingPass, false );
	assert.equal( dropletPass.isRayTracingPass, false );
	assert.equal( renderer._needsGBuffer(), true );
	assert.equal( renderer._needsFullGBuffer(), false, 'Default V2 particle passes must preserve depth-only mode' );
	assert.equal( renderer._hasRayTracingPass(), false, 'Default V2 particle passes must not build TLAS when RT flags are off' );

	// Enabling opt-in RT shadows dynamically requests TLAS without forcing 4-RT MRT
	particlePass.enableRayQueryShadows = true;
	assert.equal( renderer._hasRayTracingPass(), true );
	assert.equal( renderer._needsFullGBuffer(), false );
	particlePass.enableRayQueryShadows = false;

	ribbonPass.dispose();
	dropletPass.dispose();
	particlePass.dispose();
	meshPass.dispose();
	spraySolver.dispose();
	debrisSolver.dispose();
	gasPass.dispose();
	liquidPass.dispose();
	oceanPass.dispose();
	vgPass.dispose();
	renderer.dispose();

} );
