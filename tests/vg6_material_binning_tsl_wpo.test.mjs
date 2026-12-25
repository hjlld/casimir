import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	MeshStandardMaterial,
	PerspectiveCamera,
	Scene,
	Vector3,
} from '@casimir-gpu/three';
import {
	MeshBasicNodeMaterial,
	mix,
	sin,
	uniform,
	uv,
	vec3,
	vec4,
} from '@casimir-gpu/three/tsl';
import {
	VirtualGeometryAsset,
	VirtualGeometryMesh,
	VirtualGeometryPass,
	VisBufferHLSLNodeBuilder,
} from '../packages/three/addons/virtual-geometry/index.mjs';
import { resolveVgeoBinary } from '../tools/casimir-vgeo/bin/casimir-vgeo.mjs';

const DXC_PATH = 'C:/cu_x/third_party/dxc/bin/x64/dxc.exe';

function makeMockDevice() {

	let nextHandle = 10;
	const compiledShaders = [];
	const writes = [];
	return {
		isNative: true,
		compiledShaders,
		writes,
		getAdapterInfo() {

			return {
				valid: true,
				features: { meshShader: true, bindlessSm66: true, int64DescriptorHeapAtomics: true },
				apiSupport: { meshShader: true, bindlessSm66: true },
			};

		},
		createBuffer( desc ) {

			return { handle: nextHandle ++, kind: 'buffer', ...desc };

		},
		createTexture( desc ) {

			return { handle: nextHandle ++, kind: 'texture', ...desc };

		},
		writeBuffer( buf, offset, data ) {

			writes.push( { handle: buf.handle, label: buf.label, offset, bytes: new Uint8Array( data ) } );
			return true;

		},
		createShaderModule( desc ) {

			const mod = { handle: nextHandle ++, kind: 'shader', ...desc };
			compiledShaders.push( mod );
			return mod;

		},
		getShaderDiagnostic( shader ) {

			return { shaderHandle: shader?.handle ?? 0, ok: true, pending: false, message: '' };

		},
		getLastShaderDiag() {

			const last = compiledShaders.at( - 1 );
			return { shaderHandle: last?.handle ?? 0, ok: true, pending: false, message: '' };

		},
		createComputePipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'compute', ...desc };

		},
		createMeshPipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'mesh', ...desc };

		},
		createGraphicsPipeline( desc ) {

			return { handle: nextHandle ++, kind: 'pipeline', type: 'graphics', ...desc };

		},
		getDescriptorIndex( resource, viewKind = 'srv' ) {

			return ( resource?.handle ?? 0 ) * 2 + ( viewKind === 'uav' ? 1 : 0 );

		},
		pumpFrame() {},
		destroy() {

			return true;

		},
	};

}

function makeMockEncoder() {

	const ops = [];
	return {
		ops,
		barrier( entries ) {

			ops.push( { op: 'barrier', count: entries.length } );

		},
		dispatchCompute( desc ) {

			ops.push( { op: 'dispatchCompute', pipeline: desc.pipeline, workgroups: desc.workgroups, constants: desc.constants } );

		},
		executeIndirect( desc ) {

			ops.push( {
				op: 'executeIndirect', kind: desc.kind, pipeline: desc.pipeline,
				argsBuffer: desc.argsBuffer, argsOffsetBytes: desc.argsOffsetBytes, constants: desc.constants,
			} );

		},
		beginRenderPass() {},
		setViewportScissor() {},
		setPipeline() {},
		setConstants() {},
		draw() {},
		endRenderPass() {},
	};

}

