// @casimir-gpu/adapters/babylon — Zero-Invasive Babylon.js Adapter for Casimir
import { createCasimirClient, CASIMIR_LEVEL, CASIMIR_FEAT } from '../sdk/index.mjs';

function mat4ColMajorToRow3x4(m) {
  return [
    m[0], m[4], m[8], m[12],
    m[1], m[5], m[9], m[13],
    m[2], m[6], m[10], m[14],
  ];
}

export class CasimirBabylonAdapter {
  constructor(options = {}) {
    this.client = createCasimirClient();
    this.isNative = this.client.isNative;
    this._meshMap = new WeakMap();
    this._matMap = new WeakMap();
    if (this.isNative && options.level !== undefined) {
      this.client.setEnhanceLevel(options.level, options.featureMask || (CASIMIR_FEAT.PATH_TRACE | CASIMIR_FEAT.DLSS_RR));
    }
  }

  syncCamera(babylonCamera, opts = {}) {
    if (!this.isNative || !babylonCamera) return false;
    const view = babylonCamera.getViewMatrix?.()?.m;
    const proj = babylonCamera.getProjectionMatrix?.()?.m;
    const pos = babylonCamera.globalPosition || babylonCamera.position;
    if (!view || !proj || !pos) return false;
    const cam = {
      viewMatrix: Array.from(view),
      projMatrix: Array.from(proj),
      cameraPos: [pos.x || 0, pos.y || 0, pos.z || 0],
      fovY: babylonCamera.fov || 0.8,
      nearPlane: babylonCamera.minZ || 0.1,
      farPlane: babylonCamera.maxZ || 1000.0,
      spp: opts.spp || 2,
      maxBounces: opts.maxBounces || 4,
    };
    this.client.setCameraMetadata(cam);
    return this.client.scene.setCamera(cam);
  }

  syncScene(babylonScene, opts = {}) {
    if (!this.isNative || !babylonScene) {
      return { nativeSynced: false, instances: 0 };
    }
    if (opts.rebuild) {
      this.client.scene.clear();
      this._meshMap = new WeakMap();
      this._matMap = new WeakMap();
      for (const l of babylonScene.lights || []) {
        const c = l.diffuse || { r: 1, g: 1, b: 1 };
        const p = l.position || { x: 0, y: 5, z: 0 };
        this.client.scene.addLight({
          type: l.direction && !l.position ? 0 : 1,
          position: [p.x, p.y, p.z],
          color: [c.r, c.g, c.b],
          intensity: (l.intensity ?? 1.0) * 10.0,
          radius: 0.4,
        });
      }
    }

    const instances = [];
    for (const mesh of babylonScene.meshes || []) {
      if (!mesh.isVisible || !mesh.isEnabled?.()) continue;
      const pos = mesh.getVerticesData?.('position');
      const idx = mesh.getIndices?.();
      if (!pos || !idx || idx.length === 0) continue;

      let meshId = this._meshMap.get(mesh);
      if (meshId === undefined) {
        const nrm = mesh.getVerticesData?.('normal') || new Float32Array(pos.length);
        const uv = mesh.getVerticesData?.('uv') || new Float32Array((pos.length / 3) * 2);
        meshId = this.client.scene.addMesh(pos, nrm, uv, idx);
        this._meshMap.set(mesh, meshId);
      }

      const m = mesh.material;
      let matId = m ? this._matMap.get(m) : 0;
      if (m && matId === undefined) {
        const c = m.albedoColor || m.diffuseColor || { r: 0.8, g: 0.8, b: 0.8 };
        const em = m.emissiveColor || { r: 0, g: 0, b: 0 };
        matId = this.client.scene.addMaterial({
          baseColor: [c.r, c.g, c.b, m.alpha ?? 1.0],
          emissive: [em.r, em.g, em.b, m.emissiveIntensity ?? 0.0],
          metallic: m.metallic ?? 0.0,
          roughness: m.roughness ?? 0.5,
          ior: m.indexOfRefraction ?? 1.5,
        });
        this._matMap.set(m, matId);
      }

      const wm = mesh.getWorldMatrix?.()?.m;
      if (wm) {
        instances.push({ mesh: meshId, material: matId ?? 0, transform: mat4ColMajorToRow3x4(wm) });
      }
    }

    if (instances.length > 0) this.client.scene.setInstances(instances);
    if (babylonScene.activeCamera) this.syncCamera(babylonScene.activeCamera, opts);
    this.client.scene.flush();
    return { nativeSynced: true, instances: instances.length, level: CASIMIR_LEVEL.TRACK2_PATHTRACE };
  }
}

export default CasimirBabylonAdapter;
