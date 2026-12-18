import { BlendMode, BufferUsage, CBufferPacker, CullMode, DepthFunc, GpuTextureFormat, VertexFormat } from '@casimir-gpu/gpu';
import { waitNextFrame, waitShaderDiagnostic } from './UniformPacker.mjs';

const VERTEX = `
cbuffer DrawUniforms : register(b0) {
		float4x4 model;
		float4x4 viewProj;
		float4 baseColor;
		float4 materialParams;
};
struct VertexInput {
		float3 position : POSITION;
		#if defined(PRIMITIVE_COLOR_FLOAT3)
		float3 color : COLOR0;
		#else
		float4 color : COLOR0;
		#endif
};
struct VertexOutput {
		float4 position : SV_POSITION;
		float4 color : COLOR0;
};
VertexOutput VSMain(VertexInput input) {
		VertexOutput output;
		output.position = mul(viewProj, mul(model, float4(input.position, 1.0f)));
		#if defined(PRIMITIVE_COLOR)
		#if defined(PRIMITIVE_COLOR_FLOAT3)
		float4 color = float4(input.color, 1.0f);
		#else
		float4 color = input.color;
		#endif
		output.color = baseColor * color;
		#else
		output.color = baseColor;
		#endif
		return output;
}`;

const PIXEL = `
struct VertexOutput {
		float4 position : SV_POSITION;
		float4 color : COLOR0;
};
float4 PSMain(VertexOutput input) : SV_TARGET {
		clip(input.color.a - 0.0001f);
		return input.color;
}`;

function variantOf( record ) {

	const position = record.attributes.get( 'position' ); const color = record.attributes.get( 'color' );
	if ( position?.itemSize !== 3 ) throw new Error( 'Native line and point pipelines require float3 positions' );
	const streams = [ { semanticName: 'POSITION', semanticIndex: 0, format: VertexFormat.FLOAT3, inputSlot: 0,
		alignedByteOffset: 0, stride: position.stride, stepRate: 0, attributeName: 'position' } ];
	const result = { streams, color: false, colorFloat3: false };
	if ( color && ( color.itemSize === 3 || color.itemSize === 4 ) ) {

		result.color = true; result.colorFloat3 = color.itemSize === 3;
		streams.push( { semanticName: 'COLOR', semanticIndex: 0,
			format: color.itemSize === 3 ? VertexFormat.FLOAT3 : VertexFormat.FLOAT4,
			inputSlot: 1, alignedByteOffset: 0, stride: color.stride, stepRate: 0, attributeName: 'color' } );

	}

	result.key = `${result.color ? result.colorFloat3 ? 3 : 4 : 0}`;
	return result;

}

/** HLSL pipelines for D3D12 line-list, line-strip, and point-list primitives. */
export class PrimitivePipelines {

