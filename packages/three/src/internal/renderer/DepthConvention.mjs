import { DepthFunc } from '@casimir-gpu/gpu';

/**
 * Returns whether a renderer or frame uses Reversed-Z depth (Near = 1.0, Far = 0.0).
 * @param {{ reversedDepthBuffer?: boolean } | null | undefined} [rendererOrFrame] - Renderer or frame state.
 * @returns {boolean} True when Reversed-Z is active (default for D3D12).
 */
export function isReversedZ( rendererOrFrame ) {

	return rendererOrFrame?.reversedDepthBuffer !== false;

}

/**
 * Returns the depth-buffer clear value for the active depth convention.
 * @param {{ reversedDepthBuffer?: boolean } | null | undefined} [rendererOrFrame] - Renderer or frame state.
 * @returns {number} 0 for Reversed-Z, 1 for Forward-Z.
 */
export function depthClearOf( rendererOrFrame ) {

	return isReversedZ( rendererOrFrame ) ? 0 : 1;

}

/**
 * Returns the default opaque depth-comparison function for the active depth convention.
 * @param {{ reversedDepthBuffer?: boolean } | null | undefined} [rendererOrFrame] - Renderer or frame state.
 * @returns {number} DepthFunc.GREATER_EQUAL for Reversed-Z, DepthFunc.LESS_EQUAL for Forward-Z.
 */
export function depthCompareOf( rendererOrFrame ) {

	return isReversedZ( rendererOrFrame ) ? DepthFunc.GREATER_EQUAL : DepthFunc.LESS_EQUAL;

}

/**
 * Returns a stable cache key for a camera's depth convention so compiled shaders
 * distinguish OpenGL [-1, 1] cameras from WebGPU [0, 1] (and pre-reversed) cameras.
 * @param {{ coordinateSystem?: number; _reversedDepth?: boolean } | null} [camera=null] - Source camera.
 * @returns {string} Depth convention cache key.
 */
export function depthConventionKey( camera = null ) {

	return camera?.coordinateSystem === 2001
		? `2001:${camera._reversedDepth === true}`
		: '2000';

}

/**
 * Translates a Three.js Material depthFunc (NeverDepth=0, AlwaysDepth=1, LessDepth=2,
 * LessEqualDepth=3, EqualDepth=4, GreaterEqualDepth=5, GreaterDepth=6, NotEqualDepth=7)
 * into a native Casimir DepthFunc enum, inverting directional tests under Reversed-Z.
 * @param {{ depthFunc?: number } | null | undefined} material - Three.js material.
 * @param {{ reversedDepthBuffer?: boolean } | null | undefined} [rendererOrFrame=null] - Renderer or frame state.
 * @returns {number} Native Casimir DepthFunc value.
 */
export function resolveMaterialDepthFunc( material, rendererOrFrame = null ) {

	const reversed = isReversedZ( rendererOrFrame );
	const mode = material?.depthFunc;
	switch ( mode ) {

		case 0: return DepthFunc.NEVER;
		case 1: return DepthFunc.ALWAYS;
		case 2: return reversed ? DepthFunc.GREATER : DepthFunc.LESS;
		case 3: return reversed ? DepthFunc.GREATER_EQUAL : DepthFunc.LESS_EQUAL;
		case 4: return DepthFunc.EQUAL;
		case 5: return reversed ? DepthFunc.LESS_EQUAL : DepthFunc.GREATER_EQUAL;
		case 6: return reversed ? DepthFunc.LESS : DepthFunc.GREATER;
		case 7: return DepthFunc.NOT_EQUAL;
		default: return depthCompareOf( rendererOrFrame );

	}

}

/**
 * Remaps a camera projection matrix in-place to D3D12 [0, 1] clip-space depth
 * (Reversed-Z [1, 0] when reversedZ is true, Forward-Z [0, 1] when false).
 * Handles both OpenGL [-1, 1] cameras (default) and WebGPU [0, 1] cameras
 * (`coordinateSystem === 2001`, with optional `_reversedDepth`) without double-remapping.
 * @param {{ elements: number[] | Float32Array }} projection - Matrix4-like projection matrix.
 * @param {boolean} [reversedZ=true] - Whether to remap to Reversed-Z.
 * @param {{ coordinateSystem?: number; _reversedDepth?: boolean } | null} [camera=null] - Optional source camera.
 * @returns {{ elements: number[] | Float32Array }} The mutated projection matrix.
 */
export function remapProjectionToD3D12( projection, reversedZ = true, camera = null ) {

	const e = projection.elements;
	const isWebGpuDepth = camera?.coordinateSystem === 2001;
	if ( isWebGpuDepth ) {

		const alreadyReversed = camera._reversedDepth === true;
		if ( alreadyReversed === reversedZ ) return projection;
		for ( let column = 0; column < 4; column ++ ) {

			const zIndex = column * 4 + 2;
			const wIndex = column * 4 + 3;
			e[ zIndex ] = e[ wIndex ] - e[ zIndex ];

		}

		return projection;

	}

	for ( let column = 0; column < 4; column ++ ) {

		const zIndex = column * 4 + 2;
		const wIndex = column * 4 + 3;
		e[ zIndex ] = reversedZ
			? 0.5 * ( e[ wIndex ] - e[ zIndex ] )
			: 0.5 * ( e[ zIndex ] + e[ wIndex ] );

	}

	return projection;

}
