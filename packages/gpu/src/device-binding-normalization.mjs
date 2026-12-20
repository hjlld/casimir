import { BlendMode, CullMode, DepthFunc, GpuTextureFormat } from './constants.mjs';
import { normalizeTextureFormat, unwrap } from './helpers.mjs';

const formatNames = Object.freeze( {
	'rgba8unorm': GpuTextureFormat.RGBA8_UNORM,
	'rgba16float': GpuTextureFormat.RGBA16_FLOAT,
	'r32float': GpuTextureFormat.R32_FLOAT,
	'rg16float': GpuTextureFormat.RG16_FLOAT,
	'bgra8unorm': GpuTextureFormat.BGRA8_UNORM,
	'r32uint': GpuTextureFormat.R32_UINT,
	'rg32uint': GpuTextureFormat.RG32_UINT,
	'r8uint': GpuTextureFormat.R8_UINT,
	'd32float': GpuTextureFormat.D32_FLOAT,
	'depth32float': GpuTextureFormat.D32_FLOAT,
	'bc6h-uf16': GpuTextureFormat.BC6H_UF16,
	'bc7-unorm': GpuTextureFormat.BC7_UNORM,
	'bc1-unorm': GpuTextureFormat.BC1_UNORM,
	'bc1-unorm-srgb': GpuTextureFormat.BC1_UNORM_SRGB,
	'bc3-unorm': GpuTextureFormat.BC3_UNORM,
	'bc3-unorm-srgb': GpuTextureFormat.BC3_UNORM_SRGB,
	'bc4-unorm': GpuTextureFormat.BC4_UNORM,
	'bc5-unorm': GpuTextureFormat.BC5_UNORM,
	'bc7-unorm-srgb': GpuTextureFormat.BC7_UNORM_SRGB,
	'bc2-unorm': GpuTextureFormat.BC2_UNORM,
	'bc2-unorm-srgb': GpuTextureFormat.BC2_UNORM_SRGB,
	'bc6h-sf16': GpuTextureFormat.BC6H_SF16,
	'rgba8unorm-srgb': GpuTextureFormat.RGBA8_UNORM_SRGB,
	'depth32float-stencil8': GpuTextureFormat.D32_FLOAT_S8X24_UINT,
	'd32float-s8uint': GpuTextureFormat.D32_FLOAT_S8X24_UINT,
	'rgba32float': GpuTextureFormat.RGBA32_FLOAT,
	'rg32float': GpuTextureFormat.RG32_FLOAT,
	'none': GpuTextureFormat.INVALID,
	'invalid': GpuTextureFormat.INVALID,
} );

function enumValue( value, names, fallback ) {

	if ( typeof value === 'number' && Number.isFinite( value ) ) return value;
	if ( typeof value === 'string' && names[ value.toLowerCase() ] !== undefined ) return names[ value.toLowerCase() ];
	return fallback;

}

function textureFormat( value, fallback ) {

	if ( typeof value === 'number' && Number.isFinite( value ) ) return value;
	const normalized = normalizeTextureFormat( value );
	return typeof normalized === 'string' && formatNames[ normalized ] !== undefined
		? formatNames[ normalized ] : fallback;

}

function enabled( value, fallback = false ) {

	if ( value === true || value === 1 ) return true;
	if ( value === false || value === 0 ) return false;
	return fallback;

}

export function normalizeGraphicsPipeline( desc ) {

	const cullNames = { none: CullMode.NONE, front: CullMode.FRONT, back: CullMode.BACK };
	const blendNames = { opaque: BlendMode.OPAQUE, alpha: BlendMode.ALPHA, additive: BlendMode.ADDITIVE };
	const topologyNames = {
		'triangle-list': 0, 'triangle-strip': 1, 'line-list': 2, 'line-strip': 3, 'point-list': 4,
	};
	const depthTest = enabled( desc.depthTest ?? desc.depthStencil?.depthEnable, false );
	const depthWrite = enabled( desc.depthWrite ?? desc.depthStencil?.depthWriteEnable, false );
	const colorCandidates = Array.isArray( desc.colorFormats )
		? desc.colorFormats.slice( 0, 4 ) : [];
	const colorFormatValue = desc.colorFormat ?? colorCandidates[ 0 ];
	const colorFormats = colorCandidates.length > 0
		? colorCandidates.map( ( value ) => textureFormat(
			value, GpuTextureFormat.RGBA8_UNORM ) )
		: [ textureFormat( colorFormatValue, GpuTextureFormat.RGBA8_UNORM ) ];
	const depthFormatValue = desc.depthFormat;
	const fragmentShader = desc.fragmentShader ?? desc.pixelShader;
	return {
		...desc,
		fragmentShader: unwrap( fragmentShader ),
		colorFormat: colorFormats[ 0 ],
		colorFormats,
		depthFormat: textureFormat( depthFormatValue,
			depthTest ? GpuTextureFormat.D32_FLOAT : GpuTextureFormat.INVALID ),
		cullMode: enumValue( desc.cullMode,
			cullNames, CullMode.NONE ),
		blendMode: enumValue( desc.blendMode,
			blendNames, BlendMode.OPAQUE ),
		topology: typeof desc.topology === 'string'
			? topologyNames[ desc.topology ] ?? 0 : Number( desc.topology ) || 0,
		depthFunc: enumValue( desc.depthFunc ?? desc.depthCompare ?? desc.depthStencil?.depthFunc,
			{ never: DepthFunc.NEVER, less: DepthFunc.LESS, equal: DepthFunc.EQUAL,
				'less-equal': DepthFunc.LESS_EQUAL, greater: DepthFunc.GREATER,
				'not-equal': DepthFunc.NOT_EQUAL, 'greater-equal': DepthFunc.GREATER_EQUAL,
				always: DepthFunc.ALWAYS }, DepthFunc.LESS ),
		depthTest,
		depthWrite,
	};

}
