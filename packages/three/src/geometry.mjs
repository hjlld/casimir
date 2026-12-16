import { Box3, MathUtils, Sphere, Vector2, Vector3 } from './math.mjs';
import { EventDispatcher } from './events.mjs';
import {
  StaticDrawUsage, TriangleFanDrawMode, TrianglesDrawMode, TriangleStripDrawMode,
} from './constants.mjs';

export class BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    if (!ArrayBuffer.isView(array) && !Array.isArray(array)) throw new TypeError('BufferAttribute.array must be array-like');
    this.isBufferAttribute = true;
    this.array = array;
    this.itemSize = itemSize;
    this.normalized = normalized;
    this.count = Math.floor(array.length / itemSize);
    this.usage = StaticDrawUsage;
    this.gpuBuffer = null;
    this.version = 0;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  getZ(i) { return this.array[i * this.itemSize + 2]; }
  getW(i) { return this.array[i * this.itemSize + 3]; }
  setX(i, v) { this.array[i * this.itemSize] = v; return this; }
  setY(i, v) { this.array[i * this.itemSize + 1] = v; return this; }
  setZ(i, v) { this.array[i * this.itemSize + 2] = v; return this; }
  setW(i, v) { this.array[i * this.itemSize + 3] = v; return this; }
  setXY(i, x, y) { this.setX(i, x); this.setY(i, y); return this; }
  setXYZ(i, x, y, z) { this.setXY(i, x, y); this.setZ(i, z); return this; }
  setXYZW(i, x, y, z, w) { this.setXYZ(i, x, y, z); this.setW(i, w); return this; }
  getComponent(i, component) { return this.array[i * this.itemSize + component]; }
  setComponent(i, component, value) { this.array[i * this.itemSize + component] = value; return this; }
  setUsage(value) { this.usage = value; return this; }
  clone() { return new this.constructor(this.array.slice(), this.itemSize, this.normalized); }
  copy(source) { this.array.set(source.array); this.itemSize = source.itemSize; this.normalized = source.normalized; return this; }
  applyMatrix4(matrix) {
    const v = new Vector3();
    for (let i = 0; i < this.count; i++) { v.fromArray(this.array, i * this.itemSize).applyMatrix4(matrix); v.toArray(this.array, i * this.itemSize); }
    return this;
  }
  get needsUpdate() { return false; }
  set needsUpdate(value) { if (value) this.version++; }
}
export class Float32BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Float32Array ? array : new Float32Array(array), itemSize, normalized); this.isFloat32BufferAttribute = true; } }
export class Uint16BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Uint16Array ? array : new Uint16Array(array), itemSize, normalized); } }
export class Uint32BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Uint32Array ? array : new Uint32Array(array), itemSize, normalized); } }
export class Uint8BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Uint8Array ? array : new Uint8Array(array), itemSize, normalized); } }
export class Int16BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Int16Array ? array : new Int16Array(array), itemSize, normalized); } }
export class Int32BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Int32Array ? array : new Int32Array(array), itemSize, normalized); } }
export class Float16BufferAttribute extends BufferAttribute { constructor(array, itemSize, normalized = false) { super(array instanceof Uint16Array ? array : new Uint16Array(array), itemSize, normalized); this.isFloat16BufferAttribute = true; } }