test( 'VG-6: VisBufferHLSLNodeBuilder lowers TSL NodeMaterial and custom HLSL WPO shaders into valid SM 6.6 DXIL', () => {

	// 1. TSL NodeMaterial with live uniforms + procedural sin/mix + wind WPO
	const windStrength = uniform( 0.35 );
	const tintColor = uniform( new Vector3( 0.2, 0.8, 0.4 ) );
	const tslMat = new MeshBasicNodeMaterial();
	tslMat.colorNode = vec4(
		mix( tintColor, vec3( uv().x, sin( uv().y.mul( 6.28318 ) ).mul( 0.5 ).add( 0.5 ), 0.3 ), windStrength ),
		1.0,
	);
	tslMat.maxWpoDisplacement = 0.25;
	tslMat.vgWpoHlsl = `
float3 VgEvalWpoOffset(float3 localPos, float3 localNormal, float2 uvCoord, float elapsedTime, uint instanceIdx) {
	float sway = sin(elapsedTime * 2.0f + localPos.x * 1.5f + float(instanceIdx) * 0.37f) * 0.25f * saturate(localPos.y);
	return float3(sway, 0.0f, sway * 0.5f);
}`;

	const builder = new VisBufferHLSLNodeBuilder( tslMat, {}, { useInt64VisBuf: true } );
	builder.build();
	assert.ok( builder.resolveShader.includes( 'void ResolveBinCS' ) );
	assert.ok( builder.resolveShader.includes( 'VgEvalWpoOffset' ) );
	assert.ok( builder.wpoMeshShader && builder.wpoMeshShader.includes( 'void HwRasterWpoMS' ) );
	assert.ok( builder.uniformBindings.length >= 2, 'Live TSL uniforms must be reflected into uniformBindings' );

	// 2. Custom HLSLMaterial triplanar terrain surface evaluator
	const triplanarHlsl = VisBufferHLSLNodeBuilder.buildFromHlslMaterial( {
		vgSurfaceHlsl: `
float4 VgEvalCustomSurface(VgSurfaceInput surf) {
	float3 blend = abs(surf.worldNormal);
	blend /= max(blend.x + blend.y + blend.z, 1.0e-5f);
	float3 col = blend.x * float3(0.55f, 0.45f, 0.35f) +
		blend.y * float3(0.25f, 0.52f, 0.22f) +
		blend.z * float3(0.42f, 0.44f, 0.48f);
	return float4(col, 1.0f);
}`,
	}, true );
	assert.ok( triplanarHlsl.resolveShader.includes( 'VgEvalCustomSurface' ) );

	// 3. Custom HLSLMaterial with opt-in G-Buffer normal/roughness/albedo override + PBR + user buffer SRV
	const gbufferHlsl = VisBufferHLSLNodeBuilder.buildFromHlslMaterial( {
		vgSurfaceHlsl: `
float4 VgEvalCustomSurface(VgSurfaceInput surf) {
	uint userSrv = VgGetUserDataSrv();
	float ripple = sin(surf.worldPosition.x * 6.0f + float(userSrv & 1u)) * 0.15f;
	float3 n = normalize(surf.worldNormal + float3(ripple, 0.0f, 0.0f));
	float3 alb = float3(0.76f, 0.58f, 0.36f);
	float rough = 0.78f;
	VgSetSurfaceGBuffer(n, rough, alb, 0.0f);
	return float4(VgEvaluatePbr(surf.worldPosition, alb, rough, 0.0f, float3(0, 0, 0), n), 1.0f);
}`,
	}, true );
	assert.ok( gbufferHlsl.resolveShader.includes( 'VgSetSurfaceGBuffer' ) );

	// Compile generated shaders with real DXC SM 6.6 -HV 2021 -O3 -WX when available!
	if ( fs.existsSync( DXC_PATH ) ) {

		const tmp = fs.mkdtempSync( path.join( os.tmpdir(), 'vg6-dxc-' ) );
		try {

			const compileOne = ( name, target, entry, src ) => {

				const f = path.join( tmp, `${name}.hlsl` );
				const out = path.join( tmp, `${name}.dxil` );
				fs.writeFileSync( f, src, 'utf8' );
				execFileSync( DXC_PATH, [ '-T', target, '-E', entry, '-HV', '2021', '-O3', '-WX', '-Fo', out, f ], { stdio: 'pipe' } );
				assert.ok( fs.statSync( out ).size > 0 );

			};

			compileOne( 'tsl_resolve', 'cs_6_6', 'ResolveBinCS', builder.resolveShader );
			compileOne( 'tsl_wpo_ms', 'ms_6_6', 'HwRasterWpoMS', builder.wpoMeshShader );
			compileOne( 'triplanar_resolve', 'cs_6_6', 'ResolveBinCS', triplanarHlsl.resolveShader );
			compileOne( 'gbuffer_custom_resolve', 'cs_6_6', 'ResolveBinCS', gbufferHlsl.resolveShader );

		} finally {

			fs.rmSync( tmp, { recursive: true, force: true } );

		}

	}

} );

