import {
	BarrierKind,
	BufferUsage,
	GpuTextureFormat,
	ResourceState,
	TextureUsage,
} from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import { LiquidMaterialPreset } from '../common/FluidConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/FluidResourceUtils.mjs';
import {
	LIQUID_DEPTH_PS_HLSL,
	LIQUID_NARROW_RANGE_FILTER_CS_HLSL,
	LIQUID_PARTICLE_SPHERE_MS_HLSL,
	LIQUID_SSFR_COMPOSITE_CS_HLSL,
	LIQUID_THICKNESS_PS_HLSL,
} from './LiquidSsfrShaders.mjs';
import { LIQUID_WHITEWATER_MS_HLSL, LIQUID_WHITEWATER_PS_HLSL } from './LiquidWhitewaterShaders.mjs';

const _f32Bits = new Float32Array( 1 );
const _u32Bits = new Uint32Array( _f32Bits.buffer );
function f32ToU32( v ) {

	_f32Bits[ 0 ] = v;
	return _u32Bits[ 0 ];

}

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();
const _camRight = new Vector3();
const _camUp = new Vector3();

function resolveEnvInfo( scene, renderer ) {

	const env = scene?.environment || null;
	if ( ! env ) return { srv: 0, isCube: false, intensity: 1.0 };
	const srv = renderer?._textureIndex?.( env ) ?? env.bindlessSrvIndex ?? 0;
	const isCube = env.isCubeTexture === true || env.mapping === 301 || env.mapping === 302 || env.mapping === 303;
	const intensity = typeof scene?.environmentIntensity === 'number' ? scene.environmentIntensity : 1.0;
	return { srv: Number( srv ) || 0, isCube, intensity };

}

/**
 * Independent, pluggable RenderGraph pass performing Narrow-Range Bilateral Screen-Space
 * Fluid Rendering (SSFR) for `PbfLiquidSolver` OR any developer-supplied GPU particle positions buffer.
 *
 * Non-invasive RenderGraph contract:
 * - Declares `needsGBuffer = true` & `needsDepthOnly = true` (zero unnecessary 4-RT MRT overhead).
 * - Chains cleanly on `context.renderState.colorTarget` and depth-tests against `VirtualGeometryPass` & `OpaqueForwardPass`.
 */
export class SsfrLiquidPass {

	/**
	 * Creates an SsfrLiquidPass.
	 * @param {import('./SsfrLiquidPass.d.ts').SsfrLiquidPassOptions} [options] - Attached solver or raw particle buffer and optical settings.
	 */
	constructor( options = {} ) {

		this.type = 'SsfrLiquidPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'OpaqueForwardPass' ];

		this.solver = options.solver || null;
		this.positionsBuffer = options.positionsBuffer || null;
		this.velocitiesBuffer = options.velocitiesBuffer || null;
		this.whitewaterBuffer = options.whitewaterBuffer || null;
		this.whitewaterCount = Math.trunc( Number( options.whitewaterCount ?? 0 ) );
		this.whitewaterOpacity = Number( options.whitewaterOpacity ?? 0.8 );
		this.whitewaterScale = Number( options.whitewaterScale ?? 1.0 );
		this.renderWhitewater = options.renderWhitewater !== false;
		this.particleCount = Math.trunc( Number( options.particleCount ?? 0 ) );
		this.particleRadius = Number( options.particleRadius ?? this.solver?.particleRadius ?? 0.055 );
		this.stepSolver = options.stepSolver !== false;

		const preset = options.preset || LiquidMaterialPreset.WATER;
		this.absorption = Array.isArray( options.absorption ) ? options.absorption.slice( 0, 3 ) : Array.from( preset.absorption );
		this.scatterColor = Array.isArray( options.scatterColor ) ? options.scatterColor.slice( 0, 3 ) : Array.from( preset.scatterColor );
		this.ior = Number( options.ior ?? preset.ior );
		this.roughness = Number( options.roughness ?? preset.roughness );
		this.thicknessScale = Number( options.thicknessScale ?? 1.2 );
		this.refractionStrength = Number( options.refractionStrength ?? 0.03 );
		this.filterRadius = Math.max( 1, Math.min( 12, Math.trunc( Number( options.filterRadius ?? 5 ) ) ) );
		this.sunDirection = Array.isArray( options.sunDirection ) ? options.sunDirection.slice( 0, 3 ) : [ 0.45, 0.7, 0.55 ];
		this.sunColor = Array.isArray( options.sunColor ) ? options.sunColor.slice( 0, 3 ) : [ 1.0, 0.96, 0.88 ];
		this.sunIntensity = Number( options.sunIntensity ?? 3.5 );

		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipelines = {};
		this._shaders = [];
		this._frameBuf = null;
		this._frameF32 = new Float32Array( 24 * 4 );
		this._targets = null;
		this._width = 0;
		this._height = 0;
		this._elapsedTime = 0;
		this._disposed = false;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target renderer.
	 * @param {Record<string, unknown>} [options] - Insertion options.
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) throw new TypeError( 'SsfrLiquidPass.attach requires a NativeRenderer' );
		this.renderer = renderer;
		this.device = renderer.device;
		if ( Array.isArray( options.dependencies ) ) this.dependencies = options.dependencies.slice();
		if ( ! this._registered ) {

			const targetRef = options.before || 'TransparentForwardPass';
			const declaration = { id: this.id, name: this.name, pass: this, dependencies: this.dependencies };
			try {

				renderer.renderGraph.insertPassBefore( targetRef, declaration );

			} catch ( err ) {

				if ( ! String( err?.message ).includes( 'Unknown RenderGraph pass' ) ) throw err;
				renderer.renderGraph.addPass( declaration );

			}

			this._registered = true;

		}

