import * as C from './constants.mjs';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
export const MathUtils = Object.freeze({
  DEG2RAD, RAD2DEG,
  generateUUID: (() => {
    let next = 0;
    return () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
  })(),
  clamp: (v, min, max) => Math.max(min, Math.min(max, v)),
  euclideanModulo: (n, m) => ((n % m) + m) % m,
  lerp: (a, b, t) => a + (b - a) * t,
  degToRad: (d) => d * DEG2RAD,
  radToDeg: (r) => r * RAD2DEG,
  isPowerOfTwo: (v) => v > 0 && (v & (v - 1)) === 0,
  ceilPowerOfTwo: (v) => 2 ** Math.ceil(Math.log2(v)),
  floorPowerOfTwo: (v) => 2 ** Math.floor(Math.log2(v)),
  smoothstep: (x, min, max) => { const t = Math.max(0, Math.min(1, (x - min) / (max - min))); return t * t * (3 - 2 * t); },
  damp: (x, y, lambda, dt) => x + (y - x) * (1 - Math.exp(-lambda * dt)),
});

export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; this.isVector2 = true; }
  set(x, y) { this.x = x; this.y = y; return this; }
  copy(v) { this.x = v.x; this.y = v.y; return this; }
  clone() { return new this.constructor(this.x, this.y); }
  add(v) { this.x += v.x; this.y += v.y; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; }
  mulScalar(s) { this.x *= s; this.y *= s; return this; }
  multiplyScalar(s) { return this.mulScalar(s); }
  divScalar(s) { return this.mulScalar(1 / s); }
  lengthSq() { return this.x * this.x + this.y * this.y; }
  length() { return Math.hypot(this.x, this.y); }
  distanceTo(v) { return Math.hypot(v.x - this.x, v.y - this.y); }
  dot(v) { return this.x * v.x + this.y * v.y; }
  normalize() { const l = this.length() || 1; return this.mulScalar(1 / l); }
  lerp(v, t) { return this.add(v.clone().sub(this).multiplyScalar(t)); }
  setScalar(s) { return this.set(s, s); }
  fromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; return this; }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; return a; }
  equals(v) { return this.x === v.x && this.y === v.y; }
}
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; this.isVector3 = true; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { return this.set(s, s, s); }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new this.constructor(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y, a.z + b.z); }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }
  multiply(v) { this.x *= v.x; this.y *= v.y; this.z *= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  negate() { return this.multiplyScalar(-1); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) { return this.crossVectors(this, v); }
  crossVectors(a, b) {
    const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
    return this.set(x, y, z);
  }
  lengthSq() { return this.dot(this); }
  length() { return Math.sqrt(this.lengthSq()); }
  distanceToSquared(v) { return this.distanceTo(v) ** 2; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
  normalize() { const l = this.length() || 1; return this.divideScalar(l); }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  lerp(v, t) { return this.addScaledVector(v.clone().sub(this), t); }
  projectOnPlane(n) { return this.sub(n.clone().multiplyScalar(this.dot(n))); }
  reflect(n) { return this.sub(n.clone().multiplyScalar(2 * this.dot(n))); }
  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z, { x: qx, y: qy, z: qz, w: qw } = q;
    const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    return this.set(ix * qw + iw * -qx + iy * -qz - iz * -qy,
      iy * qw + iw * -qy + iz * -qx - ix * -qz,
      iz * qw + iw * -qz + ix * -qy - iy * -qx);
  }
  applyMatrix4(m) {
    const e = m.elements, x = this.x, y = this.y, z = this.z;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    return this.set((e[0] * x + e[4] * y + e[8] * z + e[12]) * w,
      (e[1] * x + e[5] * y + e[9] * z + e[13]) * w,
      (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
  }
  setFromMatrixPosition(m) { return this.fromArray(m.elements, 12); }
  setFromMatrixColumn(m, c) { return this.fromArray(m.elements, c * 4); }
  fromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; return this; }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; return a; }
  toJSON() { return this.toArray(); }
  equals(v) { return this.x === v.x && this.y === v.y && this.z === v.z; }
}
export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; this.isVector4 = true; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  copy(v) { return this.set(v.x, v.y, v.z, v.w); }
  clone() { return new Vector4(this.x, this.y, this.z, this.w); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; this.w += v.w; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; this.w -= v.w; return this; }
  multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s, this.w * s); }
  length() { return Math.hypot(this.x, this.y, this.z, this.w); }
  normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
  fromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; this.w = a[o + 3]; return this; }
  toArray(a = [], o = 0) { a.splice(o, 4, this.x, this.y, this.z, this.w); return a; }
  setAxisAngleFromQuaternion(q) { return this.set(q.x, q.y, q.z, 2 * Math.acos(q.w)); }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; this.isQuaternion = true; this._onChange = () => {}; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; this._onChange(); return this; }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
  identity() { return this.set(0, 0, 0, 1); }
  invert() { return this.conjugate(); }
  conjugate() { return this.set(-this.x, -this.y, -this.z, this.w); }
  normalize() { const l = Math.hypot(this.x, this.y, this.z, this.w) || 1; return this.set(this.x / l, this.y / l, this.z / l, this.w / l); }
  multiply(q) { return this.multiplyQuaternions(this, q); }
  premultiply(q) { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a, b) {
    return this.set(a.x * b.w + a.w * b.x + a.y * b.z - a.z * b.y,
      a.y * b.w + a.w * b.y + a.z * b.x - a.x * b.z,
      a.z * b.w + a.w * b.z + a.x * b.y - a.y * b.x,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
  }
  setFromAxisAngle(axis, angle) { const s = Math.sin(angle / 2); return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(angle / 2)); }
  setFromEuler(euler) {
    const c1 = Math.cos(euler.x / 2), c2 = Math.cos(euler.y / 2), c3 = Math.cos(euler.z / 2);
    const s1 = Math.sin(euler.x / 2), s2 = Math.sin(euler.y / 2), s3 = Math.sin(euler.z / 2);
    if (euler.order === 'YXZ') return this.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3);
    return this.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
  }
  setFromRotationMatrix(m) {
    const t = m.elements, m11 = t[0], m12 = t[4], m13 = t[8], m21 = t[1], m22 = t[5], m23 = t[9], m31 = t[2], m32 = t[6], m33 = t[10], tr = m11 + m22 + m33;
    if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s); }
    if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s); }
    if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s); }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22); return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }
  slerp(qb, t) {
    if (t === 0) return this; if (t === 1) return this.copy(qb);
    let cos = this.x * qb.x + this.y * qb.y + this.z * qb.z + this.w * qb.w, bx = qb.x, by = qb.y, bz = qb.z, bw = qb.w;
    if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    if (cos > 0.9995) return this.set(this.x + t * (bx - this.x), this.y + t * (by - this.y), this.z + t * (bz - this.z), this.w + t * (bw - this.w)).normalize();
    const theta = Math.acos(cos), sin = Math.sin(theta), wa = Math.sin((1 - t) * theta) / sin, wb = Math.sin(t * theta) / sin;
    return this.set(wa * this.x + wb * bx, wa * this.y + wb * by, wa * this.z + wb * bz, wa * this.w + wb * bw);
  }
  angleTo(q) { return 2 * Math.acos(Math.min(1, Math.abs(this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w))); }
  fromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; this.w = a[o + 3]; return this; }
  toArray(a = [], o = 0) { a.splice(o, 4, this.x, this.y, this.z, this.w); return a; }
}
export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') { this._x = x; this._y = y; this._z = z; this._order = order; this._onChange = () => {}; }
  get x() { return this._x; } set x(v) { this._x = v; this._onChange(); }
  get y() { return this._y; } set y(v) { this._y = v; this._onChange(); }
  get z() { return this._z; } set z(v) { this._z = v; this._onChange(); }
  get order() { return this._order; } set order(v) { this._order = v; this._onChange(); }
  set(x, y, z, order = this._order) { this._x = x; this._y = y; this._z = z; this._order = order; this._onChange(); return this; }
  copy(e) { return this.set(e.x, e.y, e.z, e.order); }
  clone() { return new Euler(this.x, this.y, this.z, this.order); }
  setFromQuaternion(q, order = this._order) { return this.setFromRotationMatrix(new Matrix4().makeRotationFromQuaternion(q), order); }
  setFromRotationMatrix(m, order = this._order) {
    const e = m.elements, m11 = e[0], m12 = e[4], m13 = e[8], m22 = e[5], m23 = e[9], m32 = e[6], m33 = e[10];
    const x = Math.asin(-Math.max(-1, Math.min(1, m23))), y = Math.atan2(m13, m33), z = Math.atan2(m12, m22);
    return this.set(x, y, z, order);
  }
  fromArray(a) { return this.set(a[0], a[1], a[2], a[3] ?? this.order); }
  toArray(a = []) { a.splice(0, 4, this.x, this.y, this.z, this.order); return a; }
}

