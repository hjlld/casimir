import { BarrierKind, GpuTextureFormat, ResourceState } from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { waitNextFrame, waitShaderDiagnostic } from '../../../src/renderer/UniformPacker.mjs';
import {
	resolveParticleTextureSrv,
	retireGpuResource,
	safeDescriptorIndex,
} from '../common/ParticleResourceUtils.mjs';
import { RIBBON_STRIP_MS_HLSL, RIBBON_STRIP_PS_HLSL } from './GpuRibbonShaders.mjs';

const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();

/**
 * Pluggable native D3D12 `ms_6_6` RenderGraph pass rendering one or more `GpuRibbonTrail` instances
 * with camera-facing mitered extrusion, Soft Particle depth fade, optional scrolling textures,
 * live Casimir scene lights, and unified FP16 Premultiplied Alpha blending.
 */
export class GpuRibbonPass {

	/**
	 * Creates a GpuRibbonPass.
	 * @param {import('./GpuRibbonPass.d.ts').GpuRibbonPassOptions} [options] - Trails and RenderGraph ordering options.
	 */
	constructor( options = {} ) {

		this.type = 'GpuRibbonPass';
		this.id = options.id || this.type;
		this.name = options.name || this.id;
		this.enabled = options.enabled !== false;
		this.isRenderPass = true;
		this.needsGBuffer = true;
		this.needsDepthOnly = true;
		this.dependencies = Array.isArray( options.dependencies )
			? options.dependencies.slice() : [ 'TransparentForwardPass' ];
		this.stepTrails = options.stepTrails !== false;

		this.trails = Array.isArray( options.trails ) ? options.trails.slice() : [];
		this.device = null;
		this.renderer = null;
		this.compiled = false;
		this._registered = false;
		this._pipeline = null;
		this._shaders = [];
		this._disposed = false;

	}

	/**
	 * Adds a `GpuRibbonTrail` instance to this pass.
	 * @param {import('./GpuRibbonTrail.d.ts').GpuRibbonTrail} trail - Ribbon trail instance.
	 * @returns {this}
	 */
	addTrail( trail ) {

		if ( trail && ! this.trails.includes( trail ) ) this.trails.push( trail );
		return this;

	}

	/**
	 * Removes a `GpuRibbonTrail` without disposing it.
	 * @param {import('./GpuRibbonTrail.d.ts').GpuRibbonTrail} trail - Ribbon trail instance.
	 * @returns {boolean} True when removed.
	 */
	removeTrail( trail ) {

		const idx = this.trails.indexOf( trail );
		if ( idx < 0 ) return false;
		this.trails.splice( idx, 1 );
		return true;

	}

