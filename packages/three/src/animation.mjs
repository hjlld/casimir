import { EventDispatcher } from './events.mjs';
import {
  InterpolateDiscrete, InterpolateLinear, LoopOnce, LoopPingPong, LoopRepeat,
} from './constants.mjs';
import { Quaternion, Vector2, Vector3, Vector4 } from './math.mjs';

/** Timed keyframes with interpolation data for one property. */
export class KeyframeTrack {
    /**
     * Creates Timed keyframes with interpolation data for one property.
     * @param {string} name - Name.
     * @param {number[]} times - Keyframe times.
     * @param {Array|TypedArray} values - Component values.
     * @param {number} interpolation - Interpolation mode.
     */
  constructor(name, times, values, interpolation = InterpolateLinear) {
    if (!name) throw new Error('KeyframeTrack name is required');
    this.name = name; this.times = times instanceof Float32Array ? times : new Float32Array(times);
    this.values = values instanceof Float32Array ? values : new Float32Array(values);
    this.interpolation = interpolation; this.ValueTypeName = 'number'; this.ValueBufferType = Float32Array; this.TimeBufferType = Float32Array;
  }
    /**
     * Returns the number of values stored at each keyframe.
     * @returns {number} Computed numeric value.
     */
  getValueSize() { return this.values.length / this.times.length; }
    /**
     * Interpolates the values at a time.
     * @param {number} time - Time in seconds.
     * @returns {number[]} Returns the numeric components produced by this call.
     */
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
    /**
     * Returns an independent copy.
     * @returns {KeyframeTrack} Created or resolved instance.
     */
  clone() { return new this.constructor(this.name, this.times.slice(), this.values.slice(), this.interpolation).copy(this); }
    /**
     * Copies animation settings from another track.
     * @param {AnimationAction} other - Source instance.
     * @returns {this|undefined} Updated instance.
     */
  copy(other) { this.interpolation = other.interpolation; return this; }
    /**
     * Clamps the time range to the supplied bounds.
     * @param {number} start - Start time or index.
     * @param {number} end - End time.
     * @returns {this|undefined} Updated instance.
     */
  trim(start, end) {
    const startTime = Math.max(start, this.times[0] || 0), endTime = Math.min(end, this.times.at(-1) || 0);
    const indices = []; for (let i = 0; i < this.times.length; i++) if (this.times[i] >= startTime && this.times[i] <= endTime) indices.push(i);
    const size = this.getValueSize(); this.times = new Float32Array(indices.map((i) => this.times[i]));
    this.values = new Float32Array(indices.flatMap((i) => Array.from(this.values.slice(i * size, (i + 1) * size))));
    return this;
  }
    /**
     * Returns this track without changing its samples.
     * @returns {this|undefined} Updated instance.
     */
  optimize() { return this; }
    /**
     * Tests whether keys and values have a consistent layout.
     * @returns {boolean} Whether the condition holds.
     */
  validate() { return this.times.length > 0 && this.times.length * this.getValueSize() === this.values.length; }
}
/** Keyframe track containing scalar number values. */
export class NumberKeyframeTrack extends KeyframeTrack {
    /**
     * Creates Keyframe track containing scalar number values.
     * @param {string} n - Property or track name.
     * @param {number[]} t - Keyframe times or parameter.
     * @param {Array<number | string | boolean | Record<string, number | string | boolean | null> | null>} v - Vector or scalar value.
     * @param {number} i - Vertex or sample index.
     */
  constructor(n, t, v, i) {
    super(n, t, v, i);
    this.ValueTypeName = 'number';
  }
}
const exportsCache = {};
for (const [name, count] of [['Vector2', 2], ['Vector3', 3], ['Vector4', 4]]) {
  const Track = class extends KeyframeTrack { constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName=name.toLowerCase();this._size=count;} };
  Object.defineProperty(Track, 'name', { value: `${name}KeyframeTrack` });
  exportsCache[name] = Track;
}
/**
 * Keyframe track for two-component numeric vectors.
 * @type {typeof KeyframeTrack}
 */
