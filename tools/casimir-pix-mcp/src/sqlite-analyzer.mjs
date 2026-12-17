import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CAPTURE_DIR } from './constants.mjs';
import { assertCanonicalCaptureContainment, resolveCaptureInputPath, resolveOutputPath, timestampStem } from './env-detector.mjs';
import { discoverPixEnvironment, runProcess } from './pix-process.mjs';
import { canonicalPassName, EXPECTED_PASSES } from './pass-contract.mjs';
function computeMarkerDurationMetrics(database, markerDefinitions) {
  const endMarker = markerDefinitions.find((marker) =>
    /^\$END GPU EVENT$/i.test(String(marker.name || '').trim()),
  );
  const endMarkerId = Number(endMarker?.id || 14);
  const events = [];
  try {
    const ranges = database
      .prepare(
        'select ThreadId as threadId, Markers as markers ' +
        'from PixCpuMarkerRange where Count > 0',
      )
      .all();
    for (const range of ranges) {
      if (!range.markers) continue;
      const buffer = Buffer.from(range.markers);
      // PIX marker records are 21 bytes: u32 markerInfoId, padding,
      // u64 timestampNs, u32 depth/data, u8 action.
      for (let offset = 0; offset + 21 <= buffer.length; offset += 21) {
        events.push({
          threadId: String(range.threadId ?? 'unknown'),
          markerId: buffer.readUInt32LE(offset),
          timestampNs: buffer.readBigUInt64LE(offset + 8),
        });
      }
    }
  } catch {
    return {
      passCounts: {},
      passMetrics: [],
      markerDurationsAvailable: false,
      markerOpenScopeCount: 0,
    };
  }

  events.sort((left, right) => (
    left.timestampNs < right.timestampNs ? -1 :
      left.timestampNs > right.timestampNs ? 1 : 0
  ));
  const definitions = new Map(
    markerDefinitions.map((marker) => [
      Number(marker.id),
      String(marker.name || ''),
    ]),
  );
  const openScopesByThread = new Map();
  const durationsByPass = new Map();
  for (const event of events) {
    let openScopes = openScopesByThread.get(event.threadId);
    if (!openScopes) {
      openScopes = [];
      openScopesByThread.set(event.threadId, openScopes);
    }
    if (event.markerId === endMarkerId) {
      const scope = openScopes.pop();
      if (!scope) continue;
      const pass = canonicalPassName(definitions.get(scope.markerId));
      if (!pass) continue;
      const durationNs = event.timestampNs - scope.timestampNs;
      if (durationNs < 0n) continue;
      const milliseconds = Number(durationNs) / 1_000_000;
      if (!Number.isFinite(milliseconds) || milliseconds < 0) continue;
      if (!durationsByPass.has(pass)) durationsByPass.set(pass, []);
      durationsByPass.get(pass).push(milliseconds);
    } else {
      openScopes.push(event);
    }
  }

  const passCounts = {};
  const passMetrics = [];
  for (const pass of EXPECTED_PASSES) {
    const values = durationsByPass.get(pass);
    if (!values || values.length === 0) continue;
    const sorted = [...values].sort((left, right) => left - right);
    const total = sorted.reduce((sum, value) => sum + value, 0);
    passCounts[pass] = sorted.length;
    passMetrics.push({
      pass,
      counter: 'PIX marker span',
      samples: sorted.length,
      minMs: round(sorted[0]),
      avgMs: round(total / sorted.length),
      medianMs: round(percentile(sorted, 0.5)),
      p95Ms: round(percentile(sorted, 0.95)),
      maxMs: round(sorted[sorted.length - 1]),
      totalMs: round(total),
    });
  }
  return {
    passCounts,
    passMetrics,
    markerDurationsAvailable: passMetrics.length > 0,
    markerOpenScopeCount: [...openScopesByThread.values()].reduce(
      (total, scopes) => total + scopes.length,
      0,
    ),
  };
}

