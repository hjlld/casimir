import type { Object3D, PerspectiveCamera, Scene } from '@casimir-gpu/three';
import type { NativeRenderer } from '@casimir-gpu/three/renderer';

export interface DirectorAsset {
  id: string; kind?: 'prop' | 'character' | string; geometry?: 'box' | 'sphere' | 'cylinder' | 'character' | string;
  bounds?: [number, number, number]; color?: number; roughness?: number; metalness?: number; uri?: string | null;
}
export interface DirectorAnchor {
  id: string; position?: [number, number, number]; rotation?: [number, number, number];
  tags?: string[]; group?: string | null;
}
export interface DirectorStageOptions {
  scene?: Scene; camera?: PerspectiveCamera; renderer?: NativeRenderer;
  physicsWorld?: unknown; physics?: unknown; exposeGlobal?: boolean; [key: string]: unknown;
}
export interface DirectorEntity { id: string; entityId: string; asset: string; kind: string; [key: string]: unknown; }

export declare class DirectorStage {
  constructor(options?: DirectorStageOptions);
  readonly disposed: boolean; readonly timeSec: number; readonly frame: number;
  readonly entityCount: number; readonly audioTracks: Array<Record<string, unknown>>;
  registerAsset(asset: DirectorAsset): Readonly<DirectorAsset>;
  listAssets(): DirectorAsset[];
  registerAnchor(anchor: DirectorAnchor): Readonly<DirectorAnchor>;
  queryAnchors(filter?: Record<string, unknown>): DirectorAnchor[];
  spawnEntity(spec?: Record<string, unknown>): DirectorEntity;
  removeEntity(entityId: string): boolean;
  getEntity(entityId: string): DirectorEntity | null;
  attachJoltBody(entityId: string, description?: Record<string, unknown>): Record<string, unknown>;
  setAnimPose(entityId: string, spec?: Record<string, unknown>): Record<string, unknown>;
  setLookAt(entityId: string, target: [number, number, number] | null, options?: Record<string, unknown>): Record<string, unknown>;
  addAudioLipsync(spec?: Record<string, unknown>): Promise<Record<string, unknown>>;
  setCameraShot(spec?: Record<string, unknown>): Record<string, unknown>;
  renderOffscreen(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  step(deltaSeconds?: number, timeSec?: number): { frame: number; timeSec: number };
  getTelemetry(): Record<string, unknown>;
  computeStateHash(): string;
  dispose(): void;
}
export default DirectorStage;