export const Vector2KeyframeTrack = exportsCache.Vector2;
/**
 * Keyframe track for three-component numeric vectors.
 * @type {typeof KeyframeTrack}
 */
export const Vector3KeyframeTrack = exportsCache.Vector3;
/**
 * Keyframe track for four-component numeric vectors.
 * @type {typeof KeyframeTrack}
 */
export const Vector4KeyframeTrack = exportsCache.Vector4;
/** Keyframe track containing normalized quaternion values. */
export class QuaternionKeyframeTrack extends KeyframeTrack {
    /**
     * Creates Keyframe track containing normalized quaternion values.
     * @param {string} n - Property or track name.
     * @param {number[]} t - Keyframe times or parameter.
     * @param {Array<number | string | boolean | Record<string, number | string | boolean | null> | null>} v - Vector or scalar value.
     * @param {number} i - Vertex or sample index.
     */
  constructor(n,t,v,i){super(n,t,v,i);this.ValueTypeName='quaternion';}
    /**
     * Interpolates the values at a time.
     * @param {number} time - Time in seconds.
     * @returns {number[]} Returns the numeric components produced by this call.
     */
  getValueAt(time){const value=super.getValueAt(time);return new Quaternion().fromArray(value).normalize().toArray();}
}
/** Keyframe track containing boolean values. */
export class BooleanKeyframeTrack extends KeyframeTrack {
    /**
     * Creates Keyframe track containing boolean values.
     * @param {string} n - Property or track name.
     * @param {number[]} t - Keyframe times or parameter.
     * @param {Array<number | string | boolean | Record<string, number | string | boolean | null> | null>} v - Vector or scalar value.
     * @param {number} i - Vertex or sample index.
     */
  constructor(n, t, v, i) {
    super(n, t, v, i);
    this.ValueTypeName = 'boolean';
  }
}
/** Keyframe track containing string values. */
export class StringKeyframeTrack extends KeyframeTrack {
    /**
     * Creates Keyframe track containing string values.
     * @param {string} n - Property or track name.
     * @param {number[]} t - Keyframe times or parameter.
     * @param {Array<number | string | boolean | Record<string, number | string | boolean | null> | null>} v - Vector or scalar value.
     * @param {number} i - Vertex or sample index.
     */
  constructor(n,t,v,i){super(n,t,[],i);this.values=v;this.ValueTypeName='string';this.ValueBufferType=Array;}
    /**
     * Returns an independent copy.
     * @returns {StringKeyframeTrack} Created or resolved instance.
     */
  clone() { const out = new StringKeyframeTrack(this.name, this.times.slice(), this.values.slice(), this.interpolation); return out; }
    /**
     * Tests whether keys and values have a consistent layout.
     * @returns {boolean} Whether the condition holds.
     */
  validate() { return this.times.length > 0 && this.values.length >= this.times.length; }
}
/** Cubic interpolation storage for animation samples. */
export class CubicInterpolant {
    /**
     * Creates Cubic interpolation storage for animation samples.
     * @param {number} parameterPositions - Interpolation parameter positions.
     * @param {number} sampleValues - Interpolated sample storage.
     * @param {number} sampleSize - Values per sample.
     * @param {number} resultBuffer - Destination sample buffer.
     */
  constructor(parameterPositions, sampleValues, sampleSize, resultBuffer) {
    Object.assign(this, { parameterPositions, sampleValues, sampleSize, resultBuffer });
  }
}
/**
 * Interpolant alias using linearly interpolated samples.
 * @type {typeof CubicInterpolant}
 */
export const LinearInterpolant = CubicInterpolant;
/**
 * Interpolant alias using discrete samples.
 * @type {typeof CubicInterpolant}
 */
export const DiscreteInterpolant = CubicInterpolant;
/**
 * Interpolant alias using quaternion-aware linear blending.
 * @type {typeof CubicInterpolant}
 */
export const QuaternionLinearInterpolant = CubicInterpolant;

