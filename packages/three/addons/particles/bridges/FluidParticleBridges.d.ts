import type { OceanFftSolver } from '../../fluid/ocean/OceanFftSolver.js';
import type { LocalWaveSolver } from '../../fluid/ocean/LocalWaveSolver.js';
import type { PbfLiquidSolver } from '../../fluid/liquid/PbfLiquidSolver.js';
import type { SparseGasSolver } from '../../fluid/gas/SparseGasSolver.js';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';
import type { ExternalParticleSource } from '../render/GpuParticlePass.js';

export interface OceanSprayBridgeOptions {
	localWaveSolver?: LocalWaveSolver | null;
	seaLevel?: number;
	foamThreshold?: number;
	sprayBoost?: number;
	windTransfer?: number;
	updraft?: number;
	syncWind?: boolean;
	setShape?: boolean;
}

export interface SparseGasEmberBridgeOptions {
	temperatureThreshold?: number;
	coupleRate?: number;
	heatGlow?: boolean;
	setShape?: boolean;
}

export interface PbfSplashBridgeOptions {
	speedThreshold?: number;
	maxNeighbors?: number;
	setShape?: boolean;
}

export declare function bindOceanSprayEmitter(
	particleSolver: GpuParticleSolver,
	oceanFftSolver: OceanFftSolver,
	options?: OceanSprayBridgeOptions,
): GpuParticleSolver;

export declare function bindSparseGasEmbers(
	particleSolver: GpuParticleSolver,
	sparseGasSolver: SparseGasSolver,
	options?: SparseGasEmberBridgeOptions,
): GpuParticleSolver;

export declare function bindPbfSplashEmitter(
	particleSolver: GpuParticleSolver,
	pbfLiquidSolver: PbfLiquidSolver,
	options?: PbfSplashBridgeOptions,
): GpuParticleSolver;

export declare function createPbfWhitewaterParticleSource(
	pbfLiquidSolver: PbfLiquidSolver,
): ExternalParticleSource;

export declare function bindJoltParticleColliders(
	particleSolver: GpuParticleSolver,
	packedColliders: { data: Float32Array; count: number } | null,
): GpuParticleSolver;
