/**
 * Configuration values accepted by offline export ui.
 */

export interface OfflineExportUiOptions {
  /**
   * Text identifying title for OfflineExportUiOptions.
   */

  title?: string;
  /**
   * Whether show overlay is enabled for OfflineExportUiOptions.
   */

  showOverlay?: boolean;
  /**
   * Whether pause animation frames is enabled for OfflineExportUiOptions.
   */

  pauseAnimationFrames?: boolean;
}

/**
 * Describes offline export progress data exchanged with the Casimir SDK.
 */

export interface OfflineExportProgress {
  /**
   * Text identifying message for OfflineExportProgress.
   */

  message?: string;
  /**
   * Numeric current parameter retained by OfflineExportProgress.
   */

  current?: number;
  /**
   * Numeric total parameter retained by OfflineExportProgress.
   */

  total?: number;
  /**
   * indeterminate bound used by OfflineExportProgress.
   */

  indeterminate?: boolean;
  /**
   * elapsed time in milliseconds.
   */

  elapsedMs?: number;
}

/**
 * Optional DOM progress surface and requestAnimationFrame gate for export.
 */

export class OfflineExportUi {
  /**
   * Creates an OfflineExportUi; supplied values configure options.
   * @param {OfflineExportUiOptions} [options] - Options controlling this operation.
   */
  constructor(options?: OfflineExportUiOptions);
  /**
   * Text identifying title for OfflineExportUi.
   */

  readonly title: string;
  /**
   * Whether overlay shown is enabled for OfflineExportUi.
   */

  readonly overlayShown: boolean;
  /**
   * Numeric raf callbacks suppressed parameter retained by OfflineExportUi.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Invokes the open operation on OfflineExportUi.
   * @param {string} [message] - Text identifying message for this operation.
   * @returns {void} Completes without returning a value.
   */
  open(message?: string): void;
  /**
   * Updates the  state of this OfflineExportUi.
   * @param {OfflineExportProgress} [progress] - Structured progress value retained by this operation.
   * @returns {void} Completes without returning a value.
   */
  update(progress?: OfflineExportProgress): void;
  /**
   * Invokes the close operation on OfflineExportUi.
   * @returns {void} Completes without returning a value.
   */
  close(): void;
}

export default OfflineExportUi;
