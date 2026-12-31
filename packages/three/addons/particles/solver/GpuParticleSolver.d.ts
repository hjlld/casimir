import type { BinaryCommandEncoder, BufferResource, NativeGpuDevice, TextureResource, TlasResource } from '@casimir-gpu/gpu';
import type { BufferGeometry, NativeRenderer } from '../../../index.d.ts';
import type { ParticlePresetConfig } from '../common/ParticleConstants.js';
import type { GpuImportanceEmitterMap } from '../emitters/GpuImportanceEmitterMap.js';
import type { GpuParticleEventBus } from '../events/GpuParticleEventBus.js';

export interface OceanFieldBinding {
	displacementTexture: TextureResource | null;
	gradientFoamTexture: TextureResource | null;
	cascadeScales?: readonly [ number, number, number, number ];
	seaLevel?: number;
	foamThreshold?: number;
	sprayBoost?: number;
	localWaveTexture?: TextureResource | null;
	localCenterX?: number;
	localCenterZ?: number;
	localDomainSize?: number;
}

export interface SparseGasFieldBinding {
	densityTexture3D: TextureResource | null;
	velocityTexture3D: TextureResource | null;
	indirectionBuffer: BufferResource | null;
	activeBricksBuffer?: BufferResource | null;
	brickCounterBuffer?: BufferResource | null;
	origin?: readonly [ number, number, number ];
	voxelSize?: number;
	atlasBricks?: readonly [ number, number, number ];
	atlasTexelDims?: readonly [ number, number, number ];
	temperatureThreshold?: number;
	coupleRate?: number;
	heatGlow?: boolean;
}

export interface PbfFieldBinding {
	positionsBuffer: BufferResource | null;
	velocitiesBuffer: BufferResource | null;
	particleCount: number;
	speedThreshold?: number;
	maxNeighbors?: number;
}

export interface DenseVelocityFieldBinding {
	texture3D: TextureResource | null;
	boundsMin?: readonly [ number, number, number ];
	boundsMax?: readonly [ number, number, number ];
	coupleRate?: number;
}

export interface ParticleStepContext {
	viewProj?: Float32Array | number[];
	invViewProj?: Float32Array | number[];
	viewMatrix?: Float32Array | number[];
	sceneDepth?: TextureResource | null;
	gBufferNormal?: TextureResource | null;
	tlas?: TlasResource | null;
	width?: number;
	height?: number;
	reversedZ?: boolean;
}

export interface GpuParticleSolverOptions {
	preset?: ParticlePresetConfig | null;
	maxParticles?: number;
	shape?: number;
	emitRate?: number;
	emitterPosition?: readonly [ number, number, number ];
	subFrameInterpolation?: boolean;
	emitterRadius?: number;
	emitterExtents?: readonly [ number, number, number ];
	emitterDirection?: readonly [ number, number, number ];
	coneAngle?: number;
	speedMin?: number;
	speedMax?: number;
	velocitySpread?: number;
	lifeMin?: number;
	lifeMax?: number;
	sizeMin?: number;
	sizeMax?: number;
	rotationMin?: number;
	rotationMax?: number;
	angularVelocityMax?: number;
	colorStart?: readonly [ number, number, number ];
	colorEnd?: readonly [ number, number, number ];
	opacityBase?: number;
	gravity?: readonly [ number, number, number ];
	drag?: number;
	dragVariation?: number;
	wind?: readonly [ number, number, number ];
	curlStrength?: number;
	curlFrequency?: number;
	curlScrollSpeed?: number;
	vortexStrength?: number;
	vortexAxis?: readonly [ number, number, number ];
	attractorStrength?: number;
	attractorPosition?: readonly [ number, number, number ];
	groundPlaneEnabled?: boolean;
	groundY?: number;
	depthCollisionEnabled?: boolean;
	joltCollisionEnabled?: boolean;
	rayQueryCollisionEnabled?: boolean;
	killOnCollision?: boolean;
	restitution?: number;
	collisionFriction?: number;
	collisionThickness?: number;
	maxColliders?: number;
	enableAuxAttributes?: boolean;
	emitCollisionEvents?: boolean;
	emitDeathEvents?: boolean;
	emitLocationEvents?: boolean;
	eventMinSpeed?: number;
	eventLocationDivisor?: number;
	eventSpawnMultiplier?: number;
	eventVelocityInherit?: number;
	emitEventBus?: GpuParticleEventBus | null;
	consumeEventBus?: GpuParticleEventBus | null;
	importanceEmitterMap?: GpuImportanceEmitterMap | null;
	customEmitHlsl?: string;
	customSimulateHlsl?: string;
	enabled?: boolean;
}

