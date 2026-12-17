import type { PerspectiveCamera } from '@casimir-gpu/three';
export declare const CAMERA_SHOTS: readonly string[];
export declare function cameraPreset(name: string, subject?: number[], options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export declare function applyCameraShot(camera: PerspectiveCamera, spec?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export declare function hasCameraObstruction(camera: PerspectiveCamera, target: number[], physicsWorld?: unknown): boolean;
