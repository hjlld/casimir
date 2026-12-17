import { EventDispatcher } from './events.mjs';
import { BufferGeometry, InstancedBufferGeometry } from './geometry.mjs';
import { Material, MeshBasicMaterial, LineBasicMaterial, PointsMaterial } from './materials.mjs';
import {
	Color, Euler, Matrix4, Quaternion, Vector2, Vector3,
} from './math.mjs';

/** Bit mask of rendering layers. */
export class Layers {

	/** Creates Bit mask of rendering layers. */
	constructor() {

		this.mask = 1;

	}
	/**
     * Sets the layer mask to one channel.
     * @param {number} channel - Layer channel index.
     * @returns {this|undefined} Updated instance.
     */
	set( channel ) {

		this.mask = ( 1 << channel ) >>> 0; return this;

	}
	/**
     * Enables a layer channel.
     * @param {number} channel - Layer channel index.
     * @returns {this|undefined} Updated instance.
     */
	enable( channel ) {

		this.mask |= 1 << channel; return this;

	}
	/**
     * Toggles a layer channel.
     * @param {number} channel - Layer channel index.
     * @returns {this|undefined} Updated instance.
     */
	toggle( channel ) {

		this.mask ^= 1 << channel; return this;

	}
	/**
     * Disables a layer channel.
     * @param {number} channel - Layer channel index.
     * @returns {this|undefined} Updated instance.
     */
	disable( channel ) {

		this.mask &= ~ ( 1 << channel ); return this;

	}
	/**
     * Tests whether the masks share an enabled channel.
     * @param {Layers} layers - Layer mask.
     * @returns {boolean} Whether the condition holds.
     */
	test( layers ) {

		return ( this.mask & layers.mask ) !== 0;

	}

}
/** Node in a transform hierarchy with rendering and traversal state. */
export class Object3D extends EventDispatcher {

