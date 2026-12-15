// Engine-independent semantic scene runtime for director and agent workflows.

import { CasimirPhysicsWorld } from './physics_bridge.mjs';
import { CasimirOfflineExporter } from './offline_exporter.mjs';
import {
  buildVisemeEnvelopeFromWav,
  sampleVisemeWeights,
} from './audio_lipsync.mjs';

const ACTIONS = new Set(['idle', 'walk', 'wave', 'talk', 'sit']);
const EXPRESSIONS = new Set(['neutral', 'happy', 'surprised', 'focused']);
const ANCHOR_KINDS = new Set(['ground', 'mark', 'surface', 'zone', 'custom']);
const ASSET_KINDS = new Set(['character', 'prop', 'environment', 'audio']);
const SHAPES = new Set(['box', 'sphere', 'capsule']);
const MOTION_TYPES = new Set(['dynamic', 'static', 'kinematic']);
const SHOT_PRESETS = new Set([
  'wide',
  'medium',
  'closeup',
  'over_shoulder',
  'orbit',
  'dolly',
]);
const ZERO_VISEMES = Object.freeze({
  jawOpen: 0,
  visemeAa: 0,
  visemeEe: 0,
  visemeOo: 0,
  energy: 0,
});

function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function clamp01(value) {
  return clamp(finiteNumber(value), 0, 1);
}

function vec3(value, fallback = [0, 0, 0]) {
  if (ArrayBuffer.isView(value) && value.length >= 3) {
    return [
      finiteNumber(value[0], fallback[0]),
      finiteNumber(value[1], fallback[1]),
      finiteNumber(value[2], fallback[2]),
    ];
  }
  if (Array.isArray(value) && value.length >= 3) return vec3(
    new Float64Array([value[0], value[1], value[2]]),
    fallback,
  );
  if (value && typeof value === 'object') {
    return [
      finiteNumber(value.x, fallback[0]),
      finiteNumber(value.y, fallback[1]),
      finiteNumber(value.z, fallback[2]),
    ];
  }
  return [...fallback];
}

function vec4(value, fallback = [0, 0, 0, 1]) {
  if (
    (Array.isArray(value) || ArrayBuffer.isView(value)) &&
    value.length >= 4
  ) {
    return [
      finiteNumber(value[0], fallback[0]),
      finiteNumber(value[1], fallback[1]),
      finiteNumber(value[2], fallback[2]),
      finiteNumber(value[3], fallback[3]),
    ];
  }
  if (value && typeof value === 'object') {
    return [
      finiteNumber(value.x, fallback[0]),
      finiteNumber(value.y, fallback[1]),
      finiteNumber(value.z, fallback[2]),
      finiteNumber(value.w, fallback[3]),
    ];
  }
  return [...fallback];
}

function add3(left, right) {
  return [
    left[0] + right[0],
    left[1] + right[1],
    left[2] + right[2],
  ];
}

function subtract3(left, right) {
  return [
    left[0] - right[0],
    left[1] - right[1],
    left[2] - right[2],
  ];
}

function length3(value) {
  return Math.hypot(value[0], value[1], value[2]);
}

function normalize3(value, fallback = [0, 0, 1]) {
  const length = length3(value);
  if (length <= 1e-12) return [...fallback];
  return [value[0] / length, value[1] / length, value[2] / length];
}

function cross3(left, right) {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}

function identityMatrix() {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function translationMatrix(x, y, z) {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function multiplyMatrix(left, right) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      out[column * 4 + row] =
        left[row] * right[column * 4] +
        left[4 + row] * right[column * 4 + 1] +
        left[8 + row] * right[column * 4 + 2] +
        left[12 + row] * right[column * 4 + 3];
    }
  }
  return out;
}

function composeMatrix(position, quaternion, scale = [1, 1, 1]) {
  const [x, y, z] = position;
  const [qx, qy, qz, qw] = quaternion;
  const [sx, sy, sz] = scale;
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;
  return new Float32Array([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    x, y, z, 1,
  ]);
}

function yawQuaternion(yaw) {
  const half = finiteNumber(yaw) * 0.5;
  return [0, Math.sin(half), 0, Math.cos(half)];
}

function directionQuaternion(direction) {
  const normalized = normalize3(direction);
  const yaw = Math.atan2(normalized[0], normalized[2]);
  const pitch = Math.asin(clamp(normalized[1], -1, 1));
  const halfYaw = yaw * 0.5;
  const halfPitch = pitch * 0.5;
  const sinYaw = Math.sin(halfYaw);
  const cosYaw = Math.cos(halfYaw);
  const sinPitch = Math.sin(halfPitch);
  const cosPitch = Math.cos(halfPitch);
  return [
    -sinYaw * sinPitch,
    cosYaw * sinPitch,
    sinYaw * cosPitch,
    cosYaw * cosPitch,
  ];
}

function viewMatrix(eye, target) {
  const z = normalize3(subtract3(eye, target), [0, 0, 1]);
  const x = normalize3(cross3([0, 1, 0], z), [1, 0, 0]);
  const y = cross3(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
    1,
  ]);
}

function copyVec(object, value) {
  if (!object) return;
  if (typeof object.set === 'function') {
    object.set(value[0], value[1], value[2]);
  } else {
    object.x = value[0];
    object.y = value[1];
    object.z = value[2];
  }
}

function copyQuat(object, value) {
  if (!object) return;
  if (typeof object.set === 'function') {
    object.set(value[0], value[1], value[2], value[3]);
  } else {
    object.x = value[0];
    object.y = value[1];
    object.z = value[2];
    object.w = value[3];
  }
}

function normalizeColor(value) {
  if (value && typeof value === 'object') {
    return {
      r: clamp01(value.r),
      g: clamp01(value.g),
      b: clamp01(value.b),
    };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const packed = Math.max(0, Math.min(0xffffff, Math.trunc(value)));
    return {
      r: ((packed >> 16) & 0xff) / 255,
      g: ((packed >> 8) & 0xff) / 255,
      b: (packed & 0xff) / 255,
    };
  }
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || ''));
  if (match) return normalizeColor(Number.parseInt(match[1], 16));
  return { r: 0.32, g: 0.62, b: 0.94 };
}

function normalizeScale(value) {
  if (typeof value === 'number') {
    const scalar = Math.max(1e-5, finiteNumber(value, 1));
    return [scalar, scalar, scalar];
  }
  const normalized = vec3(value, [1, 1, 1]);
  return normalized.map((component) =>
    Math.max(1e-5, finiteNumber(component, 1)),
  );
}

function normalizeAssetBounds(value) {
  if (
    (Array.isArray(value) || ArrayBuffer.isView(value)) &&
    value.length >= 3
  ) {
    return vec3(value, [0.5, 0.5, 0.5]).map((component) =>
      Math.max(1e-4, Math.abs(component)),
    );
  }
  if (value && typeof value === 'object') {
    return [
      Math.max(1e-4, Math.abs(finiteNumber(value.width, 0.5))),
      Math.max(1e-4, Math.abs(finiteNumber(value.height, 0.5))),
      Math.max(1e-4, Math.abs(finiteNumber(value.depth, 0.5))),
    ];
  }
  return [0.5, 0.5, 0.5];
}

function normalizeAnchorBounds(anchor) {
  if (anchor?.bounds?.min && anchor?.bounds?.max) {
    const minimum = vec3(anchor.bounds.min);
    const maximum = vec3(anchor.bounds.max);
    return {
      min: [
        Math.min(minimum[0], maximum[0]),
        Math.min(minimum[1], maximum[1]),
        Math.min(minimum[2], maximum[2]),
      ],
      max: [
        Math.max(minimum[0], maximum[0]),
        Math.max(minimum[1], maximum[1]),
        Math.max(minimum[2], maximum[2]),
      ],
    };
  }
  const dimensions = normalizeAssetBounds(anchor?.size ?? anchor?.bounds);
  const position = vec3(anchor?.position);
  return {
    min: [
      position[0] - dimensions[0] * 0.5,
      finiteNumber(anchor?.surfaceY, position[1]),
      position[2] - dimensions[2] * 0.5,
    ],
    max: [
      position[0] + dimensions[0] * 0.5,
      finiteNumber(anchor?.surfaceY, position[1]) + dimensions[1],
      position[2] + dimensions[2] * 0.5,
    ],
  };
}

function normalizeUri(value, extensionPattern) {
  const uri = String(value || '');
  const pattern = extensionPattern ??
    /^casimir-asset:\/\/[^/?#\0]+\/[^?#\0]+\.(?:wav|mp3)$/i;
  if (!pattern.test(uri)) {
    throw new TypeError(
      'Asset URI must be a casimir-asset:// WAV or MP3 URI',
    );
  }
  return uri;
}

function tagList(value) {
  if (value == null) return [];
  const source = Array.isArray(value) ? value : [value];
  return [...new Set(source.map((entry) => String(entry)).filter(Boolean))];
}

function pointDistance(left, right) {
  return length3(subtract3(left, right));
}

function pointInBounds(point, minimum, maximum, margin = 0) {
  return point[0] >= minimum[0] - margin &&
    point[0] <= maximum[0] + margin &&
    point[1] >= minimum[1] - margin &&
    point[1] <= maximum[1] + margin &&
    point[2] >= minimum[2] - margin &&
    point[2] <= maximum[2] + margin;
}

function fnvBytes(hash, bytes) {
  for (let index = 0; index < bytes.length; index++) {
    hash ^= BigInt(bytes[index]);
    hash = BigInt.asUintN(64, hash * 1099511628211n);
  }
  return hash;
}

function fnvString(hash, value) {
  return fnvBytes(hash, new TextEncoder().encode(String(value)));
}

function fnvFloat32(hash, values) {
  return fnvBytes(
    hash,
    new Uint8Array(values.buffer, values.byteOffset, values.byteLength),
  );
}

function jsonArray(value) {
  if (Array.isArray(value)) return value.map(jsonArray);
  if (ArrayBuffer.isView(value)) return Array.from(value);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, jsonArray(entry)]),
    );
  }
  return value;
}

