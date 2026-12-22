import assert from 'node:assert/strict';
import test from 'node:test';
import { GpuTextureFormat } from '../packages/gpu/index.mjs';
import { ATROUS_COMPOSE_SHADER } from '../packages/three/addons/passes/ATrousDenoiseShader.mjs';
import { BloomPass } from '../packages/three/addons/passes/BloomPass.mjs';
import { DOF_BOKEH_SOURCE, DOF_PREFILTER_SOURCE, DOWNSAMPLE_SOURCE } from '../packages/three/addons/passes/PostShaders.mjs';
import { builtinVariant } from '../packages/three/src/renderer/BuiltinPipelines.mjs';
import { RasterGBufferPipeline } from '../packages/three/src/gbuffer/RasterGBufferPipeline.mjs';
import { GBufferPipeline } from '../packages/three/src/renderer/GBufferPipeline.mjs';
import { RenderGraph } from '../packages/three/src/renderer/RenderGraph.mjs';
import { Matrix4, PerspectiveCamera } from '../packages/three/index.mjs';

function smoothstep( edge0, edge1, value ) {

	const t = Math.max( 0, Math.min( 1, ( value - edge0 ) / ( edge1 - edge0 ) ) );
	return t * t * ( 3 - 2 * t );

}

test('ATrous protection darkens ordinary occluded surfaces and preserves HDR emission', () => {

	const normal = smoothstep( 1, 2.5, 0.5 ), emissive = smoothstep( 1, 2.5, 5 );
	const shadow = ( protection ) => ( 0.10 + ( 1 - 0.10 ) * 0 ) * ( 1 - protection ) + protection;
	const ao = ( protection ) => ( 0.25 + ( 1 - 0.25 ) * 0 ) * ( 1 - protection ) + protection;
	assert.ok( Math.abs( 0.5 * shadow( normal ) * ao( normal ) - 0.0125 ) < 1e-8 );
	assert.equal( 5 * shadow( emissive ) * ao( emissive ), 5 );
	assert.match( ATROUS_COMPOSE_SHADER, /smoothstep\(1\.0f, 2\.5f, peak\)/ );
	assert.match( ATROUS_COMPOSE_SHADER, /lerp\(lerp\(0\.10f, 1\.0f, shadow\), 1\.0f,\s+protectEmissive\)/ );
	assert.match( ATROUS_COMPOSE_SHADER, /lerp\(lerp\(0\.25f, 1\.0f, ao\), 1\.0f, protectEmissive\)/ );

} );

test('Bloom lifetimes follow pass order and only disjoint equal-size resources alias', () => {

	const descriptions = [];
	const device = {
		createTransientTexture( desc ) { descriptions.push( desc ); return { handle: descriptions.length }; },
		createTexture() { return { handle: 100 }; }, destroy() { return true; },
	};
	const bloom = new BloomPass();
	bloom.device = device;
	bloom.pool = { dispose() {}, create( _name, desc ) {
		descriptions.push( desc ); return { handle: descriptions.length + 100 };
	} };
	bloom._ensureResources( 640, 480 );
	assert.equal( descriptions.length, 7 );
	assert.deepEqual( descriptions.slice( 0, 7 ).map( ( entry ) => [
		entry.lifetimeStartPass, entry.lifetimeEndPass ] ), [
		[ 0, 6 ], [ 1, 5 ], [ 2, 4 ], [ 3, 4 ], [ 4, 5 ], [ 5, 6 ], [ 6, 7 ],
	] );
	const groups = new Map();
	for ( const entry of descriptions.slice( 0, 7 ) ) {

		for ( const prior of groups.get( entry.aliasGroup ) || [] ) {
			assert.ok( entry.lifetimeEndPass < prior.lifetimeStartPass ||
				prior.lifetimeEndPass < entry.lifetimeStartPass );
		}
		groups.set( entry.aliasGroup, [ ...( groups.get( entry.aliasGroup ) || [] ), entry ] );

	}
	assert.equal( groups.size, 7 );

} );

