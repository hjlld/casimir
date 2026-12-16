import { EventDispatcher } from './events.mjs';
import {
  InterpolateDiscrete, InterpolateLinear, LoopOnce, LoopPingPong, LoopRepeat,
} from './constants.mjs';
import { Quaternion, Vector2, Vector3, Vector4 } from './math.mjs';

export class KeyframeTrack {
  constructor(name, times, values, interpolation = InterpolateLinear) {
    if (!name) throw new Error('KeyframeTrack name is required');
    this.name = name; this.times = times instanceof Float32Array ? times : new Float32Array(times);
    this.values = values instanceof Float32Array ? values : new Float32Array(values);
    this.interpolation = interpolation; this.ValueTypeName = 'number'; this.ValueBufferType = Float32Array; this.TimeBufferType = Float32Array;
  }
  getValueSize() { return this.values.length / this.times.length; }
  getValueAt(time) {
    const n = this.times.length, size = this.getValueSize(); if (!n) return this.values.slice();
    let i = 0; while (i < n - 1 && this.times[i + 1] < time) i++;
    const a = this.values.slice(i * size, (i + 1) * size);
    if (this.interpolation === InterpolateDiscrete || i === n - 1 || time <= this.times[i]) return a;
    const b = this.values.slice((i + 1) * size, (i + 2) * size);
    const t = Math.max(0, Math.min(1, (time - this.times[i]) / (this.times[i + 1] - this.times[i] || 1)));
    if (this.name.endsWith('.quaternion') && size === 4) return new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b), t).toArray();
    return a.map((v, j) => v + (b[j] - v) * t);
  }
  clone() { return new this.constructor(this.name, this.times.slice(), this.values.slice(), this.interpolation).copy(this); }
  copy(other) { this.interpolation = other.interpolation; return this; }
  trim(start, end) {
    const startTime = Math.max(start, this.times[0] || 0), endTime = Math.min(end, this.times.at(-1) || 0);
    const indices = []; for (let i = 0; i < this.times.length; i++) if (this.times[i] >= startTime && this.times[i] <= endTime) indices.push(i);
    const size = this.getValueSize(); this.times = new Float32Array(indices.map((i) => this.times[i]));
    this.values = new Float32Array(indices.flatMap((i) => Array.from(this.values.slice(i * size, (i + 1) * size))));
    return this;
  }
  optimize() { return this; }
  validate() { return this.times.length > 0 && this.times.length * this.getValueSize() === this.values.length; }
}
export class NumberKeyframeTrack extends KeyframeTrack { constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName='number';} }
const exportsCache = {};
for (const [name, count] of [['Vector2', 2], ['Vector3', 3], ['Vector4', 4]]) {
  const Track = class extends KeyframeTrack { constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName=name.toLowerCase();this._size=count;} };
  Object.defineProperty(Track, 'name', { value: `${name}KeyframeTrack` });
  exportsCache[name] = Track;
}
export const Vector2KeyframeTrack = exportsCache.Vector2;
export const Vector3KeyframeTrack = exportsCache.Vector3;
export const Vector4KeyframeTrack = exportsCache.Vector4;
export class QuaternionKeyframeTrack extends KeyframeTrack {
  constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName='quaternion';}
  getValueAt(time){const value=super.getValueAt(time);return new Quaternion().fromArray(value).normalize().toArray();}
}
export class BooleanKeyframeTrack extends KeyframeTrack { constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName='boolean';} }
export class StringKeyframeTrack extends KeyframeTrack {
  constructor(n,t,v,i){super(n,t,[],i);this.values=v;this.ValueTypeName='string';this.ValueBufferType=Array;}
  clone() { const out = new StringKeyframeTrack(this.name, this.times.slice(), this.values.slice(), this.interpolation); return out; }
  validate() { return this.times.length > 0 && this.values.length >= this.times.length; }
}
export class CubicInterpolant { constructor(parameterPositions,sampleValues,sampleSize,resultBuffer){Object.assign(this,{parameterPositions,sampleValues,sampleSize,resultBuffer});} }
export const LinearInterpolant = CubicInterpolant;
export const DiscreteInterpolant = CubicInterpolant;
export const QuaternionLinearInterpolant = CubicInterpolant;