function makeMeshObject(geometry, material, name) {
  if (material && typeof material === 'object') {
    material.type = material.type || 'MeshStandardMaterial';
    if (material.isMeshStandardMaterial == null &&
        material.isMeshPhysicalMaterial == null &&
        material.isMeshBasicMaterial == null &&
        material.isShaderMaterial == null) {
      material.isMeshStandardMaterial = true;
    }
  }
  const object = {
    name,
    type: 'Mesh',
    isObject3D: true,
    isMesh: true,
    visible: true,
    geometry,
    material,
    position: { x: 0, y: 0, z: 0 },
    quaternion: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
    matrixWorld: { elements: identityMatrix() },
    children: [],
    updateMatrixWorld(parentMatrix = null) {
      const local = composeMatrix(
        [this.position.x, this.position.y, this.position.z],
        [
          this.quaternion.x,
          this.quaternion.y,
          this.quaternion.z,
          this.quaternion.w,
        ],
        [this.scale.x, this.scale.y, this.scale.z],
      );
      this.matrixWorld.elements = parentMatrix
        ? multiplyMatrix(parentMatrix, local)
        : local;
      for (const child of this.children) {
        child.updateMatrixWorld?.(this.matrixWorld.elements);
      }
    },
  };
  object.updateMatrixWorld();
  return object;
}

function makeGroupObject(name) {
  const object = makeMeshObject(null, null, name);
  object.type = 'Group';
  object.isMesh = false;
  delete object.geometry;
  delete object.material;
  object.add = function add(child) {
    if (!child || this.children.includes(child)) return this;
    child.parent = this;
    this.children.push(child);
    return this;
  };
  object.remove = function remove(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    if (child?.parent === this) child.parent = null;
    return this;
  };
  object.traverse = function traverse(callback) {
    callback(this);
    for (const child of this.children) {
      if (typeof child.traverse === 'function') child.traverse(callback);
      else callback(child);
    }
  };
  return object;
}

function makeFallbackScene() {
  const scene = makeGroupObject('CasimirDirectorStageScene');
  scene.type = 'Scene';
  scene.isScene = true;
  return scene;
}

function makeFallbackCamera() {
  const camera = makeMeshObject(null, null, 'CasimirDirectorCamera');
  camera.type = 'PerspectiveCamera';
  camera.isCamera = true;
  camera.isMesh = false;
  camera.fov = 42;
  camera.aspect = 16 / 9;
  camera.near = 0.1;
  camera.far = 250;
  camera.matrixWorldInverse = { elements: identityMatrix() };
  camera.projectionMatrix = { elements: identityMatrix() };
  camera.updateProjectionMatrix = function updateProjectionMatrix() {};
  camera.lookAt = function lookAt() {};
  delete camera.geometry;
  delete camera.material;
  return camera;
}

function geometryFromArrays(
  positions,
  normals,
  uvs,
  indices,
  minimum,
  maximum,
) {
  return {
    attributes: {
      position: {
        array: new Float32Array(positions),
        count: positions.length / 3,
        itemSize: 3,
      },
      normal: {
        array: new Float32Array(normals),
        count: normals.length / 3,
        itemSize: 3,
      },
      uv: {
        array: new Float32Array(uvs),
        count: uvs.length / 2,
        itemSize: 2,
      },
    },
    index: { array: new Uint32Array(indices) },
    boundingBox: {
      min: { x: minimum[0], y: minimum[1], z: minimum[2] },
      max: { x: maximum[0], y: maximum[1], z: maximum[2] },
    },
  };
}

function addBoxGeometry(
  positions,
  normals,
  uvs,
  indices,
  center,
  halfExtents,
) {
  const [cx, cy, cz] = center;
  const [hx, hy, hz] = halfExtents;
  const faces = [
    [[0, 0, 1], [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]],
    [[0, 0, -1], [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]],
    [[0, 1, 0], [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]]],
    [[0, -1, 0], [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]]],
    [[1, 0, 0], [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]],
    [[-1, 0, 0], [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]],
  ];
  for (const [normal, corners] of faces) {
    const base = positions.length / 3;
    for (const corner of corners) {
      positions.push(cx + corner[0], cy + corner[1], cz + corner[2]);
      normals.push(...normal);
      uvs.push(corner[0] > 0 ? 1 : 0, corner[1] > 0 ? 1 : 0);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function boxGeometry(width, height, depth) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  addBoxGeometry(
    positions,
    normals,
    uvs,
    indices,
    [0, 0, 0],
    [width * 0.5, height * 0.5, depth * 0.5],
  );
  return geometryFromArrays(
    positions,
    normals,
    uvs,
    indices,
    [-width * 0.5, -height * 0.5, -depth * 0.5],
    [width * 0.5, height * 0.5, depth * 0.5],
  );
}

function sphereGeometry(radius, segments = 24, rings = 16) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    const v = ring / rings;
    const theta = -Math.PI * 0.5 + Math.PI * v;
    const cy = Math.sin(theta);
    const cr = Math.cos(theta);
    for (let segment = 0; segment <= segments; segment++) {
      const u = segment / segments;
      const phi = Math.PI * 2 * u;
      const nx = Math.cos(phi) * cr;
      const nz = Math.sin(phi) * cr;
      positions.push(nx * radius, cy * radius, nz * radius);
      normals.push(nx, cy, nz);
      uvs.push(u, 1 - v);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      const first = ring * (segments + 1) + segment;
      const second = first + segments + 1;
      indices.push(first, second, first + 1, first + 1, second, second + 1);
    }
  }
  return geometryFromArrays(
    positions,
    normals,
    uvs,
    indices,
    [-radius, -radius, -radius],
    [radius, radius, radius],
  );
}

function capsuleGeometry(radius, halfHeight, segments = 18) {
  const rings = [];
  for (let index = 0; index <= 5; index++) {
    const angle = -Math.PI * 0.5 + Math.PI * 0.5 * index / 5;
    rings.push({
      y: -halfHeight + radius * Math.sin(angle),
      radius: radius * Math.cos(angle),
    });
  }
  for (let index = 1; index <= 5; index++) {
    const angle = Math.PI * 0.5 * index / 5;
    rings.push({
      y: halfHeight + radius * Math.sin(angle),
      radius: radius * Math.cos(angle),
    });
  }
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let ring = 0; ring < rings.length; ring++) {
    for (let segment = 0; segment <= segments; segment++) {
      const phi = Math.PI * 2 * segment / segments;
      const nx = Math.cos(phi);
      const nz = Math.sin(phi);
      positions.push(
        nx * rings[ring].radius,
        rings[ring].y,
        nz * rings[ring].radius,
      );
      normals.push(nx, 0, nz);
      uvs.push(segment / segments, ring / (rings.length - 1));
    }
  }
  for (let ring = 0; ring + 1 < rings.length; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      const first = ring * (segments + 1) + segment;
      const second = first + segments + 1;
      indices.push(first, second, first + 1, first + 1, second, second + 1);
    }
  }
  return geometryFromArrays(
    positions,
    normals,
    uvs,
    indices,
    [-radius, -halfHeight - radius, -radius],
    [radius, halfHeight + radius, radius],
  );
}

function propGeometry(assetId, bounds) {
  const [width, height, depth] = bounds;
  if (assetId === 'prop_sphere') {
    return sphereGeometry(Math.min(width, height, depth) * 0.5);
  }
  if (assetId === 'prop_capsule') {
    const radius = Math.min(width, depth) * 0.5;
    return capsuleGeometry(radius, Math.max(1e-4, height * 0.5 - radius));
  }
  return boxGeometry(width, height, depth);
}

function makeSkinnedCharacter(material) {
  const segmentCount = 6;
  const segmentLength = 0.255;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const skinIndices = [];
  const skinWeights = [];
  for (let bone = 0; bone < segmentCount; bone++) {
    const start = positions.length / 3;
    addBoxGeometry(
      positions,
      normals,
      uvs,
      indices,
      [0, 0.13 + (bone + 0.5) * segmentLength, 0],
      [
        0.30 - bone * 0.012,
        segmentLength * 0.48,
        0.21 - bone * 0.008,
      ],
    );
    for (let vertex = start; vertex < positions.length / 3; vertex++) {
      skinIndices.push(bone, Math.max(0, bone - 1), 0, 0);
      skinWeights.push(1, 0, 0, 0);
    }
  }
  const geometry = geometryFromArrays(
    positions,
    normals,
    uvs,
    indices,
    [-0.32, 0, -0.24],
    [0.32, 1.72, 0.24],
  );
  geometry.attributes.skinIndex = {
    array: new Uint16Array(skinIndices),
    count: positions.length / 3,
    itemSize: 4,
  };
  geometry.attributes.skinWeight = {
    array: new Float32Array(skinWeights),
    count: positions.length / 3,
    itemSize: 4,
  };

  const bones = Array.from({ length: segmentCount }, () => ({
    matrixWorld: identityMatrix(),
  }));
  const restInverse = Array.from(
    { length: segmentCount },
    (_, bone) => translationMatrix(0, -(0.13 + bone * segmentLength), 0),
  );
  const boneMatrices = new Float32Array(segmentCount * 16);
  const animatedWorld = Array.from({ length: segmentCount }, identityMatrix);
  const skeleton = {
    bones,
    boneMatrices,
    evaluatePose(timeSec = 0, action = 'idle', gaze = null) {
      const actionPhase = action === 'walk' ? timeSec * 5.1 :
        action === 'wave' ? timeSec * 3.2 :
        action === 'talk' ? timeSec * 1.8 :
        action === 'sit' ? timeSec * 1.1 :
        timeSec * 1.25;
      const bob = action === 'walk'
        ? Math.abs(Math.sin(actionPhase)) * 0.035
        : Math.sin(actionPhase) * (action === 'idle' ? 0.012 : 0.02);
      const root = translationMatrix(0, bob, 0);
      animatedWorld[0] = root;
      for (let bone = 1; bone < segmentCount; bone++) {
        let swing = Math.sin(actionPhase + bone * 0.34) *
          (action === 'walk' ? 0.085 : action === 'sit' ? 0.02 : 0.035);
        if (action === 'wave' && bone >= 4) {
          swing += Math.sin(actionPhase * 1.8) * 0.2;
        }
        if (action === 'talk') swing *= 0.45;
        const c = Math.cos(swing);
        const s = Math.sin(swing);
        const local = new Float32Array([
          c, s, 0, 0,
          -s, c, 0, 0,
          0, 0, 1, 0,
          0, segmentLength, 0, 1,
        ]);
        animatedWorld[bone] = multiplyMatrix(animatedWorld[bone - 1], local);
      }
      if (gaze && gaze.weight > 0) {
        const top = multiplyMatrix(
          animatedWorld[segmentCount - 1],
          directionMatrix(gaze.pitch * gaze.weight),
        );
        animatedWorld[segmentCount - 1] = top;
      }
      for (let bone = 0; bone < segmentCount; bone++) {
        bones[bone].matrixWorld = animatedWorld[bone];
        boneMatrices.set(
          multiplyMatrix(animatedWorld[bone], restInverse[bone]),
          bone * 16,
        );
      }
    },
  };

  const body = makeMeshObject(geometry, material, 'director-character-body');
  body.type = 'SkinnedMesh';
  body.isSkinnedMesh = true;
  body.skeleton = skeleton;
  body.frustumCulled = false;
  return body;
}

