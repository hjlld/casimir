/** Hardware controller classification reported by the native host. */
export type GamepadDeviceType =
  | 'unknown'
  | 'dualsense'
  | 'dualsense_edge'
  | 'xbox_one'
  | 'xbox_series'
  | 'xbox_elite'
  | 'xbox_360';

/** Physical transport link connecting a controller to Windows. */
export type GamepadTransportType =
  | 'unknown'
  | 'usb'
  | 'bluetooth'
  | 'wireless_dongle';

/** Battery charging classification reported by controller firmware. */
export type GamepadChargingState =
  | 'unknown'
  | 'discharging'
  | 'charging'
  | 'full'
  | 'wired';

/** Active DualSense audio/VCM haptics transport pipeline. */
export type GamepadAudioStreamMode =
  | 'none'
  | 'usb_wasapi'
  | 'bt_hid_0x32'
  | 'bt_hid_opus';

/** DualSense trigger side identifier. */
export type TriggerSide = 'left' | 'right';

/** DualSense adaptive trigger effect mode name. */
export type AdaptiveTriggerModeName =
  | 'off'
  | 'feedback'
  | 'weapon'
  | 'vibration'
  | 'slope_feedback'
  | 'multi_position_feedback'
  | 'multi_position_vibration'
  | 'raw';

/** DualSense microphone mute indicator LED state. */
export type MuteLedModeName = 'off' | 'solid' | 'pulse';

/** DualSense player indicator LED brightness tier. */
export type PlayerLedBrightnessName = 'high' | 'medium' | 'low';

/** DualSense internal audio output routing mode. */
export type AudioOutputRouteName = 'headphones' | 'speaker' | 'both';

/** Procedural PCM waveform shape supported by generateTonePcm(). */
export type PcmWaveform = 'sine' | 'triangle' | 'square' | 'noise';

/** Unified hardware button bitmask constants for snapshot.buttonsMask. */
export const GamepadButton: Readonly<{
  /** Cross (PlayStation) or A (Xbox) face button bit. */
  SOUTH: number;
  /** Circle (PlayStation) or B (Xbox) face button bit. */
  EAST: number;
  /** Square (PlayStation) or X (Xbox) face button bit. */
  WEST: number;
  /** Triangle (PlayStation) or Y (Xbox) face button bit. */
  NORTH: number;
  /** Left bumper (L1 / LB) button bit. */
  L1: number;
  /** Right bumper (R1 / RB) button bit. */
  R1: number;
  /** Left trigger digital press threshold bit. */
  L2_DIGITAL: number;
  /** Right trigger digital press threshold bit. */
  R2_DIGITAL: number;
  /** Create (DualSense) or View/Back (Xbox) button bit. */
  SELECT: number;
  /** Options (DualSense) or Menu/Start (Xbox) button bit. */
  START: number;
  /** Left analog stick click (L3 / LS) button bit. */
  L3: number;
  /** Right analog stick click (R3 / RS) button bit. */
  R3: number;
  /** Directional pad up button bit. */
  DPAD_UP: number;
  /** Directional pad down button bit. */
  DPAD_DOWN: number;
  /** Directional pad left button bit. */
  DPAD_LEFT: number;
  /** Directional pad right button bit. */
  DPAD_RIGHT: number;
  /** PlayStation or Xbox Guide home button bit. */
  GUIDE: number;
  /** DualSense physical touchpad click button bit. */
  TOUCHPAD_CLICK: number;
  /** DualSense microphone mute button bit. */
  MUTE: number;
  /** Xbox Series Share capture button bit. */
  SHARE: number;
  /** DualSense Edge left function button bit. */
  FN_LEFT: number;
  /** DualSense Edge right function button bit. */
  FN_RIGHT: number;
  /** DualSense Edge left back paddle or Xbox Elite Paddle 1 bit. */
  PADDLE_LEFT: number;
  /** DualSense Edge right back paddle or Xbox Elite Paddle 2 bit. */
  PADDLE_RIGHT: number;
  /** Xbox Elite Paddle 3 button bit. */
  PADDLE_LEFT_2: number;
  /** Xbox Elite Paddle 4 button bit. */
  PADDLE_RIGHT_2: number;
}>;