export class Matrix3 {
  constructor(...values) { this.elements = values.length === 9 ? values : [1,0,0,0,1,0,0,0,1]; this.isMatrix3 = true; }
  set(n11,n12,n13,n21,n22,n23,n31,n32,n33) { this.elements = [n11,n21,n31,n12,n22,n32,n13,n23,n33]; return this; }
  identity() { return this.set(1,0,0,0,1,0,0,0,1); }
  copy(m) { this.elements = m.elements.slice(); return this; }
  clone() { return new Matrix3(...this.elements); }
  fromMatrix4(m) { const e = m.elements; return this.set(e[0],e[4],e[8],e[1],e[5],e[9],e[2],e[6],e[10]); }
  getNormalMatrix(m) { return this.fromMatrix4(m.clone().invert()).transpose(); }
  transpose() { return this.set(this.elements[0],this.elements[3],this.elements[6],this.elements[1],this.elements[4],this.elements[7],this.elements[2],this.elements[5],this.elements[8]); }
}
export class Matrix4 {
  constructor(...v) { this.elements = v.length === 16 ? v : [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]; this.isMatrix4 = true; }
  set(n11,n12,n13,n14,n21,n22,n23,n24,n31,n32,n33,n34,n41,n42,n43,n44) { this.elements = [n11,n21,n31,n41,n12,n22,n32,n42,n13,n23,n33,n43,n14,n24,n34,n44]; return this; }
  identity() { return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1); }
  copy(m) { this.elements = m.elements.slice(); return this; }
  clone() { return new Matrix4(...this.elements); }
  compose(p, q, s) {
    const x = q.x, y = q.y, z = q.z, w = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    this.elements = [
      (1 - (yy + zz)) * s.x, (xy + wz) * s.x, (xz - wy) * s.x, 0,
      (xy - wz) * s.y, (1 - (xx + zz)) * s.y, (yz + wx) * s.y, 0,
      (xz + wy) * s.z, (yz - wx) * s.z, (1 - (xx + yy)) * s.z, 0,
      p.x, p.y, p.z, 1,
    ];
    return this;
  }
  decompose(p, q, s) {
    const e = this.elements;
    let sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
    if (this.determinant() < 0) sx = -sx;
    p.set(e[12], e[13], e[14]); s.set(sx, sy, sz);
    const r = this.clone();
    const d = r.elements;
    for (let c = 0; c < 3; c++) {
      const inv = 1 / (c === 0 ? sx : c === 1 ? sy : sz);
      for (let row = 0; row < 3; row++) d[c * 4 + row] *= inv;
    }
    return q.setFromRotationMatrix(r);
  }
  multiply(m) { return this.multiplyMatrices(this, m); }
  premultiply(m) { return this.multiplyMatrices(m, this); }
  multiplyMatrices(a, b) { const x=a.elements,y=b.elements,o=new Array(16); for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=x[r]*y[c*4]+x[4+r]*y[c*4+1]+x[8+r]*y[c*4+2]+x[12+r]*y[c*4+3]; this.elements=o; return this; }
  makeTranslation(x,y,z) { return this.set(1,0,0,x,0,1,0,y,0,0,1,z,0,0,0,1); }
  makeScale(x,y,z) { return this.set(x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1); }
  makeRotationFromQuaternion(q) { return this.compose(new Vector3(), q, new Vector3(1,1,1)); }
  makePerspective(fov, aspect, near, far) { const t=1/Math.tan(fov/2), nf=1/(near-far); return this.set(t/aspect,0,0,0,0,t,0,0,0,0,(far+near)*nf,2*far*near*nf,0,0,-1,0); }
  makeOrthographic(l,r,t,b,n,f) { const w=1/(r-l),h=1/(t-b),p=1/(f-n); return this.set(2*w,0,0,-(r+l)*w,0,2*h,0,-(t+b)*h,0,0,-2*p,-(f+n)*p,0,0,0,1); }
  lookAt(eye,target,up) { const z=eye.clone().sub(target).normalize(),x=up.clone().cross(z).normalize(),y=z.clone().cross(x); return this.set(x.x,y.x,z.x,eye.x,x.y,y.y,z.y,eye.y,x.z,y.z,z.z,eye.z,0,0,0,1); }
  determinant() {
    const e = this.elements;
    const m = Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => e[c * 4 + r]));
    let det = 1, sign = 1;
    for (let i = 0; i < 4; i++) {
      let p = i; while (p < 4 && Math.abs(m[p][i]) < 1e-12) p++;
      if (p === 4) return 0;
      if (p !== i) { [m[p], m[i]] = [m[i], m[p]]; sign = -sign; }
      det *= m[i][i];
      for (let r = i + 1; r < 4; r++) {
        const f = m[r][i] / m[i][i];
        for (let c = i + 1; c < 4; c++) m[r][c] -= f * m[i][c];
      }
    }
    return det * sign;
  }
  invert() {
    const e = this.elements, a = Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => e[c * 4 + r]));
    const inv = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
    for (let i = 0; i < 4; i++) {
      let p = i; while (p < 4 && Math.abs(a[p][i]) < 1e-12) p++;
      if (p === 4) { this.elements.fill(0); return this; }
      if (p !== i) { [a[p], a[i]] = [a[i], a[p]]; [inv[p], inv[i]] = [inv[i], inv[p]]; }
      const d = a[i][i]; for (let c = 0; c < 4; c++) { a[i][c] /= d; inv[i][c] /= d; }
      for (let r = 0; r < 4; r++) if (r !== i) {
        const f = a[r][i];
        for (let c = 0; c < 4; c++) { a[r][c] -= f * a[i][c]; inv[r][c] -= f * inv[i][c]; }
      }
    }
    const out = new Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = inv[r][c];
    this.elements = out; return this;
  }
  scale(v) { for(let i=0;i<4;i++)for(let j=0;j<4;j++)this.elements[i*4+j]*=v; return this; }
  transpose() { const e=this.elements; return this.set(e[0],e[4],e[8],e[12],e[1],e[5],e[9],e[13],e[2],e[6],e[10],e[14],e[3],e[7],e[11],e[15]); }
  extractRotation(m) { const e=m.elements,sx=1/(Math.hypot(e[0],e[1],e[2])||1),sy=1/(Math.hypot(e[4],e[5],e[6])||1),sz=1/(Math.hypot(e[8],e[9],e[10])||1); return this.set(e[0]*sx,e[1]*sx,e[2]*sx,0,e[4]*sy,e[5]*sy,e[6]*sy,0,e[8]*sz,e[9]*sz,e[10]*sz,0,0,0,0,1); }
  setPosition(x,y=0,z=0) { const e=this.elements; if(x.isVector3){e[12]=x.x;e[13]=x.y;e[14]=x.z;}else{e[12]=x;e[13]=y;e[14]=z;} return this; }
  fromArray(a,o=0) { this.elements=a.slice(o,o+16); return this; }
  toArray(a=[],o=0) { for(let i=0;i<16;i++)a[o+i]=this.elements[i]; return a; }
}

