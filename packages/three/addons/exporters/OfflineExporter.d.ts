/**
 * Names the json value values used by the Casimir SDK.
 */

export type JsonValue = string | number | boolean | bigint | null | undefined | JsonValue[] | object;
import type { RecorderStats } from '@casimir-gpu/gpu';

/**
 * Defines the fields required to configure or inspect offline audio track.
 */

export interface OfflineAudioTrack {
  /**
   * The uri setting or value used by OfflineAudioTrack.
   */

  uri?: string;
  /**
   * The asset uri setting or value used by OfflineAudioTrack.
   */

  assetUri?: string;
  /**
   * The start sec setting or value used by OfflineAudioTrack.
   */

  startSec?: number;
  /**
   * The volume setting or value used by OfflineAudioTrack.
   */

  volume?: number;
  /**
   * The loop setting or value used by OfflineAudioTrack.
   */

  loop?: boolean;
}

/**
 * Defines the fields required to configure or inspect offline export step.
 */

export interface OfflineExportStep {
  /**
   * The frame index setting or value used by OfflineExportStep.
   */

  readonly frameIndex: number;
  /**
   * The time sec setting or value used by OfflineExportStep.
   */

  readonly timeSec: number;
  /**
   * The dt setting or value used by OfflineExportStep.
   */

  readonly dt: number;
  /**
   * The recorded frames setting or value used by OfflineExportStep.
   */

  readonly recordedFrames: number;
}

/**
 * Defines the fields required to configure or inspect offline export result.
 */

export interface OfflineExportResult extends RecorderStats {
  /**
   * The output path setting or value used by OfflineExportResult.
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
   * The fps setting or value used by OfflineExportResult.
   */

  readonly fps: number;
  /**
   * The codec setting or value used by OfflineExportResult.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * The total frames setting or value used by OfflineExportResult.
   */

  readonly totalFrames: number;
  /**
   * The warmup frames setting or value used by OfflineExportResult.
   */

  readonly warmupFrames: number;
  /**
   * The recorded frames setting or value used by OfflineExportResult.
   */

  readonly recordedFrames: number;
  /**
   * The audio track count setting or value used by OfflineExportResult.
   */

  readonly audioTrackCount: number;
  /**
   * The elapsed wall ms setting or value used by OfflineExportResult.
   */

  readonly elapsedWallMs: number;
  /**
   * The effective export fps setting or value used by OfflineExportResult.
   */

  readonly effectiveExportFps: number;
  /**
   * The raf callbacks suppressed setting or value used by OfflineExportResult.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * The overlay shown setting or value used by OfflineExportResult.
   */

  readonly overlayShown: boolean;
  /**
   * Controls whether OfflineExportResult uses celled.
   */

  readonly cancelled: boolean;
  /**
   * The recorder stats setting or value used by OfflineExportResult.
   */

  readonly recorderStats: RecorderStats;
  /**
   * The gpu error setting or value used by OfflineExportResult.
   */

  readonly gpuError: { readonly seq: number; readonly message?: string };
}

/**
 * Defines the fields required to configure or inspect offline exporter options.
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
   * The fps setting or value used by OfflineExporterOptions.
   */

  fps?: number;
  /**
   * The codec setting or value used by OfflineExporterOptions.
   */

  codec?: 'h264' | 'hevc' | 'hevc-10bit' | 'hevc10';
  /**
   * The bitrate mbps setting or value used by OfflineExporterOptions.
   */

  bitrateMbps?: number;
  /**
   * The output path setting or value used by OfflineExporterOptions.
   */

  outputPath?: string;
  /**
   * The output uri setting or value used by OfflineExporterOptions.
   */

  outputUri?: string;
  /**
   * The warmup frames setting or value used by OfflineExporterOptions.
   */

  warmupFrames?: number;
  /**
   * The audio tracks setting or value used by OfflineExporterOptions.
   */

  audioTracks?: readonly OfflineAudioTrack[];
  /**
   * The audio track setting or value used by OfflineExporterOptions.
   */

  audioTrack?: OfflineAudioTrack;
  /**
   * The physics world setting or value used by OfflineExporterOptions.
   */

  physicsWorld?: { step(deltaSeconds: number, collisionSteps?: number): JsonValue };
  /**
   * The on step setting or value used by OfflineExporterOptions.
   */

  onStep?: (step: {
    frameIndex: number;
    timeSec: number;
    dt: number;
    isWarmup: boolean;
  }) => void;
  /**
   * The gpu setting or value used by OfflineExporterOptions.
   */

  gpu?: JsonValue;
  /**
   * Native Casimir GPU device that owns and executes the resource.
   */

  device?: JsonValue;
  /**
   * The overlay title setting or value used by OfflineExporterOptions.
   */

  overlayTitle?: string;
  /**
   * The show progress overlay setting or value used by OfflineExporterOptions.
   */

  showProgressOverlay?: boolean;
  /**
   * The pause page raf setting or value used by OfflineExporterOptions.
   */

  pausePageRaf?: boolean;
}

/**
 * Defines the fields required to configure or inspect offline render range options.
 */

export interface OfflineRenderRangeOptions {
  /**
   * The frames setting or value used by OfflineRenderRangeOptions.
   */

  frames?: number;
  /**
   * The total frames setting or value used by OfflineRenderRangeOptions.
   */

  totalFrames?: number;
  /**
   * The duration sec setting or value used by OfflineRenderRangeOptions.
   */