function directionMatrix(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return new Float32Array([
    1, 0, 0, 0,
    0, c, s, 0,
    0, -s, c, 0,
    0, 0, 0, 1,
  ]);
}

function makeFaceMesh(material) {
  const geometry = sphereGeometry(0.30, 24, 16);
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes = { position: [], normal: [] };
  const channelNames = ['jawOpen', 'visemeAa', 'visemeEe', 'visemeOo'];
  for (const name of channelNames) {
    const targetPositions = new Float32Array(
      geometry.attributes.position.array.length,
    );
    const targetNormals = new Float32Array(
      geometry.attributes.normal.array.length,
    );
    const base = geometry.attributes.position.array;
    for (let vertex = 0; vertex < base.length / 3; vertex++) {
      const offset = vertex * 3;
      const x = base[offset];
      const y = base[offset + 1];
      const z = base[offset + 2];
      const lowerFace = clamp01((-y + 0.08) / 0.38) *
        clamp01((z + 0.25) / 0.8);
      if (name === 'jawOpen') {
        targetPositions[offset + 1] = -0.18 * lowerFace;
        targetPositions[offset + 2] = 0.06 * lowerFace;
      } else if (name === 'visemeAa') {
        targetPositions[offset] = x * 0.17 * lowerFace;
        targetPositions[offset + 1] = -0.045 * lowerFace;
        targetPositions[offset + 2] = 0.035 * lowerFace;
      } else if (name === 'visemeEe') {
        targetPositions[offset] = x * 0.24 * lowerFace;
        targetPositions[offset + 1] = 0.02 * lowerFace;
      } else {
        targetPositions[offset] = -x * 0.20 * lowerFace;
        targetPositions[offset + 2] = 0.08 * lowerFace;
      }
      targetNormals[offset] = targetPositions[offset] * 0.5;
      targetNormals[offset + 1] = targetPositions[offset + 1] * 0.5;
      targetNormals[offset + 2] = targetPositions[offset + 2] * 0.5;
    }
    geometry.morphAttributes.position.push(targetPositions);
    geometry.morphAttributes.normal.push(targetNormals);
  }
  const face = makeMeshObject(geometry, material, 'director-character-face');
  face.type = 'MorphMesh';
  face.morphTargetInfluences = new Float32Array(channelNames.length);
  face.morphTargetDictionary = Object.fromEntries(
    channelNames.map((name, index) => [name, index]),
  );
  return face;
}

function makeBuiltInAssets() {
  return [
    {
      id: 'character_actor',
      kind: 'character',
      bounds: [0.64, 1.72, 0.48],
      capabilities: ['skinned', 'viseme', 'animation', 'look_at'],
      material: { color: { r: 0.12, g: 0.66, b: 0.98 }, roughness: 0.22, metalness: 0.5 },
    },
    {
      id: 'prop_crate',
      kind: 'prop',
      bounds: [0.72, 0.72, 0.72],
      capabilities: ['physics'],
      material: { color: { r: 0.88, g: 0.48, b: 0.16 }, roughness: 0.35, metalness: 0.28 },
    },
    {
      id: 'prop_sphere',
      kind: 'prop',
      bounds: [0.62, 0.62, 0.62],
      capabilities: ['physics'],
      material: { color: { r: 0.25, g: 0.78, b: 0.72 }, roughness: 0.2, metalness: 0.52 },
    },
    {
      id: 'prop_capsule',
      kind: 'prop',
      bounds: [0.42, 1.04, 0.42],
      capabilities: ['physics'],
      material: { color: { r: 0.52, g: 0.38, b: 0.94 }, roughness: 0.26, metalness: 0.45 },
    },
    {
      id: 'prop_pillar',
      kind: 'prop',
      bounds: [0.52, 2.6, 0.52],
      capabilities: ['physics'],
      material: { color: { r: 0.44, g: 0.57, b: 0.72 }, roughness: 0.33, metalness: 0.36 },
    },
    {
      id: 'prop_table',
      kind: 'prop',
      bounds: [1.8, 0.82, 0.92],
      capabilities: ['physics', 'surface'],
      material: { color: { r: 0.35, g: 0.24, b: 0.16 }, roughness: 0.44, metalness: 0.16 },
    },
    {
      id: 'environment_floor',
      kind: 'environment',
      bounds: [18, 0.24, 14],
      capabilities: ['physics', 'surface'],
      material: { color: { r: 0.045, g: 0.075, b: 0.11 }, roughness: 0.32, metalness: 0.58 },
    },
  ];
}

function makeStandardAnchors() {
  return [
    {
      id: 'stage_floor',
      kind: 'ground',
      position: [0, 0, 0],
      rotationY: 0,
      bounds: { min: [-9, 0, -7], max: [9, 0, 7] },
      surfaceY: 0,
      tags: ['standard', 'ground'],
    },
    {
      id: 'center_stage',
      kind: 'mark',
      position: [0, 0, 0],
      rotationY: 0,
      bounds: { min: [-1.2, 0, -1.2], max: [1.2, 0, 1.2] },
      surfaceY: 0,
      tags: ['standard', 'actor', 'center'],
    },
    {
      id: 'left_mark',
      kind: 'mark',
      position: [-3.2, 0, 0.4],
      rotationY: Math.PI * 0.5,
      bounds: { min: [-3.8, 0, -0.2], max: [-2.6, 0, 1.0] },
      surfaceY: 0,
      tags: ['standard', 'mark', 'left'],
    },
    {
      id: 'right_mark',
      kind: 'mark',
      position: [3.2, 0, 0.4],
      rotationY: -Math.PI * 0.5,
      bounds: { min: [2.6, 0, -0.2], max: [3.8, 0, 1.0] },
      surfaceY: 0,
      tags: ['standard', 'mark', 'right'],
    },
    {
      id: 'table_top',
      kind: 'surface',
      position: [4.1, 0.82, 0],
      rotationY: 0,
      bounds: { min: [3.2, 0.82, -0.46], max: [5.0, 0.82, 0.46] },
      surfaceY: 0.82,
      tags: ['standard', 'surface', 'table'],
    },
    {
      id: 'drop_zone',
      kind: 'zone',
      position: [0, 2.8, -2.4],
      rotationY: 0,
      bounds: { min: [-2.8, 0, -4.2], max: [2.8, 5.4, -0.6] },
      surfaceY: 2.8,
      tags: ['standard', 'zone', 'physics'],
    },
  ];
}

/**
 * Semantic director runtime. Rendering and physics remain replaceable; the
 * stage owns deterministic timeline state and serializable scene metadata.
 */
export class CasimirDirectorStage {
  constructor(options = {}) {
    if (!options || typeof options !== 'object') {
      throw new TypeError('CasimirDirectorStage options must be an object');
    }
    this.renderer = options.renderer ?? null;
    this.scene = options.scene ?? makeFallbackScene();
    this.camera = options.camera ?? makeFallbackCamera();
    if (!this.scene || typeof this.scene !== 'object') {
      throw new TypeError('CasimirDirectorStage requires a scene object');
    }
    if (!this.camera || typeof this.camera !== 'object') {
      throw new TypeError('CasimirDirectorStage requires a camera object');
    }
    this.THREE = options.THREE ?? globalThis.THREE ?? null;
    this._providedPhysicsWorld = options.physicsWorld ?? null;
    this._physicsWorld = null;
    this._physicsOptions = {
      maxBodies: Math.max(64, Math.trunc(finiteNumber(options.maxBodies, 256))),
      maxBodyPairs: 8192,
      maxContactConstraints: 4096,
      tempAllocatorBytes: 32 * 1024 * 1024,
      maxThreads: 0,
      maxRays: 32,
      maxContactEvents: 512,
      gravity: vec3(options.gravity, [0, -9.81, 0]),
      fixedTimeStep: 1 / 60,
      maxSubSteps: 4,
      ...(options.physicsOptions || {}),
    };
    this._assets = new Map();
    for (const asset of makeBuiltInAssets()) {
      this._assets.set(asset.id, {
        ...asset,
        bounds: [...asset.bounds],
        capabilities: [...asset.capabilities],
        builtIn: true,
      });
    }
    this._anchors = new Map();
    for (const anchor of makeStandardAnchors()) this.registerAnchor(anchor);
    this._entities = new Map();
    this._entitySequence = 0;
    this._audioTracks = [];
    this._audioSequence = 0;
    this._timeSec = 0;
    this._lastDt = 0;
    this._activeShot = null;
    this._activeExporter = null;
    this._lastExportStats = null;
    this._disposed = false;
    this._errorSeq = 0;
    this._groundBodyId = 0;
    this._groundBodyCreated = false;
    this._verification = {
      visemeActiveFrames: 0,
      visemeMaxWeight: 0,
      movedBodyCount: 0,
      actions: [],
    };
    this._setDefaultShot();
  }