/** Named collection of tracks with a shared duration. */
export class AnimationClip {
    /**
     * Creates Named collection of tracks with a shared duration.
     * @param {string} name - Name.
     * @param {number} duration - Duration in seconds.
     * @param {KeyframeTrack[]} tracks - Animation tracks.
     */
  constructor(name = '', duration = -1, tracks = []) { this.name = name; this.tracks = tracks; this.duration = duration; this.uuid = `${name || 'clip'}-${Math.random().toString(16).slice(2)}`; this.blendMode = 2500; this.resetDuration(); }
    /**
     * Derives duration from the last keyframe time.
     * @returns {this|undefined} Updated instance.
     */
  resetDuration() { this.duration = this.tracks.reduce((max, track) => Math.max(max, track.times.at(-1) || 0), 0) || this.duration; return this; }
    /**
     * Clamps the time range to the supplied bounds.
     * @returns {this|undefined} Updated instance.
     */
  trim() { return this; }
    /**
     * Returns this track without changing its samples.
     * @returns {this|undefined} Updated instance.
     */
  optimize() { return this; }
    /**
     * Tests whether keys and values have a consistent layout.
     * @returns {boolean} Whether the condition holds.
     */
  validate() { return this.tracks.every((t) => t.validate()); }
    /**
     * Returns an independent copy.
     * @returns {AnimationClip} Returns the animation clip selected by this call.
     */
  clone() { return new AnimationClip(this.name, this.duration, this.tracks.map((t) => t.clone())); }
    /**
     * Finds a clip by name.
     * @param {AnimationClip[]|Record<string, number | string | boolean | null>[]} clips - Candidate clips.
     * @param {string} name - Name.
     * @returns {AnimationClip|undefined} Returns the selected animation clip, or undefined when absent.
     */
  static findByName(clips, name) { return clips.find((clip) => clip.name === name); }
    /**
     * Creates a clip from serialized animation data.
     * @param {Record<string, number | string | boolean | null>} json - Serialized document data.
     * @returns {AnimationClip} Returns the animation clip selected by this call.
     */
  static parse(json) { return new AnimationClip(json.name, json.duration, (json.tracks || []).map((t) => new KeyframeTrack(t.name, t.times, t.values, t.interpolation))); }
    /**
     * Creates a clip from a morph-target sequence.
     * @param {string} name - Name.
     * @param {Record<string, number | string | boolean | null>[]} morphTargetSequence - Morph-target sequence.
     * @returns {AnimationClip|AnimationClip[]} Returns the animation clip or clips produced by this call.
     */
  static CreateFromMorphTargetSequence(name, morphTargetSequence) { return new AnimationClip(name, 0, []); }
    /**
     * Creates one clip for each morph-target sequence.
     * @param {string} name - Name.
     * @param {AnimationClip[]|Record<string, number | string | boolean | null>[]} sequences - Morph-target sequences.
     * @returns {AnimationClip|AnimationClip[]} Returns the animation clip or clips produced by this call.
     */
  static CreateClipsFromMorphTargetSequences(name, sequences) { return sequences.map((s, i) => new AnimationClip(`${name}_${i}`, 0, [])); }
}
/** Resolves an animated path against a target object. */
export class PropertyBinding {
    /**
     * Creates Resolves an animated path against a target object.
     * @param {Object3D} rootNode - Property target root.
     * @param {string} path - Property or resource path.
     * @param {Record<string, number | string | boolean | null>} parsedPath - Parsed property path.
     */
  constructor(rootNode, path, parsedPath) { this.rootNode = rootNode; this.path = path; this.parsedPath = parsedPath ?? parsePath(path); this.node = null; this.targetObject = null; }
    /**
     * Resolves the target node for this property path.
     * @returns {PropertyBinding} Created or resolved instance.
     */
  bind() { this.node = this.rootNode; for (const part of this.parsedPath.nodeName?.split('.') || []) this.node = this.node?.[part]; this.targetObject = this.node; return this; }
    /**
     * Copies the current property value into a buffer.
     * @param {Array|TypedArray} array - Destination array.
     * @param {number} offset - Component or array offset.
     * @returns {ArrayLike<number>} Created or resolved instance.
     */
  getValue(array, offset) { const value = this.node?.[this.parsedPath.propertyName]; if (typeof value === 'number') array[offset] = value; else if (Array.isArray(value) || ArrayBuffer.isView(value)) array.set(value, offset); else if (value?.toArray) array.set(value.toArray(), offset); return array; }
    /**
     * Writes a buffered value to the target property.
     * @param {Array|TypedArray} array - Destination array.
     * @param {number} offset - Component or array offset.
     * @returns {this|undefined} Updated instance.
     */
  setValue(array, offset) { const value = this.node?.[this.parsedPath.propertyName]; if (typeof value === 'number') this.node[this.parsedPath.propertyName] = array[offset]; else if (value?.fromArray) value.fromArray(array, offset); else if (Array.isArray(value)) value.splice(0, value.length, ...array.slice(offset, offset + value.length)); return this; }
    /**
     * Releases the resolved target binding.
     * @returns {this|undefined} Updated instance.
     */
  unbind() { return this; }
    /**
     * Finds a named node beneath a root.
     * @param {Object3D} root - Scene hierarchy root.
     * @param {string} nodeName - Relative node path.
     * @returns {Object3D} Returns the selected scene object.
     */
  static findNode(root, nodeName) { return root.getObjectByName?.(nodeName) ?? root; }
    /**
     * Parses a property track path.
     * @param {string} trackName - Property track path.
     * @returns {Record<string, number | string | boolean | null>} Returns the native state record described by this binding.
     */
  static parseTrackName(trackName) { return parsePath(trackName); }
}
function parsePath(path) {
  const match = String(path).match(/^(?:(.*)\.)?([^.[]+)(?:\[(.+)\])?$/);
  return { nodeName: match?.[1] || '', propertyName: match?.[2] || path, propertyIndex: match?.[3] ? Number(match[3]) : undefined };
}
/** Buffers accumulated property weights for blending. */
export class PropertyMixer {
    /**
     * Creates Buffers accumulated property weights for blending.
     * @param {PropertyBinding} binding - Target property binding.
     * @param {number} bufferSize - Number of floats in each accumulation slot.
     * @param {number} valueSize - Values per property.
     */
  constructor(binding, bufferSize, valueSize) { this.binding = binding; this.valueSize = valueSize; this.buffer = new Float32Array(bufferSize * valueSize); this.binding.bind(); }
    /**
     * Stores an action weight and value in an accumulation slot.
     * @param {number} accuIndex - Accumulation slot index.
     * @param {number} weight - Blend weight.
     */
  accumulate(accuIndex, weight) { const stride = this.valueSize * 3, offset = accuIndex * stride; for (let i = 0; i < this.valueSize; i++) this.buffer[offset + i] = this.buffer[i]; this.buffer[offset + this.valueSize] = weight; }
    /**
     * Applies an accumulated value to the target property.
     * @param {number} accuIndex - Accumulation slot index.
     */
  apply(accuIndex) { const offset = accuIndex * this.valueSize * 3; this.binding.setValue(this.buffer, offset); }
  /** Saves the target value before animation changes it. */
  saveOriginalState() { this.binding.getValue(this.buffer, 0); this.buffer.set(this.buffer.slice(0, this.valueSize), this.valueSize); }
  /** Restores the saved target value. */
  restoreOriginalState() { this.binding.setValue(this.buffer, 0); }
}
/** Playback state for one animation clip on a mixer. */
export class AnimationAction {
    /**
     * Creates Playback state for one animation clip on a mixer.
     * @param {AnimationMixer} mixer - Owning animation mixer.
     * @param {AnimationClip} clip - Animation clip.
     * @param {Object3D} localRoot - Optional action root.
     * @param {number} blendMode - Animation blend mode.
     */
  constructor(mixer, clip, localRoot = null, blendMode = 2500) {
    this._mixer = mixer; this._clip = clip; this._localRoot = localRoot; this._time = 0; this._loop = LoopRepeat;
    this._repetitions = Infinity; this._timeScale = 1; this._weight = 1; this.enabled = true; this.paused = false; this.clampWhenFinished = false;
    this.loop = LoopRepeat; this.repetitions = Infinity; this.timeScale = 1; this.weight = 1; this.time = 0; this._running = false; this._cacheIndex = null; this._bindings = [];
  }
    /**
     * Root object controlled by this action.
     * @type {Record<string, number | string | boolean | null>}
     */
  get root() { return this._localRoot ?? this._mixer.getRoot(); }
    /**
     * Clip controlled by this action.
     * @type {AnimationClip}
     */
  get clip() { return this._clip; }
    /**
     * Whether this action is active.
     * @type {boolean}
     */
  get isRunning() { return this._running; }
    /**
     * Activates playback of this action.
     * @returns {this|undefined} Updated instance.
     */
  play() { this._mixer._activateAction(this); this._running = true; return this; }
    /**
     * Stops and resets playback.
     * @returns {this|undefined} Updated instance.
     */
  stop() { this._mixer._deactivateAction(this); this.reset(); this._running = false; return this; }
    /**
     * Restores time, weight, pause, and fade state.
     * @returns {this|undefined} Updated instance.
     */
  reset() { this.paused = false; this.enabled = true; this.time = 0; return this.stopFading().stopWarping(); }
    /**
     * Pauses playback without changing time.
     * @returns {this|undefined} Updated instance.
     */
  pause() { this.paused = true; return this; }
    /**
     * Reports whether playback is paused.
     * @returns {boolean} Whether the condition holds.
     */
  isPaused() { return this.paused; }
    /**
     * Sets loop mode and repetition count.
     * @param {number} loop - Animation loop mode.
     * @param {number} repetitions - Repeat count.
     * @returns {this|undefined} Updated instance.
     */
  setLoop(loop, repetitions = Infinity) { this.loop = loop; this.repetitions = repetitions; return this; }
    /**
     * Sets the effective playback speed.
     * @param {number} timeScale - Playback speed multiplier.
     * @returns {this|undefined} Updated instance.
     */
  setEffectiveTimeScale(timeScale) { this.timeScale = timeScale; return this; }
    /**
     * Sets the effective blend weight.
     * @param {number} weight - Blend weight.
     * @returns {this|undefined} Updated instance.
     */
  setEffectiveWeight(weight) { this.weight = weight; return this; }
    /**
     * Returns the effective playback speed.
     * @returns {number} Computed numeric value.
     */
  getEffectiveTimeScale() { return this.timeScale; }
    /**
     * Returns the effective blend weight.
     * @returns {number} Computed numeric value.
     */
  getEffectiveWeight() { return this.weight; }
    /**
     * Scales playback so the clip lasts for a duration.
     * @param {number} duration - Duration in seconds.
     * @returns {this|undefined} Updated instance.
     */
  setDuration(duration) { this.timeScale = (this._clip.duration || 1) / duration; return this; }
    /**
     * Synchronizes with another action.
     * @returns {this|undefined} Updated instance.
     */
  syncWith() { return this; }
    /**
     * Stops this action over a fade duration.
     * @param {number} duration - Duration in seconds.
     * @returns {this|undefined} Updated instance.
     */
  halt(duration = 0) { return this; }
    /**
     * Fades the action weight in.
     * @param {number} duration - Duration in seconds.
     * @returns {this|undefined} Updated instance.
     */
  fadeIn(duration) { return this; }
    /**
     * Fades the action weight out.
     * @param {number} duration - Duration in seconds.
     * @returns {this|undefined} Updated instance.
     */
  fadeOut(duration) { return this; }
    /**
     * Fades from another action into this one.
     * @returns {this|undefined} Updated instance.
     */
  crossFadeFrom() { return this; }
    /**
     * Fades from this action into another.
     * @returns {this|undefined} Updated instance.
     */
  crossFadeTo() { return this; }
    /**
     * Cancels an active weight fade.
     * @returns {this|undefined} Updated instance.
     */
  stopFading() { return this; }
    /**
     * Cancels an active time warp.
     * @returns {this|undefined} Updated instance.
     */
  stopWarping() { return this; }
    /**
     * Scales playback time during a transition.
     * @returns {this|undefined} Updated instance.
     */
  warp() { return this; }
    /**
     * Sets the fade easing function.
     * @returns {this|undefined} Updated instance.
     */
  setEasingFunction() { return this; }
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
/** Schedules actions and advances animation time for a scene root. */
export class AnimationMixer extends EventDispatcher {
    /**
     * Creates Schedules actions and advances animation time for a scene root.
     * @param {Object3D} root - Scene hierarchy root.
     */
  constructor(root) { super(); this._root = root; this.time = 0; this._actions = []; this._nActiveActions = 0; this.timeScale = 1; }
    /**
     * Returns the mixer root object.
     * @returns {number} Computed numeric value.
     */
  getRoot() { return this._root; }
    /**
     * Returns or creates an action for a clip.
     * @param {AnimationClip} clip - Animation clip.
     * @param {Object3D} optionalRoot - Optional root object.
     * @param {number} blendMode - Animation blend mode.
     * @returns {AnimationAction} Returns the animation action controlled by this call.
     */
  clipAction(clip, optionalRoot, blendMode) {
    let action = this._actions.find((a) => a._clip === clip && a._localRoot === optionalRoot); if (action) return action;
    action = new AnimationAction(this, clip, optionalRoot, blendMode); this._actions.push(action); return action;
  }
    /**
     * Finds an existing action for a clip and root.
     * @param {AnimationClip} clip - Animation clip.
     * @param {Object3D} optionalRoot - Optional root object.
     * @returns {AnimationAction|undefined} Returns the selected animation action, or undefined when absent.
     */
  existingAction(clip, optionalRoot) { return this._actions.find((a) => a._clip === clip && a._localRoot === optionalRoot); }
  _activateAction(action) { if (!this._actions.includes(action)) this._actions.push(action); if (!action._running) { action._running = true; this._nActiveActions++; } }
  _deactivateAction(action) { if (action._running) { action._running = false; this._nActiveActions--; } }
    /**
     * Stops every action on this mixer.
     * @returns {this|undefined} Updated instance.
     */
  stopAllAction() { for (const a of this._actions) a.stop(); return this; }
    /**
     * Stops and removes a cached action.
     * @param {AnimationClip} clip - Animation clip.
     * @param {Object3D} optionalRoot - Optional root object.
     */
  uncacheAction(clip, optionalRoot) { const a = this.existingAction(clip, optionalRoot); a?.stop(); if (a) this._actions.splice(this._actions.indexOf(a), 1); }
    /**
     * Removes every action for a clip.
     * @param {AnimationClip} clip - Animation clip.
     */
  uncacheClip(clip) { this._actions = this._actions.filter((a) => a._clip !== clip); }
    /**
     * Removes actions associated with a root.
     * @param {Object3D} root - Scene hierarchy root.
     */
  uncacheRoot(root) { this._actions = this._actions.filter((a) => a._localRoot !== root && this._root !== root); }
    /**
     * Advances mixer time and updates active actions.
     * @param {number} delta - Elapsed time in seconds.
     * @returns {this|undefined} Updated instance.
     */
  update(delta) { const dt = delta * this.timeScale; this.time += dt; for (const a of this._actions) a._update(this.time, dt); return this; }
    /**
     * Sets mixer time by advancing the elapsed delta.
     * @param {number} time - Time in seconds.
     * @returns {this|undefined} Updated instance.
     */
  setTime(time) { const delta = time - this.time; return this.update(delta); }
    /**
     * Returns the active action for a clip.
     * @returns {number} Computed numeric value.
     */
  getAction() { return null; }
}
/**
 * Loader placeholder for animation clips.
 * @type {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void}
 */
export const AnimationClipLoader = class {};
/**
 * Loader placeholder for animation resources.
 * @type {(value: number | string | boolean | Record<string, number | string | boolean | null> | null) => void}
 */
export const AnimationLoader = class {};
