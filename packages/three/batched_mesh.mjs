// Optional Three.js core re-export. Keeping this out of the package root lets
// ordinary @casimir-gpu/three users import the SDK without requiring a bare
// "three" import map; native pages that explicitly want the upstream class can
// import @casimir-gpu/three/batched-mesh.
export { BatchedMesh } from 'three';