	/**
	 * Attaches this pass to a `NativeRenderer` RenderGraph.
	 * @param {import('../../../index.d.ts').NativeRenderer} renderer - Target NativeRenderer.
	 * @param {Record<string, unknown>} [options={}] - Insertion options (`before`, `dependencies`).
	 * @returns {this}
	 */
	attach( renderer, options = {} ) {

		if ( ! renderer?.renderGraph || ! renderer.device ) {

			throw new TypeError( 'GpuRibbonPass.attach requires a NativeRenderer' );

		}

		this.renderer = renderer;
		this.device = renderer.device;
		if ( Array.isArray( options.dependencies ) ) this.dependencies = options.dependencies.slice();
		if ( ! this._registered ) {

			const targetRef = options.before || 'CompositePass';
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
	 * Compiles the `ms_6_6` ribbon strip pipeline and any attached `GpuRibbonTrail` solvers.
	 * @param {import('@casimir-gpu/gpu').NativeGpuDevice} device - Native GPU device.
	 * @param {import('../../../index.d.ts').NativeRenderer | null} [renderer=null] - Optional renderer.
	 * @returns {Promise<this>}
	 */
	async compile( device, renderer = null ) {

		if ( this.compiled && this.device === device ) return this;
		this.device = device;
		if ( renderer ) this.renderer = renderer;
		this._disposed = false;

		for ( const trail of this.trails ) {

			if ( trail && ! trail.compiled ) await trail.compile( device );

		}

		if ( ! device?.isNative ) {

			this.compiled = true;
			return this;

		}

		const ms = device.createShaderModule( {
			source: RIBBON_STRIP_MS_HLSL, stage: 'mesh', entryPoint: 'MSMain', target: 'ms_6_6', hlslVersion: 2021, optimizationLevel: 3, label: 'RibbonStripMS',
		} );
		await waitShaderDiagnostic( device, ms, 'RibbonStripMS' );
		const ps = device.createShaderModule( {
			source: RIBBON_STRIP_PS_HLSL, stage: 'fragment', entryPoint: 'PSMain', target: 'ps_6_6', hlslVersion: 2021, optimizationLevel: 3, label: 'RibbonStripPS',
		} );
		await waitShaderDiagnostic( device, ps, 'RibbonStripPS' );
		this._shaders.push( ms, ps );

		this._pipeline = device.createMeshPipeline( {
			meshShader: ms,
			pixelShader: ps,
			colorFormats: [ GpuTextureFormat.RGBA16_FLOAT ],
			depthFormat: GpuTextureFormat.INVALID,
			depthTest: false,
			depthWrite: false,
			blendMode: 'alpha',
			cullMode: 'none',
			label: 'RibbonStripAlphaPSO',
		} );
		await waitNextFrame( device );
		this.compiled = true;
		return this;

	}

	/**
	 * Records optional trail updates and draws all enabled `GpuRibbonTrail` strips onto `colorTarget`.
	 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Command encoder.
	 * @param {Record<string, unknown>} [context={}] - RenderGraph context.
	 * @returns {this}
	 */
	record( encoder, context = {} ) {

		if ( ! this.enabled || this._disposed || ! this.compiled || ! this.device?.isNative || this.trails.length === 0 ) return this;
		const state = context.renderState;
		const inputColor = state?.colorTarget;
		const sceneDepth = context.depthTarget || context.gBuffer?.depth || state?.gBuffer?.depth;
		if ( ! inputColor?.handle ) return this;

		const dev = this.device;
		const renderer = context.renderer || this.renderer;
		const width = inputColor.width || context.viewport?.width || 1;
		const height = inputColor.height || context.viewport?.height || 1;
		const camera = context.camera;
		const reversedZ = renderer?.reversedDepthBuffer !== false;
		const frame = renderer?._currentFrame;
		const dt = Number( frame?.deltaSeconds ?? ( 1 / 60 ) );

		if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

			_clipProj.copy( camera.projectionMatrix );
			remapProjectionToD3D12( _clipProj, reversedZ, camera );
			const jitter = state?.jitter || frame?.jitter || [ 0, 0 ];
			if ( jitter[ 0 ] || jitter[ 1 ] ) {

				const dxNdc = ( Number( jitter[ 0 ] ) * 2 ) / width;
				const dyNdc = - ( Number( jitter[ 1 ] ) * 2 ) / height;
				for ( let col = 0; col < 4; col ++ ) {

					const w = _clipProj.elements[ col * 4 + 3 ];
					_clipProj.elements[ col * 4 + 0 ] += dxNdc * w;
					_clipProj.elements[ col * 4 + 1 ] += dyNdc * w;

				}

			}

			_viewProj.multiplyMatrices( _clipProj, camera.matrixWorldInverse );
			_invViewProj.copy( _viewProj ).invert();
			camera.getWorldPosition?.( _camPos );

		}

		const viewCtx = {
			viewProj: _viewProj.elements,
			invViewProj: _invViewProj.elements,
			viewMatrix: camera?.matrixWorldInverse?.elements || null,
			camPos: [ _camPos.x, _camPos.y, _camPos.z ],
			ambient: frame?.ambient || [ 0.1, 0.1, 0.12 ],
			reversedZ,
		};

		const activeTrails = [];
		for ( const trail of this.trails ) {

			if ( ! trail?.enabled || ! trail.compiled ) continue;
			if ( this.stepTrails ) trail.step( encoder, dt, viewCtx );
			if ( trail.headsBuffer?.handle && trail.nodesBuffer?.handle && trail.frameBuffer?.handle ) {

				activeTrails.push( trail );

			}

		}

		if ( activeTrails.length === 0 ) return this;

		const barriers = [
			{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.RENDER_TARGET },
		];
		if ( sceneDepth?.handle ) barriers.push( { kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_PIXEL } );
		for ( const trail of activeTrails ) {

			barriers.push(
				{ kind: BarrierKind.TRANSITION, buffer: trail.frameBuffer, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: trail.headsBuffer, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: trail.nodesBuffer, state: ResourceState.SHADER_READ_NON_PIXEL },
			);

		}

		encoder.barrier( barriers );
		encoder.beginRenderPass( {
			colors: [ {
				texture: inputColor,
				loadOp: 'load',
			} ],
			depth: null,
		} );
		encoder.setViewportScissor( { x: 0, y: 0, width, height } );

		const sceneDepthSrv = sceneDepth?.handle ? safeDescriptorIndex( dev, sceneDepth, 'srv' ) : 0;
		const lightsSrv = Number( frame?.lights?.srvIndex ?? 0 );
		const lightCount = Number( frame?.lights?.count ?? 0 );

		for ( const trail of activeTrails ) {

			const texSrv = resolveParticleTextureSrv( dev, renderer, trail.trailTexture );
			const modeFlags = ( reversedZ ? 2 : 0 ) | ( texSrv > 0 ? 4 : 0 ) | ( trail.lit ? 8 : 0 );
			encoder.dispatchMesh( {
				pipeline: this._pipeline,
				workgroups: [ trail.maxRibbons, 1, 1 ],
				constants: [
					safeDescriptorIndex( dev, trail.frameBuffer, 'srv' ),
					safeDescriptorIndex( dev, trail.headsBuffer, 'srv' ),
					safeDescriptorIndex( dev, trail.nodesBuffer, 'srv' ),
					0,
					trail.maxRibbons, trail.segmentsPerRibbon, modeFlags, trail.particleStride,
					texSrv, sceneDepthSrv, lightsSrv, lightCount,
					width, height, 0, 0,
				],
				explicitSync: true,
			} );

		}

		encoder.endRenderPass();
		return this;

	}

	/**
	 * Releases pass-owned pipeline & shaders (attached trails remain owned by caller).
	 * @returns {void}
	 */
	dispose() {

		if ( this._disposed ) return;
		this._disposed = true;
		retireGpuResource( this.device, this.renderer, this._pipeline );
		for ( const sh of this._shaders ) retireGpuResource( this.device, this.renderer, sh );
		this._pipeline = null;
		this._shaders = [];
		this.compiled = false;

	}

}
