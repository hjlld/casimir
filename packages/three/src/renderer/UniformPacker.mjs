import { CBufferPacker } from '@casimir-gpu/gpu';

/**
 * Waits for the next animation frame and pumps pending device work.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @returns {Promise<void>} Promise resolved on the next turn.
 */
export function waitNextFrame(device) {
  device?.pumpFrame?.();
  return new Promise((resolve) => typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 0));
}

/**
 * Waits for and validates shader compilation diagnostics.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @param {Record<string, number | string | boolean | null>} shader - Compiled shader resource.
 * @param {string} [label='shader'] - Diagnostic label.
 * @returns {Promise<Record<string, number | string | boolean | null>>} Successful compilation diagnostic.
 * @throws {Error} When compilation fails or times out.
 */
export async function waitShaderDiagnostic(device, shader, label = 'shader') {
  if (typeof device?.waitForShader === 'function') {
    const result = await device.waitForShader(shader, { label });
    return result.diagnostic;
  }
  for (let attempt = 0; attempt < 240; attempt++) {
    const diagnostic = device.getLastShaderDiag(shader);
    if (diagnostic && Number(diagnostic.shaderHandle) === Number(shader?.handle) && !diagnostic.staleDiagnostic) {
      if (diagnostic.ok === false || diagnostic.success === false || Number(diagnostic.errorCount) > 0) {
        const error = new Error(`${label} compilation failed: ${diagnostic.message || diagnostic.error || 'unknown DXC error'}`);
        error.name = 'ShaderCompilationError'; error.diagnostic = diagnostic; throw error;
      }
      return diagnostic;
    }
    await new Promise((resolve) => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 0));
  }
  const error = new Error(`${label} compilation diagnostic timed out`); error.name = 'ShaderCompilationError'; throw error;
}
/**
 * Produces HLSL preprocessor definitions.
 * @param {Record<string, number | string | boolean | null>} [defines] - Macro names and values.
 * @returns {string} HLSL prelude.
 * @throws {TypeError} When a macro name is invalid.
 */
export function macroPrelude(defines = {}) {
  const lines = [];
  for (const [name, value] of Object.entries(defines)) {
    if (!/^[A-Za-z_]\w*$/.test(name)) throw new TypeError(`Invalid HLSL define name: ${name}`);
    lines.push(`#define ${name} ${value === true ? 1 : value}`);
  }
  return lines.length ? `${lines.join('\n')}\n` : '';
}
/**
 * Selects a material, draw, or frame constant buffer from reflection data.
 * @param {Record<string, number | string | boolean | null>} reflection - Shader reflection.
 * @param {string|null} preferred - Preferred constant-buffer name.
 * @returns {Record<string, number | string | boolean | null>|null} Selected constant-buffer description.
 */
export function selectMaterialCBuffer(reflection, preferred) {
  const cbuffers = reflection?.cbuffers || [];
  return (preferred && cbuffers.find((entry) => entry.name === preferred))
    ?? cbuffers.find((entry) => /param|uniform|material|draw|frame/i.test(entry.name)) ?? cbuffers[0] ?? null;
}
/**
 * Converts resource uniforms to bindless descriptor indices.
 * @param {number | string | boolean | Record<string, number | string | boolean | null> | null} value - Scalar, texture, or storage buffer.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @param {Record<string, number | string | boolean | null>|null} cache - GPU resource cache.
 * @param {string} [view='srv'] - Requested view type.
 * @returns {number | string | boolean | Record<string, number | string | boolean | null> | null} Descriptor index or unchanged scalar value.
 * @throws {Error} When a texture resource is unavailable.
 */
export function resolveUniformValue(value, device, cache, view = 'srv') {
  if (value?.isStorageBuffer) {
    value.ensure(device);
    return device.getDescriptorIndex(value.buffer, 'uav');
  }
  if (value?.isTexture) {
    if (value.gpuResource) return device.getDescriptorIndex(value.gpuResource, 'srv');
    const resource = cache?.ensureTexture?.(value, device);
    if (!resource) throw new Error('Texture uniform is not available in the GPU resource cache');
    value.gpuResource = resource;
    return device.getDescriptorIndex(resource, 'srv');
  }
  return value;
}
/**
 * Packs named material uniforms according to reflected HLSL layout.
 * @param {Record<string, number | string | boolean | null>} reflection - Shader reflection.
 * @param {Record<string, number | string | boolean | null>} uniforms - Named values or resources.
 * @param {Record<string, number | string | boolean | null>} device - Native graphics device.
 * @param {Record<string, number | string | boolean | null>|null} cache - GPU resource cache.
 * @param {string|null} preferred - Preferred constant-buffer name.
 * @returns {Record<string, number | string | boolean | null>} Selected buffer, packer, bytes, and resolved values.
 */
export function packUniforms(reflection, uniforms, device, cache, preferred) {
  const cbuffer = selectMaterialCBuffer(reflection, preferred);
  if (!cbuffer) return { cbuffer: null, packer: null, bytes: new Uint8Array(0), uniforms: {} };
  const packer = new CBufferPacker(reflection, { cbuffer: cbuffer.name, alignment: 256 });
  const resolved = {};
  for (const variable of cbuffer.vars) {
    const source = uniforms?.[variable.name];
    if (source === undefined) continue;
    const value = resolveUniformValue(source, device, cache);
    resolved[variable.name] = value;
    packer.set(variable.name, value);
  }
  return { cbuffer, packer, bytes: packer.toUint8Array(), uniforms: resolved };
}
