/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { Group } from '@casimir-gpu/three';
/**
 * Creates a procedural articulated character group.
 */

export declare function createCharacterRig(name: string, color?: number): Group;
/**
 * Applies a named procedural body pose.
 */

export declare function setCharacterPose(rig: Group, spec?: Record<string, JsonValue>): Record<string, JsonValue>;
/**
 * Aims a character head toward a world-space point.
 */

export declare function setCharacterLookAt(rig: Group, target: JsonValue, options?: Record<string, JsonValue>): Record<string, JsonValue>;
/**
 * Applies normalized speech viseme weights to a character mouth.
 */

export declare function applyVisemeWeights(rig: Group, weights?: Record<string, number>): Record<string, number>;
