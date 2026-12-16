import { EventDispatcher } from './events.mjs';
import { BufferGeometry, InstancedBufferGeometry } from './geometry.mjs';
import { Material, MeshBasicMaterial, LineBasicMaterial, PointsMaterial } from './materials.mjs';
import {
  Color, Euler, Matrix4, Quaternion, Vector2, Vector3,
} from './math.mjs';

export class Layers {
  constructor() { this.mask = 1; }
  set(channel) { this.mask = (1 << channel) >>> 0; return this; }
  enable(channel) { this.mask |= 1 << channel; return this; }
  toggle(channel) { this.mask ^= 1 << channel; return this; }
  disable(channel) { this.mask &= ~(1 << channel); return this; }
  test(layers) { return (this.mask & layers.mask) !== 0; }
}
export class Object3D extends EventDispatcher {
  constructor() {
    super(); this.isObject3D = true; this.type = 'Object3D'; this.id = ++Object3D._id;
    this.uuid = MathUtilsUUID(); this.name = ''; this.parent = null; this.children = []; this.up = new Vector3(0, 1, 0);
    this.position = new Vector3(); this.rotation = new Euler(); this.quaternion = new Quaternion(); this.scale = new Vector3(1, 1, 1);
    this.matrix = new Matrix4(); this.matrixWorld = new Matrix4(); this.matrixAutoUpdate = true;
    this.matrixWorldAutoUpdate = true; this.matrixWorldNeedsUpdate = false;
    this.modelViewMatrix = new Matrix4(); this.normalMatrix = new Matrix4(); this.visible = true; this.castShadow = false;
    this.receiveShadow = false; this.frustumCulled = true; this.renderOrder = 0; this.animations = []; this.userData = {};
    this.layers = new Layers();
    let syncing = false;
    this.rotation._onChange = () => { if (syncing) return; syncing = true; this.quaternion.setFromEuler(this.rotation); syncing = false; };
    this.quaternion._onChange = () => { if (syncing) return; syncing = true; this.rotation.setFromQuaternion(this.quaternion, this.rotation.order); syncing = false; };
  }
  applyMatrix4(matrix) {
    if (this.matrixAutoUpdate) this.updateMatrix(); this.matrix.premultiply(matrix); this.matrix.decompose(this.position, this.quaternion, this.scale); return this;
  }
  applyQuaternion(q) { this.quaternion.premultiply(q); return this; }
  setRotationFromAxisAngle(axis, angle) { this.quaternion.setFromAxisAngle(axis, angle); return this; }
  setRotationFromEuler(euler) { this.quaternion.setFromEuler(euler); return this; }
  setRotationFromMatrix(matrix) { this.quaternion.setFromRotationMatrix(matrix); return this; }
  rotateOnAxis(axis, angle) { this.quaternion.multiply(new Quaternion().setFromAxisAngle(axis, angle)); return this; }
  rotateX(angle) { return this.rotateOnAxis(new Vector3(1, 0, 0), angle); }
  rotateY(angle) { return this.rotateOnAxis(new Vector3(0, 1, 0), angle); }
  rotateZ(angle) { return this.rotateOnAxis(new Vector3(0, 0, 1), angle); }
  translateOnAxis(axis, distance) { this.position.add(axis.clone().applyQuaternion(this.quaternion).multiplyScalar(distance)); return this; }
  translateX(d) { return this.translateOnAxis(new Vector3(1, 0, 0), d); }
  translateY(d) { return this.translateOnAxis(new Vector3(0, 1, 0), d); }
  translateZ(d) { return this.translateOnAxis(new Vector3(0, 0, 1), d); }
  localToWorld(v) { return v.applyMatrix4(this.matrixWorld); }
  worldToLocal(v) { return v.applyMatrix4(this.matrixWorld.clone().invert()); }
  lookAt(x, y, z) {
    const target = x.isVector3 ? x : new Vector3(x, y, z);
    if (this.isCamera || this.isLight) this.matrix.lookAt(this.position, target, this.up);
    else this.matrix.lookAt(target, this.position, this.up);
    this.quaternion.setFromRotationMatrix(this.matrix); return this;
  }
  add(...objects) {
    for (const object of objects) {
      if (!object || object === this) continue;
      object.removeFromParent();
      object.parent = this; this.children.push(object); object.dispatchEvent({ type: 'added' });
    } return this;
  }
  remove(...objects) { for (const object of objects) { const i = this.children.indexOf(object); if (i !== -1) { object.parent = null; this.children.splice(i, 1); object.dispatchEvent({ type: 'removed' }); } } return this; }
  removeFromParent() { this.parent?.remove(this); return this; }
  clear() { return this.remove(...this.children); }
  attach(object) { this.updateWorldMatrix(true, false); object.updateWorldMatrix(true, false); object.applyMatrix4(this.matrixWorld.clone().invert()); this.add(object); return this; }
  getObjectById(id) { return this.getObjectByProperty('id', id); }
  getObjectByName(name) { return this.getObjectByProperty('name', name); }
  getObjectByProperty(name, value) { if (this[name] === value) return this; for (const child of this.children) { const found = child.getObjectByProperty(name, value); if (found) return found; } return undefined; }
  getObjectsByProperty(name, value, result = []) { if (this[name] === value) result.push(this); for (const child of this.children) child.getObjectsByProperty(name, value, result); return result; }
  getWorldPosition(target = new Vector3()) { this.updateWorldMatrix(true, false); return target.setFromMatrixPosition(this.matrixWorld); }
  getWorldQuaternion(target = new Quaternion()) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(new Vector3(), target, new Vector3()); return target; }
  getWorldScale(target = new Vector3()) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(new Vector3(), new Quaternion(), target); return target; }
  getWorldDirection(target = new Vector3()) { this.updateWorldMatrix(true, false); const e = this.matrixWorld.elements; return target.set(e[8], e[9], e[10]).normalize(); }
  traverse(callback) { callback(this); for (const child of this.children.slice()) child.traverse(callback); }
  traverseVisible(callback) { if (!this.visible) return; callback(this); for (const child of this.children.slice()) child.traverseVisible(callback); }
  traverseAncestors(callback) { if (this.parent) { callback(this.parent); this.parent.traverseAncestors(callback); } }
  updateMatrix() { this.matrix.compose(this.position, this.quaternion, this.scale); this.matrixWorldNeedsUpdate = true; }
  updateMatrixWorld(force = false) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix);
      this.matrixWorldNeedsUpdate = false; force = true;
    }
    for (const child of this.children) if (child.matrixWorldAutoUpdate) child.updateMatrixWorld(force);
  }
  updateWorldMatrix(updateParents, updateChildren) {
    if (updateParents && this.parent) this.parent.updateWorldMatrix(true, false);
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); else this.matrixWorld.copy(this.matrix);
    if (updateChildren) for (const child of this.children) child.updateWorldMatrix(false, true);
  }
  rotateOnWorldAxis(axis, angle) { this.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, angle)); return this; }
  worldToLocal(v) { return v.applyMatrix4(this.matrixWorld.clone().invert()); }
}
Object3D._id = 0;
function MathUtilsUUID() { return globalThis.crypto?.randomUUID?.() ?? `object-${Object3D._id}`; }

