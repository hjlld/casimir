import assert from 'node:assert/strict';
import test from 'node:test';
import {
	AdaptiveTriggerMode,
	AudioOutputRoute,
	GamepadButton,
	GamepadCapability,
	MuteLedMode,
	PlayerLedBrightness,
	applyAxialDeadzone,
	applyRadialDeadzone,
	applyResponseCurve,
	createGamepadSession,
	createImuTracker,
	diffButtons,
	encodeAdaptiveTriggerBytes,
	extractAudioBufferPcm,
	generateChirpPcm,
	generateTonePcm,
	getGamepadCapabilities,
	isNativeGamepadSupported,
} from '../packages/gamepad/index.mjs';

test( 'opt-in math helpers preserve raw snapshots and compute deadzone, curve, and edges', () => {

	assert.deepEqual( applyRadialDeadzone( 0.03, 0.04, 0.08, 0.98 ), { x: 0, y: 0, magnitude: 0 } );
	const edge = applyRadialDeadzone( 1, 0, 0.1, 0.9 );
	assert.equal( edge.x, 1 );
	assert.equal( edge.y, 0 );
	assert.equal( edge.magnitude, 1 );

	assert.equal( applyAxialDeadzone( 0.04, 0.05 ), 0 );
	assert.ok( applyAxialDeadzone( - 0.5, 0.1, 0.9 ) < 0 );
	assert.equal( applyResponseCurve( - 0.5, 2 ), - 0.25 );

	const diff = diffButtons( GamepadButton.SOUTH | GamepadButton.L1, GamepadButton.SOUTH | GamepadButton.R1 );
	assert.equal( diff.pressed, GamepadButton.R1 );
	assert.equal( diff.released, GamepadButton.L1 );
	assert.equal( diff.held, GamepadButton.SOUTH | GamepadButton.R1 );

} );

test( 'encodeAdaptiveTriggerBytes encodes all DualSense hardware modes and raw 11-byte passthrough', () => {

	assert.equal( encodeAdaptiveTriggerBytes( { mode: AdaptiveTriggerMode.OFF } )[ 0 ], 0x05 );
	const fb = encodeAdaptiveTriggerBytes( {
		mode: AdaptiveTriggerMode.FEEDBACK,
		startPosition: 0.3,
		strength: 0.8,
	} );
	assert.equal( fb[ 0 ], 0x21 );
	assert.ok( ( fb[ 1 ] | ( fb[ 2 ] << 8 ) ) !== 0 );

	const wp = encodeAdaptiveTriggerBytes( {
		mode: AdaptiveTriggerMode.WEAPON,
		startPosition: 0.25,
		endPosition: 0.7,
		strength: 1,
	} );
	assert.equal( wp[ 0 ], 0x25 );
	assert.equal( wp[ 3 ], 7 );

	const vib = encodeAdaptiveTriggerBytes( {
		mode: AdaptiveTriggerMode.VIBRATION,
		startPosition: 0.1,
		strength: 0.6,
		frequencyHz: 48,
	} );
	assert.equal( vib[ 0 ], 0x26 );
	assert.equal( vib[ 9 ], 48 );

	const raw = new Uint8Array( [ 0x21, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 ] );
	assert.deepEqual( encodeAdaptiveTriggerBytes( raw ), raw );

} );

test( 'createImuTracker integrates high-rate IMU batches and supports recentering', () => {

	const tracker = createImuTracker( { beta: 0.05 } );
	const packed = new Float32Array( 8 * 4 );
	for ( let i = 0; i < 4; i ++ ) {

		packed[ i * 8 + 0 ] = i * 4000;
		packed[ i * 8 + 1 ] = 0;
		packed[ i * 8 + 2 ] = 1.5;
		packed[ i * 8 + 3 ] = 0;
		packed[ i * 8 + 4 ] = 0;
		packed[ i * 8 + 5 ] = 9.81;
		packed[ i * 8 + 6 ] = 0;
		packed[ i * 8 + 7 ] = i + 1;

	}

	tracker.updateFromBatch( packed, 4 );
	const q1 = tracker.getQuaternion();
	const norm = Math.hypot( q1[ 0 ], q1[ 1 ], q1[ 2 ], q1[ 3 ] );
	assert.ok( Math.abs( norm - 1 ) < 1e-4 );
	assert.ok( Math.abs( q1[ 1 ] ) > 0.005 );

	tracker.recenter();
	const qRecentered = tracker.getQuaternion();
	assert.ok( Math.abs( qRecentered[ 3 ] - 1 ) < 1e-4 );

} );

