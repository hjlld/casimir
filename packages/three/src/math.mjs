const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
let nextId = 0;

/**
			* Numeric helpers for angles, interpolation, powers of two, and identifiers.
			* @type {typeof import('@casimir-gpu/three').MathUtils}
			*/
export const MathUtils = Object.freeze( {
	DEG2RAD,
	RAD2DEG,
	generateUUID: () => `00000000-0000-4000-8000-${String( ++ nextId ).padStart( 12, '0' )}`,
	clamp: ( v, min, max ) => Math.max( min, Math.min( max, v ) ),
	euclideanModulo: ( n, m ) => ( ( n % m ) + m ) % m,
	lerp: ( a, b, t ) => a + ( b - a ) * t,
	degToRad: ( d ) => d * DEG2RAD,
	radToDeg: ( r ) => r * RAD2DEG,
	isPowerOfTwo: ( v ) => v > 0 && ( v & ( v - 1 ) ) === 0,
	ceilPowerOfTwo: ( v ) => 2 ** Math.ceil( Math.log2( v ) ),
	floorPowerOfTwo: ( v ) => 2 ** Math.floor( Math.log2( v ) ),
	smoothstep: ( x, min, max ) => {

		const t = Math.max( 0, Math.min( 1, ( x - min ) / ( max - min ) ) );
		return t * t * ( 3 - 2 * t );

	},
	damp: ( x, y, lambda, dt ) => x + ( y - x ) * ( 1 - Math.exp( - lambda * dt ) ),
} );


/** A two-dimensional vector of numbers. */
export class Vector2 {

	/**
			* Creates a two-dimensional vector of numbers.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			*/
	constructor( x = 0, y = 0 ) {

		this.x = x; this.y = y; this.isVector2 = true;

	}
	/**
			* Sets both components.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( x, y ) {

		this.x = x; this.y = y; return this;

	}
	/**
			* Copies the components of another value.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( v ) {

		this.x = v.x; this.y = v.y; return this;

	}
	/**
			* Returns an independent copy.
			* @returns {Vector2} Independent copy.
			*/
	clone() {

		return new this.constructor( this.x, this.y );

	}
	/**
			* Adds another vector component-wise.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	add( v ) {

		this.x += v.x; this.y += v.y; return this;

	}
	/**
			* Subtracts another vector component-wise.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	sub( v ) {

		this.x -= v.x; this.y -= v.y; return this;

	}
	/**
			* Multiplies every component by a scalar.
			* @param {number} s - Scalar multiplier applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	mulScalar( s ) {

		this.x *= s; this.y *= s; return this;

	}
	/**
			* Multiplies every component by a scalar.
			* @param {number} s - Scalar multiplier applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiplyScalar( s ) {

		return this.mulScalar( s );

	}
	/**
			* Divides every component by a scalar.
			* @param {number} s - Divisor applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	divScalar( s ) {

		return this.mulScalar( 1 / s );

	}
	/**
			* Returns the squared Euclidean length.
			* @returns {number} Computed numeric value.
			*/
	lengthSq() {

		return this.x * this.x + this.y * this.y;

	}
	/**
			* Returns the Euclidean length.
			* @returns {number} Computed numeric value.
			*/
	length() {

		return Math.hypot( this.x, this.y );

	}
	/**
			* Returns the Euclidean distance to another vector.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {number} Computed numeric value.
			*/
	distanceTo( v ) {

		return Math.hypot( v.x - this.x, v.y - this.y );

	}
	/**
			* Returns the scalar dot product with another vector.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {number} Computed numeric value.
			*/
	dot( v ) {

		return this.x * v.x + this.y * v.y;

	}
	/**
			* Scales the value to unit length.
			* @returns {this} Returns this instance for method chaining.
			*/
	normalize() {

		const l = this.length() || 1; return this.mulScalar( 1 / l );

	}
	/**
			* Linearly interpolates toward the target without clamping the result.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @param {number} t - Parameter or angle.
			* @returns {this} Returns this instance for method chaining.
			*/
	lerp( v, t ) {

		return this.add( v.clone().sub( this ).multiplyScalar( t ) );

	}
	/**
			* Sets both components to one scalar.
			* @param {number} s - Scalar assigned to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	setScalar( s ) {

		return this.set( s, s );

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @param {number} o - Origin or array offset.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a, o = 0 ) {

		this.x = a[ o ]; this.y = a[ o + 1 ]; return this;

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @param {number} o - Origin or array offset.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [], o = 0 ) {

		a[ o ] = this.x; a[ o + 1 ] = this.y; return a;

	}
	/**
			* Tests exact component equality.
			* @param {Vector2} v - 2D vector components used by the operation.
			* @returns {boolean} Whether the condition holds.
			*/
	equals( v ) {

		return this.x === v.x && this.y === v.y;

	}

}
/** A three-dimensional vector with Euclidean geometry operations. */
export class Vector3 {