	/** Creates Node in a transform hierarchy with rendering and traversal state. */
	constructor() {

		super(); this.isObject3D = true; this.type = 'Object3D'; this.id = ++ Object3D._id;
		this.uuid = MathUtilsUUID(); this.name = ''; this.parent = null; this.children = []; this.up = new Vector3( 0, 1, 0 );
		this.position = new Vector3(); this.rotation = new Euler(); this.quaternion = new Quaternion(); this.scale = new Vector3( 1, 1, 1 );
		this.matrix = new Matrix4(); this.matrixWorld = new Matrix4(); this.matrixAutoUpdate = true;
		this.matrixWorldAutoUpdate = true; this.matrixWorldNeedsUpdate = false;
		this.modelViewMatrix = new Matrix4(); this.normalMatrix = new Matrix4(); this.visible = true; this.castShadow = true;
		this.receiveShadow = true; this.frustumCulled = true; this.renderOrder = 0; this.animations = []; this.userData = {};
		this.layers = new Layers();
		let syncing = false;
		this.rotation._onChange = () => {

			if ( syncing ) return; syncing = true; this.quaternion.setFromEuler( this.rotation ); syncing = false;

		};

		this.quaternion._onChange = () => {

			if ( syncing ) return; syncing = true; this.rotation.setFromQuaternion( this.quaternion, this.rotation.order ); syncing = false;

		};

	}
	/**
     * Applies a four-by-four transform and updates decomposition state.
     * @param {Matrix4} matrix - Transform matrix.
     * @returns {this|undefined} Updated instance.
     */
	applyMatrix4( matrix ) {

		if ( this.matrixAutoUpdate ) this.updateMatrix(); this.matrix.premultiply( matrix ); this.matrix.decompose( this.position, this.quaternion, this.scale ); return this;

	}
	/**
     * Applies a quaternion rotation.
     * @param {Quaternion} q - Quaternion operand.
     * @returns {this|undefined} Updated instance.
     */
	applyQuaternion( q ) {

		this.quaternion.premultiply( q ); return this;

	}
	/**
     * Sets rotation from an axis and angle.
     * @param {Vector3} axis - Axis direction.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	setRotationFromAxisAngle( axis, angle ) {

		this.quaternion.setFromAxisAngle( axis, angle ); return this;

	}
	/**
     * Sets rotation from Euler angles.
     * @param {Euler} euler - Source Euler angles.
     * @returns {this|undefined} Updated instance.
     */
	setRotationFromEuler( euler ) {

		this.quaternion.setFromEuler( euler ); return this;

	}
	/**
     * Sets rotation from a rotation matrix.
     * @param {Matrix4} matrix - Transform matrix.
     * @returns {this|undefined} Updated instance.
     */
	setRotationFromMatrix( matrix ) {

		this.quaternion.setFromRotationMatrix( matrix ); return this;

	}
	/**
     * Rotates in local space around an axis.
     * @param {Vector3} axis - Axis direction.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	rotateOnAxis( axis, angle ) {

		this.quaternion.multiply( new Quaternion().setFromAxisAngle( axis, angle ) ); return this;

	}
	/**
     * Rotates around the local X axis.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	rotateX( angle ) {

		return this.rotateOnAxis( new Vector3( 1, 0, 0 ), angle );

	}
	/**
     * Rotates around the local Y axis.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	rotateY( angle ) {

		return this.rotateOnAxis( new Vector3( 0, 1, 0 ), angle );

	}
	/**
     * Rotates around the local Z axis.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	rotateZ( angle ) {

		return this.rotateOnAxis( new Vector3( 0, 0, 1 ), angle );

	}
	/**
     * Translates along an axis in local space.
     * @param {Vector3} axis - Axis direction.
     * @param {number} distance - Distance in scene units.
     * @returns {this|undefined} Updated instance.
     */
	translateOnAxis( axis, distance ) {

		this.position.add( axis.clone().applyQuaternion( this.quaternion ).multiplyScalar( distance ) ); return this;

	}
	/**
     * Translates along the local X axis.
     * @param {number} d - Ray direction.
     * @returns {this|undefined} Updated instance.
     */
	translateX( d ) {

		return this.translateOnAxis( new Vector3( 1, 0, 0 ), d );

	}
	/**
     * Translates along the local Y axis.
     * @param {number} d - Ray direction.
     * @returns {this|undefined} Updated instance.
     */
	translateY( d ) {

		return this.translateOnAxis( new Vector3( 0, 1, 0 ), d );

	}
	/**
     * Translates along the local Z axis.
     * @param {number} d - Ray direction.
     * @returns {this|undefined} Updated instance.
     */
	translateZ( d ) {

		return this.translateOnAxis( new Vector3( 0, 0, 1 ), d );

	}
	/**
     * Transforms a vector from local to world space.
     * @param {Vector3} v - Vector or scalar value.
     * @returns {Vector3} Computed geometry value.
     */
	localToWorld( v ) {

		return v.applyMatrix4( this.matrixWorld );

	}
	/**
     * Transforms a vector from world to local space.
     * @param {Vector3} v - Vector or scalar value.
     * @returns {Vector3} Computed geometry value.
     */
	worldToLocal( v ) {

		return v.applyMatrix4( this.matrixWorld.clone().invert() );

	}
	/**
     * Orients the object toward a world-space target.
     * @param {number} x - X component or coordinate.
     * @param {number} y - Y component or coordinate.
     * @param {number} z - Z component or coordinate.
     * @returns {this|undefined} Updated instance.
     */
	lookAt( x, y, z ) {

		const target = x.isVector3 ? x : new Vector3( x, y, z );
		if ( this.isCamera || this.isLight ) this.matrix.lookAt( this.position, target, this.up );
		else this.matrix.lookAt( target, this.position, this.up );
		this.quaternion.setFromRotationMatrix( this.matrix ); return this;

	}
	/**
     * Adds child objects and assigns their parent.
     * @param {number} objects - Scene objects.
     * @returns {this|undefined} Updated instance.
     */
	add( ...objects ) {

		for ( const object of objects ) {

			if ( ! object || object === this ) continue;
			object.removeFromParent();
			object.parent = this; this.children.push( object ); object.dispatchEvent( { type: 'added' } );

		}

		return this;

	}
	/**
     * Removes child objects and clears their parent.
     * @param {number} objects - Scene objects.
     * @returns {this|undefined} Updated instance.
     */
	remove( ...objects ) {

		for ( const object of objects ) {

			const i = this.children.indexOf( object ); if ( i !== - 1 ) {

				object.parent = null; this.children.splice( i, 1 ); object.dispatchEvent( { type: 'removed' } );

			}

		}

		return this;

	}
	/**
     * Removes this object from its parent.
     * @returns {this|undefined} Updated instance.
     */
	removeFromParent() {

		this.parent?.remove( this ); return this;

	}
	/**
     * Removes every child.
     * @returns {this|undefined} Updated instance.
     */
	clear() {

		return this.remove( ...this.children );

	}
	/**
     * Adds an object while preserving its world transform.
     * @param {Object3D} object - Scene object.
     * @returns {this|undefined} Updated instance.
     */
	attach( object ) {

		this.updateWorldMatrix( true, false ); object.updateWorldMatrix( true, false ); object.applyMatrix4( this.matrixWorld.clone().invert() ); this.add( object ); return this;

	}
	/**
     * Finds the first object with an identifier.
     * @param {number} id - Identifier.
     * @returns {Object3D|undefined} Returns the selected scene object, or undefined when absent.
     */
	getObjectById( id ) {

		return this.getObjectByProperty( 'id', id );

	}
	/**
     * Finds the first object with a name.
     * @param {number} name - Name.
     * @returns {Object3D|undefined} Returns the selected scene object, or undefined when absent.
     */
	getObjectByName( name ) {

		return this.getObjectByProperty( 'name', name );

	}
	/**
     * Finds the first object with a matching property.
     * @param {number} name - Name.
     * @param {number} value - Stored value.
     * @returns {Object3D|undefined} Returns the selected scene object, or undefined when absent.
     */
	getObjectByProperty( name, value ) {

		if ( this[ name ] === value ) return this; for ( const child of this.children ) {

			const found = child.getObjectByProperty( name, value ); if ( found ) return found;

		}

		return undefined;

	}
	/**
     * Collects objects with a matching property.
     * @param {number} name - Name.
     * @param {number} value - Stored value.
     * @param {number} result - Operation result.
     * @returns {Object3D[]} Created or resolved instance.
     */
	getObjectsByProperty( name, value, result = [] ) {

		if ( this[ name ] === value ) result.push( this ); for ( const child of this.children ) child.getObjectsByProperty( name, value, result ); return result;

	}
	/**
     * Writes the world-space position.
     * @param {Vector3} target - Target position or object.
     * @returns {Vector3} Computed geometry value.
     */
	getWorldPosition( target = new Vector3() ) {

		this.updateWorldMatrix( true, false ); return target.setFromMatrixPosition( this.matrixWorld );

	}
	/**
     * Writes the world-space rotation.
     * @param {Vector3} target - Target position or object.
     * @returns {Quaternion} Computed geometry value.
     */
	getWorldQuaternion( target = new Quaternion() ) {

		this.updateWorldMatrix( true, false ); this.matrixWorld.decompose( new Vector3(), target, new Vector3() ); return target;

	}
	/**
     * Writes the world-space scale.
     * @param {Vector3} target - Target position or object.
     * @returns {Vector3} Computed geometry value.
     */
	getWorldScale( target = new Vector3() ) {

		this.updateWorldMatrix( true, false ); this.matrixWorld.decompose( new Vector3(), new Quaternion(), target ); return target;

	}
	/**
     * Writes the normalized world-space forward direction.
     * @param {Vector3} target - Target position or object.
     * @returns {Vector3} Computed geometry value.
     */
	getWorldDirection( target = new Vector3() ) {

		this.updateWorldMatrix( true, false ); const e = this.matrixWorld.elements; return target.set( e[ 8 ], e[ 9 ], e[ 10 ] ).normalize();

	}
	/**
     * Visits this object and all descendants.
     * @param {Parameters<import('@casimir-gpu/three').Object3D["traverse"]>[0]} callback - Function invoked by the operation.
     */
	traverse( callback ) {

		callback( this ); for ( const child of this.children.slice() ) child.traverse( callback );

	}
	/**
     * Visits visible objects in this subtree.
     * @param {Parameters<import('@casimir-gpu/three').Object3D["traverseVisible"]>[0]} callback - Function invoked by the operation.
     * @returns {this|undefined} Updated instance.
     */
	traverseVisible( callback ) {

		if ( ! this.visible ) return; callback( this ); for ( const child of this.children.slice() ) child.traverseVisible( callback );

	}
	/**
     * Visits parent objects up to the root.
     * @param {(ancestor: import('@casimir-gpu/three').Object3D) => void} callback - Function invoked by the operation.
     */
	traverseAncestors( callback ) {

		if ( this.parent ) {

			callback( this.parent ); this.parent.traverseAncestors( callback );

		}

	}
	/** Composes the local matrix from position, rotation, and scale. */
	updateMatrix() {

		this.matrix.compose( this.position, this.quaternion, this.scale ); this.matrixWorldNeedsUpdate = true;

	}
	/**
     * Updates local and inherited world matrices.
     * @param {number} force - Applied force vector.
     */
	updateMatrixWorld( force = false ) {

		if ( this.matrixAutoUpdate ) this.updateMatrix();
		if ( this.matrixWorldNeedsUpdate || force ) {

			if ( this.parent ) this.matrixWorld.multiplyMatrices( this.parent.matrixWorld, this.matrix ); else this.matrixWorld.copy( this.matrix );
			this.matrixWorldNeedsUpdate = false; force = true;

		}

		for ( const child of this.children ) if ( child.matrixWorldAutoUpdate ) child.updateMatrixWorld( force );

	}
	/**
     * Updates world matrices with control over parents and children.
     * @param {number} updateParents - Whether parents update.
     * @param {number} updateChildren - Whether descendants update.
     */
	updateWorldMatrix( updateParents, updateChildren ) {

		if ( updateParents && this.parent ) this.parent.updateWorldMatrix( true, false );
		if ( this.matrixAutoUpdate ) this.updateMatrix();
		if ( this.parent ) this.matrixWorld.multiplyMatrices( this.parent.matrixWorld, this.matrix ); else this.matrixWorld.copy( this.matrix );
		if ( updateChildren ) for ( const child of this.children ) child.updateWorldMatrix( false, true );

	}
	/**
     * Rotates in world space around an axis.
     * @param {Vector3} axis - Axis direction.
     * @param {number} angle - Angle in radians.
     * @returns {this|undefined} Updated instance.
     */
	rotateOnWorldAxis( axis, angle ) {

		this.quaternion.premultiply( new Quaternion().setFromAxisAngle( axis, angle ) ); return this;

	}
	/**
     * Transforms a vector from world to local space.
     * @param {Vector3} v - Vector or scalar value.
     * @returns {Vector3} Computed geometry value.
     */
	worldToLocal( v ) {

		return v.applyMatrix4( this.matrixWorld.clone().invert() );

	}

}
Object3D._id = 0;
function MathUtilsUUID() {

	return globalThis.crypto?.randomUUID?.() ?? `object-${Object3D._id}`;

}

