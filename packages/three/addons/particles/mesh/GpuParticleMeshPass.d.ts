import type { BinaryCommandEncoder, NativeGpuDevice, TextureResource } from '@casimir-gpu/gpu';
import type { BufferGeometry, NativeRenderer, Texture } from '../../../index.d.ts';
import type { GpuParticleSolver } from '../solver/GpuParticleSolver.js';

export interface MeshParticleSourceOptions {
	enabled?: boolean;
	albedoTexture?: Texture | TextureResource | null;
	baseColor?: readonly [ number, number, number ];
	emissiveColor?: readonly [ number, number, number ];
	emissiveCooling?: number;
	roughness?: number;
	metalness?: number;
	meshScale?: number;
	alignToVelocity?: boolean;
	maxInstances?: number;
}

export interface MeshParticleSourceEntry extends Required<Omit<MeshParticleSourceOptions, 'baseColor' | 'emissiveColor'>> {
	solver: GpuParticleSolver;
	geometry: BufferGeometry;
	baseColor: number[];
	emissiveColor: number[];
}

export interface GpuParticleMeshPassOptions {
	id?: string;
	name?: string;
	enabled?: boolean;
	dependencies?: string[];
	stepSolvers?: boolean;
	sources?: Array<MeshParticleSourceOptions & { solver: GpuParticleSolver; geometry: BufferGeometry }>;
}

export declare class GpuParticleMeshPass {
	type: string;
	id: string;
	name: string;
	enabled: boolean;
	isRenderPass: boolean;
	needsGBuffer: boolean;
	needsDepthOnly: boolean;
	readonly isRayTracingPass: boolean;
	dependencies: string[];
	stepSolvers: boolean;
	sources: MeshParticleSourceEntry[];
	device: NativeGpuDevice | null;
	renderer: NativeRenderer | null;
	compiled: boolean;
	constructor( options?: GpuParticleMeshPassOptions );
	addSource( solver: GpuParticleSolver, geometry: BufferGeometry, options?: MeshParticleSourceOptions ): MeshParticleSourceEntry;
	removeSource( target: unknown ): boolean;
	attach( renderer: NativeRenderer, options?: { before?: string; dependencies?: string[] } ): this;
	compile( device: NativeGpuDevice, renderer?: NativeRenderer | null ): Promise<this>;
	record( encoder: BinaryCommandEncoder, context?: Record<string, unknown> ): this;
	dispose(): void;
}
