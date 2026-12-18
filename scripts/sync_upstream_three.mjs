import { createHash } from 'node:crypto';
import { get as httpsGet } from 'node:https';
import { gunzipSync } from 'node:zlib';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join( dirname( fileURLToPath( import.meta.url ) ), '..' );
const THREE_ROOT = join( ROOT, 'packages', 'three' );
const UPSTREAM = join( THREE_ROOT, 'src', 'upstream' );
const ADDONS = join( THREE_ROOT, 'addons' );
const PIN = {
	version: '0.187.0',
	tag: 'r187',
	tarball: 'https://registry.npmjs.org/three/-/three-0.187.0.tgz',
	integrity: 'sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==',
};
const LOADER_FILES = [
	'OBJLoader', 'MTLLoader', 'STLLoader', 'PLYLoader', 'FBXLoader', 'SVGLoader',
	'HDRLoader', 'RGBELoader', 'EXRLoader', 'DDSLoader', 'TGALoader', 'FontLoader', 'TTFLoader',
];
const ADDON_FOLDERS = [ 'controls', 'geometries', 'curves', 'math' ];
const UTILITY_FILES = [ 'BufferGeometryUtils', 'SkeletonUtils', 'SceneUtils' ];
const LIBRARY_FILES = [ 'fflate.module.js' ];
const AUXILIARY = {
	url: 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/dist/opentype.module.js',
	integrity: 'sha512-RFv/wQ5t+utQfRBjd9rMw6/7nD8Wc1ABkpX5oMHPx2lb8qA58/VbN1Ll9NBhE1g8GCDvRMW7mvIjciBPdAhewg==',
};
const OFFICIAL_TYPES = {
	version: '0.187.0',
	url: 'https://registry.npmjs.org/@types/three/-/three-0.187.0.tgz',
	integrity: 'sha512-v+vKNarUtk4n2QRZ4+CN5ygMM0ARUjXjIQl0R/unMUfmStFeVqGbgqarbrpoGTXRZoulSH16ePrVJVxPJEbMUA==',
};
const MANIFEST = join( THREE_ROOT, 'UPSTREAM_THREE.json' );

function fetch( url ) {

	return new Promise( ( resolve, reject ) => {

		httpsGet( url, ( response ) => {

			if ( response.statusCode >= 300 && response.statusCode < 400 && response.headers.location ) {

				fetch( new URL( response.headers.location, url ).href ).then( resolve, reject ); return;

			}

			if ( response.statusCode !== 200 ) {

				reject( new Error( `Three.js download returned HTTP ${response.statusCode}` ) ); return;

			}

			const chunks = []; response.on( 'data', ( chunk ) => chunks.push( chunk ) ); response.on( 'end', () => resolve( Buffer.concat( chunks ) ) );
			response.on( 'error', reject );

		} ).on( 'error', reject );

	} );

}

function untar( bytes ) {

	const archive = gunzipSync( bytes ); const files = new Map();
	for ( let offset = 0; offset + 512 <= archive.length; ) {

		const header = archive.subarray( offset, offset + 512 ); if ( header.every( ( value ) => value === 0 ) ) break;
		const field = ( start, length ) => header.subarray( start, start + length ).toString( 'utf8' ).replace( /\0.*$/s, '' );
		const name = field( 0, 100 ); const prefix = field( 345, 155 ); const size = parseInt( field( 124, 12 ) || '0', 8 );
		const path = prefix ? `${prefix}/${name}` : name; const type = field( 156, 1 );
		offset += 512;
		if ( type === '' || type === '0' ) files.set( path, Buffer.from( archive.subarray( offset, offset + size ) ) );
		offset += Math.ceil( size / 512 ) * 512;

	}

	return files;

}

function isVrOrMr( path ) {

	const lower = path.toLowerCase();
	return lower.includes( '/webxr/' ) || lower.includes( 'oculus' ) || lower.includes( 'xrcontroller' ) ||
		lower.includes( 'xrhand' ) || /\/(?:vr|ar|xr)button\.js$/.test( lower );

}