/** Root node containing a background, environment, fog, and scene objects. */
export class Scene extends Object3D {

	/** Creates Root node containing a background, environment, fog, and scene objects. */
	constructor() {

		super(); this.isScene = true; this.type = 'Scene'; this.background = null; this.environment = null; this.fog = null; this.backgroundBlurriness = 0; this.backgroundIntensity = 1;

	}

}
/** Transform node used to organize related objects. */
export class Group extends Object3D {

	/** Creates Transform node used to organize related objects. */
	constructor() {

		super();
		this.isGroup = true;
		this.type = 'Group';

	}

}
/** Base class for cameras with projection and world-transform state. */
export class Camera extends Object3D {

	/** Creates Base class for cameras with projection and world-transform state. */
	constructor() {

		super(); this.isCamera = true; this.type = 'Camera'; this.matrixWorldInverse = new Matrix4();
		this.projectionMatrix = new Matrix4(); this.projectionMatrixInverse = new Matrix4();

	}
	/**
     * Updates local and inherited world matrices.
     * @param {number} force - Applied force vector.
     */
	updateMatrixWorld( force ) {

		super.updateMatrixWorld( force ); this.matrixWorldInverse.copy( this.matrixWorld ).invert();

	}

}
/** Perspective camera defined by a field of view and depth range. */
export class PerspectiveCamera extends Camera {

