import { GamepadButton, GamepadCapability } from './constants.mjs';

const STANDARD_BUTTON_MAP = [
	GamepadButton.SOUTH,
	GamepadButton.EAST,
	GamepadButton.WEST,
	GamepadButton.NORTH,
	GamepadButton.L1,
	GamepadButton.R1,
	GamepadButton.L2_DIGITAL,
	GamepadButton.R2_DIGITAL,
	GamepadButton.SELECT,
	GamepadButton.START,
	GamepadButton.L3,
	GamepadButton.R3,
	GamepadButton.DPAD_UP,
	GamepadButton.DPAD_DOWN,
	GamepadButton.DPAD_LEFT,
	GamepadButton.DPAD_RIGHT,
	GamepadButton.GUIDE,
];

function readWebGamepads() {

	const nav = globalThis.navigator;
	if ( ! nav || typeof nav.getGamepads !== 'function' ) return [];
	try {

		return Array.from( nav.getGamepads() || [] );

	} catch {

		return [];

	}

}

/**
 * Creates a safe fallback bridge backed by standard navigator.getGamepads() outside Casimir Browser.
 * @returns {import('../index.d.ts').NativeGamepadBridge} Fallback bridge exposing standard controls and basic rumble.
 */
export function createWebFallbackBridge() {

	return {
		isNative: false,
		maxSlots: 8,
		getCaps() {

			return {
				structSize: 0,
				abiVersion: 1,
				maxSlots: 8,
				audioSampleRateHz: 48000,
				audioRingFrames: 0,
				imuRingCapacity: 0,
				backends: {
					dualsenseHid: false,
					dualsenseWasapi: false,
					dualsenseBtAudio: false,
					windowsGamingInput: false,
					xinput: false,
				},
			};

		},
		getLastError() {

			return { seq: 0, message: '' };

		},
		getConnectedSlots() {

			const pads = readWebGamepads();
			const slots = [];
			for ( let i = 0; i < pads.length && i < 8; i ++ ) {

				if ( pads[ i ] && pads[ i ].connected ) slots.push( i );

			}

			return slots;

		},
		getSnapshot( slotId ) {

			const pads = readWebGamepads();
			const pad = pads[ slotId ];
			if ( ! pad || ! pad.connected ) return null;

			let buttonsMask = 0;
			for ( let i = 0; i < STANDARD_BUTTON_MAP.length && i < pad.buttons.length; i ++ ) {

				if ( pad.buttons[ i ] && pad.buttons[ i ].pressed ) {

					buttonsMask |= STANDARD_BUTTON_MAP[ i ];

				}

			}

			const l2 = pad.buttons[ 6 ] ? Number( pad.buttons[ 6 ].value ) || 0 : 0;
			const r2 = pad.buttons[ 7 ] ? Number( pad.buttons[ 7 ].value ) || 0 : 0;
			const ax = [
				Number( pad.axes[ 0 ] ) || 0,
				Number( pad.axes[ 1 ] ) || 0,
				Number( pad.axes[ 2 ] ) || 0,
				Number( pad.axes[ 3 ] ) || 0,
			];
			return {
				slotId,
				connected: true,
				vendorId: 0,
				productId: 0,
				type: 'unknown',
				transport: 'unknown',
				name: String( pad.id || 'Web Gamepad' ),
				capabilityMask: pad.vibrationActuator ? GamepadCapability.RUMBLE : 0,
				packetSeq: Math.floor( Number( pad.timestamp ) || 0 ),
				timestampUs: Math.floor( ( Number( pad.timestamp ) || 0 ) * 1000 ),
				pollHz: 60,
				buttonsMask: buttonsMask >>> 0,
				rawButtonsLow: buttonsMask >>> 0,
				rawButtonsHigh: 0,
				axes: ax,
				rawAxes: ax.map( ( v ) => Math.round( v * 32767 ) ),
				triggers: [ l2, r2 ],
				rawTriggers: [ Math.round( l2 * 65535 ), Math.round( r2 * 65535 ) ],
				touchCount: 0,
				touchpad: [
					{ active: false, trackingId: 0, x: 0, y: 0 },
					{ active: false, trackingId: 0, x: 0, y: 0 },
				],
				imu: {
					gyro: [ 0, 0, 0 ],
					accel: [ 0, 0, 0 ],
					sensorTimestampUs: 0,
					calibrated: false,
				},
				triggerFeedback: [
					{ active: false, effectType: 0, forceLevel: 0, rawStatus: 0 },
					{ active: false, effectType: 0, forceLevel: 0, rawStatus: 0 },
				],
				batteryPercent: - 1,
				chargingState: 'unknown',
				headphonesPlugged: false,
				micPlugged: false,
				micMuted: false,
				audioStreamMode: 'none',
				hapticsQueuedFrames: 0,
				speakerQueuedFrames: 0,
				audioPacketsSent: 0,
			};

		},
		pollInto( slotId, outAxes, outImu, outMeta ) {

			const snap = this.getSnapshot( slotId );
			if ( ! snap ) return false;
			if ( outAxes && outAxes.length >= 6 ) {

				outAxes[ 0 ] = snap.axes[ 0 ];
				outAxes[ 1 ] = snap.axes[ 1 ];
				outAxes[ 2 ] = snap.axes[ 2 ];
				outAxes[ 3 ] = snap.axes[ 3 ];
				outAxes[ 4 ] = snap.triggers[ 0 ];
				outAxes[ 5 ] = snap.triggers[ 1 ];

			}

			if ( outImu && outImu.length >= 6 ) outImu.fill( 0, 0, 6 );
			if ( outMeta && outMeta.length >= 8 ) {

				outMeta[ 0 ] = snap.buttonsMask | 0;
				outMeta[ 1 ] = snap.packetSeq | 0;
				outMeta[ 2 ] = 0;
				outMeta[ 3 ] = - 1;
				outMeta[ 4 ] = - 1;
				outMeta[ 5 ] = - 1;
				outMeta[ 6 ] = 0;
				outMeta[ 7 ] = 0;

			}

			return true;

		},
		drainImuSamples() {

			return 0;

		},
		setRumble( slotId, leftMotor, rightMotor ) {

			const pad = readWebGamepads()[ slotId ];
			const actuator = pad && pad.vibrationActuator;
			if ( ! actuator || typeof actuator.playEffect !== 'function' ) return false;
			try {

				actuator.playEffect( 'dual-rumble', {
					duration: 250,
					strongMagnitude: Math.max( 0, Math.min( 1, leftMotor ) ),
					weakMagnitude: Math.max( 0, Math.min( 1, rightMotor ) ),
				} );
				return true;

			} catch {

				return false;

			}

		},
		setAdaptiveTrigger() {

			return false;

		},
		setLightbar() {

			return false;

		},
		setPlayerLeds() {

			return false;

		},
		setMuteLed() {

			return false;

		},
		setAudioRouting() {

			return false;

		},
		openAudioStream() {

			return false;

		},
		closeAudioStream() {

			return false;

		},
		writeHapticsPcm() {

			return 0;

		},
		writeSpeakerPcm() {

			return 0;

		},
		getAudioStreamStatus() {

			return {
				mode: 'none',
				sampleRateHz: 48000,
				ringCapacityFrames: 0,
				hapticsQueuedFrames: 0,
				speakerQueuedFrames: 0,
				packetsSent: 0,
			};

		},
		resetDevice( slotId ) {

			return this.setRumble( slotId, 0, 0, 0, 0 );

		},
		onEvent() {

			return false;

		},
	};

}