	/**
			* Creates a three-dimensional vector with Euclidean geometry operations.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			*/
	constructor( x = 0, y = 0, z = 0 ) {

		this.x = x; this.y = y; this.z = z; this.isVector3 = true;

	}
	/**
			* Sets all three components.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( x, y, z ) {

		this.x = x; this.y = y; this.z = z; return this;

	}
	/**
			* Sets all three components to one scalar.
			* @param {number} s - Scalar assigned to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	setScalar( s ) {

		return this.set( s, s, s );

	}
	/**
			* Copies the components of another value.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( v ) {

		this.x = v.x; this.y = v.y; this.z = v.z; return this;

	}
	/**
			* Returns an independent copy.
			* @returns {Vector3} Independent copy.
			*/
	clone() {

		return new this.constructor( this.x, this.y, this.z );

	}
	/**
			* Adds another vector component-wise.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	add( v ) {

		this.x += v.x; this.y += v.y; this.z += v.z; return this;

	}
	/**
			* Sets this vector to the sum of two vectors.
			* @param {Vector3} a - First addend.
			* @param {Vector3} b - Right operand.
			* @returns {this} Returns this instance for method chaining.
			*/
	addVectors( a, b ) {

		return this.set( a.x + b.x, a.y + b.y, a.z + b.z );

	}
	/**
			* Adds another vector multiplied by a scalar.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @param {number} s - Scalar multiplier applied to `v`.
			* @returns {this} Returns this instance for method chaining.
			*/
	addScaledVector( v, s ) {

		this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this;

	}
	/**
			* Subtracts another vector component-wise.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	sub( v ) {

		this.x -= v.x; this.y -= v.y; this.z -= v.z; return this;

	}
	/**
			* Sets this vector to the difference of two vectors.
			* @param {Vector3} a - Vector from which `b` is subtracted.
			* @param {Vector3} b - Right operand.
			* @returns {this} Returns this instance for method chaining.
			*/
	subVectors( a, b ) {

		return this.set( a.x - b.x, a.y - b.y, a.z - b.z );

	}
	/**
			* Multiplies this vector component-wise by another vector.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiply( v ) {

		this.x *= v.x; this.y *= v.y; this.z *= v.z; return this;

	}
	/**
			* Multiplies every component by a scalar.
			* @param {number} s - Scalar multiplier applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiplyScalar( s ) {

		this.x *= s; this.y *= s; this.z *= s; return this;

	}
	/**
			* Divides every component by a scalar.
			* @param {number} s - Divisor applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	divideScalar( s ) {

		return this.multiplyScalar( 1 / s );

	}
	/**
			* Reverses the sign of every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	negate() {

		return this.multiplyScalar( - 1 );

	}
	/**
			* Returns the scalar dot product with another vector.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {number} Computed numeric value.
			*/
	dot( v ) {

		return this.x * v.x + this.y * v.y + this.z * v.z;

	}
	/**
			* Sets this vector to the cross product with another vector.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	cross( v ) {

		return this.crossVectors( this, v );

	}
	/**
			* Sets this vector to the cross product of two vectors.
			* @param {Vector3} a - First cross-product operand.
			* @param {Vector3} b - Right operand.
			* @returns {this} Returns this instance for method chaining.
			*/
	crossVectors( a, b ) {

		const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
		return this.set( x, y, z );

	}
	/**
			* Returns the squared Euclidean length.
			* @returns {number} Computed numeric value.
			*/
	lengthSq() {

		return this.dot( this );

	}
	/**
			* Returns the Euclidean length.
			* @returns {number} Computed numeric value.
			*/
	length() {

		return Math.sqrt( this.lengthSq() );

	}
	/**
			* Returns the squared distance to another vector.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {number} Computed numeric value.
			*/
	distanceToSquared( v ) {

		return this.distanceTo( v ) ** 2;

	}
	/**
			* Returns the Euclidean distance to another vector.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {number} Computed numeric value.
			*/
	distanceTo( v ) {

		return Math.hypot( this.x - v.x, this.y - v.y, this.z - v.z );

	}
	/**
			* Scales the value to unit length.
			* @returns {this} Returns this instance for method chaining.
			*/
	normalize() {

		const l = this.length() || 1; return this.divideScalar( l );

	}
	/**
			* Sets the vector length while preserving its direction.
			* @param {number} l - Left view bound.
			* @returns {this} Returns this instance for method chaining.
			*/
	setLength( l ) {

		return this.normalize().multiplyScalar( l );

	}
	/**
			* Interpolates toward another vector by a fraction.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @param {number} t - Parameter or angle.
			* @returns {this} Returns this instance for method chaining.
			*/
	lerp( v, t ) {

		return this.addScaledVector( v.clone().sub( this ), t );

	}
	/**
			* Projects this vector onto a plane normal.
			* @param {Vector3} n - Normal or near plane.
			* @returns {this} Returns this instance for method chaining.
			*/
	projectOnPlane( n ) {

		return this.sub( n.clone().multiplyScalar( this.dot( n ) ) );

	}
	/**
			* Reflects this vector across a plane normal.
			* @param {Vector3} n - Normal or near plane.
			* @returns {this} Returns this instance for method chaining.
			*/
	reflect( n ) {

		return this.sub( n.clone().multiplyScalar( 2 * this.dot( n ) ) );

	}
	/**
			* Rotates this vector by a quaternion.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	applyQuaternion( q ) {

		const x = this.x, y = this.y, z = this.z, { x: qx, y: qy, z: qz, w: qw } = q;
		const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z;
		const iz = qw * z + qx * y - qy * x, iw = - qx * x - qy * y - qz * z;
		return this.set( ix * qw + iw * - qx + iy * - qz - iz * - qy,
			iy * qw + iw * - qy + iz * - qx - ix * - qz,
			iz * qw + iw * - qz + ix * - qy - iy * - qx );

	}
	/**
			* Transforms this point by a four-by-four matrix with perspective division.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	applyMatrix4( m ) {

		const e = m.elements, x = this.x, y = this.y, z = this.z;
		const w = 1 / ( e[ 3 ] * x + e[ 7 ] * y + e[ 11 ] * z + e[ 15 ] );
		return this.set( ( e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ] ) * w,
			( e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ] ) * w,
			( e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z + e[ 14 ] ) * w );

	}
	/**
			* Loads the translation column of a matrix.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromMatrixPosition( m ) {

		return this.fromArray( m.elements, 12 );

	}
	/**
			* Loads one column from a matrix.
			* @param {Matrix4} m - Matrix.
			* @param {number} c - Center, column, color, or constant.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromMatrixColumn( m, c ) {

		return this.fromArray( m.elements, c * 4 );

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @param {number} o - Origin or array offset.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a, o = 0 ) {

		this.x = a[ o ]; this.y = a[ o + 1 ]; this.z = a[ o + 2 ]; return this;

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @param {number} o - Origin or array offset.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [], o = 0 ) {

		a[ o ] = this.x; a[ o + 1 ] = this.y; a[ o + 2 ] = this.z; return a;

	}
	/**
			* Returns the components as a JSON-compatible array.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toJSON() {

		return this.toArray();

	}
	/**
			* Tests exact component equality.
			* @param {Vector3} v - 3D vector components used by the operation.
			* @returns {boolean} Whether the condition holds.
			*/
	equals( v ) {

		return this.x === v.x && this.y === v.y && this.z === v.z;

	}

}

/** A four-dimensional vector of numbers. */
export class Vector4 {

	/**
			* Creates a four-dimensional vector of numbers.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {number} w - W component or lower bound.
			*/
	constructor( x = 0, y = 0, z = 0, w = 1 ) {

		this.x = x; this.y = y; this.z = z; this.w = w; this.isVector4 = true;

	}
	/**
			* Sets all four components.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {number} w - W component or lower bound.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( x, y, z, w ) {

		this.x = x; this.y = y; this.z = z; this.w = w; return this;

	}
	/**
			* Copies the components of another value.
			* @param {Vector4} v - 4D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( v ) {

		return this.set( v.x, v.y, v.z, v.w );

	}
	/**
			* Returns an independent copy.
			* @returns {Vector4} Independent copy.
			*/
	clone() {

		return new Vector4( this.x, this.y, this.z, this.w );

	}
	/**
			* Adds another vector component-wise.
			* @param {Vector4} v - 4D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	add( v ) {

		this.x += v.x; this.y += v.y; this.z += v.z; this.w += v.w; return this;

	}
	/**
			* Subtracts another vector component-wise.
			* @param {Vector4} v - 4D vector components used by the operation.
			* @returns {this} Returns this instance for method chaining.
			*/
	sub( v ) {

		this.x -= v.x; this.y -= v.y; this.z -= v.z; this.w -= v.w; return this;

	}
	/**
			* Multiplies every component by a scalar.
			* @param {number} s - Scalar multiplier applied to every component.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiplyScalar( s ) {

		return this.set( this.x * s, this.y * s, this.z * s, this.w * s );

	}
	/**
			* Returns the Euclidean length.
			* @returns {number} Computed numeric value.
			*/
	length() {

		return Math.hypot( this.x, this.y, this.z, this.w );

	}
	/**
			* Scales the value to unit length.
			* @returns {this} Returns this instance for method chaining.
			*/
	normalize() {

		return this.multiplyScalar( 1 / ( this.length() || 1 ) );

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @param {number} o - Origin or array offset.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a, o = 0 ) {

		this.x = a[ o ]; this.y = a[ o + 1 ]; this.z = a[ o + 2 ]; this.w = a[ o + 3 ]; return this;

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @param {number} o - Origin or array offset.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [], o = 0 ) {

		a.splice( o, 4, this.x, this.y, this.z, this.w ); return a;

	}
	/**
			* Stores a quaternion axis and rotation angle.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	setAxisAngleFromQuaternion( q ) {

		return this.set( q.x, q.y, q.z, 2 * Math.acos( q.w ) );

	}

}


/** A unit-quaternion value used to represent three-dimensional rotation. */
export class Quaternion {

