import { context } from '../upstream/nodes/core/ContextNode.mjs';
import { WebGPUCoordinateSystem } from '../upstream/constants.mjs';
export { samplerState, selectSamplerName, textureHelpers } from './HLSLTextureHelpers.mjs';

export const types = {
	float: 'float', int: 'int', uint: 'uint', bool: 'bool', color: 'float3',
	vec2: 'float2', vec3: 'float3', vec4: 'float4',
	ivec2: 'int2', ivec3: 'int3', ivec4: 'int4',
	uvec2: 'uint2', uvec3: 'uint3', uvec4: 'uint4',
	bvec2: 'bool2', bvec3: 'bool3', bvec4: 'bool4',
	mat2: 'float2x2', mat3: 'float3x3', mat4: 'float4x4',
};

export const methods = {
	mix: 'lerp', fract: 'frac', inversesqrt: 'rsqrt', dFdx: 'ddx', dFdy: 'ddy',
	dpdx: 'ddx', dpdy: 'ddy', fwidth: 'fwidth', atan: 'atan2',
	equal: 'CasimirEqual', notEqual: 'CasimirNotEqual', lessThan: 'CasimirLessThan',
	greaterThan: 'CasimirGreaterThan', lessThanEqual: 'CasimirLessThanEqual',
	greaterThanEqual: 'CasimirGreaterThanEqual', mod: 'CasimirMod', mod_float: 'CasimirMod',
	mod_vec2: 'CasimirMod', mod_vec3: 'CasimirMod', mod_vec4: 'CasimirMod',
	bitcast: 'asfloat', floatpack_snorm_2x16: 'CasimirPackSnorm2x16',
	floatpack_unorm_2x16: 'CasimirPackUnorm2x16',
	floatunpack_snorm_2x16: 'CasimirUnpackSnorm2x16',
	floatunpack_unorm_2x16: 'CasimirUnpackUnorm2x16',
	inverse: 'CasimirInverse',
};

export const attributeSemantics = {
	position: [ 0, 'POSITION' ], normal: [ 0, 'NORMAL' ], uv: [ 0, 'TEXCOORD', 0 ],
	uv1: [ 0, 'TEXCOORD', 1 ], color: [ 0, 'COLOR', 0 ], tangent: [ 0, 'TANGENT' ],
	skinIndex: [ 0, 'BLENDINDICES', 0 ], skinWeight: [ 0, 'BLENDWEIGHTS', 0 ],
};

