import {
	Color, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Texture,
} from '@casimir-gpu/three';
import { GpuTextureFormat, TextureUsage } from '@casimir-gpu/gpu';
import { TAAPass } from '@casimir-gpu/three/addons/passes/TAAPass.mjs';

const HALF_QUARTER = 0x3400;
const HALF_HALF = 0x3800;
const HALF_THREE_QUARTERS = 0x3a00;

function checkerTexture( size ) {

	const data = new Uint16Array( size * size * 4 );
	for ( let pixel = 0; pixel < size * size; pixel ++ ) {

		const x = pixel % size, y = Math.floor( pixel / size );
		const offset = pixel * 4;
		data[ offset ] = HALF_HALF;
		data[ offset + 1 ] = HALF_QUARTER;
		data[ offset + 2 ] = HALF_THREE_QUARTERS;
		data[ offset + 3 ] = ( x + y ) & 1 ? HALF_THREE_QUARTERS : HALF_QUARTER;

	}

	const texture = new Texture();
	texture.type = 1016;
	texture.format = GpuTextureFormat.RGBA16_FLOAT; texture.generateMipmaps = true;
	texture.image = { data, width: size, height: size };
	return texture;

}

export async function zeroReadbackMipmaps( context ) {

	const { device, probe, readPixel, nextFrame, renderer } = context;
	const store = renderer.cache._textureResources, generator = store.gpuMips;
	const warmup = renderer.cache.ensureTexture( checkerTexture( 64 ) );
	const drain = async () => {

		device._flushPendingBinaryCommands?.( ); device.pumpFrame?.( );
		await nextFrame();
		device.pumpFrame?.( );
		await nextFrame();

	};
	await drain();
	const original = generator.generate.bind( generator );
	for ( let warm = 0; warm < 12; warm ++ ) original( warmup, 'rgba16float', 64, 64 );
	await drain();
	let generateMs = 0;
	generator.generate = ( ...arguments_ ) => {

		const start = performance.now();
		const result = original( ...arguments_ );
		generateMs += performance.now() - start;
		return result;

	};

	const textures = Array.from( { length: 16 }, () => checkerTexture( 512 ) );
	const resources = textures.map( ( texture ) => renderer.cache.ensureTexture( texture ) );
	await drain();
	const base = await readPixel( device, probe, resources[ 0 ], 0, 0, 0 );
	const alpha = await readPixel( device, probe, resources[ 0 ], 0, 0, 8 );
	const inRange = resources.every( ( resource ) => resource?.handle );
	generator.generate = original;
	return { base, alpha, generateMs, inRange, textureCount: resources.length,
		pass: inRange && Math.abs( alpha[ 3 ] - 0.5 ) <= 1e-4 && generateMs < 5 };

}

function environmentSource( width, height ) {

	const data = new Float32Array( width * height * 4 );
	for ( let y = 0; y < height; y ++ ) for ( let x = 0; x < width; x ++ ) {

		const offset = ( y * width + x ) * 4;
		const stripe = ( Math.floor( x / 2 ) + Math.floor( y / 2 ) ) & 1;
		data[ offset ] = stripe ? 1.0 : 0.01;
		data[ offset + 1 ] = x / Math.max( 1, width - 1 );
		data[ offset + 2 ] = y / Math.max( 1, height - 1 );
		data[ offset + 3 ] = 1;

	}

	const texture = new Texture();
	texture.mapping = 303;
	texture.type = 1015; texture.image = { data, width, height };
	return texture;

}

