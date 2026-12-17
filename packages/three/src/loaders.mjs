import { EventDispatcher } from './events.mjs';
import { LoaderUtils } from './loader-utils.mjs';
import { Texture } from './materials.mjs';

/**
 * Shared cache for loaded resource data.
 * @type {Record<string, number | string | boolean | null>}
 */
export const Cache = {
  enabled: false, files: new Map(),
  add(key, file) { if (this.enabled) this.files.set(key, file); },
  get(key) { return this.files.get(key); }, remove(key) { this.files.delete(key); },
  clear() { this.files.clear(); },
};
/** Coordinates completion callbacks and URL resolution for related loads. */
export class LoadingManager {
    /**
     * Creates a loading manager.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onLoad] - Called when all items finish.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onError] - Error callback.
     */
  constructor(onLoad, onProgress, onError) {
    this.isLoadingManager = true; this.resolveURL = (url) => url; this.itemStart = (url) => {};
    this.onLoad = onLoad; this.onProgress = onProgress; this.onError = onError; this.itemsLoaded = 0; this.itemsTotal = 0; this.urlModifier = undefined;
  }
  /** Records a completed item and invokes the completion callback. */
  itemEnd() { this.itemsLoaded++; if (this.itemsLoaded === this.itemsTotal && this.onLoad) this.onLoad(); }
    /**
     * Reports an item error.
     * @param {string} url - Failed resource URL.
     */
  itemError(url) { this.onError?.(url); }
    /**
     * Installs a URL rewrite callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} callback - Receives and returns a URL.
     * @returns {this} This manager.
     */
  setURLModifier(callback) { this.urlModifier = callback; return this; }
    /**
     * Resolves a URL through the installed modifier.
     * @param {string} url - Resource URL.
     * @returns {string} Resolved URL.
     */
  resolveURL(url) {
    if (this.urlModifier) { const result = this.urlModifier(url); return typeof result === 'string' ? result : url; }
    return url;
  }
    /**
     * Registers a loader handler.
     * @param {RegExp} regex - Matching pattern.
     * @param {Loader} loader - Loader instance.
     * @returns {this} This manager.
     */
  addHandler(regex, loader) { return this; }
    /**
     * Removes a loader handler.
     * @param {RegExp} regex - Matching pattern.
     * @returns {this} This manager.
     */
  removeHandler(regex) { return this; }
}
/**
 * Shared loading manager used when no manager is supplied.
 * @type {LoadingManager}
 */
export const DefaultLoadingManager = new LoadingManager();
/** Base class for resource loaders. */
export class Loader {
    /**
     * Creates a loader.
     * @param {LoadingManager} [manager] - Manager for resource coordination.
     */
  constructor(manager = DefaultLoadingManager) { this.manager = manager; this.path = ''; this.resourcePath = ''; this.requestHeader = {}; this.crossOrigin = 'anonymous'; this.withCredentials = false; }
    /**
     * Starts a resource load.
     * @param {string} url - Resource URL.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onLoad] - Success callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onError] - Error callback.
     */
  load(url, onLoad, onProgress, onError) {}
    /**
     * Loads a resource as a promise.
     * @param {string} url - Resource URL.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @returns {Promise<*>} Loaded resource.
     */
  loadAsync(url, onProgress) { return new Promise((resolve, reject) => this.load(url, resolve, onProgress, reject)); }
    /**
     * Parses resource data.
     * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} data - Serialized or binary input.
     * @returns {number | string | boolean | Record<string, number | string | boolean | null> | null} Parsed result.
     */
  parse(data) { return data; }
    /**
     * Sets the base URL used for requests.
     * @param {string} path - Base path.
     * @returns {this} This loader.
     */
  setPath(path) { this.path = path; return this; }
    /**
     * Sets the base URL used for dependencies.
     * @param {string} path - Resource base path.
     * @returns {this} This loader.
     */
  setResourcePath(path) { this.resourcePath = path; return this; }
    /**
     * Merges HTTP request headers.
     * @param {Record<string, number | string | boolean | null>} header - Header values.
     * @returns {this} This loader.
     */
  setRequestHeader(header) { this.requestHeader = { ...this.requestHeader, ...header }; return this; }
    /**
     * Sets whether credentials are included in requests.
     * @param {boolean} value - Credential policy.
     * @returns {this} This loader.
     */
  setWithCredentials(value) { this.withCredentials = value; return this; }
    /**
     * Sets the cross-origin mode.
     * @param {string} value - Cross-origin value.
     * @returns {this} This loader.
     */
  setCrossOrigin(value) { this.crossOrigin = value; return this; }
}
/** Loader for raw binary files. */
export class FileLoader extends Loader {
    /**
     * Loads a file.
     * @param {string} url - File URL.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onLoad] - Receives an ArrayBuffer.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onError] - Receives load errors.
     */
  load(url, onLoad, onProgress, onError) {
    const resolved = this.manager.resolveURL(this.path + url);
    const cached = Cache.get(resolved); if (cached !== undefined) { onLoad?.(cached); return; }
    if (typeof fetch !== 'function') { onError?.(new Error('fetch is unavailable')); return; }
    fetch(resolved, { credentials: this.withCredentials ? 'include' : 'same-origin', headers: this.requestHeader })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}: ${resolved}`); return response.arrayBuffer(); })
      .then((data) => { Cache.add(resolved, data); onLoad?.(data); }).catch((error) => onError?.(error));
  }
}
/** Loader that decodes image files into ImageBitmap objects. */
export class ImageBitmapLoader extends Loader {
    /**
     * Creates an image-bitmap loader.
     * @param {LoadingManager} [manager] - Resource manager.
     */
  constructor(manager) { super(manager); this.options = undefined; this.isImageBitmapLoader = true; }
    /**
     * Sets image decoding options.
     * @param {Record<string, number | string | boolean | null>} options - Options passed to createImageBitmap.
     * @returns {this} This loader.
     */
  setOptions(options) { this.options = options; return this; }
    /**
     * Loads an image bitmap.
     * @param {string} url - Image URL.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onLoad] - Receives the bitmap.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onError] - Receives load errors.
     */
  load(url, onLoad, onProgress, onError) {
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') { onError?.(new Error('ImageBitmap loading is unavailable')); return; }
    fetch(this.manager.resolveURL(this.path + url)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
      .then((blob) => createImageBitmap(blob, this.options)).then((bitmap) => { Cache.add(url, bitmap); onLoad?.(bitmap); }).catch((error) => onError?.(error));
  }
}
/** Loader that assigns decoded images to a texture. */
export class TextureLoader extends Loader {
    /**
     * Creates a texture loader.
     * @param {LoadingManager} [manager] - Resource manager.
     */
  constructor(manager) { super(manager); this.texture = new Texture(); }
    /**
     * Loads an image into a texture.
     * @param {string} url - Image URL.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onLoad] - Receives the updated texture.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onProgress] - Progress callback.
     * @param {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void} [onError] - Receives load errors.
     * @returns {Texture} Texture populated by the asynchronous load.
     */
  load(url, onLoad, onProgress, onError) {
    const loader = new ImageBitmapLoader(this.manager); loader.setPath(this.path).setCrossOrigin(this.crossOrigin).setOptions({ imageOrientation: 'flipY' });
    loader.load(url, (image) => { this.texture.image = image; this.texture.needsUpdate = true; onLoad?.(this.texture); }, onProgress, onError);
    return this.texture;
  }
}
export { LoaderUtils };
