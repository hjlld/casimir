import { BarrierKind, BufferUsage, ResourceState } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';
import {
	RADIX_DOWNSWEEP_HLSL,
	RADIX_GLOBAL_SCAN_HLSL,
	RADIX_INIT_ARGS_HLSL,
	RADIX_PASS_SCAN_HLSL,
	RADIX_UPSWEEP_HLSL,
} from './GpuRadixSortShaders.mjs';

const RADIX_BLOCK_SIZE = 1024;
const RADIX_BINS = 256;

/**
 * Standalone, reusable native D3D12 SM 6.6 8-bit `DeviceRadixSort` (MIT, ported from `b0nes164/GPUSorting`).
 *
 * - Supports 16-bit (2 passes, ideal for quantized particle depth keys) and 32-bit (4 passes) key-value sorting.
 * - Supports GPU indirect element counts (`countBuffer` + `countOffsetBytes`) with zero CPU readback.
 * - 100% deadlock-free reduce-then-scan + wave-size-agnostic `WaveActiveBallot` stable scatter.
 */
export class GpuRadixSort {

	/**
	 * Creates a GpuRadixSort instance.
	 * @param {import('./GpuRadixSort.d.ts').GpuRadixSortOptions} [options] - Capacity configuration.
	 */
	constructor( options = {} ) {

		this.maxElements = Math.max( 1024, Math.min( 16777216, Math.trunc( Number( options.maxElements ?? 262144 ) ) ) );
		this.maxBlocks = Math.ceil( this.maxElements / RADIX_BLOCK_SIZE );

		this.device = null;
		this.compiled = false;
		this._pipelines = {};
		this._shaders = [];
		this._buffers = {};
		this._disposed = false;

	}

	/**
	 * Compiles SM 6.6 radix sort compute pipelines and allocates scratch histogram buffers.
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

			const shader = device.createShaderModule( {
				source,
				stage: 'compute',
				entryPoint: 'CSMain',
				target: 'cs_6_6',
				hlslVersion: 2021,
				optimizationLevel: 3,
				label,
			} );
			await waitShaderDiagnostic( device, shader, label );
			const pso = device.createComputePipeline( { shader, bindless: true, label } );
			this._shaders.push( shader );
			return pso;

		};

		this._pipelines.initArgs = await compileCs( RADIX_INIT_ARGS_HLSL, 'RadixInitArgsCS' );
		this._pipelines.upsweep = await compileCs( RADIX_UPSWEEP_HLSL, 'RadixUpsweepCS' );
		this._pipelines.globalScan = await compileCs( RADIX_GLOBAL_SCAN_HLSL, 'RadixGlobalScanCS' );
		this._pipelines.passScan = await compileCs( RADIX_PASS_SCAN_HLSL, 'RadixPassScanCS' );
		this._pipelines.downsweep = await compileCs( RADIX_DOWNSWEEP_HLSL, 'RadixDownsweepCS' );
		await waitNextFrame( device );

		const makeBuf = ( label, sizeBytes, extraUsage = 0 ) => device.createBuffer( {
			sizeBytes: Math.max( 16, sizeBytes ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | extraUsage,
			structureStride: 4,
			bindless: true,
			label,
		} );

		this._buffers.globalHist = makeBuf( 'RadixGlobalHist', RADIX_BINS * 4 * 4 );
		this._buffers.passHist = makeBuf( 'RadixPassHist', RADIX_BINS * this.maxBlocks * 4 );
		this._buffers.stateBuf = makeBuf( 'RadixStateBuf', 16 );
		this._buffers.indirectArgs = makeBuf( 'RadixIndirectArgs', 16, BufferUsage.INDIRECT_ARGUMENT );

		this.compiled = true;
		return this;

	}

	/**
	 * Ensures scratch histogram capacity can accommodate `requiredElements`.
	 * @param {number} requiredElements - Maximum element count needed.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer for deferred buffer retirement.
	 * @returns {this}
	 */
	ensureCapacity( requiredElements, renderer = null ) {

		const needed = Math.max( 1024, Math.min( 16777216, Math.trunc( Number( requiredElements ) || 1024 ) ) );
		if ( needed <= this.maxElements ) return this;
		this.maxElements = needed;
		this.maxBlocks = Math.ceil( this.maxElements / RADIX_BLOCK_SIZE );
		if ( this.compiled && this.device?.isNative ) {

			retireGpuResource( this.device, renderer, this._buffers.passHist );
			this._buffers.passHist = this.device.createBuffer( {
				sizeBytes: Math.max( 16, RADIX_BINS * this.maxBlocks * 4 ),
				usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
				structureStride: 4,
				bindless: true,
				label: `RadixPassHist(${this.maxBlocks})`,
			} );

		}

		return this;

	}