async function createEnvironmentSampler( device ) {

	const shader = device.createShaderModule( { source: `
cbuffer IblSample : register(b0) {
	uint environmentIndex; uint outputIndex; float u; float v; float mip;
};
SamplerState CasimirLinearWrapSampler : register(s0);
[numthreads(1, 1, 1)] void CSMain() {
	Texture2D<float4> environment =
		ResourceDescriptorHeap[NonUniformResourceIndex(environmentIndex)];
	RWTexture2D<float4> output =
		ResourceDescriptorHeap[NonUniformResourceIndex(outputIndex)];
	output[uint2(0, 0)] = environment.SampleLevel(
		CasimirLinearWrapSampler, float2(u, v), mip);
}`, stage: 'compute', entryPoint: 'CSMain', target: 'cs_6_6' } );
	const diagnostic = await device.waitForShader( shader, { label: 'IBL trilinear probe', maxFrames: 240 } );
	if ( ! diagnostic?.diagnostic?.ok ) throw new Error( 'IBL trilinear probe shader failed' );
	const pipeline = device.createComputePipeline( { shader, bindless: true } );
	const output = device.createTexture( { width: 1, height: 1, format: 'rgba32float',
		usage: TextureUsage.STORAGE | TextureUsage.SAMPLED | TextureUsage.COPY_DST, bindless: true,
		label: 'IBL trilinear probe output' } );
	return { shader, pipeline, output };

}

export async function iblTrilinear( context ) {

	const { device, probe, readPixel, renderer } = context;
	const environment = environmentSource( 32, 16 );
	await renderer.cache.prepareEnvironmentMap( environment );
	const resource = renderer.cache.ensureEnvironmentMap( environment );
	const sampler = await createEnvironmentSampler( device );
	const sample = async ( u, v, mip ) => {

		const constants = new Uint32Array( 5 ), floats = new Float32Array( constants.buffer );
		constants[ 0 ] = renderer.cache.getDescriptorIndex( resource, 'srv' );
		constants[ 1 ] = device.getDescriptorIndex( sampler.output, 'uav' );
		floats[ 2 ] = u; floats[ 3 ] = v; floats[ 4 ] = mip;
		const encoder = device.createCommandEncoder();
		encoder.dispatchCompute( { pipeline: sampler.pipeline, workgroups: [ 1, 1, 1 ], constants } );
		if ( ! encoder.submit( false ) ) throw new Error( 'IBL trilinear probe dispatch failed' );
		return readPixel( device, probe, sampler.output, 0, 0 );

	};

	let best = null;
	for ( let y = 0.125; y < 1; y += 0.25 ) for ( let x = 0.125; x < 1; x += 0.125 ) {

		const mip0 = await sample( x, y, 0 ), mip1 = await sample( x, y, 1 );
		const mid = await sample( x, y, 0.5 );
		const gap = Math.abs( mip0[ 0 ] - mip1[ 0 ] );
		if ( ! best || gap > best.gap ) best = { x, y, mip0, mip1, mid, gap };

	}

	const endpoints = [ best.mip0[ 0 ], best.mip1[ 0 ] ];
	const low = Math.min( ...endpoints ), high = Math.max( ...endpoints );
	const smooth = best.mid[ 0 ] >= low - 0.002 && best.mid[ 0 ] <= high + 0.002 &&
		best.mid[ 0 ] > low + best.gap * 0.15 && best.mid[ 0 ] < high - best.gap * 0.15;
	return { ...best, pass: smooth && best.gap > 0.005 };

}

export async function jitterFreeMotionVectors( context ) {

	const { device, probe, readPixel, renderFrames, makeRenderer, cameraFor } = context;
	const renderer = await makeRenderer( 320, 240, device, 0 ), scene = new Scene();
	const camera = cameraFor( scene, 320, 240, 5 );
	scene.add( new Mesh( new PlaneGeometry( 3, 3 ),
		new MeshBasicMaterial( { color: new Color( 0x808080 ) } ) ) );
	new TAAPass( { historyBlend: 0.8 } ).attach( renderer );
	await renderer.ready( scene );
	await renderFrames( renderer, scene, camera, 4 );
	const motion = await readPixel( device, probe, renderer.gBuffer.motionVectors, 160, 120 );
	const jitter = renderer.gBufferPipeline._jitter || [ 0, 0 ];
	renderer.dispose?.();
	return { motion, jitter, pass: Math.abs( motion[ 0 ] ) <= 1e-5 &&
		Math.abs( motion[ 1 ] ) <= 1e-5 && ( Math.abs( jitter[ 0 ] ) > 0 || Math.abs( jitter[ 1 ] ) > 0 ) };

}
