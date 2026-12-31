import { Vector3 } from '../../../src/math.mjs';

const _worldPt = new Vector3();
const _arm = new Vector3();
const _force = new Vector3();
const _torque = new Vector3();
const _bodyPos = new Vector3();

/**
 * Pure atomic helper that transforms local hull sample points into world space
 * for submission to `BuoyancySampler.sample(...)`.
 * @param {import('../../../index.d.ts').Object3D} object3d - Floating body's Three.js Object3D.
 * @param {Array<[number, number, number]>} localPoints - Sample points in object local space.
 * @param {Float32Array} [outBuffer] - Optional reusable Float32Array of length `localPoints.length * 4`.
 * @returns {Float32Array} Packed `[x, y, z, 0]` world-space query points.
 */
export function buildBuoyancyQueryPoints( object3d, localPoints, outBuffer = null ) {

	const count = Array.isArray( localPoints ) ? localPoints.length : 0;
	const out = outBuffer && outBuffer.length >= count * 4 ? outBuffer : new Float32Array( count * 4 );
	object3d?.updateMatrixWorld?.();
	const matrix = object3d?.matrixWorld;
	for ( let i = 0; i < count; i ++ ) {

		const p = localPoints[ i ];
		_worldPt.set( Number( p[ 0 ] ) || 0, Number( p[ 1 ] ) || 0, Number( p[ 2 ] ) || 0 );
		if ( matrix ) _worldPt.applyMatrix4( matrix );
		const base = i * 4;
		out[ base + 0 ] = _worldPt.x;
		out[ base + 1 ] = _worldPt.y;
		out[ base + 2 ] = _worldPt.z;
		out[ base + 3 ] = 0;

	}

	return out;

}

const _prevBodyState = new WeakMap();

/**
 * Pure, non-invasive buoyancy force & torque applicator for Jolt `PhysicsWorld` bodies.
 * Does not hijack or monkey-patch `PhysicsWorld.step()`.
 * @param {import('../../physics/PhysicsWorld.d.ts').PhysicsWorld} physicsWorld - Target Jolt PhysicsWorld.
 * @param {Record<string, unknown>} bodyEntry - Body entry returned by `physicsWorld.addBody(...)`.
 * @param {Array<[number, number, number]>} localPoints - Hull buoyancy sample points in local space.
 * @param {Float32Array | null} sampledDisplacements - Packed `[dx, dy, dz, waterHeight]` per sample point from `BuoyancySampler` (falls back to flat seaLevel when null).
 * @param {import('./JoltFluidBridge.d.ts').BuoyancyForceOptions} [options] - Buoyancy tuning parameters.
 * @returns {import('./JoltFluidBridge.d.ts').BuoyancyForceResult} Applied net buoyancy impulse summary.
 */