test('Bloom soft-knee threshold response is continuous at both knee boundaries', () => {

	const response = ( luma, threshold, knee ) => {

		const width = Math.max( knee, 1e-5 );
		const soft = Math.max( 0, Math.min( 2 * width, luma - threshold + width ) );
		return Math.max( soft * soft / ( 4 * width ), luma - threshold ) / Math.max( luma, 1e-4 );

	};
	assert.ok( Math.abs( response( 0.5, 1, 0.5 ) ) < 1e-12 );
	const below = response( 1.5 - 1e-6, 1, 0.5 ), above = response( 1.5 + 1e-6, 1, 0.5 );
	assert.ok( Math.abs( above - below ) < 2e-6 );
	assert.match( DOWNSAMPLE_SOURCE, /knee \* knee \/ max\(4\.0f \* softKnee/ );
	assert.match( DOWNSAMPLE_SOURCE, /response \/ max\(perceptualLuma/ );

} );

test('Depth of field uses a continuous half-pixel circle-of-confusion cutoff', () => {

	assert.match( DOF_PREFILTER_SOURCE, /max\(0\.0f,\s*abs\(raw\)\s*-\s*0\.5f\)/ );
	assert.match( DOF_BOKEH_SOURCE, /if \(maxTileCoc <= 0\.25f\)/ );
	assert.doesNotMatch( DOF_PREFILTER_SOURCE, /focusTolerance|focus \* 0\.20f/ );

} );

test('Raster G-buffer compiles four targets, aligned streams, and instance motion', async () => {

	const shaders = [], pipelines = [];
	const device = {
		createShaderModule( desc ) { shaders.push( desc ); return { handle: shaders.length }; },
		async waitForShader( shader ) { return { diagnostic: { shaderHandle: shader.handle, ok: true } }; },
		createGraphicsPipeline( desc ) { pipelines.push( desc ); return { handle: pipelines.length }; },
		pumpFrame() {}, destroy() {},
	};
	const view = ( name, itemSize, stride ) => ( { name, itemSize, stride, attribute: {} } );
	const variant = builtinVariant( { attributes: new Map( [
		[ 'position', view( 'position', 3, 12 ) ], [ 'normal', view( 'normal', 3, 12 ) ],
		[ 'uv', view( 'uv', 2, 8 ) ],
	] ) } );
	const pipeline = new RasterGBufferPipeline( device, {} );
	pipeline.device = device;
	await pipeline._compileVariant( variant );
	assert.equal( pipelines.length, 3 );
	for ( const desc of pipelines ) {

		assert.deepEqual( Array.from( desc.colorFormats ), [ GpuTextureFormat.RGBA16_FLOAT,
			GpuTextureFormat.RGBA16_FLOAT, GpuTextureFormat.RG16_FLOAT, GpuTextureFormat.R32_FLOAT ] );
		assert.deepEqual( desc.inputStreams.map( ( stream ) => [ stream.semanticName, stream.inputSlot ] ),
			[ [ 'POSITION', 0 ], [ 'NORMAL', 1 ] ] );

	}
	assert.match( shaders[ 0 ].source, /RASTER_HAS_NORMAL/ );
	assert.match( shaders[ 0 ].source, /mul\(instance, world\)/ );
	assert.match( shaders[ 0 ].source, /previousInstances/ );
	assert.match( shaders[ 0 ].source, /unjitteredViewProj/ );
	assert.match( shaders[ 0 ].source, /mul\(unjitteredViewProj, worldPosition\)/ );
	assert.doesNotMatch( shaders[ 0 ].source, /float2 currentUv = clip\.xy/ );
	assert.match( shaders[ 1 ].source, /float depth : SV_TARGET3/ );

} );

test('GBuffer compiles hardware non-opaque culling beside the alpha-test path', async () => {

	const sources = [];
	const device = {
		createShaderModule( desc ) { sources.push( desc.source ); return { handle: sources.length }; },
		async waitForShader( shader ) { return { diagnostic: { shaderHandle: shader.handle, ok: true } }; },
		createComputePipeline() { return { handle: sources.length }; },
		pumpFrame() {}, destroy() {},
	};
	const pipeline = new GBufferPipeline( device, {} );
	await pipeline.compile();
	assert.match( sources[ 0 ], /RayQuery<RAY_FLAG_CULL_NON_OPAQUE>/ );
	assert.doesNotMatch( sources[ 0 ], /CandidateNonOpaqueTriangleHit/ );
	assert.match( sources[ 1 ], /CommitNonOpaqueTriangleHit/ );

} );

test('GBuffer primary mask ignores non-opaque sky instances', () => {

	const resources = [];
	const device = {
		createTexture( desc ) { const value = { ...desc, handle: resources.length + 1 }; resources.push( value ); return value; },
		getDescriptorIndex() { return 7; }, destroy() {},
	};
	const renderer = {
		_frameTarget: { width: 64, height: 64 }, renderWidth: 64, renderHeight: 64,
		_retiredTargets: [], info: { render: { frame: 0 } },
		accelerationStructures: { ensure: () => ( { tlas: {}, srvIndex: 3, instances: [
			{ mask: 0xff, flags: 0, blasRecord: { descriptor: { opaque: true } } },
			{ mask: 0x04, flags: 1, blasRecord: { descriptor: { opaque: false } } },
		] } ) },
	};
	const pipeline = new GBufferPipeline( device, renderer );
	pipeline.compiled = { opaque: { pipeline: { kind: 'opaque' } }, alphaTest: { pipeline: { kind: 'alpha' } } };
	pipeline.table = { update() {}, commitHistory() {}, srvIndex: 4 };
	const camera = new PerspectiveCamera();
	camera.updateMatrixWorld();
	let dispatch = null;
	pipeline.record( { dispatchCompute( value ) { dispatch = value; } }, { scene: {}, camera } );
	assert.equal( dispatch.pipeline, pipeline.compiled.opaque.pipeline );
	assert.equal( pipeline._lastQueryVariant, 'opaque' );

} );

test('A pass initially disabled remains dynamically toggleable through pass.enabled', () => {

	let calls = 0;
	const graph = new RenderGraph( {}, { name: 'dynamic-toggle' } );
	const pass = { id: 'InitiallyDisabled', enabled: false, record() { calls ++; return this; } };
	graph.addPass( pass );
	const encoder = {};
	graph.record( encoder );
	assert.equal( calls, 0 );
	pass.enabled = true;
	graph.record( encoder );
	assert.equal( calls, 1 );

} );
