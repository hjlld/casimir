import {
	Mesh, MeshBasicMaterial, NativeRenderer, PerspectiveCamera, PlaneGeometry, Scene,
} from '@casimir-gpu/three';
import { BufferUsage } from '@casimir-gpu/gpu';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
window.__s5Shader = { running: true };
let renderer = null;

async function readProbe( device, pipeline, buffer, texture, x, y, layer = 0, requestId = 900 ) {

	const encoder = device.createCommandEncoder();
	encoder.dispatchCompute( { pipeline, workgroups: [ 1, 1, 1 ], constants: new Uint32Array( [
		device.getDescriptorIndex( buffer, 'uav' ), device.getDescriptorIndex( texture, 'srv' ), x, y, layer ] ) } );
	encoder.readbackBuffer( buffer, { offsetBytes: 0, dataBytes: 16, requestId } );
	if ( ! encoder.submit( true ) ) throw new Error( 'GPU texture probe dispatch failed' );
	const bytes = await device._waitBufferReadbackAsync( requestId, 16, { maxAttempts: 120 } );
	return Array.from( new Float32Array( bytes.buffer, bytes.byteOffset, 4 ) );

}

try {

	renderer = new NativeRenderer( { canvas: document.getElementById( 'c' ), width: 640, height: 480 } );
	const device = renderer.device, scene = new Scene();
	if ( new URLSearchParams( location.search ).has( 'readback' ) ) device._forceGpuMipReadback = true;
	const pixels = new Uint8Array( 64 * 64 * 4 );
	for ( let pixel = 0; pixel < 64 * 64; pixel ++ ) {

		const value = pixel & 1 ? 192 : 64;
		pixels.set( [ value, value, value, 255 ], pixel * 4 );

	}
	const texture = { isTexture: true, width: 64, height: 64, generateMipmaps: false, minFilter: 1008,
		wrapS: 1000, wrapT: 1000, image: { data: pixels } };
	const environmentPixels = new Float32Array( 16 * 8 * 4 );
	for ( let pixel = 0; pixel < 16 * 8; pixel ++ ) environmentPixels.set( [ 0.75, 0.5, 0.25, 1 ], pixel * 4 );
	const environment = { isTexture: true, mapping: 303, width: 16, height: 8, type: 1015, version: 1,
		generateMipmaps: false, image: { data: environmentPixels } };
	scene.environment = environment; scene.environmentIntensity = 1;
	scene.add( new Mesh( new PlaneGeometry( 2, 2 ), new MeshBasicMaterial( { color: 0xffffff, map: texture } ) ) );
	const camera = new PerspectiveCamera( 50, 640 / 480, 0.1, 20 ); camera.position.z = 2;
	await renderer.ready( scene );
	await renderer.cache.prepareTexture( texture );
	await renderer.cache.prepareEnvironmentMap( environment );
	const mipResource = await renderer.cache.prepareTexture( texture );
	const environmentResource = renderer.cache.ensureEnvironmentMap( environment );
	const probe = device.createBuffer( { sizeBytes: 16, structureStride: 16, bindless: true,
		usage: BufferUsage.STORAGE | BufferUsage.COPY_DST | BufferUsage.COPY_SRC } );
	const makeProbe = async ( array ) => {

		const shader = device.createShaderModule( { stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6',
			source: `cbuffer Probe : register(b0) { uint outputIndex; uint sourceIndex; uint x; uint y; uint layer; };
				[numthreads(1,1,1)] void CSMain() {
				RWStructuredBuffer<float4> output = ResourceDescriptorHeap[outputIndex];
				${array ? 'Texture2DArray<float4>' : 'Texture2D<float4>'} source = ResourceDescriptorHeap[sourceIndex];
				output[0] = source.Load(${array ? 'int4(x, y, layer, 0)' : 'int3(x, y, layer)'});
				}` } );
		await device.waitForShader( shader, { label: 'GPU texture probe', maxFrames: 240 } );
		return device.createComputePipeline( { shader, bindless: true } );

	};
	const [ mipProbe, arrayProbe ] = [ await makeProbe( false ), await makeProbe( true ) ];
	const mipZero = await readProbe( device, mipProbe, probe, mipResource, 0, 0, 0, 901 );
	const mipLast = await readProbe( device, mipProbe, probe, mipResource, 0, 0, 6, 902 );
	const irradiance = await readProbe( device, arrayProbe, probe, environmentResource, 0, 0, 5, 903 );
	for ( let frame = 0; frame < 3; frame ++ ) {

		renderer.render( scene, camera, 1 / 60 );
		await nextFrame();

	}
	const error = device.getLastError();
	const environmentArray = renderer.cache.isEnvironmentMapArray( environmentResource );
	window.__s5Shader = { running: false,
		pass: error.seq === 0 && mipResource?.handle > 0 && mipResource === texture.gpuResource &&
			environmentArray === true && Math.abs( mipZero[ 0 ] - 64 / 255 ) < 0.002 &&
			Math.abs( mipLast[ 0 ] - 128 / 255 ) < 0.002 &&
			Math.abs( irradiance[ 0 ] - 0.75 ) < 0.02 &&
			Math.abs( irradiance[ 1 ] - 0.5 ) < 0.02 && Math.abs( irradiance[ 2 ] - 0.25 ) < 0.02,
		error, mipLevels: mipResource?.handle > 0 ? 7 : 0,
		environmentArray,
		environmentLayers: environmentArray ? 6 : 0, mipZero, mipLast, irradiance };
	const keepAlive = () => {

		renderer.render( scene, camera, 1 / 60 ); device.pumpFrame(); requestAnimationFrame( keepAlive );

	};
	requestAnimationFrame( keepAlive );

} catch ( error ) {

	window.__s5Shader = { running: false, pass: false, error: String( error?.stack || error ),
		gpuError: renderer?.device?.getLastError?.() || null };

}
