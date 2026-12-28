import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
	BoxGeometry,
	DirectionalLight,
	Mesh,
	MeshStandardMaterial,
	PerspectiveCamera,
	Scene,
	SpotLight,
} from '@casimir-gpu/three';
import { PBR_COMMON_BRDF_HLSL, PBR_COMMON_LIGHT_HLSL } from '../packages/three/src/renderer/PbrCommonHlsl.mjs';
import { packBuiltinDraw } from '../packages/three/src/renderer/BuiltinUniformEncoder.mjs';
import { BASIC_MRT_PS, STANDARD_MRT_PS } from '../packages/three/src/renderer/BuiltinPipelineShaders.mjs';
import { createLights } from '../packages/three/src/internal/renderer/NativeRendererLights.mjs';
import { RayTracingSceneTable } from '../packages/three/src/raytracing/RayTracingSceneTable.mjs';
import { RAY_TRACING_COMMON_HLSL } from '../packages/three/src/raytracing/RayTracingCommonHlsl.mjs';
import { VG_PBR_RESOLVE_HLSL } from '../packages/three/addons/virtual-geometry/VirtualGeometryResolveShaders.mjs';
import { VISBUF_RESOLVE_DECODE_HLSL } from '../packages/three/addons/virtual-geometry/VisBufferNodeTemplates.mjs';
import { parseCvgHeader } from '../packages/three/addons/virtual-geometry/CvgFormat.mjs';
import { UpscalerPass } from '../packages/three/addons/vendor/UpscalerPass.mjs';
import { ScreenSpaceBentNormalPass } from '../packages/three/addons/passes/ScreenSpaceBentNormalPass.mjs';
import { WorldRadianceCache } from '../packages/three/addons/passes/WorldRadianceCache.mjs';
import { DualChannelDenoiserPass } from '../packages/three/addons/passes/DualChannelDenoiserPass.mjs';
import { RadianceResolvePass } from '../packages/three/addons/passes/RadianceResolvePass.mjs';
import { CasimirRadiancePass } from '../packages/three/addons/passes/CasimirRadiancePass.mjs';
import {
	SkyAtmospherePass,
	evaluateAtmosphericSunTransmittance,
} from '../packages/three/addons/passes/SkyAtmospherePass.mjs';
import { DirectorStage } from '../packages/three/addons/director/DirectorStage.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

function envBrdfSplitSumJs( roughness, noV ) {

	const c0 = [ - 1.0, - 0.0275, - 0.572, 0.022 ];
	const c1 = [ 1.0, 0.0425, 1.04, - 0.04 ];
	const r = c0.map( ( v, i ) => roughness * v + c1[ i ] );
	const a004 = Math.min( r[ 0 ] * r[ 0 ], Math.pow( 2.0, - 9.28 * noV ) ) * r[ 0 ] + r[ 1 ];
	const fa = Math.max( 0, Math.min( 1, - 1.04 * a004 + r[ 2 ] ) );
	const fb = Math.max( 0, Math.min( 1, 1.04 * a004 + r[ 3 ] ) );
	return [ fa, fb ];

}

function evaluateMultiScatterJs( f0, roughness, noV ) {

	const [ fa, fb ] = envBrdfSplitSumJs( roughness, noV );
	const ess = Math.max( fa + fb, 1e-4 );
	const ems = Math.max( 0, Math.min( 1, 1.0 - ess ) );
	const fssEss = f0.map( ( c ) => c * fa + fb );
	const fAvg = f0.map( ( c ) => c + ( 1.0 - c ) * ( 1.0 / 21.0 ) );
	const fmsEms = fssEss.map( ( fss, i ) => ( fss * fAvg[ i ] * ems ) / Math.max( 1.0 - ems * fAvg[ i ], 1e-4 ) );
	return { fssEss, fmsEms };

}