	/**
			* Creates a unit-quaternion value used to represent three-dimensional rotation.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {number} w - W component or lower bound.
			*/
	constructor( x = 0, y = 0, z = 0, w = 1 ) {

		this.x = x; this.y = y; this.z = z; this.w = w; this.isQuaternion = true; this._onChange = () => {};

	}
	/**
			* Sets the components to the supplied values.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {number} w - W component or lower bound.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( x, y, z, w ) {

		this.x = x; this.y = y; this.z = z; this.w = w; this._onChange(); return this;

	}
	/**
			* Copies the components of another value.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( q ) {

		return this.set( q.x, q.y, q.z, q.w );

	}
	/**
			* Returns an independent copy.
			* @returns {Quaternion} Independent copy.
			*/
	clone() {

		return new Quaternion( this.x, this.y, this.z, this.w );

	}
	/**
			* Sets the identity rotation.
			* @returns {this} Returns this instance for method chaining.
			*/
	identity() {

		return this.set( 0, 0, 0, 1 );

	}
	/**
			* Inverts the quaternion, assuming unit length.
			* @returns {this} Returns this instance for method chaining.
			*/
	invert() {

		return this.conjugate();

	}
	/**
			* Negates the vector part while preserving the scalar part.
			* @returns {this} Returns this instance for method chaining.
			*/
	conjugate() {

		return this.set( - this.x, - this.y, - this.z, this.w );

	}
	/**
			* Scales the value to unit length.
			* @returns {this} Returns this instance for method chaining.
			*/
	normalize() {

		const l = Math.hypot( this.x, this.y, this.z, this.w ) || 1; return this.set( this.x / l, this.y / l, this.z / l, this.w / l );

	}
	/**
			* Right-multiplies this quaternion by another.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiply( q ) {

		return this.multiplyQuaternions( this, q );

	}
	/**
			* Left-multiplies this quaternion by another.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	premultiply( q ) {

		return this.multiplyQuaternions( q, this );

	}
	/**
			* Sets this quaternion to the product of two quaternions.
			* @param {Quaternion} a - Left-hand quaternion factor.
			* @param {number} b - Right operand.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiplyQuaternions( a, b ) {

		return this.set( a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
			a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
			a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
			a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z );

	}
	/**
			* Creates a rotation around an axis.
			* @param {number} axis - Axis direction.
			* @param {number} angle - Angle in radians.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromAxisAngle( axis, angle ) {

		const s = Math.sin( angle / 2 ); return this.set( axis.x * s, axis.y * s, axis.z * s, Math.cos( angle / 2 ) );

	}
	/**
			* Creates a rotation from Euler angles.
			* @param {Euler} euler - Source Euler angles.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromEuler( euler ) {

		const c1 = Math.cos( euler.x / 2 ), c2 = Math.cos( euler.y / 2 ), c3 = Math.cos( euler.z / 2 );
		const s1 = Math.sin( euler.x / 2 ), s2 = Math.sin( euler.y / 2 ), s3 = Math.sin( euler.z / 2 );
		if ( euler.order === 'YXZ' ) return this.set( s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3 );
		return this.set( s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3 );

	}
	/**
			* Creates a rotation from a pure rotation matrix.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromRotationMatrix( m ) {

		const t = m.elements, m11 = t[ 0 ], m12 = t[ 4 ], m13 = t[ 8 ], m21 = t[ 1 ], m22 = t[ 5 ], m23 = t[ 9 ], m31 = t[ 2 ], m32 = t[ 6 ], m33 = t[ 10 ], tr = m11 + m22 + m33;
		if ( tr > 0 ) {

			const s = 0.5 / Math.sqrt( tr + 1 ); return this.set( ( m32 - m23 ) * s, ( m13 - m31 ) * s, ( m21 - m12 ) * s, 0.25 / s );

		}

		if ( m11 > m22 && m11 > m33 ) {

			const s = 2 * Math.sqrt( 1 + m11 - m22 - m33 ); return this.set( 0.25 * s, ( m12 + m21 ) / s, ( m13 + m31 ) / s, ( m32 - m23 ) / s );

		}

		if ( m22 > m33 ) {

			const s = 2 * Math.sqrt( 1 + m22 - m11 - m33 ); return this.set( ( m12 + m21 ) / s, 0.25 * s, ( m23 + m32 ) / s, ( m13 - m31 ) / s );

		}

		const s = 2 * Math.sqrt( 1 + m33 - m11 - m22 ); return this.set( ( m13 + m31 ) / s, ( m23 + m32 ) / s, 0.25 * s, ( m21 - m12 ) / s );

	}
	/**
			* Interpolates toward another quaternion along the shortest arc.
			* @param {Quaternion} qb - Target quaternion.
			* @param {number} t - Parameter or angle.
			* @returns {this} Returns this instance for method chaining.
			*/
	slerp( qb, t ) {

		if ( t === 0 ) return this; if ( t === 1 ) return this.copy( qb );
		let cos = this.x * qb.x + this.y * qb.y + this.z * qb.z + this.w * qb.w, bx = qb.x, by = qb.y, bz = qb.z, bw = qb.w;
		if ( cos < 0 ) {

			cos = - cos; bx = - bx; by = - by; bz = - bz; bw = - bw;

		}

		if ( cos > 0.9995 ) return this.set( this.x + t * ( bx - this.x ), this.y + t * ( by - this.y ), this.z + t * ( bz - this.z ), this.w + t * ( bw - this.w ) ).normalize();
		const theta = Math.acos( cos ), sin = Math.sin( theta ), wa = Math.sin( ( 1 - t ) * theta ) / sin, wb = Math.sin( t * theta ) / sin;
		return this.set( wa * this.x + wb * bx, wa * this.y + wb * by, wa * this.z + wb * bz, wa * this.w + wb * bw );

	}
	/**
			* Returns the smallest rotation angle to another quaternion.
			* @param {Quaternion} q - Quaternion.
			* @returns {number} Computed numeric value.
			*/
	angleTo( q ) {

		return 2 * Math.acos( Math.min( 1, Math.abs( this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w ) ) );

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @param {number} o - Origin or array offset.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a, o = 0 ) {

		this.x = a[ o ]; this.y = a[ o + 1 ]; this.z = a[ o + 2 ]; this.w = a[ o + 3 ]; return this;

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @param {number} o - Origin or array offset.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [], o = 0 ) {

		a.splice( o, 4, this.x, this.y, this.z, this.w ); return a;

	}

}

/** Euler rotation angles in radians with an axis order. */
export class Euler {

