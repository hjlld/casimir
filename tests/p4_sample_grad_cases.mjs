import {
	DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
	NoColorSpace, PlaneGeometry, Scene,
} from '@casimir-gpu/three';

function checkerTexture() {

	const width = 256, height = 256, data = new Uint8Array( width * height * 4 );
	for ( let y = 0; y < height; y ++ ) for ( let x = 0; x < width; x ++ ) {

		const offset = ( y * width + x ) * 4, odd = ( x + y ) & 1;
		data[ offset ] = odd ? 0 : 255;
		data[ offset + 1 ] = odd ? 255 : 0;
		data[ offset + 2 ] = 0;
		data[ offset + 3 ] = 255;

	}
	const texture = new DataTexture( data, width, height );
	texture.colorSpace = NoColorSpace;
	texture.generateMipmaps = true;
	texture.minFilter = LinearMipmapLinearFilter;
	texture.magFilter = LinearFilter;
	texture.anisotropy = 16;
	texture.needsUpdate = true;
	return texture;

}

export async function hardwareMipLodSelection( context ) {

	const { device, probe, readPixel, renderFrames, makeRenderer, cameraFor } = context;
	const texture = checkerTexture();
	const renderer = await makeRenderer( 320, 240, device, 0 ), scene = new Scene();
	const camera = cameraFor( scene, 320, 240, 5 );
	scene.add( new Mesh( new PlaneGeometry( 0.16, 0.16 ),
		new MeshBasicMaterial( { color: 0xffffff, map: texture } ) ) );
	await renderer.ready( scene );
	await renderFrames( renderer, scene, camera, 3 );
	const resource = renderer.cache.ensureTexture( texture );
	const pixels = [];
	for ( let y = 118; y < 122; y ++ ) for ( let x = 158; x < 162; x ++ ) {

		pixels.push( await readPixel( device, probe, renderer.getRecordTarget(), x, y ) );

	}
	const mean = [ 0, 1, 2 ].map( ( channel ) =>
		pixels.reduce( ( total, pixel ) => total + pixel[ channel ], 0 ) / pixels.length );
	const spread = [ 0, 1 ].map( ( channel ) =>
		Math.max( ...pixels.map( ( pixel ) => pixel[ channel ] ) ) -
		Math.min( ...pixels.map( ( pixel ) => pixel[ channel ] ) ) );
	const mipLevels = resource?.mipLevels ?? resource?.mipLevelCount ?? 0;
	return {
		mean, spread, sampleCount: pixels.length, mipLevels,
		format: resource?.format, anisotropy: texture.anisotropy,
		pass: mipLevels >= 6 && Math.abs( mean[ 0 ] - 0.5 ) < 0.08 &&
			Math.abs( mean[ 1 ] - 0.5 ) < 0.08 && mean[ 2 ] < 0.02,
	};

}
