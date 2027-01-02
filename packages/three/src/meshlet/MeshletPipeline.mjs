import {
	BlendMode, CBufferPacker, CullMode, GpuTextureFormat,
} from '@casimir-gpu/gpu';
import { depthCompareOf, resolveMaterialDepthFunc } from '../internal/renderer/DepthConvention.mjs';
import { macroPrelude, waitNextFrame, waitShaderDiagnostic } from '../renderer/UniformPacker.mjs';
import { MESHLET_SHADER_SOURCES } from './MeshletShaders.mjs';
import { builtinCullMode } from '../renderer/BuiltinPipelines.mjs';

function constantsFromReflection( reflection, values ) {

	const cbuffer = reflection?.cbuffers?.find( ( entry ) => entry.name === 'MeshUniforms' );
	if ( ! cbuffer ) throw new Error( 'Meshlet shader reflection has no MeshUniforms cbuffer' );
	const packer = new CBufferPacker( reflection, { cbuffer: cbuffer.name } );
	for ( const [ name, value ] of Object.entries( values ) ) packer.set( name, value );
	const bytes = packer.toUint8Array();
	const words = new Uint32Array( bytes.buffer, bytes.byteOffset, Math.ceil( bytes.byteLength / 4 ) );
	return Array.from( words );

}

const MRT_SPLIT_COLOR_FORMATS = Object.freeze( [
	GpuTextureFormat.RGBA16_FLOAT,
	GpuTextureFormat.RGBA16_FLOAT,
	GpuTextureFormat.RGBA8_UNORM,
	GpuTextureFormat.RG16_FLOAT,
] );

/** Mesh-shader pipeline for meshlet amplification, culling, rasterization, and shading. */
export class MeshletPipeline {

	constructor( device, asset, material, renderer = null, options = {} ) {

		this.device = device;
		this.asset = asset;
		this.material = material;
		this.renderer = renderer;
		this.splitLighting = options.splitLighting === true || material?.splitLighting === true;
		this.shaders = null;
		this.pipeline = null;
		this.mrtShaders = null;
		this.mrtPipeline = null;
		this.reflection = null;
		this._compiling = null;

	}

	/** Reports whether a 4-RT MRT Split-Lighting mesh pipeline variant is compiled and ready. */
	hasMrtVariant() {

		return Boolean( this.mrtPipeline?.handle );

	}

	/**
		* Compiles amplification, mesh, and pixel shaders and creates the mesh pipeline.
		* @returns {Promise<this>} Compiled pipeline.
		* @throws {Error} When mesh shaders or pipeline creation are unavailable.
		*/
	async compile() {

		if ( this.pipeline ) return this;
		if ( this._compiling ) return this._compiling;
		this._compiling = this._compile();
		try {

			await this._compiling; return this;

		} finally {

			this._compiling = null;

		}

	}

