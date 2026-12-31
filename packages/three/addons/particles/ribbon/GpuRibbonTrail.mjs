import { BarrierKind, BufferUsage, ResourceState } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';
import { RIBBON_RESET_HLSL, RIBBON_STEP_HLSL } from './GpuRibbonShaders.mjs';

/**
 * Atomic, renderer-agnostic GPU Ribbon Trail solver.
 *
 * Maintains `maxRibbons` GPU ring buffers of `segmentsPerRibbon` nodes (up to 32 segments/ribbon).
 * Supports two input modes:
 * 1. **Particle-Linked**: directly tracks live particles in a `GpuParticleSolver` (auto-resets on respawn).
 * 2. **Anchor-Driven**: reads user-updated world anchor positions (e.g. weapons, buoy wakes, orbiting wisps).
 */
export class GpuRibbonTrail {

	/**
	 * Creates a GpuRibbonTrail.
	 * @param {import('./GpuRibbonTrail.d.ts').GpuRibbonTrailOptions} [options] - Capacity, geometry, and trail decay options.
	 */
	constructor( options = {} ) {

		this.maxRibbons = Math.max( 1, Math.min( 16384, Math.trunc( Number( options.maxRibbons ?? 256 ) ) ) );
		this.segmentsPerRibbon = Math.max( 4, Math.min( 32, Math.trunc( Number( options.segmentsPerRibbon ?? 20 ) ) ) );
		this.baseWidth = Math.max( 0.002, Number( options.baseWidth ?? 0.06 ) );
		this.minSegmentLength = Math.max( 0.005, Number( options.minSegmentLength ?? 0.05 ) );
		this.maxNodeAge = Math.max( 0.05, Number( options.maxNodeAge ?? 0.85 ) );
		this.driftVelocity = Array.isArray( options.driftVelocity ) ? options.driftVelocity.slice( 0, 3 ) : [ 0, 0.25, 0 ];
		this.colorStart = Array.isArray( options.colorStart ) ? options.colorStart.slice( 0, 3 ) : [ 1.0, 0.72, 0.28 ];
		this.colorEnd = Array.isArray( options.colorEnd ) ? options.colorEnd.slice( 0, 3 ) : [ 0.95, 0.18, 0.04 ];
		this.opacity = Number( options.opacity ?? 0.85 );
		this.emissiveScale = Number( options.emissiveScale ?? 3.2 );
		this.additiveWeight = Number( options.additiveWeight ?? 0.85 );
		this.softFadeDistance = Number( options.softFadeDistance ?? 0.15 );
		this.uvScrollSpeed = Number( options.uvScrollSpeed ?? 0.0 );
		this.lit = options.lit === true;
		this.trailTexture = options.trailTexture || null;

		this.particleSolver = options.particleSolver || null;
		this.particleStride = Math.max( 1, Math.trunc( Number( options.particleStride ?? 1 ) ) );
		this.enabled = options.enabled !== false;

		this.device = null;
		this.compiled = false;
		this.elapsedTime = 0;
		this._needsReset = true;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._frameF32 = new Float32Array( 18 * 4 );
		this._anchorF32 = new Float32Array( this.maxRibbons * 8 );
		this._anchorsDirty = false;
		this._disposed = false;

	}

	/**
	 * GPU ring head metadata buffer (`StructuredBuffer<RibbonHead>`).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get headsBuffer() {

		return this._buffers.heads || null;

	}

	/**
	 * GPU ribbon node pool (`StructuredBuffer<RibbonNode>`, 48 bytes/node).
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get nodesBuffer() {

		return this._buffers.nodes || null;

	}

	/**
	 * Frame uniform buffer shared with `GpuRibbonPass`.
	 * @type {import('@casimir-gpu/gpu').BufferResource | null}
	 */
	get frameBuffer() {

		return this._buffers.frameBuf || null;

	}