	/**
     * Creates Perspective camera defined by a field of view and depth range.
     * @param {number} fov - Vertical field of view in degrees.
     * @param {number} aspect - Viewport aspect ratio.
     * @param {number} near - Near depth bound.
     * @param {number} far - Far depth bound.
     */
	constructor( fov = 50, aspect = 1, near = .1, far = 2000 ) {

		super(); this.isPerspectiveCamera = true; this.type = 'PerspectiveCamera'; this.fov = fov; this.aspect = aspect;
		this.near = near; this.far = far; this.zoom = 1; this.focus = 10; this.filmGauge = 35; this.filmOffset = 0;
		this.view = null; this.updateProjectionMatrix();

	}
	/**
     * Rebuilds the projection matrix and its inverse.
     * @returns {this|undefined} Updated instance.
     */
	updateProjectionMatrix() {

		this.projectionMatrix.makePerspective( this.fov * Math.PI / 180 / this.zoom, this.aspect, this.near, this.far ); this.projectionMatrixInverse.copy( this.projectionMatrix ).invert(); return this;

	}
	/**
     * Configures a subregion of a larger camera view.
     * @param {number} fullWidth - Full viewport width.
     * @param {number} fullHeight - Full viewport height.
     * @param {number} x - X component or coordinate.
     * @param {number} y - Y component or coordinate.
     * @param {number} width - Width in pixels.
     * @param {number} height - Height in pixels.
     */
	setViewOffset( fullWidth, fullHeight, x, y, width, height ) {

		this.aspect = fullWidth / fullHeight; this.view = { enabled: true, fullWidth, fullHeight, offsetX: x, offsetY: y, width, height }; this.updateProjectionMatrix();

	}
	/** Clears the configured camera subregion. */
	clearViewOffset() {

		this.view = null; this.updateProjectionMatrix();

	}
	/**
     * Returns the field of view including zoom.
     * @returns {number} Computed numeric value.
     */
	getEffectiveFOV() {

		return 360 / Math.PI * Math.atan( Math.tan( this.fov * Math.PI / 360 ) / this.zoom );

	}

}
/** Orthographic camera defined by view bounds and depth range. */
export class OrthographicCamera extends Camera {