/** Hardware capability bitmask constants for snapshot.capabilityMask. */
export const GamepadCapability: Readonly<{
  /** Dual-motor grip rumble support bit. */
  RUMBLE: number;
  /** Xbox One/Series independent left/right impulse trigger motor support bit. */
  IMPULSE_TRIGGERS: number;
  /** DualSense L2/R2 motorized adaptive trigger support bit. */
  ADAPTIVE_TRIGGERS: number;
  /** 6-axis gyroscope and accelerometer IMU support bit. */
  IMU: number;
  /** DualSense 2-point capacitive touchpad support bit. */
  TOUCHPAD: number;
  /** DualSense RGB lightbar support bit. */
  LIGHTBAR: number;
  /** DualSense 5-LED player indicator support bit. */
  PLAYER_LEDS: number;
  /** DualSense microphone mute indicator LED support bit. */
  MUTE_LED: number;
  /** DualSense USB 4-channel WASAPI VCM HD haptics support bit. */
  AUDIO_HAPTICS_USB: number;
  /** DualSense Bluetooth HID 0x32/0x36 VCM HD haptics support bit. */
  AUDIO_HAPTICS_BT: number;
  /** DualSense USB WASAPI speaker/headset playback support bit. */
  SPEAKER_USB: number;
  /** DualSense Bluetooth HID Opus speaker/headset playback support bit. */
  SPEAKER_BT: number;
  /** Back paddles or Edge function button support bit. */
  BACK_PADDLES: number;
  /** Dedicated Xbox Series Share button support bit. */
  SHARE_BUTTON: number;
  /** Battery level and charging status reporting support bit. */
  BATTERY: number;
}>;

/** Named DualSense adaptive trigger effect mode strings. */
export const AdaptiveTriggerMode: Readonly<{
  /** Releases trigger motor resistance completely. */
  OFF: 'off';
  /** Constant resistance starting at a given travel position. */
  FEEDBACK: 'feedback';
  /** Crisp mechanical break-point resistance between start and end positions. */
  WEAPON: 'weapon';
  /** Sinusoidal trigger vibration at a target frequency and amplitude. */
  VIBRATION: 'vibration';
  /** Linearly ramping resistance across a travel range. */
  SLOPE_FEEDBACK: 'slope_feedback';
  /** Independent 10-zone resistance strengths along trigger travel. */
  MULTI_POSITION_FEEDBACK: 'multi_position_feedback';
  /** Independent 10-zone vibration amplitudes at a shared frequency. */
  MULTI_POSITION_VIBRATION: 'multi_position_vibration';
  /** Direct 11-byte raw DualSense hardware trigger block passthrough. */
  RAW: 'raw';
}>;

/** Named DualSense microphone mute LED states. */
export const MuteLedMode: Readonly<{
  /** Turns the mute LED off. */
  OFF: 'off';
  /** Lights the mute LED steadily amber. */
  SOLID: 'solid';
  /** Pulses the mute LED smoothly. */
  PULSE: 'pulse';
}>;

/** Named DualSense player indicator brightness presets. */
export const PlayerLedBrightness: Readonly<{
  /** Maximum indicator LED brightness. */
  HIGH: 'high';
  /** Medium indicator LED brightness. */
  MEDIUM: 'medium';
  /** Dim indicator LED brightness. */
  LOW: 'low';
}>;

/** Named DualSense audio output routing targets. */
export const AudioOutputRoute: Readonly<{
  /** Routes audio strictly to the 3.5mm headset jack. */
  HEADPHONES: 'headphones';
  /** Routes audio strictly to the built-in DualSense speaker. */
  SPEAKER: 'speaker';
  /** Routes audio to both the 3.5mm headset jack and built-in speaker. */
  BOTH: 'both';
}>;

