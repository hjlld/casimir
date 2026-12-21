import {
	AmbientLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
	PlaneGeometry, Scene,
} from '@casimir-gpu/three';
import { ATrousDenoisePass } from '@casimir-gpu/three/addons/passes/ATrousDenoisePass.mjs';
import { DXRShadowPass } from '@casimir-gpu/three/addons/passes/DXRShadowPass.mjs';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass.mjs';

export async function negativeMotionVector( context ) {

	const { device, probe, readPixel, renderFrames, makeRenderer, cameraFor } = context;
	const renderer = await makeRenderer( 320, 240, device, 0 ), scene = new Scene();
	const camera = cameraFor( scene, 320, 240, 5 );
	const mesh = new Mesh( new PlaneGeometry( 3, 3 ),
		new MeshBasicMaterial( { color: 0x808080 } ) );
	scene.add( mesh );
	new TAAPass( { historyBlend: 0.8 } ).attach( renderer );
	await renderer.ready( scene );
	await renderFrames( renderer, scene, camera, 2 );
	mesh.position.set( 0.35, - 0.25, 0 );
	mesh.updateMatrixWorld( true );
	await renderFrames( renderer, scene, camera, 1 );
	const motion = await readPixel( device, probe, renderer.gBuffer.motionVectors, 160, 120 );
	const format = renderer.gBuffer.motionVectors.format;
	return { motion, format, thresholds: [ - 0.01, - 0.01 ],
		pass: format === 'rg16float' && motion[ 0 ] < - 0.01 && motion[ 1 ] < - 0.01 };

}

export async function atrousHdrComposite( context ) {

	const { device, probe, readPixel, renderFrames, makeRenderer, cameraFor } = context;
	const renderer = await makeRenderer( 320, 240, device, 0 ), scene = new Scene();
	const camera = cameraFor( scene, 320, 240, 3 );
	scene.add( new AmbientLight( 0xffffff, 0 ) );
	scene.add( new Mesh( new PlaneGeometry( 3, 3 ), new MeshStandardMaterial( {
		color: 0x000000, emissive: 0xff8040, emissiveIntensity: 5,
		roughness: 1, metalness: 0,
	} ) ) );
	const shadows = new DXRShadowPass( {
		id: 'FormatConvergenceDxr', mode: 'rayquery', samplesPerPixel: 1, lightIndex: 0,
	} );
	const denoise = new ATrousDenoisePass( {
		id: 'FormatConvergenceAtrous', iterations: 1, compose: true, shadowPass: shadows,
	} );
	renderer.renderGraph.insertPassBefore( 'CompositePass', shadows );
	renderer.renderGraph.insertPassBefore( 'CompositePass', denoise );
	await renderer.ready( scene );
	await renderFrames( renderer, scene, camera, 3 );
	const value = await readPixel( device, probe, renderer.getRecordTarget(), 160, 120 );
	const peak = Math.max( value[ 0 ], value[ 1 ], value[ 2 ] );
	const graph = renderer.renderGraph.passes.map( ( entry ) => ( {
		id: entry.id, enabled: entry.enabled, pass: entry.pass?.type,
	} ) );
	return {
		value, peak, minimumPeak: 4.5, graph,
		dxrOutput: shadows.outputResource?.handle || 0,
		atrousOutput: denoise.outputResource?.handle || 0,
		pass: peak > 4.5 && !! shadows.outputResource?.handle &&
			!! denoise.outputResource?.handle,
	};

}

export async function exactNormalRoughness( context ) {

	const { device, probe, readPixel, renderFrames, makeRenderer, cameraFor } = context;
	const renderer = await makeRenderer( 320, 240, device, 0 ), scene = new Scene();
	const camera = cameraFor( scene, 320, 240, 3 );
	scene.add( new Mesh( new PlaneGeometry( 3, 3 ),
		new MeshStandardMaterial( { color: 0x808080, roughness: 0.4, metalness: 0 } ) ) );
	new TAAPass( { historyBlend: 0.8 } ).attach( renderer );
	await renderer.ready( scene );
	await renderFrames( renderer, scene, camera, 3 );
	const value = await readPixel( device, probe, renderer.gBuffer.normalRoughness, 160, 120 );
	const expected = [ 0.5, 0.5, 1.0 ];
	const errors = expected.map( ( entry, index ) => Math.abs( value[ index ] - entry ) );
	return { value, expected, errors, tolerance: 0.0001, format: renderer.gBuffer.normalRoughness.format,
		pass: errors.every( ( error ) => error < 0.0001 ) };

}