test( 'VG-6: VirtualGeometryPass uses 0-overhead Bin 0 fast path for PBR-only scenes and 8x8 Tile Binning + WPO for TSL/HLSL scenes', async () => {

	const binary = resolveVgeoBinary();
	assert.ok( binary );
	const tmpDir = fs.mkdtempSync( path.join( os.tmpdir(), 'casimir-vg6-pass-' ) );
	try {

		const cvgPath = path.join( tmpDir, 'scene.cvg' );
		const run = spawnSync( binary, [
			'bench-gen', '--tris', '8000', '--materials', '2',
			'--page-size', '64k', '--compress', 'none', '--proxy-tris', '600',
			'--out', cvgPath,
		], { encoding: 'utf8' } );
		assert.equal( run.status, 0, run.stderr );
		const bytes = fs.readFileSync( cvgPath );

		const device = makeMockDevice();
		const pass = new VirtualGeometryPass( { pagePoolBudgetMB: 32, twoPassOcclusion: false } );
		await pass.compile( device );

		const camera = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
		camera.position.set( 0, 2, 10 );
		camera.lookAt( 0, 0, 0 );

		// --- Case 1: Pure standard PBR scene -> MUST skip Tile Classifier and run single Bin 0 PbrResolveCS ---
		const assetPbr = VirtualGeometryAsset.fromBuffer( bytes );
		const scenePbr = new Scene();
		scenePbr.add( new VirtualGeometryMesh( assetPbr, new MeshStandardMaterial() ) );
		scenePbr.updateMatrixWorld( true );
		const encPbr = makeMockEncoder();
		pass.record( encPbr, {
			scene: scenePbr, camera,
			frameTarget: { handle: 900, width: 1280, height: 720 },
			viewport: { width: 1280, height: 720 },
			renderer: { clearColor: 0x101822, info: { render: { frame: 1 } } },
			renderState: {},
		} );
		assert.ok( encPbr.ops.some( ( o ) => o.op === 'dispatchCompute' && o.pipeline === pass._pipelines.pbrResolve ) );
		assert.equal(
			encPbr.ops.some( ( o ) => o.op === 'dispatchCompute' && o.pipeline === pass.materialBins._pipelines.classifyTiles ),
			false,
			'PBR-only scenes must have zero Tile Classifier overhead',
		);

		// --- Case 2: Mixed PBR + TSL NodeMaterial (with WPO) + Custom HLSLMaterial -> 8x8 Tile Binning + WPO Mesh ---
		const swayUniform = uniform( 0.2 );
		const windTslMat = new MeshBasicNodeMaterial();
		windTslMat.colorNode = vec4( uv().x, uv().y, swayUniform, 1.0 );
		windTslMat.maxWpoDisplacement = 0.3;
		windTslMat.vgWpoHlsl = `
float3 VgEvalWpoOffset(float3 lp, float3 ln, float2 uvCoord, float t, uint instIdx) {
	return float3(sin(t + lp.y) * 0.25f, 0.0f, 0.0f);
}`;
		const terrainHlslMat = {
			isHLSLMaterial: true,
			vgSurfaceHlsl: 'float4 VgEvalCustomSurface(VgSurfaceInput s) { return float4(abs(s.worldNormal), 1.0f); }',
		};

		const binTsl = await pass.registerMaterial( windTslMat );
		const binHlsl = await pass.registerMaterial( terrainHlslMat );
		assert.equal( binTsl, 1 );
		assert.equal( binHlsl, 2 );

		const assetMixed = VirtualGeometryAsset.fromBuffer( bytes );
		const sceneMixed = new Scene();
		sceneMixed.add( new VirtualGeometryMesh( assetMixed, [ windTslMat, terrainHlslMat ] ) );
		sceneMixed.updateMatrixWorld( true );

		const encMixed = makeMockEncoder();
		pass.record( encMixed, {
			scene: sceneMixed, camera,
			frameTarget: { handle: 901, width: 1280, height: 720 },
			viewport: { width: 1280, height: 720 },
			renderer: { clearColor: 0x101822, _elapsedSeconds: 1.5, info: { render: { frame: 2 } } },
			renderState: {},
		} );

		// Must execute WPO HW Mesh Shader at offset 96!
		const wpoDraw = encMixed.ops.find(
			( o ) => o.op === 'executeIndirect' && o.kind === 'mesh' && o.argsOffsetBytes === 96,
		);
		assert.ok( wpoDraw, 'WPO material must dispatch shared WPO HW mesh shader at offset 96' );
		assert.equal( wpoDraw.pipeline, pass.materialBins.getActiveWpoPipeline() );

		// Must execute 8x8 Tile Classifier + Per-Bin ExecuteIndirect (Bin 0 at 0, Bin 1 at 16, Bin 2 at 32)!
		assert.ok(
			encMixed.ops.some( ( o ) => o.op === 'dispatchCompute' && o.pipeline === pass.materialBins._pipelines.classifyTiles ),
			'Custom TSL/HLSL bins must trigger 8x8 Tile Classifier',
		);
		const binDraws = encMixed.ops.filter(
			( o ) => o.op === 'executeIndirect' && o.argsBuffer?.label === 'VG MaterialBin DispatchArgs',
		);
		assert.deepEqual( binDraws.map( ( o ) => o.argsOffsetBytes ), [ 0, 16, 32 ] );

		// Updating live TSL uniform must sync without recompiling shaders.
		const shaderCountBefore = device.compiledShaders.length;
		swayUniform.value = 0.85;
		pass.materialBins.syncUniforms();
		assert.equal( device.compiledShaders.length, shaderCountBefore );

		assetPbr.dispose();
		assetMixed.dispose();
		pass.dispose();

	} finally {

		fs.rmSync( tmpDir, { recursive: true, force: true } );

	}

} );
