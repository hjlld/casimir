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
const reportFile = path.join( CORE, 'captures', 'TASK_SDK_DOCS_D4_HARDWARE.json' );
const sleep = ( milliseconds ) => new Promise( ( resolve ) => setTimeout( resolve, milliseconds ) );
const requested = [ 'three_02_', 'three_07_', 'three_10_', ...[ ...Array( 10 ).keys() ].map( ( index ) => `rt_${String( index + 1 ).padStart( 2, '0' )}_` ) ];
const only = process.env.CASIMIR_D4_ONLY ?? '';
const selected = requested.filter( ( prefix ) => ! only || prefix === only );
const abFiles = new Set( [ 'rt_01_', 'rt_02_', 'rt_03_', 'rt_04_', 'rt_05_', 'rt_08_', 'rt_09_', 'rt_10_' ] );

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
	if ( row.file.startsWith( 'three_02_' ) ) return metrics.bindlessTextureBound === true;
	if ( row.file.startsWith( 'three_07_' ) ) return metrics.directStorageBackend === 'directstorage-dma';
	if ( row.file.startsWith( 'three_10_' ) ) return metrics.videoDecodeSupported === true;
	if ( row.file.startsWith( 'rt_01_' ) ) return metrics.shadowEnabled === true && metrics.gBufferActive === true &&
		metrics.shadowHandle > 0 && metrics.denoisedHandle > 0;
	if ( row.file.startsWith( 'rt_02_' ) ) return metrics.reflectionHandle > 0 && metrics.reflectionExecuted === true && metrics.activeBlasCount > 0;
	if ( row.file.startsWith( 'rt_03_' ) ) return metrics.aoHandle > 0 && metrics.aoSampleCount > 0 && metrics.aoExecuted === true;
	if ( row.file.startsWith( 'rt_04_' ) ) return metrics.lightCount === 128 && metrics.diHandle > 0 &&
		metrics.reservoirReady === true && metrics.diExecuted === true;
	if ( row.file.startsWith( 'rt_05_' ) ) return metrics.giHandle > 0 && metrics.maxDistance === 10 && metrics.giExecuted === true;
	if ( row.file.startsWith( 'rt_06_' ) ) return metrics.sampleCount >= 6 && metrics.maxBounces === 4 &&
		metrics.pathExecuted === true && ( metrics.dlssRrSupported
		? metrics.dlssRrEvaluated === true : metrics.dlssRrEvaluated === false );
	if ( row.file.startsWith( 'rt_07_' ) ) return metrics.upscalerEvaluated === true &&
		metrics.renderSize[ 0 ] < metrics.displaySize[ 0 ];
	if ( row.file.startsWith( ' rt' ) ) return false;
	if ( row.file.startsWith( 'rt_08_' ) ) return metrics.toneMode === 'agx' && metrics.bloomEnabled === true &&
		metrics.hdrPassesExecuted === 3 && Number.isFinite( metrics.liveExposure );
	if ( row.file.startsWith( 'rt_09_' ) ) return metrics.gBufferActive === true && metrics.dofExecuted === true && metrics.motionBlurExecuted === true;
	if ( row.file.startsWith( 'rt_10_' ) ) return metrics.aaMode === 'taa' && metrics.customPostEnabled === true &&
		metrics.executedPasses.includes( 'TemporalAA' ) && metrics.executedPasses.includes( 'OpticalGrade' );
	return row.ab?.meanAbsDiff > 0.005;

}

