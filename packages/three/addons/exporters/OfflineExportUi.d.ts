/**
 * Configuration values accepted by offline export ui.
 */

export interface OfflineExportUiOptions {
  /**
   * Text associated with the owning declaration.
   */

  title?: string;
  /**
   * Boolean option for the owning declaration.
   */

  showOverlay?: boolean;
  /**
   * Boolean option for the owning declaration.
   */

  pauseAnimationFrames?: boolean;
}

/**
 * Related data structure.
 */

export interface OfflineExportProgress {
  /**
   * Text associated with the owning declaration.
   */

  message?: string;
  /**
   * Numeric value stored by the owning declaration.
   */

  current?: number;
  /**
   * Numeric value stored by the owning declaration.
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
   * Initializes a new instance with the supplied configuration.
   * @param {OfflineExportUiOptions} [options] - Options controlling this operation.
   */
  constructor(options?: OfflineExportUiOptions);
  /**
   * Text associated with the owning declaration.
   */

  readonly title: string;
  /**
   * Boolean option for the owning declaration.
   */

  readonly overlayShown: boolean;
  /**
   * Numeric value stored by the owning declaration.
   */

  readonly rafCallbacksSuppressed: number;
  /**
   * Performs the operation declared by this signature.
   * @param {string} [message] - Text input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  open(message?: string): void;
  /**
   * Updates the  state of this OfflineExportUi.
   * @param {OfflineExportProgress} [progress] - Input accepted by this operation.
   * @returns {void} Completes without returning a value.
   */
  update(progress?: OfflineExportProgress): void;
  /**
   * Performs the operation declared by this signature.
   * @returns {void} Completes without returning a value.
   */
  close(): void;
}

export default OfflineExportUi;
