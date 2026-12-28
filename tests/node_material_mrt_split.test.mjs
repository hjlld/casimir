import test from 'node:test';
import assert from 'node:assert/strict';
import { BlendMode, GpuTextureFormat } from '@casimir-gpu/gpu';
import {
	BoxGeometry,
	DirectionalLight,
	Mesh,
	PerspectiveCamera,
	Scene,
} from '@casimir-gpu/three';
import {
	HLSLNodeBuilder,
	MeshBasicNodeMaterial,
	MeshStandardNodeMaterial,
	color,
	float,
	mix,
	uv,
} from '@casimir-gpu/three/tsl';
import { GpuResourceCache } from '../packages/three/src/renderer/GpuResourceCache.mjs';
import { NodeMaterialRuntime } from '../packages/three/src/renderer/NodeMaterialRuntime.mjs';
import { canNodeMaterialMrtSplit } from '../packages/three/src/tsl/HLSLNodeMrtHelper.mjs';
import { forwardPass } from '../packages/three/src/internal/renderer/NativeRendererDraw.mjs';

function createMockNodeDevice() {

	let handle = 1;
	const createdPipelines = [];
	const shaders = new Map();
	return {
		createdPipelines,
		pumpFrame() {},
		getLastError: () => ( { seq: 0 } ),
		createBuffer: ( desc ) => ( { handle: handle ++, desc } ),
		writeBuffer: () => true,
		createShaderModule( desc ) {

			const res = { handle: handle ++, desc };
			shaders.set( res, desc.source );
			return res;

		},
		async waitForShader( shader ) {

			return { diagnostic: { ok: true, shaderHandle: shader.handle } };

		},
		getShaderReflection( shader ) {

			const src = shaders.get( shader ) || '';
			const block = src.match( /cbuffer\s+CasimirNodeUniforms\s*:\s*register\(\s*b0\s*\)\s*\{([\s\S]*?)\};/ )?.[ 1 ] || '';
			const vars = [];
			let offset = 0;
			for ( const m of block.matchAll( /\b(float4x4|float3x3|float4|float3|float2|float|uint)\s+([A-Za-z0-9_]+)\s*;/g ) ) {

				const [ , hlslType, name ] = m;
				const spec = hlslType === 'float4x4' ? { sizeBytes: 64, varType: 'float', rows: 4, columns: 4 }
					: hlslType === 'float3x3' ? { sizeBytes: 48, varType: 'float', rows: 3, columns: 3 }
						: hlslType === 'float4' ? { sizeBytes: 16, varType: 'float', rows: 1, columns: 4 }
							: hlslType === 'float3' ? { sizeBytes: 12, varType: 'float', rows: 1, columns: 3 }
								: hlslType === 'float2' ? { sizeBytes: 8, varType: 'float', rows: 1, columns: 2 }
									: hlslType === 'uint' ? { sizeBytes: 4, varType: 'uint', rows: 1, columns: 1 }
										: { sizeBytes: 4, varType: 'float', rows: 1, columns: 1 };
				if ( spec.sizeBytes >= 16 && ( offset & 15 ) !== 0 ) offset = ( offset + 15 ) & ~ 15;
				vars.push( { name, startOffset: offset, ...spec, elements: 1 } );
				offset += spec.sizeBytes;

			}

			return {
				ok: true,
				inputs: [],
				cbuffers: [ { name: 'CasimirNodeUniforms', bindPoint: 0, sizeBytes: Math.max( 64, ( offset + 15 ) & ~ 15 ), vars } ],
			};

		},
		createGraphicsPipeline( desc ) {

			const res = { handle: handle ++, desc };
			createdPipelines.push( res );
			return res;

		},
		destroy: () => true,
	};

}

test( 'TSL NodeMaterial splitLighting defaults to false and preserves 1-RT forward lowering', () => {

	const standard = new MeshStandardNodeMaterial();
	assert.equal( standard.splitLighting, false );
	assert.equal( canNodeMaterialMrtSplit( standard ), false );

	const builder = new HLSLNodeBuilder( new Mesh( new BoxGeometry(), standard ), {} );
	builder.camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	builder.build();
	assert.match( builder.fragmentShader, /float4 color : SV_Target0;/ );
	assert.doesNotMatch( builder.fragmentShader, /SV_Target1/ );

} );

