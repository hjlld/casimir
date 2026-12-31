import type { BinaryCommandEncoder } from '@casimir-gpu/gpu';
import type { GpuParticleSolver, ParticleStepContext } from './GpuParticleSolver.js';

/** Records one GPU-driven particle emit and fused simulate step for a GpuParticleSolver. */
export declare function recordParticleSolverStep(
	solver: GpuParticleSolver,
	encoder: BinaryCommandEncoder,
	dt?: number,
	stepCtx?: ParticleStepContext,
): boolean;