  durationSec?: number;
  /**
   * The on progress setting or value used by OfflineRenderRangeOptions.
   */

  onProgress?: (progress: {
    completedFrames: number;
    totalFrames: number;
    frameIndex: number;
  }) => void;
}

/**
 * Defines the fields required to configure or inspect offline record target renderer.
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
   * The pixel ratio setting or value used by OfflineRecordTargetRenderer.
   */

  readonly pixelRatio?: number;
  /**
   * The render scale setting or value used by OfflineRecordTargetRenderer.
   */

  readonly renderScale?: number;
  /**
   * Sets the pixel ratio represented by this OfflineRecordTargetRenderer.
   * @param {number} ratio - Input value consumed by this operation.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  setPixelRatio?(ratio: number): JsonValue;
  /**
   * Sets the size represented by this OfflineRecordTargetRenderer.
   * @param {number} width - Width in the coordinate space used by the owning declaration.
   * @param {number} height - Height in the coordinate space used by the owning declaration.
   * @param {boolean} updateStyle - Input value consumed by this operation.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  setSize(width: number, height: number, updateStyle?: boolean): JsonValue;
  /**
   * Sets the render scale represented by this OfflineRecordTargetRenderer.
   * @param {number} scale - Scale factors applied on each axis.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  setRenderScale?(scale: number): JsonValue;
  /**
   * Sets the simulation time represented by this OfflineRecordTargetRenderer.
   * @param {number} seconds - Duration or time value in seconds.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  setSimulationTime?(seconds: number): JsonValue;
  /**
   * Returns the record target represented by this OfflineRecordTargetRenderer.
   * @returns {{ readonly handle: number } | null} Returns the result produced by the operation.
   */
  getRecordTarget(): { readonly handle: number } | null;
  /**
   * Performs render for this OfflineRecordTargetRenderer.
   * @param {JsonValue} scene - Input value consumed by this operation.
   * @param {JsonValue} camera - Input value consumed by this operation.
   * @param {number} deltaSeconds - Elapsed time in seconds.
   * @returns {JsonValue} Returns the result produced by the operation.
   */
  render(scene: JsonValue, camera: JsonValue, deltaSeconds?: number): JsonValue;
  /**
   * Performs ready for this OfflineRecordTargetRenderer.
   * @param {JsonValue} scene - Input value consumed by this operation.
   * @returns {Promise<boolean>} Returns the result produced by the operation.
   */
  ready?(scene?: JsonValue): Promise<boolean>;
}

/**
 * Deterministic hardware-video exporter.
 */

export class OfflineExporter {
  /**
   * Creates a OfflineExporter using the supplied configuration.
   * @param {OfflineRecordTargetRenderer} renderer - Casimir renderer associated with the operation.
   * @param {JsonValue} scene - Input value consumed by this operation.
   * @param {JsonValue} camera - Input value consumed by this operation.
   * @param {OfflineExporterOptions} options - Configuration consumed by this operation.
   */
  constructor(
    renderer: OfflineRecordTargetRenderer,
    scene: JsonValue,
    camera: JsonValue,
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
   * The fps setting or value used by OfflineExporter.
   */

  readonly fps: number;
  /**
   * The codec setting or value used by OfflineExporter.
   */

  readonly codec: 'h264' | 'hevc' | 'hevc-10bit';
  /**
   * The output path setting or value used by OfflineExporter.
   */

  readonly outputPath: string;
  /**
   * Controls whether OfflineExporter uses native.
   */

  readonly isNative: boolean;
  /**
   * The recorder stats setting or value used by OfflineExporter.
   */

  readonly recorderStats: Readonly<RecorderStats>;
  /**
   * Controls whether OfflineExporter uses celled.
   */

  readonly cancelled: boolean;
  /**
   * The raf callbacks suppressed setting or value used by OfflineExporter.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * The frame index setting or value used by OfflineExporter.
   */

  frameIndex: number;
  /**
   * The time sec setting or value used by OfflineExporter.
   */

  timeSec: number;
  /**
   * The recorded frames setting or value used by OfflineExporter.
   */

  recordedFrames: number;
  /**
   * Performs start for this OfflineExporter.
   * @returns {Promise<this>} Returns the result produced by the operation.
   */
  start(): Promise<this>;
  /**
   * Performs step frame for this OfflineExporter.
   * @param {number} dt - Input value consumed by this operation.
   * @returns {OfflineExportStep} Returns the result produced by the operation.
   */
  stepFrame(dt?: number): OfflineExportStep;
  /**
   * Performs finish for this OfflineExporter.
   * @returns {Promise<RecorderStats & { gpuError: { seq: number } }>} Returns the result produced by the operation.
   */
  finish(): Promise<RecorderStats & { gpuError: { seq: number } }>;
  /**
   * Performs render range for this OfflineExporter.
   * @param {OfflineRenderRangeOptions} options - Configuration consumed by this operation.
   * @returns {Promise<OfflineExportResult>} Returns the result produced by the operation.
   */
  renderRange(options?: OfflineRenderRangeOptions): Promise<OfflineExportResult>;
  /**
   * Performs cancel for this OfflineExporter.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  cancel(): Promise<void>;
  /**
   * Releases native resources held by this OfflineExporter.
   * @returns {Promise<void>} Returns the result produced by the operation.
   */
  dispose(): Promise<void>;
}

export default OfflineExporter;
