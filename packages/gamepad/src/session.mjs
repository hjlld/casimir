import { createWebFallbackBridge } from './fallback-web.mjs';

function resolveNativeBridge() {

	const g = globalThis.casimir && globalThis.casimir.gamepad;
	return g && g.isNative === true ? g : null;

}

/**
 * Reports whether the current runtime exposes Casimir's native C++ gamepad host bridge.
 * @returns {boolean} True inside Casimir Browser when native gamepad IPC is present.
 */
export function isNativeGamepadSupported() {

	return resolveNativeBridge() !== null;

}

/**
 * Returns native C++ gamepad backend capabilities, or null outside Casimir Browser.
 * @returns {import('../index.d.ts').GamepadHostCapabilities | null} Native capability summary or null.
 */
export function getGamepadCapabilities() {

	const native = resolveNativeBridge();
	return native && typeof native.getCaps === 'function' ? native.getCaps() : null;

}

/**
 * Atomic per-slot device handle forwarding directly to Casimir's native C++ gamepad primitives.
 */
export class GamepadDeviceHandle {

	/**
	 * Binds a lightweight handle to a hardware controller slot index.
	 * @param {import('../index.d.ts').NativeGamepadBridge} bridge - Underlying native or fallback bridge.
	 * @param {number} slotId - Hardware slot index in [0, 7].
	 */
	constructor( bridge, slotId ) {

		this._bridge = bridge;
		this.slotId = slotId;

	}

	/**
	 * Reads the latest unfiltered lock-free hardware snapshot for this controller slot.
	 * @returns {import('../index.d.ts').GamepadSnapshot | null} Snapshot object or null if disconnected/unfocused.
	 */
	readSnapshot() {

		return this._bridge.getSnapshot( this.slotId );

	}

	/**
	 * Copies current axes, triggers, IMU, and button metadata into caller-owned typed arrays with zero GC.
	 * @param {Float32Array} outAxes - Output buffer of at least 6 floats [lx, ly, rx, ry, l2, r2].
	 * @param {Float32Array} outImu - Output buffer of at least 6 floats [gx, gy, gz, ax, ay, az].
	 * @param {Int32Array} outMeta - Output buffer of at least 8 int32 slots.
	 * @returns {boolean} True when the slot is connected and buffers were populated.
	 */
	pollInto( outAxes, outImu, outMeta ) {

		return !! this._bridge.pollInto( this.slotId, outAxes, outImu, outMeta );

	}

	/**
	 * Drains high-frequency (250-1000 Hz) calibrated IMU samples accumulated since the last call.
	 * @param {Float32Array} outPackedStride8 - Caller buffer sized to 8 * maxSamples floats.
	 * @returns {number} Number of IMU samples written into outPackedStride8.
	 */
	drainImuSamples( outPackedStride8 ) {

		return Number( this._bridge.drainImuSamples( this.slotId, outPackedStride8 ) ) || 0;

	}

	/**
	 * Sets independent motor rumble strengths (supports Xbox 4-motor impulse triggers and DualSense dual rumble).
	 * @param {import('../index.d.ts').RumbleLevels} [levels] - Motor strengths in [0, 1].
	 * @returns {boolean} True when the command was accepted by the host.
	 */
	setRumble( levels = {} ) {

		return !! this._bridge.setRumble(
			this.slotId,
			levels.left ?? 0,
			levels.right ?? 0,
			levels.leftTrigger ?? 0,
			levels.rightTrigger ?? 0,
		);

	}

	/**
	 * Configures a Sony DualSense left or right adaptive trigger with structured parameters or raw 11-byte payload.
	 * @param {'left' | 'right'} side - Target trigger side.
	 * @param {import('../index.d.ts').AdaptiveTriggerEffectSpec | Uint8Array} effect - Structured mode or exact 11-byte register block.
	 * @returns {boolean} True when the register update was queued.
	 */
	setAdaptiveTrigger( side, effect ) {

		return !! this._bridge.setAdaptiveTrigger( this.slotId, side, effect );

	}

	/**
	 * Sets the Sony DualSense RGB lightbar color directly.
	 * @param {number} r - Red intensity in [0, 255].
	 * @param {number} g - Green intensity in [0, 255].
	 * @param {number} b - Blue intensity in [0, 255].
	 * @returns {boolean} True when the color command was queued.
	 */
	setLightbar( r, g, b ) {

		return !! this._bridge.setLightbar( this.slotId, r, g, b );

	}

	/**
	 * Sets the 5 Sony DualSense player indicator LEDs and brightness register.
	 * @param {number} bitmask - 5-bit LED bitmask (bits 0..4).
	 * @param {'high' | 'medium' | 'low'} [brightness='high'] - Indicator LED brightness level.
	 * @returns {boolean} True when the indicator command was queued.
	 */
	setPlayerLeds( bitmask, brightness = 'high' ) {

		return !! this._bridge.setPlayerLeds( this.slotId, bitmask, brightness );

	}