export function applyBuoyancyForces( physicsWorld, bodyEntry, localPoints, sampledDisplacements, options = {} ) {

	const count = Array.isArray( localPoints ) ? localPoints.length : 0;
	if ( ! physicsWorld || ! bodyEntry || count === 0 ) {

		return { submergedCount: 0, totalForce: [ 0, 0, 0 ], totalTorque: [ 0, 0, 0 ] };

	}

	const fluidDensity = Number( options.fluidDensity ?? 1025.0 );
	const gravity = Number( options.gravity ?? 9.81 );
	const volumePerPoint = Number( options.displacedVolume ?? 1.0 ) / count;
	const maxSubmersionDepth = Math.max( 0.05, Number( options.maxSubmersionDepth ?? 1.5 ) );
	const linearDrag = Number( options.linearDrag ?? 1.8 );
	const angularDrag = Number( options.angularDrag ?? 1.2 );
	const seaLevel = Number( options.seaLevel ?? 0.0 );
	const dt = Math.max( 0.004, Math.min( 0.05, Number( options.dt ?? ( 1 / 60 ) ) ) );

	const obj = bodyEntry.object;
	obj?.updateMatrixWorld?.();
	if ( obj?.matrixWorld ) _bodyPos.setFromMatrixPosition( obj.matrixWorld );
	else _bodyPos.set( 0, 0, 0 );

	const world = physicsWorld.world;
	const bodyHandle = bodyEntry.body ?? bodyEntry;

	// Use native velocity when exposed, otherwise derive smooth finite-difference velocity from object pose
	let linVel = world?.getLinearVelocity?.( bodyHandle );
	const angVel = world?.getAngularVelocity?.( bodyHandle ) || [ 0, 0, 0 ];
	if ( ! linVel && obj ) {

		const prev = _prevBodyState.get( obj );
		if ( prev ) {

			linVel = [
				( _bodyPos.x - prev.x ) / dt,
				( _bodyPos.y - prev.y ) / dt,
				( _bodyPos.z - prev.z ) / dt,
			];

		} else {

			linVel = [ 0, 0, 0 ];

		}

		_prevBodyState.set( obj, { x: _bodyPos.x, y: _bodyPos.y, z: _bodyPos.z } );

	} else if ( ! linVel ) {

		linVel = [ 0, 0, 0 ];

	}

	const useApplyForce = typeof world?.applyForce === 'function';
	let fx = 0, fy = 0, fz = 0;
	let tx = 0, ty = 0, tz = 0;
	let submergedCount = 0;

	for ( let i = 0; i < count; i ++ ) {

		const lp = localPoints[ i ];
		_worldPt.set( Number( lp[ 0 ] ) || 0, Number( lp[ 1 ] ) || 0, Number( lp[ 2 ] ) || 0 );
		if ( obj?.matrixWorld ) _worldPt.applyMatrix4( obj.matrixWorld );
		const base = i * 4;
		const waveDy = sampledDisplacements && base + 1 < sampledDisplacements.length
			? ( Number( sampledDisplacements[ base + 1 ] ) || 0 ) : 0;
		const waterY = seaLevel + waveDy;
		const depth = waterY - _worldPt.y;
		if ( depth <= 0 ) continue;

		submergedCount ++;
		const submersion = Math.min( 1.0, depth / maxSubmersionDepth );
		const buoyantMag = fluidDensity * gravity * volumePerPoint * submersion;

		// Point velocity v_p = v_cm + omega x r
		_arm.subVectors( _worldPt, _bodyPos );
		const vpx = ( Number( linVel[ 0 ] ) || 0 ) + ( Number( angVel[ 1 ] ) || 0 ) * _arm.z - ( Number( angVel[ 2 ] ) || 0 ) * _arm.y;
		const vpy = ( Number( linVel[ 1 ] ) || 0 ) + ( Number( angVel[ 2 ] ) || 0 ) * _arm.x - ( Number( angVel[ 0 ] ) || 0 ) * _arm.z;
		const vpz = ( Number( linVel[ 2 ] ) || 0 ) + ( Number( angVel[ 0 ] ) || 0 ) * _arm.y - ( Number( angVel[ 1 ] ) || 0 ) * _arm.x;

		const dragFactor = linearDrag * volumePerPoint * submersion * fluidDensity * 0.22;
		_force.set(
			- vpx * dragFactor,
			buoyantMag - vpy * dragFactor * 2.2,
			- vpz * dragFactor,
		);
		fx += _force.x; fy += _force.y; fz += _force.z;

		_torque.crossVectors( _arm, _force );
		tx += _torque.x; ty += _torque.y; tz += _torque.z;

		if ( useApplyForce ) {

			// Native JoltWorld.applyForce(body, force, worldPoint) applies both linear force & physical restoring torque!
			world.applyForce( bodyHandle, [ _force.x, _force.y, _force.z ], [ _worldPt.x, _worldPt.y, _worldPt.z ] );

		}

	}

	if ( submergedCount > 0 && ! useApplyForce ) {

		const subRatio = submergedCount / count;
		tx -= ( Number( angVel[ 0 ] ) || 0 ) * angularDrag * subRatio * fluidDensity * volumePerPoint * 0.25;
		ty -= ( Number( angVel[ 1 ] ) || 0 ) * angularDrag * subRatio * fluidDensity * volumePerPoint * 0.25;
		tz -= ( Number( angVel[ 2 ] ) || 0 ) * angularDrag * subRatio * fluidDensity * volumePerPoint * 0.25;

		world?.addForce?.( bodyHandle, [ fx, fy, fz ] );
		world?.addTorque?.( bodyHandle, [ tx, ty, tz ] );

	}

	return {
		submergedCount,
		totalForce: [ fx, fy, fz ],
		totalTorque: [ tx, ty, tz ],
	};

}

const _prevWakePos = new WeakMap();

/**
 * Pure helper extracting LocalWave wake disturbances from moving Jolt rigid bodies near the water surface.
 * @param {import('../../physics/PhysicsWorld.d.ts').PhysicsWorld} physicsWorld - Source Jolt PhysicsWorld.
 * @param {Array<Record<string, unknown>>} trackedBodies - List of tracked body records with optional radius and strength.
 * @param {number} [seaLevel=0] - World water surface height.
 * @returns {Array<import('./JoltFluidBridge.d.ts').WakeDisturbance>} Ready-to-inject LocalWave disturbances.
 */
