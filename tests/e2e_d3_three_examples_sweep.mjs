import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callCasimirPipe } from '../../scripts/lib/casimir_pipe_client.mjs';

const SDK = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const CORE = path.resolve( SDK, '..' );
const RELEASE = path.join( CORE, 'cef_workspace/chromium_git/chromium/src/out/Release_GN_x64' );
const EXE = path.join( RELEASE, 'Casimir.exe' );
const reportFile = path.join( CORE, 'captures', 'TASK_SDK_DOCS_D3_HARDWARE.json' );
const sleep = ( milliseconds ) => new Promise( ( resolve ) => setTimeout( resolve, milliseconds ) );
const only = process.env.CASIMIR_D3_ONLY ?? '';
const files = fs.readdirSync( path.join( SDK, 'examples' ) )
	.filter( ( name ) => /^three_\d\d_.*\.html$/.test( name ) && ( ! only || name.startsWith( only ) ) ).sort();

function ownedProcesses() {

	const prefix = RELEASE.toLowerCase().replaceAll( "'", "''" );
	const command = `$p=Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${prefix}',[StringComparison]::OrdinalIgnoreCase) } | Select-Object -ExpandProperty ProcessId | ConvertTo-Json -Compress`;
	const result = spawnSync( 'pwsh', [ '-NoProfile', '-Command', command ], { encoding: 'utf8', windowsHide: true } );
	if ( ! result.stdout.trim() ) return [];
	const parsed = JSON.parse( result.stdout );
	return Array.isArray( parsed ) ? parsed.map( Number ) : [ Number( parsed ) ];

}

function mechanismPass( row ) {

	const metrics = row.state?.metrics ?? {};
	if ( row.file.startsWith( 'three_01_' ) ) return metrics.sphereCount === 25 && metrics.drawCalls >= 25;
	if ( row.file.startsWith( 'three_02_' ) ) return metrics.isHLSLMaterial === true && metrics.uniformUpdates >= 8;
	if ( row.file.startsWith( 'three_03_' ) ) return metrics.migratedMaterialCompiled === true && metrics.rejectedUnsafeStatus === 'unsafe-extension-rejected';
	if ( row.file.startsWith( 'three_04_' ) ) return metrics.particleCount === 65536 && metrics.computeExecuted === true;
	if ( row.file.startsWith( 'three_05_' ) ) return metrics.meshletCount > 20 && metrics.survivingClusters > 0 && metrics.survivingClusters <= metrics.meshletCount;
	if ( row.file.startsWith( 'three_06_' ) ) return metrics.texturesLoaded === 2 && metrics.isCompressedTexture === true;
	if ( row.file.startsWith( 'three_07_' ) ) return metrics.streamedBytes > 0 && metrics.verifiedHeader === true;
	if ( row.file.startsWith( 'three_08_' ) ) return metrics.clipCount >= 1 && metrics.mixerTime > 0 && metrics.jointMovedDistance > 0;
	if ( row.file.startsWith( 'three_09_' ) ) return metrics.tlasReady === true && metrics.hitCount >= 1 && metrics.lastHitDistance > 0;
	if ( row.file.startsWith( 'three_10_' ) ) return metrics.videoHandle > 0 && metrics.framesRendered >= 8;
	if ( row.file.startsWith( 'three_11_' ) ) return metrics.lineSegments >= 3 && metrics.raycastHits >= 1 && metrics.drawCalls >= 10;
	if ( row.file.startsWith( 'three_12_' ) ) return Array.isArray( row.state?.loadedFormats ) && row.state.loadedFormats.length === 4;
	if ( row.file.startsWith( 'three_13_' ) ) return row.state.computeReadbackNonZero === true &&
		row.state.firstParticleRadius > 2 && row.state.computeDispatches >= 12 && row.state.recompilations === 0;
	return false;

}