export class AnimationClip {
  constructor(name = '', duration = -1, tracks = []) { this.name = name; this.tracks = tracks; this.duration = duration; this.uuid = `${name || 'clip'}-${Math.random().toString(16).slice(2)}`; this.blendMode = 2500; this.resetDuration(); }
  resetDuration() { this.duration = this.tracks.reduce((max, track) => Math.max(max, track.times.at(-1) || 0), 0) || this.duration; return this; }
  trim() { return this; } optimize() { return this; } validate() { return this.tracks.every((t) => t.validate()); }
  clone() { return new AnimationClip(this.name, this.duration, this.tracks.map((t) => t.clone())); }
  static findByName(clips, name) { return clips.find((clip) => clip.name === name); }
  static parse(json) { return new AnimationClip(json.name, json.duration, (json.tracks || []).map((t) => new KeyframeTrack(t.name, t.times, t.values, t.interpolation))); }
  static CreateFromMorphTargetSequence(name, morphTargetSequence) { return new AnimationClip(name, 0, []); }
  static CreateClipsFromMorphTargetSequences(name, sequences) { return sequences.map((s, i) => new AnimationClip(`${name}_${i}`, 0, [])); }
}
export class PropertyBinding {
  constructor(rootNode, path, parsedPath) { this.rootNode = rootNode; this.path = path; this.parsedPath = parsedPath ?? parsePath(path); this.node = null; this.targetObject = null; }
  bind() { this.node = this.rootNode; for (const part of this.parsedPath.nodeName?.split('.') || []) this.node = this.node?.[part]; this.targetObject = this.node; return this; }
  getValue(array, offset) { const value = this.node?.[this.parsedPath.propertyName]; if (typeof value === 'number') array[offset] = value; else if (Array.isArray(value) || ArrayBuffer.isView(value)) array.set(value, offset); else if (value?.toArray) array.set(value.toArray(), offset); return array; }
  setValue(array, offset) { const value = this.node?.[this.parsedPath.propertyName]; if (typeof value === 'number') this.node[this.parsedPath.propertyName] = array[offset]; else if (value?.fromArray) value.fromArray(array, offset); else if (Array.isArray(value)) value.splice(0, value.length, ...array.slice(offset, offset + value.length)); return this; }
  unbind() { return this; }
  static findNode(root, nodeName) { return root.getObjectByName?.(nodeName) ?? root; }
  static parseTrackName(trackName) { return parsePath(trackName); }
}
function parsePath(path) {
  const match = String(path).match(/^(?:(.*)\.)?([^.[]+)(?:\[(.+)\])?$/);
  return { nodeName: match?.[1] || '', propertyName: match?.[2] || path, propertyIndex: match?.[3] ? Number(match[3]) : undefined };
}
export class PropertyMixer {
  constructor(binding, bufferSize, valueSize) { this.binding = binding; this.valueSize = valueSize; this.buffer = new Float32Array(bufferSize * valueSize); this.binding.bind(); }
  accumulate(accuIndex, weight) { const stride = this.valueSize * 3, offset = accuIndex * stride; for (let i = 0; i < this.valueSize; i++) this.buffer[offset + i] = this.buffer[i]; this.buffer[offset + this.valueSize] = weight; }
  apply(accuIndex) { const offset = accuIndex * this.valueSize * 3; this.binding.setValue(this.buffer, offset); }
  saveOriginalState() { this.binding.getValue(this.buffer, 0); this.buffer.set(this.buffer.slice(0, this.valueSize), this.valueSize); }
  restoreOriginalState() { this.binding.setValue(this.buffer, 0); }
}
export class AnimationAction {
  constructor(mixer, clip, localRoot = null, blendMode = 2500) {
    this._mixer = mixer; this._clip = clip; this._localRoot = localRoot; this._time = 0; this._loop = LoopRepeat;
    this._repetitions = Infinity; this._timeScale = 1; this._weight = 1; this.enabled = true; this.paused = false; this.clampWhenFinished = false;
    this.loop = LoopRepeat; this.repetitions = Infinity; this.timeScale = 1; this.weight = 1; this.time = 0; this._running = false; this._cacheIndex = null; this._bindings = [];
  }
  get root() { return this._localRoot ?? this._mixer.getRoot(); }
  get clip() { return this._clip; } get isRunning() { return this._running; }
  play() { this._mixer._activateAction(this); this._running = true; return this; }
  stop() { this._mixer._deactivateAction(this); this.reset(); this._running = false; return this; }
  reset() { this.paused = false; this.enabled = true; this.time = 0; return this.stopFading().stopWarping(); }
  pause() { this.paused = true; return this; }
  isPaused() { return this.paused; }
  setLoop(loop, repetitions = Infinity) { this.loop = loop; this.repetitions = repetitions; return this; }
  setEffectiveTimeScale(timeScale) { this.timeScale = timeScale; return this; } setEffectiveWeight(weight) { this.weight = weight; return this; }
  getEffectiveTimeScale() { return this.timeScale; } getEffectiveWeight() { return this.weight; }
  setDuration(duration) { this.timeScale = (this._clip.duration || 1) / duration; return this; } syncWith() { return this; }
  halt(duration = 0) { return this; } fadeIn(duration) { return this; } fadeOut(duration) { return this; } crossFadeFrom() { return this; } crossFadeTo() { return this; }
  stopFading() { return this; } stopWarping() { return this; } warp() { return this; } setEasingFunction() { return this; }
  _update(time, deltaTime) {
    if (!this.enabled || !this._running) return;
    if (!this.paused) this._time += deltaTime * this.timeScale;
    if (this.loop === LoopOnce && this._time >= this._clip.duration) { this._time = this._clip.duration; if (!this.clampWhenFinished) this.paused = true; }
    else if (this.loop === LoopPingPong) this.time = pingPong(this._time, this._clip.duration);
    else this.time = this._clip.duration > 0 ? ((this._time % this._clip.duration) + this._clip.duration) % this._clip.duration : 0;
    for (const track of this._clip.tracks) {
      const target = PropertyBinding.findNode(this.root, track.name.split('.').slice(0, -1).join('.')); if (!target) continue;
      const prop = track.name.split('.').at(-1), value = track.getValueAt(this.time);
      if (value.length === 1) target[prop] = value[0]; else if (target[prop]?.fromArray) target[prop].fromArray(value); else target[prop] = value;
    }
  }
}
function pingPong(t, duration) { if (duration <= 0) return 0; const cycles = Math.floor(t / duration); const u = t - cycles * duration; return cycles % 2 === 0 ? u : duration - u; }
export class AnimationMixer extends EventDispatcher {
  constructor(root) { super(); this._root = root; this.time = 0; this._actions = []; this._nActiveActions = 0; this.timeScale = 1; }
  getRoot() { return this._root; }
  clipAction(clip, optionalRoot, blendMode) {
    let action = this._actions.find((a) => a._clip === clip && a._localRoot === optionalRoot); if (action) return action;
    action = new AnimationAction(this, clip, optionalRoot, blendMode); this._actions.push(action); return action;
  }
  existingAction(clip, optionalRoot) { return this._actions.find((a) => a._clip === clip && a._localRoot === optionalRoot); }
  _activateAction(action) { if (!this._actions.includes(action)) this._actions.push(action); if (!action._running) { action._running = true; this._nActiveActions++; } }
  _deactivateAction(action) { if (action._running) { action._running = false; this._nActiveActions--; } }
  stopAllAction() { for (const a of this._actions) a.stop(); return this; }
  uncacheAction(clip, optionalRoot) { const a = this.existingAction(clip, optionalRoot); a?.stop(); if (a) this._actions.splice(this._actions.indexOf(a), 1); }
  uncacheClip(clip) { this._actions = this._actions.filter((a) => a._clip !== clip); }
  uncacheRoot(root) { this._actions = this._actions.filter((a) => a._localRoot !== root && this._root !== root); }
  update(delta) { const dt = delta * this.timeScale; this.time += dt; for (const a of this._actions) a._update(this.time, dt); return this; }
  setTime(time) { const delta = time - this.time; return this.update(delta); }
  getAction() { return null; }
}
export const AnimationClipLoader = class {};
export const AnimationLoader = class {};