	/**
	 * Sets the Sony DualSense microphone mute indicator LED mode.
	 * @param {'off' | 'solid' | 'pulse'} mode - Target mute LED state.
	 * @returns {boolean} True when the mute LED command was queued.
	 */
	setMuteLed( mode ) {

		return !! this._bridge.setMuteLed( this.slotId, mode );

	}

	/**
	 * Sets Sony DualSense internal audio output routing and speaker/headphone/mic gain registers.
	 * @param {import('../index.d.ts').DualSenseAudioRoutingSpec} routing - Routing and gain registers.
	 * @returns {boolean} True when the routing command was queued.
	 */
	setAudioRouting( routing ) {

		return !! this._bridge.setAudioRouting( this.slotId, routing );

	}

	/**
	 * Explicitly opens the demand-driven DualSense audio/VCM haptics stream (USB WASAPI or Bluetooth HID 0x32/0x36).
	 * @param {import('../index.d.ts').AudioStreamOpenOptions} [options] - Stream channels to activate.
	 * @returns {boolean} True when the stream open command was queued.
	 */
	openAudioStream( options = {} ) {

		return !! this._bridge.openAudioStream( this.slotId, options );

	}

	/**
	 * Explicitly closes the DualSense audio/VCM haptics stream and releases the audio device immediately.
	 * @returns {boolean} True when the stream close command was queued.
	 */
	closeAudioStream() {

		return !! this._bridge.closeAudioStream( this.slotId );

	}

	/**
	 * Pushes interleaved 48 kHz stereo Float32 PCM frames directly into the lock-free VCM haptics shared-memory ring.
	 * @param {Float32Array} interleavedStereoFloat32 - Interleaved L/R Float32 samples in [-1, 1].
	 * @returns {number} Number of stereo frames written into the ring buffer.
	 */
	writeHapticsPcm( interleavedStereoFloat32 ) {

		return Number( this._bridge.writeHapticsPcm( this.slotId, interleavedStereoFloat32 ) ) || 0;

	}

	/**
	 * Pushes interleaved 48 kHz stereo Float32 PCM frames directly into the lock-free speaker/headset shared-memory ring.
	 * @param {Float32Array} interleavedStereoFloat32 - Interleaved L/R Float32 samples in [-1, 1].
	 * @returns {number} Number of stereo frames written into the ring buffer.
	 */
	writeSpeakerPcm( interleavedStereoFloat32 ) {

		return Number( this._bridge.writeSpeakerPcm( this.slotId, interleavedStereoFloat32 ) ) || 0;

	}

	/**
	 * Queries current audio/haptics ring occupancy, active transport mode, and transmitted packet count.
	 * @returns {import('../index.d.ts').AudioStreamStatus} Live audio stream status.
	 */
	getAudioStreamStatus() {

		return this._bridge.getAudioStreamStatus( this.slotId );

	}

	/**
	 * Resets motors, adaptive triggers, audio streams, and LEDs for this controller to neutral state.
	 * @returns {boolean} True when the reset command was queued.
	 */
	reset() {

		return !! this._bridge.resetDevice( this.slotId );

	}

}

/**
 * Creates a lightweight, unopinionated gamepad session over Casimir's native C++ host bridge or Web fallback.
 * @param {import('../index.d.ts').GamepadSessionOptions} [options] - Optional injected bridge for testing.
 * @returns {import('../index.d.ts').GamepadSession} Atomic gamepad session handle.
 */
export function createGamepadSession( options = {} ) {

	const native = options.bridge !== undefined ? options.bridge : resolveNativeBridge();
	const bridge = native || createWebFallbackBridge();
	const isNative = bridge.isNative === true;
	const handles = new Map();
	const listeners = new Set();
	let eventHooked = false;

	function ensureEventHook() {

		if ( eventHooked ) return;
		eventHooked = true;
		if ( typeof bridge.onEvent === 'function' ) {

			bridge.onEvent( ( ev ) => {

				for ( const fn of listeners ) fn( ev );

			} );

		}

	}

	return {
		isNative,
		getCapabilities() {

			return bridge.getCaps();

		},
		getLastError() {

			return bridge.getLastError();

		},
		listConnectedSlots() {

			return bridge.getConnectedSlots();

		},
		getDevice( slotId ) {

			if ( ! handles.has( slotId ) ) {

				handles.set( slotId, new GamepadDeviceHandle( bridge, slotId ) );

			}

			return handles.get( slotId );

		},
		onEvent( listener ) {

			if ( typeof listener !== 'function' ) {

				throw new TypeError( 'Gamepad event listener must be a function' );

			}

			ensureEventHook();
			listeners.add( listener );
			return () => {

				listeners.delete( listener );

			};

		},
		resetAll() {

			for ( const slotId of bridge.getConnectedSlots() ) {

				bridge.resetDevice( slotId );

			}

		},
	};

}