  get disposed() {
    return this._disposed;
  }

  get timeSec() {
    return this._timeSec;
  }

  get entityCount() {
    return this._entities.size;
  }

  get audioTracks() {
    return this._audioTracks.map((track) => ({
      id: track.id,
      uri: track.uri,
      startSec: track.startSec,
      volume: track.volume,
      loop: track.loop,
      targetEntityId: track.targetEntityId,
      hasVisemeEnvelope: !!track.envelope,
    }));
  }

  get physicsWorld() {
    this._ensureLive();
    if (!this._physicsWorld) {
      this._physicsWorld = this._providedPhysicsWorld ??
        new CasimirPhysicsWorld(this._physicsOptions);
      this._providedPhysicsWorld = this._physicsWorld;
    }
    return this._physicsWorld;
  }

  registerAsset(asset) {
    this._ensureLive();
    if (!asset || typeof asset !== 'object') {
      throw new TypeError('asset must be an object');
    }
    const id = String(asset.id || '');
    if (!/^casimir-asset:\/\/[^/?#\0]+\/[^?#\0]+$/.test(id)) {
      throw new TypeError(
        'External asset id must be a casimir-asset:// URI',
      );
    }
    const kind = String(asset.kind || 'prop');
    if (!ASSET_KINDS.has(kind)) {
      throw new TypeError(`Unsupported asset kind: ${kind}`);
    }
    if (this._assets.has(id)) {
      throw new Error(`Asset already registered: ${id}`);
    }
    const normalized = {
      id,
      kind,
      bounds: normalizeAssetBounds(asset.bounds),
      capabilities: tagList(asset.capabilities),
      dimensions: asset.dimensions ?? null,
      material: asset.material ?? null,
      createObject:
        typeof asset.createObject === 'function'
          ? asset.createObject
          : null,
      builtIn: false,
    };
    this._assets.set(id, normalized);
    return this._assetJSON(normalized);
  }

  listAssets() {
    this._ensureLive();
    return [...this._assets.values()].map((asset) => this._assetJSON(asset));
  }

  registerAnchor(anchor) {
    this._ensureLive();
    if (!anchor || typeof anchor !== 'object') {
      throw new TypeError('anchor must be an object');
    }
    const id = String(anchor.id || '').trim();
    if (!id) throw new TypeError('anchor.id is required');
    const kind = String(anchor.kind || 'custom');
    if (!ANCHOR_KINDS.has(kind)) {
      throw new TypeError(`Unsupported anchor kind: ${kind}`);
    }
    const position = vec3(anchor.position);
    const normalized = {
      id,
      kind,
      position,
      rotationY: finiteNumber(anchor.rotationY, 0),
      bounds: normalizeAnchorBounds({
        ...anchor,
        position,
        surfaceY: finiteNumber(anchor.surfaceY, position[1]),
      }),
      surfaceY: finiteNumber(anchor.surfaceY, position[1]),
      tags: tagList(anchor.tags),
    };
    this._anchors.set(id, normalized);
    return this._anchorJSON(normalized);
  }

  queryAnchors(filter = {}) {
    this._ensureLive();
    if (filter == null) filter = {};
    if (typeof filter !== 'object') {
      throw new TypeError('anchor filter must be an object');
    }
    const tag = filter.tag == null ? '' : String(filter.tag);
    const kind = filter.kind == null ? '' : String(filter.kind);
    const near = this._normalizeNearFilter(filter.near);
    const limit = filter.limit == null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Math.trunc(finiteNumber(filter.limit, 0)));
    return [...this._anchors.values()]
      .filter((anchor) => !kind || anchor.kind === kind)
      .filter((anchor) => !tag || anchor.tags.includes(tag))
      .filter((anchor) =>
        !near || pointDistance(anchor.position, near.point) <= near.radius,
      )
      .sort((left, right) =>
        near
          ? pointDistance(left.position, near.point) -
            pointDistance(right.position, near.point)
          : left.id.localeCompare(right.id),
      )
      .slice(0, limit)
      .map((anchor) => this._anchorJSON(anchor));
  }

  spawnEntity(spec) {
    this._ensureLive();
    if (!spec || typeof spec !== 'object') {
      throw new TypeError('spawnEntity requires an entity spec');
    }
    const assetId = String(spec.assetId || '');
    const asset = this._assets.get(assetId);
    if (!asset) throw new Error(`Unknown asset: ${assetId || '(missing)'}`);
    const requestedId = spec.entityId == null
      ? ''
      : String(spec.entityId).trim();
    if (requestedId && this._entities.has(requestedId)) {
      throw new Error(`Entity already exists: ${requestedId}`);
    }
    const entityId = requestedId || this._nextEntityId();
    const anchor = spec.anchorId == null
      ? null
      : this._anchors.get(String(spec.anchorId));
    if (spec.anchorId != null && !anchor) {
      throw new Error(`Unknown anchor: ${spec.anchorId}`);
    }
    const offset = vec3(spec.offset);
    const scale = normalizeScale(spec.scale);
    const localBounds = {
      min: [
        -asset.bounds[0] * 0.5,
        asset.kind === 'character' ? 0 : -asset.bounds[1] * 0.5,
        -asset.bounds[2] * 0.5,
      ],
      max: [
        asset.bounds[0] * 0.5,
        asset.kind === 'character'
          ? asset.bounds[1]
          : asset.bounds[1] * 0.5,
        asset.bounds[2] * 0.5,
      ],
    };
    let position;
    if (anchor) {
      position = [
        anchor.position[0] + offset[0],
        anchor.surfaceY + offset[1] - localBounds.min[1] * scale[1],
        anchor.position[2] + offset[2],
      ];
    } else if (spec.position != null) {
      position = vec3(spec.position);
    } else {
      position = [offset[0], offset[1], offset[2]];
    }
    let rotation = vec4(spec.rotation);
    if (anchor && spec.rotation == null) {
      rotation = yawQuaternion(anchor.rotationY);
    }
    const color = normalizeColor(
      spec.color ??
      asset.material?.color ??
      (asset.kind === 'character' ? '#2aa9fa' : '#76a9cf'),
    );
    const material = {
      ...(asset.material || {}),
      ...(spec.material || {}),
      color,
    };
    const object = this._createAssetObject(
      asset,
      entityId,
      material,
      spec,
      localBounds,
    );
    if (!object || typeof object !== 'object') {
      throw new Error(`Asset factory returned no object for ${assetId}`);
    }
    object.name = object.name || entityId;
    object.userData = {
      ...(object.userData || {}),
      casimirDirectorEntityId: entityId,
      assetId,
    };
    object.position = object.position || { x: 0, y: 0, z: 0 };
    object.quaternion = object.quaternion || { x: 0, y: 0, z: 0, w: 1 };
    object.scale = object.scale || { x: 1, y: 1, z: 1 };
    copyVec(object.position, position);
    copyQuat(object.quaternion, rotation);
    copyVec(object.scale, scale);
    object.visible = spec.visible !== false;
    let parts = object.__directorParts || null;
    if (!parts && asset.kind === 'character') {
      parts = this._createCharacterParts(object, entityId, material);
      object.__directorParts = parts;
    }
    const entity = {
      id: entityId,
      assetId,
      asset,
      object,
      parts,
      position,
      rotation,
      scale,
      localBounds,
      bounds: this._worldBounds(position, rotation, scale, localBounds),
      spawnPosition: [...position],
      spawnAnchorId: anchor?.id ?? null,
      spawnAnchorSurfaceY: anchor?.surfaceY ?? null,
      action: {
        name: 'idle',
        startTime: this._timeSec,
        speed: 1,
        walkTo: null,
        walkFrom: [...position],
      },
      overlayAction: null,
      expression: 'neutral',
      look: null,
      gaze: {
        yaw: 0,
        pitch: 0,
        weight: 0,
        direction: [0, 0, 1],
      },
      visemes: { ...ZERO_VISEMES },
      physics: null,
      owned: spec.object == null,
    };
    this._entities.set(entityId, entity);
    this._addToScene(object);
    this._updateEntityWorld(entity);
    if (parts) this._applyCharacterPose(entity, 0, true);
    return this._entityJSON(entity);
  }

  removeEntity(entityId) {
    this._ensureLive();
    const id = String(entityId || '');
    const entity = this._entities.get(id);
    if (!entity) return false;
    if (entity.physics?.bodyId && this._physicsWorld) {
      try {
        this._physicsWorld.removeBody(entity.physics.bodyId);
      } catch {
        this._errorSeq++;
      }
    }
    this._removeFromScene(entity.object);
    this._disposeObject(entity.object, entity.owned);
    this._entities.delete(id);
    return true;
  }

  getEntity(entityId) {
    this._ensureLive();
    const entity = this._entities.get(String(entityId || ''));
    return entity ? this._entityJSON(entity) : null;
  }