export class Color {
  constructor(r,g,b) { this.isColor=true; this.r=1;this.g=1;this.b=1;
    if(r!==undefined) this.set(r,g,b); }
  set(r,g,b) { if(g===undefined && typeof r==='number') return this.setHex(r); if(g===undefined && typeof r==='string') return this.setStyle(r); return this.setRGB(r,g,b); }
  setRGB(r,g,b) { this.r=r;this.g=g;this.b=b;return this; }
  setHex(hex) { hex=Math.floor(hex); return this.setRGB(((hex>>16)&255)/255,((hex>>8)&255)/255,(hex&255)/255); }
  setStyle(style) { if(String(style).startsWith('#')){let h=style.slice(1);if(h.length===3)h=[...h].map(c=>c+c).join('');return this.setHex(parseInt(h,16));} return this; }
  copy(c) { return this.setRGB(c.r,c.g,c.b); } clone() { return new Color().copy(this); }
  multiplyScalar(s) { return this.setRGB(this.r*s,this.g*s,this.b*s); }
  lerp(c,a) { return this.setRGB(this.r+(c.r-this.r)*a,this.g+(c.g-this.g)*a,this.b+(c.b-this.b)*a); }
  getHex() { return Math.round(this.r*255)<<16 ^ Math.round(this.g*255)<<8 ^ Math.round(this.b*255); }
  toArray(a=[],o=0) { a.splice(o,3,this.r,this.g,this.b); return a; }
}
export class Box2 { constructor(min=new Vector2(Infinity,Infinity),max=new Vector2(-Infinity,-Infinity)){this.min=min;this.max=max;this.isBox2=true;} makeEmpty(){this.min.set(Infinity,Infinity);this.max.set(-Infinity,-Infinity);return this;} expandByPoint(p){this.min.set(Math.min(this.min.x,p.x),Math.min(this.min.y,p.y));this.max.set(Math.max(this.max.x,p.x),Math.max(this.max.y,p.y));return this;} containsPoint(p){return p.x>=this.min.x&&p.x<=this.max.x&&p.y>=this.min.y&&p.y<=this.max.y;} getSize(v=new Vector2()){return v.set(this.max.x-this.min.x,this.max.y-this.min.y);} }
export class Box3 {
  constructor(min=new Vector3(Infinity,Infinity,Infinity),max=new Vector3(-Infinity,-Infinity,-Infinity)){this.min=min;this.max=max;this.isBox3=true;}
  makeEmpty(){this.min.set(Infinity,Infinity,Infinity);this.max.set(-Infinity,-Infinity,-Infinity);return this;}
  setFromPoints(points){this.makeEmpty();for(const p of points){const v=p.isVector3?p:new Vector3(p[0],p[1],p[2]||0);this.expandByPoint(v);}return this;}
  expandByPoint(p){this.min.set(Math.min(this.min.x,p.x),Math.min(this.min.y,p.y),Math.min(this.min.z,p.z));this.max.set(Math.max(this.max.x,p.x),Math.max(this.max.y,p.y),Math.max(this.max.z,p.z));return this;}
  union(b){this.expandByPoint(b.min);this.expandByPoint(b.max);return this;} applyMatrix4(m){const pts=[];for(const x of[this.min.x,this.max.x])for(const y of[this.min.y,this.max.y])for(const z of[this.min.z,this.max.z])pts.push(new Vector3(x,y,z).applyMatrix4(m));return this.setFromPoints(pts);}
  getCenter(v=new Vector3()){return v.addVectors(this.min,this.max).multiplyScalar(.5);} getSize(v=new Vector3()){return v.subVectors(this.max,this.min);} containsPoint(p){return p.x>=this.min.x&&p.x<=this.max.x&&p.y>=this.min.y&&p.y<=this.max.y&&p.z>=this.min.z&&p.z<=this.max.z;}
}
export class Sphere { constructor(center=new Vector3(),radius=-1){this.center=center;this.radius=radius;this.isSphere=true;} set(c,r){this.center.copy(c);this.radius=r;return this;} applyMatrix4(m){this.center.applyMatrix4(m);const s=m.elements;const sx=Math.hypot(s[0],s[1],s[2]),sy=Math.hypot(s[4],s[5],s[6]),sz=Math.hypot(s[8],s[9],s[10]);this.radius*=Math.max(sx,sy,sz);return this;} containsPoint(p){return this.center.distanceToSquared(p)<=this.radius*this.radius;} clone(){return new Sphere(this.center.clone(),this.radius);} }
export class Plane { constructor(normal=new Vector3(1,0,0),constant=0){this.normal=normal;this.constant=constant;this.isPlane=true;} set(n,c){return this.setComponents(n.x,n.y,n.z,c);} setComponents(x,y,z,c){this.normal.set(x,y,z);this.constant=c;return this;} normalize(){const l=this.normal.length()||1;this.normal.multiplyScalar(1/l);this.constant/=l;return this;} distanceToPoint(p){return this.normal.dot(p)+this.constant;} clone(){return new Plane(this.normal.clone(),this.constant);} }
export class Ray { constructor(origin=new Vector3(),direction=new Vector3(0,0,-1)){this.origin=origin;this.direction=direction;this.isRay=true;} set(o,d){this.origin.copy(o);this.direction.copy(d);return this;} at(t,v=new Vector3()){return v.copy(this.direction).multiplyScalar(t).add(this.origin);} copy(r){this.origin.copy(r.origin);this.direction.copy(r.direction);return this;} }
export class Spherical { constructor(radius=1,phi=0,theta=0){this.radius=radius;this.phi=phi;this.theta=theta;this.isSpherical=true;} set(r,p,t){this.radius=r;this.phi=p;this.theta=t;return this;} setFromVector3(v){return this.set(v.length(),Math.acos(MathUtils.clamp(v.y/(v.length()||1),-1,1)),Math.atan2(v.x,v.z));} makeSafe(){this.phi=Math.max(1e-6,Math.min(Math.PI-1e-6,this.phi));return this;} }
export class Cylindrical { constructor(radius=1,theta=0,y=0){this.radius=radius;this.theta=theta;this.y=y;this.isCylindrical=true;} set(r,t,y){this.radius=r;this.theta=t;this.y=y;return this;} setFromVector3(v){return this.set(Math.hypot(v.x,v.z),Math.atan2(v.x,v.z),v.y);} }