test( 'TSL NodeMaterial splitLighting: true lowers 4-RT MRT PBR G-Buffer + motion vectors and -1.0 unlit sentinel', () => {

	const pbrMat = new MeshStandardNodeMaterial( { splitLighting: true } );
	pbrMat.colorNode = mix( color( 0xffffff ), color( 0xd8a24a ), uv().x );
	pbrMat.roughnessNode = float( 0.28 );
	pbrMat.metalnessNode = float( 0.85 );
	pbrMat.emissiveNode = color( 0x221100 );
	assert.equal( pbrMat.splitLighting, true );
	assert.equal( canNodeMaterialMrtSplit( pbrMat ), true );

	const pbrBuilder = new HLSLNodeBuilder( new Mesh( new BoxGeometry(), pbrMat ), {} );
	pbrBuilder.mrtSplitLighting = true;
	pbrBuilder.camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	pbrBuilder.build();

	assert.match( pbrBuilder.vertexShader, /float4x4 casimirCurrUnjitteredVP;/ );
	assert.match( pbrBuilder.vertexShader, /float4x4 casimirPrevUnjitteredVP;/ );
	assert.match( pbrBuilder.vertexShader, /float4x4 casimirPrevModelMatrix;/ );
	assert.match( pbrBuilder.vertexShader, /output\.casimirStableClip = mul\( casimirCurrUnjitteredVP/ );
	assert.match( pbrBuilder.vertexShader, /output\.casimirPrevStableClip = mul\( casimirPrevUnjitteredVP/ );
	assert.match( pbrBuilder.fragmentShader, /float4 color : SV_Target0;/ );
	assert.match( pbrBuilder.fragmentShader, /float4 normalRoughness : SV_Target1;/ );
	assert.match( pbrBuilder.fragmentShader, /float4 albedoMetallic : SV_Target2;/ );
	assert.match( pbrBuilder.fragmentShader, /float2 motion : SV_Target3;/ );
	assert.match( pbrBuilder.fragmentShader, /output\.motion = casimirPrevUv - casimirCurrUv;/ );

	// Unlit MeshBasicNodeMaterial with splitLighting: true writes -1.0 passthrough sentinel into SV_Target1.w
	const unlitMat = new MeshBasicNodeMaterial( { splitLighting: true } );
	unlitMat.colorNode = color( 0x00ffcc );
	const unlitBuilder = new HLSLNodeBuilder( new Mesh( new BoxGeometry(), unlitMat ), {} );
	unlitBuilder.mrtSplitLighting = true;
	unlitBuilder.camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	unlitBuilder.build();
	assert.match( unlitBuilder.fragmentShader, /-1\.0/ );

	// Transparent NodeMaterials are excluded from opaque 4-RT MRT Split-Lighting
	const transMat = new MeshStandardNodeMaterial( { splitLighting: true, transparent: true } );
	assert.equal( canNodeMaterialMrtSplit( transMat ), false );

} );

test( 'NodeMaterialRuntime compiles dual 1-RT/4-RT PSOs for splitLighting: true and batches into single MRT pass', async () => {

	const device = createMockNodeDevice();
	const cache = new GpuResourceCache( device );
	const fakeRenderer = {
		device,
		cache,
		_uniforms: new Map(),
		_uniformEntries: new Set(),
		_previousModels: new Map(),
	};
	const runtime = new NodeMaterialRuntime( device, cache, fakeRenderer );
	fakeRenderer.nodeMaterials = runtime;

	const scene = new Scene();
	scene.add( new DirectionalLight( 0xffffff, 3.0 ) );
	const camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	camera.updateMatrixWorld();
	camera.updateProjectionMatrix();

	const splitMat = new MeshStandardNodeMaterial( { splitLighting: true } );
	splitMat.colorNode = color( 0xdd8844 );
	const forwardMat = new MeshStandardNodeMaterial( { splitLighting: false } );
	forwardMat.colorNode = color( 0x4488dd );

	const splitMesh = new Mesh( new BoxGeometry(), splitMat );
	const forwardMesh = new Mesh( new BoxGeometry(), forwardMat );
	scene.add( splitMesh );
	scene.add( forwardMesh );
	scene.updateMatrixWorld();

	await runtime.ready( scene, camera );
	assert.equal( runtime.hasMrtVariant( splitMat ), true );
	assert.equal( runtime.hasMrtVariant( forwardMat ), false );
	assert.equal( device.createdPipelines.length, 3 );

	const mrtPso = device.createdPipelines.find( ( p ) => Array.isArray( p.desc.colorFormats ) );
	assert.ok( mrtPso, 'Expected 4-RT colorFormats PSO for splitLighting: true NodeMaterial' );
	assert.deepEqual( mrtPso.desc.colorFormats, [
		GpuTextureFormat.RGBA16_FLOAT,
		GpuTextureFormat.RGBA16_FLOAT,
		GpuTextureFormat.RGBA8_UNORM,
		GpuTextureFormat.RG16_FLOAT,
	] );
	assert.equal( mrtPso.desc.blendMode, BlendMode.OPAQUE );

	const geom = cache.getGeometry( splitMesh );
	const vp = new Float32Array( 16 );
	vp[ 0 ] = vp[ 5 ] = vp[ 10 ] = vp[ 15 ] = 1;
	const splitFrame = {
		scene, camera, time: 0.5, deltaSeconds: 1 / 60,
		viewProj: vp, unjitteredViewProj: vp, previousUnjitteredViewProj: vp,
		lights: { srvIndex: 0, count: 1 },
		mrtActive: true, splitLightingActive: true,
		opaqueObjects: [ splitMesh, forwardMesh ],
		transparentObjects: [],
	};

	const drawMrt = runtime.prepareDraw( fakeRenderer, splitMesh, splitMat, geom, splitFrame, true );
	assert.equal( drawMrt.pipeline, mrtPso );
	const drawFwdToggle = runtime.prepareDraw(
		fakeRenderer, splitMesh, splitMat, geom, { ...splitFrame, splitLightingActive: false }, true );
	assert.notEqual( drawFwdToggle.pipeline, mrtPso, 'Disabling Split-Lighting falls back to 1-RT forward PSO' );

	// Verify forwardPass clears normalRoughness.a to -1.0 sentinel and batches splitMesh into the 4-RT pass
	const renderPasses = [];
	const drawCalls = [];
	const encoder = {
		beginRenderPass( desc ) {

			renderPasses.push( { desc, draws: [] } );

		},
		setViewportScissor() {},
		drawIndexed( cmd ) {

			renderPasses.at( - 1 ).draws.push( cmd.pipeline );
			drawCalls.push( cmd.pipeline );

		},
		endRenderPass() {},
	};
	const fullRenderer = {
		...fakeRenderer,
		_frameGeometryRecords: new Map(),
		renderWidth: 64, renderHeight: 64,
		viewport: { x: 0, y: 0, width: 64, height: 64 },
		scissor: { x: 0, y: 0, width: 64, height: 64 },
		clearColor: 0x000000, clearAlpha: 1,
		_frameTarget: { handle: 100, width: 64, height: 64 },
		_depthTarget: { handle: 101, width: 64, height: 64 },
		gBuffer: {
			mode: 'mrt',
			normalRoughness: { handle: 102 },
			albedoMetallic: { handle: 103 },
			motionVectors: { handle: 104 },
		},
		_currentFrame: splitFrame,
		_renderState: {},
		info: { render: { calls: 0, triangles: 0 } },
	};

	forwardPass( fullRenderer, encoder, 'opaque' );
	assert.equal( renderPasses.length, 2 );
	assert.equal( renderPasses[ 0 ].desc.colors.length, 1 );
	assert.equal( renderPasses[ 0 ].desc.colors[ 0 ].loadOp, 'clear' );
	assert.equal( renderPasses[ 0 ].draws.length, 1 );
	assert.notEqual( renderPasses[ 0 ].draws[ 0 ], mrtPso );
	assert.equal( renderPasses[ 1 ].desc.colors.length, 4 );
	assert.equal( renderPasses[ 1 ].desc.colors[ 0 ].loadOp, 'load' );
	assert.equal( renderPasses[ 1 ].desc.depth.loadOp, 'load' );
	assert.equal( renderPasses[ 1 ].desc.colors[ 1 ].loadOp, 'clear' );
	assert.deepEqual( renderPasses[ 1 ].desc.colors[ 1 ].clear, [ 0.5, 0.5, 1.0, - 1.0 ] );
	assert.deepEqual( renderPasses[ 1 ].draws, [ mrtPso ] );

	runtime.dispose();
	cache.dispose();

} );