export declare class GpuParticleSolver {
	maxParticles: number;
	shape: number;
	emitRate: number;
	emitterPosition: number[];
	subFrameInterpolation: boolean;
	emitterRadius: number;
	emitterExtents: number[];
	emitterDirection: number[];
	coneAngle: number;
	speedMin: number;
	speedMax: number;
	velocitySpread: number;
	lifeMin: number;
	lifeMax: number;
	sizeMin: number;
	sizeMax: number;
	rotationMin: number;
	rotationMax: number;
	angularVelocityMax: number;
	colorStart: number[];
	colorEnd: number[];
	opacityBase: number;
	gravity: number[];
	drag: number;
	dragVariation: number;
	wind: number[];
	curlStrength: number;
	curlFrequency: number;
	curlScrollSpeed: number;
	vortexStrength: number;
	vortexAxis: number[];
	attractorStrength: number;
	attractorPosition: number[];
	groundPlaneEnabled: boolean;
	groundY: number;
	depthCollisionEnabled: boolean;
	joltCollisionEnabled: boolean;
	rayQueryCollisionEnabled: boolean;
	killOnCollision: boolean;
	restitution: number;
	collisionFriction: number;
	collisionThickness: number;
	maxColliders: number;
	enableAuxAttributes: boolean;
	emitCollisionEvents: boolean;
	emitDeathEvents: boolean;
	emitLocationEvents: boolean;
	eventMinSpeed: number;
	eventLocationDivisor: number;
	eventSpawnMultiplier: number;
	eventVelocityInherit: number;
	emitEventBus: GpuParticleEventBus | null;
	consumeEventBus: GpuParticleEventBus | null;
	importanceEmitterMap: GpuImportanceEmitterMap | null;
	customEmitHlsl: string;
	customSimulateHlsl: string;
	enabled: boolean;
	paused: boolean;
	device: NativeGpuDevice | null;
	compiled: boolean;
	elapsedTime: number;
	readonly particleBuffer: BufferResource | null;
	readonly auxBuffer: BufferResource | null;
	readonly aliveListBuffer: BufferResource | null;
	readonly deadListBuffer: BufferResource | null;
	readonly counterBuffer: BufferResource | null;
	readonly indirectArgsBuffer: BufferResource | null;
	constructor( options?: GpuParticleSolverOptions );
	burst( count: number ): this;
	reset(): this;
	setEmitter( params?: Partial<GpuParticleSolverOptions> ): this;
	setJoltColliders( packedData: Float32Array | null, count: number ): this;
	setOceanField( binding: OceanFieldBinding | null ): this;
	setSparseGasField( binding: SparseGasFieldBinding | null ): this;
	setPbfLiquidField( binding: PbfFieldBinding | null ): this;
	setDenseVelocityField( binding: DenseVelocityFieldBinding | null ): this;
	setImportanceEmitterMap( map: GpuImportanceEmitterMap | null ): this;
	setEmitEventBus( bus: GpuParticleEventBus | null, options?: { collision?: boolean; death?: boolean; location?: boolean; minSpeed?: number; locationDivisor?: number } ): this;
	setConsumeEventBus( bus: GpuParticleEventBus | null, options?: { spawnMultiplier?: number; velocityInherit?: number } ): this;
	setMeshSurfaceGeometry( geometry: BufferGeometry | null ): this;
	computeForceFlags(): number;
	compile( device: NativeGpuDevice ): Promise<this>;
	step( encoder: BinaryCommandEncoder, dt?: number, stepCtx?: ParticleStepContext ): boolean;
	dispose( renderer?: NativeRenderer | null ): void;
}
