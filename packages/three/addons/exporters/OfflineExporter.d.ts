import type { RecorderStats } from '@casimir-gpu/gpu';

export interface OfflineAudioTrack {
  uri?: string;
  assetUri?: string;
  startSec?: number;
  volume?: number;
  loop?: boolean;
}

export interface OfflineExportStep {
  readonly frameIndex: number;
  readonly timeSec: number;
  readonly dt: number;
  readonly recordedFrames: number;
}

export interface OfflineExportResult extends RecorderStats {
  readonly outputPath: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  readonly totalFrames: number;
  readonly warmupFrames: number;
  readonly recordedFrames: number;
  readonly audioTrackCount: number;
  readonly elapsedWallMs: number;
  readonly effectiveExportFps: number;
  readonly rafCallbacksSuppressed: number;
  readonly overlayShown: boolean;
  readonly cancelled: boolean;
  readonly recorderStats: RecorderStats;
  readonly gpuError: { readonly seq: number; readonly message?: string };
}

export interface OfflineExporterOptions {
  width?: number;
  height?: number;
  fps?: number;
  codec?: 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  bitrateMbps?: number;
  outputPath?: string;
  outputUri?: string;
  warmupFrames?: number;
  audioTracks?: readonly OfflineAudioTrack[];
  audioTrack?: OfflineAudioTrack;
  physicsWorld?: { step(deltaSeconds: number, collisionSteps?: number): unknown };
  onStep?: (step: {
    frameIndex: number;
    timeSec: number;
    dt: number;
    isWarmup: boolean;
  }) => void;
  gpu?: unknown;
  device?: unknown;
  overlayTitle?: string;
  showProgressOverlay?: boolean;
  pausePageRaf?: boolean;
}

export interface OfflineRenderRangeOptions {
  frames?: number;
  totalFrames?: number;
  durationSec?: number;
  onProgress?: (progress: {
    completedFrames: number;
    totalFrames: number;
    frameIndex: number;
  }) => void;
}

export interface OfflineRecordTargetRenderer {
  readonly isNative?: boolean;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio?: number;
  readonly renderScale?: number;
  setPixelRatio?(ratio: number): unknown;
  setSize(width: number, height: number, updateStyle?: boolean): unknown;
  setRenderScale?(scale: number): unknown;
  setSimulationTime?(seconds: number): unknown;
  getRecordTarget(): { readonly handle: number } | null;
  render(scene: unknown, camera: unknown, deltaSeconds?: number): unknown;
  ready?(scene?: unknown): Promise<boolean>;
}

export class OfflineExporter {
  constructor(
    renderer: OfflineRecordTargetRenderer,
    scene: unknown,
    camera: unknown,
    options: OfflineExporterOptions,
  );
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  readonly outputPath: string;
  readonly isNative: boolean;
  readonly recorderStats: Readonly<RecorderStats>;
  readonly cancelled: boolean;
  readonly rafCallbacksSuppressed: number;
  frameIndex: number;
  timeSec: number;
  recordedFrames: number;
  start(): Promise<this>;
  stepFrame(dt?: number): OfflineExportStep;
  finish(): Promise<RecorderStats & { gpuError: { seq: number } }>;
  renderRange(options?: OfflineRenderRangeOptions): Promise<OfflineExportResult>;
  cancel(): Promise<void>;
  dispose(): Promise<void>;
}

export default OfflineExporter;