function createMockGpuDevice( dxr11 = true ) {

	let nextHandle = 1;
	const writes = [];
	const dispatches = [];
	const destroyed = [];
	const device = {
		isNative: true,
		writes,
		dispatches,
		destroyed,
		getAdapterInfo: () => ( { features: { dxr11 } } ),
		pumpFrame() {},
		getLastError: () => ( { seq: 0 } ),
		createShaderModule: ( desc ) => ( { handle: nextHandle ++, desc } ),
		getShaderReflection: () => ( { cbuffers: [] } ),
		async waitForShader( shader ) {

			return { diagnostic: { ok: true, shaderHandle: shader.handle } };

		},
		createComputePipeline: ( desc ) => ( { handle: nextHandle ++, desc } ),
		createRayTracingPipeline: ( desc ) => ( { handle: nextHandle ++, desc } ),
		createTexture: ( desc ) => ( {
			handle: nextHandle ++,
			width: desc.width,
			height: desc.height,
			format: desc.format,
			isCube: desc.isCube === true,
			desc,
		} ),
		createBuffer: ( desc ) => ( {
			handle: nextHandle ++,
			sizeBytes: desc.sizeBytes,
			structureStride: desc.structureStride,
			desc,
		} ),
		writeBuffer( buffer, offset, data ) {

			writes.push( { buffer, offset, data } );
			return true;

		},
		writeTexture() {

			return true;

		},
		getDescriptorIndex: ( resource, view = 'srv', mip = 0 ) =>
			Number( resource?.handle || 0 ) * 8 + ( view === 'uav' ? 4 : 0 ) + Number( mip || 0 ),
		createCommandEncoder() {

			return {
				barrier() {

					return this;

				},
				dispatchCompute( desc ) {

					dispatches.push( desc );
					return this;

				},
				submit() {

					return true;

				},
			};

		},
		destroy( resource ) {

			destroyed.push( resource );
			return true;

		},
	};
	return device;

}

test( 'Radiance 1: Fdez-Aguera / Turquin multi-scatter GGX satisfies white-furnace energy conservation', () => {

	assert.match( PBR_COMMON_LIGHT_HLSL, /casimirEvaluateMultiScatterBrdf/ );
	assert.doesNotMatch( PBR_COMMON_BRDF_HLSL, /0\.08f,\s*0\.09f,\s*0\.11f/ );

	for ( const roughness of [ 0.04, 0.15, 0.35, 0.6, 0.85, 1.0 ] ) {

		for ( const noV of [ 0.01, 0.15, 0.5, 0.85, 1.0 ] ) {

			const whiteConductor = evaluateMultiScatterJs( [ 1, 1, 1 ], roughness, noV );
			for ( let c = 0; c < 3; c ++ ) {

				const totalReflectance = whiteConductor.fssEss[ c ] + whiteConductor.fmsEms[ c ];
				assert.ok(
					Math.abs( totalReflectance - 1.0 ) < 1e-5,
					`White conductor lost energy at roughness=${roughness}, NoV=${noV}: ${totalReflectance}`,
				);

			}

			const dielectric = evaluateMultiScatterJs( [ 0.04, 0.04, 0.04 ], roughness, noV );
			for ( let c = 0; c < 3; c ++ ) {

				const kD = Math.max( 0, Math.min( 1, 1.0 - dielectric.fssEss[ c ] - dielectric.fmsEms[ c ] ) );
				const sum = kD + dielectric.fssEss[ c ] + dielectric.fmsEms[ c ];
				assert.ok( Math.abs( sum - 1.0 ) < 1e-5 );

			}

		}

	}

} );

test( 'Radiance 2: SpotLight cone packing matches unified casimirEvaluateLightAttenuation', () => {

	const device = createMockGpuDevice();
	const fakeRenderer = {
		device,
		cache: { getDescriptorIndex: ( r, v ) => device.getDescriptorIndex( r, v ) },
		_lightsData: new Float32Array( 128 * 16 ),
		_lightsBuffer: null,
	};
	const scene = new Scene();
	const spot = new SpotLight( 0xffffff, 10.0, 20.0, Math.PI / 6, 0.25 );
	spot.position.set( 0, 5, 0 );
	spot.target.position.set( 0, 0, 0 );
	scene.add( spot );
	scene.add( spot.target );
	scene.updateMatrixWorld();

	const packed = createLights( fakeRenderer, scene );
	assert.equal( packed.count, 1 );
	const lightFloats = device.writes.at( - 1 ).data;
	// directionIntensity.xyz = normalized direction from light to target ([0, -1, 0])
	assert.ok( Math.abs( lightFloats[ 5 ] - ( - 1.0 ) ) < 1e-5 );
	// spot.x = outerCos = cos(pi/6), spot.y = innerCos = cos(pi/6 * 0.75)
	const outerCos = lightFloats[ 12 ];
	const innerCos = lightFloats[ 13 ];
	assert.ok( outerCos < innerCos );
	assert.ok( Math.abs( outerCos - Math.cos( Math.PI / 6 ) ) < 1e-5 );

	const smoothstep = ( e0, e1, x ) => {

		const t = Math.max( 0, Math.min( 1, ( x - e0 ) / Math.max( e1 - e0, 1e-6 ) ) );
		return t * t * ( 3 - 2 * t );

	};

	const evalCone = ( point ) => {

		const dx = spot.position.x - point[ 0 ];
		const dy = spot.position.y - point[ 1 ];
		const dz = spot.position.z - point[ 2 ];
		const len = Math.hypot( dx, dy, dz );
		const lx = dx / len, ly = dy / len, lz = dz / len;
		const cone = ( - lx ) * lightFloats[ 4 ] + ( - ly ) * lightFloats[ 5 ] + ( - lz ) * lightFloats[ 6 ];
		return smoothstep( outerCos, innerCos, cone );

	};

	assert.equal( evalCone( [ 0, 0, 0 ] ) > 0.99, true );
	assert.equal( evalCone( [ 0, 8, 0 ] ), 0 );
	assert.equal( evalCone( [ 8, 0, 0 ] ), 0 );

} );

