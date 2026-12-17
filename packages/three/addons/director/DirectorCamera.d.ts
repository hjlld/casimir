/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { PerspectiveCamera } from '@casimir-gpu/three';
/**
 * Constants or factory values exported as CAMERA_SHOTS.
 */

export declare const CAMERA_SHOTS: readonly string[];
/**
 * Computes a named camera composition.
 */

export declare function cameraPreset(name: string, subject?: number[], options?: Record<string, JsonValue>): Readonly<Record<string, JsonValue>>;
/**
 * Applies a named shot to a camera.
 */

export declare function applyCameraShot(camera: PerspectiveCamera, spec?: Record<string, JsonValue>): Readonly<Record<string, JsonValue>>;
/**
 * Tests for scene geometry between a camera and target.
 */

export declare function hasCameraObstruction(camera: PerspectiveCamera, target: number[], physicsWorld?: JsonValue): boolean;