/** Single capacitive finger contact on a DualSense touchpad (1920x1080 space). */
export interface TouchpadPoint {
  /** Whether a finger is currently contacting the surface. */
  readonly active: boolean;
  /** Monotonic hardware contact tracking identifier (0..127). */
  readonly trackingId: number;
  /** Horizontal pixel coordinate in [0, 1919]. */
  readonly x: number;
  /** Vertical pixel coordinate in [0, 1079]. */
  readonly y: number;
}

/** Calibrated 6-axis inertial sensor snapshot reported by DualSense hardware. */
export interface ImuSnapshot {
  /** Angular velocity [pitchX, yawY, rollZ] in radians per second. */
  readonly gyro: readonly [number, number, number];
  /** Linear acceleration [x, y, z] in meters per second squared. */
  readonly accel: readonly [number, number, number];
  /** Hardware sensor clock timestamp in microseconds. */
  readonly sensorTimestampUs: number;
  /** Whether Feature Report 0x05 factory calibration was applied. */
  readonly calibrated: boolean;
}

/** Real-time motor resistance readback reported by DualSense adaptive triggers. */
export interface TriggerFeedbackStatus {
  /** Whether the trigger motor is currently exerting resistance. */
  readonly active: boolean;
  /** Active firmware effect classification nibble. */
  readonly effectType: number;
  /** Real-time resistance level nibble reported by firmware (0..15). */
  readonly forceLevel: number;
  /** Unparsed firmware trigger status byte. */
  readonly rawStatus: number;
}

/** Complete unfiltered lock-free hardware state snapshot for one controller slot. */
export interface GamepadSnapshot {
  /** Hardware slot index in [0, 7]. */
  readonly slotId: number;
  /** Whether a physical controller currently occupies this slot. */
  readonly connected: boolean;
  /** USB or Bluetooth PCI/HID vendor identifier. */
  readonly vendorId: number;
  /** USB or Bluetooth HID product identifier. */
  readonly productId: number;
  /** Detected controller family classification. */
  readonly type: GamepadDeviceType;
  /** Active physical transport link. */
  readonly transport: GamepadTransportType;
  /** Human-readable controller product name. */
  readonly name: string;
  /** Bitmask of GamepadCapability flags supported by this device. */
  readonly capabilityMask: number;
  /** Monotonic packet sequence counter incremented per hardware report. */
  readonly packetSeq: number;
  /** Host QPC arrival timestamp in microseconds. */
  readonly timestampUs: number;
  /** Measured hardware report arrival frequency in Hz. */
  readonly pollHz: number;
  /** Unified GamepadButton bitmask of currently pressed buttons. */
  readonly buttonsMask: number;
  /** Low 32 bits of raw vendor or RawGameController button mask. */
  readonly rawButtonsLow: number;
  /** High 32 bits of raw vendor or RawGameController button mask. */
  readonly rawButtonsHigh: number;
  /** Normalized analog stick axes [lx, ly, rx, ry] in [-1, 1] (+Y down). */
  readonly axes: readonly [number, number, number, number];
  /** Raw signed 16-bit analog stick values [-32768, 32767]. */
  readonly rawAxes: readonly [number, number, number, number];
  /** Normalized analog trigger values [left, right] in [0, 1]. */
  readonly triggers: readonly [number, number];
  /** Raw unsigned trigger register values. */
  readonly rawTriggers: readonly [number, number];
  /** Count of currently active touchpad fingers (0..2). */
  readonly touchCount: number;
  /** Two-finger capacitive touchpad contact points. */
  readonly touchpad: readonly [TouchpadPoint, TouchpadPoint];
  /** Latest factory-calibrated 6-axis IMU sample. */
  readonly imu: ImuSnapshot;
  /** Real-time left and right adaptive trigger feedback readback. */
  readonly triggerFeedback: readonly [TriggerFeedbackStatus, TriggerFeedbackStatus];
  /** Reported battery charge percentage (0..100), or -1 if unavailable. */
  readonly batteryPercent: number;
  /** Reported battery charging state. */
  readonly chargingState: GamepadChargingState;
  /** Whether 3.5mm headphones are plugged into the controller jack. */
  readonly headphonesPlugged: boolean;
  /** Whether an external headset microphone is plugged in. */
  readonly micPlugged: boolean;
  /** Whether the controller microphone is currently muted. */
  readonly micMuted: boolean;
  /** Currently active DualSense audio/VCM haptics transport mode. */
  readonly audioStreamMode: GamepadAudioStreamMode;
  /** Stereo 48 kHz frames currently queued in the VCM haptics ring. */
  readonly hapticsQueuedFrames: number;
  /** Stereo 48 kHz frames currently queued in the speaker/headset ring. */
  readonly speakerQueuedFrames: number;
  /** Total audio/haptics packets dispatched while the stream is open. */
  readonly audioPacketsSent: number;
}

