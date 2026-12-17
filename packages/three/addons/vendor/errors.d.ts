/**
 * Error raised when a feature requires a different graphics backend.
 */

export class UnsupportedBackendError extends Error {
  /**
   * Current value of `code`.
   */

  readonly code: 'UNSUPPORTED_BACKEND';
  /**
   * Text identifier or label for `feature`.
   */

  readonly feature: string;
  /**
   * Graphics backend selected for the resource or operation.
   */

  readonly backend: string;
  /**
   * Creates an instance configured by the supplied values.
   * @param {string} feature - Value supplied for `feature`.
   * @param {string} [backend] - Value supplied for `backend`.
   * @param {string} [expected] - Value supplied for `expected`.
   */
  constructor(feature: string, backend?: string, expected?: string);
}
/**
 * Error raised when the active adapter lacks a required capability.
 */

export class UnsupportedCapabilityError extends Error {
  /**
   * Current value of `code`.
   */

  readonly code: 'UNSUPPORTED_CAPABILITY';
  /**
   * Text identifier or label for `feature`.
   */

  readonly feature: string;
  /**
   * Text identifier or label for `reason`.
   */

  readonly reason: string;
  /**
   * Creates an instance configured by the supplied values.
   * @param {string} feature - Value supplied for `feature`.
   * @param {string} [reason] - Value supplied for `reason`.
   */
  constructor(feature: string, reason?: string);
}
/**
 * Error raised when an effect lacks required G-buffer guides.
 */

export class MissingGuideBufferError extends Error {
  /**
   * Current value of `code`.
   */

  readonly code: 'MISSING_GBUFFER_GUIDE';
  /**
   * Text identifier or label for `feature`.
   */

  readonly feature: string;
  /**
   * Text identifier or label for `missing`.
   */

  readonly missing: string[];
  /**
   * Creates an instance configured by the supplied values.
   * @param {string} feature - Value supplied for `feature`.
   * @param {string[]} [missing] - Value supplied for `missing`.
   */
  constructor(feature: string, missing?: string[]);
}
