import { ParticleEmitterShape, ParticleSourceKind } from '../common/ParticleConstants.mjs';
import { GpuImportanceEmitterMap } from '../emitters/GpuImportanceEmitterMap.mjs';

/**
 * Pure, zero-coupling bridge helpers wiring `@casimir-gpu/three/addons/fluid` solvers,
 * `GpuImportanceEmitterMap`, `GpuParticleEventBus`, and `packJoltRigidBodyColliders`
 * into `GpuParticleSolver` / `GpuParticlePass` / `GpuMicroDropletPass` via raw GPU handles.
 */

/**
 * Connects an `OceanFftSolver` (and optional `LocalWaveSolver`) to a `GpuParticleSolver`
 * so sunlit sea spray spawns directly from breaking Jacobian foam crests and wakes.
 * Call once after solvers compile, or per-frame if seaLevel / wind / local wake center moves.
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} particleSolver - Target particle solver.
 * @param {import('../../fluid/ocean/OceanFftSolver.d.ts').OceanFftSolver} oceanFftSolver - Source ocean FFT solver.
 * @param {import('./FluidParticleBridges.d.ts').OceanSprayBridgeOptions} [options={}] - Thresholds and optional local wake solver.
 * @returns {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} The updated particle solver.
 */
export function bindOceanSprayEmitter( particleSolver, oceanFftSolver, options = {} ) {

	if ( ! particleSolver || ! oceanFftSolver ) return particleSolver;
	const localWave = options.localWaveSolver || null;
	if ( options.setShape !== false ) particleSolver.shape = ParticleEmitterShape.OCEAN_FOAM;
	const windDir = Number( oceanFftSolver.windDirection ?? 0.45 );
	const windSpd = Number( oceanFftSolver.windSpeed ?? 12.0 ) * Number( options.windTransfer ?? 0.22 );
	if ( options.syncWind !== false ) {

		particleSolver.wind = [ Math.cos( windDir ) * windSpd, Number( options.updraft ?? 0.35 ), Math.sin( windDir ) * windSpd ];

	}

	particleSolver.setOceanField( {
		displacementTexture: oceanFftSolver.displacementTexture,
		gradientFoamTexture: oceanFftSolver.gradientFoamTexture,
		cascadeScales: oceanFftSolver.cascadeScales,
		seaLevel: Number( options.seaLevel ?? 0.0 ),
		foamThreshold: Number( options.foamThreshold ?? 0.22 ),
		sprayBoost: Number( options.sprayBoost ?? 1.0 ),
		localWaveTexture: localWave?.stateTexture || null,
		localCenterX: localWave?.centerX ?? 0,
		localCenterZ: localWave?.centerZ ?? 0,
		localDomainSize: localWave?.domainSize ?? 0,
	} );
	return particleSolver;

}

/**
 * Creates a GPU-accelerated `GpuImportanceEmitterMap` bound to an `OceanFftSolver`
 * (plus optional `LocalWaveSolver` and seawall/hull impact AABBs) so sea spray only spawns
 * on true breaking wave crests and seawall impacts — never drifting over calm water.
 * @param {import('../../fluid/ocean/OceanFftSolver.d.ts').OceanFftSolver} oceanFftSolver - Source ocean FFT solver.
 * @param {import('./FluidParticleBridges.d.ts').OceanImportanceEmitterOptions} [options={}] - Domain, threshold, and impact AABB options.
 * @returns {GpuImportanceEmitterMap} Configured importance emitter map (caller owns and compiles/disposes).
 */
