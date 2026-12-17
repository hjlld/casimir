import type { NativeGpuDevice, RecorderStats } from '@casimir-gpu/gpu';
import type { Camera, Scene } from '@casimir-gpu/three';

/** Physics service advanced before each exported frame is rendered. */
export interface OfflineExporterPhysics {
  /** Advances simulation by a fixed frame interval in seconds. */
  step(deltaSeconds: number, collisionSteps?: number): void;
  /** Copies simulated transforms to scene objects when supported. */
  syncTransforms?(): void;
}

/**
 * Describes offline audio track data exchanged with the Casimir SDK.
 */

export interface OfflineAudioTrack {
  /**
   * Text identifying URI for OfflineAudioTrack.
   */

  uri?: string;
  /**
   * Text identifying asset URI for OfflineAudioTrack.
   */

  assetUri?: string;
  /**
   * Start offset in seconds.
   */

  startSec?: number;
  /**
   * Numeric volume parameter retained by OfflineAudioTrack.
   */

  volume?: number;
  /**
   * Whether loop is true for OfflineAudioTrack.
   */

  loop?: boolean;
}

/**
 * Describes offline export step data exchanged with the Casimir SDK.
 */

export interface OfflineExportStep {
  /**
   * Zero-based frame index used by OfflineExportStep.
   */

  readonly frameIndex: number;
  /**
   * Timeline position in seconds.
   */

  readonly timeSec: number;
  /**
   * Numeric dt parameter retained by OfflineExportStep.
   */

  readonly dt: number;
  /**
   * Numeric recorded frames parameter retained by OfflineExportStep.
   */

  readonly recordedFrames: number;
}

/**
 * Reports offline export result values returned by the operation.
 */

export interface OfflineExportResult extends RecorderStats {
  /**
   * Text identifying output path for OfflineExportResult.
   */

  readonly outputPath: string;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Frame rate in frames per second.
   */

  readonly fps: number;
  /**
   * Selection for codec accepted by OfflineExportResult.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * Numeric total frames parameter retained by OfflineExportResult.
   */

  readonly totalFrames: number;
  /**
   * Numeric warmup frames parameter retained by OfflineExportResult.
   */

  readonly warmupFrames: number;
  /**
   * Numeric recorded frames parameter retained by OfflineExportResult.
   */

  readonly recordedFrames: number;
  /**
   * Number of audio track values represented by OfflineExportResult.
   */

  readonly audioTrackCount: number;
  /**
   * elapsed wall time in milliseconds.
   */

  readonly elapsedWallMs: number;
  /**
   * Numeric effective export FPS parameter retained by OfflineExportResult.
   */

  readonly effectiveExportFps: number;
  /**
   * Numeric raf callbacks suppressed parameter retained by OfflineExportResult.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Whether overlay shown is enabled for OfflineExportResult.
   */

  readonly overlayShown: boolean;
  /**
   * Controls whether OfflineExportResult uses celled.
   */

  readonly cancelled: boolean;
  /**
   * Structured recorder stats value retained by OfflineExportResult.
   */

  readonly recorderStats: RecorderStats;
  /**
   * Numeric GPU error parameter retained by OfflineExportResult.
   */

  readonly gpuError: { readonly seq: number; readonly message?: string };
}

/**
 * Configuration values accepted by offline exporter.
 */

export interface OfflineExporterOptions {
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  width?: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  height?: number;
  /**
   * Frame rate in frames per second.
   */

  fps?: number;
  /**
   * Selection for codec accepted by OfflineExporterOptions.
   */

  codec?: 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  /**
   * Numeric bitrate mbps parameter retained by OfflineExporterOptions.
   */

  bitrateMbps?: number;
  /**
   * Text identifying output path for OfflineExporterOptions.
   */

  outputPath?: string;
  /**
   * Text identifying output URI for OfflineExporterOptions.
   */

  outputUri?: string;
  /**
   * Numeric warmup frames parameter retained by OfflineExporterOptions.
   */

  warmupFrames?: number;
  /**
   * Ordered audio tracks values consumed by OfflineExporterOptions.
   */

  audioTracks?: readonly OfflineAudioTrack[];
  /**
   * Structured audio track value retained by OfflineExporterOptions.
   */

  audioTrack?: OfflineAudioTrack;
  /**
   * Structured physics world value retained by OfflineExporterOptions.
   */

  physicsWorld?: OfflineExporterPhysics;
  /**
   * Whether on step is enabled for OfflineExporterOptions.
   */

  onStep?: (step: {
    frameIndex: number;
    timeSec: number;
    dt: number;
    isWarmup: boolean;
  }) => void;
  /**
   * Structured GPU value retained by OfflineExporterOptions.
   */

  gpu?: NativeGpuDevice;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: NativeGpuDevice;
  /**
   * Text identifying overlay title for OfflineExporterOptions.
   */

  overlayTitle?: string;
  /**
   * Whether show progress overlay is enabled for OfflineExporterOptions.
   */

  showProgressOverlay?: boolean;
  /**
   * Whether pause page raf is enabled for OfflineExporterOptions.
   */

  pausePageRaf?: boolean;
}

/**
 * Configuration values accepted by offline render range.
 */

export interface OfflineRenderRangeOptions {
  /**
   * Numeric frames parameter retained by OfflineRenderRangeOptions.
   */

  frames?: number;
  /**
   * Numeric total frames parameter retained by OfflineRenderRangeOptions.
   */