export function extractJoltWakeDisturbances( physicsWorld, trackedBodies, seaLevel = 0 ) {

	const out = [];
	if ( ! physicsWorld || ! Array.isArray( trackedBodies ) ) return out;
	const world = physicsWorld.world;
	for ( const item of trackedBodies ) {

		const entry = item?.entry ?? item;
		const obj = entry?.object;
		if ( ! obj ) continue;
		obj.updateMatrixWorld?.();
		_bodyPos.setFromMatrixPosition( obj.matrixWorld );
		const radius = Math.max( 0.25, Number( item?.radius ?? 1.5 ) );
		let vel = world?.getLinearVelocity?.( entry.body ?? entry );
		if ( ! vel ) {

			const prev = _prevWakePos.get( obj );
			vel = prev
				? [ ( _bodyPos.x - prev.x ) * 60, ( _bodyPos.y - prev.y ) * 60, ( _bodyPos.z - prev.z ) * 60 ]
				: [ 0, 0, 0 ];
			_prevWakePos.set( obj, { x: _bodyPos.x, y: _bodyPos.y, z: _bodyPos.z } );

		}

		if ( Math.abs( _bodyPos.y - seaLevel ) > radius * 2.5 ) continue;
		const vx = Number( vel[ 0 ] ) || 0;
		const vy = Number( vel[ 1 ] ) || 0;
		const vz = Number( vel[ 2 ] ) || 0;
		const speed = Math.hypot( vx, vy, vz );
		if ( speed < 0.15 ) continue;
		const baseStrength = Number( item?.strength ?? 0.35 );
		out.push( {
			x: _bodyPos.x,
			z: _bodyPos.z,
			radius,
			strength: Math.min( 2.0, speed * baseStrength ),
			vx,
			vz,
		} );

	}

	return out;

}

/**
 * Packs rigid-body primitive colliders (Sphere / Box / Capsule) into a tightly packed Float32Array
 * shared by `PbfLiquidSolver` and `SparseGasSolver` (16 floats = 64 bytes per collider).
 * Layout per collider:
 *   [0..3]  center.xyz, type (0=sphere, 1=box, 2=plane)
 *   [4..7]  halfExtentsOrNormal.xyz, radius
 *   [8..11] linearVelocity.xyz, restitution
 *   [12..15] quat.xyzw
 * @param {import('../../physics/PhysicsWorld.d.ts').PhysicsWorld} physicsWorld - Source Jolt PhysicsWorld.
 * @param {import('./JoltFluidBridge.d.ts').ColliderFilterFn} [filterFn] - Optional predicate to include specific bodies.
 * @param {number} [maxColliders=64] - Maximum packed collider count.
 * @returns {import('./JoltFluidBridge.d.ts').PackedColliderBuffer} Packed GPU collider buffer payload.
 */
export function packJoltRigidBodyColliders( physicsWorld, filterFn = null, maxColliders = 64 ) {

	const limit = Math.max( 1, Math.trunc( Number( maxColliders ) || 64 ) );
	const data = new Float32Array( limit * 16 );
	if ( ! physicsWorld?.bodies ) return { count: 0, data };
	const world = physicsWorld.world;
	let count = 0;

	for ( const entry of physicsWorld.bodies ) {

		if ( count >= limit ) break;
		if ( typeof filterFn === 'function' && ! filterFn( entry ) ) continue;
		const obj = entry?.object;
		if ( ! obj ) continue;
		obj.updateMatrixWorld?.();
		_bodyPos.setFromMatrixPosition( obj.matrixWorld );
		const vel = world?.getLinearVelocity?.( entry.body ?? entry ) || [ 0, 0, 0 ];
		const opt = entry.options || {};
		const shapeType = opt.shape === 'sphere' ? 0 : 1;
		const radius = Math.max( 0.05, Number( opt.radius ?? 0.5 ) );
		const hx = Math.max( 0.05, Number( opt.halfExtents?.[ 0 ] ?? obj.scale?.x * 0.5 ?? 0.5 ) );
		const hy = Math.max( 0.05, Number( opt.halfExtents?.[ 1 ] ?? obj.scale?.y * 0.5 ?? 0.5 ) );
		const hz = Math.max( 0.05, Number( opt.halfExtents?.[ 2 ] ?? obj.scale?.z * 0.5 ?? 0.5 ) );
		const q = obj.quaternion;
		const base = count * 16;

		data[ base + 0 ] = _bodyPos.x;
		data[ base + 1 ] = _bodyPos.y;
		data[ base + 2 ] = _bodyPos.z;
		data[ base + 3 ] = shapeType;
		data[ base + 4 ] = hx;
		data[ base + 5 ] = hy;
		data[ base + 6 ] = hz;
		data[ base + 7 ] = radius;
		data[ base + 8 ] = Number( vel[ 0 ] ) || 0;
		data[ base + 9 ] = Number( vel[ 1 ] ) || 0;
		data[ base + 10 ] = Number( vel[ 2 ] ) || 0;
		data[ base + 11 ] = Number( opt.restitution ?? 0.2 );
		data[ base + 12 ] = Number( q?.x ?? 0 );
		data[ base + 13 ] = Number( q?.y ?? 0 );
		data[ base + 14 ] = Number( q?.z ?? 0 );
		data[ base + 15 ] = Number( q?.w ?? 1 );
		count ++;

	}

	return { count, data };

}
