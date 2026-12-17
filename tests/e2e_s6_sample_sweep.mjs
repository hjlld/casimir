import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const probe = path.join(SDK, 'tests', 'e2e_s6_sample_probe.mjs');
const report = path.join(SDK, '..', 'captures', 'TASK_OPENSDK_V2_S6_SAMPLE_PROBE.json');
const samples = fs.readdirSync(path.join(SDK, 'samples'))
  .filter((name) => /^\d\d_.*\.html$/.test(name)).sort();
const rows = [];
for (const sample of samples) {
  const run = spawnSync(process.execPath, [probe], {
    cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 120000,
    env: {
      ...process.env,
      CASIMIR_SAMPLE_ONLY: sample.slice(0, 2),
      CASIMIR_SAMPLE_TIMEOUT_MS: '18000',
    },
  });
  let row;
  try {
    row = JSON.parse(fs.readFileSync(report, 'utf8')).samples[0];
  } catch (error) {
    row = { sample, pass: false, error: `probe report unavailable: ${error.message}` };
  }
  rows.push(row);
  console.log(JSON.stringify({
    sample, pass: row.pass, meanLuminance: row.frame?.meanLuminance ?? null,
    error: row.error ?? null, exitCode: run.status,
  }));
}
const result = {
  startedAt: new Date().toISOString(),
  freshBrowserPerSample: true,
  samples: rows,
  pass: rows.length === 12 && rows.every((row) => row.pass),
  completedAt: new Date().toISOString(),
};
fs.writeFileSync(report, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({ pass: result.pass, passed: rows.filter((row) => row.pass).length,
  total: rows.length, report }));
process.exitCode = result.pass ? 0 : 1;