  totalFrames?: number;
  /**
   * Duration in seconds.
   */

  durationSec?: number;
  /**
   * Numeric on progress parameter retained by OfflineRenderRangeOptions.
   */

  onProgress?: (progress: {
    completedFrames: number;
    totalFrames: number;
    frameIndex: number;
  }) => void;
}

/**
 * Describes offline record target renderer data exchanged with the Casimir SDK.
 */

export interface OfflineRecordTargetRenderer {
  /**
   * Controls whether OfflineRecordTargetRenderer uses native.
   */

  readonly isNative?: boolean;
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Numeric pixel ratio parameter retained by OfflineRecordTargetRenderer.
   */

  readonly pixelRatio?: number;
  /**
   * Numeric render scale parameter retained by OfflineRecordTargetRenderer.
   */

  readonly renderScale?: number;
  /**
   * Sets the pixel ratio represented by this OfflineRecordTargetRenderer.
   * @param {number} ratio - Numeric ratio parameter retained by this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setPixelRatio?(ratio: number): this;
  /**
   * Sets the size represented by this OfflineRecordTargetRenderer.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @param {boolean} [updateStyle] - Whether update style is enabled for this operation.
   * @returns {this} Returns this instance for method chaining.
   */
  setSize(width: number, height: number, updateStyle?: boolean): this;
  /**
   * Sets the render scale represented by this OfflineRecordTargetRenderer.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {this} Returns this instance for method chaining.
   */
  setRenderScale?(scale: number): this;
  /**
   * Sets the simulation time represented by this OfflineRecordTargetRenderer.
   * @param {number} seconds - Duration or time value in seconds.
   * @returns {this} Returns this instance for method chaining.
   */
  setSimulationTime?(seconds: number): this;
  /**
   * Returns the record target represented by this OfflineRecordTargetRenderer.
   * @returns {{ readonly handle: number } | null} Returns the { readonly handle: number } value, or null when unavailable.
   */
  getRecordTarget(): { readonly handle: number } | null;
  /**
   * Invokes the render operation on OfflineRecordTargetRenderer.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {Camera} camera - Structured camera value retained by this operation.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  /**
   * Returns the y for OfflineRecordTargetRenderer.
   * @param {Scene} [scene] - Structured scene value retained by this operation.
   * @returns {Promise<boolean>} Resolves with the boolean result.
   */
  ready?(scene?: Scene): Promise<boolean>;
}

/**
 * Deterministic hardware-video exporter.
 */

export class OfflineExporter {
  /**
   * Creates an OfflineExporter; supplied values configure renderer, scene, camera, options.
   * @param {OfflineRecordTargetRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Structured scene value retained by this operation.
   * @param {Camera} camera - Structured camera value retained by this operation.
   * @param {OfflineExporterOptions} options - Options controlling this operation.
   */
  constructor(
    renderer: OfflineRecordTargetRenderer,
    scene: Scene,
    camera: Camera,
    options: OfflineExporterOptions,
  );
  /**
   * Width in the coordinate space used by the owning declaration.
   */

  readonly width: number;
  /**
   * Height in the coordinate space used by the owning declaration.
   */

  readonly height: number;
  /**
   * Frame rate in frames per second.
   */

  readonly fps: number;
  /**
   * Selection for codec accepted by OfflineExporter.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * Text identifying output path for OfflineExporter.
   */

  readonly outputPath: string;
  /**
   * Controls whether OfflineExporter uses native.
   */

  readonly isNative: boolean;
  /**
   * Structured recorder stats value retained by OfflineExporter.
   */

  readonly recorderStats: Readonly<RecorderStats>;
  /**
   * Controls whether OfflineExporter uses celled.
   */

  readonly cancelled: boolean;
  /**
   * Numeric raf callbacks suppressed parameter retained by OfflineExporter.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Zero-based frame index used by OfflineExporter.
   */

  frameIndex: number;
  /**
   * Timeline position in seconds.
   */

  timeSec: number;
  /**
   * Numeric recorded frames parameter retained by OfflineExporter.
   */

  recordedFrames: number;
  /**
   * Invokes the start operation on OfflineExporter.
   * @returns {Promise<this>} Resolves with the this result.
   */
  start(): Promise<this>;
  /**
   * Updates frame on OfflineExporter.
   * @param {number} [dt] - Numeric dt parameter retained by this operation.
   * @returns {OfflineExportStep} Returns the OfflineExportStep value produced by the member.
   */
  stepFrame(dt?: number): OfflineExportStep;
  /**
   * Invokes the finish operation on OfflineExporter.
   * @returns {Promise<RecorderStats & { gpuError: { seq: number } }>} Resolves with the RecorderStats & { gpuError: { seq: number } } result.
   */
  finish(): Promise<RecorderStats & { gpuError: { seq: number } }>;
  /**
   * Invokes the render range operation on OfflineExporter.
   * @param {OfflineRenderRangeOptions} [options] - Options controlling this operation.
   * @returns {Promise<OfflineExportResult>} Resolves with the OfflineExportResult result.
   */
  renderRange(options?: OfflineRenderRangeOptions): Promise<OfflineExportResult>;
  /**
   * Tests whether cancel holds for OfflineExporter.
   * @returns {Promise<void>} Resolves with the void result.
   */
  cancel(): Promise<void>;
  /**
   * Releases native resources held by this OfflineExporter.
   * @returns {Promise<void>} Resolves with the void result.
   */
  dispose(): Promise<void>;
}

export default OfflineExporter;