	/**
			* Creates Euler rotation angles in radians with an axis order.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {string} order - Euler rotation order.
			*/
	constructor( x = 0, y = 0, z = 0, order = 'XYZ' ) {

		this._x = x; this._y = y; this._z = z; this._order = order; this._onChange = () => {};

	}
	/**
			* X rotation angle in radians.
			* @type {number}
			*/
	get x() {

		return this._x;

	}
	/**
			* Updates the X rotation angle.
			* @param {number} v - Angle in radians.
			*/
	set x( v ) {

		this._x = v; this._onChange();

	}
	/**
			* Y rotation angle in radians.
			* @type {number}
			*/
	get y() {

		return this._y;

	}
	/**
			* Updates the Y rotation angle.
			* @param {number} v - Angle in radians.
			*/
	set y( v ) {

		this._y = v; this._onChange();

	}
	/**
			* Z rotation angle in radians.
			* @type {number}
			*/
	get z() {

		return this._z;

	}
	/**
			* Updates the Z rotation angle.
			* @param {number} v - Angle in radians.
			*/
	set z( v ) {

		this._z = v; this._onChange();

	}
	/**
			* Euler application order.
			* @type {string}
			*/
	get order() {

		return this._order;

	}
	/**
			* Updates the Euler application order.
			* @param {string} v - Axis order.
			*/
	set order( v ) {

		this._order = v; this._onChange();

	}
	/**
			* Sets the components to the supplied values.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @param {string} order - Euler rotation order.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( x, y, z, order = this._order ) {

		this._x = x; this._y = y; this._z = z; this._order = order; this._onChange(); return this;

	}
	/**
			* Copies the components of another value.
			* @param {Euler} e - Source Euler angles.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( e ) {

		return this.set( e.x, e.y, e.z, e.order );

	}
	/**
			* Returns an independent copy.
			* @returns {Euler} Independent copy.
			*/
	clone() {

		return new Euler( this.x, this.y, this.z, this.order );

	}
	/**
			* Creates Euler angles from a quaternion.
			* @param {Quaternion} q - Quaternion.
			* @param {string} order - Euler rotation order.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromQuaternion( q, order = this._order ) {

		return this.setFromRotationMatrix( new Matrix4().makeRotationFromQuaternion( q ), order );

	}
	/**
			* Creates Euler angles from a rotation matrix.
			* @param {Matrix4} m - Matrix.
			* @param {string} order - Euler rotation order.
			* @returns {this} Returns this instance for method chaining.
			*/
	setFromRotationMatrix( m, order = this._order ) {

		const e = m.elements, m11 = e[ 0 ], m12 = e[ 4 ], m13 = e[ 8 ], m22 = e[ 5 ], m23 = e[ 9 ], m32 = e[ 6 ], m33 = e[ 10 ];
		const x = Math.asin( - Math.max( - 1, Math.min( 1, m23 ) ) ), y = Math.atan2( m13, m33 ), z = Math.atan2( m12, m22 );
		return this.set( x, y, z, order );

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a ) {

		return this.set( a[ 0 ], a[ 1 ], a[ 2 ], a[ 3 ] ?? this.order );

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [] ) {

		a.splice( 0, 4, this.x, this.y, this.z, this.order ); return a;

	}

}


/** A column-major three-by-three matrix. */
export class Matrix3 {

	/**
			* Creates a column-major three-by-three matrix.
			* @param {number} values - Component values.
			*/
	constructor( ...values ) {

		this.elements = values.length === 9 ? values : [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ]; this.isMatrix3 = true;

	}
	/**
			* Sets the components to the supplied values.
			* @param {number} n11 - n11 value.
			* @param {number} n12 - n12 value.
			* @param {number} n13 - n13 value.
			* @param {number} n21 - n21 value.
			* @param {number} n22 - n22 value.
			* @param {number} n23 - n23 value.
			* @param {number} n31 - n31 value.
			* @param {number} n32 - n32 value.
			* @param {number} n33 - n33 value.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( n11, n12, n13, n21, n22, n23, n31, n32, n33 ) {

		this.elements = [ n11, n21, n31, n12, n22, n32, n13, n23, n33 ]; return this;

	}
	/**
			* Sets the identity matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	identity() {

		return this.set( 1, 0, 0, 0, 1, 0, 0, 0, 1 );

	}
	/**
			* Copies the components of another value.
			* @param {Matrix3} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( m ) {

		this.elements = m.elements.slice(); return this;

	}
	/**
			* Returns an independent copy.
			* @returns {Matrix3} Independent copy.
			*/
	clone() {

		return new Matrix3( ...this.elements );

	}
	/**
			* Copies the upper-left three-by-three part of a matrix.
			* @param {Matrix3} m - Matrix.
			* @returns {Matrix3} Computed geometry value.
			*/
	fromMatrix4( m ) {

		const e = m.elements; return this.set( e[ 0 ], e[ 4 ], e[ 8 ], e[ 1 ], e[ 5 ], e[ 9 ], e[ 2 ], e[ 6 ], e[ 10 ] );

	}
	/**
			* Composes the normal matrix of a four-by-four transform.
			* @param {Matrix3} m - Matrix.
			* @returns {Matrix3} Computed geometry value.
			*/
	getNormalMatrix( m ) {

		return this.fromMatrix4( m.clone().invert() ).transpose();

	}
	/**
			* Transposes this matrix in place.
			* @returns {this} Returns this instance for method chaining.
			*/
	transpose() {

		return this.set( this.elements[ 0 ], this.elements[ 3 ], this.elements[ 6 ], this.elements[ 1 ], this.elements[ 4 ], this.elements[ 7 ], this.elements[ 2 ], this.elements[ 5 ], this.elements[ 8 ] );

	}

}

/** A column-major four-by-four matrix for affine and projective transforms. */
export class Matrix4 {