  attachJoltBody(entityId, desc = {}) {
    this._ensureLive();
    const entity = this._requireEntity(entityId);
    const motionType = String(desc.motionType || 'dynamic');
    const shape = String(desc.shape || 'box');
    if (!MOTION_TYPES.has(motionType)) {
      throw new TypeError(`Unsupported motionType: ${motionType}`);
    }
    if (!SHAPES.has(shape)) {
      throw new TypeError(`Unsupported shape: ${shape}`);
    }
    const world = this.physicsWorld;
    if (!this._groundBodyCreated) {
      this._groundBodyId = world.addBody({
        shapeType: 'box',
        motionType: 'static',
        position: [0, -0.15, 0],
        rotation: [0, 0, 0, 1],
        halfExtents: [10, 0.15, 10],
        friction: 0.86,
        restitution: 0,
      });
      this._groundBodyCreated = true;
    }
    if (entity.physics?.bodyId) {
      throw new Error(`Entity already has a physics body: ${entity.id}`);
    }
    let dimensions = [
      entity.worldDimensions[0],
      entity.worldDimensions[1],
      entity.worldDimensions[2],
    ];
    if (desc.halfExtents != null) {
      const halfExtents = vec3(desc.halfExtents, [0.5, 0.5, 0.5]);
      dimensions = halfExtents.map((value) =>
        Math.max(2e-4, Math.abs(value) * 2),
      );
    } else if (shape === 'sphere' && desc.radius != null) {
      const diameter = Math.max(2e-4, finiteNumber(desc.radius, 0.5) * 2);
      dimensions = [diameter, diameter, diameter];
    } else if (
      shape === 'capsule' &&
      (desc.radius != null || desc.halfHeight != null)
    ) {
      const radius = Math.max(
        1e-4,
        finiteNumber(desc.radius, Math.min(dimensions[0], dimensions[2]) * 0.5),
      );
      const halfHeight = Math.max(
        0,
        finiteNumber(desc.halfHeight, Math.max(0, dimensions[1] * 0.5 - radius)),
      );
      dimensions = [radius * 2, (halfHeight + radius) * 2, radius * 2];
    }
    let shapeDesc;
    if (shape === 'sphere') {
      shapeDesc = {
        shapeType: 'sphere',
        radius: Math.max(1e-4, Math.min(...dimensions) * 0.5),
      };
    } else if (shape === 'capsule') {
      const radius = Math.max(1e-4, Math.min(dimensions[0], dimensions[2]) * 0.5);
      shapeDesc = {
        shapeType: 'capsule',
        radius,
        halfHeight: Math.max(1e-4, dimensions[1] * 0.5 - radius),
      };
    } else {
      shapeDesc = {
        shapeType: 'box',
        halfExtents: dimensions.map((value) => Math.max(1e-4, value * 0.5)),
      };
    }
    const bodyId = world.addBody({
      ...shapeDesc,
      motionType,
      position: [...entity.position],
      rotation: [...entity.rotation],
      mass: motionType === 'dynamic'
        ? Math.max(0.05, finiteNumber(desc.mass, 1))
        : undefined,
      friction: clamp(finiteNumber(desc.friction, 0.56), 0, 4),
      restitution: clamp(finiteNumber(desc.restitution, 0.08), 0, 1),
      linearDamping: clamp(finiteNumber(desc.linearDamping, 0.04), 0, 8),
      angularDamping: clamp(finiteNumber(desc.angularDamping, 0.1), 0, 8),
      isSensor: desc.isSensor === true,
    }, entity.object);
    if (desc.linearVelocity != null && bodyId) {
      world.setBodyVelocity(
        bodyId,
        vec3(desc.linearVelocity),
        vec3(desc.angularVelocity),
      );
    }
    entity.physics = {
      bodyId,
      motionType,
      shape,
      initialPosition: [...entity.position],
      moved: false,
    };
    return {
      entityId: entity.id,
      bodyId,
      motionType,
      shape,
      dimensions: [...dimensions],
      native: this.physicsWorld._physics?.isNative === true,
    };
  }

  setAnimPose(entityId, spec = {}) {
    this._ensureLive();
    const entity = this._requireCharacter(entityId);
    if (!spec || typeof spec !== 'object') {
      throw new TypeError('setAnimPose requires a pose spec');
    }
    const action = String(spec.action ?? spec.pose ?? spec.name ?? 'idle');
    if (!ACTIONS.has(action)) {
      throw new TypeError(`Unsupported action: ${action}`);
    }
    const speed = Math.max(0.01, finiteNumber(spec.speed, 1));
    const expression = String(spec.expression ?? entity.expression);
    if (!EXPRESSIONS.has(expression)) {
      throw new TypeError(`Unsupported expression: ${expression}`);
    }
    const controller = {
      name: action,
      startTime: this._timeSec,
      speed,
      walkTo: spec.walkTo == null ? null : vec3(spec.walkTo),
      walkFrom: [...entity.position],
    };
    if (spec.additive === true && entity.action.name !== 'idle') {
      entity.overlayAction = controller;
    } else {
      entity.action = controller;
      entity.overlayAction = null;
    }
    entity.expression = expression;
    this._verification.actions.push(action);
    this._applyCharacterPose(entity, 0, true);
    return this._poseJSON(entity);
  }

  setLookAt(entityId, target, options = {}) {
    this._ensureLive();
    const entity = this._requireCharacter(entityId);
    const weight = clamp01(options?.weight ?? 1);
    if (target == null) {
      entity.look = null;
      entity.gaze.weight = 0;
      return this._lookJSON(entity);
    }
    if (Array.isArray(target) || ArrayBuffer.isView(target)) {
      vec3(target);
    } else if (String(target) !== 'camera') {
      this._requireEntity(target);
    }
    entity.look = {
      target: Array.isArray(target) || ArrayBuffer.isView(target)
        ? vec3(target)
        : String(target),
      weight,
      startTime: this._timeSec,
    };
    this._applyCharacterPose(entity, 0, true);
    return this._lookJSON(entity);
  }

  async addAudioLipsync(spec) {
    this._ensureLive();
    if (!spec || typeof spec !== 'object') {
      throw new TypeError('addAudioLipsync requires an audio spec');
    }
    const uri = normalizeUri(spec.uri);
    const startSec = Math.max(0, finiteNumber(spec.startSec, 0));
    const volume = clamp(finiteNumber(spec.volume, 1), 0, 4);
    const targetEntityId = spec.targetEntityId == null
      ? null
      : String(spec.targetEntityId);
    if (targetEntityId) this._requireCharacter(targetEntityId);
    let envelope = null;
    if (targetEntityId && /\.wav$/i.test(uri)) {
      let wavBuffer = spec.wavBuffer;
      if (wavBuffer == null) {
        const response = await globalThis.fetch?.(uri, { cache: 'no-store' });
        if (!response?.ok) {
          throw new Error(
            `WAV preload failed: ${response?.status || 'fetch unavailable'} ${uri}`,
          );
        }
        wavBuffer = await response.arrayBuffer();
      }
      envelope = buildVisemeEnvelopeFromWav(wavBuffer, {
        fps: Math.max(1, finiteNumber(spec.lipsyncFps, 60)),
      });
    }
    const track = {
      id: `audio:${String(++this._audioSequence).padStart(3, '0')}`,
      uri,
      startSec,
      volume,
      loop: spec.loop === true,
      targetEntityId,
      envelope,
    };
    this._audioTracks.push(track);
    return this.audioTracks[this.audioTracks.length - 1];
  }

  setCameraShot(spec = {}) {
    this._ensureLive();
    if (!spec || typeof spec !== 'object') {
      throw new TypeError('setCameraShot requires a shot spec');
    }
    const preset = String(spec.preset || 'medium');
    if (!SHOT_PRESETS.has(preset)) {
      throw new TypeError(`Unsupported camera preset: ${preset}`);
    }
    if (spec.targetEntityId != null) {
      this._requireEntity(spec.targetEntityId);
    }
    if (spec.targetAnchorId != null &&
        !this._anchors.has(String(spec.targetAnchorId))) {
      throw new Error(`Unknown anchor: ${spec.targetAnchorId}`);
    }
    this._activeShot = {
      preset,
      targetEntityId: spec.targetEntityId == null
        ? null
        : String(spec.targetEntityId),
      targetAnchorId: spec.targetAnchorId == null
        ? null
        : String(spec.targetAnchorId),
      lookAt: spec.lookAt == null ? null : vec3(spec.lookAt),
      fov: spec.fov == null ? null : clamp(finiteNumber(spec.fov, 42), 8, 140),
      distance: spec.distance == null
        ? null
        : Math.max(0.2, finiteNumber(spec.distance, 5.5)),
      elevation: spec.elevation == null
        ? null
        : finiteNumber(spec.elevation, 2.5),
      orbitSpeed: finiteNumber(spec.orbitSpeed, 0.12),
      dollyEnd: spec.dollyEnd == null ? null : vec3(spec.dollyEnd),
      durationSec: Math.max(0.001, finiteNumber(spec.durationSec, 1)),
      startTime: this._timeSec,
      startEye: null,
    };
    this._applyCameraShot(0, true);
    return this._shotJSON(this._activeShot);
  }

