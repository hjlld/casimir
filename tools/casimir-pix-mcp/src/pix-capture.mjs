import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { CAPTURE_DIR } from './constants.mjs';
import { assertCanonicalCaptureContainment, resolveOutputPath } from './env-detector.mjs';
import { discoverHostPath, discoverPixEnvironment, runProcess } from './pix-process.mjs';
import { canonicalPassName, EXPECTED_PASSES, normalizeName } from './pass-contract.mjs';
async function captureTiming(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const output = resolveOutputPath(args.output, 'casimir_timing', '.wpix');
  await assertCanonicalCaptureContainment(output, 'Output path');
  await fs.mkdir(path.dirname(output), { recursive: true });
  const pixtool = environment.selected.pixtool;
  const commands = ['--log=off'];
  let workingDirectory = args.workingDirectory;

  if (args.processId) {
    commands.push('attach', String(args.processId));
  } else {
    const hostPath = discoverHostPath(args.hostPath);
    if (!hostPath) {
      return {
        isError: true,
        content: [{
          type: 'text',
          text: JSON.stringify({
            ok: false,
            error: 'Casimir host executable not found',
            humanActionRequired: true,
            nextStep: 'Start Casimir, then call pix_capture_timing with processId.',
          }, null, 2),
        }],
      };
    }
    workingDirectory ||= path.dirname(hostPath);
    commands.push('launch', hostPath, '--timing');
  }
  commands.push(
    'take-new-timing-capture',
    output,
    `--duration=${Math.max(50, Number(args.durationMs) || 1500)}`,
    '--no-gpu-memory',
  );
  const result = await runProcess(pixtool, commands, {
    cwd: workingDirectory || REPOSITORY_ROOT,
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
    env: {
      ...process.env,
      CASIMIR_PIX_CAPTURE: '1',
      ...(args.url ? { CASIMIR_START_URL: String(args.url) } : {}),
    },
  });
  const capture = await validateCaptureFile(output);
  const ok = result.exitCode === 0 && capture.exists && capture.bytes > 0;
  return {
    isError: !ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok,
        kind: 'timing',
        capturePath: output,
        capture,
        pixtool: result,
        passMarkersExpected: EXPECTED_PASSES,
      }, null, 2),
    }],
  };
}

async function captureGpuEvents(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const output = resolveOutputPath(args.output, 'casimir_gpu', '.wpix');
  await assertCanonicalCaptureContainment(output, 'Output path');
  await fs.mkdir(path.dirname(output), { recursive: true });
  const pixtool = environment.selected.pixtool;
  const commands = ['--log=off'];
  let workingDirectory = args.workingDirectory;

  if (args.processId) {
    commands.push('attach', String(args.processId));
  } else {
    const hostPath = discoverHostPath(args.hostPath);
    if (!hostPath) {
      return {
        isError: true,
        content: [{
          type: 'text',
          text: JSON.stringify({
            ok: false,
            error: 'Casimir host executable not found',
            humanActionRequired: true,
            nextStep: 'Start Casimir, then call pix_capture_gpu_events with processId.',
          }, null, 2),
        }],
      };
    }
    workingDirectory ||= path.dirname(hostPath);
    commands.push('launch', hostPath);
  }
  commands.push(
    'set-gpu-capture-parameters',
    `--frames=${Math.max(1, Number(args.frames) || 1)}`,
    'take-capture',
    'save-capture',
    output,
  );
  const result = await runProcess(pixtool, commands, {
    cwd: workingDirectory || REPOSITORY_ROOT,
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
    env: {
      ...process.env,
      CASIMIR_PIX_CAPTURE: '1',
      ...(args.url ? { CASIMIR_START_URL: String(args.url) } : {}),
    },
  });
  const capture = await validateCaptureFile(output);
  if (result.exitCode !== 0 || !capture.exists || capture.bytes === 0) {
    return {
      isError: true,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: false,
          kind: 'gpu',
          capturePath: output,
          capture,
          pixtool: result,
        }, null, 2),
      }],
    };
  }
  const eventSummary = await exportAndSummarizeEvents({
    capturePath: output,
    pixtool,
    kind: 'gpu',
    timeoutMs: Math.max(1000, Number(args.timeoutMs) || 90000),
  });
  return {
    isError: !eventSummary.ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok: eventSummary.ok,
        kind: 'gpu',
        capturePath: output,
        capture,
        pixtool: result,
        eventSummary,
      }, null, 2),
    }],
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  if (rows.length === 0) return [];
  const headers = rows.shift().map((header) => header.trim());
  return rows
    .filter((values) => values.some((value) => value.trim()))
    .map((values) => Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? '']),
    ));
}

function parseMilliseconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const match = text.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/i);
  if (!match) return null;
  const numeric = Number(match[0]);
  if (!Number.isFinite(numeric)) return null;
  const unit = text.toLowerCase();
  if (unit.includes('µs') || unit.includes('us')) return numeric / 1000;
  if (unit.includes('ns')) return numeric / 1_000_000;
  if (unit.includes('sec') || /(?:^|[^a-z])s(?:$|[^a-z])/.test(unit)) {
    return numeric * 1000;
  }
  return numeric;
}

function percentile(sorted, ratio) {
  if (sorted.length === 0) return null;
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * ratio) - 1),
  );
  return sorted[index];
}

function round(value) {
  return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
}

function timingHeaders(headers) {
  return headers.filter((header) => {
    const normalized = normalizeName(header);
    return (
      normalized.includes('duration') ||
      normalized.includes('gputime') ||
      normalized.includes('cputime')
    ) && !normalized.includes('id');
  });
}