/** Native C++ backend availability flags exposed by getGamepadCapabilities(). */
export interface GamepadBackendSupport {
  /** Whether Sony DualSense / Edge native Windows HID driver is compiled in. */
  readonly dualsenseHid: boolean;
  /** Whether DualSense USB 4-channel WASAPI audio haptics transport is active. */
  readonly dualsenseWasapi: boolean;
  /** Whether DualSense Bluetooth HID 0x32/0x36 Opus audio haptics transport is active. */
  readonly dualsenseBtAudio: boolean;
  /** Whether WinRT Windows.Gaming.Input Xbox backend is compiled in. */
  readonly windowsGamingInput: boolean;
  /** Whether dynamic XInput1_4 fallback backend is compiled in. */
  readonly xinput: boolean;
}

/** Native gamepad subsystem ABI metadata and hardware backend capabilities. */
export interface GamepadHostCapabilities {
  /** Native C++ capabilities struct size in bytes. */
  readonly structSize: number;
  /** Shared-memory IPC ABI revision number. */
  readonly abiVersion: number;
  /** Maximum simultaneous controller slots supported by IPC. */
  readonly maxSlots: number;
  /** Native audio/VCM haptics PCM sample rate in Hz (48000). */
  readonly audioSampleRateHz: number;
  /** Capacity of each lock-free stereo PCM ring buffer in frames. */
  readonly audioRingFrames: number;
  /** Capacity of each lock-free high-rate IMU sample ring buffer. */
  readonly imuRingCapacity: number;
  /** Compiled native hardware backend availability map. */
  readonly backends: GamepadBackendSupport;
}

/** Last error sequence and message reported by the native gamepad bridge. */
export interface GamepadHostError {
  /** Monotonic error sequence counter (0 if no error occurred). */
  readonly seq: number;
  /** Human-readable diagnostic error message. */
  readonly message: string;
}

/** DualSense adaptive trigger effect specification accepted by setAdaptiveTrigger(). */
export interface AdaptiveTriggerEffectSpec {
  /** Hardware trigger effect mode to program. */
  mode: AdaptiveTriggerModeName;
  /** Effect start travel position in [0, 1]. */
  startPosition?: number;
  /** Effect end travel position in [0, 1] (Weapon / SlopeFeedback). */
  endPosition?: number;
  /** Primary resistance or vibration amplitude in [0, 1]. */
  strength?: number;
  /** Initial slope resistance in [0, 1] (SlopeFeedback). */
  startStrength?: number;
  /** Final slope resistance in [0, 1] (SlopeFeedback). */
  endStrength?: number;
  /** Vibration oscillation frequency in Hz (0..255). */
  frequencyHz?: number;
  /** Ten independent zone strength values in [0, 8] for multi-position modes. */
  zoneStrengths?: readonly number[];
  /** Exact 11-byte hardware register payload used when mode is 'raw'. */
  rawBytes?: Uint8Array | readonly number[];
}