test( 'Radiance 3: 4-RTV Split-Lighting encodes flag 0x4000 without changing 256B DrawUniform stride', () => {

	const floats = new Float32Array( 128 );
	const words = new Uint32Array( floats.buffer );
	const object = { matrixWorld: { elements: new Float32Array( 16 ) } };
	const material = { color: { r: 1, g: 1, b: 1 }, emissive: { r: 0.5, g: 0.2, b: 0.1 }, emissiveIntensity: 2 };
	const baseFrame = {
		viewProj: new Float32Array( 16 ),
		ambient: [ 0, 0, 0 ],
		cameraPos: [ 0, 0, 0 ],
		lights: { count: 0, srvIndex: 0 },
		scene: { environmentIntensity: 1 },
		splitLightingActive: false,
	};
	const opts = { geometryRecord: {}, skeletonIndex: 0, variantFlags: 0, renderer: { _textureIndex: () => 0 } };

	const strideOff = packBuiltinDraw( floats, words, 0, object, material, baseFrame, opts );
	assert.equal( strideOff, 256 );
	assert.equal( ( words[ 63 ] & 0x4000 ) !== 0, false );

	const strideOn = packBuiltinDraw(
		floats, words, 0, object, material, { ...baseFrame, splitLightingActive: true }, opts );
	assert.equal( strideOn, 256 );
	assert.equal( ( words[ 63 ] & 0x4000 ) !== 0, true );

	assert.match( STANDARD_MRT_PS, /0x4000u/ );
	assert.match( BASIC_MRT_PS, /-1\.0f/ );
	assert.match( VG_PBR_RESOLVE_HLSL, /\(lighting\.z & 2u\) != 0u/ );
	assert.match( VISBUF_RESOLVE_DECODE_HLSL, /\(lighting\.z & 2u\) != 0u/ );

} );

