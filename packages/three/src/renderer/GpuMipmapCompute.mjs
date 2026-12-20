import { BufferUsage } from '@casimir-gpu/gpu';
import { waitShaderDiagnostic } from './UniformPacker.mjs';

const MAX_READBACK_BYTES = 64 * 1024;
let requestSequence = 0x40000000;

function outputType( format ) {

	if ( format === 'rgba8unorm' || format === 'rgba8unorm-srgb' ) return 'uint';
	if ( format === 'rgba16float' ) return 'uint2';
	return 'float4';

}

function outputExpression( format ) {

	if ( format === 'rgba8unorm' ) return 'uint4(round(saturate(float4(c, 1.0f)) * 255.0f))';
	if ( format === 'rgba8unorm-srgb' ) return `uint4(round(float4(
		LinearToSrgb(c.r), LinearToSrgb(c.g), LinearToSrgb(c.b), 1.0f) * 255.0f))`;
	if ( format === 'rgba16float' ) return `uint4(f32tof16(c.r), f32tof16(c.g),
		f32tof16(c.b), 0x3c00u)`;
	return 'asuint(float4(c, 1.0f))';

}

function shaderSource( format ) {

	const type = outputType( format ), encoded = outputExpression( format );
	const store = format === 'rgba8unorm' || format === 'rgba8unorm-srgb'
		? `uint4 e = ${encoded};
			output[index] = e.x | (e.y << 8u) | (e.z << 16u) | (e.w << 24u);`
		: format === 'rgba16float'
			? `uint4 h = ${encoded};
				output[index] = uint2(h.x | (h.y << 16u), h.z | (h.w << 16u));`
			: `output[index] = ${format === 'rgba32float' ? 'float4(c, 1.0f)' : encoded};`;
	return `
cbuffer MipParams : register(b0) {
	uint sourceIndex; uint outputIndex; uint mipLevel; uint rowStart;
	uint outputWidth; uint outputRows; uint outputStride; uint sourceWidth; uint sourceHeight;
};
float LinearToSrgb(float value) {
	float c = saturate(value);
	return c <= 0.0031308f ? c * 12.92f : 1.055f * pow(c, 1.0f / 2.4f) - 0.055f;
}
[numthreads(8, 8, 1)] void CSMain(uint3 id : SV_DispatchThreadID) {
	if (id.x >= outputWidth || id.y >= outputRows) return;
	Texture2D<float4> source = ResourceDescriptorHeap[NonUniformResourceIndex(sourceIndex)];
	RWStructuredBuffer<${type}> output = ResourceDescriptorHeap[NonUniformResourceIndex(outputIndex)];
	int2 sourcePixel = int2(id.x * 2u, (rowStart + id.y) * 2u);
	int2 maximum = int2(sourceWidth, sourceHeight) - 1;
	float3 c = (source.Load(int3(clamp(sourcePixel, int2(0, 0), maximum), mipLevel)).rgb +
		source.Load(int3(clamp(sourcePixel + int2(1, 0), int2(0, 0), maximum), mipLevel)).rgb +
		source.Load(int3(clamp(sourcePixel + int2(0, 1), int2(0, 0), maximum), mipLevel)).rgb +
		source.Load(int3(clamp(sourcePixel + int2(1, 1), int2(0, 0), maximum), mipLevel)).rgb) * 0.25f;
	uint index = id.y * outputStride + id.x;
	${store}
}`;

}

/** GPU compute mip generation with bounded native readback chunks. */
export class GpuMipmapCompute {

	constructor( device ) {

		this.device = device; this.pipelines = new Map(); this._preparing = new Map();

	}

	async _prepareFormat( format ) {

		if ( this.pipelines.has( format ) ) return this.pipelines.get( format );
		if ( this._preparing.has( format ) ) return this._preparing.get( format );
		const pending = ( async () => {

			const shader = this.device.createShaderModule( { source: shaderSource( format ),
				stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' } );
			await waitShaderDiagnostic( this.device, shader, `GPU mip generation ${format}` );
			const pipeline = this.device.createComputePipeline( { shader, bindless: true } );
			if ( ! pipeline?.handle ) throw new Error( `GPU mip generation pipeline failed for ${format}` );
			const entry = { shader, pipeline };
			this.pipelines.set( format, entry );
			return entry;

		} )();
		this._preparing.set( format, pending );
		try {

			return await pending;

		} finally {

			this._preparing.delete( format );

		}

	}

	async prepare( formats = [ 'rgba8unorm', 'rgba8unorm-srgb', 'rgba16float', 'rgba32float' ] ) {

		await Promise.all( formats.map( ( format ) => this._prepareFormat( format ) ) );
		return this;

	}

	async generate( resource, format, width, height ) {

		const entry = await this._prepareFormat( format );
		const bytesPerPixel = format === 'rgba32float' ? 16 : format === 'rgba16float' ? 8 : 4;
		let sourceWidth = width, sourceHeight = height, mipLevel = 1;
		while ( sourceWidth > 1 || sourceHeight > 1 ) {

			const outputWidth = Math.max( 1, sourceWidth >> 1 );
			const outputHeight = Math.max( 1, sourceHeight >> 1 );
			await this._generateLevel( entry, resource, format, bytesPerPixel,
				outputWidth, outputHeight, sourceWidth, sourceHeight, mipLevel );
			sourceWidth = outputWidth; sourceHeight = outputHeight; mipLevel ++;

		}

	}

	async _generateLevel( entry, resource, format, bytesPerPixel,
		width, height, sourceWidth, sourceHeight, mipLevel ) {

		const rowBytes = width * bytesPerPixel;
		const rowsPerChunk = Math.max( 1, Math.floor( MAX_READBACK_BYTES / rowBytes ) );
		const output = new Uint8Array( width * height * bytesPerPixel );
		for ( let rowStart = 0; rowStart < height; rowStart += rowsPerChunk ) {

			const rows = Math.min( rowsPerChunk, height - rowStart ), byteLength = rows * rowBytes;
			const requestId = requestSequence ++;
			const buffer = this.device.createBuffer( { sizeBytes: byteLength,
				usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC,
				structureStride: bytesPerPixel, bindless: true, label: 'GPU mip readback' } );
			const encoder = this.device.createCommandEncoder();
			encoder.dispatchCompute( { pipeline: entry.pipeline,
				workgroups: [ Math.ceil( width / 8 ), Math.ceil( rows / 8 ), 1 ],
				constants: new Uint32Array( [ this.device.getDescriptorIndex( resource, 'srv' ),
					this.device.getDescriptorIndex( buffer, 'uav' ), mipLevel - 1, rowStart,
					width, rows, width, sourceWidth, sourceHeight ] ) } );
			encoder.readbackBuffer( buffer, { offsetBytes: 0, dataBytes: byteLength, requestId } );
			if ( ! encoder.submit( true ) ) throw new Error( 'GPU mip generation dispatch failed' );
			const bytes = await this.device._waitBufferReadbackAsync( requestId,
				byteLength, { maxAttempts: 300 } );
			output.set( bytes, rowStart * rowBytes );
			this.device.destroy( buffer );

		}

		if ( ! this.device.writeTexture( resource, { mipLevel, width, height,
			bytesPerRow: width * bytesPerPixel }, output ) ) {

			throw new Error( `GPU mip level ${mipLevel} upload failed` );

		}

	}

	dispose() {

		for ( const entry of this.pipelines.values() ) {

			this.device.destroy( entry.pipeline ); this.device.destroy( entry.shader );

		}

		this.pipelines.clear();

	}

}