function readTimingSqlite(capturePath, pixStoragePath) {
  const database = new DatabaseSync(capturePath, {
    readOnly: true,
    allowExtension: true,
  });
  let extensionLoaded = false;
  let extensionError = null;
  try {
    if (pixStoragePath && existsSync(pixStoragePath)) {
      database.enableLoadExtension(true);
      database.loadExtension(
        pixStoragePath,
        'sqlite3_batchexpand_init',
      );
      extensionLoaded = true;
    }
  } catch (error) {
    extensionError = error.message;
  }

  try {
    const hasTable = (name) =>
      Boolean(
        database
          .prepare(
            "select 1 as present from sqlite_master where type='table' and lower(name)=lower(?) limit 1",
          )
          .get(name),
      );
    const count = (table) =>
      hasTable(table)
        ? Number(database.prepare(`select count(*) as count from "${table}"`).get().count)
        : 0;
    const queryRows = (sql) => {
      try {
        return database.prepare(sql).all();
      } catch {
        return [];
      }
    };

    const facts = queryRows(
      'select Id as id, Value as value from CaptureFacts order by Id',
    );
    const eventDefinitions = queryRows(`
      select e.Id as id,
             s.Value as name,
             e.Count as count,
             e.GpuCount as gpuCount,
             e.MinCpuLevel as minCpuLevel,
             e.MinGpuLevel as minGpuLevel
      from PixEventInfo e
      left join Strings s on s.Id = e.NameId
      order by s.Value
    `);
    const markerDefinitions = queryRows(`
      select m.Id as id,
             s.Value as name,
             m.CpuCount as cpuCount,
             m.GpuCount as gpuCount
      from PixMarkerInfo m
      left join Strings s on s.Id = m.NameId
      order by s.Value
    `);
    const durationSummary = computeMarkerDurationMetrics(
      database,
      markerDefinitions,
    );
    const { passCounts, passMetrics } = durationSummary;
    return {
      ok: true,
      format: 'SQLite Timing Capture',
      extensionLoaded,
      extensionError,
      facts,
      eventDefinitions,
      markerDefinitions,
      passCounts,
      passMetrics,
      recognizedPasses: EXPECTED_PASSES.filter((pass) => passCounts[pass]),
      missingExpectedPasses: EXPECTED_PASSES.filter(
        (pass) => !passCounts[pass],
      ),
      counts: {
        apiQueues: count('ApiCommandQueue'),
        gpuWorkItems: count('GpuWorkRange'),
        gpuFrames: count('GpuFrame'),
        pixEventDefinitions: count('PixEventInfo'),
        pixMarkerDefinitions: count('PixMarkerInfo'),
        cpuMarkerRanges: count('PixCpuMarkerRange'),
        gpuMarkers: count('PixGpuMarker'),
        pixExecutionRanges: count('PixExecutionRange'),
      },
      durationsAvailable: durationSummary.markerDurationsAvailable,
      markerOpenScopeCount: durationSummary.markerOpenScopeCount,
      durationSemantics:
        'Nested PIX marker scopes use the capture marker end events; parent scopes include child time and must not be summed as exclusive pass costs.',
      note:
        Object.keys(passCounts).length > 0
          ? 'Pass counts and marker-span distributions were read from the Timing Capture SQLite database.'
          : 'The capture contains GPU work but no PIX Event Runtime pass definitions. Pass names cannot be inferred from raw GPU work items.',
    };
  } finally {
    database.close();
  }
}

async function queryTimingPasses(args) {
  const environment = await discoverPixEnvironment();
  if (!environment.ok) {
    return { isError: true, content: [{ type: 'text', text: JSON.stringify(environment, null, 2) }] };
  }
  await ensureCaptureDirectory();
  const capturePath = resolveCaptureInputPath(args.capturePath);
  await assertCanonicalCaptureContainment(capturePath, 'capturePath');
  const capture = await validateCaptureFile(capturePath);
  if (!capture.exists || capture.bytes === 0) {
    return {
      isError: true,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: false,
          error: 'Timing Capture file not found or empty',
          capturePath,
        }, null, 2),
      }],
    };
  }

  const captureFormat = await isSqliteCapture(capturePath);
  if (captureFormat.sqlite) {
    const summary = readTimingSqlite(
      capturePath,
      environment.selected.pixStorage,
    );
    return {
      isError: false,
      content: [{
        type: 'text',
        text: JSON.stringify({
          ok: true,
          kind: 'timing-query',
          capturePath,
          environment: environment.selected,
          sqlite: captureFormat,
          passTimingSource: 'Microsoft PIX Timing Capture SQLite',
          ...summary,
        }, null, 2),
      }],
    };
  }

  const stem = safeFileStem(path.basename(capturePath, path.extname(capturePath)));
  const csvPath = args.outputCsv
    ? resolveOutputPath(args.outputCsv, `${stem}_timing_events`, '.csv')
    : path.join(CAPTURE_DIR, `${stem}_timing_events_${timestampStem()}.csv`);
  await assertCanonicalCaptureContainment(csvPath, 'outputCsv');
  await fs.mkdir(path.dirname(csvPath), { recursive: true });
  const timeoutMs = Math.max(1000, Number(args.timeoutMs) || 120000);
  const exported = await exportEventRows(
    capturePath,
    environment.selected.pixtool,
    csvPath,
    timeoutMs,
  );
  const summary = summarizeRows(exported.rows);
  return {
    isError: !exported.ok,
    content: [{
      type: 'text',
      text: JSON.stringify({
        ok: exported.ok,
        kind: 'timing-query',
        capturePath,
        eventCsvPath: csvPath,
        environment: environment.selected,
        export: exported.pixtool,
        expectedPasses: EXPECTED_PASSES,
        ...summary,
      }, null, 2),
    }],
  };
}

export { computeMarkerDurationMetrics, readTimingSqlite, queryTimingPasses };