export class Frustum {
  constructor(p0=new Plane(),p1=new Plane(),p2=new Plane(),p3=new Plane(),p4=new Plane(),p5=new Plane()){this.planes=[p0,p1,p2,p3,p4,p5];this.isFrustum=true;}
  setFromProjectionMatrix(m){const e=m.elements;const row=(i)=>[e[i],e[4+i],e[8+i],e[12+i]];const r0=row(0),r1=row(1),r2=row(2),r3=row(3);const add=(a,b,sign=1)=>[a[0]+sign*b[0],a[1]+sign*b[1],a[2]+sign*b[2],a[3]+sign*b[3]];const rows=[add(r3,r0),add(r3,r0,-1),add(r3,r1),add(r3,r1,-1),add(r3,r2),add(r3,r2,-1)];rows.forEach((r,i)=>this.planes[i].setComponents(r[0],r[1],r[2],r[3]).normalize());return this;}
  intersectsSphere(s){return this.planes.every(p=>p.distanceToPoint(s.center)>=-s.radius);} intersectsBox(b){for(const p of this.planes){const v=new Vector3(p.normal.x>=0?b.max.x:b.min.x,p.normal.y>=0?b.max.y:b.min.y,p.normal.z>=0?b.max.z:b.min.z);if(p.distanceToPoint(v)<0)return false;}return true;}
}