function summarizeRows(rows) {
  if (rows.length === 0) {
    return {
      headers: [],
      passCounts: {},
      passMetrics: [],
      recognizedPasses: [],
      missingExpectedPasses: EXPECTED_PASSES,
    };
  }
  const headers = Object.keys(rows[0]);
  const nameHeader =
    headers.find((header) => /^(name|event name|event)$/i.test(header.trim())) ||
    headers.find((header) => normalizeName(header).includes('name'));
  const durationColumns = timingHeaders(headers);
  const groups = new Map();
  const passCounts = {};

  for (const row of rows) {
    const canonical = canonicalPassName(nameHeader ? row[nameHeader] : '');
    if (!canonical) continue;
    passCounts[canonical] = (passCounts[canonical] || 0) + 1;
    if (!groups.has(canonical)) groups.set(canonical, new Map());
    for (const column of durationColumns) {
      const milliseconds = parseMilliseconds(row[column]);
      if (milliseconds === null) continue;
      const bucket = groups.get(canonical);
      if (!bucket.has(column)) bucket.set(column, []);
      bucket.get(column).push(milliseconds);
    }
  }

  const passMetrics = [];
  for (const [pass, counters] of groups) {
    for (const [counter, values] of counters) {
      const sorted = [...values].sort((left, right) => left - right);
      const total = sorted.reduce((sum, value) => sum + value, 0);
      passMetrics.push({
        pass,
        counter,
        samples: sorted.length,
        minMs: round(sorted[0]),
        avgMs: round(total / Math.max(1, sorted.length)),
        medianMs: round(percentile(sorted, 0.5)),
        p95Ms: round(percentile(sorted, 0.95)),
        maxMs: round(sorted[sorted.length - 1]),
        totalMs: round(total),
      });
    }
  }
  passMetrics.sort((left, right) => {
    const passOrder =
      EXPECTED_PASSES.indexOf(left.pass) - EXPECTED_PASSES.indexOf(right.pass);
    if (passOrder !== 0) return passOrder;
    return (right.totalMs || 0) - (left.totalMs || 0);
  });

  const recognizedPasses = EXPECTED_PASSES.filter((pass) => passCounts[pass]);
  return {
    headers,
    nameHeader,
    durationColumns,
    rowCount: rows.length,
    passCounts,
    passMetrics,
    recognizedPasses,
    missingExpectedPasses: EXPECTED_PASSES.filter(
      (pass) => !passCounts[pass],
    ),
  };
}

async function exportEventRows(capturePath, pixtool, csvPath, timeoutMs) {
  const exportCommands = [
    ['--log=off', 'open-capture', capturePath, 'save-event-list', csvPath, '--counters=*'],
    ['--log=off', 'open-capture', capturePath, 'save-event-list', csvPath, '--counter-groups=D3D:*'],
  ];
  let lastResult = null;
  for (const commands of exportCommands) {
    lastResult = await runProcess(pixtool, commands, { timeoutMs });
    try {
      const stats = await fs.stat(csvPath);
      if (stats.isFile() && stats.size > 0) {
        const text = await fs.readFile(csvPath, 'utf8');
        const rows = parseCsv(text);
        if (rows.length > 0) {
          return { ok: true, rows, pixtool: lastResult, csvPath };
        }
      }
    } catch {}
  }
  return {
    ok: false,
    rows: [],
    pixtool: lastResult,
    csvPath,
    error: 'pixtool did not produce a non-empty event-list CSV',
  };
}

async function exportAndSummarizeEvents({ capturePath, pixtool, kind, timeoutMs }) {
  const stem = safeFileStem(path.basename(capturePath, path.extname(capturePath)));
  const csvPath = path.join(
    CAPTURE_DIR,
    `${stem}_${kind}_events_${timestampStem()}.csv`,
  );
  await ensureCaptureDirectory();
  const exported = await exportEventRows(
    capturePath,
    pixtool,
    csvPath,
    timeoutMs,
  );
  const summary = summarizeRows(exported.rows);
  const maxPreviewEvents = 200;
  const flattenedEvents = exported.rows.slice(0, maxPreviewEvents).map((row) => {
    const limited = {};
    for (const [key, value] of Object.entries(row)) {
      if (/^(name|event name|queue|global id|start|end|duration)/i.test(key.trim())) {
        limited[key] = value;
      }
    }
    return limited;
  });
  return {
    ok: exported.ok,
    capturePath,
    eventCsvPath: csvPath,
    export: exported.pixtool,
    hierarchy: 'flattened pixtool event-list export',
    ...summary,
    previewEventCount: flattenedEvents.length,
    events: flattenedEvents,
    blockingReason:
      exported.ok
        ? null
        : String(exported.pixtool?.stdout || '').includes(
            'E_PIX_FEATURE_REQUIRES_DEVELOPER_MODE',
          )
          ? 'Windows Developer Mode is disabled; pixtool event-list export requires it.'
          : exported.error || 'pixtool event-list export failed.',
    humanActionRequired: !exported.ok,
    nextStep:
      exported.ok
        ? null
        : 'Enable Windows Developer Mode manually, restart PIX, and retry pix_capture_gpu_events.',
    note:
      summary.missingExpectedPasses.length > 0
        ? 'Some pass markers were absent because their corresponding render features did not execute in the captured frames.'
        : 'All expected Casimir pass markers were found.',
  };
}

export { captureTiming, captureGpuEvents };
