if ( typeof globalThis !== 'undefined' ) globalThis.__casimirOpenSdkActive = true;

export {
	AdaptiveTriggerMode,
	AudioOutputRoute,
	GamepadButton,
	GamepadCapability,
	MuteLedMode,
	PlayerLedBrightness,
} from './src/constants.mjs';

export {
	applyAxialDeadzone,
	applyRadialDeadzone,
	applyResponseCurve,
	diffButtons,
} from './src/math-utils.mjs';

export { createImuTracker } from './src/imu-tracker.mjs';

export {
	encodeAdaptiveTriggerBytes,
	extractAudioBufferPcm,
	generateChirpPcm,
	generateTonePcm,
} from './src/pcm-utils.mjs';

export {
	GamepadDeviceHandle,
	createGamepadSession,
	getGamepadCapabilities,
	isNativeGamepadSupported,
} from './src/session.mjs';