	/**
     * Creates Orthographic camera defined by view bounds and depth range.
     * @param {number} left - Left view bound.
     * @param {number} right - Right view bound.
     * @param {number} top - Top view bound.
     * @param {number} bottom - Bottom view bound.
     * @param {number} near - Near depth bound.
     * @param {number} far - Far depth bound.
     */
	constructor( left = - 1, right = 1, top = 1, bottom = - 1, near = .1, far = 2000 ) {

		super(); this.isOrthographicCamera = true; this.type = 'OrthographicCamera';
		this.left = left; this.right = right; this.top = top; this.bottom = bottom; this.near = near; this.far = far; this.zoom = 1;
		this.updateProjectionMatrix();

	}
	/**
     * Rebuilds the projection matrix and its inverse.
     * @returns {this|undefined} Updated instance.
     */
	updateProjectionMatrix() {

		const dx = ( this.right - this.left ) / ( 2 * this.zoom ), dy = ( this.top - this.bottom ) / ( 2 * this.zoom ), cx = ( this.right + this.left ) / 2, cy = ( this.top + this.bottom ) / 2;
		this.projectionMatrix.makeOrthographic( cx - dx, cx + dx, cy + dy, cy - dy, this.near, this.far );
		this.projectionMatrixInverse.copy( this.projectionMatrix ).invert(); return this;

	}

}
/** Set of cameras rendered as subviews of one viewport. */
export class ArrayCamera extends PerspectiveCamera {

	/**
     * Creates Set of cameras rendered as subviews of one viewport.
     * @param {number} cameras - Subview cameras.
     */
	constructor( cameras = [] ) {

		super(); this.isArrayCamera = true; this.type = 'ArrayCamera'; this.cameras = cameras;

	}

}
/** Base class for lights with a color and intensity. */
export class Light extends Object3D {

	/**
     * Creates Base class for lights with a color and intensity.
     * @param {number|string} color - Color value.
     * @param {number} intensity - Intensity or strength.
     */
	constructor( color = 0xffffff, intensity = 1 ) {

		super(); this.isLight = true; this.type = 'Light'; this.color = new Color( color ); this.intensity = intensity;

	}

}
/** Light that illuminates all surfaces uniformly. */
export class AmbientLight extends Light {

	/**
     * Creates Light that illuminates all surfaces uniformly.
     * @param {number|string} color - Color value.
     * @param {number} intensity - Intensity or strength.
     */
	constructor( color, intensity ) {

		super( color, intensity );
		this.isAmbientLight = true;
		this.type = 'AmbientLight';

	}

}
/** Light blended between sky and ground colors. */
export class HemisphereLight extends Light {

	/**
     * Creates Light blended between sky and ground colors.
     * @param {number|string} skyColor - Sky hemisphere color.
     * @param {number|string} groundColor - Ground hemisphere color.
     * @param {number} intensity - Intensity or strength.
     */
	constructor( skyColor, groundColor, intensity ) {

		super( skyColor, intensity ); this.isHemisphereLight = true; this.type = 'HemisphereLight'; this.groundColor = new Color( groundColor );

	}

}
/** Parallel light with an orientable target and shadow state. */
export class DirectionalLight extends Light {

