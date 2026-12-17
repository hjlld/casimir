export interface VisemeWeights {
  readonly jawOpen: number;
  readonly visemeAa: number;
  readonly visemeEe: number;
  readonly visemeOo: number;
  readonly energy: number;
}

export interface VisemeEnvelope {
  readonly jawOpen: Float32Array;
  readonly visemeAa: Float32Array;
  readonly visemeEe: Float32Array;
  readonly visemeOo: Float32Array;
  readonly energy: Float32Array;
  readonly channelNames: readonly string[];
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  readonly durationSec: number;
  readonly fps: number;
  readonly frameCount: number;
  readonly normalizedGain: number;
}

export interface VisemeEnvelopeOptions {
  fps?: number;
}

export const VISEME_CHANNELS: readonly string[];
export function buildVisemeEnvelopeFromWav(
  input: ArrayBuffer | ArrayBufferView,
  options?: VisemeEnvelopeOptions,
): VisemeEnvelope;
export function sampleVisemeWeights(
  envelope: VisemeEnvelope | null | undefined,
  timeSec: number,
): VisemeWeights;
