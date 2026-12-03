// @casimir-gpu/adapters/playcanvas — Zero-Invasive PlayCanvas Adapter for Casimir
import { createCasimirClient, CASIMIR_FEAT } from '../sdk/index.mjs';

function mat4ColMajorToRow3x4(d) {
  return [
    d[0], d[4], d[8], d[12],
    d[1], d[5], d[9], d[13],
    d[2], d[6], d[10], d[14],
  ];
}

export class CasimirPlayCanvasAdapter {
  constructor(options = {}) {
    this.client = createCasimirClient();
    this.isNative = this.client.isNative;
    this._meshMap = new WeakMap();
    this._matMap = new WeakMap();
    if (this.isNative && options.level !== undefined) {
      this.client.setEnhanceLevel(options.level, options.featureMask || (CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR));
    }
  }

  syncCamera(cameraEntity, opts = {}) {
    const camComp = cameraEntity?.camera;
    if (!this.isNative || !camComp) return false;
    const view = camComp.viewMatrix?.data;
    const proj = camComp.projectionMatrix?.data;
    const pos = cameraEntity.getPosition?.();
    if (!view || !proj || !pos) return false;
    const cam = {
      viewMatrix: Array.from(view),
      projMatrix: Array.from(proj),
      cameraPos: [pos.x || 0, pos.y || 0, pos.z || 0],
      fovY: ((camComp.fov || 45) * Math.PI) / 180.0,
      nearPlane: camComp.nearClip || 0.1,
      farPlane: camComp.farClip || 1000.0,
      spp: opts.spp || 2,
      maxBounces: opts.maxBounces || 4,
    };
    this.client.setCameraMetadata(cam);
    return this.client.scene.setCamera(cam);
  }

  syncMeshInstances(meshInstances = [], cameraEntity = null, opts = {}) {
    if (!this.isNative) return { nativeSynced: false, instances: 0 };
    if (opts.rebuild) {
      this.client.scene.clear();
      this._meshMap = new WeakMap();
      this._matMap = new WeakMap();
    }
    const instances = [];
    for (const mi of meshInstances) {
      if (!mi || !mi.visible || !mi.mesh) continue;
      const mesh = mi.mesh;
      let meshId = this._meshMap.get(mesh);
      if (meshId === undefined && typeof mesh.getPositions === 'function') {
        const pos = [];
        const nrm = [];
        const uv = [];
        const idx = [];
        mesh.getPositions(pos);
        if (typeof mesh.getNormals === 'function') mesh.getNormals(nrm);
        if (typeof mesh.getUvs === 'function') mesh.getUvs(0, uv);
        if (typeof mesh.getIndices === 'function') mesh.getIndices(idx);
        if (pos.length > 0 && idx.length > 0) {
          meshId = this.client.scene.addMesh(
            pos,
            nrm.length ? nrm : new Float32Array(pos.length),
            uv.length ? uv : new Float32Array((pos.length / 3) * 2),
            idx
          );
          this._meshMap.set(mesh, meshId);
        }
      }
      if (meshId === undefined) continue;

      const mat = mi.material;
      let matId = mat ? this._matMap.get(mat) : 0;
      if (mat && matId === undefined) {
        const d = mat.diffuse || { r: 0.8, g: 0.8, b: 0.8 };
        const e = mat.emissive || { r: 0, g: 0, b: 0 };
        matId = this.client.scene.addMaterial({
          baseColor: [d.r, d.g, d.b, mat.opacity ?? 1.0],
          emissive: [e.r, e.g, e.b, mat.emissiveIntensity ?? 0.0],
          metallic: mat.metalness ?? 0.0,
          roughness: mat.gloss !== undefined ? 1.0 - mat.gloss : 0.5,
        });
        this._matMap.set(mat, matId);
      }
      const wm = mi.node?.getWorldTransform?.()?.data;
      if (wm) {
        instances.push({ mesh: meshId, material: matId ?? 0, transform: mat4ColMajorToRow3x4(wm) });
      }
    }
    if (instances.length > 0) this.client.scene.setInstances(instances);
    if (cameraEntity) this.syncCamera(cameraEntity, opts);
    this.client.scene.flush();
    return { nativeSynced: true, instances: instances.length };
  }
}

export default CasimirPlayCanvasAdapter;
