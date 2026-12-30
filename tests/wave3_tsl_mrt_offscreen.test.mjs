import assert from 'node:assert/strict';
import test from 'node:test';
import {
	BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CubeTexture, DepthTexture,
	DirectionalLight, FloatType, GreaterCompare, HalfFloatType, Mesh,
	MeshStandardNodeMaterial, NativeRenderer, PerspectiveCamera, RenderTarget,
	Scene, StorageTexture, Texture,
} from '@casimir-gpu/three';
import { GpuMipmapCompute, ensureRenderTargetResources, recordOffscreenView } from '@casimir-gpu/three/renderer';
import {
	HLSLNodeBuilder, HLSLNodeFunction, cubeTexture, float, mrt, output, reflectVector,
	texture, textureStore, uvec2, uv, vec4,
} from '@casimir-gpu/three/tsl';
import LightsNode from '../packages/three/src/upstream/nodes/lighting/LightsNode.mjs';
import { TextureUsage } from '@casimir-gpu/gpu';
import { UpscalerPass } from '../packages/three/addons/vendor/UpscalerPass.mjs';
import { SHADOW_MAP_CSM_HLSL } from '../packages/three/addons/passes/ShadowMapPass.mjs';

test( 'Wave 3 D-01 + D-02: HLSLNodeBuilder lowers MRTNode, cubeTexture, SampleBias, compare GREATER, storageTexture, and Texture2D hlslFn params', () => {

	const cam = new PerspectiveCamera( 60, 1, 0.1, 100 );
	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	geo.setAttribute( 'normal', new BufferAttribute( new Float32Array( [ 0, 0, 1, 0, 0, 1, 0, 0, 1 ] ), 3 ) );
	geo.setAttribute( 'uv', new BufferAttribute( new Float32Array( [ 0, 0, 1, 0, 0, 1 ] ), 2 ) );

	const map = new Texture();
	map.anisotropy = 8;
	map.wrapS = map.wrapT = ClampToEdgeWrapping;
	const cube = new CubeTexture();
	const mat = new MeshStandardNodeMaterial();
	mat.colorNode = texture( map, uv() ).bias( - 0.5 ).rgb.add( cubeTexture( cube, reflectVector, 2 ).rgb );
	mat.mrtNode = mrt( { output, path: vec4( 1, 2, 3, 4 ) } );

	const mesh = new Mesh( geo, mat );
	const builder = new HLSLNodeBuilder( mesh, { reversedDepthBuffer: true } );
	builder.camera = cam;
	builder.build();

	assert.equal( builder.fragmentShader.includes( 'register( s6, space4 )' ), true );
	assert.equal( builder.fragmentShader.includes( 'CasimirTextureSampleBias(' ), true );
	assert.equal( builder.fragmentShader.includes( 'CasimirAnisoClampSampler' ), true );
	assert.equal( builder.fragmentShader.includes( 'CasimirCubeSampleLevel(' ), true );
	assert.equal( builder.fragmentShader.includes( 'SV_Target0' ), true );
	assert.equal( builder.fragmentShader.includes( 'SV_Target1' ), true );

	// Compare GREATER sampler selection
	const depthTex = new DepthTexture( 64, 64 );
	depthTex.compareFunction = GreaterCompare;
	const cmpSnippet = builder.generateTextureCompare( depthTex, 'shadowTex', 'uv0', '0.5' );
	assert.equal( cmpSnippet.includes( 'CasimirCmpGreaterSampler' ), true );

	// StorageTexture store/load lowering
	const storeSnippet = builder.generateTextureStore( new StorageTexture( 16, 16 ), 'st', 'uint2(0,0)', null, 'float4(1,0,0,1)' );
	assert.equal( storeSnippet.includes( 'CasimirStorageTextureStore(' ), true );

	// hlslFn accepting Texture2D and SamplerState
	const fn = new HLSLNodeFunction( 'float4 sampleCustom( Texture2D tex, SamplerState samp, float2 p ) { return tex.Sample( samp, p ); }' );
	assert.equal( fn.inputs.length, 3 );
	assert.equal( fn.inputs[ 0 ].type, 'texture' );
	assert.equal( fn.inputs[ 1 ].type, 'sampler' );

} );