export class InterleavedBuffer {
  constructor(array, stride) {
    this.isInterleavedBuffer = true; this.array = array; this.stride = stride;
    this.count = Math.floor(array.length / stride); this.usage = StaticDrawUsage; this.version = 0;
  }
  get needsUpdate() { return false; } set needsUpdate(v) { if (v) this.version++; }
  setUsage(v) { this.usage = v; return this; }
  clone() { return new InterleavedBuffer(this.array.slice(), this.stride); }
}
export class InterleavedBufferAttribute {
  constructor(interleavedBuffer, itemSize, offset, normalized = false) {
    this.isInterleavedBufferAttribute = true; this.data = interleavedBuffer; this.itemSize = itemSize;
    this.offset = offset; this.normalized = normalized; this.count = interleavedBuffer.count;
  }
  getX(i) { return this.data.array[i * this.data.stride + this.offset]; }
  getY(i) { return this.data.array[i * this.data.stride + this.offset + 1]; }
  getZ(i) { return this.data.array[i * this.data.stride + this.offset + 2]; }
  getW(i) { return this.data.array[i * this.data.stride + this.offset + 3]; }
  applyMatrix4(m) { const v = new Vector3(); for (let i = 0; i < this.count; i++) { v.set(this.getX(i), this.getY(i), this.getZ(i)).applyMatrix4(m); this.data.array[i * this.data.stride + this.offset] = v.x; this.data.array[i * this.data.stride + this.offset + 1] = v.y; this.data.array[i * this.data.stride + this.offset + 2] = v.z; } return this; }
}
export class InstancedBufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false, meshPerAttribute = 1) { super(array, itemSize, normalized); this.meshPerAttribute = meshPerAttribute; this.isInstancedBufferAttribute = true; }
  clone() { return new InstancedBufferAttribute(this.array.slice(), this.itemSize, this.normalized, this.meshPerAttribute); }
}
export class InstancedInterleavedBuffer extends InterleavedBuffer {
  constructor(array, stride, meshPerAttribute = 1) { super(array, stride); this.meshPerAttribute = meshPerAttribute; this.isInstancedInterleavedBuffer = true; }
  clone() { return new InstancedInterleavedBuffer(this.array.slice(), this.stride, this.meshPerAttribute); }
}

export class BufferGeometry extends EventDispatcher {
  constructor() {
    super(); this.isBufferGeometry = true; this.id = ++BufferGeometry._id; this.uuid = MathUtils.generateUUID();
    this.name = ''; this.attributes = {}; this.morphAttributes = {}; this.index = null;
    this.groups = []; this.boundingBox = null; this.boundingSphere = null;
    this.userData = {}; this.drawRange = { start: 0, count: Infinity }; this._disposed = false;
  }
  setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
  getAttribute(name) { return this.attributes[name]; }
  deleteAttribute(name) { delete this.attributes[name]; return this; }
  hasAttribute(name) { return this.attributes[name] !== undefined; }
  setIndex(index) {
    if (index === null) this.index = null;
    else if (Array.isArray(index)) this.index = index.length > 65535 ? new Uint32BufferAttribute(index, 1) : new Uint16BufferAttribute(index, 1);
    else if (Number.isInteger(index)) this.index = new Uint16BufferAttribute(new Array(index).fill(0), 1);
    else this.index = index;
    return this;
  }
  setDrawRange(start, count) { this.drawRange.start = start; this.drawRange.count = count; return this; }
  addGroup(start, count, materialIndex = 0) { this.groups.push({ start, count, materialIndex }); return this; }
  clearGroups() { this.groups.length = 0; return this; }
  computeBoundingBox() {
    const position = this.attributes.position; if (!position) return;
    const box = new Box3(); const p = new Vector3();
    for (let i = 0; i < position.count; i++) box.expandByPoint(p.set(position.getX(i) || 0, position.getY(i) || 0, position.getZ(i) || 0));
    this.boundingBox = box;
  }
  computeBoundingSphere() {
    if (!this.boundingBox) this.computeBoundingBox(); if (!this.boundingBox) return;
    const center = this.boundingBox.getCenter(new Vector3()); const position = this.attributes.position;
    let radius = 0; for (let i = 0; i < position.count; i++) radius = Math.max(radius, center.distanceTo(new Vector3(position.getX(i), position.getY(i), position.getZ(i))));
    this.boundingSphere = new Sphere(center, radius);
  }
  computeVertexNormals() {
    const p = this.attributes.position; if (!p) return;
    const n = new Float32Array(p.count * 3); const index = this.index;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), cb = new Vector3();
    const count = index ? index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const ia = index ? index.getX(i) : i, ib = index ? index.getX(i + 1) : i + 1, ic = index ? index.getX(i + 2) : i + 2;
      a.fromArray(p.array, ia * p.itemSize); b.fromArray(p.array, ib * p.itemSize); c.fromArray(p.array, ic * p.itemSize);
      ab.subVectors(b, a); cb.subVectors(c, a); ab.cross(cb);
      for (const id of [ia, ib, ic]) { n[id * 3] += ab.x; n[id * 3 + 1] += ab.y; n[id * 3 + 2] += ab.z; }
    }
    const normal = new Float32BufferAttribute(n, 3);
    for (let i = 0; i < normal.count; i++) { a.set(normal.getX(i), normal.getY(i), normal.getZ(i)).normalize(); normal.setXYZ(i, a.x, a.y, a.z); }
    this.setAttribute('normal', normal); return this;
  }
  translate(x, y, z) { const p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) + x); p.setY(i, p.getY(i) + y); p.setZ(i, p.getZ(i) + z); } return this; }
  scale(x, y, z) { const p = this.attributes.position; if (p) for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) * x); p.setY(i, p.getY(i) * y); p.setZ(i, p.getZ(i) * z); } return this; }
  center() { if (!this.boundingBox) this.computeBoundingBox(); const c = this.boundingBox?.getCenter(new Vector3()); if (c) this.translate(-c.x, -c.y, -c.z); return this; }
  clone() {
    const out = new BufferGeometry(); out.name = this.name;
    for (const [name, value] of Object.entries(this.attributes)) out.setAttribute(name, value.isInterleavedBufferAttribute ? value : value.clone());
    if (this.index) out.setIndex(this.index.clone()); out.groups = this.groups.map((g) => ({ ...g })); return out;
  }
  dispose() { this._disposed = true; this.dispatchEvent({ type: 'dispose' }); }
}
BufferGeometry._id = 0;
export class InstancedBufferGeometry extends BufferGeometry {
  constructor() { super(); this.isInstancedBufferGeometry = true; this.instanceCount = Infinity; }
  setInstanceCount(count) { this.instanceCount = count; return this; }
}