	/**
	 * Records an in-encoder GPU radix sort over `(keysA, valuesA)` using ping-pong `(keysB, valuesB)`.
	 * For `bitCount = 16` (2 passes) or `32` (4 passes), the final sorted result always lands in `(keysA, valuesA)`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
	 * @param {import('./GpuRadixSort.d.ts').GpuRadixSortDispatch} params - Sort buffers and options.
	 * @returns {{ keysBuffer: import('@casimir-gpu/gpu').BufferResource, valuesBuffer: import('@casimir-gpu/gpu').BufferResource | null }} Final output buffers.
	 */
	sort( encoder, params ) {

		const keysA = params?.keysA;
		const keysB = params?.keysB;
		const valuesA = params?.valuesA || null;
		const valuesB = params?.valuesB || null;
		if ( ! this.compiled || this._disposed || ! this.device?.isNative || ! keysA?.handle || ! keysB?.handle ) {

			return { keysBuffer: keysA, valuesBuffer: valuesA };

		}

		const dev = this.device;
		const bitCount = params.bitCount === 32 ? 32 : 16;
		const passCount = bitCount >>> 3;
		const descending = params.descending === true;
		const sortValues = Boolean( valuesA?.handle && valuesB?.handle );
		const useIndirect = Boolean( params.countBuffer?.handle );
		const countOffsetU32 = Math.max( 0, Math.trunc( ( Number( params.countOffsetBytes ?? 0 ) ) / 4 ) );
		const directCount = Math.min( this.maxElements, Math.max( 0, Math.trunc( Number( params.count ?? 0 ) ) ) );

		if ( ! useIndirect && directCount <= 1 ) {

			return { keysBuffer: keysA, valuesBuffer: valuesA };

		}

		const flags = ( useIndirect ? 1 : 0 ) | ( descending ? 2 : 0 ) | ( sortValues ? 4 : 0 );
		const globalHistUav = safeDescriptorIndex( dev, this._buffers.globalHist, 'uav' );
		const globalHistSrv = safeDescriptorIndex( dev, this._buffers.globalHist, 'srv' );
		const passHistUav = safeDescriptorIndex( dev, this._buffers.passHist, 'uav' );
		const passHistSrv = safeDescriptorIndex( dev, this._buffers.passHist, 'srv' );
		const stateUav = safeDescriptorIndex( dev, this._buffers.stateBuf, 'uav' );
		const stateSrv = safeDescriptorIndex( dev, this._buffers.stateBuf, 'srv' );
		const argsUav = safeDescriptorIndex( dev, this._buffers.indirectArgs, 'uav' );
		const countSrv = useIndirect ? safeDescriptorIndex( dev, params.countBuffer, 'srv' ) : 0;

		const initBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.globalHist, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.stateBuf, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
		];
		if ( useIndirect ) {

			initBarriers.push( { kind: BarrierKind.TRANSITION, buffer: params.countBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );

		}

		encoder.barrier( initBarriers );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.initArgs,
			workgroups: [ 4, 1, 1 ],
			constants: [
				0, 0, 0, 0,
				globalHistUav, passHistUav, stateUav, argsUav,
				0, 0, this.maxElements, this.maxBlocks,
				countSrv, countOffsetU32, flags, directCount,
			],
			explicitSync: true,
		} );

		encoder.barrier( [
			{ kind: BarrierKind.UAV, buffer: this._buffers.globalHist },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.stateBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, buffer: this._buffers.indirectArgs, state: ResourceState.INDIRECT_ARGUMENT },
		] );

		let srcK = keysA;
		let dstK = keysB;
		let srcV = valuesA;
		let dstV = valuesB;

		for ( let pass = 0; pass < passCount; pass ++ ) {

			const bitShift = pass * 8;
			const srcKSrv = safeDescriptorIndex( dev, srcK, 'srv' );
			const dstKUav = safeDescriptorIndex( dev, dstK, 'uav' );
			const srcVSrv = sortValues ? safeDescriptorIndex( dev, srcV, 'srv' ) : 0;
			const dstVUav = sortValues ? safeDescriptorIndex( dev, dstV, 'uav' ) : 0;

			// 1. Upsweep: per-block histograms + global bin totals
			const upBarriers = [
				{ kind: BarrierKind.TRANSITION, buffer: srcK, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.passHist, state: ResourceState.UNORDERED_ACCESS },
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.globalHist, state: ResourceState.UNORDERED_ACCESS },
			];
			encoder.barrier( upBarriers );
			encoder.executeIndirect( {
				kind: 'compute',
				pipeline: this._pipelines.upsweep,
				argsBuffer: this._buffers.indirectArgs,
				maxCommandCount: 1,
				constants: [
					srcKSrv, dstKUav, srcVSrv, dstVUav,
					globalHistUav, passHistUav, stateSrv, argsUav,
					bitShift, pass, this.maxElements, this.maxBlocks,
					countSrv, countOffsetU32, flags, directCount,
				],
				explicitSync: true,
			} );

			// 2. Global histogram exclusive scan (256 bins)
			encoder.barrier( [
				{ kind: BarrierKind.UAV, buffer: this._buffers.globalHist },
				{ kind: BarrierKind.UAV, buffer: this._buffers.passHist },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.globalScan,
				workgroups: [ 1, 1, 1 ],
				constants: [
					srcKSrv, dstKUav, srcVSrv, dstVUav,
					globalHistUav, passHistUav, stateSrv, argsUav,
					bitShift, pass, this.maxElements, this.maxBlocks,
					countSrv, countOffsetU32, flags, directCount,
				],
				explicitSync: true,
			} );

			// 3. Per-bin block offset exclusive scan (256 workgroups)
			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.globalHist, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.UAV, buffer: this._buffers.passHist },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.passScan,
				workgroups: [ RADIX_BINS, 1, 1 ],
				constants: [
					srcKSrv, dstKUav, srcVSrv, dstVUav,
					globalHistSrv, passHistUav, stateSrv, argsUav,
					bitShift, pass, this.maxElements, this.maxBlocks,
					countSrv, countOffsetU32, flags, directCount,
				],
				explicitSync: true,
			} );

			// 4. Downsweep stable wave-level scatter
			const downBarriers = [
				{ kind: BarrierKind.TRANSITION, buffer: this._buffers.passHist, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: dstK, state: ResourceState.UNORDERED_ACCESS },
			];
			if ( sortValues ) {

				downBarriers.push(
					{ kind: BarrierKind.TRANSITION, buffer: srcV, state: ResourceState.SHADER_READ_NON_PIXEL },
					{ kind: BarrierKind.TRANSITION, buffer: dstV, state: ResourceState.UNORDERED_ACCESS },
				);

			}

			encoder.barrier( downBarriers );
			encoder.executeIndirect( {
				kind: 'compute',
				pipeline: this._pipelines.downsweep,
				argsBuffer: this._buffers.indirectArgs,
				maxCommandCount: 1,
				constants: [
					srcKSrv, dstKUav, srcVSrv, dstVUav,
					globalHistSrv, passHistSrv, stateSrv, argsUav,
					bitShift, pass, this.maxElements, this.maxBlocks,
					countSrv, countOffsetU32, flags, directCount,
				],
				explicitSync: true,
			} );

			// Swap ping-pong buffers
			const tk = srcK; srcK = dstK; dstK = tk;
			const tv = srcV; srcV = dstV; dstV = tv;

		}

		return { keysBuffer: srcK, valuesBuffer: srcV };

	}

	/**
	 * Releases GPU buffers and compiled pipelines.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer for deferred retirement.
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
