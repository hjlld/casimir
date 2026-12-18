import {
	AmbientLight, BoxGeometry, DataTexture, DirectionalLight, Mesh, NativeRenderer, PerspectiveCamera,
	RGBAFormat, Scene, StorageBuffer, UnsignedByteType,
} from '@casimir-gpu/three';
import {
	Fn, hlslFn, MeshPhysicalNodeMaterial, float, instanceIndex, storage, texture, uniform, uv, vec3, vec4,
} from '@casimir-gpu/three/tsl';

const result = { frames: 0, error: null, running: true };
globalThis.__s5Shader = result;
try {

	const canvas = document.getElementById( 'c' );
	const renderer = new NativeRenderer( { canvas, clearColor: 0x101820 } );
	const scene = new Scene(), camera = new PerspectiveCamera( 45, 1, 0.1, 100 );
	camera.position.set( 2, 2, 4 ); camera.lookAt( 0, 0, 0 );
	scene.add( new AmbientLight( 0xffffff, 1 ) );
	const light = new DirectionalLight( 0xffffff, 3 ); light.position.set( 2, 3, 4 ); scene.add( light );
	const gain = uniform( 0.2 );
	const mapA = new DataTexture( new Uint8Array( [ 255, 64, 32, 255 ] ), 1, 1, RGBAFormat, UnsignedByteType );
	const mapB = new DataTexture( new Uint8Array( [ 32, 192, 255, 255 ] ), 1, 1, RGBAFormat, UnsignedByteType );
	const albedo = texture( mapA, uv() );
	const wave = hlslFn( 'float3 wave( float3 color, float amount ) { return color * amount; }' );
	const material = new MeshPhysicalNodeMaterial();
	material.colorNode = albedo.mul( vec3( gain, 0.6, 0.8 ) );
	material.clearcoatNode = gain; material.clearcoatRoughnessNode = uniform( 0.2 ); material.iorNode = uniform( 1.45 );
	material.emissiveNode = wave( { color: vec3( 0.1, 0.2, 0.3 ), amount: gain } );
	scene.add( new Mesh( new BoxGeometry(), material ) );
	await renderer.ready( scene );
	const inspect = renderer.debug.getNodeMaterialShader( material );
	result.shader = inspect ? {
		vertex: inspect.vertexShader.length, fragment: inspect.fragmentShader.length,
		compiled: renderer.nodeMaterials.compiledShaders,
	} : null;
	const nativeStorage = new StorageBuffer( new Float32Array( 16 * 4 ), {
		device: renderer.device, stride: 16, itemSize: 4, count: 16, bindless: true,
	} );
	const outputAttribute = nativeStorage.asBufferAttribute();
	const kernel = Fn( () => {

		storage( outputAttribute, 'vec4', 16 ).element( instanceIndex )
			.assign( vec4( float( instanceIndex ).mul( 2 ), 3, 5, 7 ) );

	} )().compute( 16 );
	await renderer.compute( kernel );
	await new Promise( ( resolve ) => setTimeout( resolve, 100 ) ); await renderer.device.pumpFrame();
	const readback = await nativeStorage.readbackAsync();
	const values = new Float32Array( readback.buffer, readback.byteOffset, readback.byteLength / 4 );
	result.computeDispatches = renderer.nodeMaterials.computeDispatches;
	result.computeValues = Array.from( values.subarray( 0, 8 ) );
	result.computeConstants = renderer.nodeMaterials.lastCompute.constants;
	result.computeTail = renderer.nodeMaterials.lastCompute.shader.slice( - 420 );
	const render = () => {

		if ( result.frames === 6 ) {

			gain.value = 0.8; albedo.value = mapB;

		}

		renderer.render( scene, camera ); result.frames ++;
		const lastError = renderer.device.getLastError();
		result.errorSeq = Number( lastError.seq );
		result.lastError = lastError.message || '';
		if ( result.frames >= 12 ) {

			result.liveUpdates = { gain: gain.value, textureCount: renderer.cache.info.textures,
				graphicsPipelines: renderer.nodeMaterials.pipelines.size,
				recompilations: renderer.nodeMaterials.recompilations };
			result.running = false; return;

		}

		requestAnimationFrame( render );

	};

	requestAnimationFrame( render );

} catch ( error ) {

	result.error = String( error?.stack || error ); result.running = false;

}