	/**
			* Creates a column-major four-by-four matrix for affine and projective transforms.
			* @param {number} v - Optional sixteen column-major matrix components.
			*/
	constructor( ...v ) {

		this.elements = v.length === 16 ? v : [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]; this.isMatrix4 = true;

	}
	/**
			* Sets the components to the supplied values.
			* @param {number} n11 - n11 value.
			* @param {number} n12 - n12 value.
			* @param {number} n13 - n13 value.
			* @param {number} n14 - n14 value.
			* @param {number} n21 - n21 value.
			* @param {number} n22 - n22 value.
			* @param {number} n23 - n23 value.
			* @param {number} n24 - n24 value.
			* @param {number} n31 - n31 value.
			* @param {number} n32 - n32 value.
			* @param {number} n33 - n33 value.
			* @param {number} n34 - n34 value.
			* @param {number} n41 - n41 value.
			* @param {number} n42 - n42 value.
			* @param {number} n43 - n43 value.
			* @param {number} n44 - n44 value.
			* @returns {this} Returns this instance for method chaining.
			*/
	set( n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44 ) {

		this.elements = [ n11, n21, n31, n41, n12, n22, n32, n42, n13, n23, n33, n43, n14, n24, n34, n44 ]; return this;

	}
	/**
			* Sets the identity matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	identity() {

		return this.set( 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 );

	}
	/**
			* Copies the components of another value.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	copy( m ) {

		this.elements = m.elements.slice(); return this;

	}
	/**
			* Returns an independent copy.
			* @returns {Matrix4} Independent copy.
			*/
	clone() {

		return new Matrix4( ...this.elements );

	}
	/**
			* Builds an affine transform from position, rotation, and scale.
			* @param {Vector3} p - Point.
			* @param {Quaternion} q - Quaternion.
			* @param {number} s - Vector containing the x, y, and z scale factors.
			* @returns {this} Returns this instance for method chaining.
			*/
	compose( p, q, s ) {

		const x = q.x, y = q.y, z = q.z, w = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
		const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
		this.elements = [
			( 1 - ( yy + zz ) ) * s.x, ( xy + wz ) * s.x, ( xz - wy ) * s.x, 0,
			( xy - wz ) * s.y, ( 1 - ( xx + zz ) ) * s.y, ( yz + wx ) * s.y, 0,
			( xz + wy ) * s.z, ( yz - wx ) * s.z, ( 1 - ( xx + yy ) ) * s.z, 0,
			p.x, p.y, p.z, 1,
		];
		return this;

	}
	/**
			* Extracts position, rotation, and scale from an affine transform.
			* @param {Vector3} p - Point.
			* @param {Quaternion} q - Quaternion.
			* @param {Vector3} s - Receives the extracted x, y, and z scale factors.
			* @returns {Matrix4} Computed geometry value.
			*/
	decompose( p, q, s ) {

		const e = this.elements;
		let sx = Math.hypot( e[ 0 ], e[ 1 ], e[ 2 ] ), sy = Math.hypot( e[ 4 ], e[ 5 ], e[ 6 ] ), sz = Math.hypot( e[ 8 ], e[ 9 ], e[ 10 ] );
		if ( this.determinant() < 0 ) sx = - sx;
		p.set( e[ 12 ], e[ 13 ], e[ 14 ] ); s.set( sx, sy, sz );
		const r = this.clone();
		const d = r.elements;
		for ( let c = 0; c < 3; c ++ ) {

			const inv = 1 / ( c === 0 ? sx : c === 1 ? sy : sz );
			for ( let row = 0; row < 3; row ++ ) d[ c * 4 + row ] *= inv;

		}

		return q.setFromRotationMatrix( r );

	}
	/**
			* Right-multiplies this matrix by another.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiply( m ) {

		return this.multiplyMatrices( this, m );

	}
	/**
			* Left-multiplies this matrix by another.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	premultiply( m ) {

		return this.multiplyMatrices( m, this );

	}
	/**
			* Sets this matrix to the product of two matrices.
			* @param {Matrix4} a - Right-hand matrix multiplied by this matrix.
			* @param {Matrix4} b - Right operand.
			* @returns {this} Returns this instance for method chaining.
			*/
	multiplyMatrices( a, b ) {

		const x = a.elements, y = b.elements, o = new Array( 16 ); for ( let c = 0; c < 4; c ++ ) for ( let r = 0; r < 4; r ++ )o[ c * 4 + r ] = x[ r ] * y[ c * 4 ] + x[ 4 + r ] * y[ c * 4 + 1 ] + x[ 8 + r ] * y[ c * 4 + 2 ] + x[ 12 + r ] * y[ c * 4 + 3 ]; this.elements = o; return this;

	}
	/**
			* Creates a translation matrix.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @returns {this} Returns this instance for method chaining.
			*/
	makeTranslation( x, y, z ) {

		return this.set( 1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1 );

	}
	/**
			* Creates a scaling matrix.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @returns {this} Returns this instance for method chaining.
			*/
	makeScale( x, y, z ) {

		return this.set( x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1 );

	}
	/**
			* Creates a rotation matrix from a quaternion.
			* @param {Quaternion} q - Quaternion.
			* @returns {this} Returns this instance for method chaining.
			*/
	makeRotationFromQuaternion( q ) {

		return this.compose( new Vector3(), q, new Vector3( 1, 1, 1 ) );

	}
	/**
			* Creates a perspective projection matrix.
			* @param {number} fov - Vertical field of view in degrees.
			* @param {number} aspect - Viewport aspect ratio.
			* @param {number} near - Near depth bound.
			* @param {number} far - Far depth bound.
			* @returns {this} Returns this instance for method chaining.
			*/
	makePerspective( fov, aspect, near, far ) {

		const t = 1 / Math.tan( fov / 2 ), nf = 1 / ( near - far ); return this.set( t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, ( far + near ) * nf, 2 * far * near * nf, 0, 0, - 1, 0 );

	}
	/**
			* Creates an orthographic projection matrix.
			* @param {number} l - Left view bound.
			* @param {number} r - Radius, ray, or rotation parameter.
			* @param {number} t - Parameter or angle.
			* @param {number} b - Right operand.
			* @param {number} n - Normal or near plane.
			* @param {number} f - Far plane.
			* @returns {this} Returns this instance for method chaining.
			*/
	makeOrthographic( l, r, t, b, n, f ) {

		const w = 1 / ( r - l ), h = 1 / ( t - b ), p = 1 / ( f - n ); return this.set( 2 * w, 0, 0, - ( r + l ) * w, 0, 2 * h, 0, - ( t + b ) * h, 0, 0, - 2 * p, - ( f + n ) * p, 0, 0, 0, 1 );

	}
	/**
			* Creates a view matrix for an eye, target, and up direction.
			* @param {number} eye - Eye position.
			* @param {number} target - Target position or object.
			* @param {number} up - Up direction.
			* @returns {this} Returns this instance for method chaining.
			*/
	lookAt( eye, target, up ) {

		const z = eye.clone().sub( target ).normalize(), x = up.clone().cross( z ).normalize(), y = z.clone().cross( x ); return this.set( x.x, y.x, z.x, eye.x, x.y, y.y, z.y, eye.y, x.z, y.z, z.z, eye.z, 0, 0, 0, 1 );

	}
	/**
			* Returns the matrix determinant.
			* @returns {number} Computed numeric value.
			*/
	determinant() {

		const e = this.elements;
		const m = Array.from( { length: 4 }, ( _, r ) => Array.from( { length: 4 }, ( _, c ) => e[ c * 4 + r ] ) );
		let det = 1, sign = 1;
		for ( let i = 0; i < 4; i ++ ) {

			let p = i; while ( p < 4 && Math.abs( m[ p ][ i ] ) < 1e-12 ) p ++;
			if ( p === 4 ) return 0;
			if ( p !== i ) {

				[ m[ p ], m[ i ] ] = [ m[ i ], m[ p ] ]; sign = - sign;

			}

			det *= m[ i ][ i ];
			for ( let r = i + 1; r < 4; r ++ ) {

				const f = m[ r ][ i ] / m[ i ][ i ];
				for ( let c = i + 1; c < 4; c ++ ) m[ r ][ c ] -= f * m[ i ][ c ];

			}

		}

		return det * sign;

	}
	/**
			* Inverts this matrix when possible.
			* @returns {this} Returns this instance for method chaining.
			*/
	invert() {

		const e = this.elements, a = Array.from( { length: 4 }, ( _, r ) => Array.from( { length: 4 }, ( _, c ) => e[ c * 4 + r ] ) );
		const inv = [[ 1, 0, 0, 0 ], [ 0, 1, 0, 0 ], [ 0, 0, 1, 0 ], [ 0, 0, 0, 1 ]];
		for ( let i = 0; i < 4; i ++ ) {

			let p = i; while ( p < 4 && Math.abs( a[ p ][ i ] ) < 1e-12 ) p ++;
			if ( p === 4 ) {

				this.elements.fill( 0 ); return this;

			}

			if ( p !== i ) {

				[ a[ p ], a[ i ] ] = [ a[ i ], a[ p ] ]; [ inv[ p ], inv[ i ] ] = [ inv[ i ], inv[ p ] ];

			}

			const d = a[ i ][ i ]; for ( let c = 0; c < 4; c ++ ) {

				a[ i ][ c ] /= d; inv[ i ][ c ] /= d;

			}

			for ( let r = 0; r < 4; r ++ ) if ( r !== i ) {

				const f = a[ r ][ i ];
				for ( let c = 0; c < 4; c ++ ) {

					a[ r ][ c ] -= f * a[ i ][ c ]; inv[ r ][ c ] -= f * inv[ i ][ c ];

				}

			}

		}

		const out = new Array( 16 );
		for ( let r = 0; r < 4; r ++ ) for ( let c = 0; c < 4; c ++ ) out[ c * 4 + r ] = inv[ r ][ c ];
		this.elements = out; return this;

	}
	/**
			* Multiplies every matrix element by a scalar.
			* @param {number} v - Scalar factor applied to this value.
			* @returns {this} Returns this instance for method chaining.
			*/
	scale( v ) {

		for ( let i = 0; i < 4; i ++ ) for ( let j = 0; j < 4; j ++ ) this.elements[ i * 4 + j ] *= v; return this;

	}
	/**
			* Transposes this matrix in place.
			* @returns {this} Returns this instance for method chaining.
			*/
	transpose() {

		const e = this.elements; return this.set( e[ 0 ], e[ 4 ], e[ 8 ], e[ 12 ], e[ 1 ], e[ 5 ], e[ 9 ], e[ 13 ], e[ 2 ], e[ 6 ], e[ 10 ], e[ 14 ], e[ 3 ], e[ 7 ], e[ 11 ], e[ 15 ] );

	}
	/**
			* Copies rotation and removes scaling from a transform.
			* @param {Matrix4} m - Matrix.
			* @returns {this} Returns this instance for method chaining.
			*/
	extractRotation( m ) {

		const e = m.elements, sx = 1 / ( Math.hypot( e[ 0 ], e[ 1 ], e[ 2 ] ) || 1 ), sy = 1 / ( Math.hypot( e[ 4 ], e[ 5 ], e[ 6 ] ) || 1 ), sz = 1 / ( Math.hypot( e[ 8 ], e[ 9 ], e[ 10 ] ) || 1 ); return this.set( e[ 0 ] * sx, e[ 1 ] * sx, e[ 2 ] * sx, 0, e[ 4 ] * sy, e[ 5 ] * sy, e[ 6 ] * sy, 0, e[ 8 ] * sz, e[ 9 ] * sz, e[ 10 ] * sz, 0, 0, 0, 0, 1 );

	}
	/**
			* Replaces the translation column.
			* @param {number} x - X component or coordinate.
			* @param {number} y - Y component or coordinate.
			* @param {number} z - Z component or coordinate.
			* @returns {this} Returns this instance for method chaining.
			*/
	setPosition( x, y = 0, z = 0 ) {

		const e = this.elements; if ( x.isVector3 ) {

			e[ 12 ] = x.x; e[ 13 ] = x.y; e[ 14 ] = x.z;

		} else {

			e[ 12 ] = x; e[ 13 ] = y; e[ 14 ] = z;

		}

		return this;

	}
	/**
			* Loads components from an array.
			* @param {number[]} a - Source components read in x, y, z, and w order.
			* @param {number} o - Origin or array offset.
			* @returns {this} Returns this instance for method chaining.
			*/
	fromArray( a, o = 0 ) {

		this.elements = a.slice( o, o + 16 ); return this;

	}
	/**
			* Writes components into an array.
			* @param {number[]} a - Destination array that receives the components.
			* @param {number} o - Origin or array offset.
			* @returns {number[]} Returns the numeric components produced by this call.
			*/
	toArray( a = [], o = 0 ) {

		for ( let i = 0; i < 16; i ++ )a[ o + i ] = this.elements[ i ]; return a;

	}

}



/** Linear RGB color with normalized channels. */
export class Color {

