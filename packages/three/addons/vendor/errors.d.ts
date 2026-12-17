/**
 * Error raised when a feature requires a different graphics backend.
 */

export class UnsupportedBackendError extends Error {
  /**
   * The code setting or value used by UnsupportedBackendError.
   */

  readonly code: 'UNSUPPORTED_BACKEND';
  /**
   * The feature setting or value used by UnsupportedBackendError.
   */

  readonly feature: string;
  /**
   * The backend setting or value used by UnsupportedBackendError.
   */

  readonly backend: string;
  /**
   * Creates a UnsupportedBackendError using the supplied configuration.
   * @param {string} feature - Input value consumed by this operation.
   * @param {string} backend - Input value consumed by this operation.
   * @param {string} expected - Input value consumed by this operation.
   */
  constructor(feature: string, backend?: string, expected?: string);
}
/**
 * Error raised when the active adapter lacks a required capability.
 */

export class UnsupportedCapabilityError extends Error {
  /**
   * The code setting or value used by UnsupportedCapabilityError.
   */

  readonly code: 'UNSUPPORTED_CAPABILITY';
  /**
   * The feature setting or value used by UnsupportedCapabilityError.
   */

  readonly feature: string;
  /**
   * The reason setting or value used by UnsupportedCapabilityError.
   */

  readonly reason: string;
  /**
   * Creates a UnsupportedCapabilityError using the supplied configuration.
   * @param {string} feature - Input value consumed by this operation.
   * @param {string} reason - Input value consumed by this operation.
   */
  constructor(feature: string, reason?: string);
}
/**
 * Error raised when an effect lacks required G-buffer guides.
 */

export class MissingGuideBufferError extends Error {
  /**
   * The code setting or value used by MissingGuideBufferError.
   */

  readonly code: 'MISSING_GBUFFER_GUIDE';
  /**
   * The feature setting or value used by MissingGuideBufferError.
   */

  readonly feature: string;
  /**
   * The missing setting or value used by MissingGuideBufferError.
   */

  readonly missing: string[];
  /**
   * Creates a MissingGuideBufferError using the supplied configuration.
   * @param {string} feature - Input value consumed by this operation.
   * @param {string[]} missing - Input value consumed by this operation.
   */
  constructor(feature: string, missing?: string[]);
}
