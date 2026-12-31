import { BarrierKind, ResourceState } from '@casimir-gpu/gpu';
import { Matrix4, Vector3 } from '../../../src/math.mjs';
import { remapProjectionToD3D12 } from '../../../src/internal/renderer/DepthConvention.mjs';
import { ParticleBlendMode, ParticleEmitterShape, ParticleLightingMode, ParticleSourceKind } from '../common/ParticleConstants.mjs';
import { resolveParticleTextureSrv, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';

const MAX_SOURCES = 32;
const SOURCE_STRIDE_U32 = 40;
const _clipProj = new Matrix4();
const _viewProj = new Matrix4();
const _invViewProj = new Matrix4();
const _camPos = new Vector3();
const _camRight = new Vector3();
const _camUp = new Vector3();

/**
 * Records per-frame GPU particle simulation, sorting, and indirect billboard rendering.
 * @param {import('./GpuParticlePass.mjs').GpuParticlePass} pass - Particle pass instance.
 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
 * @param {Record<string, unknown>} [context={}] - RenderGraph frame context.
 * @returns {import('./GpuParticlePass.mjs').GpuParticlePass} The particle pass instance.
 */
export function recordParticlePass( pass, encoder, context = {} ) {

	if ( ! pass.enabled || pass._disposed || ! pass.compiled || ! pass.device?.isNative || pass.sources.length === 0 ) return pass;
	const state = context.renderState;
	const inputColor = state?.colorTarget;
	const gBuffer = context.gBuffer || state?.gBuffer;
	const sceneDepth = context.depthTarget || gBuffer?.depth;
	if ( ! inputColor?.handle ) return pass;

	const dev = pass.device;
	const renderer = context.renderer || pass.renderer;
	const width = inputColor.width || context.viewport?.width || 1;
	const height = inputColor.height || context.viewport?.height || 1;
	const camera = context.camera;
	const reversedZ = renderer?.reversedDepthBuffer !== false;
	const dt = Number( renderer?._currentFrame?.deltaSeconds ?? ( 1 / 60 ) );
	pass._elapsedTime += dt;
	pass._frameCounter = ( pass._frameCounter + 1 ) >>> 0;

	if ( camera?.projectionMatrix && camera?.matrixWorldInverse ) {

		_clipProj.copy( camera.projectionMatrix );
		remapProjectionToD3D12( _clipProj, reversedZ, camera );
		const jitter = state?.jitter || renderer?._currentFrame?.jitter || [ 0, 0 ];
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
		const vm = camera.matrixWorldInverse.elements;
		_camRight.set( vm[ 0 ], vm[ 4 ], vm[ 8 ] ).normalize();
		_camUp.set( vm[ 1 ], vm[ 5 ], vm[ 9 ] ).normalize();

	}

	// Shared renderer TLAS (only populated when a pass requests isRayTracingPass === true)
	const tlas = renderer?.gBufferPipeline?.tlas || renderer?.accelerationStructures?.get?.( context.scene )?.tlas || null;
	const tlasSrv = tlas?.handle ? safeDescriptorIndex( dev, tlas, 'srv' ) : 0;

	// Step attached GpuParticleSolvers in deterministic dependency order:
	// 1) Clear unique emitEventBuses once
	// 2) Update unique importanceEmitterMaps once
	// 3) Step non-EVENT_BUS (parent) solvers -> publishes events
	// 4) Step EVENT_BUS (child) solvers -> zero-latency same-frame sub-emission
	const stepCtx = {
		viewProj: _viewProj.elements,
		invViewProj: _invViewProj.elements,
		viewMatrix: camera?.matrixWorldInverse?.elements || null,
		sceneDepth,
		gBufferNormal: gBuffer?.normalRoughness || null,
		tlas,
		width,
		height,
		reversedZ,
	};

	if ( pass.stepSolvers ) {

		const clearedBuses = new Set();
		const updatedMaps = new Set();
		const parentSolvers = [];
		const childSolvers = [];
		for ( const entry of pass.sources ) {

			if ( ! entry.enabled || ! entry.solver?.compiled ) continue;
			const solver = entry.solver;
			if ( solver.emitEventBus?.compiled && ! clearedBuses.has( solver.emitEventBus ) ) {

				solver.emitEventBus.clear( encoder );
				clearedBuses.add( solver.emitEventBus );

			}

			if ( solver.importanceEmitterMap?.compiled && solver.importanceEmitterMap.autoUpdate !== false && ! updatedMaps.has( solver.importanceEmitterMap ) ) {

				solver.importanceEmitterMap.update( encoder, renderer );
				updatedMaps.add( solver.importanceEmitterMap );

			}

			if ( solver.shape === ParticleEmitterShape.EVENT_BUS ) childSolvers.push( solver );
			else parentSolvers.push( solver );

		}

		for ( const solver of parentSolvers ) solver.step( encoder, dt, stepCtx );
		for ( const solver of childSolvers ) solver.step( encoder, dt, stepCtx );

	}

	const activeSources = [];
	for ( const entry of pass.sources ) {

		if ( ! entry.enabled ) continue;
		if ( entry.solver ) {

			if ( entry.solver.compiled && entry.solver.particleBuffer?.handle && entry.solver.aliveListBuffer?.handle ) {

				activeSources.push( entry );

			}

		} else if ( entry.external ) {

			const buf = typeof entry.external.getBuffer === 'function' ? entry.external.getBuffer() : entry.external.buffer;
			const cnt = typeof entry.external.getCount === 'function' ? entry.external.getCount() : entry.external.maxCount;
			if ( buf?.handle && cnt > 0 ) activeSources.push( entry );

		}

	}

	if ( activeSources.length === 0 ) return pass;

	// Pack FrameBuf
	const frame = renderer?._currentFrame;
	const ambient = frame?.ambient || [ 0.08, 0.08, 0.1 ];
	const f = pass._frameF32;
	f.set( _viewProj.elements, 0 );
	f.set( _invViewProj.elements, 16 );
	if ( camera?.matrixWorldInverse ) f.set( camera.matrixWorldInverse.elements, 32 );
	f[ 48 ] = _camPos.x; f[ 49 ] = _camPos.y; f[ 50 ] = _camPos.z; f[ 51 ] = Number( camera?.near ?? 0.1 );
	f[ 52 ] = _camRight.x; f[ 53 ] = _camRight.y; f[ 54 ] = _camRight.z; f[ 55 ] = pass.bilateralSigma;
	f[ 56 ] = _camUp.x; f[ 57 ] = _camUp.y; f[ 58 ] = _camUp.z; f[ 59 ] = pass._elapsedTime;
	f[ 60 ] = Number( ambient[ 0 ] ) || 0.08; f[ 61 ] = Number( ambient[ 1 ] ) || 0.08; f[ 62 ] = Number( ambient[ 2 ] ) || 0.1;
	f[ 63 ] = Number( context.scene?.environmentIntensity ?? 1.0 );
	dev.writeBuffer( pass._buffers.frameBuf, 0, f );

	// Pack per-source descriptors & collect read barriers
	const defaultSpriteSrv = safeDescriptorIndex( dev, pass._defaultSpriteTex, 'srv' );
	const defaultSplashSrv = safeDescriptorIndex( dev, pass._defaultSplashFlipbookTex, 'srv' );
	const defaultSixPosSrv = safeDescriptorIndex( dev, pass._defaultSixWayPosTex, 'srv' );
	const defaultSixNegSrv = safeDescriptorIndex( dev, pass._defaultSixWayNegTex, 'srv' );
	const sourceReadBarriers = [
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.frameBuf, state: ResourceState.SHADER_READ_ALL },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.sourcesBuf, state: ResourceState.SHADER_READ_ALL },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.passCounter, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.sortKeysA, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.sortValsA, state: ResourceState.UNORDERED_ACCESS },
	];

	for ( let i = 0; i < activeSources.length; i ++ ) {

		const s = activeSources[ i ];
		const o = i * SOURCE_STRIDE_U32;
		let pBuf = null;
		let aBuf = null;
		let cBuf = null;
		let auxBuf = null;
		let maxCnt = 0;
		if ( s.solver ) {

			pBuf = s.solver.particleBuffer;
			aBuf = s.solver.aliveListBuffer;
			cBuf = s.solver.counterBuffer;
			auxBuf = s.solver.auxBuffer;
			maxCnt = s.solver.maxParticles;
			sourceReadBarriers.push(
				{ kind: BarrierKind.TRANSITION, buffer: pBuf, state: ResourceState.SHADER_READ_ALL },
				{ kind: BarrierKind.TRANSITION, buffer: aBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: cBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
				{ kind: BarrierKind.TRANSITION, buffer: s.solver.indirectArgsBuffer, state: ResourceState.INDIRECT_ARGUMENT },
			);
			if ( auxBuf?.handle ) sourceReadBarriers.push( { kind: BarrierKind.TRANSITION, buffer: auxBuf, state: ResourceState.SHADER_READ_ALL } );

		} else {

			pBuf = typeof s.external.getBuffer === 'function' ? s.external.getBuffer() : s.external.buffer;
			maxCnt = Math.max( 0, Math.trunc( Number( typeof s.external.getCount === 'function' ? s.external.getCount() : s.external.maxCount ) ) );
			sourceReadBarriers.push( { kind: BarrierKind.TRANSITION, buffer: pBuf, state: ResourceState.SHADER_READ_ALL } );

		}

		const userSpriteSrv = resolveParticleTextureSrv( dev, renderer, s.spriteTexture );
		const useBuiltInSplash = userSpriteSrv === 0 && s.useDefaultSplashFlipbook === true && s.lightingMode !== ParticleLightingMode.SIX_WAY_LIGHTMAP;
		const spriteSrv = userSpriteSrv > 0 ? userSpriteSrv : ( useBuiltInSplash ? defaultSplashSrv : defaultSpriteSrv );
		const usePackedSplashMask = useBuiltInSplash || s.usePackedSplashMask === true;

		const userSixPosSrv = resolveParticleTextureSrv( dev, renderer, s.sixWayPositiveTexture );
		const userSixNegSrv = resolveParticleTextureSrv( dev, renderer, s.sixWayNegativeTexture );
		const useBuiltInSix = s.lightingMode === ParticleLightingMode.SIX_WAY_LIGHTMAP && userSixPosSrv === 0 && userSixNegSrv === 0 && s.useDefaultSixWay;
		const useSix = s.lightingMode === ParticleLightingMode.SIX_WAY_LIGHTMAP && ( ( userSixPosSrv > 0 && userSixNegSrv > 0 ) || useBuiltInSix );
		const sixPosSrv = userSixPosSrv > 0 ? userSixPosSrv : ( useSix ? defaultSixPosSrv : 0 );
		const sixNegSrv = userSixNegSrv > 0 ? userSixNegSrv : ( useSix ? defaultSixNegSrv : 0 );
		const mvSrv = resolveParticleTextureSrv( dev, renderer, s.motionVectorTexture );
		const lutSrv = resolveParticleTextureSrv( dev, renderer, s.curveLutTexture );

		let flipCols = s.flipbookCols;
		let flipRows = s.flipbookRows;
		if ( ( useBuiltInSplash || useBuiltInSix ) && flipCols === 1 && flipRows === 1 ) {

			flipCols = 4;
			flipRows = 4;

		}

		const useRtShadow = ( pass.enableRayQueryShadows === true || s.useRayQuerySunShadow === true ) && tlasSrv > 0 && s.lightingMode !== ParticleLightingMode.UNLIT;
		const enableErosion = s.alphaErosionStrength > 0.001;

		let flags = ( spriteSrv > 0 ? 1 : 0 ) | ( useSix ? 2 : 0 ) | ( mvSrv > 0 ? 4 : 0 ) | ( lutSrv > 0 ? 8 : 0 );
		flags |= ( ( s.orientation & 3 ) << 4 );
		flags |= ( ( s.lightingMode & 3 ) << 6 );
		if ( usePackedSplashMask ) flags |= 256;
		if ( useRtShadow ) flags |= 512;
		if ( enableErosion ) flags |= 1024;

		pass._sourcesU32[ o + 0 ] = s.kind >>> 0;
		pass._sourcesU32[ o + 1 ] = safeDescriptorIndex( dev, pBuf, 'srv' );
		pass._sourcesU32[ o + 2 ] = aBuf ? safeDescriptorIndex( dev, aBuf, 'srv' ) : 0;
		pass._sourcesU32[ o + 3 ] = cBuf ? safeDescriptorIndex( dev, cBuf, 'srv' ) : 0;
		pass._sourcesU32[ o + 4 ] = spriteSrv;
		pass._sourcesU32[ o + 5 ] = sixPosSrv;
		pass._sourcesU32[ o + 6 ] = sixNegSrv;
		pass._sourcesU32[ o + 7 ] = mvSrv;
		pass._sourcesU32[ o + 8 ] = lutSrv;
		pass._sourcesU32[ o + 9 ] = flipCols >>> 0;
		pass._sourcesU32[ o + 10 ] = flipRows >>> 0;
		pass._sourcesU32[ o + 11 ] = flags >>> 0;
		pass._sourcesU32[ o + 12 ] = auxBuf?.handle ? safeDescriptorIndex( dev, auxBuf, 'srv' ) : 0;
		pass._sourcesU32[ o + 13 ] = useRtShadow ? tlasSrv : 0;
		pass._sourcesU32[ o + 14 ] = 0;
		pass._sourcesU32[ o + 15 ] = 0;

		pass._sourcesF32[ o + 16 ] = s.colorStart[ 0 ];
		pass._sourcesF32[ o + 17 ] = s.colorStart[ 1 ];
		pass._sourcesF32[ o + 18 ] = s.colorStart[ 2 ];
		pass._sourcesF32[ o + 19 ] = s.opacity;
		pass._sourcesF32[ o + 20 ] = s.colorEnd[ 0 ];
		pass._sourcesF32[ o + 21 ] = s.colorEnd[ 1 ];
		pass._sourcesF32[ o + 22 ] = s.colorEnd[ 2 ];
		pass._sourcesF32[ o + 23 ] = pass.blendMode === ParticleBlendMode.ADDITIVE ? 1.0 : s.additiveWeight;
		pass._sourcesF32[ o + 24 ] = s.emissiveScale;
		pass._sourcesF32[ o + 25 ] = s.sizeScale;
		pass._sourcesF32[ o + 26 ] = s.velocityStretchScale;
		pass._sourcesF32[ o + 27 ] = s.softFadeDistance;
		pass._sourcesF32[ o + 28 ] = s.phaseG;
		pass._sourcesF32[ o + 29 ] = s.motionVectorStrength;
		pass._sourcesF32[ o + 30 ] = s.lightingIntensity;
		pass._sourcesF32[ o + 31 ] = maxCnt;
		pass._sourcesF32[ o + 32 ] = s.ambientScale;
		pass._sourcesF32[ o + 33 ] = s.flipbookSpeed;
		pass._sourcesF32[ o + 34 ] = s.minScreenRadiusPx;
		pass._sourcesF32[ o + 35 ] = s.maxScreenRadiusPx;
		pass._sourcesF32[ o + 36 ] = s.alphaErosionStrength;
		pass._sourcesF32[ o + 37 ] = s.erosionSoftness;
		pass._sourcesF32[ o + 38 ] = s.uvFlowStrength;
		pass._sourcesF32[ o + 39 ] = s.shadowStrength;

	}

	dev.writeBuffer( pass._buffers.sourcesBuf, 0, new Uint32Array( pass._sourcesBufRaw, 0, activeSources.length * SOURCE_STRIDE_U32 ) );

	const frameSrv = safeDescriptorIndex( dev, pass._buffers.frameBuf, 'srv' );
	const sourcesSrv = safeDescriptorIndex( dev, pass._buffers.sourcesBuf, 'srv' );
	const keysAUav = safeDescriptorIndex( dev, pass._buffers.sortKeysA, 'uav' );
	const valsAUav = safeDescriptorIndex( dev, pass._buffers.sortValsA, 'uav' );
	const passCounterUav = safeDescriptorIndex( dev, pass._buffers.passCounter, 'uav' );
	const passCounterSrv = safeDescriptorIndex( dev, pass._buffers.passCounter, 'srv' );
	const drawArgsUav = safeDescriptorIndex( dev, pass._buffers.drawArgs, 'uav' );
	const sceneDepthSrv = sceneDepth?.handle ? safeDescriptorIndex( dev, sceneDepth, 'srv' ) : 0;
	const lightsSrv = Number( frame?.lights?.srvIndex ?? 0 );
	const lightCount = Number( frame?.lights?.count ?? 0 );
	const useHalf = pass.halfResolution === true && Boolean( sceneDepth?.handle );
	const halfTargets = useHalf ? pass._ensureHalfTargets( width, height ) : null;
	const renderW = useHalf ? halfTargets.halfW : width;
	const renderH = useHalf ? halfTargets.halfH : height;
	const passFlags = ( reversedZ ? 1 : 0 ) | ( useHalf ? 2 : 0 );

	// 1. Clear pass visible counter
	encoder.barrier( sourceReadBarriers );
	encoder.dispatchCompute( {
		pipeline: pass._pipelines.clearCounter,
		workgroups: [ 1, 1, 1 ],
		constants: [
			frameSrv, sourcesSrv, keysAUav, valsAUav,
			passCounterUav, drawArgsUav, 0, pass.maxTotalParticles,
			sceneDepthSrv, lightsSrv, lightCount, passFlags,
			renderW, renderH, 0, 0,
			0, 0, width, height,
		],
		explicitSync: true,
	} );

	// 2. Frustum cull + build quantized 16-bit view-Z keys across all attached sources
	// Uses full-indirect ExecuteIndirect (offset 48 = ceil(aliveNext/64)) for GpuParticleSolver sources!
	encoder.barrier( [ { kind: BarrierKind.UAV, buffer: pass._buffers.passCounter } ] );
	for ( let i = 0; i < activeSources.length; i ++ ) {

		const s = activeSources[ i ];
		const maxCnt = pass._sourcesF32[ i * SOURCE_STRIDE_U32 + 31 ];
		if ( maxCnt <= 0 ) continue;
		const cullConstants = [
			frameSrv, sourcesSrv, keysAUav, valsAUav,
			passCounterUav, drawArgsUav, i, pass.maxTotalParticles,
			sceneDepthSrv, lightsSrv, lightCount, passFlags,
			renderW, renderH, 0, 0,
			0, 0, width, height,
		];
		if ( s.solver?.indirectArgsBuffer?.handle ) {

			encoder.executeIndirect( {
				kind: 'compute',
				pipeline: pass._pipelines.buildSortKeys,
				argsBuffer: s.solver.indirectArgsBuffer,
				argsOffsetBytes: 48,
				maxCommandCount: 1,
				constants: cullConstants,
				explicitSync: true,
			} );

		} else {

			encoder.dispatchCompute( {
				pipeline: pass._pipelines.buildSortKeys,
				workgroups: [ Math.ceil( maxCnt / 64 ), 1, 1 ],
				constants: cullConstants,
				explicitSync: true,
			} );

		}

	}

	// 3. Clamp visible count & write Mesh Shader ExecuteIndirect arguments
	encoder.barrier( [
		{ kind: BarrierKind.UAV, buffer: pass._buffers.passCounter },
		{ kind: BarrierKind.UAV, buffer: pass._buffers.sortKeysA },
		{ kind: BarrierKind.UAV, buffer: pass._buffers.sortValsA },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.drawArgs, state: ResourceState.UNORDERED_ACCESS },
	] );
	encoder.dispatchCompute( {
		pipeline: pass._pipelines.buildDrawArgs,
		workgroups: [ 1, 1, 1 ],
		constants: [
			frameSrv, sourcesSrv, keysAUav, valsAUav,
			passCounterUav, drawArgsUav, activeSources.length, pass.maxTotalParticles,
			sceneDepthSrv, lightsSrv, lightCount, passFlags,
			renderW, renderH, 0, 0,
			0, 0, width, height,
		],
		explicitSync: true,
	} );

	// 4. Optional 2-pass 8-bit DeviceRadixSort (16-bit quantized view-Z back-to-front)
	let finalValsBuf = pass._buffers.sortValsA;
	if ( pass.enableSort && pass.blendMode !== ParticleBlendMode.ADDITIVE && pass.radixSort?.compiled ) {

		const sorted = pass.radixSort.sort( encoder, {
			keysA: pass._buffers.sortKeysA,
			keysB: pass._buffers.sortKeysB,
			valuesA: pass._buffers.sortValsA,
			valuesB: pass._buffers.sortValsB,
			countBuffer: pass._buffers.passCounter,
			countOffsetBytes: 0,
			bitCount: 16,
			descending: false,
		} );
		finalValsBuf = sorted.valuesBuffer || pass._buffers.sortValsA;

	}

	// 5. Optional Half-Res Depth Downsample
	let halfDepthSrv = 0;
	if ( useHalf ) {

		const halfDepthUav = safeDescriptorIndex( dev, halfTargets.halfDepth, 'uav' );
		halfDepthSrv = safeDescriptorIndex( dev, halfTargets.halfDepth, 'srv' );
		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: pass._pipelines.downsampleDepth,
			workgroups: [ Math.ceil( renderW / 8 ), Math.ceil( renderH / 8 ), 1 ],
			constants: [
				frameSrv, sourcesSrv, 0, 0,
				passCounterSrv, 0, activeSources.length, pass.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, halfDepthUav, 0,
				0, 0, width, height,
			],
			explicitSync: true,
		} );

	}

	// 6. Unified ExecuteIndirect ms_6_6 Mesh Shader Draw
	const renderTarget = useHalf ? halfTargets.halfColor : inputColor;
	const meshBarriers = [
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.passCounter, state: ResourceState.SHADER_READ_ALL },
		{ kind: BarrierKind.TRANSITION, buffer: finalValsBuf, state: ResourceState.SHADER_READ_ALL },
		{ kind: BarrierKind.TRANSITION, buffer: pass._buffers.drawArgs, state: ResourceState.INDIRECT_ARGUMENT },
		{ kind: BarrierKind.TRANSITION, texture: renderTarget, state: ResourceState.RENDER_TARGET },
	];
	if ( useHalf ) {

		meshBarriers.push( { kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.SHADER_READ_PIXEL } );

	} else if ( sceneDepth?.handle ) {

		meshBarriers.push( { kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_PIXEL } );

	}

	encoder.barrier( meshBarriers );
	encoder.beginRenderPass( {
		colors: [ {
			texture: renderTarget,
			loadOp: useHalf ? 'clear' : 'load',
			clear: [ 0, 0, 0, 0 ],
		} ],
		depth: null,
	} );
	encoder.setViewportScissor( { x: 0, y: 0, width: renderW, height: renderH } );
	const meshPso = pass.blendMode === ParticleBlendMode.ADDITIVE
		? pass._pipelines.meshAdditive : pass._pipelines.meshAlpha;
	encoder.executeIndirect( {
		kind: 'mesh',
		pipeline: meshPso,
		argsBuffer: pass._buffers.drawArgs,
		maxCommandCount: 1,
		constants: [
			frameSrv, sourcesSrv, 0, safeDescriptorIndex( dev, finalValsBuf, 'srv' ),
			passCounterSrv, 0, activeSources.length, pass.maxTotalParticles,
			sceneDepthSrv, lightsSrv, lightCount, passFlags,
			renderW, renderH, halfDepthSrv, 0,
			0, 0, width, height,
		],
		explicitSync: true,
	} );
	encoder.endRenderPass();

	// 7. Half-Resolution Depth-Aware Bilateral Upsample Composite onto outputColor
	if ( useHalf ) {

		encoder.barrier( [
			{ kind: BarrierKind.TRANSITION, texture: inputColor, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfDepth, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: halfTargets.halfColor, state: ResourceState.SHADER_READ_NON_PIXEL },
			{ kind: BarrierKind.TRANSITION, texture: halfTargets.outputColor, state: ResourceState.UNORDERED_ACCESS },
		] );
		encoder.dispatchCompute( {
			pipeline: pass._pipelines.bilateralUpsample,
			workgroups: [ Math.ceil( width / 8 ), Math.ceil( height / 8 ), 1 ],
			constants: [
				frameSrv, sourcesSrv, 0, 0,
				passCounterSrv, 0, activeSources.length, pass.maxTotalParticles,
				sceneDepthSrv, lightsSrv, lightCount, passFlags,
				renderW, renderH, halfDepthSrv, safeDescriptorIndex( dev, halfTargets.halfColor, 'srv' ),
				safeDescriptorIndex( dev, inputColor, 'srv' ), safeDescriptorIndex( dev, halfTargets.outputColor, 'uav' ),
				width, height,
			],
			explicitSync: true,
		} );
		state.colorTarget = halfTargets.outputColor;

	}

	return pass;

}