	/**
     * Creates Parallel light with an orientable target and shadow state.
     * @param {number|string} color - Color value.
     * @param {number} intensity - Intensity or strength.
     */
	constructor( color, intensity ) {

		super( color, intensity ); this.isDirectionalLight = true; this.type = 'DirectionalLight'; this.target = new Object3D(); this.shadow = {};

	}
	/** Releases resources owned by this object. */
	dispose() {}

}
/** Light emitted in all directions from a position. */
export class PointLight extends Light {

	/**
     * Creates Light emitted in all directions from a position.
     * @param {number|string} color - Color value.
     * @param {number} intensity - Intensity or strength.
     * @param {number} distance - Distance in scene units.
     * @param {number} decay - Light attenuation exponent.
     */
	constructor( color, intensity, distance = 0, decay = 2 ) {

		super( color, intensity ); this.isPointLight = true; this.type = 'PointLight'; this.distance = distance; this.decay = decay; this.power = intensity; this.shadow = {};

	}
	/** Releases resources owned by this object. */
	dispose() {}

}
/** Cone-shaped light with distance, angle, penumbra, and decay. */
export class SpotLight extends Light {

	/**
     * Creates Cone-shaped light with distance, angle, penumbra, and decay.
     * @param {number|string} color - Color value.
     * @param {number} intensity - Intensity or strength.
     * @param {number} distance - Distance in scene units.
     * @param {number} angle - Angle in radians.
     * @param {number} penumbra - Spot-light edge softness.
     * @param {number} decay - Light attenuation exponent.
     */
	constructor( color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2 ) {

		super( color, intensity ); this.isSpotLight = true; this.type = 'SpotLight';
		this.position.copy( Object3D.DEFAULT_UP ?? new Vector3( 0, 1, 0 ) ); this.target = new Object3D();
		this.distance = distance; this.angle = angle; this.penumbra = penumbra; this.decay = decay; this.shadow = {};

	}
	/** Releases resources owned by this object. */
	dispose() {}

}
/** Renderable object pairing geometry with a material. */
export class Mesh extends Object3D {

	/**
     * Creates Renderable object pairing geometry with a material.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     */
	constructor( geometry = new BufferGeometry(), material = new MeshBasicMaterial() ) {

		super(); this.isMesh = true; this.type = 'Mesh'; this.geometry = geometry; this.material = material; this.morphTargetInfluences = []; this.morphTargetDictionary = undefined;

	}
	/** Updates morph-target state for current geometry. */
	updateMorphTargets() {}
	/**
   * Computes raycast results for Mesh.
   */
	raycast() {}

}
/** Mesh that renders multiple transformed instances of one geometry. */
export class InstancedMesh extends Mesh {

	/**
     * Creates Mesh that renders multiple transformed instances of one geometry.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     * @param {number} count - Item count.
     */
	constructor( geometry, material, count ) {

		super( geometry, material ); this.isInstancedMesh = true; this.type = 'InstancedMesh'; this.count = count;
		this.instanceMatrix = { array: new Float32Array( count * 16 ), itemSize: 16, count, needsUpdate: false };
		this.instanceColor = null; this.morphTexture = null;

	}
	/**
     * Stores an instance transform matrix.
     * @param {number} index - Array or accessor index.
     * @param {Matrix4} matrix - Transform matrix.
     * @returns {this|undefined} Updated instance.
     */
	setMatrixAt( index, matrix ) {

		matrix.toArray( this.instanceMatrix.array, index * 16 ); return this;

	}
	/**
     * Reads an instance transform matrix.
     * @param {number} index - Array or accessor index.
     * @param {Matrix4} matrix - Transform matrix.
     * @returns {Matrix4} Computed geometry value.
     */
	getMatrixAt( index, matrix ) {

		return matrix.fromArray( this.instanceMatrix.array, index * 16 );

	}
	/**
     * Stores an instance color.
     * @param {number} index - Array or accessor index.
     * @param {number|string} color - Color value.
     */
	setColorAt( index, color ) {

		this.instanceColor ??= { array: new Float32Array( this.count * 3 ), itemSize: 3, count: this.count, needsUpdate: false }; color.toArray( this.instanceColor.array, index * 3 ); this.instanceColor.needsUpdate = true;

	}
	/**
     * Reads an instance color.
     * @param {number} index - Array or accessor index.
     * @param {number|string} color - Color value.
     * @returns {Color} Computed geometry value.
     */
	getColorAt( index, color ) {

		if ( ! this.instanceColor ) return color; return color.fromArray( this.instanceColor.array, index * 3 );

	}
	/** Releases resources owned by this object. */
	dispose() {}

}
/** Transform node in a skeletal hierarchy. */
export class Bone extends Object3D {