export function createOceanImportanceEmitter( oceanFftSolver, options = {} ) {

	const map = new GpuImportanceEmitterMap( options );
	if ( oceanFftSolver ) {

		const localWave = options.localWaveSolver || null;
		const windDir = Number( oceanFftSolver.windDirection ?? 0.45 );
		const windSpd = Number( oceanFftSolver.windSpeed ?? 12.0 ) * Number( options.windTransfer ?? 0.22 );
		if ( ! Array.isArray( options.wind ) ) {

			map.wind = [ Math.cos( windDir ) * windSpd, Number( options.updraft ?? 0.35 ), Math.sin( windDir ) * windSpd ];

		}

		map.setOceanField( {
			displacementTexture: oceanFftSolver.displacementTexture,
			gradientFoamTexture: oceanFftSolver.gradientFoamTexture,
			cascadeScales: oceanFftSolver.cascadeScales,
			localWaveTexture: localWave?.stateTexture || null,
			localCenterX: localWave?.centerX ?? 0,
			localCenterZ: localWave?.centerZ ?? 0,
			localDomainSize: localWave?.domainSize ?? 0,
			seaLevel: Number( options.seaLevel ?? 0.0 ),
			foamThreshold: Number( options.foamThreshold ?? 0.42 ),
			sprayBoost: Number( options.sprayBoost ?? 1.0 ),
		} );

	}

	if ( Array.isArray( options.impactBoxes ) ) {

		map.setImpactBoxes( options.impactBoxes );

	}

	return map;

}

/**
 * Binds a `GpuImportanceEmitterMap` to a `GpuParticleSolver` (optionally switching shape to `IMPORTANCE_MAP`).
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} particleSolver - Target particle solver.
 * @param {GpuImportanceEmitterMap | null} importanceMap - Importance emitter map.
 * @param {import('./FluidParticleBridges.d.ts').ImportanceEmitterBindOptions} [options={}] - Binding options.
 * @returns {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} The updated particle solver.
 */
export function bindImportanceEmitter( particleSolver, importanceMap, options = {} ) {

	if ( ! particleSolver ) return particleSolver;
	particleSolver.setImportanceEmitterMap( importanceMap, options );
	return particleSolver;

}

/**
 * Connects a parent `GpuParticleSolver` to a child `GpuParticleSolver` through a shared
 * `GpuParticleEventBus` for zero-CPU-readback, same-frame GPU sub-emitters (impact sparks,
 * secondary splash droplets, death bursts, or trail emissions).
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} parentSolver - Event-producing solver.
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} childSolver - Event-consuming solver.
 * @param {import('../events/GpuParticleEventBus.d.ts').GpuParticleEventBus} eventBus - Shared GPU event bus.
 * @param {import('./FluidParticleBridges.d.ts').ParticleEventBusBridgeOptions} [options={}] - Trigger & multiplier options.
 * @returns {import('../events/GpuParticleEventBus.d.ts').GpuParticleEventBus} The wired event bus.
 */
export function bindParticleEventBus( parentSolver, childSolver, eventBus, options = {} ) {

	if ( ! eventBus ) return eventBus;
	if ( parentSolver ) {

		parentSolver.setEmitEventBus( eventBus, {
			collision: options.onCollision !== false && options.onDeath !== true && options.onLocation !== true ? true : options.onCollision === true,
			death: options.onDeath === true,
			location: options.onLocation === true,
			minSpeed: options.minSpeed,
			locationDivisor: options.locationDivisor,
		} );

	}

	if ( childSolver ) {

		childSolver.setConsumeEventBus( eventBus, {
			setShape: options.setShape !== false,
			spawnMultiplier: options.spawnMultiplier,
			velocityInherit: options.velocityInherit,
		} );

	}

	return eventBus;

}

/**
 * Connects a `SparseGasSolver` brick atlas to a `GpuParticleSolver` for heat-driven ember emission
 * and 3D turbulent fire-plume velocity advection.
 * Call per-frame (zero allocation) so ping-pong density/velocity handles always stay current.
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} particleSolver - Target particle solver.
 * @param {import('../../fluid/gas/SparseGasSolver.d.ts').SparseGasSolver} sparseGasSolver - Source sparse gas solver.
 * @param {import('./FluidParticleBridges.d.ts').SparseGasEmberBridgeOptions} [options={}] - Coupling & threshold options.
 * @returns {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} The updated particle solver.
 */
