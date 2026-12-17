/**
 * Related data structure.
 */

export interface VisemeWeights {
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly jawOpen: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly visemeAa: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly visemeEe: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly visemeOo: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly energy: number;
}

/**
 * Related data structure.
 */

export interface VisemeEnvelope {
  /**
   * Value stored by the owning declaration.
   */

  readonly jawOpen: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly visemeAa: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly visemeEe: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly visemeOo: Float32Array;
  /**
   * Value stored by the owning declaration.
   */

  readonly energy: Float32Array;
  /**
   * Text associated with the owning declaration.
   */

  readonly channelNames: readonly string[];
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly sampleRate: number;
  /**
   * Selected value carried by the owning declaration.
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
   * Numeric value stored by the owning declaration.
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
 * Exported package constant.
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