test( 'PCM utilities generate stereo 48 kHz Float32 buffers and resample AudioBufferLike inputs', () => {

	const tone = generateTonePcm( { frequencyHz: 180, durationMs: 50, waveform: 'sine', sampleRateHz: 48000 } );
	assert.equal( tone.length, 4800 );

	const chirp = generateChirpPcm( { startFreqHz: 240, endFreqHz: 50, durationMs: 40, sampleRateHz: 48000 } );
	assert.equal( chirp.length, 3840 );

	const src = new Float32Array( 2400 ).fill( 0.5 );
	const resampled = extractAudioBufferPcm( {
		numberOfChannels: 1,
		length: 2400,
		sampleRate: 24000,
		getChannelData() {

			return src;

		},
	}, 48000 );
	assert.equal( resampled.length, 9600 );
	assert.ok( Math.abs( resampled[ 100 ] - 0.5 ) < 1e-5 );

} );

test( 'createGamepadSession forwards atomic calls to native bridge and falls back cleanly outside Casimir', () => {

	assert.equal( isNativeGamepadSupported(), false );
	assert.equal( getGamepadCapabilities(), null );

	const calls = [];
	let pushedEvent = null;
	const mockBridge = {
		isNative: true,
		maxSlots: 8,
		getCaps: () => ( {
			structSize: 16,
			abiVersion: 1,
			maxSlots: 8,
			audioSampleRateHz: 48000,
			audioRingFrames: 4096,
			imuRingCapacity: 64,
			backends: {
				dualsenseHid: true,
				dualsenseWasapi: true,
				dualsenseBtAudio: true,
				windowsGamingInput: true,
				xinput: true,
			},
		} ),
		getLastError: () => ( { seq: 0, message: '' } ),
		getConnectedSlots: () => [ 0 ],
		getSnapshot: ( slotId ) => ( {
			slotId,
			connected: true,
			vendorId: 0x054c,
			productId: 0x0ce6,
			type: 'dualsense',
			transport: 'bluetooth',
			name: 'Sony DualSense',
			capabilityMask: GamepadCapability.ADAPTIVE_TRIGGERS | GamepadCapability.AUDIO_HAPTICS_BT,
			packetSeq: 12,
			timestampUs: 1000,
			pollHz: 250,
			buttonsMask: GamepadButton.SOUTH,
			rawButtonsLow: 0,
			rawButtonsHigh: 0,
			axes: [ 0.25, - 0.5, 0, 0 ],
			rawAxes: [ 8192, - 16384, 0, 0 ],
			triggers: [ 0.2, 0.9 ],
			rawTriggers: [ 51, 230 ],
			touchCount: 0,
			touchpad: [
				{ active: false, trackingId: 0, x: 0, y: 0 },
				{ active: false, trackingId: 0, x: 0, y: 0 },
			],
			imu: { gyro: [ 0, 0, 0 ], accel: [ 0, 9.81, 0 ], sensorTimestampUs: 10, calibrated: true },
			triggerFeedback: [
				{ active: false, effectType: 0, forceLevel: 0, rawStatus: 0 },
				{ active: true, effectType: 2, forceLevel: 5, rawStatus: 0x25 },
			],
			batteryPercent: 85,
			chargingState: 'discharging',
			headphonesPlugged: false,
			micPlugged: false,
			micMuted: false,
			audioStreamMode: 'bt_hid_0x32',
			hapticsQueuedFrames: 512,
			speakerQueuedFrames: 0,
			audioPacketsSent: 7,
		} ),
		pollInto: () => true,
		drainImuSamples: () => 2,
		setRumble: ( ...args ) => {

			calls.push( [ 'setRumble', ...args ] );
			return true;

		},
		setAdaptiveTrigger: ( ...args ) => {

			calls.push( [ 'setAdaptiveTrigger', ...args ] );
			return true;

		},
		setLightbar: ( ...args ) => {

			calls.push( [ 'setLightbar', ...args ] );
			return true;

		},
		setPlayerLeds: ( ...args ) => {

			calls.push( [ 'setPlayerLeds', ...args ] );
			return true;

		},
		setMuteLed: ( ...args ) => {

			calls.push( [ 'setMuteLed', ...args ] );
			return true;

		},
		setAudioRouting: ( ...args ) => {

			calls.push( [ 'setAudioRouting', ...args ] );
			return true;

		},
		openAudioStream: ( ...args ) => {

			calls.push( [ 'openAudioStream', ...args ] );
			return true;

		},
		closeAudioStream: ( ...args ) => {

			calls.push( [ 'closeAudioStream', ...args ] );
			return true;

		},
		writeHapticsPcm: ( slotId, buf ) => buf.length / 2,
		writeSpeakerPcm: ( slotId, buf ) => buf.length / 2,
		getAudioStreamStatus: () => ( {
			mode: 'bt_hid_0x32',
			sampleRateHz: 48000,
			ringCapacityFrames: 4096,
			hapticsQueuedFrames: 512,
			speakerQueuedFrames: 0,
			packetsSent: 7,
		} ),
		resetDevice: ( slotId ) => {

			calls.push( [ 'resetDevice', slotId ] );
			return true;

		},
		onEvent: ( fn ) => {

			pushedEvent = fn;
			return true;

		},
	};

	const session = createGamepadSession( { bridge: mockBridge } );
	assert.equal( session.isNative, true );
	assert.deepEqual( session.listConnectedSlots(), [ 0 ] );

	const pad = session.getDevice( 0 );
	assert.equal( pad.readSnapshot().transport, 'bluetooth' );
	assert.equal( pad.setRumble( { left: 0.5, right: 0.2, leftTrigger: 0.8, rightTrigger: 0.6 } ), true );
	assert.equal( pad.setAdaptiveTrigger( 'right', { mode: AdaptiveTriggerMode.WEAPON, strength: 1 } ), true );
	assert.equal( pad.setLightbar( 10, 200, 255 ), true );
	assert.equal( pad.setPlayerLeds( 0b00100, PlayerLedBrightness.HIGH ), true );
	assert.equal( pad.setMuteLed( MuteLedMode.PULSE ), true );
	assert.equal( pad.setAudioRouting( { outputRoute: AudioOutputRoute.SPEAKER, speakerVolume: 100 } ), true );
	assert.equal( pad.openAudioStream( { haptics: true, speaker: true } ), true );
	assert.equal( pad.writeHapticsPcm( new Float32Array( 128 ) ), 64 );
	assert.equal( pad.writeSpeakerPcm( new Float32Array( 128 ) ), 64 );
	assert.equal( pad.getAudioStreamStatus().mode, 'bt_hid_0x32' );
	assert.equal( pad.closeAudioStream(), true );

	const events = [];
	const unsub = session.onEvent( ( ev ) => events.push( ev ) );
	pushedEvent( { type: 'connected', slotId: 0 } );
	assert.equal( events.length, 1 );
	unsub();

	session.resetAll();
	assert.equal( calls.at( - 1 )[ 0 ], 'resetDevice' );

	// Standard browser fallback works safely with zero errors.
	const fallback = createGamepadSession( { bridge: null } );
	assert.equal( fallback.isNative, false );
	assert.deepEqual( fallback.listConnectedSlots(), [] );
	assert.equal( fallback.getDevice( 0 ).readSnapshot(), null );

} );
