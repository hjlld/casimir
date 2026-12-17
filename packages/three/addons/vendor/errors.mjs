export class UnsupportedBackendError extends Error {
  constructor(feature, backend, expected = 'metal') {
    super(`${feature} is unavailable on the ${backend || 'unknown'} backend; ${expected} hardware support is required`);
    this.name = 'UnsupportedBackendError';
    this.code = 'UNSUPPORTED_BACKEND';
    this.feature = feature;
    this.backend = backend || 'unknown';
  }
}

export class UnsupportedCapabilityError extends Error {
  constructor(feature, reason = 'The GPU did not report this capability') {
    super(`${feature} is not supported: ${reason}`);
    this.name = 'UnsupportedCapabilityError';
    this.code = 'UNSUPPORTED_CAPABILITY';
    this.feature = feature;
    this.reason = reason;
  }
}

export class MissingGuideBufferError extends Error {
  constructor(feature, missing = []) {
    super(`${feature} requires G-Buffer guides: ${missing.join(', ') || 'unavailable'}`);
    this.name = 'MissingGuideBufferError';
    this.code = 'MISSING_GBUFFER_GUIDE';
    this.feature = feature;
    this.missing = [...missing];
  }
}
