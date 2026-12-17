/**
 * Describes viseme weights data exchanged with the Casimir SDK.
 */

export interface VisemeWeights {
  /**
   * Numeric jaw open parameter retained by VisemeWeights.
   */

  readonly jawOpen: number;
  /**
   * Numeric viseme aa parameter retained by VisemeWeights.
   */

  readonly visemeAa: number;
  /**
   * Numeric viseme ee parameter retained by VisemeWeights.
   */

  readonly visemeEe: number;
  /**
   * Numeric viseme oo parameter retained by VisemeWeights.
   */

  readonly visemeOo: number;
  /**
   * Numeric energy parameter retained by VisemeWeights.
   */

  readonly energy: number;
}

/**
 * Describes viseme envelope data exchanged with the Casimir SDK.
 */

export interface VisemeEnvelope {
  /**
   * Structured jaw open value retained by VisemeEnvelope.
   */

  readonly jawOpen: Float32Array;
  /**
   * Structured viseme aa value retained by VisemeEnvelope.
   */

  readonly visemeAa: Float32Array;
  /**
   * Structured viseme ee value retained by VisemeEnvelope.
   */

  readonly visemeEe: Float32Array;
  /**
   * Structured viseme oo value retained by VisemeEnvelope.
   */

  readonly visemeOo: Float32Array;
  /**
   * Structured energy value retained by VisemeEnvelope.
   */

  readonly energy: Float32Array;
  /**
   * Text identifying channel names for VisemeEnvelope.
   */

  readonly channelNames: readonly string[];
  /**
   * Numeric sample rate parameter retained by VisemeEnvelope.
   */

  readonly sampleRate: number;
  /**
   * Selection for channels accepted by VisemeEnvelope.
   */

  readonly channels: 1 | 2;
  /**
   * Duration in seconds.
   */

  readonly durationSec: number;
  /**
   * Frame rate in frames per second.
   */

  readonly fps: number;
  /**
   * Number of frame values represented by VisemeEnvelope.
   */

  readonly frameCount: number;
  /**
   * Numeric normalized gain parameter retained by VisemeEnvelope.
   */

  readonly normalizedGain: number;
}

/**
 * Configuration values accepted by viseme envelope.
 */

export interface VisemeEnvelopeOptions {
  /**
   * Frame rate in frames per second.
   */

  fps?: number;
}

/**
 * Constant value exported as VISEME_CHANNELS.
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