	async _compile() {

		const device = this.device;
		const adapter = device.getAdapterInfo?.();
		const meshSupported = adapter?.features?.meshShader === true ||
		adapter?.apiSupport?.meshShader === true;
		if ( ! meshSupported ) throw new Error( 'MeshletMesh requires hardware mesh shader support' );
		const makeShader = async ( key, stage, entryPoint, target, hlslVersion = 2021, source = null ) => {

			const shader = device.createShaderModule( {
				source: source ?? MESHLET_SHADER_SOURCES[ key ], stage, entryPoint, target,
				hlslVersion, optimizationLevel: 3,
			} );
			await waitShaderDiagnostic( device, shader, `Meshlet ${entryPoint}` );
			return shader;

		};

		const amplification = await makeShader( 'amplification', 'amplification', 'ASMain', 'as_6_6', 2018 );
		const mesh = await makeShader( 'mesh', 'mesh', 'MSMain', 'ms_6_6' );
		const customPixel = this.material?.isHLSLMaterial === true;
		const pixelSource = customPixel
			? macroPrelude( this.material.defines ) + String( this.material.pixelSource || this.material.fragmentSource || '' )
			: null;
		const pixelEntry = customPixel
			? ( this.material.pixelEntry || this.material.fragmentEntry || 'PSMain' ) : 'PSMain';
		if ( customPixel && ! pixelSource.trim() ) throw new Error( 'Meshlet HLSLMaterial requires pixelSource or fragmentSource' );
		const pixel = await makeShader( 'pixel', 'fragment', pixelEntry, 'ps_6_6', 2021, pixelSource );
		this.shaders = { amplification, mesh, pixel };
		this.reflection = device.getShaderReflection( amplification );
		const errorBefore = Number( device.getLastError?.()?.seq ?? 0 );
		const isTransparent = this.material?.transparent === true;
		const depthCompare = resolveMaterialDepthFunc( this.material, this.renderer );
		const cullMode = builtinCullMode( null, this.material );
		this.pipeline = device.createMeshPipeline( {
			asShader: amplification, meshShader: mesh, pixelShader: pixel,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.D32_FLOAT,
			depthWrite: this.material?.depthWrite ?? ! isTransparent,
			depthCompare, depthTest: true,
			blendMode: isTransparent ? BlendMode.ALPHA : BlendMode.OPAQUE,
			cullMode,
		} );
		await waitNextFrame( device );
		const lastError = device.getLastError?.();
		if ( ! this.pipeline?.handle || Number( lastError?.seq ?? 0 ) > errorBefore ) {

			throw new Error( `Meshlet pipeline creation failed${lastError?.message ? `: ${lastError.message}` : ''}` );

		}

		const customMrtSource = customPixel
			? String( this.material.mrtPixelSource || this.material.mrtFragmentSource || '' ).trim()
			: null;
		const canBuildMrt = this.splitLighting === true && ! isTransparent &&
			( ! customPixel || Boolean( customMrtSource ) );
		if ( canBuildMrt ) {

			const meshMrt = await makeShader( 'meshMrt', 'mesh', 'MSMain', 'ms_6_6' );
			const pixelMrtSource = customPixel ? macroPrelude( this.material.defines ) + customMrtSource : null;
			const pixelMrt = await makeShader( 'pixelMrt', 'fragment', pixelEntry, 'ps_6_6', 2021, pixelMrtSource );
			const mrtErrorBefore = Number( device.getLastError?.()?.seq ?? 0 );
			this.mrtPipeline = device.createMeshPipeline( {
				asShader: amplification, meshShader: meshMrt, pixelShader: pixelMrt,
				colorFormats: MRT_SPLIT_COLOR_FORMATS,
				depthFormat: GpuTextureFormat.D32_FLOAT,
				depthWrite: this.material?.depthWrite ?? true,
				depthCompare, depthTest: true,
				blendMode: BlendMode.OPAQUE,
				cullMode,
			} );
			await waitNextFrame( device );
			const mrtError = device.getLastError?.();
			if ( ! this.mrtPipeline?.handle || Number( mrtError?.seq ?? 0 ) > mrtErrorBefore ) {

				device.destroy( meshMrt );
				device.destroy( pixelMrt );
				this.mrtPipeline = null;
				throw new Error( `Meshlet MRT pipeline creation failed${mrtError?.message ? `: ${mrtError.message}` : ''}` );

			}

			this.mrtShaders = { mesh: meshMrt, pixel: pixelMrt };

		}

	}


	pack( values ) {

		return constantsFromReflection( this.reflection, values );

	}

	/** Destroys the mesh pipeline and its shaders. */
	dispose() {

		if ( ! this.device ) return;
		this.device.destroy( this.pipeline );
		this.device.destroy( this.mrtPipeline );
		this.device.destroy( this.shaders?.amplification );
		this.device.destroy( this.shaders?.mesh );
		this.device.destroy( this.shaders?.pixel );
		this.device.destroy( this.mrtShaders?.mesh );
		this.device.destroy( this.mrtShaders?.pixel );
		this.pipeline = null;
		this.mrtPipeline = null;
		this.shaders = null;
		this.mrtShaders = null;

	}

}
