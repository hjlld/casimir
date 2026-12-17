export class UnsupportedBackendError extends Error {
  readonly code: 'UNSUPPORTED_BACKEND'; readonly feature: string; readonly backend: string;
  constructor(feature: string, backend?: string, expected?: string);
}
export class UnsupportedCapabilityError extends Error {
  readonly code: 'UNSUPPORTED_CAPABILITY'; readonly feature: string; readonly reason: string;
  constructor(feature: string, reason?: string);
}
export class MissingGuideBufferError extends Error {
  readonly code: 'MISSING_GBUFFER_GUIDE'; readonly feature: string; readonly missing: string[];
  constructor(feature: string, missing?: string[]);
}
