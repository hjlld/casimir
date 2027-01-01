/**
 * Unified hardware button bitmask flags reported in snapshot.buttonsMask.
 * @type {typeof import('../index.d.ts').GamepadButton}
 */
export const GamepadButton = Object.freeze( {
	SOUTH: 1 << 0,
	EAST: 1 << 1,
	WEST: 1 << 2,
	NORTH: 1 << 3,
	L1: 1 << 4,
	R1: 1 << 5,
	L2_DIGITAL: 1 << 6,
	R2_DIGITAL: 1 << 7,
	SELECT: 1 << 8,
	START: 1 << 9,
	L3: 1 << 10,
	R3: 1 << 11,
	DPAD_UP: 1 << 12,
	DPAD_DOWN: 1 << 13,
	DPAD_LEFT: 1 << 14,
	DPAD_RIGHT: 1 << 15,
	GUIDE: 1 << 16,
	TOUCHPAD_CLICK: 1 << 17,
	MUTE: 1 << 18,
	SHARE: 1 << 19,
	FN_LEFT: 1 << 20,
	FN_RIGHT: 1 << 21,
	PADDLE_LEFT: 1 << 22,
	PADDLE_RIGHT: 1 << 23,
	PADDLE_LEFT_2: 1 << 24,
	PADDLE_RIGHT_2: 1 << 25,
} );

/**
 * Hardware capability bitmask flags reported in snapshot.capabilityMask.
 * @type {typeof import('../index.d.ts').GamepadCapability}
 */
export const GamepadCapability = Object.freeze( {
	RUMBLE: 1 << 0,
	IMPULSE_TRIGGERS: 1 << 1,
	ADAPTIVE_TRIGGERS: 1 << 2,
	IMU: 1 << 3,
	TOUCHPAD: 1 << 4,
	LIGHTBAR: 1 << 5,
	PLAYER_LEDS: 1 << 6,
	MUTE_LED: 1 << 7,
	AUDIO_HAPTICS_USB: 1 << 8,
	AUDIO_HAPTICS_BT: 1 << 9,
	SPEAKER_USB: 1 << 10,
	SPEAKER_BT: 1 << 11,
	BACK_PADDLES: 1 << 12,
	SHARE_BUTTON: 1 << 13,
	BATTERY: 1 << 14,
} );

/**
 * Sony DualSense hardware adaptive trigger effect mode names.
 * @type {typeof import('../index.d.ts').AdaptiveTriggerMode}
 */
export const AdaptiveTriggerMode = Object.freeze( {
	OFF: 'off',
	FEEDBACK: 'feedback',
	WEAPON: 'weapon',
	VIBRATION: 'vibration',
	SLOPE_FEEDBACK: 'slope_feedback',
	MULTI_POSITION_FEEDBACK: 'multi_position_feedback',
	MULTI_POSITION_VIBRATION: 'multi_position_vibration',
	RAW: 'raw',
} );

/**
 * Sony DualSense microphone mute LED states.
 * @type {typeof import('../index.d.ts').MuteLedMode}
 */
export const MuteLedMode = Object.freeze( {
	OFF: 'off',
	SOLID: 'solid',
	PULSE: 'pulse',
} );

/**
 * Sony DualSense player indicator LED brightness levels.
 * @type {typeof import('../index.d.ts').PlayerLedBrightness}
 */
export const PlayerLedBrightness = Object.freeze( {
	HIGH: 'high',
	MEDIUM: 'medium',
	LOW: 'low',
} );

/**
 * Sony DualSense internal audio output routing destinations.
 * @type {typeof import('../index.d.ts').AudioOutputRoute}
 */
export const AudioOutputRoute = Object.freeze( {
	HEADPHONES: 'headphones',
	SPEAKER: 'speaker',
	BOTH: 'both',
} );