test( 'Radiance 4: RayTracingSceneTable preserves 240B ABI, packs PBR maps, and supports multi-slot .cvg proxy BLAS', () => {

	assert.match( RAY_TRACING_COMMON_HLSL, /RTComputeRayConeMip/ );
	assert.match( RAY_TRACING_COMMON_HLSL, /RTEvaluateSurfaceCone/ );

	const device = createMockGpuDevice();
	const regularRecord = {
		attributes: new Map( [
			[ 'position', { resource: { handle: 2 }, stride: 12, offset: 0, attribute: { gpuBuffer: { stride: 12 } } } ],
			[ 'normal', { resource: { handle: 3 }, stride: 12, offset: 0, attribute: { gpuBuffer: { stride: 12 } } } ],
			[ 'uv', { resource: { handle: 4 }, stride: 8, offset: 0, attribute: { gpuBuffer: { stride: 8 } } } ],
		] ),
		index: { resource: { handle: 5 }, offset: 0, count: 12, format: 'uint32' },
	};
	const renderer = {
		cache: {
			getGeometry: () => regularRecord,
			ensureTexture: ( tex ) => ( { handle: tex.mockHandle } ),
			getDescriptorIndex: ( res ) => Number( res?.handle || 0 ),
		},
	};
	const table = new RayTracingSceneTable( device, renderer );
	const mat = new MeshStandardMaterial( { color: 0xffffff, roughness: 0.4, metalness: 0.8 } );
	mat.roughnessMap = { isTexture: true, version: 1, mockHandle: 17 };
	mat.metalnessMap = { isTexture: true, version: 1, mockHandle: 23 };
	const mesh = new Mesh( new BoxGeometry( 1, 1, 1 ), mat );
	mesh.updateMatrixWorld();

	// Packed multi-material VirtualGeometry proxy object via getRayTracingGeometry()
	const vgObj = {
		matrixWorld: mesh.matrixWorld,
		userData: {},
		material: [
			new MeshStandardMaterial( { color: 0xff4422, roughness: 0.3, metalness: 0.1 } ),
			new MeshStandardMaterial( { color: 0x2288ff, roughness: 0.7, metalness: 0.9 } ),
		],
		getRayTracingGeometry: () => ( {
			vertexBuffer: { handle: 30 },
			indexBuffer: { handle: 31 },
			vertexCount: 120,
			indexCount: 120,
			vertexStride: 48,
			positionOffset: 0,
			indexOffset: 0,
		} ),
	};
	const instances = [
		{ instanceId: 0, instanceIndex: - 1, object: mesh, mask: 0xff, flags: 0, transform: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ] },
		{ instanceId: 1, instanceIndex: - 1, object: vgObj, mask: 0xff, flags: 0, transform: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ] },
	];

	const updated = table.update( { instances } );
	assert.equal( table.buffer.structureStride, 240 );
	assert.equal( updated, table );
	const rawWrite = device.writes.find( ( w ) => w.buffer === table.buffer ).data;
	const sceneWords = new Uint32Array( rawWrite.buffer, rawWrite.byteOffset, rawWrite.byteLength / 4 );
	assert.equal( sceneWords.length, 120 );
	assert.equal( sceneWords[ 57 ] & 0xffff, 12 );
	assert.equal( sceneWords[ 57 ] >>> 16, 17 );
	assert.equal( sceneWords[ 58 ] & 0xffff, 12 );
	assert.equal( sceneWords[ 58 ] >>> 16, 23 );

	// Second record (offset 60) has RT_MAT_FLAG_MULTI_SLOT (0x100) and slot count 2 in word 8
	assert.equal( ( sceneWords[ 60 + 19 ] & 0x100 ) !== 0, true );
	assert.equal( sceneWords[ 60 + 8 ], 2 );
	table.dispose();

	// Verify casimir-vgeo CLI writes materialSlot into CvgProxyVertex.uv[2] while keeping 48B stride
	const bin = resolveVgeoBinary();
	if ( bin ) {

		const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-rad-cvg-' ) );
		try {

			const cvgPath = path.join( tmpDir, 'multi_slot.cvg' );
			const res = spawnSync( bin, [
				'bench-gen', '--tris', '12000', '--materials', '3',
				'--compress', 'none', '--json', '--out', cvgPath,
			], { encoding: 'utf8' } );
			assert.equal( res.status, 0, res.stderr );
			const buf = fs.readFileSync( cvgPath );
			const header = parseCvgHeader( buf );
			const view = new DataView( buf.buffer, buf.byteOffset, buf.byteLength );
			const proxyVertOffset = header.sections.proxyMesh.offset;
			const vertCount = header.proxyVertexCount;
			assert.ok( vertCount > 0 );
			const slots = new Set();
			for ( let v = 0; v < vertCount; v ++ ) {

				const slot = Math.round( view.getFloat32( proxyVertOffset + v * 48 + 40, true ) );
				slots.add( slot );

			}

			assert.ok( slots.size >= 2, `Expected multiple material slots in proxy BLAS uv[2], got ${[ ...slots ]}` );

		} finally {

			fs.rmSync( tmpDir, { recursive: true, force: true } );

		}

	}

} );

