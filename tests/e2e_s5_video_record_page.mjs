import { requestNativeDevice, TextureUsage } from '@casimir-gpu/gpu';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
window.__s5Shader = { running: true };
let device, recorder;
const textures = [];
try {
  device = requestNativeDevice({ canvas: document.getElementById('c') });
  if (!device?.isNative) throw new Error('native GPU device unavailable');
  const uri = 'casimir-asset://s5-video/gate.mp4';
  recorder = device.createHardwareRecorder({ width: 256, height: 256, fps: 30,
    codec: 'h264', bitrateMbps: 12, outputUri: uri });
  if (!recorder?.handle) throw new Error('hardware recorder handle was not created');
  let stats = recorder.getStats();
  for (let i = 0; i < 60 && stats.backend === 'unavailable'; i++) {
    device.pumpFrame(); await nextFrame(); stats = recorder.getStats();
  }
  const usage = TextureUsage.SAMPLED | TextureUsage.STORAGE | TextureUsage.COPY_DST;
  const colors = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]];
  for (const color of colors) {
    const texture = device.createTexture({ width: 256, height: 256, format: 'rgba8unorm',
      usage, bindless: true, label: 'S5 recorder color' });
    const data = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < data.length; i += 4) data.set(color, i);
    if (!device.writeTexture(texture, { width: 256, height: 256, bytesPerRow: 1024 }, data)) {
      throw new Error('failed to upload recorder source texture');
    }
    textures.push(texture);
  }
  for (let i = 0; i < 3; i++) { device.pumpFrame(); await nextFrame(); }
  const accepted = [];
  for (let frame = 0; frame < 12; frame++) {
    accepted.push(recorder.recordTexture(textures[Math.floor(frame / 4)], frame));
    device.pumpFrame(); await nextFrame();
  }
  const finishAccepted = recorder.finish();
  for (let i = 0; i < 90; i++) {
    device.pumpFrame(); await nextFrame(); stats = recorder.getStats();
    if (stats.encodedFrames >= 12) break;
  }
  const error = device.getLastError();
  window.__s5Shader = { running: false, pass: accepted.every(Boolean) && finishAccepted &&
    stats.encodedFrames === 12 && error.seq === 0, uri,
    accepted, finishAccepted, stats, error,
    native: recorder.getStats().backend !== 'unavailable' };
} catch (error) {
  window.__s5Shader = { running: false, pass: false,
    error: String(error?.stack || error),
    stats: recorder?.getStats?.(), lastError: device?.getLastError?.() };
} finally {
  for (const texture of textures) try { device?.destroy(texture); } catch {}
  try { recorder?.destroy?.(); device?.destroy?.(); } catch {}
}
