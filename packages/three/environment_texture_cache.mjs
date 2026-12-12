const cubeUvReadbacks = new WeakMap();

export function setCubeUvReadback(texture, record) {
  if (!texture || !record) return;
  cubeUvReadbacks.set(texture, Object.freeze({ ...record }));
}

export function getCubeUvReadback(texture) {
  return texture ? cubeUvReadbacks.get(texture) ?? null : null;
}
