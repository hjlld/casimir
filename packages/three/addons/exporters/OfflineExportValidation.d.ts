/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
/**
 * Constants or factory values exported as DEFAULT_FPS.
 */

export declare const DEFAULT_FPS: number;
/**
 * Constants or factory values exported as DEFAULT_WARMUP_FRAMES.
 */

export declare const DEFAULT_WARMUP_FRAMES: number;
/**
 * Constants or factory values exported as DEFAULT_CODEC.
 */

export declare const DEFAULT_CODEC: string;
/**
 * Constants or factory values exported as MAX_AUDIO_TRACKS.
 */

export declare const MAX_AUDIO_TRACKS: number;
/**
 * Constants or factory values exported as MAX_WAIT_MS.
 */

export declare const MAX_WAIT_MS: number;
/**
 * Waits for a duration.
 */

export declare function delay(milliseconds: number): Promise<void>;
/**
 * Resolves a supported recording codec.
 */

export declare function normalizeCodec(value: JsonValue): string;
/**
 * Validates and normalizes a recording destination URI.
 */

export declare function normalizeOutputUri(value: JsonValue): string;
/**
 * Normalizes recorder audio-track descriptions.
 */

export declare function normalizeAudioTracks(value: JsonValue): JsonValue[];
/**
 * Copies the projection matrices needed for deterministic recording.
 */

export declare function copyProjection(camera: JsonValue): number[] | null;