/** DualSense audio output routing and gain register configuration. */
export interface DualSenseAudioRoutingSpec {
  /** Destination route for speaker/headphone playback. */
  outputRoute?: AudioOutputRouteName;
  /** Internal speaker volume register in [0, 255]. */
  speakerVolume?: number;
  /** 3.5mm headphone output volume register in [0, 127]. */
  headphoneVolume?: number;
  /** Microphone input gain register in [0, 64]. */
  micVolume?: number;
  /** Speaker pre-amplifier gain step in [0, 7]. */
  speakerPreGain?: number;
  /** Whether the controller microphone capture path is muted. */
  micMuted?: boolean;
}

/** Demand-driven DualSense audio/VCM haptics stream open options. */
export interface AudioStreamOpenOptions {
  /** Enables 48 kHz stereo VCM HD haptics playback (USB Ch 2-3 / BT 0x32 & 0x36). */
  haptics?: boolean;
  /** Enables 48 kHz stereo speaker or headset playback (USB Ch 0-1 / BT 0x36 Opus). */
  speaker?: boolean;
  /** Routes Bluetooth Opus audio to the 3.5mm headset tag (0x96) instead of speaker (0x93). */
  routeToHeadset?: boolean;
}

/** Live queue depth and transport state for a controller's audio/haptics stream. */
export interface AudioStreamStatus {
  /** Active underlying audio transport pipeline. */
  readonly mode: GamepadAudioStreamMode;
  /** Stream sample rate in Hz (48000). */
  readonly sampleRateHz: number;
  /** Total ring buffer capacity in stereo frames. */
  readonly ringCapacityFrames: number;
  /** Queued stereo frames waiting in the VCM haptics ring. */
  readonly hapticsQueuedFrames: number;
  /** Queued stereo frames waiting in the speaker/headset ring. */
  readonly speakerQueuedFrames: number;
  /** Count of WASAPI buffers or Bluetooth audio HID reports sent while open. */
  readonly packetsSent: number;
}

/** Hot-plug or focus lifecycle event dispatched by the host bridge. */
export interface GamepadHostEvent {
  /** Lifecycle event category. */
  readonly type: 'connected' | 'disconnected' | 'focusLost';
  /** Affected controller slot index. */
  readonly slotId: number;
}

/** Independent 4-motor rumble strengths in [0, 1]. */
export interface RumbleLevels {
  /** Low-frequency left grip motor strength in [0, 1]. */
  left?: number;
  /** High-frequency right grip motor strength in [0, 1]. */
  right?: number;
  /** Xbox One/Series left impulse trigger motor strength in [0, 1]. */
  leftTrigger?: number;
  /** Xbox One/Series right impulse trigger motor strength in [0, 1]. */
  rightTrigger?: number;
}

