import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), CORE = path.resolve(SDK, '..');
const RELEASE = path.join(CORE, 'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64'), EXE = path.join(RELEASE, 'Casimir.exe');
const reportFile = path.join(CORE, 'captures', 'TASK_SDK_DOCS_D5_HARDWARE.json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const prefixes = [...Array(6).keys()].map((index) => `sim_${String(index + 1).padStart(2, '0')}_`);
const only = process.env.CASIMIR_D5_ONLY ?? '', selected = prefixes.filter((prefix) => !only || prefix === only);
function owned() {
	const prefix = RELEASE.toLowerCase().replaceAll("'", "''");
	const run = spawnSync('pwsh', ['-NoProfile', '-Command', `$p=Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${prefix}',[StringComparison]::OrdinalIgnoreCase) } | Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress`], { encoding: 'utf8', windowsHide: true });
	if (!run.stdout.trim()) return [];
	const parsed = JSON.parse(run.stdout); return Array.isArray(parsed) ? parsed : [parsed];
}
function mechanism(row) {
	const m = row.state?.metrics ?? {};
	if (row.file.startsWith('sim_01_')) return m.nativePhysics === true && m.totalBodies >= 240 && m.contactEvents > 0 && m.blocksDisplaced > 10;
	if (row.file.startsWith('sim_02_')) return m.nativePhysics === true && m.constraintCount >= 10 && m.cradleMomentumTransferred === true;
	if (row.file.startsWith('sim_03_')) return m.nativePhysics === true && m.maxElevationReached > 0.5 && m.characterMovedDistance > 1 && m.raycastHitDistance > 0;
	if (row.file.startsWith('sim_04_')) return m.recordedFrames === 36 && m.audioTrackCount === 1 && m.cameraRestored === true && m.exportGpuErrorSeq === 0 && row.mp4?.good === true;
	if (row.file.startsWith('sim_05_')) return m.entityCount >= 2 && m.deterministicHashMatch === true && m.peakJawOpen > 0.05 && m.envelopeFrameCount > 30;
	return m.sdkNative === true && m.healthSchemaVersion === '2.0.0' && m.executedPassCount >= 5 && row.toggle?.changed === true;
}
if (process.env.CASIMIR_D5_CHILD !== '1' && !only) {
	const samples = [];
	for (const prefix of selected) {
		const file = fs.readdirSync(path.join(SDK, 'examples')).find((name) => name.startsWith(prefix));
		const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 240000,
			env: { ...process.env, CASIMIR_D5_CHILD: '1', CASIMIR_D5_ONLY: prefix } });
		const row = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')).samples?.[0] : null;
		const sample = row ?? { file, pass: false, error: `child exited ${run.status}: ${run.stderr}` }; samples.push(sample);
		console.log(JSON.stringify({ file: sample.file, pass: sample.pass, luminance: sample.frame?.meanLuminance ?? null, error: sample.error ?? null }));
	}
	const result = { startedAt: new Date().toISOString(), samples, pass: samples.length === 6 && samples.every((row) => row.pass),
		remainingOwnedProcesses: owned().length, completedAt: new Date().toISOString() };
	fs.writeFileSync(reportFile, `${JSON.stringify(result, null, 2)}\n`);
	console.log(JSON.stringify({ pass: result.pass, remainingOwnedProcesses: result.remainingOwnedProcesses, output: reportFile }));
	process.exitCode = result.pass && result.remainingOwnedProcesses === 0 ? 0 : 1;
} else {
	async function waitFor(check, timeout, label) {
		const deadline = Date.now() + timeout; let last;
		while (Date.now() < deadline) { try { const value = await check(); if (value) return value; } catch (error) { last = error; } await sleep(100); }
		throw new Error(`${label} timed out${last ? `: ${last.message}` : ''}`);
	}
	function bmp(file) {
		const data = fs.readFileSync(file), offset = data.readUInt32LE(10), width = Math.abs(data.readInt32LE(18)), height = Math.abs(data.readInt32LE(22));
		const bytes = data.readUInt16LE(28) / 8, stride = Math.ceil(width * bytes / 4) * 4; let lum = 0, nonBlack = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const p = offset + y * stride + x * bytes, value = (data[p + 2] * 0.2126 + data[p + 1] * 0.7152 + data[p] * 0.0722) / 255;
			lum += value; if (value > 0.01) nonBlack++;
		}
		return { width, height, meanLuminance: lum / (width * height), nonBlackRatio: nonBlack / (width * height), nanCount: 0 };
	}
	function mp4(file) {
		if (!fs.existsSync(file)) return { exists: false, good: false };
		const data = fs.readFileSync(file); let offset = 0, boxes = [], traks = 0;
		while (offset + 8 <= data.length) {
			let size = data.readUInt32BE(offset); const type = data.toString('ascii', offset + 4, offset + 8);
			if (size === 1 && offset + 16 <= data.length) size = Number(data.readBigUInt64BE(offset + 8));
			if (size < 8 || offset + size > data.length) break;
			boxes.push(type); if (type === 'trak') traks++;
			if (type === 'moov') {
				for (let cursor = offset + 8; cursor + 8 <= offset + size;) {
					const inner = data.readUInt32BE(cursor); if (inner < 8 || cursor + inner > offset + size) break;
					if (data.toString('ascii', cursor + 4, cursor + 8) === 'trak') traks++;
					cursor += inner;
				}
			}
			offset += size;
		}
		return { exists: true, bytes: data.length, boxes, trakCount: traks,
			good: data.length > 4096 && ['ftyp', 'moov', 'mdat'].every((type) => boxes.includes(type)) && traks === 2 };
	}
	const server = http.createServer((request, response) => {
		const pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
		const relative = pathname.startsWith('/open_sdk/') ? pathname.slice('/open_sdk'.length) : pathname, file = path.resolve(SDK, `.${relative}`);
		if (!file.startsWith(SDK) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.writeHead(404); response.end(); return; }
		const extension = path.extname(file), type = extension === '.html' ? 'text/html; charset=utf-8' : extension === '.mjs' ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
		response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); fs.createReadStream(file).pipe(response);
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${server.address().port}`, file = fs.readdirSync(path.join(SDK, 'examples')).find((name) => name.startsWith(only));
	let child, socket, serial = 0; const pending = new Map(), consoleErrors = [], results = { startedAt: new Date().toISOString(), samples: [], pass: false, remainingOwnedProcesses: 1 };
	const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++serial; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
	const evaluate = async (expression) => { const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text); return answer.result.value; };
	try {
		if (owned().length) throw new Error('Casimir process already running');
		const port = 19841; child = spawn(EXE, ['--url=about:blank', `--remote-debugging-port=${port}`, '--window-size=1024,700', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], { cwd: CORE, windowsHide: true, stdio: 'ignore' });
		await waitFor(async () => (await callCasimirPipe({ method: 'status' }, 1500))?.brand === 'Casimir', 30000, 'browser start');
		const target = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((item) => item.type === 'page'), 15000, 'CDP target');
		socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
		socket.addEventListener('message', (event) => { const message = JSON.parse(String(event.data)); if (message.id != null) { const item = pending.get(message.id); pending.delete(message.id); if (item) message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); } else if (message.method === 'Runtime.exceptionThrown') consoleErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text); });
		await send('Runtime.enable'); await send('Page.enable');
		const mountDir = path.join(CORE, 'captures', 'code2video_out'); fs.mkdirSync(mountDir, { recursive: true });
		for (const mount of [{ id: 'open-sdk-assets', root: path.join(SDK, 'examples', 'assets') }, { id: 'code2video-out', root: mountDir }]) {
			await callCasimirPipe({ method: 'mounts_remove', id: mount.id }, 5000).catch(() => null);
			const added = await callCasimirPipe({ method: 'mounts_add', id: mount.id, label: `Casimir SDK 0.2.0 ${mount.id}`, format: 'captures', path: mount.root }, 15000);
			const test = await callCasimirPipe({ method: 'mounts_grant', id: mount.id, origin }, 15000), page = await callCasimirPipe({ method: 'mounts_grant', id: mount.id, origin: 'casimir://open-sdk' }, 15000);
			if (!added?.ok || !test?.ok || !page?.ok) throw new Error(`Unable to authorize ${mount.id}: ${JSON.stringify({ added, test, page })}`);
		}
		const row = { file }; await send('Page.navigate', { url: `${origin}/open_sdk/examples/${file}` });
		await waitFor(() => evaluate(`(() => { const s=globalThis.__casimirExample; return location.pathname.endsWith('/${file}') && s?.ready && s.frames>=8 && s.errorSeq===0; })()`), Number(process.env.CASIMIR_D5_TIMEOUT_MS ?? 60000), file);
		if (only === 'sim_04_') {
			await evaluate("globalThis.__runTutorialExport('h264')");
			await waitFor(() => evaluate('globalThis.__casimirExample.metrics.recordedFrames === 36'), 60000, 'NVENC export');
			row.mp4 = mp4(path.join(mountDir, 'sim_04_h264_av.mp4'));
		}
		if (only === 'sim_06_') {
			const before = await evaluate('globalThis.__casimirExample.metrics.activePasses');
			await evaluate("document.querySelector('button[data-pass=bloom]').click()");
			const startFrames = await evaluate('globalThis.__casimirExample.frames');
			await waitFor(() => evaluate(`globalThis.__casimirExample.frames >= ${startFrames + 3}`), 10000, 'pass toggle frames');
			const after = await evaluate('globalThis.__casimirExample.metrics.activePasses');
			row.toggle = { before, after, changed: after === before - 1 };
		}
		row.state = await evaluate('structuredClone(globalThis.__casimirExample)');
		const dump = await callCasimirPipe({ method: 'dump_frame' }, 20000); if (!dump.ok) throw new Error(JSON.stringify(dump));
		const bmpFile = `${String(dump.prefix).replaceAll('\\\\', '\\')}_out.bmp`; await waitFor(() => fs.existsSync(bmpFile) && fs.statSync(bmpFile).size > 54, 10000, 'BMP dump');
		row.frame = bmp(bmpFile); row.mechanismPass = mechanism(row);
		row.pass = row.state.errorSeq === 0 && row.frame.nanCount === 0 && row.frame.meanLuminance > 0.03 && row.frame.nonBlackRatio > 0.08 && row.mechanismPass && consoleErrors.length === 0;
		row.consoleErrors = [...consoleErrors]; results.samples.push(row); results.pass = row.pass;
		console.log(JSON.stringify({ file, pass: row.pass, luminance: row.frame.meanLuminance, error: null }));
	} catch (error) {
		results.error = String(error?.stack ?? error); results.samples.push({ file, pass: false, error: String(error?.message ?? error), debug: await evaluate('structuredClone(globalThis.__casimirExample)').catch(() => null), consoleErrors: [...consoleErrors] });
	} finally {
		if (socket?.readyState === WebSocket.OPEN) socket.close(); await callCasimirPipe({ method: 'shutdown' }, 3000).catch(() => null);
		if (child?.exitCode === null) child.kill(); await Promise.race([new Promise((resolve) => child?.once('exit', resolve) ?? resolve()), sleep(5000)]);
		await new Promise((resolve) => server.close(resolve)); results.remainingOwnedProcesses = owned().length; results.completedAt = new Date().toISOString();
		fs.mkdirSync(path.dirname(reportFile), { recursive: true }); fs.writeFileSync(reportFile, `${JSON.stringify(results, null, 2)}\n`);
		process.exitCode = results.pass && results.remainingOwnedProcesses === 0 ? 0 : 1;
	}
}