test( 'Wave 3 D-07 + E-13: AnalyticLightNode honors custom light.shadow.shadowNode even when renderer.shadowMap.enabled is false', () => {

	const scene = new Scene();
	const light = new DirectionalLight( 0xffffff, 2 );
	light.castShadow = true;
	light.shadow.shadowNode = float( 0.25 );
	scene.add( light );

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
	geo.setAttribute( 'normal', new BufferAttribute( new Float32Array( [ 0, 0, 1, 0, 0, 1, 0, 0, 1 ] ), 3 ) );
	const mat = new MeshStandardNodeMaterial( { color: 0x888888 } );
	const mesh = new Mesh( geo, mat );
	scene.add( mesh );

	const builder = new HLSLNodeBuilder( mesh, { reversedDepthBuffer: true, lighting: { enabled: true }, shadowMap: { enabled: false } } );
	builder.scene = scene;
	builder.camera = new PerspectiveCamera( 60, 1, 0.1, 100 );
	builder.lightsNode = new LightsNode().setLights( [ light ] );
	builder.build();
	assert.equal( builder.fragmentShader.includes( '0.25' ), true );
	assert.equal( builder.vertexShader.includes( 'casimirJitter' ), true );
	assert.equal( SHADOW_MAP_CSM_HLSL.includes( 'CasimirSampleShadowMapCSM' ), true );

} );

test( 'Wave 3 D-04 + E-23 + E-11: ensureRenderTargetResources honors count/type/STORAGE/depthBuffer=false and GpuMipmapCompute supports Texture2DArray', () => {

	let next = 1;
	const created = [];
	const mockDevice = {
		isNative: true,
		createTexture( desc ) { const t = { handle: next ++, ...desc }; created.push( t ); return t; },
		destroy() {},
	};

	const rt = new RenderTarget( 128, 64, { count: 2, type: FloatType, depthBuffer: false } );
	const bundle = ensureRenderTargetResources( mockDevice, rt );
	assert.equal( bundle.colors.length, 2 );
	assert.equal( bundle.depth, null );
	assert.equal( ( bundle.color.usage & TextureUsage.STORAGE ) !== 0, true );
	assert.equal( rt.textures[ 1 ].gpuResource, bundle.colors[ 1 ] );

	// GpuMipmapCompute array dispatch
	const dispatches = [];
	const mipDevice = {
		getDescriptorIndex( _res, view, mip ) { return ( view === 'uav' ? 100 : 10 ) + mip; },
		createCommandEncoder() {
			return {
				dispatchCompute( d ) { dispatches.push( d ); return this; },
				submit() { return true; },
			};
		},
	};
	const mipGen = new GpuMipmapCompute( mipDevice );
	mipGen.pipelines.set( 'rgba16float:array', { pipeline: { handle: 55 } } );
	mipGen.generate( { handle: 9, arrayLayers: 6 }, 'rgba16float', 64, 64, { baseArrayLayer: 2, layerCount: 2, mipCount: 3 } );
	assert.equal( dispatches.length, 2 );
	assert.deepEqual( dispatches[ 0 ].workgroups, [ 4, 4, 2 ] );
	assert.equal( dispatches[ 0 ].constants[ 4 ], 2 );
	assert.equal( dispatches[ 0 ].constants[ 5 ], 2 );

} );

test( 'Wave 3 D-16: UpscalerPass supports reset(), manageRenderScale=false, temporalJitter=false, external guides, and skippedReason', () => {

	class TestUpscaler extends UpscalerPass {
		isSupported() { return true; }
	}
	const calls = [];
	const renderer = {
		renderWidth: 640, renderHeight: 360, reversedDepthBuffer: true,
		device: { isNative: true },
		renderGraph: { passes: [], insertPassBefore() {}, addPass() {}, removePass() {} },
		setRenderScale( s ) { calls.push( [ 'scale', s ] ); },
		setJitter( x, y ) { calls.push( [ 'jitter', x, y ] ); },
		clearJitter() { calls.push( [ 'clearJitter' ] ); },
	};
	const customDepth = { handle: 201 };
	const customMvec = { handle: 202 };
	const pass = new TestUpscaler( {
		manageRenderScale: false,
		temporalJitter: false,
		guides: { depth: customDepth, motionVectors: customMvec },
	} );
	pass.attach( renderer );
	pass.beforeRender( { renderer } );
	assert.equal( calls.length, 0 );

	const denoiserCalls = [];
	const encoder = { runDenoiserPass( d ) { denoiserCalls.push( d ); } };
	const state = { colorTarget: { handle: 10 }, displayTarget: { handle: 11, width: 1280, height: 720 } };
	pass.record( encoder, { renderer, renderState: state } );
	assert.equal( denoiserCalls.length, 1 );
	assert.equal( denoiserCalls[ 0 ].depth, customDepth );
	assert.equal( denoiserCalls[ 0 ].mvec, customMvec );
	assert.equal( denoiserCalls[ 0 ].resetHistory, true );

	pass.record( encoder, { renderer, renderState: state } );
	assert.equal( denoiserCalls[ 1 ].resetHistory, false );
	pass.reset();
	pass.record( encoder, { renderer, renderState: state } );
	assert.equal( denoiserCalls[ 2 ].resetHistory, true );

} );
