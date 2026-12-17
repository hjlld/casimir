import type { Camera } from '@casimir-gpu/three';
import type { OfflineAudioTrack } from './OfflineExporter.js';
/**
 * Constant value exported as DEFAULT_FPS.
 */

export declare const DEFAULT_FPS: number;
/**
 * Constant value exported as DEFAULT_WARMUP_FRAMES.
 */

export declare const DEFAULT_WARMUP_FRAMES: number;
/**
 * Constant value exported as DEFAULT_CODEC.
 */

export declare const DEFAULT_CODEC: string;
/**
 * Constant value exported as MAX_AUDIO_TRACKS.
 */

export declare const MAX_AUDIO_TRACKS: number;
/**
 * Constant value exported as MAX_WAIT_MS.
 */

export declare const MAX_WAIT_MS: number;
/**
 * Waits for a duration.
 */

export declare function delay(milliseconds: number): Promise<void>;
/**
 * Resolves a supported recording codec.
 */

export declare function normalizeCodec(value?: string): 'h264' | 'hevc' | 'hevc-10bit';
/**
 * Validates and normalizes a recording destination URI.
 */

export declare function normalizeOutputUri(value: string): string;
/**
 * Normalizes recorder audio-track descriptions.
 */

export declare function normalizeAudioTracks(value?: readonly OfflineAudioTrack[]): readonly OfflineAudioTrack[];
/**
 * Copies the projection matrices needed for deterministic recording.
 */

export declare function copyProjection(camera: Camera): number[] | null;