	/** Creates a primitive pipeline cache for one native device. */
	constructor( device ) {

		this.device = device; this._fragment = null; this._variants = new Map(); this._disposed = false;

	}
	async _shader( source, stage, label ) {

		const shader = this.device.createShaderModule( { source, stage, entryPoint: 'VSMain',
			target: stage === 'vertex' ? 'vs_6_6' : 'ps_6_6' } );
		await waitShaderDiagnostic( this.device, shader, label ); return shader;

	}
	async _variant( descriptor ) {

		const key = descriptor.key; if ( this._variants.has( key ) ) return this._variants.get( key );
		const defines = `${descriptor.color ? '#define PRIMITIVE_COLOR 1\n' : ''}` +
			`${descriptor.colorFloat3 ? '#define PRIMITIVE_COLOR_FLOAT3 1\n' : ''}`;
		const vertex = await this._shader( defines + VERTEX, 'vertex', 'Primitive vertex' );
		const pipelines = {};
		for ( const topology of [ 'line-list', 'line-strip', 'point-list' ] ) {

			for ( const blend of [ BlendMode.OPAQUE, BlendMode.ALPHA ] ) {

				const pipeline = this.device.createGraphicsPipeline( { vertexShader: vertex, fragmentShader: this._fragment,
					inputStreams: descriptor.streams.map( ( { attributeName: _attributeName, ...stream } ) => stream ),
					topology, colorFormat: GpuTextureFormat.RGBA16_FLOAT, depthFormat: GpuTextureFormat.D32_FLOAT,
					depthTest: 1, depthWrite: blend === BlendMode.OPAQUE ? 1 : 0, depthFunc: DepthFunc.LESS_EQUAL,
					cullMode: CullMode.NONE, blendMode: blend } );
				await waitNextFrame( this.device );
				if ( ! pipeline?.handle ) throw new Error( `Primitive pipeline creation failed: ${topology}` );
				pipelines[ `${topology}:${blend === BlendMode.ALPHA ? 'alpha' : 'opaque'}` ] = pipeline;

			}

		}

		const result = { ...descriptor, vertex, pipelines }; this._variants.set( key, result ); return result;

	}
	/** Compiles the shared fragment stage. */
	async compile() {

		if ( this._fragment ) return; this._fragment = await this._shader( PIXEL, 'fragment', 'Primitive fragment' );

	}
	/** Prepares one geometry variant. */
	async prepare( record ) {

		await this.compile(); return this._variant( variantOf( record ) );

	}
	/** Packs model, projection, color, and opacity for one primitive draw. */
	pack( variant, values ) {

		const packer = new CBufferPacker( this.device.getShaderReflection( variant.vertex ), { cbuffer: 'DrawUniforms' } );
		for ( const [ name, value ] of Object.entries( values ) ) packer.set( name, value );
		return packer.toUint8Array();

	}
	/** Releases every pipeline and shader owned by this cache. */
	dispose() {

		if ( this._disposed ) return; this._disposed = true;
		for ( const variant of this._variants.values() ) {

			for ( const pipeline of Object.values( variant.pipelines ) ) this.device.destroy( pipeline );
			this.device.destroy( variant.vertex );

		}

		if ( this._fragment ) this.device.destroy( this._fragment );
		this._variants.clear(); this._fragment = null;

	}

}

export { variantOf as primitiveVariant };

/** Converts a Three camera to the D3D12 [0,1] clip-space view-projection matrix. */
export function primitiveViewProjection( camera ) {

	camera.updateMatrixWorld(); const projection = camera.projectionMatrix.clone(); const clip = projection.elements;
	for ( let column = 0; column < 4; column ++ ) {

		const y = column * 4 + 1, z = column * 4 + 2, w = column * 4 + 3;
		clip[ y ] = - clip[ y ]; clip[ z ] = 0.5 * ( clip[ z ] + clip[ w ] );

	}

	return projection.multiply( camera.matrixWorldInverse ).elements;

}

/** Creates or updates one primitive draw's model and color constants. */
export function preparePrimitiveDraw( renderer, object, material, frame, geometry ) {

	const variant = variantOf( geometry ), blend = material.transparent ? 'alpha' : 'opaque';
	const topology = object.isPoints ? 'point-list' : object.isLineSegments ? 'line-list' : 'line-strip';
	const compiled = renderer.primitivePipelines._variants.get( variant.key );
	const pipeline = compiled?.pipelines[ `${topology}:${blend}` ];
	if ( ! pipeline ) throw new Error( 'Primitive pipeline is not ready; await renderer.ready(scene)' );
	const base = material.color ?? { r: 1, g: 1, b: 1 };
	const bytes = renderer.primitivePipelines.pack( variant, {
		model: object.matrixWorld.elements, viewProj: primitiveViewProjection( frame.camera ),
		baseColor: [ base.r, base.g, base.b, material.opacity ?? 1 ], materialParams: [ 0, 0, 0, 0 ],
	} );
	let entry = renderer._uniforms.get( object )?.get( material );
	if ( ! entry || entry.bytes < bytes.byteLength ) {

		if ( entry?.buffer ) {

			renderer.device.destroy( entry.buffer ); renderer._uniformEntries.delete( entry.buffer );

		}

		entry = { buffer: renderer.device.createBuffer( { sizeBytes: bytes.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST, label: `${material.type} primitive uniforms` } ),
		bytes: bytes.byteLength };
		if ( ! renderer._uniforms.has( object ) ) renderer._uniforms.set( object, new Map() );
		renderer._uniforms.get( object ).set( material, entry ); renderer._uniformEntries.add( entry.buffer );

	}

	if ( ! renderer.device.writeBuffer( entry.buffer, 0, bytes ) ) throw new Error( 'NativeRenderer primitive uniform upload failed' );
	return { pipeline, cbvHandles: [ entry.buffer ], vertexInputs: variant.streams };

}