export class Scene extends Object3D {
  constructor() { super(); this.isScene = true; this.type = 'Scene'; this.background = null; this.environment = null; this.fog = null; this.backgroundBlurriness = 0; this.backgroundIntensity = 1; }
}
export class Group extends Object3D { constructor() { super(); this.isGroup = true; this.type = 'Group'; } }
export class Camera extends Object3D {
  constructor() {
    super(); this.isCamera = true; this.type = 'Camera'; this.matrixWorldInverse = new Matrix4();
    this.projectionMatrix = new Matrix4(); this.projectionMatrixInverse = new Matrix4();
  }
  updateMatrixWorld(force) {
    super.updateMatrixWorld(force); this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
}
export class PerspectiveCamera extends Camera {
  constructor(fov = 50, aspect = 1, near = .1, far = 2000) {
    super(); this.isPerspectiveCamera = true; this.type = 'PerspectiveCamera'; this.fov = fov; this.aspect = aspect;
    this.near = near; this.far = far; this.zoom = 1; this.focus = 10; this.filmGauge = 35; this.filmOffset = 0;
    this.view = null; this.updateProjectionMatrix();
  }
  updateProjectionMatrix() { this.projectionMatrix.makePerspective(this.fov * Math.PI / 180 / this.zoom, this.aspect, this.near, this.far); this.projectionMatrixInverse.copy(this.projectionMatrix).invert(); return this; }
  setViewOffset(fullWidth, fullHeight, x, y, width, height) { this.aspect = fullWidth / fullHeight; this.view = { enabled: true, fullWidth, fullHeight, offsetX: x, offsetY: y, width, height }; this.updateProjectionMatrix(); }
  clearViewOffset() { this.view = null; this.updateProjectionMatrix(); }
  getEffectiveFOV() { return 360 / Math.PI * Math.atan(Math.tan(this.fov * Math.PI / 360) / this.zoom); }
}
export class OrthographicCamera extends Camera {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = .1, far = 2000) {
    super(); this.isOrthographicCamera = true; this.type = 'OrthographicCamera';
    this.left = left; this.right = right; this.top = top; this.bottom = bottom; this.near = near; this.far = far; this.zoom = 1;
    this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const dx=(this.right-this.left)/(2*this.zoom),dy=(this.top-this.bottom)/(2*this.zoom),cx=(this.right+this.left)/2,cy=(this.top+this.bottom)/2;
    this.projectionMatrix.makeOrthographic(cx-dx,cx+dx,cy+dy,cy-dy,this.near,this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert(); return this;
  }
}
export class ArrayCamera extends PerspectiveCamera {
  constructor(cameras = []) { super(); this.isArrayCamera = true; this.type = 'ArrayCamera'; this.cameras = cameras; }
}
export class Light extends Object3D {
  constructor(color = 0xffffff, intensity = 1) { super(); this.isLight = true; this.type = 'Light'; this.color = new Color(color); this.intensity = intensity; }
}
export class AmbientLight extends Light { constructor(color, intensity) { super(color, intensity); this.isAmbientLight = true; this.type = 'AmbientLight'; } }
export class HemisphereLight extends Light {
  constructor(skyColor, groundColor, intensity) { super(skyColor, intensity); this.isHemisphereLight = true; this.type = 'HemisphereLight'; this.groundColor = new Color(groundColor); }
}
export class DirectionalLight extends Light {
  constructor(color, intensity) { super(color, intensity); this.isDirectionalLight = true; this.type = 'DirectionalLight'; this.target = new Object3D(); this.shadow = {}; }
  dispose() {}
}
export class PointLight extends Light {
  constructor(color, intensity, distance = 0, decay = 2) { super(color, intensity); this.isPointLight = true; this.type = 'PointLight'; this.distance = distance; this.decay = decay; this.power = intensity; this.shadow = {}; }
  dispose() {}
}
export class SpotLight extends Light {
  constructor(color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity); this.isSpotLight = true; this.type = 'SpotLight';
    this.position.copy(Object3D.DEFAULT_UP ?? new Vector3(0, 1, 0)); this.target = new Object3D();
    this.distance = distance; this.angle = angle; this.penumbra = penumbra; this.decay = decay; this.shadow = {};
  }
  dispose() {}
}
export class Mesh extends Object3D {
  constructor(geometry = new BufferGeometry(), material = new MeshBasicMaterial()) {
    super(); this.isMesh = true; this.type = 'Mesh'; this.geometry = geometry; this.material = material; this.morphTargetInfluences = []; this.morphTargetDictionary = undefined;
  }
  updateMorphTargets() {}
  raycast() {}
}
export class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material); this.isInstancedMesh = true; this.type = 'InstancedMesh'; this.count = count;
    this.instanceMatrix = { array: new Float32Array(count * 16), itemSize: 16, count, needsUpdate: false };
    this.instanceColor = null; this.morphTexture = null;
  }
  setMatrixAt(index, matrix) { matrix.toArray(this.instanceMatrix.array, index * 16); return this; }
  getMatrixAt(index, matrix) { return matrix.fromArray(this.instanceMatrix.array, index * 16); }
  setColorAt(index, color) { this.instanceColor ??= { array: new Float32Array(this.count * 3), itemSize: 3, count: this.count, needsUpdate: false }; color.toArray(this.instanceColor.array, index * 3); this.instanceColor.needsUpdate = true; }
  getColorAt(index, color) { if (!this.instanceColor) return color; return color.fromArray(this.instanceColor.array, index * 3); }
  dispose() {}
}
export class Bone extends Object3D { constructor() { super(); this.isBone = true; this.type = 'Bone'; } }
export class Skeleton {
  constructor(bones = [], boneInverses = []) {
    this.isSkeleton = true; this.bones = bones; this.boneInverses = boneInverses; this.boneMatrices = new Float32Array(bones.length * 16); this.boneTexture = null; this.boneTextureSize = 0;
  }
  init() { this.boneInverses = this.bones.map(() => new Matrix4()); if (!this.boneInverses.length) this.calculateInverses(); }
  calculateInverses() { this.bones.forEach((bone, i) => this.boneInverses[i] = bone.matrixWorld.clone().invert()); }
  update() { this.bones.forEach((bone, i) => new Matrix4().multiplyMatrices(bone.matrixWorld, this.boneInverses[i]).toArray(this.boneMatrices, i * 16)); }
  pose() {}
  dispose() {}
  clone() { return new Skeleton(this.bones.slice(), this.boneInverses.map((m) => m.clone())); }
}
export class SkinnedMesh extends Mesh {
  constructor(geometry, material) { super(geometry, material); this.isSkinnedMesh = true; this.type = 'SkinnedMesh'; this.bindMode = 'attached'; this.bindMatrix = new Matrix4(); this.bindMatrixInverse = new Matrix4(); this.skeleton = new Skeleton(); }
  bind(skeleton, bindMatrix) { this.skeleton = skeleton; if (bindMatrix === undefined) { this.updateMatrixWorld(true); bindMatrix = this.matrixWorld; } this.bindMatrix.copy(bindMatrix); this.bindMatrixInverse.copy(bindMatrix).invert(); }
  normalizeSkinWeights() {}
  updateMatrixWorld(force) { super.updateMatrixWorld(force); if (this.bindMode === 'attached') this.bindMatrixInverse.copy(this.matrixWorld).invert(); }
}
export class LOD extends Object3D {
  constructor() { super(); this.isLOD = true; this.type = 'LOD'; this.autoUpdate = true; this.levels = []; }
  addLevel(object, distance = 0) { this.levels.push({ object, distance }); this.levels.sort((a, b) => a.distance - b.distance); return this; }
  removeLevel(object) { const i = this.levels.findIndex((l) => l.object === object); if (i !== -1) this.levels.splice(i, 1); }
  getCurrentLevel() { return 0; }
  getObjectForDistance(distance) { let chosen = this.levels[0]?.object; for (const level of this.levels) if (level.distance <= distance) chosen = level.object; return chosen; }
  update(camera) {
    if (this.levels.length === 0) return; if (this.levels[0].object !== this.children[0]) this.add(this.levels[0].object);
    camera.updateMatrixWorld(); const d = camera.position.distanceTo(this.getWorldPosition(new Vector3())); let visible = true;
    for (let i = 0; i < this.levels.length; i++) { const level = this.levels[i]; if (visible) this.children[0] = level.object; if (i === this.levels.length - 1) break; level.object.visible = visible; const next = this.levels[i + 1]; visible = next.distance <= d; }
  }
}
export class Line extends Mesh { constructor(geometry = new BufferGeometry(), material = new LineBasicMaterial()) { super(geometry, material); this.isLine = true; this.type = 'Line'; this.geometry = geometry; this.material = material; } raycast() {} }
export class LineSegments extends Line { constructor(geometry, material = new LineBasicMaterial()) { super(geometry, material); this.isLineSegments = true; this.type = 'LineSegments'; } }
export class Points extends Mesh { constructor(geometry = new BufferGeometry(), material = new PointsMaterial()) { super(geometry, material); this.isPoints = true; this.type = 'Points'; this.geometry = geometry; this.material = material; } raycast() {} }
export class Sprite extends Mesh {
  constructor(material = new MeshBasicMaterial()) { super(new BufferGeometry(), material); this.isSprite = true; this.type = 'Sprite'; this.center = new Vector2(.5, .5); }
  raycast() {}
}
export class Clock {
  constructor(autoStart = true) { this.autoStart = autoStart; this.startTime = 0; this.oldTime = 0; this.elapsedTime = 0; this.running = false; }
  start() { this.startTime = now(); this.oldTime = this.startTime; this.elapsedTime = 0; this.running = true; }
  stop() { this.getElapsedTime(); this.running = false; this.autoStart = false; }
  getDelta() { let diff = 0; if (this.autoStart && !this.running) this.start(); if (this.running) { const t = now(); diff = (t - this.oldTime) / 1000; this.oldTime = t; this.elapsedTime += diff; } return diff; }
  getElapsedTime() { this.getDelta(); return this.elapsedTime; }
}
function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }
Object3D.DEFAULT_UP = new Vector3(0, 1, 0);
