/**
 * Defines the fields required to configure or inspect offline export ui options.
 */

export interface OfflineExportUiOptions {
  /**
   * The title setting or value used by OfflineExportUiOptions.
   */

  title?: string;
  /**
   * The show overlay setting or value used by OfflineExportUiOptions.
   */

  showOverlay?: boolean;
  /**
   * The pause animation frames setting or value used by OfflineExportUiOptions.
   */

  pauseAnimationFrames?: boolean;
}

/**
 * Defines the fields required to configure or inspect offline export progress.
 */

export interface OfflineExportProgress {
  /**
   * The message setting or value used by OfflineExportProgress.
   */

  message?: string;
  /**
   * The current setting or value used by OfflineExportProgress.
   */

  current?: number;
  /**
   * The total setting or value used by OfflineExportProgress.
   */

  total?: number;
  /**
   * The indeterminate setting or value used by OfflineExportProgress.
   */

  indeterminate?: boolean;
  /**
   * The elapsed ms setting or value used by OfflineExportProgress.
   */

  elapsedMs?: number;
}

/**
 * Optional DOM progress surface and requestAnimationFrame gate for export.
 */

export class OfflineExportUi {
  /**
   * Creates a OfflineExportUi using the supplied configuration.
   * @param {OfflineExportUiOptions} options - Configuration consumed by this operation.
   */
  constructor(options?: OfflineExportUiOptions);
  /**
   * The title setting or value used by OfflineExportUi.
   */

  readonly title: string;
  /**
   * The overlay shown setting or value used by OfflineExportUi.
   */

  readonly overlayShown: boolean;
  /**
   * The raf callbacks suppressed setting or value used by OfflineExportUi.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Performs open for this OfflineExportUi.
   * @param {string} message - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  open(message?: string): void;
  /**
   * Updates the  state of this OfflineExportUi.
   * @param {OfflineExportProgress} progress - Input value consumed by this operation.
   * @returns {void} Completes without returning a value.
   */
  update(progress?: OfflineExportProgress): void;
  /**
   * Performs close for this OfflineExportUi.
   * @returns {void} Completes without returning a value.
   */
  close(): void;
}

export default OfflineExportUi;
