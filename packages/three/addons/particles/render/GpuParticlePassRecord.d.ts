import type { BinaryCommandEncoder } from '@casimir-gpu/gpu';
import type { GpuParticlePass } from './GpuParticlePass.js';

/** Records per-frame GPU particle simulation, sorting, and indirect billboard rendering for a GpuParticlePass. */
export declare function recordParticlePass(
	pass: GpuParticlePass,
	encoder: BinaryCommandEncoder,
	context?: Record<string, unknown>,
): GpuParticlePass;