	/**
	 * Links this ribbon trail to track particles from a `GpuParticleSolver`.
	 * @param {import('../solver/GpuParticleSolver.d.ts').GpuParticleSolver | null} solver - Target particle solver.
	 * @param {number} [stride=1] - Sample every Nth particle slot.
	 * @returns {this}
	 */
	bindParticleSolver( solver, stride = 1 ) {

		this.particleSolver = solver || null;
		this.particleStride = Math.max( 1, Math.trunc( Number( stride ) || 1 ) );
		this._needsReset = true;
		return this;

	}

	/**
	 * Updates world-space anchors for anchor-driven ribbons.
	 * @param {Array<import('./GpuRibbonTrail.d.ts').RibbonAnchorDesc>} anchors - Per-ribbon anchor records.
	 * @returns {this}
	 */
	setAnchors( anchors = [] ) {

		this._anchorF32.fill( 0 );
		const count = Math.min( this.maxRibbons, Array.isArray( anchors ) ? anchors.length : 0 );
		for ( let i = 0; i < count; i ++ ) {

			const a = anchors[ i ];
			if ( ! a ) continue;
			const o = i * 8;
			const p = a.position || [ 0, 0, 0 ];
			const c = a.color || this.colorStart;
			this._anchorF32[ o + 0 ] = Number( p[ 0 ] ) || 0;
			this._anchorF32[ o + 1 ] = Number( p[ 1 ] ) || 0;
			this._anchorF32[ o + 2 ] = Number( p[ 2 ] ) || 0;
			this._anchorF32[ o + 3 ] = Number( a.width ?? this.baseWidth );
			this._anchorF32[ o + 4 ] = Number( c[ 0 ] ) || 1;
			this._anchorF32[ o + 5 ] = Number( c[ 1 ] ) || 1;
			this._anchorF32[ o + 6 ] = Number( c[ 2 ] ) || 1;
			this._anchorF32[ o + 7 ] = a.reset ? - 1 : ( a.active === false ? 0 : 1 );

		}

		this._anchorsDirty = true;
		return this;

	}

	/**
	 * Schedules a full GPU ribbon history reset on the next step.
	 * @returns {this}
	 */
	reset() {

		this._needsReset = true;
		return this;

	}

	/**
	 * Compiles SM 6.6 ribbon compute shaders and allocates GPU ring buffers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @returns {Promise<this>}
	 */
	async compile( device ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		this._disposed = false;
		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const compileCs = async ( source, label ) => {

			const sh = device.createShaderModule( {
				source, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6', hlslVersion: 2021, optimizationLevel: 3, label,
			} );
			await waitShaderDiagnostic( device, sh, label );
			const pso = device.createComputePipeline( { shader: sh, bindless: true, label } );
			this._shaders.push( sh );
			return pso;

		};

		this._pipelines.reset = await compileCs( RIBBON_RESET_HLSL, 'RibbonResetCS' );
		this._pipelines.step = await compileCs( RIBBON_STEP_HLSL, 'RibbonStepCS' );
		await waitNextFrame( device );

		const makeBuf = ( label, sizeBytes, stride ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: stride,
			bindless: true,
			label,
		} );

		this._buffers.frameBuf = makeBuf( 'RibbonFrameBuf', this._frameF32.byteLength, 16 );
		this._buffers.heads = makeBuf( 'RibbonHeadsBuf', this.maxRibbons * 16, 16 );
		this._buffers.nodes = makeBuf( 'RibbonNodesBuf', this.maxRibbons * this.segmentsPerRibbon * 48, 48 );
		this._buffers.anchors = makeBuf( 'RibbonAnchorsBuf', this._anchorF32.byteLength, 16 );