function isExcludedType( path ) {

	const lower = path.toLowerCase();
	return isVrOrMr( path ) || lower.startsWith( 'src/renderers/webxr/' ) ||
		lower === 'src/renderers/common/xrmanager.d.ts' || lower.startsWith( 'examples/jsm/webxr/' );

}

function rewriteTypes( source, path ) {

	return source
		.replace( /^import\b[^;]*?(?:webxr\/|xrmanager)[^;]*?;\r?\n/gim, '' )
		.replace( /^export (?:type )?\{[\s\S]*?\} from ["'][^"']*(?:webxr\/|xrmanager)[^"']*["'];\r?\n/gim, '' )
		.replace( /^export (?:type )?\{[^}\n]*WebXR[^}\n]*\} from ["'][^"']*["'];\r?\n/gim, '' )
		.replace( /^\s*(?:xr:\s*XRManager;|setFromXRController\([^\n]+\): this;)\r?\n/gim, '' )
		.replace( /\bXRFrameRequestCallback\b/g, 'FrameRequestCallback' )
		.replace( /\bXRFrame\b/g, 'unknown' );

}

function selected( path ) {

	if ( ! path.startsWith( 'package/' ) || isVrOrMr( path ) ) return null;
	if ( path.startsWith( 'package/src/' ) ) {

		if ( /\/renderers\/(?:webgl|webgpu|webgl-fallback)\//.test( path ) ) return null;
		if ( /\/renderers\/(?:WebGLRenderer|WebGPURenderer|PMREMGenerator)\.js$/.test( path ) ) return null;
		if ( /\/renderers\/common\/(?:Renderer|XRManager)\.js$/.test( path ) ) return null;
		if ( /\/src\/Three(?:\.(?:TSL|WebGPU|WebGPU\.Nodes))?\.js$/.test( path ) ) return null;
		if ( ! /\.(?:js|d\.ts)$/.test( path ) && ! /\.(?:wgsl|glsl)$/.test( path ) ) return null;
		return `src/upstream/${path.slice( 'package/src/'.length )}`;

	}

	const addon = path.slice( 'package/examples/jsm/'.length );
	if ( ! /\.(?:js|d\.ts)$/.test( addon ) ) return null;
	if ( addon.startsWith( 'libs/' ) ) {

		const file = addon.slice( 'libs/'.length );
		return LIBRARY_FILES.includes( file ) ? `addons/${addon}` : null;

	}

	if ( ADDON_FOLDERS.some( ( folder ) => addon.startsWith( `${folder}/` ) ) ) return `addons/${addon}`;
	if ( addon.startsWith( 'loaders/' ) && LOADER_FILES.some( ( name ) => addon === `loaders/${name}.js` ) ) return `addons/${addon}`;
	if ( addon.startsWith( 'utils/' ) && UTILITY_FILES.some( ( name ) => addon === `utils/${name}.js` ) ) return `addons/${addon}`;
	return null;

}

function preserveNodeStorageHooks( output, target ) {

	if ( target === 'src/upstream/nodes/utils/ArrayElementNode.mjs' ) {

		return output.replace( '\t\treturn `${ nodeSnippet }[ ${ indexSnippet } ]`;',
			'\t\tif ( this.node?.isStorageBufferNode === true && typeof builder.generateStorageAccess === \'function\' ) {\n\n' +
			'\t\t\treturn builder.generateStorageAccess( nodeSnippet, indexSnippet, this.node.getNodeType( builder ) );\n\n\t\t}\n\n' +
			'\t\treturn `${ nodeSnippet }[ ${ indexSnippet } ]`;' );

	}

	if ( target === 'src/upstream/nodes/core/AssignNode.mjs' ) {

		output = output.replace( '\t\tconst needsSplitAssign = this.needsSplitAssign( builder );\n',
			'\t\tconst needsSplitAssign = this.needsSplitAssign( builder );\n\t\tconst nodeData = builder.getDataFromNode( this );\n' );
		output = output.replace( '\t\tconst target = targetNode.build( builder );',
			'\t\tif ( this.targetNode.isArrayElementNode && this.targetNode.node?.isStorageBufferNode === true &&\n' +
			'\t\t\ttypeof builder.generateStorageStore === \'function\' ) {\n\n' +
			'\t\t\tconst targetType = this.targetNode.getNodeType( builder );\n' +
			'\t\t\tconst resource = this.targetNode.node.build( builder );\n' +
			'\t\t\tconst index = this.targetNode.indexNode.build( builder, \'uint\' );\n' +
			'\t\t\tconst source = sourceNode.build( builder, targetType );\n' +
			'\t\t\tbuilder.addLineFlowCode( builder.generateStorageStore( resource, index, source, targetType ), this );\n' +
			'\t\t\tnodeData.propertyName = \'\';\n\t\t\treturn output === \'void\' ? \'\' : source;\n\n\t\t}\n\n' +
			'\t\tconst target = targetNode.build( builder );' );
		return output.replace( '\t\tconst nodeData = builder.getDataFromNode( this );\n\n\t\t//\n', '\t\t//\n' );

	}

	if ( target === 'src/upstream/nodes/math/OperatorNode.mjs' ) {

		output = output.replace( '\t\tconst fnOpSnippet = builder.getFunctionOperator( op );',
			'\t\tconst fnOpSnippet = builder.getFunctionOperator( op );\n' +
			'\t\tconst typedFnOpSnippet = builder.getTypedFunctionOperator?.( op, typeA, typeB ) ?? fnOpSnippet;' );
		return output.replace( '\t\t\t} else if ( fnOpSnippet ) {\n\n\t\t\t\treturn builder.format( `${ fnOpSnippet }( ${ a }, ${ b } )`, type, output );',
			'\t\t\t} else if ( typedFnOpSnippet ) {\n\n\t\t\t\treturn builder.format( `${ typedFnOpSnippet }( ${ a }, ${ b } )`, type, output );' );

	}

	return output;

}

function rewrite( source, target ) {

	let output = source;
	if ( target.endsWith( '.mjs' ) ) {

		const entry = target.startsWith( 'addons/' ) ? '../src/upstream/index.mjs' : './index.mjs';
		const fromAddon = target.split( '/' ).slice( 1, - 1 ).map( () => '../' ).join( '' );
		output = output.replace( /(from\s+['"])three(['"])/g, `$1${target.startsWith( 'addons/' ) ? `${fromAddon}${entry}` : entry}$2` );
		output = output.replace( /(from\s+['"])([^'"]+)\.js(['"])/g, '$1$2.mjs$3' );
		output = output.replace( /(import\s*\(\s*['"])([^'"]+)\.js(['"]\s*\))/g, '$1$2.mjs$3' );
		if ( target === 'addons/loaders/TTFLoader.mjs' ) {

			output = output.replace( 'https://cdn.jsdelivr.net/npm/opentype.js@1.3.4/+esm', '../libs/opentype.module.mjs' );

		}

		if ( target === 'addons/controls/OrbitControls.upstream.mjs' && ! /export default OrbitControls/.test( output ) ) {

			output += '\nexport default OrbitControls;\n';

		}

		if ( target === 'src/upstream/core/Object3D.mjs' ) {

			output = output.replace( '\t\tthis.castShadow = false;', '\t\tthis.castShadow = true;' )
				.replace( '\t\tthis.receiveShadow = false;', '\t\tthis.receiveShadow = true;' );
			output += `
const casimirCastShadowExplicit = Symbol( 'casimirCastShadowExplicit' );
const casimirReceiveShadowExplicit = Symbol( 'casimirReceiveShadowExplicit' );
Object.defineProperty( Object3D.prototype, 'castShadow', {
	configurable: true, enumerable: true,
	get() {

		return this[ casimirCastShadowExplicit ] !== undefined ? this[ casimirCastShadowExplicit ] : true;

	},
	set( value ) {

		this[ casimirCastShadowExplicit ] = value === true;

	}
} );

Object.defineProperty( Object3D.prototype, 'receiveShadow', {
	configurable: true, enumerable: true,
	get() {

		return this[ casimirReceiveShadowExplicit ] !== undefined ? this[ casimirReceiveShadowExplicit ] : true;

	},
	set( value ) {

		this[ casimirReceiveShadowExplicit ] = value === true;

	}
} );

`;

		}

		output = preserveNodeStorageHooks( output, target );

	}

	return output;

}

async function main() {

	const previous = JSON.parse( await readFile( MANIFEST, 'utf8' ).catch( () => '{}' ) );
	const tarball = await fetch( PIN.tarball );
	const integrity = `sha512-${createHash( 'sha512' ).update( tarball ).digest( 'base64' )}`;
	if ( integrity !== PIN.integrity ) throw new Error( `Three.js integrity mismatch: ${integrity}` );
	const opentype = await fetch( AUXILIARY.url );
	const opentypeIntegrity = `sha512-${createHash( 'sha512' ).update( opentype ).digest( 'base64' )}`;
	if ( opentypeIntegrity !== AUXILIARY.integrity ) throw new Error( `opentype.js integrity mismatch: ${opentypeIntegrity}` );
	const typesTarball = await fetch( OFFICIAL_TYPES.url );
	const typesIntegrity = `sha512-${createHash( 'sha512' ).update( typesTarball ).digest( 'base64' )}`;
	if ( typesIntegrity !== OFFICIAL_TYPES.integrity ) throw new Error( `@types/three integrity mismatch: ${typesIntegrity}` );
	const typesArchive = untar( typesTarball ), typesRoot = join( THREE_ROOT, 'r187-types' );
	await rm( typesRoot, { recursive: true, force: true } );
	for ( const [ path, data ] of typesArchive ) {

		const root = path.startsWith( 'package/' ) ? 'package/' : `${path.split( '/' )[ 0 ]}/`;
		if ( ! path.includes( '/' ) || path.endsWith( '/' ) ) continue;
		const relative = path.slice( root.length );
		if ( isExcludedType( relative.replace( /^src\/renderers\/common\/XRManager\.d\.ts$/i, 'src/renderers/common/XRManager.d.ts' ) ) ||
			relative.toLowerCase() === 'src/renderers/common/xrmanager.d.ts' ||
			relative.toLowerCase().startsWith( 'src/renderers/webxr/' ) ||
			relative.toLowerCase().startsWith( 'examples/jsm/webxr/' ) ) continue;
		const destination = join( typesRoot, relative );
		await mkdir( dirname( destination ), { recursive: true } );
		await writeFile( destination, rewriteTypes( data.toString( 'utf8' ), relative ) );

	}

	const archive = untar( tarball ); const outputs = [];
	for ( const [ path, data ] of archive ) {

		const target = selected( path ); if ( ! target ) continue;
		let moved = target === 'src/upstream/Three.Core.js' ? 'src/upstream/index.mjs' : target.replace( /\.js$/, '.mjs' );
		if ( target === 'addons/controls/OrbitControls.js' ) moved = 'addons/controls/OrbitControls.upstream.mjs';
		const source = data.toString( 'utf8' );
		const body = target === 'src/upstream/Three.Core.js' ? source.replace( /^export \{ WebXRController \}.*\n/gm, '' ) : source;
		outputs.push( [ moved, rewrite( body, moved ) ] );

	}

	outputs.push( [ 'addons/libs/opentype.module.mjs', opentype.toString( 'utf8' ) ] );
	outputs.sort( ( a, b ) => a[ 0 ].localeCompare( b[ 0 ] ) );
	for ( const path of previous.outputs || [] ) {

		const stale = join( THREE_ROOT, path );
		const owned = path.startsWith( 'src/upstream/' ) || path.startsWith( 'addons/' );
		if ( owned && path !== 'addons/controls/OrbitControls.mjs' ) await rm( stale, { force: true } );

	}

	await rm( UPSTREAM, { recursive: true, force: true } );
	for ( const [ path, content ] of outputs ) {

		const destination = join( THREE_ROOT, path ); await mkdir( dirname( destination ), { recursive: true } ); await writeFile( destination, content );

	}

	const manifest = {
		package: '@casimir-gpu/three',
		upstream: { name: 'three', version: PIN.version, tag: PIN.tag, tarball: PIN.tarball, integrity },
		auxiliaryDependencies: [ { name: 'opentype.js', version: '1.3.4', url: AUXILIARY.url, integrity: AUXILIARY.integrity,
			license: 'MIT', reason: 'TTFLoader in r187 imports this module from jsDelivr; the sync rewrites it to the verified local copy.' },
		{ name: '@types/three', version: OFFICIAL_TYPES.version, url: OFFICIAL_TYPES.url, integrity: OFFICIAL_TYPES.integrity,
			license: 'MIT', path: 'packages/three/r187-types', reason: 'Official r187 declaration tree adapted by the native declaration bridge.' } ],
		transformations: [
			{ kind: 'module-extension', from: '.js', to: '.mjs' },
			{ kind: 'package-entry', from: 'three', to: 'src/upstream/index.mjs' },
			{ kind: 'compatibility-export', path: 'addons/controls/OrbitControls.upstream.mjs', export: 'default' },
			{ kind: 'native-override-rename', from: 'addons/controls/OrbitControls.mjs', to: 'addons/controls/OrbitControls.upstream.mjs' },
			{ kind: 'native-shadow-default', path: 'src/upstream/core/Object3D.mjs', castShadow: true, receiveShadow: true, tracksExplicitFalse: true },
			{ kind: 'local-dependency', path: 'addons/loaders/TTFLoader.mjs', dependency: 'addons/libs/opentype.module.mjs' },
		],
		syncedAt: previous.upstream?.version === PIN.version && previous.upstream?.integrity === PIN.integrity ?
			previous.syncedAt : new Date().toISOString(),
		generator: 'scripts/sync_upstream_three.mjs',
		layers: {
			upstreamCore: 'packages/three/src/upstream',
			upstreamAddons: 'packages/three/addons',
			nativeOverrides: [
				'src/renderer/NativeRenderer.mjs', 'src/renderer/HLSLMaterial.mjs', 'src/meshlet',
				'src/raytracing', 'addons/loaders/KTX2Loader.mjs', 'addons/loaders/GLTFLoader.mjs',
				'addons/controls/OrbitControls.mjs',
				'addons/loaders/DirectAssetLoader.mjs', 'addons/passes', 'addons/vendor', 'addons/physics',
				'addons/exporters', 'addons/director', 'addons/compat',
			],
		},
		denyList: [
			'src/renderers/webxr', 'src/renderers/webgl', 'src/renderers/webgpu',
			'src/renderers/webgl-fallback',
			'src/renderers/WebGLRenderer.js', 'src/renderers/WebGPURenderer.js',
			'*.d.ts (WebXR, VR, MR, and common/XRManager declarations)',
			'*WebXR*', '*VRButton*', '*ARButton*', '*XRButton*', '*XRController*', '*Oculus*',
		],
		outputs: outputs.map( ( [ path ] ) => path ),
		counts: {
			core: outputs.filter( ( [ path ] ) => path.startsWith( 'src/upstream/' ) ).length,
			addons: outputs.filter( ( [ path ] ) => path.startsWith( 'addons/' ) ).length,
		},
	};
	await writeFile( MANIFEST, `${JSON.stringify( manifest, null, '\t' )}\n` );
	console.log( `Synced three@${PIN.version}: ${manifest.counts.core} core modules, ${manifest.counts.addons} addon modules` );

}

await main();
