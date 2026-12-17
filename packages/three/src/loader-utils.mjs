/**
 * Helpers for decoding text, finding base URLs, and resolving resource paths.
 * @type {Readonly<Record<string, number | string | boolean | null>>}
 */
export const LoaderUtils = Object.freeze({
  decodeText(array) {
    if (typeof TextDecoder === 'function') return new TextDecoder().decode(array instanceof ArrayBuffer ? new Uint8Array(array) : array);
    return new TextDecoder().decode(array);
  },
  extractUrlBase(url) { const slash = String(url).lastIndexOf('/'); return slash === -1 ? './' : url.slice(0, slash + 1); },
  resolveURL(url, path) { if (!path || /^(https?:|data:|blob:|\/)/.test(url)) return url; return path + url; },
});