  async renderOffscreen(spec = {}) {
    this._ensureLive();
    if (!spec || typeof spec !== 'object') {
      throw new TypeError('renderOffscreen requires a spec');
    }
    if (!this.renderer || typeof this.renderer.render !== 'function') {
      return {
        unsupported: true,
        reason: 'A renderer with render(scene, camera) is required',
        stateHash: this.computeStateHash(),
        audioTrackCount: this._audioTracks.length,
      };
    }
    if (this._activeExporter) {
      throw new Error('An offline export is already active');
    }
    const fps = Math.max(1, finiteNumber(spec.fps, 60));
    const dt = 1 / fps;
    const totalFrames = spec.totalFrames != null
      ? Math.max(1, Math.trunc(finiteNumber(spec.totalFrames, 1)))
      : Math.max(
        1,
        Math.ceil(Math.max(dt, finiteNumber(spec.durationSec, 1)) * fps),
      );
    const width = Math.max(2, Math.trunc(finiteNumber(spec.width, 1920)));
    const height = Math.max(2, Math.trunc(finiteNumber(spec.height, 1080)));
    const codec = String(spec.codec || 'hevc10');
    const outputPath = String(
      spec.outputPath ?? spec.output ?? 'casimir-asset://c1/director_stage.mp4',
    );
    if (spec.upscaler && typeof this.renderer.setUpscaler === 'function') {
      this.renderer.setUpscaler(spec.upscaler, spec.quality || 'quality');
    }
    const exporter = new CasimirOfflineExporter(
      this.renderer,
      this.scene,
      this.camera,
      {
        width,
        height,
        fps,
        codec,
        bitrateMbps: spec.bitrateMbps,
        warmupFrames: Math.max(0, Math.trunc(finiteNumber(spec.warmupFrames, 12))),
        outputPath,
        physicsWorld: this.physicsWorld,
        audioTracks: this._audioTracks.map((track) => ({
          uri: track.uri,
          startSec: track.startSec,
          volume: track.volume,
          loop: track.loop,
        })),
        onStep: ({ timeSec, dt: frameDt, isWarmup }) => {
          this._applyTimeline(frameDt, timeSec, isWarmup);
        },
      },
    );
    this._activeExporter = exporter;
    try {
      const result = await exporter.renderRange({
        totalFrames,
        onProgress: ({ completedFrames, totalFrames: frameTotal }) => {
          this._refreshAllWorld();
          this._updateBodyMotionStats();
          if (completedFrames === frameTotal) {
            this._timeSec = frameTotal / fps;
            this._applyCameraShot(frameTotal / fps, false);
          }
        },
      });
      this._refreshAllWorld();
      this._updateBodyMotionStats();
      const stateHash = this.computeStateHash();
      const stats = {
        ...result,
        fixedDt: dt,
        stateHash,
        audioTrackCount: this._audioTracks.length,
        verification: {
          ...this._verification,
          actions: [...this._verification.actions],
        },
      };
      this._lastExportStats = stats;
      return stats;
    } catch (error) {
      this._errorSeq++;
      throw error;
    } finally {
      this._activeExporter = null;
      await exporter.dispose();
    }
  }

  getTelemetry() {
    this._ensureLive();
    const rendererStats =
      typeof this.renderer?.getStats === 'function'
        ? this.renderer.getStats()
        : {};
    const adapter = rendererStats?.adapter || {};
    const memoryUsage = rendererStats?.gpuMemory || {};
    const physicsErrorSeq = Number(
      globalThis.__casimirPhysicsDiagnostics?.errorSeq || 0,
    );
    return {
      isNative: this.renderer?.isNative === true &&
        rendererStats?.isNative !== false,
      entityCount: this._entities.size,
      physicsBodyCount:
        [...this._entities.values()].filter((entity) => entity.physics).length +
        (this._groundBodyCreated ? 1 : 0),
      audioTrackCount: this._audioTracks.length,
      activeShot: this._activeShot ? this._shotJSON(this._activeShot) : null,
      timeSec: this._timeSec,
      rendererStats: jsonArray(rendererStats),
      gpuMemory: {
        usedBytes: Number(
          memoryUsage.usedBytes ??
          adapter.dedicatedVideoMemoryUsed ??
          adapter.videoMemoryUsed ??
          0,
        ),
        budgetBytes: Number(
          memoryUsage.budgetBytes ??
          adapter.dedicatedVideoMemory ??
          adapter.videoMemory ??
          0,
        ),
        source: memoryUsage.usedBytes != null
          ? 'renderer.gpuMemory'
          : 'renderer.adapter',
      },
      errorSeq:
        Number(rendererStats?.errorSeq || 0) + this._errorSeq,
      physicsErrorSeq,
      lastExportStats: this._lastExportStats
        ? jsonArray(this._lastExportStats)
        : null,
      verification: {
        ...this._verification,
        actions: [...this._verification.actions],
      },
    };
  }

  computeStateHash() {
    this._ensureLive();
    let hash = 14695981039346656037n;
    hash = fnvString(hash, 'CasimirDirectorStage:v1');
    const entities = [...this._entities.values()]
      .sort((left, right) => left.id.localeCompare(right.id));
    for (const entity of entities) {
      hash = fnvString(hash, entity.id);
      hash = fnvString(hash, entity.assetId);
      const position = this._readEntityPosition(entity);
      const rotation = this._readEntityRotation(entity);
      hash = fnvFloat32(hash, new Float32Array([
        ...position,
        ...rotation,
        ...entity.scale,
      ]));
      if (entity.parts?.skeleton) {
        hash = fnvFloat32(hash, entity.parts.skeleton.boneMatrices);
      }
      if (entity.parts?.face?.morphTargetInfluences) {
        hash = fnvFloat32(
          hash,
          new Float32Array(entity.parts.face.morphTargetInfluences),
        );
      }
      hash = fnvString(hash, entity.action.name);
      hash = fnvFloat32(hash, new Float32Array([
        this._actionTime(entity),
        entity.action.speed,
        entity.overlayAction ? this._actionTime(entity, true) : 0,
      ]));
      hash = fnvFloat32(hash, new Float32Array([
        entity.gaze.direction[0],
        entity.gaze.direction[1],
        entity.gaze.direction[2],
        entity.gaze.yaw,
        entity.gaze.pitch,
        entity.gaze.weight,
      ]));
      hash = fnvFloat32(hash, new Float32Array([
        entity.visemes.jawOpen,
        entity.visemes.visemeAa,
        entity.visemes.visemeEe,
        entity.visemes.visemeOo,
        entity.visemes.energy,
      ]));
      hash = fnvFloat32(hash, new Uint32Array([
        Number(entity.physics?.bodyId || 0),
      ]));
    }
    const cameraPosition = vec3(this.camera?.position);
    const cameraRotation = vec4(this.camera?._casimirDirectorQuaternion, [
      0, 0, 0, 1,
    ]);
    hash = fnvFloat32(hash, new Float32Array([
      ...cameraPosition,
      ...cameraRotation,
      this._timeSec,
    ]));
    return hash.toString(16).padStart(16, '0');
  }

  step(dt, timeSec) {
    this._ensureLive();
    const delta = finiteNumber(dt, Number.NaN);
    const time = finiteNumber(timeSec, Number.NaN);
    if (!Number.isFinite(delta) || delta < 0) {
      throw new TypeError('step dt must be a non-negative finite number');
    }
    if (!Number.isFinite(time) || time < 0) {
      throw new TypeError('step timeSec must be a non-negative finite number');
    }
    this._applyTimeline(delta, time, false);
    if (this._physicsWorld) {
      this._physicsWorld.step(delta);
      this._physicsWorld.syncTransforms();
    }
    this._refreshAllWorld();
    this._updateBodyMotionStats();
    return {
      timeSec: this._timeSec,
      dt: this._lastDt,
      entityCount: this._entities.size,
      stateHash: this.computeStateHash(),
    };
  }

  async dispose() {
    if (this._disposed) return;
    if (this._activeExporter) {
      try {
        await this._activeExporter.dispose();
      } catch {}
      this._activeExporter = null;
    }
    for (const entity of [...this._entities.values()]) {
      this._removeFromScene(entity.object);
      this._disposeObject(entity.object, entity.owned);
    }
    this._entities.clear();
    this._assets.clear();
    this._anchors.clear();
    this._audioTracks.length = 0;
    if (this._physicsWorld && !this._physicsWorld.disposed) {
      this._physicsWorld.dispose();
    }
    this._physicsWorld = null;
    this._providedPhysicsWorld = null;
    this._activeShot = null;
    this._activeExporter = null;
    this._disposed = true;
  }

  _ensureLive() {
    if (this._disposed) {
      throw new Error('CasimirDirectorStage has been disposed');
    }
  }

  _nextEntityId() {
    let id;
    do {
      id = `entity:${String(++this._entitySequence).padStart(4, '0')}`;
    } while (this._entities.has(id));
    return id;
  }

  _assetJSON(asset) {
    return {
      id: asset.id,
      kind: asset.kind,
      bounds: [...asset.bounds],
      capabilities: [...asset.capabilities],
      builtIn: asset.builtIn,
    };
  }

  _anchorJSON(anchor) {
    return {
      id: anchor.id,
      kind: anchor.kind,
      position: [...anchor.position],
      rotationY: anchor.rotationY,
      bounds: {
        min: [...anchor.bounds.min],
        max: [...anchor.bounds.max],
      },
      surfaceY: anchor.surfaceY,
      tags: [...anchor.tags],
    };
  }

  _entityJSON(entity) {
    return {
      entityId: entity.id,
      assetId: entity.assetId,
      kind: entity.asset.kind,
      objectType: String(entity.object?.type || 'Object3D'),
      anchorId: entity.spawnAnchorId,
      anchorSurfaceY: entity.spawnAnchorSurfaceY,
      position: [...entity.position],
      rotation: [...entity.rotation],
      scale: [...entity.scale],
      bounds: {
        min: [...entity.bounds.min],
        max: [...entity.bounds.max],
      },
      action: entity.action.name,
      expression: entity.expression,
      physics: entity.physics
        ? {
          bodyId: entity.physics.bodyId,
          motionType: entity.physics.motionType,
          shape: entity.physics.shape,
          moved: entity.physics.moved,
        }
        : null,
      visemes: { ...entity.visemes },
    };
  }

  _poseJSON(entity) {
    return {
      entityId: entity.id,
      action: entity.action.name,
      overlayAction: entity.overlayAction?.name ?? null,
      expression: entity.expression,
      speed: entity.action.speed,
      walkTo: entity.action.walkTo ? [...entity.action.walkTo] : null,
      actionTime: this._actionTime(entity),
    };
  }

