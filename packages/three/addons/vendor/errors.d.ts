/**
 * Error raised when a feature requires a different graphics backend.
 */

export class UnsupportedBackendError extends Error {
  /**
   * Structured code value retained by UnsupportedBackendError.
   */

  readonly code: 'UNSUPPORTED_BACKEND';
  /**
   * Text identifying feature for UnsupportedBackendError.
   */

  readonly feature: string;
  /**
   * Text identifying backend for UnsupportedBackendError.
   */

  readonly backend: string;
  /**
   * Creates an UnsupportedBackendError; supplied values configure feature, backend, expected.
   * @param {string} feature - Text identifying feature for this operation.
   * @param {string} [backend] - Text identifying backend for this operation.
   * @param {string} [expected] - Text identifying expected for this operation.
   */
  constructor(feature: string, backend?: string, expected?: string);
}
/**
 * Error raised when the active adapter lacks a required capability.
 */

export class UnsupportedCapabilityError extends Error {
  /**
   * Structured code value retained by UnsupportedCapabilityError.
   */

  readonly code: 'UNSUPPORTED_CAPABILITY';
  /**
   * Text identifying feature for UnsupportedCapabilityError.
   */

  readonly feature: string;
  /**
   * Text identifying reason for UnsupportedCapabilityError.
   */

  readonly reason: string;
  /**
   * Creates an UnsupportedCapabilityError; supplied values configure feature, reason.
   * @param {string} feature - Text identifying feature for this operation.
   * @param {string} [reason] - Text identifying reason for this operation.
   */
  constructor(feature: string, reason?: string);
}
/**
 * Error raised when an effect lacks required G-buffer guides.
 */

export class MissingGuideBufferError extends Error {
  /**
   * Structured code value retained by MissingGuideBufferError.
   */

  readonly code: 'MISSING_GBUFFER_GUIDE';
  /**
   * Text identifying feature for MissingGuideBufferError.
   */

  readonly feature: string;
  /**
   * Text identifying missing for MissingGuideBufferError.
   */

  readonly missing: string[];
  /**
   * Creates a MissingGuideBufferError; supplied values configure feature, missing.
   * @param {string} feature - Text identifying feature for this operation.
   * @param {string[]} [missing] - Text identifying missing for this operation.
   */
  constructor(feature: string, missing?: string[]);
}