	/**
			* Creates a white color or converts the supplied color value.
			* @param {number|string} [r] - Packed RGB integer, CSS color, or red channel.
			* @param {number} [g] - Green channel for normalized RGB input.
			* @param {number} [b] - Blue channel for normalized RGB input.
			*/
	constructor( r, g, b ) {

		this.isColor = true;
		this.r = 1;
		this.g = 1;
		this.b = 1;
		if ( r !== undefined ) this.set( r, g, b );

	}

	/**
			* Sets normalized, packed, or CSS color input.
			* @param {number|string} r - Color value.
			* @param {number} [g] - Green channel.
			* @param {number} [b] - Blue channel.
			* @returns {this} This color.
			*/
	set( r, g, b ) {

		if ( g === undefined && typeof r === 'number' ) return this.setHex( r ); if ( g === undefined && typeof r === 'string' ) return this.setStyle( r ); return this.setRGB( r, g, b );

	}

	/**
			* Sets normalized channels.
			* @param {number} r - Red channel.
			* @param {number} g - Green channel.
			* @param {number} b - Blue channel.
			* @returns {this} This color.
			*/
	setRGB( r, g, b ) {

		this.r = r; this.g = g; this.b = b; return this;

	}

	/**
			* Sets a packed 24-bit RGB value.
			* @param {number} hex - Packed RGB integer.
			* @returns {this} This color.
			*/
	setHex( hex ) {

		hex = Math.floor( hex ); return this.setRGB( ( ( hex >> 16 ) & 255 ) / 255, ( ( hex >> 8 ) & 255 ) / 255, ( hex & 255 ) / 255 );

	}

	/**
			* Sets a hexadecimal CSS color.
			* @param {string} style - CSS hexadecimal color.
			* @returns {this} This color.
			*/
	setStyle( style ) {

		if ( ! String( style ).startsWith( '#' ) ) return this; let hex = style.slice( 1 ); if ( hex.length === 3 ) hex = [ ...hex ].map( ( value ) => value + value ).join( '' ); return this.setHex( parseInt( hex, 16 ) );

	}

	/**
			* Copies another color.
			* @param {Color} c - Source color.
			* @returns {this} This color.
			*/
	copy( c ) {

		return this.setRGB( c.r, c.g, c.b );

	}

	/**
			* Returns an independent copy.
			* @returns {Color} Color copy.
			*/
	clone() {

		return new Color().copy( this );

	}

	/**
			* Scales every channel.
			* @param {number} s - Scale factor.
			* @returns {this} This color.
			*/
	multiplyScalar( s ) {

		return this.setRGB( this.r * s, this.g * s, this.b * s );

	}

	/**
			* Interpolates toward another color.
			* @param {Color} c - Target color.
			* @param {number} a - Interpolation fraction.
			* @returns {this} This color.
			*/
	lerp( c, a ) {

		return this.setRGB(
			this.r + ( c.r - this.r ) * a,
			this.g + ( c.g - this.g ) * a,
			this.b + ( c.b - this.b ) * a,
		);

	}

	/**
			* Converts the color to a packed RGB integer.
			* @returns {number} Packed 24-bit RGB value.
			*/
	getHex() {

		return Math.round( this.r * 255 ) << 16 ^ Math.round( this.g * 255 ) << 8 ^ Math.round( this.b * 255 );

	}