	/** Creates Transform node in a skeletal hierarchy. */
	constructor() {

		super();
		this.isBone = true;
		this.type = 'Bone';

	}

}
/** Set of bones and inverse bind matrices used for skinning. */
export class Skeleton {

	/**
     * Creates Set of bones and inverse bind matrices used for skinning.
     * @param {Bone[]} bones - Skeleton bone hierarchy.
     * @param {Matrix4[]} boneInverses - Inverse bind matrices.
     */
	constructor( bones = [], boneInverses = [] ) {

		this.isSkeleton = true; this.bones = bones; this.boneInverses = boneInverses; this.boneMatrices = new Float32Array( bones.length * 16 ); this.boneTexture = null; this.boneTextureSize = 0;

	}
	/** Initializes bone inverse matrices and skinning storage. */
	init() {

		this.boneInverses = this.bones.map( () => new Matrix4() ); if ( ! this.boneInverses.length ) this.calculateInverses();

	}
	/** Computes inverse bind matrices from current bone transforms. */
	calculateInverses() {

		this.bones.forEach( ( bone, i ) => this.boneInverses[ i ] = bone.matrixWorld.clone().invert() );

	}
	/** Selects visible detail levels for a camera. */
	update() {

		this.bones.forEach( ( bone, i ) => new Matrix4().multiplyMatrices( bone.matrixWorld, this.boneInverses[ i ] ).toArray( this.boneMatrices, i * 16 ) );

	}
	/** Restores the bound rest pose. */
	pose() {}
	/** Releases resources owned by this object. */
	dispose() {}
	/**
     * Returns an independent skeleton with copied state.
     * @returns {Skeleton} Created or resolved instance.
     */
	clone() {

		return new Skeleton( this.bones.slice(), this.boneInverses.map( ( m ) => m.clone() ) );

	}

}
/** Mesh deformed by a skeleton and skinning weights. */
export class SkinnedMesh extends Mesh {

	/**
     * Creates Mesh deformed by a skeleton and skinning weights.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     */
	constructor( geometry, material ) {

		super( geometry, material ); this.isSkinnedMesh = true; this.type = 'SkinnedMesh'; this.bindMode = 'attached'; this.bindMatrix = new Matrix4(); this.bindMatrixInverse = new Matrix4(); this.skeleton = new Skeleton();

	}
	/**
     * Binds a skeleton and records the skinning transform.
     * @param {Skeleton} skeleton - Skeleton to bind.
     * @param {Matrix4} bindMatrix - Initial skinning transform.
     */
	bind( skeleton, bindMatrix ) {

		this.skeleton = skeleton; if ( bindMatrix === undefined ) {

			this.updateMatrixWorld( true ); bindMatrix = this.matrixWorld;

		}

		this.bindMatrix.copy( bindMatrix ); this.bindMatrixInverse.copy( bindMatrix ).invert();

	}
	/** Normalizes skinning weights for every vertex. */
	normalizeSkinWeights() {}
	/**
     * Updates local and inherited world matrices.
     * @param {number} force - Applied force vector.
     */
	updateMatrixWorld( force ) {

		super.updateMatrixWorld( force ); if ( this.bindMode === 'attached' ) this.bindMatrixInverse.copy( this.matrixWorld ).invert();

	}

}
/** Object that selects detail levels by distance. */
export class LOD extends Object3D {