  _lookJSON(entity) {
    return {
      entityId: entity.id,
      look: entity.look
        ? {
          target: Array.isArray(entity.look.target)
            ? [...entity.look.target]
            : entity.look.target,
          weight: entity.look.weight,
        }
        : null,
      gaze: {
        direction: [...entity.gaze.direction],
        yaw: entity.gaze.yaw,
        pitch: entity.gaze.pitch,
        weight: entity.gaze.weight,
      },
    };
  }

  _shotJSON(shot) {
    return {
      preset: shot.preset,
      targetEntityId: shot.targetEntityId,
      targetAnchorId: shot.targetAnchorId,
      lookAt: shot.lookAt ? [...shot.lookAt] : null,
      fov: shot.fov,
      distance: shot.distance,
      elevation: shot.elevation,
      orbitSpeed: shot.orbitSpeed,
      dollyEnd: shot.dollyEnd ? [...shot.dollyEnd] : null,
      durationSec: shot.durationSec,
      startTime: shot.startTime,
    };
  }

  _normalizeNearFilter(value) {
    if (value == null) return null;
    if (Array.isArray(value) || ArrayBuffer.isView(value)) {
      return { point: vec3(value), radius: 3 };
    }
    if (value && typeof value === 'object') {
      const point = vec3(value.point ?? value.position ?? value);
      const radius = Math.max(0, finiteNumber(value.radius, 3));
      return { point, radius };
    }
    throw new TypeError('near must be a point or { point, radius }');
  }

  _requireEntity(entityId) {
    const id = String(entityId || '');
    const entity = this._entities.get(id);
    if (!entity) throw new Error(`Unknown entity: ${id || '(missing)'}`);
    return entity;
  }

  _requireCharacter(entityId) {
    const entity = this._requireEntity(entityId);
    if (!entity.parts?.skeleton || entity.asset.kind !== 'character') {
      throw new TypeError(`Entity is not a character: ${entity.id}`);
    }
    return entity;
  }

  _createAssetObject(asset, entityId, material, spec, localBounds) {
    if (spec.object) return spec.object;
    if (asset.createObject) {
      return asset.createObject({
        entityId,
        asset: this._assetJSON(asset),
        material,
        spec: {
          position: vec3(spec.position),
          rotation: vec4(spec.rotation),
          scale: normalizeScale(spec.scale),
        },
      });
    }
    if (asset.kind === 'character') {
      const body = makeSkinnedCharacter(material);
      body.name = entityId;
      return body;
    }
    const geometry = propGeometry(asset.id, asset.bounds);
    return makeMeshObject(geometry, material, entityId);
  }

  _createCharacterParts(root, entityId, material) {
    const rootIsBody = root.isSkinnedMesh === true && !!root.geometry;
    const body = rootIsBody ? root : makeSkinnedCharacter(material);
    if (rootIsBody) {
      body.name = entityId;
    } else {
      body.name = `${entityId}:body`;
      root.add?.(body);
      if (!root.add) {
        body.parent = root;
        root.children = root.children || [];
        root.children.push(body);
      }
    }
    const faceMaterial = {
      ...material,
      color: {
        r: Math.min(1, material.color.r * 0.6 + 0.38),
        g: Math.min(1, material.color.g * 0.6 + 0.18),
        b: Math.min(1, material.color.b * 0.6 + 0.12),
      },
      roughness: Math.min(0.55, finiteNumber(material.roughness, 0.24) + 0.08),
    };
    const face = makeFaceMesh(faceMaterial);
    face.name = `${entityId}:face`;
    body.add?.(face);
    if (!body.add) {
      face.parent = body;
      body.children = body.children || [];
      body.children.push(face);
    }
    copyVec(face.position, [0, 1.58, 0.02]);
    const leftEye = makeMeshObject(
      sphereGeometry(0.035, 10, 6),
      { color: { r: 0.8, g: 0.96, b: 1 }, roughness: 0.1, metalness: 0.25 },
      `${entityId}:eye-left`,
    );
    const rightEye = makeMeshObject(
      sphereGeometry(0.035, 10, 6),
      { color: { r: 0.8, g: 0.96, b: 1 }, roughness: 0.1, metalness: 0.25 },
      `${entityId}:eye-right`,
    );
    copyVec(leftEye.position, [-0.1, 1.63, 0.265]);
    copyVec(rightEye.position, [0.1, 1.63, 0.265]);
    for (const eye of [leftEye, rightEye]) {
      body.add?.(eye);
      if (!body.add) {
        eye.parent = body;
        body.children = body.children || [];
        body.children.push(eye);
      }
    }
    return { body, face, eyes: [leftEye, rightEye], skeleton: body.skeleton };
  }

  _addToScene(object) {
    if (typeof this.scene.add === 'function') {
      this.scene.add(object);
      return;
    }
    if (!Array.isArray(this.scene.children)) this.scene.children = [];
    object.parent = this.scene;
    this.scene.children.push(object);
  }

  _removeFromScene(object) {
    if (typeof this.scene.remove === 'function') {
      this.scene.remove(object);
      return;
    }
    if (!Array.isArray(this.scene.children)) return;
    const index = this.scene.children.indexOf(object);
    if (index >= 0) this.scene.children.splice(index, 1);
    if (object.parent === this.scene) object.parent = null;
  }

  _disposeObject(object, owned) {
    if (!owned || !object || typeof object !== 'object') return;
    const stack = [object];
    while (stack.length > 0) {
      const current = stack.pop();
      try {
        current.geometry?.dispose?.();
        if (Array.isArray(current.material)) {
          for (const material of current.material) material?.dispose?.();
        } else {
          current.material?.dispose?.();
        }
      } catch {}
      if (Array.isArray(current.children)) stack.push(...current.children);
    }
  }

  _setDefaultShot() {
    this._activeShot = {
      preset: 'medium',
      targetEntityId: null,
      targetAnchorId: 'center_stage',
      lookAt: [0, 0.9, 0],
      fov: 42,
      distance: 6.6,
      elevation: 2.8,
      orbitSpeed: 0.08,
      dollyEnd: null,
      durationSec: 1,
      startTime: 0,
      startEye: null,
    };
    this._applyCameraShot(0, true);
  }

  _applyTimeline(dt, timeSec, isWarmup) {
    this._lastDt = clamp(finiteNumber(dt, 0), 0, 0.25);
    this._timeSec = Math.max(0, finiteNumber(timeSec, 0));
    for (const entity of this._entities.values()) {
      if (!entity.parts) continue;
      this._applyCharacterPose(entity, this._lastDt, false, isWarmup);
    }
    this._applyCameraShot(this._timeSec, false);
    this._refreshAllWorld();
  }

  _applyCharacterPose(entity, dt, force = false, isWarmup = false) {
    const primaryName = entity.action.name;
    const overlayName = entity.overlayAction?.name;
    const skeletonAction = overlayName || primaryName;
    const actionTime = this._actionTime(entity);
    if (entity.action.walkTo && primaryName === 'walk') {
      const origin = entity.action.walkFrom;
      const target = entity.action.walkTo;
      const distance = Math.max(0.001, Math.hypot(
        target[0] - origin[0],
        target[2] - origin[2],
      ));
      const traveled = Math.min(
        distance,
        actionTime * entity.action.speed * 0.82,
      );
      const direction = normalize3(
        [target[0] - origin[0], 0, target[2] - origin[2]],
        [0, 0, 1],
      );
      entity.position[0] = origin[0] + direction[0] * traveled;
      entity.position[2] = origin[2] + direction[2] * traveled;
      if (traveled > 1e-5) {
        entity.rotation = yawQuaternion(
          Math.atan2(direction[0], direction[2]),
        );
      }
    } else if (primaryName === 'sit') {
      entity.position[1] = entity.spawnPosition[1] - 0.12;
    } else if (force) {
      entity.position[1] = entity.spawnPosition[1];
    }
    this._updateEntityWorld(entity);
    const gaze = this._updateGaze(entity, dt, force);
    entity.parts.skeleton.evaluatePose(actionTime, skeletonAction, gaze);
    const visemes = this._resolveVisemes(entity);
    entity.visemes = visemes;
    const face = entity.parts.face;
    if (face?.morphTargetInfluences) {
      face.morphTargetInfluences[0] = visemes.jawOpen;
      face.morphTargetInfluences[1] = visemes.visemeAa;
      face.morphTargetInfluences[2] = visemes.visemeEe;
      face.morphTargetInfluences[3] = visemes.visemeOo;
    }
    if (!isWarmup) {
      const weight = Math.max(
        visemes.jawOpen,
        visemes.visemeAa,
        visemes.visemeEe,
        visemes.visemeOo,
      );
      if (weight >= 0.08) this._verification.visemeActiveFrames++;
      this._verification.visemeMaxWeight = Math.max(
        this._verification.visemeMaxWeight,
        weight,
      );
    }
    this._updateEntityWorld(entity);
  }

  _actionTime(entity, overlay = false) {
    const controller = overlay ? entity.overlayAction : entity.action;
    if (!controller) return 0;
    return Math.max(0, this._timeSec - controller.startTime) * controller.speed;
  }