export const numericHelpers = `
float CasimirMod( float x, float y ) { return x - y * floor( x / y ); }
float2 CasimirMod( float2 x, float2 y ) { return x - y * floor( x / y ); }
float3 CasimirMod( float3 x, float3 y ) { return x - y * floor( x / y ); }
float4 CasimirMod( float4 x, float4 y ) { return x - y * floor( x / y ); }
float CasimirMul( float a, float b ) { return a * b; }
float2 CasimirMul( float2 a, float2 b ) { return a * b; }
float3 CasimirMul( float3 a, float3 b ) { return a * b; }
float4 CasimirMul( float4 a, float4 b ) { return a * b; }
float2 CasimirMul( float a, float2 b ) { return a * b; }
float3 CasimirMul( float a, float3 b ) { return a * b; }
float4 CasimirMul( float a, float4 b ) { return a * b; }
float2 CasimirMul( float2 a, float b ) { return a * b; }
float3 CasimirMul( float3 a, float b ) { return a * b; }
float4 CasimirMul( float4 a, float b ) { return a * b; }
float2 CasimirMul( float2x2 a, float2 b ) { return mul( a, b ); }
float3 CasimirMul( float3x3 a, float3 b ) { return mul( a, b ); }
float4 CasimirMul( float4x4 a, float4 b ) { return mul( a, b ); }
float4 CasimirMul( float4x4 a, float3 b ) { return mul( a, float4( b, 0.0 ) ); }
float2 CasimirMul( float2 a, float2x2 b ) { return mul( a, b ); }
float3 CasimirMul( float3 a, float3x3 b ) { return mul( a, b ); }
float4 CasimirMul( float4 a, float4x4 b ) { return mul( a, b ); }
float2x2 CasimirMul( float2x2 a, float2x2 b ) { return mul( a, b ); }
float3x3 CasimirMul( float3x3 a, float3x3 b ) { return mul( a, b ); }
float4x4 CasimirMul( float4x4 a, float4x4 b ) { return mul( a, b ); }
float2x2 CasimirInverse( float2x2 m ) {
	float det = m[0][0] * m[1][1] - m[0][1] * m[1][0];
	float invDet = abs( det ) > 1e-12f ? ( 1.0f / det ) : 0.0f;
	return float2x2( m[1][1], -m[0][1], -m[1][0], m[0][0] ) * invDet;
}
float3x3 CasimirInverse( float3x3 m ) {
	float3 c0 = float3( m[1][1] * m[2][2] - m[1][2] * m[2][1], m[0][2] * m[2][1] - m[0][1] * m[2][2], m[0][1] * m[1][2] - m[0][2] * m[1][1] );
	float3 c1 = float3( m[1][2] * m[2][0] - m[1][0] * m[2][2], m[0][0] * m[2][2] - m[0][2] * m[2][0], m[0][2] * m[1][0] - m[0][0] * m[1][2] );
	float3 c2 = float3( m[1][0] * m[2][1] - m[1][1] * m[2][0], m[0][1] * m[2][0] - m[0][0] * m[2][1], m[0][0] * m[1][1] - m[0][1] * m[1][0] );
	float det = m[0][0] * c0.x + m[0][1] * c1.x + m[0][2] * c2.x;
	float invDet = abs( det ) > 1e-12f ? ( 1.0f / det ) : 0.0f;
	return float3x3( c0.x, c0.y, c0.z, c1.x, c1.y, c1.z, c2.x, c2.y, c2.z ) * invDet;
}
float4x4 CasimirInverse( float4x4 m ) {
	float a00 = m[0][0], a01 = m[0][1], a02 = m[0][2], a03 = m[0][3];
	float a10 = m[1][0], a11 = m[1][1], a12 = m[1][2], a13 = m[1][3];
	float a20 = m[2][0], a21 = m[2][1], a22 = m[2][2], a23 = m[2][3];
	float a30 = m[3][0], a31 = m[3][1], a32 = m[3][2], a33 = m[3][3];
	float b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
	float b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
	float b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
	float b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
	float det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
	float invDet = abs( det ) > 1e-12f ? ( 1.0f / det ) : 0.0f;
	return float4x4(
		a11 * b11 - a12 * b10 + a13 * b09, a02 * b10 - a01 * b11 - a03 * b09, a31 * b05 - a32 * b04 + a33 * b03, a22 * b04 - a21 * b05 - a23 * b03,
		a12 * b08 - a10 * b11 - a13 * b07, a00 * b11 - a02 * b08 + a03 * b07, a32 * b02 - a30 * b05 - a33 * b01, a20 * b05 - a22 * b02 + a23 * b01,
		a10 * b10 - a11 * b08 + a13 * b06, a01 * b08 - a00 * b10 - a03 * b06, a30 * b04 - a31 * b02 + a33 * b00, a21 * b02 - a20 * b04 - a23 * b00,
		a11 * b07 - a10 * b09 - a12 * b06, a00 * b09 - a01 * b07 + a02 * b06, a31 * b01 - a30 * b03 - a32 * b00, a20 * b03 - a21 * b01 + a22 * b00
	) * invDet;
}
`;

