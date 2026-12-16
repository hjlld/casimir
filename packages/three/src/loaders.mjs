import { EventDispatcher } from './events.mjs';
import { LoaderUtils } from './loader-utils.mjs';
import { Texture } from './materials.mjs';

export const Cache = {
  enabled: false, files: new Map(),
  add(key, file) { if (this.enabled) this.files.set(key, file); },
  get(key) { return this.files.get(key); }, remove(key) { this.files.delete(key); },
  clear() { this.files.clear(); },
};
export class LoadingManager {
  constructor(onLoad, onProgress, onError) {
    this.isLoadingManager = true; this.resolveURL = (url) => url; this.itemStart = (url) => {};
    this.onLoad = onLoad; this.onProgress = onProgress; this.onError = onError; this.itemsLoaded = 0; this.itemsTotal = 0; this.urlModifier = undefined;
  }
  itemEnd() { this.itemsLoaded++; if (this.itemsLoaded === this.itemsTotal && this.onLoad) this.onLoad(); }
  itemError(url) { this.onError?.(url); }
  setURLModifier(callback) { this.urlModifier = callback; return this; }
  resolveURL(url) {
    if (this.urlModifier) { const result = this.urlModifier(url); return typeof result === 'string' ? result : url; }
    return url;
  }
  addHandler(regex, loader) { return this; } removeHandler(regex) { return this; }
}
export const DefaultLoadingManager = new LoadingManager();
export class Loader {
  constructor(manager = DefaultLoadingManager) { this.manager = manager; this.path = ''; this.resourcePath = ''; this.requestHeader = {}; this.crossOrigin = 'anonymous'; this.withCredentials = false; }
  load(url, onLoad, onProgress, onError) {}
  loadAsync(url, onProgress) { return new Promise((resolve, reject) => this.load(url, resolve, onProgress, reject)); }
  parse(data) { return data; }
  setPath(path) { this.path = path; return this; }
  setResourcePath(path) { this.resourcePath = path; return this; }
  setRequestHeader(header) { this.requestHeader = { ...this.requestHeader, ...header }; return this; }
  setWithCredentials(value) { this.withCredentials = value; return this; }
  setCrossOrigin(value) { this.crossOrigin = value; return this; }
}
export class FileLoader extends Loader {
  load(url, onLoad, onProgress, onError) {
    const resolved = this.manager.resolveURL(this.path + url);
    const cached = Cache.get(resolved); if (cached !== undefined) { onLoad?.(cached); return; }
    if (typeof fetch !== 'function') { onError?.(new Error('fetch is unavailable')); return; }
    fetch(resolved, { credentials: this.withCredentials ? 'include' : 'same-origin', headers: this.requestHeader })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}: ${resolved}`); return response.arrayBuffer(); })
      .then((data) => { Cache.add(resolved, data); onLoad?.(data); }).catch((error) => onError?.(error));
  }
}
export class ImageBitmapLoader extends Loader {
  constructor(manager) { super(manager); this.options = undefined; this.isImageBitmapLoader = true; }
  setOptions(options) { this.options = options; return this; }
  load(url, onLoad, onProgress, onError) {
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') { onError?.(new Error('ImageBitmap loading is unavailable')); return; }
    fetch(this.manager.resolveURL(this.path + url)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
      .then((blob) => createImageBitmap(blob, this.options)).then((bitmap) => { Cache.add(url, bitmap); onLoad?.(bitmap); }).catch((error) => onError?.(error));
  }
}
export class TextureLoader extends Loader {
  constructor(manager) { super(manager); this.texture = new Texture(); }
  load(url, onLoad, onProgress, onError) {
    const loader = new ImageBitmapLoader(this.manager); loader.setPath(this.path).setCrossOrigin(this.crossOrigin).setOptions({ imageOrientation: 'flipY' });
    loader.load(url, (image) => { this.texture.image = image; this.texture.needsUpdate = true; onLoad?.(this.texture); }, onProgress, onError);
    return this.texture;
  }
}
export { LoaderUtils };