		this._needsReset = true;
		this.compiled = true;
		return this;

	}

	/**
	 * Records one GPU ribbon step (and updates camera/optical uniforms in `frameBuffer`).
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
	 * @param {Record<string, unknown>} [viewCtx={}] - Optional camera matrices and ambient color.
	 * @returns {boolean} True when recorded.
	 */
	step( encoder, dt = 1 / 60, viewCtx = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative ) return false;
		const dev = this.device;
		const clampedDt = Math.max( 0.0005, Math.min( 0.05, Number( dt ) || ( 1 / 60 ) ) );
		this.elapsedTime += clampedDt;

		if ( this._anchorsDirty ) {

			dev.writeBuffer( this._buffers.anchors, 0, this._anchorF32 );
			this._anchorsDirty = false;

		}

		const f = this._frameF32;
		if ( viewCtx.viewProj ) f.set( viewCtx.viewProj, 0 );
		if ( viewCtx.invViewProj ) f.set( viewCtx.invViewProj, 16 );
		if ( viewCtx.viewMatrix ) f.set( viewCtx.viewMatrix, 32 );
		const camPos = viewCtx.camPos || [ 0, 0, 0 ];
		const amb = viewCtx.ambient || [ 0.1, 0.1, 0.12 ];
		f[ 48 ] = camPos[ 0 ]; f[ 49 ] = camPos[ 1 ]; f[ 50 ] = camPos[ 2 ]; f[ 51 ] = clampedDt;
		f[ 52 ] = this.driftVelocity[ 0 ]; f[ 53 ] = this.driftVelocity[ 1 ]; f[ 54 ] = this.driftVelocity[ 2 ]; f[ 55 ] = this.minSegmentLength;
		f[ 56 ] = this.colorStart[ 0 ]; f[ 57 ] = this.colorStart[ 1 ]; f[ 58 ] = this.colorStart[ 2 ]; f[ 59 ] = this.baseWidth;
		f[ 60 ] = this.colorEnd[ 0 ]; f[ 61 ] = this.colorEnd[ 1 ]; f[ 62 ] = this.colorEnd[ 2 ]; f[ 63 ] = this.maxNodeAge;
		f[ 64 ] = this.emissiveScale; f[ 65 ] = this.opacity; f[ 66 ] = this.additiveWeight; f[ 67 ] = this.softFadeDistance;
		f[ 68 ] = Number( amb[ 0 ] ) || 0.1; f[ 69 ] = Number( amb[ 1 ] ) || 0.1; f[ 70 ] = Number( amb[ 2 ] ) || 0.12;
		f[ 71 ] = this.elapsedTime * this.uvScrollSpeed;
		dev.writeBuffer( this._buffers.frameBuf, 0, f );

		const particleMode = Boolean( this.particleSolver?.particleBuffer?.handle );
		const srcBuf = particleMode ? this.particleSolver.particleBuffer : this._buffers.anchors;
		const maxPool = particleMode ? this.particleSolver.maxParticles : this.maxRibbons;

		const frameSrv = safeDescriptorIndex( dev, this._buffers.frameBuf, 'srv' );
		const headsUav = safeDescriptorIndex( dev, this._buffers.heads, 'uav' );
		const nodesUav = safeDescriptorIndex( dev, this._buffers.nodes, 'uav' );
		const srcSrv = safeDescriptorIndex( dev, srcBuf, 'srv' );
		const modeFlags = ( particleMode ? 1 : 0 ) | ( viewCtx.reversedZ !== false ? 2 : 0 );

		const constants = [
			frameSrv, headsUav, nodesUav, srcSrv,
			this.maxRibbons, this.segmentsPerRibbon, modeFlags, this.particleStride,
			0, 0, 0, 0,
			0, 0, maxPool, 0,
		];

		if ( this._needsReset ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.heads, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.reset,
				workgroups: [ Math.ceil( this.maxRibbons / 64 ), 1, 1 ],
				constants,
				explicitSync: true,
			} );
			this._needsReset = false;

		}

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.frameBuf, state: ResourceState.SHADER_READ_ALL },
			{ kind: BarrierKind.TRANSITION, buffer: srcBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.heads, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.nodes, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.UAV, buffer: this._buffers.heads },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.step,
			workgroups: [ Math.ceil( this.maxRibbons / 64 ), 1, 1 ],
			constants,
			explicitSync: true,
		} );
		return true;

	}

	/**
	 * Releases GPU buffers and pipelines.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {void}
	 */
	dispose( renderer = null ) {

		if ( this._disposed ) return;
		this._disposed = true;
		for ( const buf of Object.values( this._buffers ) ) retireGpuResource( this.device, renderer, buf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( this.device, renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( this.device, renderer, sh );
		this._buffers = {};
		this._pipelines = {};
		this._shaders = [];
		this.compiled = false;

	}

}
