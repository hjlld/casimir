import { BarrierKind, BufferUsage, ResourceState } from '@casimir-gpu/gpu';
import { ParticleEmitterShape } from '../common/ParticleConstants.mjs';
import { retireGpuResource, safeDescriptorIndex } from '../common/ParticleResourceUtils.mjs';

/**
 * Records one GPU-driven particle emit and fused simulate step for a `GpuParticleSolver`.
 * @param {import('./GpuParticleSolver.mjs').GpuParticleSolver} solver - Particle solver instance.
 * @param {import('@casimir-gpu/gpu').BinaryCommandEncoder} encoder - Active command encoder.
 * @param {number} [dt=0.0166666667] - Frame delta time in seconds.
 * @param {import('./GpuParticleSolver.d.ts').ParticleStepContext} [stepCtx={}] - Camera, depth, and optional shared TLAS context.
 * @returns {boolean} True when GPU dispatches were recorded.
 */
export function recordParticleSolverStep( solver, encoder, dt = 1 / 60, stepCtx = {} ) {

	if ( ! solver.enabled || solver.paused || solver._disposed || ! solver.compiled || ! solver.device?.isNative ) return false;
	const dev = solver.device;
	const clampedDt = Math.max( 0.0005, Math.min( 0.05, Number( dt ) || ( 1 / 60 ) ) );
	solver.elapsedTime += clampedDt;

	if ( solver._pendingColliderData && solver._colliderCount > 0 ) {

		const byteLen = Math.min( solver._pendingColliderData.byteLength, solver.maxColliders * 64 );
		const floats = new Float32Array( solver._pendingColliderData.buffer, solver._pendingColliderData.byteOffset, byteLen / 4 );
		dev.writeBuffer( solver._buffers.colliders, 0, floats );
		solver._pendingColliderData = null;

	}

	if ( solver._meshSurface?.dirty && solver._meshSurface.packed ) {

		retireGpuResource( dev, null, solver._meshSurface.buffer );
		solver._meshSurface.buffer = dev.createBuffer( {
			sizeBytes: Math.max( 48, solver._meshSurface.packed.byteLength ),
			usage: BufferUsage.STORAGE | BufferUsage.COPY_DST,
			structureStride: 16,
			bindless: true,
			label: 'ParticleMeshSurfaceTris',
		} );
		dev.writeBuffer( solver._meshSurface.buffer, 0, solver._meshSurface.packed );
		solver._meshSurface.dirty = false;

	}

	solver._emitAccumulator += solver.emitRate * clampedDt;
	const rateEmit = Math.floor( solver._emitAccumulator );
	solver._emitAccumulator -= rateEmit;
	const requestedEmit = Math.min( solver.maxParticles, rateEmit + solver._pendingBurst );
	solver._pendingBurst = 0;

	const f = solver._frameF32;
	f.fill( 0 );
	if ( stepCtx.viewProj ) f.set( stepCtx.viewProj, 0 );
	if ( stepCtx.invViewProj ) f.set( stepCtx.invViewProj, 16 );
	if ( stepCtx.viewMatrix ) f.set( stepCtx.viewMatrix, 32 );
	f[ 48 ] = clampedDt; f[ 49 ] = solver.elapsedTime;
	f[ 50 ] = Math.max( 1, Number( stepCtx.width ?? 1 ) );
	f[ 51 ] = Math.max( 1, Number( stepCtx.height ?? 1 ) );
	f[ 52 ] = solver.emitterPosition[ 0 ]; f[ 53 ] = solver.emitterPosition[ 1 ]; f[ 54 ] = solver.emitterPosition[ 2 ]; f[ 55 ] = solver.emitterRadius;
	f[ 56 ] = solver.emitterExtents[ 0 ]; f[ 57 ] = solver.emitterExtents[ 1 ]; f[ 58 ] = solver.emitterExtents[ 2 ]; f[ 59 ] = solver.coneAngle;
	f[ 60 ] = solver.emitterDirection[ 0 ]; f[ 61 ] = solver.emitterDirection[ 1 ]; f[ 62 ] = solver.emitterDirection[ 2 ]; f[ 63 ] = solver.speedMin;
	f[ 64 ] = solver.speedMax; f[ 65 ] = solver.lifeMin; f[ 66 ] = solver.lifeMax; f[ 67 ] = solver.sizeMin;
	f[ 68 ] = solver.sizeMax; f[ 69 ] = solver.rotationMin; f[ 70 ] = solver.rotationMax; f[ 71 ] = solver.angularVelocityMax;
	f[ 72 ] = solver.colorStart[ 0 ]; f[ 73 ] = solver.colorStart[ 1 ]; f[ 74 ] = solver.colorStart[ 2 ]; f[ 75 ] = solver.opacityBase;
	f[ 76 ] = solver.colorEnd[ 0 ]; f[ 77 ] = solver.colorEnd[ 1 ]; f[ 78 ] = solver.colorEnd[ 2 ]; f[ 79 ] = solver.velocitySpread;
	f[ 80 ] = solver.gravity[ 0 ]; f[ 81 ] = solver.gravity[ 1 ]; f[ 82 ] = solver.gravity[ 2 ]; f[ 83 ] = solver.drag;
	f[ 84 ] = solver.wind[ 0 ]; f[ 85 ] = solver.wind[ 1 ]; f[ 86 ] = solver.wind[ 2 ]; f[ 87 ] = solver.curlStrength;
	f[ 88 ] = solver.curlFrequency; f[ 89 ] = solver.curlScrollSpeed; f[ 90 ] = solver.vortexStrength; f[ 91 ] = solver.attractorStrength;
	f[ 92 ] = solver.vortexAxis[ 0 ]; f[ 93 ] = solver.vortexAxis[ 1 ]; f[ 94 ] = solver.vortexAxis[ 2 ]; f[ 95 ] = solver.groundY;
	f[ 96 ] = solver.attractorPosition[ 0 ]; f[ 97 ] = solver.attractorPosition[ 1 ]; f[ 98 ] = solver.attractorPosition[ 2 ]; f[ 99 ] = solver.restitution;
	f[ 100 ] = solver.collisionFriction; f[ 101 ] = solver.collisionThickness;

	const ocean = solver._oceanField;
	f[ 102 ] = Number( ocean?.seaLevel ?? 0 );
	f[ 103 ] = Number( ocean?.foamThreshold ?? 0.35 );
	const oScales = ocean?.cascadeScales || [ 250, 50, 10, 2 ];
	f[ 104 ] = oScales[ 0 ]; f[ 105 ] = oScales[ 1 ]; f[ 106 ] = oScales[ 2 ]; f[ 107 ] = oScales[ 3 ];
	f[ 108 ] = Number( ocean?.localCenterX ?? 0 );
	f[ 109 ] = Number( ocean?.localCenterZ ?? 0 );
	f[ 110 ] = ocean?.localDomainSize ? ( 1.0 / Math.max( 0.1, Number( ocean.localDomainSize ) ) ) : 0;
	f[ 111 ] = Number( ocean?.sprayBoost ?? 1.0 );

	const gas = solver._sparseGasField;
	const gasOrigin = gas?.origin || [ 0, 0, 0 ];
	const gasBricks = gas?.atlasBricks || [ 4, 4, 4 ];
	const gasDims = gas?.atlasTexelDims || [ 72, 72, 72 ];
	f[ 112 ] = gasOrigin[ 0 ]; f[ 113 ] = gasOrigin[ 1 ]; f[ 114 ] = gasOrigin[ 2 ]; f[ 115 ] = Number( gas?.voxelSize ?? 0.12 );
	f[ 116 ] = gasBricks[ 0 ]; f[ 117 ] = gasBricks[ 1 ]; f[ 118 ] = gasBricks[ 2 ]; f[ 119 ] = Number( gas?.temperatureThreshold ?? 0.25 );
	f[ 120 ] = 1.0 / Math.max( 1, gasDims[ 0 ] ); f[ 121 ] = 1.0 / Math.max( 1, gasDims[ 1 ] ); f[ 122 ] = 1.0 / Math.max( 1, gasDims[ 2 ] );
	f[ 123 ] = Number( gas?.coupleRate ?? 4.5 );

	const dv = solver._denseVelocityField;
	const dvMin = dv?.boundsMin || [ - 4, 0, - 4 ];
	const dvMax = dv?.boundsMax || [ 4, 8, 4 ];
	f[ 124 ] = dvMin[ 0 ]; f[ 125 ] = dvMin[ 1 ]; f[ 126 ] = dvMin[ 2 ]; f[ 127 ] = Number( dv?.coupleRate ?? 4.0 );
	f[ 128 ] = dvMax[ 0 ]; f[ 129 ] = dvMax[ 1 ]; f[ 130 ] = dvMax[ 2 ]; f[ 131 ] = Number( solver._pbfField?.speedThreshold ?? 1.8 );
	f[ 132 ] = Number( solver._pbfField?.maxNeighbors ?? 18 );
	f[ 133 ] = solver.eventMinSpeed;
	f[ 134 ] = solver.dragVariation;
	f[ 136 ] = solver._prevEmitterPosition[ 0 ]; f[ 137 ] = solver._prevEmitterPosition[ 1 ]; f[ 138 ] = solver._prevEmitterPosition[ 2 ];
	f[ 139 ] = solver.eventVelocityInherit;
	solver._prevEmitterPosition = solver.emitterPosition.slice( 0, 3 );
	dev.writeBuffer( solver._buffers.frameBuf, 0, f );

	const aliveCurBuf = solver._buffers.aliveLists[ solver._aliveIdx ];
	const aliveNextBuf = solver._buffers.aliveLists[ 1 - solver._aliveIdx ];

	const frameSrv = safeDescriptorIndex( dev, solver._buffers.frameBuf, 'srv' );
	const particleUav = safeDescriptorIndex( dev, solver._buffers.particles, 'uav' );
	const auxUav = solver._buffers.aux?.handle ? safeDescriptorIndex( dev, solver._buffers.aux, 'uav' ) : 0;
	const deadUav = safeDescriptorIndex( dev, solver._buffers.deadList, 'uav' );
	const deadSrv = safeDescriptorIndex( dev, solver._buffers.deadList, 'srv' );
	const aliveCurSrv = safeDescriptorIndex( dev, aliveCurBuf, 'srv' );
	const aliveNextUav = safeDescriptorIndex( dev, aliveNextBuf, 'uav' );
	const counterUav = safeDescriptorIndex( dev, solver._buffers.counter, 'uav' );
	const argsUav = safeDescriptorIndex( dev, solver._buffers.indirectArgs, 'uav' );

	const forceFlags = solver.computeForceFlags();
	const frameSeed = ( ++ solver._frameCounter ) >>> 0;
	const depthSrv = ( solver.depthCollisionEnabled && stepCtx.sceneDepth?.handle )
		? safeDescriptorIndex( dev, stepCtx.sceneDepth, 'srv' ) : 0;
	const gNormSrv = ( solver.depthCollisionEnabled && stepCtx.gBufferNormal?.handle )
		? safeDescriptorIndex( dev, stepCtx.gBufferNormal, 'srv' ) : 0;
	const tlasSrv = ( solver.rayQueryCollisionEnabled && stepCtx.tlas?.handle )
		? safeDescriptorIndex( dev, stepCtx.tlas, 'srv' ) : 0;
	const colliderSrv = solver._colliderCount > 0 ? safeDescriptorIndex( dev, solver._buffers.colliders, 'srv' ) : 0;

	const oceanDispSrv = ocean?.displacementTexture?.handle ? safeDescriptorIndex( dev, ocean.displacementTexture, 'srv' ) : 0;
	const oceanGfSrv = ocean?.gradientFoamTexture?.handle ? safeDescriptorIndex( dev, ocean.gradientFoamTexture, 'srv' ) : 0;
	const localWaveSrv = ocean?.localWaveTexture?.handle ? safeDescriptorIndex( dev, ocean.localWaveTexture, 'srv' ) : 0;
	const denseVelSrv = dv?.texture3D?.handle ? safeDescriptorIndex( dev, dv.texture3D, 'srv' ) : 0;

	const gasDensSrv = gas?.densityTexture3D?.handle ? safeDescriptorIndex( dev, gas.densityTexture3D, 'srv' ) : 0;
	const gasVelSrv = gas?.velocityTexture3D?.handle ? safeDescriptorIndex( dev, gas.velocityTexture3D, 'srv' ) : 0;
	const gasTableSrv = gas?.indirectionBuffer?.handle ? safeDescriptorIndex( dev, gas.indirectionBuffer, 'srv' ) : 0;
	const gasBricksSrv = gas?.activeBricksBuffer?.handle ? safeDescriptorIndex( dev, gas.activeBricksBuffer, 'srv' ) : 0;
	const gasCounterSrv = gas?.brickCounterBuffer?.handle ? safeDescriptorIndex( dev, gas.brickCounterBuffer, 'srv' ) : 0;

	const pbfPosSrv = solver._pbfField?.positionsBuffer?.handle ? safeDescriptorIndex( dev, solver._pbfField.positionsBuffer, 'srv' ) : 0;
	const pbfVelSrv = solver._pbfField?.velocitiesBuffer?.handle ? safeDescriptorIndex( dev, solver._pbfField.velocitiesBuffer, 'srv' ) : 0;
	const meshVertSrv = solver._meshSurface?.buffer?.handle ? safeDescriptorIndex( dev, solver._meshSurface.buffer, 'srv' ) : 0;
	const meshOrPbfCount = solver.shape === ParticleEmitterShape.PBF_SPLASH
		? Math.max( 0, Math.trunc( Number( solver._pbfField?.particleCount ?? 0 ) ) )
		: ( solver._meshSurface?.triCount ?? 0 );
	const ctxFlags = ( stepCtx.reversedZ !== false ? 1 : 0 ) | ( gNormSrv > 0 ? 2 : 0 );

	const impCandSrv = solver.importanceEmitterMap?.candidatesBuffer?.handle
		? safeDescriptorIndex( dev, solver.importanceEmitterMap.candidatesBuffer, 'srv' ) : 0;
	const impCounterSrv = solver.importanceEmitterMap?.counterBuffer?.handle
		? safeDescriptorIndex( dev, solver.importanceEmitterMap.counterBuffer, 'srv' ) : 0;
	const evInBufSrv = solver.consumeEventBus?.eventsBuffer?.handle
		? safeDescriptorIndex( dev, solver.consumeEventBus.eventsBuffer, 'srv' ) : 0;
	const evInCounterSrv = solver.consumeEventBus?.counterBuffer?.handle
		? safeDescriptorIndex( dev, solver.consumeEventBus.counterBuffer, 'srv' ) : 0;
	const evOutBufUav = solver.emitEventBus?.eventsBuffer?.handle
		? safeDescriptorIndex( dev, solver.emitEventBus.eventsBuffer, 'uav' ) : 0;
	const evOutCounterUav = solver.emitEventBus?.counterBuffer?.handle
		? safeDescriptorIndex( dev, solver.emitEventBus.counterBuffer, 'uav' ) : 0;
	const evOutMax = solver.emitEventBus?.maxEvents ?? 0;

	const baseConstants = [
		frameSrv, particleUav, deadUav, aliveCurSrv,
		aliveNextUav, counterUav, argsUav, solver.maxParticles,
		requestedEmit, frameSeed, forceFlags, solver.shape,
		depthSrv, gNormSrv, colliderSrv, solver._colliderCount,
		oceanDispSrv, oceanGfSrv, localWaveSrv, denseVelSrv,
		gasDensSrv, gasVelSrv, gasTableSrv, gasBricksSrv,
		gasCounterSrv, pbfPosSrv, pbfVelSrv, meshVertSrv,
		meshOrPbfCount, ctxFlags, 0, 0,
		auxUav, tlasSrv, impCandSrv, impCounterSrv,
		evInBufSrv, evInCounterSrv, evOutBufUav, evOutCounterUav,
		evOutMax, solver.eventSpawnMultiplier, solver.eventLocationDivisor, auxUav > 0 ? 1 : 0,
	];

	if ( solver._needsInitDeadList ) {

		const initBarriers = [
			{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.particles, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.deadList, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.counter, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
		];
		if ( solver._buffers.aux?.handle ) initBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._buffers.aux, state: ResourceState.UNORDERED_ACCESS } );
		encoder.barrier( initBarriers );
		encoder.dispatchCompute( {
			pipeline: solver._pipelines.initDeadList,
			workgroups: [ Math.ceil( solver.maxParticles / 256 ), 1, 1 ],
			constants: baseConstants,
			explicitSync: true,
		} );
		solver._needsInitDeadList = false;

	}

	// 1. KickoffUpdateCS
	const kickBarriers = [
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.frameBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.counter, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.counter },
	];
	if ( evInCounterSrv > 0 ) kickBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver.consumeEventBus.counterBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	encoder.barrier( kickBarriers );
	encoder.dispatchCompute( {
		pipeline: solver._pipelines.kickoff,
		workgroups: [ 1, 1, 1 ],
		constants: baseConstants,
		explicitSync: true,
	} );

	// 2. EmitCS (ExecuteIndirect at byte offset 0)
	const preEmitBarriers = [
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.indirectArgs, state: ResourceState.INDIRECT_ARGUMENT },
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.particles, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.deadList, state: ResourceState.SHADER_READ_NON_PIXEL },
		{ kind: BarrierKind.TRANSITION, buffer: aliveNextBuf, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.counter },
	];
	if ( solver._buffers.aux?.handle ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._buffers.aux, state: ResourceState.UNORDERED_ACCESS } );
	if ( oceanDispSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, texture: ocean.displacementTexture, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( oceanGfSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, texture: ocean.gradientFoamTexture, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( localWaveSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, texture: ocean.localWaveTexture, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gasDensSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, texture: gas.densityTexture3D, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gasVelSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, texture: gas.velocityTexture3D, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gasTableSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: gas.indirectionBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gasBricksSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: gas.activeBricksBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gasCounterSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: gas.brickCounterBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( pbfPosSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._pbfField.positionsBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( pbfVelSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._pbfField.velocitiesBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( meshVertSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._meshSurface.buffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( impCandSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver.importanceEmitterMap.candidatesBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( impCounterSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver.importanceEmitterMap.counterBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( evInBufSrv > 0 ) preEmitBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver.consumeEventBus.eventsBuffer, state: ResourceState.SHADER_READ_NON_PIXEL } );

	const emitConstants = baseConstants.slice();
	emitConstants[ 2 ] = deadSrv;
	encoder.barrier( preEmitBarriers );
	encoder.executeIndirect( {
		kind: 'compute',
		pipeline: solver._pipelines.emit,
		argsBuffer: solver._buffers.indirectArgs,
		argsOffsetBytes: 0,
		maxCommandCount: 1,
		constants: emitConstants,
		explicitSync: true,
	} );

	// 3. SimulateCS (ExecuteIndirect at byte offset 16)
	const preSimBarriers = [
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.deadList, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.TRANSITION, buffer: aliveCurBuf, state: ResourceState.SHADER_READ_NON_PIXEL },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.particles },
		{ kind: BarrierKind.UAV, buffer: aliveNextBuf },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.counter },
	];
	if ( solver._buffers.aux?.handle ) preSimBarriers.push( { kind: BarrierKind.UAV, buffer: solver._buffers.aux } );
	if ( depthSrv > 0 ) preSimBarriers.push( { kind: BarrierKind.TRANSITION, texture: stepCtx.sceneDepth, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( gNormSrv > 0 ) preSimBarriers.push( { kind: BarrierKind.TRANSITION, texture: stepCtx.gBufferNormal, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( colliderSrv > 0 ) preSimBarriers.push( { kind: BarrierKind.TRANSITION, buffer: solver._buffers.colliders, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( denseVelSrv > 0 ) preSimBarriers.push( { kind: BarrierKind.TRANSITION, texture: dv.texture3D, state: ResourceState.SHADER_READ_NON_PIXEL } );
	if ( evOutBufUav > 0 ) {

		preSimBarriers.push(
			{ kind: BarrierKind.TRANSITION, buffer: solver.emitEventBus.eventsBuffer, state: ResourceState.UNORDERED_ACCESS },
			{ kind: BarrierKind.TRANSITION, buffer: solver.emitEventBus.counterBuffer, state: ResourceState.UNORDERED_ACCESS },
		);

	}

	encoder.barrier( preSimBarriers );
	encoder.executeIndirect( {
		kind: 'compute',
		pipeline: solver._pipelines.simulate,
		argsBuffer: solver._buffers.indirectArgs,
		argsOffsetBytes: 16,
		maxCommandCount: 1,
		constants: baseConstants,
		explicitSync: true,
	} );

	// 4. FinishUpdateCS: commit aliveNext -> aliveCur & build direct Mesh (offset 32) + Indirect Cull (offset 48) args
	encoder.barrier( [
		{ kind: BarrierKind.TRANSITION, buffer: solver._buffers.indirectArgs, state: ResourceState.UNORDERED_ACCESS },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.counter },
		{ kind: BarrierKind.UAV, buffer: solver._buffers.particles },
		{ kind: BarrierKind.UAV, buffer: aliveNextBuf },
	] );
	encoder.dispatchCompute( {
		pipeline: solver._pipelines.finish,
		workgroups: [ 1, 1, 1 ],
		constants: baseConstants,
		explicitSync: true,
	} );

	solver._aliveIdx = 1 - solver._aliveIdx;
	return true;

}