test( 'Radiance 5: UpscalerPass physical DLSS-RR guides, multi-scale radiance passes, and SkyAtmosphere static caching', async () => {

	const up = new UpscalerPass( { mode: 'dlss' } );
	const fallbackGuides = up.guides( {
		gBuffer: { depth: 'd', motionVectors: 'mv', normalRoughness: 'nr', albedoMetallic: 'am' },
	} );
	assert.equal( fallbackGuides.diffAlbedo, 'am' );
	assert.equal( fallbackGuides.specAlbedo, 'am' );
	assert.equal( 'specHitDist' in fallbackGuides, false );

	const rrGuides = up.guides( {
		gBuffer: {
			depth: 'd', motionVectors: 'mv', normalRoughness: 'nr', albedoMetallic: 'am',
			diffuseAlbedo: 'diff', specularAlbedo: 'spec', specularHitDistance: 'hit',
		},
	} );
	assert.equal( rrGuides.diffAlbedo, 'diff' );
	assert.equal( rrGuides.specAlbedo, 'spec' );
	assert.equal( rrGuides.specHitDist, 'hit' );

	// Physical sunset color shift vs high noon transmittance
	const noonT = evaluateAtmosphericSunTransmittance( [ 0, Math.sin( 1.1 ), Math.cos( 1.1 ) ], 2.2 );
	const sunsetT = evaluateAtmosphericSunTransmittance( [ 0, Math.sin( 0.04 ), Math.cos( 0.04 ) ], 2.2 );
	assert.ok( noonT[ 2 ] > 0.5, 'High noon retains strong blue transmittance' );
	assert.ok( sunsetT[ 0 ] > sunsetT[ 2 ] * 4.0, 'Sunset strongly attenuates blue relative to red' );

	// Compile, record, and verify static-sun 0-LUT-rebuild caching + DLSS-RR denoiser spatial bypass
	const device = createMockGpuDevice( true );
	const makeTex = () => device.createTexture( { width: 64, height: 64, format: 'rgba16float' } );
	const gBuffer = {
		depth: makeTex(),
		normalRoughness: makeTex(),
		albedoMetallic: makeTex(),
		motionVectors: makeTex(),
	};
	const scene = new Scene();
	const sun = new DirectionalLight( 0xffffff, 5.0 );
	scene.add( sun );
	const camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	camera.position.set( 0, 2, 6 );
	camera.updateMatrixWorld();
	camera.updateProjectionMatrix();

	const passes = [];
	const renderer = {
		device,
		viewport: { width: 64, height: 64 },
		cache: {
			ensureEnvironmentMap: ( tex ) => tex?.gpuEnvironmentResource || null,
			isEnvironmentMapArray: () => false,
			getDescriptorIndex: ( r, v, m ) => device.getDescriptorIndex( r, v, m ),
		},
		renderGraph: {
			passes,
			insertPassBefore( _target, decl ) {

				passes.push( decl );

			},
			addPass( decl ) {

				passes.push( decl );

			},
			removePass( id ) {

				const idx = passes.findIndex( ( p ) => p.id === id );
				if ( idx >= 0 ) passes.splice( idx, 1 );

			},
		},
		accelerationStructures: { get: () => null },
		gBufferPipeline: { table: null },
	};

	const sky = new SkyAtmospherePass( { sunLight: sun, sunElevation: 24, sunAzimuth: 40 } );
	const radiance = new CasimirRadiancePass();
	await sky.compile( device, renderer );
	await radiance.compile( device, renderer );
	assert.equal( sky.lutUpdateCount, 1 );

	const encoder = device.createCommandEncoder();
	const context = {
		device,
		renderer,
		scene,
		camera,
		gBuffer,
		lights: { count: 1, srvIndex: 8, list: [ { light: sun } ] },
		viewport: { width: 64, height: 64 },
		renderState: { colorTarget: makeTex(), gBuffer },
	};

	sky.beforeRender( context );
	radiance.beforeRender( context );
	assert.equal( scene.environment, sky.environmentTexture );

	sky.record( encoder, context );
	radiance.record( encoder, context );
	// Static sun frame must NOT rebuild LUTs
	sky.record( encoder, context );
	assert.equal( sky.lutUpdateCount, 1 );

	// Moving the sun triggers exactly 1 incremental LUT rebuild
	sky.setSunAngles( 6, 15 );
	sky.record( encoder, context );
	assert.equal( sky.lutUpdateCount, 2 );

	// Verify DLSS-RR active pass causes DualChannelDenoiserPass to skip spatial filter passes
	const denoiser = new DualChannelDenoiserPass();
	await denoiser.compile( device, renderer );
	const fakeDiff = { outputResource: makeTex() };
	denoiser.diffusePass = fakeDiff;
	passes.push( { id: 'DLSS', enabled: true, pass: { type: 'DLSS', enabled: true, rayReconstruction: true } } );
	const beforeDispatches = device.dispatches.length;
	denoiser.record( encoder, context );
	const rrDispatches = device.dispatches.length - beforeDispatches;
	assert.equal( rrDispatches, 1, 'DLSS-RR bypass runs temporal reprojection only (0 spatial iterations)' );

	// Verify DirectorStage physical-sky preset attaches and disposes cleanly
	const stage = new DirectorStage( {
		scene: new Scene(), camera, renderer, lightingPreset: 'physical-sky', exposeGlobal: false,
	} );
	assert.equal( stage.lightingPreset, 'physical-sky' );
	assert.ok( stage.skyPass && stage.radiancePass && stage.autoExposurePass && stage.postCompositePass );
	stage.dispose();
	denoiser.dispose();
	radiance.dispose();
	sky.dispose();

	// Also verify standalone construction/dispose of individual building blocks
	const bn = new ScreenSpaceBentNormalPass();
	const wc = new WorldRadianceCache();
	const rr = new RadianceResolvePass();
	bn.dispose();
	wc.dispose();
	rr.dispose();

} );