/** Low-level native host bridge interface exposed at window.casimir.gamepad. */
export interface NativeGamepadBridge {
  /** True when backed by Casimir's C++ native gamepad engine. */
  readonly isNative: boolean;
  /** Maximum supported controller slot count. */
  readonly maxSlots: number;
  /** Returns native ABI and hardware backend capabilities. */
  getCaps(): GamepadHostCapabilities;
  /** Returns the latest diagnostic error reported by the bridge. */
  getLastError(): GamepadHostError;
  /** Returns slot indices currently occupied by connected controllers. */
  getConnectedSlots(): number[];
  /** Reads the latest lock-free snapshot for a hardware slot. */
  getSnapshot(slotId: number): GamepadSnapshot | null;
  /** Zero-GC snapshot read directly into caller-owned typed arrays. */
  pollInto(slotId: number, outAxes: Float32Array, outImu: Float32Array, outMeta: Int32Array): boolean;
  /** Drains high-frequency calibrated IMU samples into an 8-float-stride buffer. */
  drainImuSamples(slotId: number, outFloat32: Float32Array): number;
  /** Sets 4-motor rumble strengths on a controller slot. */
  setRumble(slotId: number, left: number, right: number, leftTrigger?: number, rightTrigger?: number): boolean;
  /** Programs a DualSense adaptive trigger side with structured spec or 11 raw bytes. */
  setAdaptiveTrigger(slotId: number, side: TriggerSide, effect: AdaptiveTriggerEffectSpec | Uint8Array): boolean;
  /** Sets DualSense RGB lightbar intensity registers. */
  setLightbar(slotId: number, r: number, g: number, b: number): boolean;
  /** Sets DualSense 5-LED player indicator bitmask and brightness. */
  setPlayerLeds(slotId: number, bitmask: number, brightness?: PlayerLedBrightnessName): boolean;
  /** Sets DualSense microphone mute LED mode. */
  setMuteLed(slotId: number, mode: MuteLedModeName): boolean;
  /** Configures DualSense internal audio routing and volume registers. */
  setAudioRouting(slotId: number, routing: DualSenseAudioRoutingSpec): boolean;
  /** Opens a demand-driven DualSense USB WASAPI or Bluetooth HID audio stream. */
  openAudioStream(slotId: number, options?: AudioStreamOpenOptions): boolean;
  /** Closes an active DualSense audio/haptics stream and releases the device. */
  closeAudioStream(slotId: number): boolean;
  /** Pushes 48 kHz interleaved stereo Float32 PCM into the VCM haptics ring. */
  writeHapticsPcm(slotId: number, interleavedStereoFloat32: Float32Array): number;
  /** Pushes 48 kHz interleaved stereo Float32 PCM into the speaker/headset ring. */
  writeSpeakerPcm(slotId: number, interleavedStereoFloat32: Float32Array): number;
  /** Reads active audio stream mode, ring occupancy, and packet count. */
  getAudioStreamStatus(slotId: number): AudioStreamStatus;
  /** Resets motors, triggers, audio streams, and LEDs for a slot. */
  resetDevice(slotId: number): boolean;
  /** Registers a callback receiving hot-plug and focus-loss events. */
  onEvent(callback: (event: GamepadHostEvent) => void): boolean;
}

/** Rescaled 2D analog stick result returned by applyRadialDeadzone(). */
export interface DeadzoneVector2 {
  /** Rescaled horizontal coordinate in [-1, 1]. */
  readonly x: number;
  /** Rescaled vertical coordinate in [-1, 1]. */
  readonly y: number;
  /** Effective radial magnitude in [0, 1]. */
  readonly magnitude: number;
}

/** Button rising/falling edge result returned by diffButtons(). */
export interface ButtonEdgeDiff {
  /** Bitmask of buttons newly pressed on the current frame. */
  readonly pressed: number;
  /** Bitmask of buttons newly released on the current frame. */
  readonly released: number;
  /** Bitmask of buttons currently held down. */
  readonly held: number;
}

/** Configuration options accepted by createImuTracker(). */
export interface ImuTrackerOptions {
  /** Madgwick gravity correction gain (0 = pure gyro integration, default 0.08). */
  beta?: number;
  /** Fallback sample period in seconds when timestamps wrap or reset (default 1/250). */
  defaultDtSec?: number;
}

/** Opt-in 6-axis AHRS orientation tracker consuming high-rate IMU batches. */
export interface ImuTracker {
  /** Integrates one calibrated gyroscope and accelerometer sample. */
  updateSample(gx: number, gy: number, gz: number, ax: number, ay: number, az: number, dtSec: number): void;
  /** Integrates a packed 8-float-stride batch produced by drainImuSamples(). */
  updateFromBatch(packedFloat32: Float32Array, sampleCount: number): void;
  /** Sets stationary gyroscope zero-rate bias offsets in rad/s. */
  setGyroBias(bx: number, by: number, bz: number): void;
  /** Sets the current physical orientation as the neutral identity reference. */
  recenter(): void;
  /** Resets orientation and reference frame to identity. */
  reset(): void;
  /** Returns the current unit quaternion [x, y, z, w] compatible with Three.js and Jolt. */
  getQuaternion(): [number, number, number, number];
}