	/**
			* Writes RGB channels to an array.
			* @param {number[]} [a] - Destination array.
			* @param {number} [o=0] - Destination offset.
			* @returns {number[]} Destination array.
			*/
	toArray( a = [], o = 0 ) {

		a.splice( o, 3, this.r, this.g, this.b ); return a;

	}

}

/** Axis-aligned rectangle in two dimensions. */
export class Box2 {

	/**
			* Creates an empty rectangle or one with the supplied bounds.
			* @param {Vector2} [min] - Minimum corner.
			* @param {Vector2} [max] - Maximum corner.
			*/
	constructor( min = new Vector2( Infinity, Infinity ), max = new Vector2( - Infinity, - Infinity ) ) {

		this.min = min; this.max = max; this.isBox2 = true;

	}

	/**
			* Resets the rectangle to empty bounds.
			* @returns {this} This rectangle.
			*/
	makeEmpty() {

		this.min.set( Infinity, Infinity ); this.max.set( - Infinity, - Infinity ); return this;

	}

	/**
			* Expands to include a point.
			* @param {Vector2} p - Point.
			* @returns {this} This rectangle.
			*/
	expandByPoint( p ) {

		this.min.set( Math.min( this.min.x, p.x ), Math.min( this.min.y, p.y ) ); this.max.set( Math.max( this.max.x, p.x ), Math.max( this.max.y, p.y ) ); return this;

	}

	/**
			* Tests whether a point is inside.
			* @param {Vector2} p - Point.
			* @returns {boolean} Whether the point is inside.
			*/
	containsPoint( p ) {

		return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y;

	}

	/**
			* Writes the width and height.
			* @param {Vector2} [v] - Destination vector.
			* @returns {Vector2} Destination vector.
			*/
	getSize( v = new Vector2() ) {

		return v.set( this.max.x - this.min.x, this.max.y - this.min.y );

	}

}

/** Axis-aligned box in three dimensions. */
export class Box3 {

	/**
			* Creates an empty box or one with the supplied bounds.
			* @param {Vector3} [min] - Minimum corner.
			* @param {Vector3} [max] - Maximum corner.
			*/
	constructor( min = new Vector3( Infinity, Infinity, Infinity ), max = new Vector3( - Infinity, - Infinity, - Infinity ) ) {

		this.min = min; this.max = max; this.isBox3 = true;

	}

	/**
			* Resets the box to empty bounds.
			* @returns {this} This box.
			*/
	makeEmpty() {

		this.min.set( Infinity, Infinity, Infinity ); this.max.set( - Infinity, - Infinity, - Infinity ); return this;

	}

	/**
			* Builds bounds containing every point.
			* @param {Array<Vector3|number[]>} points - Source points.
			* @returns {this} This box.
			*/
	setFromPoints( points ) {

		this.makeEmpty();
		for ( const point of points ) {

			this.expandByPoint( point.isVector3 ? point : new Vector3( point[ 0 ], point[ 1 ], point[ 2 ] || 0 ) );

		}

		return this;

	}

	/**
			* Expands to include a point.
			* @param {Vector3} p - Point.
			* @returns {this} This box.
			*/
	expandByPoint( p ) {

		this.min.set( Math.min( this.min.x, p.x ), Math.min( this.min.y, p.y ), Math.min( this.min.z, p.z ) ); this.max.set( Math.max( this.max.x, p.x ), Math.max( this.max.y, p.y ), Math.max( this.max.z, p.z ) ); return this;

	}

	/**
			* Expands to contain another box.
			* @param {Box3} b - Box to contain.
			* @returns {this} This box.
			*/
	union( b ) {

		this.expandByPoint( b.min ); this.expandByPoint( b.max ); return this;

	}

	/**
			* Transforms all corners and rebuilds the enclosing bounds.
			* @param {Matrix4} m - Transform matrix.
			* @returns {this} This box.
			*/
	applyMatrix4( m ) {

		const points = [];
		for ( const x of [ this.min.x, this.max.x ] ) {

			for ( const y of [ this.min.y, this.max.y ] ) {

				for ( const z of [ this.min.z, this.max.z ] ) points.push( new Vector3( x, y, z ).applyMatrix4( m ) );

			}

		}

		return this.setFromPoints( points );

	}

	/**
			* Writes the center.
			* @param {Vector3} [v] - Destination vector.
			* @returns {Vector3} Destination vector.
			*/
	getCenter( v = new Vector3() ) {

		return v.addVectors( this.min, this.max ).multiplyScalar( 0.5 );

	}

	/**
			* Writes the dimensions.
			* @param {Vector3} [v] - Destination vector.
			* @returns {Vector3} Destination vector.
			*/
	getSize( v = new Vector3() ) {

		return v.subVectors( this.max, this.min );

	}

	/**
			* Tests whether a point is inside.
			* @param {Vector3} p - Point.
			* @returns {boolean} Whether the point is inside.
			*/
	containsPoint( p ) {

		return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y && p.z >= this.min.z && p.z <= this.max.z;

	}

}

/** Sphere defined by a center and radius. */
export class Sphere {

	/**
			* Creates a sphere.
			* @param {Vector3} [center] - Center position.
			* @param {number} [radius=-1] - Radius; negative values represent an empty sphere.
			*/
	constructor( center = new Vector3(), radius = - 1 ) {

		this.center = center; this.radius = radius; this.isSphere = true;

	}

	/**
			* Sets the center and radius.
			* @param {Vector3} c - Center position.
			* @param {number} r - Radius.
			* @returns {this} This sphere.
			*/
	set( c, r ) {

		this.center.copy( c ); this.radius = r; return this;

	}

	/**
			* Transforms the sphere and scales its radius by the largest axis scale.
			* @param {Matrix4} m - Transform matrix.
			* @returns {this} This sphere.
			*/
	applyMatrix4( m ) {

		this.center.applyMatrix4( m );
		const e = m.elements;
		const scale = Math.max(
			Math.hypot( e[ 0 ], e[ 1 ], e[ 2 ] ),
			Math.hypot( e[ 4 ], e[ 5 ], e[ 6 ] ),
			Math.hypot( e[ 8 ], e[ 9 ], e[ 10 ] ),
		);
		this.radius *= scale;
		return this;

	}

	/**
			* Tests whether a point is inside.
			* @param {Vector3} p - Point.
			* @returns {boolean} Whether the point is inside.
			*/
	containsPoint( p ) {

		return this.center.distanceToSquared( p ) <= this.radius * this.radius;

	}

	/**
			* Returns an independent copy.
			* @returns {Sphere} Sphere copy.
			*/
	clone() {

		return new Sphere( this.center.clone(), this.radius );

	}

}

/** Plane defined by a unit normal and signed distance constant. */
export class Plane {

	/**
			* Creates a plane.
			* @param {Vector3} [normal] - Unit normal.
			* @param {number} [constant=0] - Signed distance constant.
			*/
	constructor( normal = new Vector3( 1, 0, 0 ), constant = 0 ) {

		this.normal = normal; this.constant = constant; this.isPlane = true;

	}

	/**
			* Sets the plane from a normal and constant.
			* @param {Vector3} n - Unit normal.
			* @param {number} c - Signed distance constant.
			* @returns {this} This plane.
			*/
	set( n, c ) {

		return this.setComponents( n.x, n.y, n.z, c );

	}

