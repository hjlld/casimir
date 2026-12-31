import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { NativeRenderer, Scene } from '../packages/three/index.mjs';
import { SkyAtmospherePass } from '../packages/three/addons/passes/SkyAtmospherePass.mjs';
import { DXRReflectionPass } from '../packages/three/addons/passes/DXRReflectionPass.mjs';
import { VirtualGeometryPass } from '../packages/three/addons/virtual-geometry/index.mjs';
import {
	GasRaymarchPass,
	GasVolume,
	LiquidVolume,
	OceanCausticsPass,
	OceanSurface,
	OceanSurfacePass,
	OceanUnderwaterPass,
	SsfrLiquidPass,
} from '../packages/three/addons/fluid/index.mjs';

test( 'fluid4: atomic fluid passes coexist cleanly with VirtualGeometry, SkyAtmosphere, and DXRReflection in one RenderGraph', () => {

	const renderer = new NativeRenderer();
	const scene = new Scene();

	// Optional fluid Object3D nodes must never leak into forward materials / GpuSceneBatcher
	scene.add( new OceanSurface(), new LiquidVolume(), new GasVolume() );
	assert.equal( renderer._materials( scene ).length, 0 );

	// Verify depth-only G-Buffer mode when ONLY fluid passes are attached (no unnecessary 4-RT MRT)
	const oceanPass = new OceanSurfacePass();
	const liquidPass = new SsfrLiquidPass( { dependencies: [ oceanPass.id ] } );
	const gasPass = new GasRaymarchPass( { dependencies: [ 'TransparentForwardPass' ] } );

	oceanPass.attach( renderer, { before: 'TransparentForwardPass' } );
	liquidPass.attach( renderer, { before: 'TransparentForwardPass' } );
	gasPass.attach( renderer, { before: 'CompositePass' } );

	assert.equal( renderer._needsGBuffer(), true );
	assert.equal( renderer._needsFullGBuffer(), false, 'Fluid-only scene must stay in lightweight depth-only mode' );

	// Attach VirtualGeometryPass + SkyAtmospherePass + DXRReflectionPass + Caustics + Underwater in same graph
	const vgPass = new VirtualGeometryPass();
	renderer.renderGraph.insertPassBefore( 'OpaqueForwardPass', { id: vgPass.id, name: vgPass.name, pass: vgPass } );

	const skyPass = new SkyAtmospherePass();
	skyPass.attach( renderer, { before: oceanPass.id } );

	const dxrPass = new DXRReflectionPass( { dependencies: [ skyPass.id ] } );
	renderer.renderGraph.insertPassBefore( oceanPass.id, {
		id: dxrPass.id, name: dxrPass.name, pass: dxrPass, dependencies: dxrPass.dependencies,
	} );

	const causticsPass = new OceanCausticsPass( { dependencies: [ dxrPass.id ] } );
	causticsPass.attach( renderer, { before: oceanPass.id } );
	oceanPass.dependencies.push( causticsPass.id );

	const underwaterPass = new OceanUnderwaterPass( { dependencies: [ gasPass.id ] } );
	underwaterPass.attach( renderer, { before: 'CompositePass' } );

	// With DXRReflectionPass present, renderer automatically upgrades to full G-Buffer cleanly
	assert.equal( renderer._needsFullGBuffer(), true );

	// Topological sort must succeed without cycles and preserve exact stage ordering
	const ordered = renderer.renderGraph._orderedPasses().map( ( entry ) => entry.id );
	const idx = ( id ) => ordered.indexOf( id );
	assert.ok( idx( 'VirtualGeometryPass' ) < idx( 'OpaqueForwardPass' ) );
	assert.ok( idx( 'OpaqueForwardPass' ) < idx( 'SkyAtmospherePass' ) );
	assert.ok( idx( 'SkyAtmospherePass' ) < idx( 'DXRReflectionPass' ) );
	assert.ok( idx( 'DXRReflectionPass' ) < idx( 'OceanCausticsPass' ) );
	assert.ok( idx( 'OceanCausticsPass' ) < idx( 'OceanSurfacePass' ) );
	assert.ok( idx( 'OceanSurfacePass' ) < idx( 'SsfrLiquidPass' ) );
	assert.ok( idx( 'SsfrLiquidPass' ) < idx( 'TransparentForwardPass' ) );
	assert.ok( idx( 'TransparentForwardPass' ) < idx( 'GasRaymarchPass' ) );
	assert.ok( idx( 'GasRaymarchPass' ) < idx( 'OceanUnderwaterPass' ) );
	assert.ok( idx( 'OceanUnderwaterPass' ) < idx( 'CompositePass' ) );

} );

test( 'fluid4: host About & Settings pages include WaveWorks/Flow/PhysX notices with zero CJK characters', () => {

	const rootDir = path.resolve( process.cwd(), '..' );
	const aboutPath = path.join( rootDir, 'host', 'ui_casimir', 'about.html' );
	const settingsPath = path.join( rootDir, 'host', 'ui_casimir', 'settings.html' );
	if ( fs.existsSync( aboutPath ) && fs.existsSync( settingsPath ) ) {

		const about = fs.readFileSync( aboutPath, 'utf8' );
		const settings = fs.readFileSync( settingsPath, 'utf8' );
		for ( const [ name, text ] of [ [ 'about.html', about ], [ 'settings.html', settings ] ] ) {

			assert.ok( text.includes( 'NVIDIA WaveWorks' ), `${name} missing WaveWorks attribution` );
			assert.ok( text.includes( 'NVIDIA Flow' ), `${name} missing Flow attribution` );
			assert.ok( text.includes( 'NVIDIA PhysX' ), `${name} missing PhysX PBF attribution` );
			assert.equal( /[\u4e00-\u9fff]/.test( text ), false, `${name} must contain 0 CJK characters` );

		}

	}

} );