/** Options for procedural tone PCM synthesis in generateTonePcm(). */
export interface TonePcmOptions {
  /** Oscillator frequency in Hz (default 160). */
  frequencyHz?: number;
  /** Buffer duration in milliseconds (default 120). */
  durationMs?: number;
  /** Left channel output gain in [0, 1] (default 0.7). */
  leftGain?: number;
  /** Right channel output gain in [0, 1] (default 0.7). */
  rightGain?: number;
  /** Waveform shape (default 'sine'). */
  waveform?: PcmWaveform;
  /** Output PCM sample rate in Hz (default 48000). */
  sampleRateHz?: number;
  /** Linear fade-in and fade-out ramp duration in milliseconds (default 8). */
  fadeMs?: number;
}

/** Options for frequency sweep PCM synthesis in generateChirpPcm(). */
export interface ChirpPcmOptions {
  /** Starting sweep frequency in Hz (default 220). */
  startFreqHz?: number;
  /** Ending sweep frequency in Hz (default 45). */
  endFreqHz?: number;
  /** Sweep duration in milliseconds (default 180). */
  durationMs?: number;
  /** Left channel output gain in [0, 1] (default 0.85). */
  leftGain?: number;
  /** Right channel output gain in [0, 1] (default 0.85). */
  rightGain?: number;
  /** Output PCM sample rate in Hz (default 48000). */
  sampleRateHz?: number;
}

/** Minimal Web Audio AudioBuffer shape accepted by extractAudioBufferPcm(). */
export interface AudioBufferLike {
  /** Number of discrete audio channels present in the buffer. */
  readonly numberOfChannels: number;
  /** Length of each channel in sample frames. */
  readonly length: number;
  /** Source buffer sample rate in Hz. */
  readonly sampleRate: number;
  /** Returns the Float32 PCM channel array for a zero-based channel index. */
  getChannelData(channel: number): Float32Array;
}

/** Atomic per-slot hardware handle exposing every controller capability directly. */
export class GamepadDeviceHandle {
  /** Hardware slot index bound to this handle. */
  readonly slotId: number;
  /** Creates a device handle bound to a bridge and slot index. */
  constructor(bridge: NativeGamepadBridge, slotId: number);
  /** Reads the latest unfiltered lock-free hardware snapshot. */
  readSnapshot(): GamepadSnapshot | null;
  /** Reads state into caller-owned typed arrays with zero allocations. */
  pollInto(outAxes: Float32Array, outImu: Float32Array, outMeta: Int32Array): boolean;
  /** Drains high-frequency calibrated IMU samples into an 8-float-stride buffer. */
  drainImuSamples(outPackedStride8: Float32Array): number;
  /** Sets independent grip and Xbox impulse trigger motor strengths. */
  setRumble(levels?: RumbleLevels): boolean;
  /** Configures a DualSense adaptive trigger side with structured spec or raw 11 bytes. */
  setAdaptiveTrigger(side: TriggerSide, effect: AdaptiveTriggerEffectSpec | Uint8Array): boolean;
  /** Sets DualSense RGB lightbar intensity registers. */
  setLightbar(r: number, g: number, b: number): boolean;
  /** Sets DualSense 5-LED player indicator mask and brightness level. */
  setPlayerLeds(bitmask: number, brightness?: PlayerLedBrightnessName): boolean;
  /** Sets DualSense microphone mute LED state. */
  setMuteLed(mode: MuteLedModeName): boolean;
  /** Sets DualSense internal audio routing and volume registers. */
  setAudioRouting(routing: DualSenseAudioRoutingSpec): boolean;
  /** Opens a demand-driven DualSense USB WASAPI or Bluetooth HID audio stream. */
  openAudioStream(options?: AudioStreamOpenOptions): boolean;
  /** Closes an active DualSense audio stream and releases the audio endpoint. */
  closeAudioStream(): boolean;
  /** Pushes 48 kHz interleaved stereo Float32 PCM frames to the VCM haptics ring. */
  writeHapticsPcm(interleavedStereoFloat32: Float32Array): number;
  /** Pushes 48 kHz interleaved stereo Float32 PCM frames to the speaker/headset ring. */
  writeSpeakerPcm(interleavedStereoFloat32: Float32Array): number;
  /** Queries current audio stream transport mode and ring buffer occupancy. */
  getAudioStreamStatus(): AudioStreamStatus;
  /** Resets all motors, adaptive triggers, audio streams, and LEDs to neutral. */
  reset(): boolean;
}