export function createFacade( renderer, material = null ) {

	const backend = {
		capabilities: {
			getUniformBufferLimit: () => 65536,
			getMaxAnisotropy: () => 16,
		},
	};
	return new Proxy( renderer || {}, {
		get( target, property ) {

			if ( property === 'contextNode' ) return target.contextNode?.isContextNode ? target.contextNode : context( {} );
			if ( property === 'backend' ) return backend;
			if ( property === 'library' ) return target.library || { fromMaterial: ( mat ) => mat?.isNodeMaterial ? mat : null };
			if ( property === 'lighting' ) return target.lighting || { enabled: false };
			if ( property === 'coordinateSystem' ) return WebGPUCoordinateSystem;
			if ( property === 'debug' ) return { ...( target.debug || {} ),
				diagnostics: { keywords: true, ...( target.debug?.diagnostics || {} ) } };
			if ( property === 'isRenderer' ) return target.isRenderer ?? true;
			if ( property === 'getRenderTarget' ) return () => {

				const rt = typeof target.getRenderTarget === 'function' ? target.getRenderTarget() : null;
				if ( rt ) return rt;
				const activeMrt = material?.mrtNode || ( typeof target.getMRT === 'function' ? target.getMRT() : null );
				if ( activeMrt?.outputNodes ) {

					const w = Math.max( 1, Number( target.renderWidth ?? target.width ?? 1 ) || 1 );
					const h = Math.max( 1, Number( target.renderHeight ?? target.height ?? 1 ) || 1 );
					return {
						width: w, height: h,
						viewport: { x: 0, y: 0, z: w, w: h },
						textures: Object.keys( activeMrt.outputNodes ).map( ( name ) => ( { name } ) ),
					};

				}

				return null;

			};
			if ( property === 'getCanvasTarget' ) return typeof target.getCanvasTarget === 'function' ? target.getCanvasTarget.bind( target ) : () => null;
			if ( property === 'getMRT' ) return typeof target.getMRT === 'function' ? target.getMRT.bind( target ) : () => null;
			if ( property === 'hasCompatibility' ) return typeof target.hasCompatibility === 'function' ? target.hasCompatibility.bind( target ) : () => false;
			if ( property === 'shadowMap' ) return target.shadowMap || { enabled: false };
			if ( property === 'reversedDepthBuffer' ) return target.reversedDepthBuffer ?? true;
			if ( property === 'logarithmicDepthBuffer' ) return target.logarithmicDepthBuffer ?? false;
			if ( property === 'outputColorSpace' ) return target.outputColorSpace || 'srgb';
			if ( property === 'currentSamples' ) return target.currentSamples ?? 0;
			const value = Reflect.get( target, property ); return typeof value === 'function' ? value.bind( target ) : value;

		},
	} );

}

export function expandScalarSplats( source ) {

	if ( typeof source !== 'string' ) return source;

	const expression = /\b(float|int|uint|bool)([234])\(/g;
	let cursor = 0, output = '', match;
	while ( ( match = expression.exec( source ) ) !== null ) {

		const open = expression.lastIndex, start = match.index;
		let depth = 1, close = open;
		while ( ++ close < source.length && depth > 0 ) {

			if ( source[ close ] === '(' ) depth ++;
			else if ( source[ close ] === ')' ) depth --;

		}

		if ( depth !== 0 ) break;
		const body = source.slice( open, close - 1 ), argumentsList = [];
		let argumentStart = 0, argumentDepth = 0, commas = 0;
		for ( let index = 0; index < body.length; index ++ ) {

			if ( body[ index ] === '(' ) argumentDepth ++;
			else if ( body[ index ] === ')' ) argumentDepth --;
			else if ( body[ index ] === ',' && argumentDepth === 0 ) {

				argumentsList.push( body.slice( argumentStart, index ).trim() ); argumentStart = index + 1; commas ++;

			}

		}

		argumentsList.push( body.slice( argumentStart ).trim() );
		if ( commas === 0 ) {

			const value = expandScalarSplats( argumentsList[ 0 ] );
			output += source.slice( cursor, start ) + `${ match[ 1 ] }${ match[ 2 ] }( ${
				Array( Number( match[ 2 ] ) ).fill( value ).join( ', ' ) } )`;
			cursor = close; expression.lastIndex = cursor;

		} else {

			expression.lastIndex = open + 1;

		}

	}

	return output + source.slice( cursor );

}
