import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
for (const name of ['export_api_docs.mjs', 'export_sample_docs.mjs']) {
  const result = spawnSync(process.execPath, [path.join(scripts, name), ...args], {
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