function primitive(position, normal, uv, index) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  if (normal) geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  if (uv) geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  if (index) geometry.setIndex(index);
  return geometry;
}
export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super(); this.type = 'PlaneGeometry'; const p = [], n = [], u = [], ix = [];
    for (let y = 0; y <= heightSegments; y++) for (let x = 0; x <= widthSegments; x++) {
      const ux = x / widthSegments; p.push(ux * width - width / 2, height / 2 - (y / heightSegments) * height, 0); n.push(0, 0, 1); u.push(ux, 1 - y / heightSegments);
    }
    for (let y = 0; y < heightSegments; y++) for (let x = 0; x < widthSegments; x++) { const a = x + (widthSegments + 1) * y, b = a + widthSegments + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = primitive(p, n, u, ix); Object.assign(this, { attributes: g.attributes, index: g.index });
  }
}
export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1, widthSegments = 1, heightSegments = 1, depthSegments = 1) {
    super(); this.type = 'BoxGeometry';
    const p = [], n = [], u = [], ix = [];
    const faces = [
      [[1,0,0],[0,1,0],depth,height], [[-1,0,0],[0,1,0],depth,height],
      [[0,1,0],[0,0,1],width,depth], [[0,-1,0],[0,0,1],width,depth],
      [[0,0,1],[0,1,0],width,height], [[0,0,-1],[0,1,0],width,height],
    ];
    for (const [normal, up, w, h] of faces) {
      const side = new Vector3().set(...up).cross(new Vector3().set(...normal)).normalize(); const base = p.length / 3;
      for (const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        p.push(side.x * w * .5 * x + normal[0] * w * 0 + (normal[0] ? Math.sign(normal[0]) * w * 0 : 0) + normal[0] * 0,
          up[0] * h * .5 * y + up[1] * h * .5 * y, side.z * w * .5 * x + up[2] * h * .5 * y);
      }
      // Correct axis extents explicitly for the six orthogonal faces.
      const cx = normal[0] * (width / 2), cy = normal[1] * (height / 2), cz = normal[2] * (depth / 2);
      for (let v = 0; v < 4; v++) { const x = [-1,1,1,-1][v], y = [-1,-1,1,1][v]; p[(base + v) * 3] = cx + (normal[0] ? 0 : normal[1] ? x * width / 2 : x * width / 2); p[(base + v) * 3 + 1] = cy + (normal[1] ? 0 : y * height / 2); p[(base + v) * 3 + 2] = cz + (normal[2] ? 0 : (normal[1] ? x * depth / 2 : 0)); }
      for (let v = 0; v < 4; v++) { n.push(...normal); u.push(v === 0 || v === 3 ? 0 : 1, v < 2 ? 0 : 1); }
      ix.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const helper = primitive(p, n, u, ix); this.setAttribute('position', helper.attributes.position); this.setAttribute('normal', helper.attributes.normal); this.setAttribute('uv', helper.attributes.uv); this.setIndex(ix);
  }
}
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, widthSegments = 12, heightSegments = 8, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI) {
    super(); this.type = 'SphereGeometry'; widthSegments = Math.max(3, Math.floor(widthSegments)); heightSegments = Math.max(2, Math.floor(heightSegments));
    const p = [], n = [], u = [], ix = [];
    for (let y = 0; y <= heightSegments; y++) for (let x = 0; x <= widthSegments; x++) {
      const ux = x / widthSegments, uy = y / heightSegments, phi = phiStart + ux * phiLength, theta = thetaStart + uy * thetaLength;
      const nx = -Math.cos(phi) * Math.sin(theta), ny = Math.cos(theta), nz = Math.sin(phi) * Math.sin(theta);
      n.push(nx, ny, nz); p.push(radius * nx, radius * ny, radius * nz); u.push(ux, 1 - uy);
    }
    for (let y = 0; y < heightSegments; y++) for (let x = 0; x < widthSegments; x++) { const a = y * (widthSegments + 1) + x, b = a + widthSegments + 1; if (y !== 0) ix.push(a, b, a + 1); if (y !== heightSegments - 1) ix.push(b, b + 1, a + 1); }
    const g = primitive(p, n, u, ix); this.attributes = g.attributes; this.index = g.index;
  }
}
export class CylinderGeometry extends BufferGeometry {
  constructor(radiusTop = 1, radiusBottom = 1, height = 1, radialSegments = 8, heightSegments = 1, openEnded = false) {
    super(); this.type = 'CylinderGeometry'; radialSegments = Math.max(3, Math.floor(radialSegments)); heightSegments = Math.max(1, Math.floor(heightSegments));
    const p = [], n = [], u = [], ix = [];
    for (let y = 0; y <= heightSegments; y++) for (let x = 0; x <= radialSegments; x++) {
      const ux = x / radialSegments, uy = y / heightSegments, theta = ux * Math.PI * 2, radius = radiusBottom + (radiusTop - radiusBottom) * uy;
      p.push(radius * Math.sin(theta), -uy * height + height / 2, radius * Math.cos(theta)); u.push(ux, 1 - uy);
    }
    for (let y = 0; y < heightSegments; y++) for (let x = 0; x < radialSegments; x++) { const a = y * (radialSegments + 1) + x, b = a + radialSegments + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    if (!openEnded) {
      for (const [sign, radius, yy] of [[1, radiusTop, height / 2], [-1, radiusBottom, -height / 2]]) if (radius > 0) {
        const center = p.length / 3; p.push(0, yy, 0); n.push(0, sign, 0); u.push(.5, .5);
        for (let x = 0; x <= radialSegments; x++) { const t = x / radialSegments * Math.PI * 2; p.push(radius * Math.sin(t), yy, radius * Math.cos(t)); n.push(0, sign, 0); u.push(.5 + .5 * Math.sin(t), .5 + .5 * Math.cos(t)); }
        for (let x = 0; x < radialSegments; x++) ix.push(center, center + 1 + x, center + 2 + x);
      }
    }
    const g = primitive(p, null, u, ix); this.attributes = g.attributes; this.index = g.index; this.computeVertexNormals();
  }
}
export class ConeGeometry extends CylinderGeometry { constructor(radius=1,height=1,radial=8,heightSegments=1,open=false){super(0,radius,height,radial,heightSegments,open);this.type='ConeGeometry';} }
export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = .4, radialSegments = 8, tubularSegments = 12) {
    super(); this.type = 'TorusGeometry'; const p=[],u=[],ix=[];
    for(let j=0;j<=radialSegments;j++)for(let i=0;i<=tubularSegments;i++){const a=i/tubularSegments*Math.PI*2,b=j/radialSegments*Math.PI*2,x=(radius+tube*Math.cos(b))*Math.cos(a),y=(radius+tube*Math.cos(b))*Math.sin(a),z=tube*Math.sin(b);p.push(x,z,y);u.push(i/tubularSegments,j/radialSegments);}
    for(let j=1;j<=radialSegments;j++)for(let i=1;i<=tubularSegments;i++){const a=(tubularSegments+1)*j+i-1,b=tubularSegments*j+i-1,c=tubularSegments*j+i,d=(tubularSegments+1)*j+i;ix.push(a,b,d,b,c,d);}
    const g=primitive(p,null,u,ix);this.attributes=g.attributes;this.index=g.index;this.computeVertexNormals();
  }
}
export const Triangle = class {};
