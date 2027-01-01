/**
 * Applies an opt-in radial deadzone to a 2D analog stick vector without mutating hardware snapshots.
 * @param {number} x - Horizontal stick axis in [-1, 1].
 * @param {number} y - Vertical stick axis in [-1, 1].
 * @param {number} [innerDeadzone=0.08] - Inner deadzone radius in [0, 0.99].
 * @param {number} [outerDeadzone=0.98] - Outer saturation radius in (innerDeadzone, 1].
 * @returns {{ x: number, y: number, magnitude: number }} Rescaled stick coordinates and magnitude.
 */
export function applyRadialDeadzone( x, y, innerDeadzone = 0.08, outerDeadzone = 0.98 ) {

	const mag = Math.hypot( x, y );
	const inner = Math.max( 0, Math.min( 0.99, innerDeadzone ) );
	const outer = Math.max( inner + 1e-4, Math.min( 1, outerDeadzone ) );
	if ( mag <= inner || mag === 0 ) {

		return { x: 0, y: 0, magnitude: 0 };

	}

	const scaled = Math.min( 1, ( mag - inner ) / ( outer - inner ) );
	const gain = scaled / mag;
	return { x: x * gain, y: y * gain, magnitude: scaled };

}

/**
 * Applies an opt-in 1D axial deadzone to a scalar trigger or stick axis.
 * @param {number} value - Raw axis value in [-1, 1].
 * @param {number} [innerDeadzone=0.05] - Inner deadzone threshold.
 * @param {number} [outerDeadzone=0.98] - Outer saturation threshold.
 * @returns {number} Rescaled scalar axis value preserving sign.
 */
export function applyAxialDeadzone( value, innerDeadzone = 0.05, outerDeadzone = 0.98 ) {

	const abs = Math.abs( value );
	const inner = Math.max( 0, Math.min( 0.99, innerDeadzone ) );
	const outer = Math.max( inner + 1e-4, Math.min( 1, outerDeadzone ) );
	if ( abs <= inner ) return 0;
	const scaled = Math.min( 1, ( abs - inner ) / ( outer - inner ) );
	return value < 0 ? - scaled : scaled;

}

/**
 * Applies a power response curve to a normalized axis value while preserving sign.
 * @param {number} value - Normalized input value in [-1, 1].
 * @param {number} [exponent=2] - Positive curve exponent (1 = linear, >1 = fine precision near center).
 * @returns {number} Curved value in [-1, 1].
 */
export function applyResponseCurve( value, exponent = 2 ) {

	const exp = exponent > 0 && Number.isFinite( exponent ) ? exponent : 1;
	const clamped = Math.max( - 1, Math.min( 1, value ) );
	const mag = Math.pow( Math.abs( clamped ), exp );
	return clamped < 0 ? - mag : mag;

}

/**
 * Computes pressed and released button edge bitmasks between two consecutive hardware snapshots.
 * @param {number} previousMask - Button bitmask from the prior frame.
 * @param {number} currentMask - Button bitmask from the current frame.
 * @returns {{ pressed: number, released: number, held: number }} Rising, falling, and held bitmasks.
 */
export function diffButtons( previousMask, currentMask ) {

	const prev = previousMask >>> 0;
	const curr = currentMask >>> 0;
	const changed = ( prev ^ curr ) >>> 0;
	return {
		pressed: ( changed & curr ) >>> 0,
		released: ( changed & prev ) >>> 0,
		held: curr,
	};

}