  _resolveVisemes(entity) {
    const pose = { ...ZERO_VISEMES };
    let audioDriven = false;
    for (const track of this._audioTracks) {
      if (!track.envelope || track.targetEntityId !== entity.id) continue;
      let localTime = this._timeSec - track.startSec;
      if (localTime < 0) continue;
      if (track.loop && track.envelope.durationSec > 0) {
        localTime %= track.envelope.durationSec;
      }
      const sample = sampleVisemeWeights(track.envelope, localTime);
      for (const name of Object.keys(pose)) {
        pose[name] = Math.max(pose[name], sample[name] * clamp(track.volume, 0, 1));
      }
      audioDriven = true;
    }
    const talking = entity.action.name === 'talk' ||
      entity.overlayAction?.name === 'talk' ||
      audioDriven;
    if (!audioDriven && talking) {
      const t = this._actionTime(entity);
      const phrase = Math.max(0, Math.sin(t * 9.2)) * 0.34;
      pose.jawOpen = phrase;
      pose.visemeAa = phrase * 0.7;
      pose.visemeEe = phrase * 0.38;
      pose.visemeOo = phrase * 0.28;
      pose.energy = phrase;
    }
    if (!talking) {
      for (const name of Object.keys(pose)) pose[name] *= 0.12;
    }
    const expression = entity.expression;
    if (expression === 'happy') {
      pose.jawOpen = Math.max(pose.jawOpen, 0.09);
      pose.visemeAa = Math.max(pose.visemeAa, 0.14);
    } else if (expression === 'surprised') {
      pose.jawOpen = Math.max(pose.jawOpen, 0.24);
      pose.visemeOo = Math.max(pose.visemeOo, 0.18);
    } else if (expression === 'focused') {
      pose.visemeEe = Math.max(pose.visemeEe, 0.11);
    }
    return pose;
  }

  _updateGaze(entity, dt, force) {
    if (!entity.look) {
      entity.gaze.weight = force
        ? 0
        : Math.max(0, entity.gaze.weight - dt * 3);
      return entity.gaze;
    }
    let target;
    if (Array.isArray(entity.look.target)) {
      target = entity.look.target;
    } else if (entity.look.target === 'camera') {
      target = vec3(this.camera.position);
    } else {
      const other = this._entities.get(entity.look.target);
      if (!other) {
        entity.look = null;
        return this._updateGaze(entity, dt, force);
      }
      const otherPosition = this._readEntityPosition(other);
      target = [
        otherPosition[0],
        otherPosition[1] + (other.bounds.max[1] - other.bounds.min[1]) * 0.75,
        otherPosition[2],
      ];
    }
    const eye = [
      entity.position[0],
      entity.position[1] + 1.48,
      entity.position[2],
    ];
    const direction = normalize3(subtract3(target, eye), [0, 0, 1]);
    const desiredYaw = Math.atan2(direction[0], direction[2]);
    const desiredPitch = -Math.asin(clamp(direction[1], -1, 1));
    const smoothing = force ? 1 : 1 - Math.exp(-dt * 8);
    entity.gaze.yaw += (desiredYaw - entity.gaze.yaw) * smoothing;
    entity.gaze.pitch += (desiredPitch - entity.gaze.pitch) * smoothing;
    const desiredWeight = entity.look.weight;
    entity.gaze.weight += (desiredWeight - entity.gaze.weight) * smoothing;
    entity.gaze.direction = normalize3([
      Math.sin(entity.gaze.yaw),
      -Math.sin(entity.gaze.pitch),
      Math.cos(entity.gaze.yaw),
    ], direction);
    return entity.gaze;
  }

  _resolveShotTarget(shot) {
    if (shot.lookAt) return [...shot.lookAt];
    if (shot.targetEntityId) {
      const entity = this._entities.get(shot.targetEntityId);
      if (entity) {
        const position = this._readEntityPosition(entity);
        return [
          position[0],
          position[1] + (entity.bounds.max[1] - entity.bounds.min[1]) * 0.55,
          position[2],
        ];
      }
    }
    if (shot.targetAnchorId) {
      const anchor = this._anchors.get(shot.targetAnchorId);
      if (anchor) {
        return [
          anchor.position[0],
          Math.max(anchor.position[1], anchor.surfaceY) + 0.8,
          anchor.position[2],
        ];
      }
    }
    return [0, 1, 0];
  }

  _applyCameraShot(timeSec, force) {
    const shot = this._activeShot;
    if (!shot) return;
    const defaults = {
      wide: [8.8, 4.4],
      medium: [5.8, 2.7],
      closeup: [2.9, 1.65],
      over_shoulder: [4.2, 2.2],
      orbit: [6.4, 2.8],
      dolly: [7.4, 2.8],
    }[shot.preset] || [5.8, 2.7];
    const distance = shot.distance ?? defaults[0];
    const elevation = shot.elevation ?? defaults[1];
    const target = this._resolveShotTarget(shot);
    const elapsed = Math.max(0, timeSec - shot.startTime);
    let angle = 0.64;
    if (shot.preset === 'orbit') {
      angle += shot.orbitSpeed * elapsed;
    } else if (shot.preset === 'over_shoulder') {
      angle = 0.9;
    }
    let eye = [
      target[0] + Math.sin(angle) * distance,
      target[1] + elevation,
      target[2] + Math.cos(angle) * distance,
    ];
    if (shot.preset === 'dolly' && shot.dollyEnd) {
      if (!shot.startEye) shot.startEye = [...eye];
      const progress = clamp01(elapsed / shot.durationSec);
      const smooth = progress * progress * (3 - 2 * progress);
      eye = [
        shot.startEye[0] + (shot.dollyEnd[0] - shot.startEye[0]) * smooth,
        shot.startEye[1] + (shot.dollyEnd[1] - shot.startEye[1]) * smooth,
        shot.startEye[2] + (shot.dollyEnd[2] - shot.startEye[2]) * smooth,
      ];
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!this._isSegmentObstructed(eye, target, shot.targetEntityId)) break;
      eye = [
        eye[0] * 0.92 + target[0] * 0.08,
        eye[1] + 0.9,
        eye[2] * 0.92 + target[2] * 0.08,
      ];
    }
    this.camera.position = this.camera.position || { x: 0, y: 0, z: 0 };
    copyVec(this.camera.position, eye);
    if (shot.fov != null && 'fov' in this.camera) this.camera.fov = shot.fov;
    const direction = normalize3(subtract3(target, eye));
    const quaternion = directionQuaternion(direction);
    this.camera._casimirDirectorQuaternion = quaternion;
    if ('quaternion' in this.camera) copyQuat(this.camera.quaternion, quaternion);
    if (typeof this.camera.lookAt === 'function' && force) {
      try {
        this.camera.lookAt(target[0], target[1], target[2]);
      } catch {}
    }
    this.camera.matrixWorldInverse = this.camera.matrixWorldInverse || {
      elements: identityMatrix(),
    };
    this.camera.matrixWorldInverse.elements = viewMatrix(eye, target);
    if (typeof this.camera.updateMatrixWorld === 'function') {
      try {
        this.camera.updateMatrixWorld();
      } catch {}
    }
  }

  _isSegmentObstructed(start, end, ignoredEntityId) {
    for (const entity of this._entities.values()) {
      if (entity.id === ignoredEntityId) continue;
      if (entity.asset.kind === 'environment') continue;
      for (let index = 2; index <= 7; index++) {
        const t = index / 10;
        const point = [
          start[0] + (end[0] - start[0]) * t,
          start[1] + (end[1] - start[1]) * t,
          start[2] + (end[2] - start[2]) * t,
        ];
        if (pointInBounds(point, entity.bounds.min, entity.bounds.max, 0.05)) {
          return true;
        }
      }
    }
    return false;
  }

  _worldBounds(position, rotation, scale, local) {
    const matrix = composeMatrix(position, rotation, scale);
    const corners = [];
    for (const x of [local.min[0], local.max[0]]) {
      for (const y of [local.min[1], local.max[1]]) {
        for (const z of [local.min[2], local.max[2]]) {
          corners.push([
            matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
            matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
            matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
          ]);
        }
      }
    }
    const minimum = [Infinity, Infinity, Infinity];
    const maximum = [-Infinity, -Infinity, -Infinity];
    for (const corner of corners) {
      for (let axis = 0; axis < 3; axis++) {
        minimum[axis] = Math.min(minimum[axis], corner[axis]);
        maximum[axis] = Math.max(maximum[axis], corner[axis]);
      }
    }
    return { min: minimum, max: maximum };
  }

  _readEntityPosition(entity) {
    const position = entity.object?.position;
    return position
      ? [position.x, position.y, position.z]
      : [...entity.position];
  }

  _readEntityRotation(entity) {
    const rotation = entity.object?.quaternion;
    return rotation
      ? [rotation.x, rotation.y, rotation.z, rotation.w]
      : [...entity.rotation];
  }

  _updateEntityWorld(entity) {
    entity.position = this._readEntityPosition(entity);
    entity.rotation = this._readEntityRotation(entity);
    entity.scale = entity.object?.scale
      ? [entity.object.scale.x, entity.object.scale.y, entity.object.scale.z]
      : [...entity.scale];
    if (typeof entity.object.updateMatrixWorld === 'function') {
      entity.object.updateMatrixWorld();
    }
    entity.worldDimensions = [
      (entity.localBounds.max[0] - entity.localBounds.min[0]) * entity.scale[0],
      (entity.localBounds.max[1] - entity.localBounds.min[1]) * entity.scale[1],
      (entity.localBounds.max[2] - entity.localBounds.min[2]) * entity.scale[2],
    ];
    entity.bounds = this._worldBounds(
      entity.position,
      entity.rotation,
      entity.scale,
      entity.localBounds,
    );
  }

  _refreshAllWorld() {
    for (const entity of this._entities.values()) {
      this._updateEntityWorld(entity);
    }
  }

  _updateBodyMotionStats() {
    let moved = 0;
    for (const entity of this._entities.values()) {
      if (!entity.physics) continue;
      const displacement = pointDistance(
        entity.position,
        entity.physics.initialPosition,
      );
      if (displacement >= 0.18) entity.physics.moved = true;
      if (entity.physics.moved) moved++;
    }
    this._verification.movedBodyCount = moved;
  }
}

export default CasimirDirectorStage;
