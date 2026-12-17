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
 * Related data structure.
 */

export interface OfflineAudioTrack {
  /**
   * Text associated with the owning declaration.
   */

  uri?: string;
  /**
   * Text associated with the owning declaration.
   */

  assetUri?: string;
  /**
   * Start offset in seconds.
   */

  startSec?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  volume?: number;
  /**
   * Boolean state for the owning declaration.
   */

  loop?: boolean;
}

/**
 * Related data structure.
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
   * Numeric value stored by the owning declaration.
   */

  readonly dt: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly recordedFrames: number;
}

/**
 * Result returned by this operation.
 */

export interface OfflineExportResult extends RecorderStats {
  /**
   * Text associated with the owning declaration.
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
   * Selected value carried by the owning declaration.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly totalFrames: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly warmupFrames: number;
  /**
   * Numeric value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  readonly effectiveExportFps: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Boolean option for the owning declaration.
   */

  readonly overlayShown: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  readonly cancelled: boolean;
  /**
   * Value stored by the owning declaration.
   */

  readonly recorderStats: RecorderStats;
  /**
   * Numeric value stored by the owning declaration.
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
   * Selected value carried by the owning declaration.
   */

  codec?: 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  /**
   * Numeric value stored by the owning declaration.
   */

  bitrateMbps?: number;
  /**
   * Text associated with the owning declaration.
   */

  outputPath?: string;
  /**
   * Text associated with the owning declaration.
   */

  outputUri?: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  warmupFrames?: number;
  /**
   * Ordered values used by the owning declaration.
   */

  audioTracks?: readonly OfflineAudioTrack[];
  /**
   * Value stored by the owning declaration.
   */

  audioTrack?: OfflineAudioTrack;
  /**
   * Value stored by the owning declaration.
   */

  physicsWorld?: OfflineExporterPhysics;
  /**
   * Boolean option for the owning declaration.
   */

  onStep?: (step: {
    frameIndex: number;
    timeSec: number;
    dt: number;
    isWarmup: boolean;
  }) => void;
  /**
   * Value stored by the owning declaration.
   */

  gpu?: NativeGpuDevice;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: NativeGpuDevice;
  /**
   * Text associated with the owning declaration.
   */

  overlayTitle?: string;
  /**
   * Boolean option for the owning declaration.
   */

  showProgressOverlay?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  pausePageRaf?: boolean;
}

/**
 * Configuration values accepted by offline render range.
 */

export interface OfflineRenderRangeOptions {
  /**
   * Numeric value stored by the owning declaration.
   */

  frames?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  totalFrames?: number;
  /**
   * Duration in seconds.
   */

  durationSec?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  onProgress?: (progress: {
    completedFrames: number;
    totalFrames: number;
    frameIndex: number;
  }) => void;
}

/**
 * Related data structure.
 */

export interface OfflineRecordTargetRenderer {
  /**
   * Boolean option for the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  readonly pixelRatio?: number;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly renderScale?: number;
  /**
   * Sets the pixel ratio represented by this OfflineRecordTargetRenderer.
   * @param {number} ratio - Numeric input accepted by this operation.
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
   * Performs the operation declared by this signature.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {Camera} camera - Input accepted by this operation.
   * @param {number} [deltaSeconds] - Elapsed time in seconds.
   * @returns {boolean} Reports whether the condition or operation succeeded.
   */
  render(scene: Scene, camera: Camera, deltaSeconds?: number): boolean;
  /**
   * Returns the y for OfflineRecordTargetRenderer.
   * @param {Scene} [scene] - Input accepted by this operation.
   * @returns {Promise<boolean>} Resolves with the boolean result.
   */
  ready?(scene?: Scene): Promise<boolean>;
}

/**
 * Deterministic hardware-video exporter.
 */

export class OfflineExporter {
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {OfflineRecordTargetRenderer} renderer - Casimir renderer associated with the operation.
   * @param {Scene} scene - Input accepted by this operation.
   * @param {Camera} camera - Input accepted by this operation.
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
   * Selected value carried by the owning declaration.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * Text associated with the owning declaration.
   */

  readonly outputPath: string;
  /**
   * Boolean option for the owning declaration.
   */

  readonly isNative: boolean;
  /**
   * Value stored by the owning declaration.
   */

  readonly recorderStats: Readonly<RecorderStats>;
  /**
   * Boolean option for the owning declaration.
   */

  readonly cancelled: boolean;
  /**
   * Numeric value stored by the owning declaration.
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
   * Numeric value stored by the owning declaration.
   */

  recordedFrames: number;
  /**
   * Performs the operation declared by this signature.
   * @returns {Promise<this>} Resolves with the this result.
   */
  start(): Promise<this>;
  /**
   * Updates frame on OfflineExporter.
   * @param {number} [dt] - Numeric input accepted by this operation.
   * @returns {OfflineExportStep} Returns the OfflineExportStep value produced by the member.
   */
  stepFrame(dt?: number): OfflineExportStep;
  /**
   * Performs the operation declared by this signature.
   * @returns {Promise<RecorderStats & { gpuError: { seq: number } }>} Resolves with the RecorderStats & { gpuError: { seq: number } } result.
   */
  finish(): Promise<RecorderStats & { gpuError: { seq: number } }>;
  /**
   * Performs the operation declared by this signature.
   * @param {OfflineRenderRangeOptions} [options] - Options controlling this operation.
   * @returns {Promise<OfflineExportResult>} Resolves with the OfflineExportResult result.
   */
  renderRange(options?: OfflineRenderRangeOptions): Promise<OfflineExportResult>;
  /**
   * Returns the boolean result of this operation.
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
