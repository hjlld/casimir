/**
 * Defines the fields required to configure or inspect viseme weights.
 */

export interface VisemeWeights {
  /**
   * The jaw open setting or value used by VisemeWeights.
   */

  readonly jawOpen: number;
  /**
   * The viseme aa setting or value used by VisemeWeights.
   */

  readonly visemeAa: number;
  /**
   * The viseme ee setting or value used by VisemeWeights.
   */

  readonly visemeEe: number;
  /**
   * The viseme oo setting or value used by VisemeWeights.
   */

  readonly visemeOo: number;
  /**
   * The energy setting or value used by VisemeWeights.
   */

  readonly energy: number;
}

/**
 * Defines the fields required to configure or inspect viseme envelope.
 */

export interface VisemeEnvelope {
  /**
   * The jaw open setting or value used by VisemeEnvelope.
   */

  readonly jawOpen: Float32Array;
  /**
   * The viseme aa setting or value used by VisemeEnvelope.
   */

  readonly visemeAa: Float32Array;
  /**
   * The viseme ee setting or value used by VisemeEnvelope.
   */

  readonly visemeEe: Float32Array;
  /**
   * The viseme oo setting or value used by VisemeEnvelope.
   */

  readonly visemeOo: Float32Array;
  /**
   * The energy setting or value used by VisemeEnvelope.
   */

  readonly energy: Float32Array;
  /**
   * The channel names setting or value used by VisemeEnvelope.
   */

  readonly channelNames: readonly string[];
  /**
   * The sample rate setting or value used by VisemeEnvelope.
   */

  readonly sampleRate: number;
  /**
   * The channels setting or value used by VisemeEnvelope.
   */

  readonly channels: 1 | 2;
  /**
   * The duration sec setting or value used by VisemeEnvelope.
   */

  readonly durationSec: number;
  /**
   * The fps setting or value used by VisemeEnvelope.
   */

  readonly fps: number;
  /**
   * The frame count setting or value used by VisemeEnvelope.
   */

  readonly frameCount: number;
  /**
   * The normalized gain setting or value used by VisemeEnvelope.
   */

  readonly normalizedGain: number;
}

/**
 * Defines the fields required to configure or inspect viseme envelope options.
 */

export interface VisemeEnvelopeOptions {
  /**
   * The fps setting or value used by VisemeEnvelopeOptions.
   */

  fps?: number;
}

/**
 * Constants or factory values exported as VISEME_CHANNELS.
 */

export const VISEME_CHANNELS: readonly string[];
/**
 * Builds a deterministic viseme envelope from integer PCM or 32-bit float WAV data.
 */

export function buildVisemeEnvelopeFromWav(
  input: ArrayBuffer | ArrayBufferView,
  options?: VisemeEnvelopeOptions,
): VisemeEnvelope;
/**
 * Samples a linearly interpolated viseme pose.
 */

export function sampleVisemeWeights(
  envelope: VisemeEnvelope | null | undefined,
  timeSec: number,
): VisemeWeights;