	/**
			* Sets the plane from scalar components.
			* @param {number} x - Normal X component.
			* @param {number} y - Normal Y component.
			* @param {number} z - Normal Z component.
			* @param {number} c - Signed distance constant.
			* @returns {this} This plane.
			*/
	setComponents( x, y, z, c ) {

		this.normal.set( x, y, z ); this.constant = c; return this;

	}

	/**
			* Normalizes the normal and preserves the plane.
			* @returns {this} This plane.
			*/
	normalize() {

		const length = this.normal.length() || 1; this.normal.multiplyScalar( 1 / length ); this.constant /= length; return this;

	}

	/**
			* Returns signed distance from a point.
			* @param {Vector3} p - Point.
			* @returns {number} Positive values lie on the normal side.
			*/
	distanceToPoint( p ) {

		return this.normal.dot( p ) + this.constant;

	}

	/**
			* Returns an independent copy.
			* @returns {Plane} Plane copy.
			*/
	clone() {

		return new Plane( this.normal.clone(), this.constant );

	}

}

/** Half-line defined by an origin and direction. */
export class Ray {

	/**
			* Creates a ray.
			* @param {Vector3} [origin] - Starting point.
			* @param {Vector3} [direction] - Direction vector.
			*/
	constructor( origin = new Vector3(), direction = new Vector3( 0, 0, - 1 ) ) {

		this.origin = origin; this.direction = direction; this.isRay = true;

	}

	/**
			* Sets the origin and direction.
			* @param {Vector3} o - Origin.
			* @param {Vector3} d - Direction.
			* @returns {this} This ray.
			*/
	set( o, d ) {

		this.origin.copy( o ); this.direction.copy( d ); return this;

	}

	/**
			* Evaluates a point along the ray.
			* @param {number} t - Distance parameter.
			* @param {Vector3} [v] - Destination vector.
			* @returns {Vector3} Destination vector.
			*/
	at( t, v = new Vector3() ) {

		return v.copy( this.direction ).multiplyScalar( t ).add( this.origin );

	}

	/**
			* Copies another ray.
			* @param {Ray} r - Source ray.
			* @returns {this} This ray.
			*/
	copy( r ) {

		this.origin.copy( r.origin ); this.direction.copy( r.direction ); return this;

	}

}

/** Spherical coordinates around the origin. */
export class Spherical {

	/**
			* Creates spherical coordinates.
			* @param {number} [radius=1] - Radial distance.
			* @param {number} [phi=0] - Polar angle in radians.
			* @param {number} [theta=0] - Azimuth in radians.
			*/
	constructor( radius = 1, phi = 0, theta = 0 ) {

		this.radius = radius; this.phi = phi; this.theta = theta; this.isSpherical = true;

	}

	/**
			* Sets radius, polar angle, and azimuth.
			* @param {number} r - Radius.
			* @param {number} p - Polar angle.
			* @param {number} t - Azimuth.
			* @returns {this} These coordinates.
			*/
	set( r, p, t ) {

		this.radius = r; this.phi = p; this.theta = t; return this;

	}

	/**
			* Converts a Cartesian vector.
			* @param {Vector3} v - Source vector.
			* @returns {this} These coordinates.
			*/
	setFromVector3( v ) {

		return this.set(
			v.length(),
			Math.acos( MathUtils.clamp( v.y / ( v.length() || 1 ), - 1, 1 ) ),
			Math.atan2( v.x, v.z ),
		);

	}

	/**
			* Clamps the polar angle away from singular values.
			* @returns {this} These coordinates.
			*/
	makeSafe() {

		this.phi = Math.max( 1e-6, Math.min( Math.PI - 1e-6, this.phi ) ); return this;

	}

}

/** Cylindrical coordinates around the Y axis. */
export class Cylindrical {

	/**
			* Creates cylindrical coordinates.
			* @param {number} [radius=1] - Radial distance.
			* @param {number} [theta=0] - Azimuth in radians.
			* @param {number} [y=0] - Height.
			*/
	constructor( radius = 1, theta = 0, y = 0 ) {

		this.radius = radius; this.theta = theta; this.y = y; this.isCylindrical = true;

	}

	/**
			* Sets radius, azimuth, and height.
			* @param {number} r - Radius.
			* @param {number} t - Azimuth.
			* @param {number} y - Height.
			* @returns {this} These coordinates.
			*/
	set( r, t, y ) {

		this.radius = r; this.theta = t; this.y = y; return this;

	}

	/**
			* Converts the XZ position of a Cartesian vector.
			* @param {Vector3} v - Source vector.
			* @returns {this} These coordinates.
			*/
	setFromVector3( v ) {

		return this.set( Math.hypot( v.x, v.z ), Math.atan2( v.x, v.z ), v.y );

	}

}

/** Six normalized planes used for conservative frustum tests. */
export class Frustum {

	/**
			* Creates a frustum with six planes.
			* @param {Plane} [p0] - First plane.
			* @param {Plane} [p1] - Second plane.
			* @param {Plane} [p2] - Third plane.
			* @param {Plane} [p3] - Fourth plane.
			* @param {Plane} [p4] - Fifth plane.
			* @param {Plane} [p5] - Sixth plane.
			*/
	constructor( p0 = new Plane(), p1 = new Plane(), p2 = new Plane(), p3 = new Plane(), p4 = new Plane(), p5 = new Plane() ) {

		this.planes = [ p0, p1, p2, p3, p4, p5 ]; this.isFrustum = true;

	}

	/**
			* Extracts and normalizes planes from a projection matrix.
			* @param {Matrix4} m - Projection matrix.
			* @returns {this} This frustum.
			*/
	setFromProjectionMatrix( m ) {

		const e = m.elements;
		const row = ( i ) => [ e[ i ], e[ 4 + i ], e[ 8 + i ], e[ 12 + i ] ];
		const r0 = row( 0 ), r1 = row( 1 ), r2 = row( 2 ), r3 = row( 3 );
		const add = ( a, b, sign = 1 ) => [ a[ 0 ] + sign * b[ 0 ], a[ 1 ] + sign * b[ 1 ], a[ 2 ] + sign * b[ 2 ], a[ 3 ] + sign * b[ 3 ] ];
		const rows = [ add( r3, r0 ), add( r3, r0, - 1 ), add( r3, r1 ), add( r3, r1, - 1 ), add( r3, r2 ), add( r3, r2, - 1 ) ];
		rows.forEach( ( r, i ) => this.planes[ i ].setComponents( r[ 0 ], r[ 1 ], r[ 2 ], r[ 3 ] ).normalize() );
		return this;

	}

	/**
			* Tests conservative intersection with a sphere.
			* @param {Sphere} s - Bounding sphere.
			* @returns {boolean} Whether any part may intersect.
			*/
	intersectsSphere( s ) {

		return this.planes.every( ( p ) => p.distanceToPoint( s.center ) >= - s.radius );

	}

	/**
			* Tests conservative intersection with an axis-aligned box.
			* @param {Box3} b - Bounding box.
			* @returns {boolean} Whether any part may intersect.
			*/
	intersectsBox( b ) {

		for ( const p of this.planes ) {

			const v = new Vector3(
				p.normal.x >= 0 ? b.max.x : b.min.x,
				p.normal.y >= 0 ? b.max.y : b.min.y,
				p.normal.z >= 0 ? b.max.z : b.min.z,
			);
			if ( p.distanceToPoint( v ) < 0 ) return false;

		}

		return true;

	}

}
