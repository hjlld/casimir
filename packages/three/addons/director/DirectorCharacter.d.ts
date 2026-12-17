import type { Group } from '@casimir-gpu/three';
export declare function createCharacterRig(name: string, color?: number): Group;
export declare function setCharacterPose(rig: Group, spec?: Record<string, unknown>): Record<string, unknown>;
export declare function setCharacterLookAt(rig: Group, target: unknown, options?: Record<string, unknown>): Record<string, unknown>;
export declare function applyVisemeWeights(rig: Group, weights?: Record<string, number>): Record<string, number>;
