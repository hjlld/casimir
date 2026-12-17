import { CAPTURE_DIR, SERVER_INFO, TOOLS } from './constants.mjs';
import { discoverPixEnvironment } from './pix-process.mjs';
export async function selfTest() {
  const environment = await discoverPixEnvironment();
  const result = {
    server: SERVER_INFO,
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    captureDir: CAPTURE_DIR,
    toolCount: TOOLS.length,
    environment,
  };
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!environment.ok) process.exitCode = 1;
}
