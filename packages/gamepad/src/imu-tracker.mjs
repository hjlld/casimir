/**
 * Opt-in 6-axis Madgwick AHRS orientation integrator consuming high-rate IMU batches from drainImuSamples().
 * Gives full control over filter gain, gravity correction, zero-rate bias, and recentering.
 * @param {import('../index.d.ts').ImuTrackerOptions} [options] - Filter tuning options.
 * @returns {import('../index.d.ts').ImuTracker} Stateful orientation tracker producing unit quaternions [x, y, z, w].
 */
export function createImuTracker( options = {} ) {

	const beta = typeof options.beta === 'number' && options.beta >= 0 ? options.beta : 0.08;
	const defaultDtSec = typeof options.defaultDtSec === 'number' && options.defaultDtSec > 0
		? options.defaultDtSec
		: 1 / 250;

	let qw = 1;
	let qx = 0;
	let qy = 0;
	let qz = 0;
	let refW = 1;
	let refX = 0;
	let refY = 0;
	let refZ = 0;
	let lastTimestampUs = - 1;
	let biasX = 0;
	let biasY = 0;
	let biasZ = 0;

	/**
	 * Integrates one calibrated gyro + accelerometer sample.
	 * @param {number} gx - Gyroscope X angular velocity in rad/s.
	 * @param {number} gy - Gyroscope Y angular velocity in rad/s.
	 * @param {number} gz - Gyroscope Z angular velocity in rad/s.
	 * @param {number} ax - Accelerometer X acceleration in m/s^2.
	 * @param {number} ay - Accelerometer Y acceleration in m/s^2.
	 * @param {number} az - Accelerometer Z acceleration in m/s^2.
	 * @param {number} dtSec - Time step in seconds.
	 */
	function stepSample( gx, gy, gz, ax, ay, az, dtSec ) {

		const dt = dtSec > 0 && dtSec < 0.25 ? dtSec : defaultDtSec;
		const rx = gx - biasX;
		const ry = gy - biasY;
		const rz = gz - biasZ;

		let qDotW = 0.5 * ( - qx * rx - qy * ry - qz * rz );
		let qDotX = 0.5 * ( qw * rx + qy * rz - qz * ry );
		let qDotY = 0.5 * ( qw * ry - qx * rz + qz * rx );
		let qDotZ = 0.5 * ( qw * rz + qx * ry - qy * rx );

		const aNorm = Math.hypot( ax, ay, az );
		if ( beta > 0 && aNorm > 1e-3 ) {

			// DualSense stationary rest gravity points along +Y (right-handed Y-up convention).
			const nax = ax / aNorm;
			const nay = ay / aNorm;
			const naz = az / aNorm;

			const f1 = 2 * ( qx * qy + qw * qz ) - nax;
			const f2 = 2 * ( 0.5 - qx * qx - qz * qz ) - nay;
			const f3 = 2 * ( qy * qz - qw * qx ) - naz;

			let sw = 2 * qz * f1 - 2 * qx * f3;
			let sx = 2 * qy * f1 - 4 * qx * f2 - 2 * qw * f3;
			let sy = 2 * qx * f1 + 2 * qz * f3;
			let sz = 2 * qw * f1 - 4 * qz * f2 + 2 * qy * f3;
			const sNorm = Math.hypot( sw, sx, sy, sz );
			if ( sNorm > 1e-6 ) {

				sw /= sNorm;
				sx /= sNorm;
				sy /= sNorm;
				sz /= sNorm;
				qDotW -= beta * sw;
				qDotX -= beta * sx;
				qDotY -= beta * sy;
				qDotZ -= beta * sz;

			}

		}

		qw += qDotW * dt;
		qx += qDotX * dt;
		qy += qDotY * dt;
		qz += qDotZ * dt;
		const qNorm = Math.hypot( qw, qx, qy, qz ) || 1;
		qw /= qNorm;
		qx /= qNorm;
		qy /= qNorm;
		qz /= qNorm;

	}

	return {
		updateSample: stepSample,
		updateFromBatch( packedFloat32, sampleCount ) {

			const count = Math.max( 0, Math.min( sampleCount, Math.floor( packedFloat32.length / 8 ) ) );
			for ( let i = 0; i < count; i ++ ) {

				const base = i * 8;
				const tsUs = packedFloat32[ base ];
				let dt = defaultDtSec;
				if ( lastTimestampUs >= 0 ) {

					const deltaUs = ( tsUs - lastTimestampUs + 0x1000000 ) % 0x1000000;
					if ( deltaUs > 0 && deltaUs < 250000 ) dt = deltaUs * 1e-6;

				}

				lastTimestampUs = tsUs;
				stepSample(
					packedFloat32[ base + 1 ],
					packedFloat32[ base + 2 ],
					packedFloat32[ base + 3 ],
					packedFloat32[ base + 4 ],
					packedFloat32[ base + 5 ],
					packedFloat32[ base + 6 ],
					dt,
				);

			}

		},
		setGyroBias( bx, by, bz ) {

			biasX = Number.isFinite( bx ) ? bx : 0;
			biasY = Number.isFinite( by ) ? by : 0;
			biasZ = Number.isFinite( bz ) ? bz : 0;

		},
		recenter() {

			// Store conjugate of current quaternion as reference frame.
			refW = qw;
			refX = - qx;
			refY = - qy;
			refZ = - qz;

		},
		reset() {

			qw = 1;
			qx = 0;
			qy = 0;
			qz = 0;
			refW = 1;
			refX = 0;
			refY = 0;
			refZ = 0;
			lastTimestampUs = - 1;

		},
		getQuaternion() {

			// Relative quaternion = ref * q (returned as [x, y, z, w] for Three.js / Jolt).
			const rw = refW * qw - refX * qx - refY * qy - refZ * qz;
			const rx = refW * qx + refX * qw + refY * qz - refZ * qy;
			const ry = refW * qy - refX * qz + refY * qw + refZ * qx;
			const rz = refW * qz + refX * qy - refY * qx + refZ * qw;
			return [ rx, ry, rz, rw ];

		},
	};

}