if ( process.env.CASIMIR_D4_CHILD !== '1' && ! only ) {

	const samples = [];
	for ( const prefix of selected ) {

		const fileName = fs.readdirSync( path.join( SDK, 'examples' ) ).find( ( name ) => name.startsWith( prefix ) );
		const run = spawnSync( process.execPath, [ fileURLToPath( import.meta.url ) ], {
			cwd: SDK, encoding: 'utf8', windowsHide: true, timeout: 160000,
			env: { ...process.env, CASIMIR_D4_CHILD: '1', CASIMIR_D4_ONLY: prefix },
		} );
		const childReport = fs.existsSync( reportFile ) ? JSON.parse( fs.readFileSync( reportFile, 'utf8' ) ).samples?.[ 0 ] : null;
		const row = childReport ?? { file: fileName, pass: false, error: `child exited ${run.status}: ${run.stderr}` };
		samples.push( row );
		console.log( JSON.stringify( { file: row.file, pass: row.pass, luminance: row.frame?.meanLuminance ?? null,
			effectDiff: row.ab?.meanAbsDiff ?? null, error: row.error ?? null } ) );

	}
	const polish = samples.filter( ( row ) => row.file.startsWith( 'three_' ) );
	const ray = samples.filter( ( row ) => row.file.startsWith( 'rt_' ) );
	const result = {
		startedAt: new Date().toISOString(), freshBrowserPerPage: true, polish, rt: ray,
		samples, pass: polish.length === 3 && polish.every( ( row ) => row.pass ) &&
			ray.length === 10 && ray.every( ( row ) => row.pass ),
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
		const offset = data.readUInt32LE( 10 ), width = Math.abs( data.readInt32LE( 18 ) );
		const signedHeight = data.readInt32LE( 22 ), height = Math.abs( signedHeight );
		const bytes = data.readUInt16LE( 28 ) / 8, stride = Math.ceil( width * bytes / 4 ) * 4;
		const pixels = new Float32Array( width * height * 3 );
		let luminance = 0, nonBlack = 0, cursor = 0;
		for ( let y = 0; y < height; y ++ ) for ( let x = 0; x < width; x ++ ) {

			const row = signedHeight > 0 ? height - 1 - y : y;
			const pointer = offset + row * stride + x * bytes;
			const red = data[ pointer + 2 ] / 255, green = data[ pointer + 1 ] / 255, blue = data[ pointer ] / 255;
			const value = red * 0.2126 + green * 0.7152 + blue * 0.0722;
			pixels[ cursor ++ ] = red; pixels[ cursor ++ ] = green; pixels[ cursor ++ ] = blue;
			luminance += value;
			if ( value > 0.01 ) nonBlack ++;

		}
		return { width, height, pixels, meanLuminance: luminance / ( width * height ),
			nonBlackRatio: nonBlack / ( width * height ), nanCount: 0 };

	}

	function meanAbsDiff( left, right ) {

		if ( left.width !== right.width || left.height !== right.height ) return 0;
		let total = 0;
		for ( let index = 0; index < left.pixels.length; index ++ ) total += Math.abs( left.pixels[ index ] - right.pixels[ index ] );
		return total / left.pixels.length;

	}

	const server = http.createServer( ( request, response ) => {

		const pathname = decodeURIComponent( new URL( request.url, 'http://local' ).pathname );
		const relative = pathname.startsWith( '/open_sdk/' ) ? pathname.slice( '/open_sdk'.length ) : pathname;
		const file = path.resolve( SDK, `.${relative}` );
		if ( ! file.startsWith( SDK ) || ! fs.existsSync( file ) || fs.statSync( file ).isDirectory() ) {

			response.writeHead( 404 ); response.end(); return;

		}
		const extension = path.extname( file );
		const type = extension === '.html' ? 'text/html; charset=utf-8' : extension === '.mjs'
			? 'text/javascript; charset=utf-8' : 'application/octet-stream';
		response.writeHead( 200, { 'content-type': type, 'cache-control': 'no-store' } );
		fs.createReadStream( file ).pipe( response );

	} );
	await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
	const origin = `http://127.0.0.1:${server.address().port}`;
	const file = fs.readdirSync( path.join( SDK, 'examples' ) ).find( ( name ) => name.startsWith( only ) );
	let child, socket, serial = 0;
	const pending = new Map(), consoleErrors = [];
	const send = ( method, params = {} ) => new Promise( ( resolve, reject ) => {

		const id = ++ serial; pending.set( id, { resolve, reject } );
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

				const item = pending.get( message.id ); pending.delete( message.id );
				if ( item ) message.error ? item.reject( new Error( message.error.message ) ) : item.resolve( message.result );

			} else if ( message.method === 'Runtime.exceptionThrown' ) {

				consoleErrors.push( message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text );

			}

		} );
		await send( 'Runtime.enable' ); await send( 'Page.enable' );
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
			if ( ! added?.ok || ! sweepGrant?.ok || ! pageGrant?.ok ) throw new Error( `Unable to authorize ${mount.id}` );

		}
		const row = { file };
		const query = process.env.CASIMIR_D4_QUERY ? `?${process.env.CASIMIR_D4_QUERY}` : '';
		await send( 'Page.navigate', { url: `${origin}/open_sdk/examples/${file}${query}` } );
		await sleep( 650 );
		await waitFor( () => evaluate( `(() => {
			const state = globalThis.__casimirExample;
			return location.pathname.endsWith( '/${file}' ) && state?.ready === true && state.frames >= 8 && state.errorSeq === 0;
		})()` ), Number( process.env.CASIMIR_D4_TIMEOUT_MS ?? 50000 ), file );
		row.state = await evaluate( 'structuredClone(globalThis.__casimirExample)' );
		const dump = await callCasimirPipe( { method: 'dump_frame' }, 20000 );
		if ( ! dump.ok ) throw new Error( JSON.stringify( dump ) );
		const onFile = `${String( dump.prefix ).replaceAll( '\\\\', '\\' )}_out.bmp`;
		await waitFor( () => fs.existsSync( onFile ) && fs.statSync( onFile ).size > 54, 10000, `${file} on dump` );
		const onPixels = readBmp( onFile );
		row.frame = { width: onPixels.width, height: onPixels.height, meanLuminance: onPixels.meanLuminance,
			nonBlackRatio: onPixels.nonBlackRatio, nanCount: onPixels.nanCount };
		const prefix = only.slice( 0, 6 );
		if ( abFiles.has( prefix ) ) {

			const before = await evaluate( 'structuredClone(globalThis.__casimirExample.frames)' );
			const hasToggle = await evaluate( 'typeof globalThis.__setTutorialEffect === "function"' );
			if ( ! hasToggle ) throw new Error( 'Missing __setTutorialEffect(boolean)' );
			await evaluate( 'globalThis.__setTutorialEffect( false )' );
			await waitFor( () => evaluate( `globalThis.__casimirExample.frames >= ${before + 4} && !globalThis.__casimirExample.errorSeq` ), 10000, `${file} off frames` );
			const offDump = await callCasimirPipe( { method: 'dump_frame' }, 20000 );
			if ( ! offDump.ok ) throw new Error( JSON.stringify( offDump ) );
			const offFile = `${String( offDump.prefix ).replaceAll( '\\\\', '\\' )}_out.bmp`;
			await waitFor( () => fs.existsSync( offFile ) && fs.statSync( offFile ).size > 54, 10000, `${file} off dump` );
			const offPixels = readBmp( offFile );
			row.ab = { meanAbsDiff: meanAbsDiff( onPixels, offPixels ),
				offMeanLuminance: offPixels.meanLuminance, offNonBlackRatio: offPixels.nonBlackRatio };
			row.state.afterOff = await evaluate( 'structuredClone(globalThis.__casimirExample)' );

		}
		row.mechanismPass = mechanismPass( row );
		row.pass = row.state.errorSeq === 0 && row.frame.nanCount === 0 && row.frame.meanLuminance > 0.03 &&
			row.frame.nonBlackRatio > 0.08 && row.mechanismPass && consoleErrors.length === 0 &&
			( ! row.ab || row.ab.meanAbsDiff > 0.005 );
		row.consoleErrors = [ ...consoleErrors ];
		results.samples.push( row );
		results.pass = row.pass;
		console.log( JSON.stringify( { file, pass: row.pass, luminance: row.frame.meanLuminance,
			effectDiff: row.ab?.meanAbsDiff ?? null, error: null } ) );

	} catch ( error ) {

		results.error = String( error?.stack ?? error );
		const debug = await evaluate( `({ state: globalThis.__casimirExample ?? null,
			status: document.getElementById( 'status' )?.textContent ?? '' })` ).catch( () => null );
		results.samples.push( { file, pass: false, error: String( error?.message ?? error ), debug, consoleErrors: [ ...consoleErrors ] } );

	} finally {

		if ( socket?.readyState === WebSocket.OPEN ) socket.close();
		await callCasimirPipe( { method: 'shutdown' }, 3000 ).catch( () => null );
		if ( child?.exitCode === null ) child.kill();
		await Promise.race( [ new Promise( ( resolve ) => child?.once( 'exit', resolve ) ?? resolve() ), sleep( 5000 ) ] );
		await new Promise( ( resolve ) => server.close( resolve ) );
		results.remainingOwnedProcesses = ownedProcesses().length;
		results.completedAt = new Date().toISOString();
		fs.mkdirSync( path.dirname( reportFile ), { recursive: true } );
		fs.writeFileSync( reportFile, `${JSON.stringify( results, null, 2 )}\n` );
		process.exitCode = results.pass && results.remainingOwnedProcesses === 0 ? 0 : 1;

	}

}