		return this;

	}

	/**
	 * Compiles SSFR Mesh + Compute pipelines and attached solver if needed.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;
		if ( this.solver && ! this.solver.compiled ) await this.solver.compile( device );
		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const makeShader = async ( label, source, stage, entryPoint, target ) => {

			const sh = device.createShaderModule( { source, stage, entryPoint, target, hlslVersion: 2021, optimizationLevel: 3, label } );
			await waitShaderDiagnostic( device, sh, label );
			this._shaders.push( sh );
			return sh;

		};

		const ms = await makeShader( 'LiquidSphereMS', LIQUID_PARTICLE_SPHERE_MS_HLSL, 'mesh', 'MSMain', 'ms_6_6' );
		const depthPs = await makeShader( 'LiquidDepthPS', LIQUID_DEPTH_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );
		const thickPs = await makeShader( 'LiquidThicknessPS', LIQUID_THICKNESS_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );
		const wwMs = await makeShader( 'LiquidWhitewaterMS', LIQUID_WHITEWATER_MS_HLSL, 'mesh', 'MSMain', 'ms_6_6' );
		const wwPs = await makeShader( 'LiquidWhitewaterPS', LIQUID_WHITEWATER_PS_HLSL, 'fragment', 'PSMain', 'ps_6_6' );
		const filterCs = await makeShader( 'LiquidNarrowFilterCS', LIQUID_NARROW_RANGE_FILTER_CS_HLSL, 'compute', 'CSMain', 'cs_6_6' );
		const compCs = await makeShader( 'LiquidSsfrCompositeCS', LIQUID_SSFR_COMPOSITE_CS_HLSL, 'compute', 'CSMain', 'cs_6_6' );

		const reversedZ = this.renderer?.reversedDepthBuffer !== false;
		this._pipelines.depthMesh = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: depthPs,
			colorFormats: [ GpuTextureFormat.R32_FLOAT ],
			depthFormat: GpuTextureFormat.D32_FLOAT,
			depthTest: true,
			depthWrite: true,
			depthCompare: reversedZ ? 'greater-equal' : 'less-equal',
			blendMode: 'replace',
			cullMode: 'none',
			label: 'LiquidDepthMeshPSO',
		} );
		this._pipelines.thickMesh = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: thickPs,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'additive',
			cullMode: 'none',
			label: 'LiquidThickMeshPSO',
		} );
		this._pipelines.whitewaterMesh = device.createMeshPipeline( {
			meshShader: wwMs,
			pixelShader: wwPs,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'alpha',
			cullMode: 'none',
			label: 'LiquidWhitewaterMeshPSO',
		} );
		this._pipelines.filter = device.createComputePipeline( { shader: filterCs, bindless: true, label: 'LiquidNarrowFilterPSO' } );
		this._pipelines.composite = device.createComputePipeline( { shader: compCs, bindless: true, label: 'LiquidSsfrCompositePSO' } );
		await waitNextFrame( device );

		this._frameBuf = device.createBuffer( {
			sizeBytes: this._frameF32.byteLength,
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'LiquidSsfrFrameBuf',
		} );
		this.compiled = true;
		return this;

	}

	_ensureTargets( width, height ) {

		if ( this._targets && this._width === width && this._height === height ) return this._targets;
		if ( this._targets ) {

			for ( const t of Object.values( this._targets ) ) retireGpuResource( this.device, this.renderer, t );

		}

		this._width = width;
		this._height = height;
		const rtUsage = TextureUsage.RENDER_ATTACHMENT | TextureUsage.SAMPLED | TextureUsage.STORAGE;
		this._targets = {
			depthA: this.device.createTexture( { width, height, format: GpuTextureFormat.R32_FLOAT, usage: rtUsage, bindless: true, label: 'SsfrDepthA' } ),
			depthB: this.device.createTexture( { width, height, format: GpuTextureFormat.R32_FLOAT, usage: rtUsage, bindless: true, label: 'SsfrDepthB' } ),
			hwDepth: this.device.createTexture( { width, height, format: GpuTextureFormat.D32_FLOAT, usage: TextureUsage.DEPTH_STENCIL | TextureUsage.SAMPLED, bindless: true, label: 'SsfrHwDepth' } ),
			thickness: this.device.createTexture( { width, height, format: GpuTextureFormat.RGBA16_FLOAT, usage: rtUsage, bindless: true, label: 'SsfrThickness' } ),
			output: this.device.createTexture( { width, height, format: GpuTextureFormat.RGBA16_FLOAT, usage: rtUsage | TextureUsage.COPY_DST, bindless: true, label: 'SsfrOutput' } ),
		};
		return this._targets;

	}

	/**
	 * Records optional solver step and Narrow-Range SSFR surface reconstruction.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || ! this._pipelines.depthMesh?.handle ) return this;
		const dt = Number( context.renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );
		this._elapsedTime += Math.max( 0.001, Math.min( 0.05, dt ) );
		if ( this.stepSolver && this.solver ) this.solver.step( encoder, dt );

		const posBuf = this.positionsBuffer || this.solver?.positionsBuffer;
		const count = this.positionsBuffer ? this.particleCount : ( this.solver?.particleCount || 0 );
		if ( ! posBuf?.handle || count <= 0 ) return this;

		const state = context.renderState;
		const inputColor = state?.colorTarget;
		const sceneDepth = context.depthTarget || context.gBuffer?.depth || state?.gBuffer?.depth;
		if ( ! inputColor?.handle || ! sceneDepth?.handle ) return this;

		const width = inputColor.width || context.viewport?.width || 1;
		const height = inputColor.height || context.viewport?.height || 1;
		const t = this._ensureTargets( width, height );
		const reversedZ = ( context.renderer || this.renderer )?.reversedDepthBuffer !== false;
		const camera = context.camera;
		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			_viewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse );
			_invViewProj.copy( _viewProj ).invert();
			camera.getWorldPosition?.( _camPos );
			const e = camera.matrixWorld.elements;
			_camRight.set( e[ 0 ], e[ 1 ], e[ 2 ] ).normalize();
			_camUp.set( e[ 4 ], e[ 5 ], e[ 6 ] ).normalize();

		}

		const env = resolveEnvInfo( context.scene, context.renderer || this.renderer );
		const f = this._frameF32;
		f.set( _viewProj.elements, 0 );
		f.set( _invViewProj.elements, 16 );
		if ( camera?.matrixWorldInverse ) f.set( camera.matrixWorldInverse.elements, 32 );
		f[ 48 ] = _camPos.x; f[ 49 ] = _camPos.y; f[ 50 ] = _camPos.z; f[ 51 ] = this.solver?.particleRadius ?? this.particleRadius;
		f[ 52 ] = _camRight.x; f[ 53 ] = _camRight.y; f[ 54 ] = _camRight.z; f[ 55 ] = this.ior;
		f[ 56 ] = _camUp.x; f[ 57 ] = _camUp.y; f[ 58 ] = _camUp.z; f[ 59 ] = this.roughness;
		f[ 60 ] = this.absorption[ 0 ]; f[ 61 ] = this.absorption[ 1 ]; f[ 62 ] = this.absorption[ 2 ]; f[ 63 ] = this.thicknessScale;
		f[ 64 ] = this.scatterColor[ 0 ]; f[ 65 ] = this.scatterColor[ 1 ]; f[ 66 ] = this.scatterColor[ 2 ]; f[ 67 ] = env.intensity;
		f[ 68 ] = this.sunDirection[ 0 ]; f[ 69 ] = this.sunDirection[ 1 ]; f[ 70 ] = this.sunDirection[ 2 ]; f[ 71 ] = this.sunIntensity;
		f[ 72 ] = this.sunColor[ 0 ]; f[ 73 ] = this.sunColor[ 1 ]; f[ 74 ] = this.sunColor[ 2 ]; f[ 75 ] = this.refractionStrength;
		f.set( _clipProj.elements, 76 );
		f[ 92 ] = this._elapsedTime; f[ 93 ] = 0; f[ 94 ] = 0; f[ 95 ] = 0;
		this.device.writeBuffer( this._frameBuf, 0, f );

		const dev = this.device;
		const meshGroups = Math.ceil( count / 16 );
		const frameSrv = safeDescriptorIndex( dev, this._frameBuf, 'srv' );
		const posSrv = safeDescriptorIndex( dev, posBuf, 'srv' );
		const velBuf = this.velocitiesBuffer || this.solver?.velocitiesBuffer || null;
		const velSrv = velBuf?.handle ? safeDescriptorIndex( dev, velBuf, 'srv' ) : 0;
		const baseFlags = ( reversedZ ? 1 : 0 ) | ( env.isCube && env.srv > 0 ? 2 : 0 ) | ( velSrv > 0 ? 8 : 0 );

		// 1. Rasterize linear particle sphere depth into depthA + hwDepth
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: t.depthA, state: ResourceState.RENDER_TARGET },
			{ kind: BarrierKind.TRANSITION, texture: t.hwDepth, state: ResourceState.DEPTH_WRITE },
			{ kind: BarrierKind.TRANSITION, texture: t.thickness, state: ResourceState.RENDER_TARGET },
		] );
		encoder.beginRenderPass( {
			colors: [ { texture: t.depthA, loadOp: 'clear', clear: [ 0, 0, 0, 0 ] } ],
			depth: { texture: t.hwDepth, loadOp: 'clear', clear: reversedZ ? 0 : 1 },
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );
		encoder.dispatchMesh( {
			pipeline: this._pipelines.depthMesh,
			workgroups: [ meshGroups, 1, 1 ],
			constants: [ width, height, count, posSrv, frameSrv, 0, 0, 0, 0, 0, 0, baseFlags, 0, 0, velSrv, 0 ],
			explicitSync: true,
		} );
		encoder.endRenderPass();

		// 2. Additive particle thickness pass
		encoder.beginRenderPass( {
			colors: [ { texture: t.thickness, loadOp: 'clear', clear: [ 0, 0, 0, 0 ] } ],
			depth: null,
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );
		encoder.dispatchMesh( {
			pipeline: this._pipelines.thickMesh,
			workgroups: [ meshGroups, 1, 1 ],
			constants: [ width, height, count, posSrv, frameSrv, 0, 0, 0, 0, 0, 0, baseFlags, 0, 0, velSrv, 0 ],
			explicitSync: true,
		} );
		encoder.endRenderPass();

		// 3. Separable 4-Iteration Narrow-Range Bilateral + Curvature-Preserving Depth Filter
		const gx = Math.ceil( width / 8 );
		const gy = Math.ceil( height / 8 );
		for ( let iter = 0; iter < 4; iter ++ ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: t.depthA, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: t.depthB, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.filter,
				workgroups: [ gx, gy, 1 ],
				constants: [
					width, height, count, posSrv,
					frameSrv, safeDescriptorIndex( dev, t.depthA, 'srv' ), 0, 0,
					0, 0, 0, baseFlags | 4,
					safeDescriptorIndex( dev, t.depthB, 'uav' ), this.filterRadius, 0, 0,
				],
				explicitSync: true,
			} );

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: t.depthB, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, texture: t.depthA, state: ResourceState.UNORDERED_ACCESS },
			] );
			encoder.dispatchCompute( {
				pipeline: this._pipelines.filter,
				workgroups: [ gx, gy, 1 ],
				constants: [
					width, height, count, posSrv,
					frameSrv, safeDescriptorIndex( dev, t.depthB, 'srv' ), 0, 0,
					0, 0, 0, baseFlags,
					safeDescriptorIndex( dev, t.depthA, 'uav' ), this.filterRadius, 0, 0,
				],
				explicitSync: true,
			} );

		}

		// 4. Composite refracted & Fresnel-shaded liquid onto output and advance state.colorTarget
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: t.depthA, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: t.thickness, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: t.output, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: this._pipelines.composite,
			workgroups: [ gx, gy, 1 ],
			constants: [
				width, height, count, posSrv,
				frameSrv, safeDescriptorIndex( dev, t.depthA, 'srv' ),
				safeDescriptorIndex( dev, t.thickness, 'srv' ), safeDescriptorIndex( dev, inputColor, 'srv' ),
				safeDescriptorIndex( dev, sceneDepth, 'srv' ), safeDescriptorIndex( dev, t.output, 'uav' ),
				env.srv, baseFlags,
				0, 0, 0, 0,
			],
			explicitSync: true,
		} );

		// 5. Optional Ihmsen et al. (2012) secondary whitewater spray/foam billboards
		const wwBuf = this.whitewaterBuffer || ( this.solver?.whitewaterEnabled !== false ? this.solver?.whitewaterBuffer : null );
		const wwCount = this.whitewaterBuffer ? this.whitewaterCount : ( this.solver?.maxWhitewater || 0 );
		if ( this.renderWhitewater && wwBuf?.handle && wwCount > 0 && this._pipelines.whitewaterMesh?.handle ) {

			encoder.barrier( [
				{ kind: BarrierKind.TRANSITION, texture: t.output, state: ResourceState.RENDER_TARGET },
				{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_ALL },
			] );
			encoder.beginRenderPass( {
				colors: [ { texture: t.output, loadOp: 'load' } ],
				depth: null,
			} );
			encoder.setViewportScissor( { x: 0, y: 0, width, height } );
			encoder.dispatchMesh( {
				pipeline: this._pipelines.whitewaterMesh,
				workgroups: [ Math.ceil( wwCount / 16 ), 1, 1 ],
				constants: [
					width, height, wwCount, safeDescriptorIndex( dev, wwBuf, 'srv' ),
					frameSrv, safeDescriptorIndex( dev, sceneDepth, 'srv' ),
					safeDescriptorIndex( dev, t.depthA, 'srv' ), reversedZ ? 1 : 0,
					f32ToU32( this.whitewaterOpacity ), f32ToU32( this.whitewaterScale ), 0, 0,
				],
				explicitSync: true,
			} );
			encoder.endRenderPass();

		}

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: t.output, state: ResourceState.SHADER_READ_ALL },
		] );
		state.colorTarget = t.output;
		return this;

	}

	/**
	 * Safely retires GPU resources owned by this pass.
	 * @returns {void}
	 */
	dispose() {

		this._disposed = true;
		this.compiled = false;
		if ( this._targets ) {

			for ( const t of Object.values( this._targets ) ) retireGpuResource( this.device, this.renderer, t );
			this._targets = null;

		}

		retireGpuResource( this.device, this.renderer, this._frameBuf );
		for ( const pso of Object.values( this._pipelines ) ) retireGpuResource( this.device, this.renderer, pso );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		this._frameBuf = null;
		this._pipelines = {};
		this._shaders = [];
		this.device = null;

	}

}