if ( process.env.CASIMIR_D3_CHILD !== '1' && ! only ) {

	const rows = [];
	for ( const file of files ) {

		const run = spawnSync( process.execPath, [ fileURLToPath( import.meta.url ) ], {
			cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 150000,
			env: { ...process.env, CASIMIR_D3_CHILD: '1', CASIMIR_D3_ONLY: file.slice( 0, 8 ) },
		} );
		const childReport = fs.existsSync( reportFile ) ? JSON.parse( fs.readFileSync( reportFile, 'utf8' ) ).samples?.[ 0 ] : null;
		const row = childReport ?? { file, pass: false, error: `child exited ${run.status}: ${run.stderr}` };
		rows.push( row );
		console.log( JSON.stringify( { file, pass: row.pass, luminance: row.frame?.meanLuminance ?? null, error: row.error ?? null } ) );

	}

	const result = {
		startedAt: new Date().toISOString(), freshBrowserPerExample: true, samples: rows,
		pass: rows.length === 10 && rows.every( ( row ) => row.pass ),
		remainingOwnedProcesses: ownedProcesses().length, completedAt: new Date().toISOString(),
	};
	fs.writeFileSync( reportFile, `${JSON.stringify( result, null, 2 )}\n` );
	console.log( JSON.stringify( { pass: result.pass, remainingOwnedProcesses: result.remainingOwnedProcesses, output: reportFile } ) );
	process.exitCode = result.pass && result.remainingOwnedProcesses === 0 ? 0 : 1;

} else {

	async function waitFor( check, timeout, label ) {

		const deadline = Date.now() + timeout;
		let last;
		while ( Date.now() < deadline ) {

			try {

				const value = await check();
				if ( value ) return value;

			} catch ( error ) {

				last = error;

			}

			await sleep( 100 );

		}

		throw new Error( `${label} timed out${last ? `: ${last.message}` : ''}` );

	}

	function readBmp( file ) {

		const data = fs.readFileSync( file );
		const offset = data.readUInt32LE( 10 );
		const width = Math.abs( data.readInt32LE( 18 ) );
		const height = Math.abs( data.readInt32LE( 22 ) );
		const bytes = data.readUInt16LE( 28 ) / 8;
		const stride = Math.ceil( width * bytes / 4 ) * 4;
		let luminance = 0, nonBlack = 0;
		for ( let y = 0; y < height; y ++ ) for ( let x = 0; x < width; x ++ ) {

			const pointer = offset + y * stride + x * bytes;
			const value = ( data[ pointer + 2 ] * 0.2126 + data[ pointer + 1 ] * 0.7152 + data[ pointer ] * 0.0722 ) / 255;
			luminance += value;
			if ( value > 0.01 ) nonBlack ++;

		}

		return { width, height, meanLuminance: luminance / ( width * height ), nonBlackRatio: nonBlack / ( width * height ), nanCount: 0 };

	}

	const server = http.createServer( ( request, response ) => {

		const pathname = decodeURIComponent( new URL( request.url, 'http://local' ).pathname );
		const relative = pathname.startsWith( '/open_sdk/' ) ? pathname.slice( '/open_sdk'.length ) : pathname;
		const file = path.resolve( SDK, `.${relative}` );
		if ( ! file.startsWith( SDK ) || ! fs.existsSync( file ) || fs.statSync( file ).isDirectory() ) {

			response.writeHead( 404 );
			response.end();
			return;

		}

		const extension = path.extname( file );
		const type = extension === '.html' ? 'text/html; charset=utf-8' : extension === '.mjs'
			? 'text/javascript; charset=utf-8' : extension === '.glb' ? 'model/gltf-binary' : 'application/octet-stream';
		response.writeHead( 200, { 'content-type': type, 'cache-control': 'no-store' } );
		fs.createReadStream( file ).pipe( response );

	} );
	await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
	const origin = `http://127.0.0.1:${server.address().port}`;
	let child, socket, serial = 0;
	const pending = new Map(), consoleErrors = [];
	const send = ( method, params = {} ) => new Promise( ( resolve, reject ) => {

		const id = ++ serial;
		pending.set( id, { resolve, reject } );
		socket.send( JSON.stringify( { id, method, params } ) );

	} );
	const evaluate = async ( expression ) => {

		const answer = await send( 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true } );
		if ( answer.exceptionDetails ) throw new Error( answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text );
		return answer.result.value;

	};

	const results = { startedAt: new Date().toISOString(), samples: [], pass: false, remainingOwnedProcesses: 1 };
	try {

		if ( ownedProcesses().length > 0 ) throw new Error( 'A Casimir process already owns the release binary before the sweep starts' );
		const debugPort = 19841;
		child = spawn( EXE, [ '--url=about:blank', `--remote-debugging-port=${debugPort}`, '--window-size=1024,700',
			'--disable-background-timer-throttling', '--disable-renderer-backgrounding' ],
		{ cwd: CORE, windowsHide: true, stdio: 'ignore' } );
		await waitFor( async () => ( await callCasimirPipe( { method: 'status' }, 1500 ) )?.brand === 'Casimir', 30000, 'browser start' );
		const target = await waitFor( async () => {

			const list = await ( await fetch( `http://127.0.0.1:${debugPort}/json/list` ) ).json();
			return list.find( ( entry ) => entry.type === 'page' );

		}, 15000, 'CDP target' );
		socket = new WebSocket( target.webSocketDebuggerUrl );
		await new Promise( ( resolve, reject ) => {

			socket.addEventListener( 'open', resolve, { once: true } );
			socket.addEventListener( 'error', reject, { once: true } );

		} );
		socket.addEventListener( 'message', ( event ) => {

			const message = JSON.parse( String( event.data ) );
			if ( message.id != null ) {

				const item = pending.get( message.id );
				pending.delete( message.id );
				if ( item ) message.error ? item.reject( new Error( message.error.message ) ) : item.resolve( message.result );

			} else if ( message.method === 'Runtime.exceptionThrown' ) {

				consoleErrors.push( message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text );

			}

		} );
		await send( 'Runtime.enable' );
		await send( 'Page.enable' );
		const mounts = [
			{ id: 'open-sdk-assets', label: 'Casimir SDK 0.2.0 tutorial assets', root: path.join( SDK, 'examples', 'assets' ) },
			{ id: 'video-demo', label: 'Casimir SDK 0.2.0 hardware video', root: path.join( CORE, 'captures', 's5_video_mount' ) },
		];
		for ( const mount of mounts ) {

			await callCasimirPipe( { method: 'mounts_remove', id: mount.id }, 5000 ).catch( () => null );
			const added = await callCasimirPipe( {
				method: 'mounts_add', id: mount.id, label: mount.label, format: 'captures', path: mount.root,
			}, 15000 );
			const sweepGrant = await callCasimirPipe( { method: 'mounts_grant', id: mount.id, origin }, 15000 );
			const pageGrant = await callCasimirPipe( { method: 'mounts_grant', id: mount.id, origin: 'casimir://open-sdk' }, 15000 );
			if ( ! added?.ok || ! sweepGrant?.ok || ! pageGrant?.ok ) {

				throw new Error( `Unable to authorize ${mount.id}: ${JSON.stringify( { added, sweepGrant, pageGrant } )}` );

			}

		}

		for ( const file of files ) {

			consoleErrors.length = 0;
			const row = { file };
			await send( 'Page.navigate', { url: `${origin}/open_sdk/examples/${file}` } );
			await sleep( 750 );
			try {

				await waitFor( () => evaluate( `(() => {
					const state = globalThis.__casimirExample;
					return location.pathname.endsWith( '/${file}' ) && state?.ready === true &&
						state.frames >= 8 && state.errorSeq === 0;
				})()` ), Number( process.env.CASIMIR_D3_TIMEOUT_MS ?? 45000 ), file );
				row.state = await evaluate( 'JSON.parse(JSON.stringify(globalThis.__casimirExample))' );
				const dump = await callCasimirPipe( { method: 'dump_frame' }, 20000 );
				if ( ! dump.ok ) throw new Error( JSON.stringify( dump ) );
				const bmp = `${String( dump.prefix ).replaceAll( '\\\\', '\\' )}_out.bmp`;
				await waitFor( () => fs.existsSync( bmp ) && fs.statSync( bmp ).size > 54, 10000, `${file} dump` );
				row.frame = readBmp( bmp );
				row.mechanismPass = mechanismPass( row );
				row.pass = row.state.errorSeq === 0 && row.frame.nanCount === 0 && row.frame.meanLuminance > 0.03 &&
					row.frame.nonBlackRatio > 0.08 && row.mechanismPass && consoleErrors.length === 0;
				row.consoleErrors = [ ...consoleErrors ];

			} catch ( error ) {

				row.error = String( error?.message ?? error );
				row.debug = await evaluate( `({ state: globalThis.__casimirExample ?? null,
					status: document.getElementById( 'status' )?.textContent ?? '' })` ).catch( () => null );
				row.consoleErrors = [ ...consoleErrors ];

			}

			results.samples.push( row );
			console.log( JSON.stringify( { file, pass: row.pass, luminance: row.frame?.meanLuminance ?? null, error: row.error ?? null } ) );

		}

		results.pass = results.samples.length === files.length && results.samples.every( ( row ) => row.pass );

	} catch ( error ) {

		results.error = String( error?.stack ?? error );

	} finally {

		if ( socket?.readyState === WebSocket.OPEN ) socket.close();
		await callCasimirPipe( { method: 'shutdown' }, 3000 ).catch( () => null );
		if ( child?.exitCode === null ) child.kill();
		await Promise.race( [
			new Promise( ( resolve ) => child?.once( 'exit', resolve ) ?? resolve() ), sleep( 5000 ),
		] );
		await new Promise( ( resolve ) => server.close( resolve ) );
		results.remainingOwnedProcesses = ownedProcesses().length;
		results.completedAt = new Date().toISOString();
		fs.mkdirSync( path.dirname( reportFile ), { recursive: true } );
		fs.writeFileSync( reportFile, `${JSON.stringify( results, null, 2 )}\n` );
		console.log( JSON.stringify( { pass: results.pass, remainingOwnedProcesses: results.remainingOwnedProcesses, output: reportFile } ) );
		process.exitCode = results.pass && results.remainingOwnedProcesses === 0 ? 0 : 1;

	}

}
