/**
 * Error raised when a feature requires a different graphics backend.
 */

export class UnsupportedBackendError extends Error {
  /**
   * Value stored by the owning declaration.
   */

  readonly code: 'UNSUPPORTED_BACKEND';
  /**
   * Text associated with the owning declaration.
   */

  readonly feature: string;
  /**
   * Text associated with the owning declaration.
   */

  readonly backend: string;
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {string} feature - Text input accepted by this operation.
   * @param {string} [backend] - Text input accepted by this operation.
   * @param {string} [expected] - Text input accepted by this operation.
   */
  constructor(feature: string, backend?: string, expected?: string);
}
/**
 * Error raised when the active adapter lacks a required capability.
 */

export class UnsupportedCapabilityError extends Error {
  /**
   * Value stored by the owning declaration.
   */

  readonly code: 'UNSUPPORTED_CAPABILITY';
  /**
   * Text associated with the owning declaration.
   */

  readonly feature: string;
  /**
   * Text associated with the owning declaration.
   */

  readonly reason: string;
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {string} feature - Text input accepted by this operation.
   * @param {string} [reason] - Text input accepted by this operation.
   */
  constructor(feature: string, reason?: string);
}
/**
 * Error raised when an effect lacks required G-buffer guides.
 */

export class MissingGuideBufferError extends Error {
  /**
   * Value stored by the owning declaration.
   */

  readonly code: 'MISSING_GBUFFER_GUIDE';
  /**
   * Text associated with the owning declaration.
   */

  readonly feature: string;
  /**
   * Text associated with the owning declaration.
   */

  readonly missing: string[];
  /**
   * Initializes a new instance with the supplied configuration.
   * @param {string} feature - Text input accepted by this operation.
   * @param {string[]} [missing] - Text input accepted by this operation.
   */
  constructor(feature: string, missing?: string[]);
}
