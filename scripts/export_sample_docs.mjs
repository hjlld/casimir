import { spawnSync } from 'node:child_process';

const exporter = 'F:/Code/casimir-website/scripts/export_sample_docs.mjs';
const result = spawnSync(process.execPath, [exporter], { stdio: 'inherit' });
process.exitCode = result.status ?? 1;
