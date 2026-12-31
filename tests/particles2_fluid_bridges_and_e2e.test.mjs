import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	LocalWaveSolver,
	OceanFftSolver,
	PbfLiquidSolver,
	SparseGasSolver,
} from '../packages/three/addons/fluid/index.mjs';
import {
	GpuParticlePass,
	GpuParticleSolver,
	ParticleEmitterShape,
	ParticleSourceKind,
	bindJoltParticleColliders,
	bindOceanSprayEmitter,
	bindPbfSplashEmitter,
	bindSparseGasEmbers,
	createPbfWhitewaterParticleSource,
} from '../packages/three/addons/particles/index.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );

test( 'particles2: zero-invasive fluid & Jolt bridges wire Ocean, PBF, SparseGas, and colliders cleanly', () => {

	const ocean = new OceanFftSolver( { resolution: 128 } );
	const local = new LocalWaveSolver( { resolution: 64, domainSize: 32 } );
	const pbf = new PbfLiquidSolver( { maxParticles: 4096, maxWhitewater: 2048 } );
	pbf.seedBox( [ - 1, 0, - 1 ], [ 1, 1, 1 ] );
	const gas = new SparseGasSolver( { atlasBricks: [ 4, 4, 4 ], voxelSize: 0.1 } );

	const spray = new GpuParticleSolver( { maxParticles: 8192 } );
	bindOceanSprayEmitter( spray, ocean, { localWaveSolver: local, seaLevel: 0.5, foamThreshold: 0.2 } );
	assert.equal( spray.shape, ParticleEmitterShape.OCEAN_FOAM );
	assert.equal( spray._oceanField.seaLevel, 0.5 );
	assert.equal( spray._oceanField.localDomainSize, 32 );

	const mist = new GpuParticleSolver( { maxParticles: 4096 } );
	bindPbfSplashEmitter( mist, pbf, { speedThreshold: 1.5, maxNeighbors: 16 } );
	assert.equal( mist.shape, ParticleEmitterShape.PBF_SPLASH );
	assert.equal( mist._pbfField.particleCount, pbf.particleCount );

	const embers = new GpuParticleSolver( { maxParticles: 4096 } );
	bindSparseGasEmbers( embers, gas, { temperatureThreshold: 0.25, coupleRate: 6.0 } );
	assert.equal( embers.shape, ParticleEmitterShape.SPARSE_GAS_HEAT );
	assert.equal( embers._sparseGasField.voxelSize, 0.1 );
	assert.deepEqual( embers._sparseGasField.atlasBricks, [ 4, 4, 4 ] );

	const wwSource = createPbfWhitewaterParticleSource( pbf );
	assert.equal( wwSource.kind, ParticleSourceKind.PBF_WHITEWATER_32B );
	assert.equal( wwSource.getCount(), 2048 );

	const pass = new GpuParticlePass();
	pass.addSource( spray );
	pass.addSource( wwSource );
	assert.equal( pass.sources.length, 2 );
	assert.equal( pass.sources[ 1 ].kind, ParticleSourceKind.PBF_WHITEWATER_32B );

	const packed = { data: new Float32Array( 32 ), count: 2 };
	bindJoltParticleColliders( embers, packed );
	assert.equal( embers._colliderCount, 2 );
	assert.equal( embers.joltCollisionEnabled, true );
	bindJoltParticleColliders( embers, null );
	assert.equal( embers._colliderCount, 0 );
	assert.equal( embers.joltCollisionEnabled, false );

} );

test( 'particles2: sim_11 and upgraded sim_10 HTML examples have valid imports and English-only UI copy', () => {

	const sim11 = fs.readFileSync( path.join( ROOT, 'examples/sim_11_gpu_particles_fluid_vfx.html' ), 'utf8' );
	const sim10 = fs.readFileSync( path.join( ROOT, 'examples/sim_10_unified_fluid_vg_dxr_showcase.html' ), 'utf8' );

	const cases = [
		[ 'sim_11', sim11 ],
		[ 'sim_10', sim10 ],
	];
	for ( const [ name, html ] of cases ) {

		assert.match( html, /@casimir-gpu\/three\/addons\/particles\/index\.mjs/, `${name} imports particles addon` );
		assert.match( html, /GpuParticlePass/, `${name} uses GpuParticlePass` );
		assert.match( html, /GpuRibbonPass/, `${name} uses GpuRibbonPass` );
		assert.doesNotMatch( html, /[\u4e00-\u9fff]/, `${name} UI copy must have 0 CJK characters` );

	}

} );

test( 'particles2: host About & Settings pages include Wicked Engine, GPUSorting, and MiniEngine notices with 0 CJK', () => {

	const coreRoot = path.resolve( ROOT, '..' );
	const aboutPath = path.join( coreRoot, 'host', 'ui_casimir', 'about.html' );
	const settingsPath = path.join( coreRoot, 'host', 'ui_casimir', 'settings.html' );
	if ( fs.existsSync( aboutPath ) && fs.existsSync( settingsPath ) ) {

		const files = [
			[ 'about.html', fs.readFileSync( aboutPath, 'utf8' ) ],
			[ 'settings.html', fs.readFileSync( settingsPath, 'utf8' ) ],
		];
		for ( const [ name, text ] of files ) {

			assert.ok( text.includes( 'Wicked Engine' ), `${name} missing Wicked Engine attribution` );
			assert.ok( text.includes( 'GPUSorting' ), `${name} missing GPUSorting attribution` );
			assert.ok( text.includes( 'MiniEngine' ), `${name} missing MiniEngine attribution` );
			assert.equal( /[\u4e00-\u9fff]/.test( text ), false, `${name} must contain 0 CJK characters` );

		}

	}

} );