	/** Creates Object that selects detail levels by distance. */
	constructor() {

		super(); this.isLOD = true; this.type = 'LOD'; this.autoUpdate = true; this.levels = [];

	}
	/**
     * Adds a detail level and orders levels by distance.
     * @param {Object3D} object - Scene object.
     * @param {number} distance - Distance in scene units.
     * @returns {this|undefined} Updated instance.
     */
	addLevel( object, distance = 0 ) {

		this.levels.push( { object, distance } ); this.levels.sort( ( a, b ) => a.distance - b.distance ); return this;

	}
	/**
     * Removes a detail level.
     * @param {Object3D} object - Scene object.
     */
	removeLevel( object ) {

		const i = this.levels.findIndex( ( l ) => l.object === object ); if ( i !== - 1 ) this.levels.splice( i, 1 );

	}
	/**
     * Returns the active detail-level index.
     * @returns {number} Computed numeric value.
     */
	getCurrentLevel() {

		return 0;

	}
	/**
     * Selects the appropriate object for a camera distance.
     * @param {number} distance - Distance in scene units.
     * @returns {Object3D|undefined} Returns the selected scene object, or undefined when absent.
     */
	getObjectForDistance( distance ) {

		let chosen = this.levels[ 0 ]?.object; for ( const level of this.levels ) if ( level.distance <= distance ) chosen = level.object; return chosen;

	}
	/**
     * Selects visible detail levels for a camera.
     * @param {Camera} camera - Camera source.
     * @returns {this|undefined} Updated instance.
     */
	update( camera ) {

		if ( this.levels.length === 0 ) return; if ( this.levels[ 0 ].object !== this.children[ 0 ] ) this.add( this.levels[ 0 ].object );
		camera.updateMatrixWorld(); const d = camera.position.distanceTo( this.getWorldPosition( new Vector3() ) ); let visible = true;
		for ( let i = 0; i < this.levels.length; i ++ ) {

			const level = this.levels[ i ]; if ( visible ) this.children[ 0 ] = level.object; if ( i === this.levels.length - 1 ) break; level.object.visible = visible; const next = this.levels[ i + 1 ]; visible = next.distance <= d;

		}

	}

}
/** Mesh rendered as a connected line strip. */
export class Line extends Mesh {

	/**
     * Creates Mesh rendered as a connected line strip.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     */
	constructor( geometry = new BufferGeometry(), material = new LineBasicMaterial() ) {

		super( geometry, material );
		this.isLine = true;
		this.type = 'Line';
		this.geometry = geometry;
		this.material = material;

	}

	/**
   * Computes raycast results for Line.
   */
	raycast() {}

}
/** Mesh rendered as independent line segments. */
export class LineSegments extends Line {

	/**
     * Creates Mesh rendered as independent line segments.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     */
	constructor( geometry, material = new LineBasicMaterial() ) {

		super( geometry, material );
		this.isLineSegments = true;
		this.type = 'LineSegments';

	}

}
/** Mesh rendered as individual points. */
export class Points extends Mesh {

	/**
     * Creates Mesh rendered as individual points.
     * @param {BufferGeometry} geometry - Source geometry.
     * @param {Material} material - Render material.
     */
	constructor( geometry = new BufferGeometry(), material = new PointsMaterial() ) {

		super( geometry, material );
		this.isPoints = true;
		this.type = 'Points';
		this.geometry = geometry;
		this.material = material;

	}

	/**
   * Computes raycast results for Points.
   */
	raycast() {}

}
/** Screen-facing renderable using a texture material. */
export class Sprite extends Mesh {

	/**
     * Creates Screen-facing renderable using a texture material.
     * @param {Material} material - Render material.
     */
	constructor( material = new MeshBasicMaterial() ) {

		super( new BufferGeometry(), material ); this.isSprite = true; this.type = 'Sprite'; this.center = new Vector2( .5, .5 );

	}
	/**
   * Computes raycast results for Sprite.
   */
	raycast() {}

}
/** Monotonic timer for animation and simulation deltas. */
export class Clock {

	/**
     * Creates Monotonic timer for animation and simulation deltas.
     * @param {number} autoStart - Whether timing starts automatically.
     */
	constructor( autoStart = true ) {

		this.autoStart = autoStart; this.startTime = 0; this.oldTime = 0; this.elapsedTime = 0; this.running = false;

	}
	/** Starts or restarts elapsed-time tracking. */
	start() {

		this.startTime = now(); this.oldTime = this.startTime; this.elapsedTime = 0; this.running = true;

	}
	/** Stops elapsed-time tracking. */
	stop() {

		this.getElapsedTime(); this.running = false; this.autoStart = false;

	}
	/**
     * Returns elapsed seconds since the previous sample.
     * @returns {number} Computed numeric value.
     */
	getDelta() {

		let diff = 0; if ( this.autoStart && ! this.running ) this.start(); if ( this.running ) {

			const t = now(); diff = ( t - this.oldTime ) / 1000; this.oldTime = t; this.elapsedTime += diff;

		}

		return diff;

	}
	/**
     * Returns total tracked time in seconds.
     * @returns {number} Computed numeric value.
     */
	getElapsedTime() {

		this.getDelta(); return this.elapsedTime;

	}

}
function now() {

	return typeof performance !== 'undefined' ? performance.now() : Date.now();

}

Object3D.DEFAULT_UP = new Vector3( 0, 1, 0 );
