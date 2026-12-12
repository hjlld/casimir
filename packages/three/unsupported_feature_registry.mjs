const MAX_SIGNALS = 256;

function freezeSignal(signal) {
  return Object.freeze({
    code: 'UnsupportedFeatureSignal',
    featureKey: String(signal.featureKey || 'unknown'),
    detail: String(signal.detail || ''),
    phase: String(signal.phase || 'runtime'),
    objectType: signal.objectType ? String(signal.objectType) : '',
    materialType: signal.materialType ? String(signal.materialType) : '',
    frame: Number.isFinite(signal.frame) ? Number(signal.frame) : 0,
    timestampMs: Number.isFinite(signal.timestampMs)
      ? Number(signal.timestampMs)
      : 0,
  });
}

export class UnsupportedFeatureRegistry {
  constructor(emit = null) {
    this._emit = typeof emit === 'function' ? emit : null;
    this._keys = new Set();
    this._signals = [];
    this.signalCount = 0;
  }

  emit(featureKey, detail, extra = {}) {
    const signal = freezeSignal({
      ...extra,
      featureKey,
      detail,
      timestampMs:
        extra.timestampMs ??
        globalThis.performance?.now?.() ??
        Date.now(),
    });
    const dedupeKey = [
      signal.featureKey,
      signal.phase,
      signal.detail,
      signal.objectType,
      signal.materialType,
    ].join('|');
    if (this._keys.has(dedupeKey)) return signal;
    this._keys.add(dedupeKey);
    this.signalCount++;
    this._signals.push(signal);
    if (this._signals.length > MAX_SIGNALS) this._signals.shift();
    try {
      this._emit?.(signal);
    } catch {}
    return signal;
  }

  get signals() {
    return [...this._signals];
  }
}