/** Options accepted by createGamepadSession(). */
export interface GamepadSessionOptions {
  /** Optional custom or mock bridge overriding globalThis.casimir.gamepad. */
  bridge?: NativeGamepadBridge | null;
}

/** Lightweight, unopinionated session over Casimir's native gamepad bridge or Web fallback. */
export interface GamepadSession {
  /** True when operating on Casimir Browser's native C++ gamepad engine. */
  readonly isNative: boolean;
  /** Returns host ABI and hardware backend capabilities. */
  getCapabilities(): GamepadHostCapabilities;
  /** Returns the latest diagnostic error recorded by the host bridge. */
  getLastError(): GamepadHostError;
  /** Returns hardware slot indices currently occupied by connected controllers. */
  listConnectedSlots(): number[];
  /** Returns the atomic device handle for a hardware slot index. */
  getDevice(slotId: number): GamepadDeviceHandle;
  /** Subscribes to hot-plug and focus-loss events and returns an unsubscribe callback. */
  onEvent(listener: (event: GamepadHostEvent) => void): () => void;
  /** Resets every currently connected controller to neutral state. */
  resetAll(): void;
}

/** Reports whether the current runtime exposes Casimir's native C++ gamepad bridge. */
export function isNativeGamepadSupported(): boolean;

/** Returns native gamepad host capabilities, or null outside Casimir Browser. */
export function getGamepadCapabilities(): GamepadHostCapabilities | null;

/** Creates an atomic gamepad session with automatic standard-browser fallback. */
export function createGamepadSession(options?: GamepadSessionOptions): GamepadSession;

/** Applies an opt-in radial deadzone to a 2D analog stick vector. */
export function applyRadialDeadzone(x: number, y: number, innerDeadzone?: number, outerDeadzone?: number): DeadzoneVector2;

/** Applies an opt-in 1D axial deadzone to a scalar axis value. */
export function applyAxialDeadzone(value: number, innerDeadzone?: number, outerDeadzone?: number): number;

/** Applies a power response curve to a normalized scalar axis value. */
export function applyResponseCurve(value: number, exponent?: number): number;

/** Computes rising and falling button bitmasks between two consecutive snapshots. */
export function diffButtons(previousMask: number, currentMask: number): ButtonEdgeDiff;

/** Creates an opt-in 6-axis AHRS orientation tracker consuming drainImuSamples() batches. */
export function createImuTracker(options?: ImuTrackerOptions): ImuTracker;

/** Pure encoder converting an AdaptiveTriggerEffectSpec into its 11-byte DualSense register block. */
export function encodeAdaptiveTriggerBytes(spec: AdaptiveTriggerEffectSpec | Uint8Array): Uint8Array;

/** Synthesizes an interleaved 48 kHz stereo Float32 PCM tone buffer. */
export function generateTonePcm(options?: TonePcmOptions): Float32Array;

/** Synthesizes an interleaved 48 kHz stereo Float32 PCM linear frequency sweep buffer. */
export function generateChirpPcm(options?: ChirpPcmOptions): Float32Array;

/** Extracts and resamples a Web Audio AudioBuffer into 48 kHz interleaved stereo Float32 PCM. */
export function extractAudioBufferPcm(audioBuffer: AudioBufferLike, targetSampleRateHz?: number): Float32Array;