export function bindSparseGasEmbers( particleSolver, sparseGasSolver, options = {} ) {

	if ( ! particleSolver || ! sparseGasSolver ) return particleSolver;
	if ( options.setShape !== false ) particleSolver.shape = ParticleEmitterShape.SPARSE_GAS_HEAT;
	particleSolver.setSparseGasField( {
		densityTexture3D: sparseGasSolver.densityTexture3D,
		velocityTexture3D: sparseGasSolver.velocityTexture3D,
		indirectionBuffer: sparseGasSolver.indirectionBuffer,
		activeBricksBuffer: sparseGasSolver.activeBricksBuffer,
		brickCounterBuffer: sparseGasSolver.brickCounterBuffer || sparseGasSolver._buffers?.brickCounter || null,
		origin: sparseGasSolver.origin,
		voxelSize: sparseGasSolver.voxelSize,
		atlasBricks: sparseGasSolver.atlasBricks,
		atlasTexelDims: sparseGasSolver.atlasTexelDims,
		temperatureThreshold: Number( options.temperatureThreshold ?? 0.22 ),
		coupleRate: Number( options.coupleRate ?? 4.8 ),
		heatGlow: options.heatGlow !== false,
	} );
	return particleSolver;

}

/**
 * Connects a `PbfLiquidSolver` particle pool to a `GpuParticleSolver` for `PBF_SPLASH` secondary mist emission.
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} particleSolver - Target particle solver.
 * @param {import('../../fluid/liquid/PbfLiquidSolver.d.ts').PbfLiquidSolver} pbfLiquidSolver - Source PBF liquid solver.
 * @param {import('./FluidParticleBridges.d.ts').PbfSplashBridgeOptions} [options={}] - Splash thresholds.
 * @returns {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} The updated particle solver.
 */
export function bindPbfSplashEmitter( particleSolver, pbfLiquidSolver, options = {} ) {

	if ( ! particleSolver || ! pbfLiquidSolver ) return particleSolver;
	if ( options.setShape !== false ) particleSolver.shape = ParticleEmitterShape.PBF_SPLASH;
	particleSolver.setPbfLiquidField( {
		positionsBuffer: pbfLiquidSolver.positionsBuffer,
		velocitiesBuffer: pbfLiquidSolver.velocitiesBuffer,
		particleCount: pbfLiquidSolver.particleCount,
		speedThreshold: Number( options.speedThreshold ?? 1.4 ),
		maxNeighbors: Number( options.maxNeighbors ?? 20 ),
	} );
	return particleSolver;

}

/**
 * Creates a zero-copy external particle source descriptor consuming `PbfLiquidSolver.whitewaterBuffer`
 * directly inside `GpuParticlePass` or full-resolution `GpuMicroDropletPass`.
 * @param {import('../../fluid/liquid/PbfLiquidSolver.d.ts').PbfLiquidSolver} pbfLiquidSolver - Source PBF solver.
 * @returns {import('../render/GpuParticlePass.d.ts').ExternalParticleSource} Pass-compatible source adapter.
 */
export function createPbfWhitewaterParticleSource( pbfLiquidSolver ) {

	return {
		kind: ParticleSourceKind.PBF_WHITEWATER_32B,
		getBuffer: () => pbfLiquidSolver?.whitewaterBuffer || null,
		getCount: () => Math.max( 0, Math.trunc( Number( pbfLiquidSolver?.maxWhitewater ?? 0 ) ) ),
	};

}

/**
 * Forwards packed primitive SDF colliders (from `packJoltRigidBodyColliders(physicsWorld)`)
 * directly into `GpuParticleSolver` (including linear velocity & restitution for moving-body momentum transfer).
 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} particleSolver - Target particle solver.
 * @param {import('./FluidParticleBridges.d.ts').PackedJoltColliders | null} packedColliders - Packed Jolt rigid-body SDF result.
 * @returns {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver} The updated particle solver.
 */
export function bindJoltParticleColliders( particleSolver, packedColliders ) {

	if ( ! particleSolver ) return particleSolver;
	if ( ! packedColliders || ! packedColliders.data || ! packedColliders.count ) {

		particleSolver.setJoltColliders( null, 0 );
		return particleSolver;

	}

	particleSolver.setJoltColliders( packedColliders.data, packedColliders.count );
	return particleSolver;

}
