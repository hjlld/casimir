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
const OUTPUT = path.join( CORE, 'captures', 'TASK_P2_2B_HARDWARE.json' );
const FILES = [ 'three_13_tsl_procedural_node_materials.html', 'three_11_controls_helpers_and_curves.html',
	'three_01_pbr_material_gallery.html' ];
const sleep = ( milliseconds ) => new Promise( ( resolve ) => setTimeout( resolve, milliseconds ) );

function owned() {

	const root = RELEASE.toLowerCase().replaceAll( "'", "''" );
	const script = `$p=Get-CimInstance Win32_Process|Where-Object{$_.ExecutablePath -and ` +
		`$_.ExecutablePath.StartsWith('${root}',[StringComparison]::OrdinalIgnoreCase)}|` +
		'Select-Object -ExpandProperty ProcessId|ConvertTo-Json -Compress';
	const result = spawnSync( 'pwsh', [ '-NoProfile', '-Command', script ], { encoding: 'utf8', windowsHide: true } );
	if ( ! result.stdout.trim() ) return [];
	const value = JSON.parse( result.stdout ); return Array.isArray( value ) ? value.map( Number ) : [ Number( value ) ];

}

function stopOwned() {

	for ( const processId of owned() ) spawnSync( 'pwsh', [ '-NoProfile', '-Command',
		`Stop-Process -Id ${processId} -Force -ErrorAction SilentlyContinue` ], { windowsHide: true, stdio: 'ignore' } );

}

async function waitFor( check, timeout, label ) {

	const deadline = Date.now() + timeout;
	let last = null;
	while ( Date.now() < deadline ) {

		try {

			const value = await check(); if ( value ) return value;

		} catch ( error ) {

			last = error;

		}
		await sleep( 100 );

	}
	throw new Error( `${label} timed out${last ? `: ${last.message}` : ''}` );

}

function readBmp( file ) {

	const data = fs.readFileSync( file ), offset = data.readUInt32LE( 10 );
	const width = Math.abs( data.readInt32LE( 18 ) ), height = Math.abs( data.readInt32LE( 22 ) );
	const bytes = data.readUInt16LE( 28 ) / 8, stride = Math.ceil( width * bytes / 4 ) * 4;
	let luminance = 0, nonBlack = 0;
	for ( let y = 0; y < height; y ++ ) for ( let x = 0; x < width; x ++ ) {

		const pointer = offset + y * stride + x * bytes;
		const value = ( data[ pointer + 2 ] * 0.2126 + data[ pointer + 1 ] * 0.7152 + data[ pointer ] * 0.0722 ) / 255;
		luminance += value; if ( value > 0.01 ) nonBlack ++;

	}
	return { width, height, meanLuminance: luminance / ( width * height ), nonBlackRatio: nonBlack / ( width * height ) };

}

const server = http.createServer( ( request, response ) => {

	const file = path.resolve( SDK, `.${decodeURIComponent( new URL( request.url, 'http://local' ).pathname )}` );
	if ( ! file.startsWith( SDK ) || ! fs.existsSync( file ) || fs.statSync( file ).isDirectory() ) {

		response.writeHead( 404 ); response.end(); return;

	}
	const type = file.endsWith( '.html' ) ? 'text/html; charset=utf-8' : file.endsWith( '.mjs' )
		? 'text/javascript; charset=utf-8' : 'application/octet-stream';
	response.writeHead( 200, { 'content-type': type, 'cache-control': 'no-store' } );
	fs.createReadStream( file ).pipe( response );

} );
await new Promise( ( resolve ) => server.listen( 0, '127.0.0.1', resolve ) );
const origin = `http://127.0.0.1:${server.address().port}`;
const results = { startedAt: new Date().toISOString(), plainHttp: true, mountsUsed: [], freshProcessPerPage: true, samples: [] };
try {

	for ( const [ index, file ] of FILES.entries() ) {

		if ( owned().length ) throw new Error( 'Owned Casimir process existed before fresh page launch' );
		const port = 19910 + index, row = { file };
		const child = spawn( EXE, [ `--url=${origin}/examples/${file}`, `--remote-debugging-port=${port}`, '--window-size=1024,700',
			'--disable-background-timer-throttling', '--disable-renderer-backgrounding' ], {
			cwd: CORE, windowsHide: true, stdio: 'ignore',
		} );
		let socket;
		try {

			const target = await waitFor( async () => {

				const list = await ( await fetch( `http://127.0.0.1:${port}/json/list` ) ).json();
				return list.find( ( entry ) => entry.type === 'page' && entry.url.startsWith( origin ) );

			}, 30000, `${file} CDP target` );
			socket = new WebSocket( target.webSocketDebuggerUrl );
			await new Promise( ( resolve, reject ) => {

				socket.addEventListener( 'open', resolve, { once: true } );
				socket.addEventListener( 'error', reject, { once: true } );

			} );
			let serial = 0; const pending = new Map(), consoleErrors = [];
			socket.addEventListener( 'message', ( event ) => {

				const message = JSON.parse( String( event.data ) ), item = pending.get( message.id );
				if ( item ) {

					pending.delete( message.id ); message.error ? item.reject( new Error( message.error.message ) ) : item.resolve( message.result );

				} else if ( message.method === 'Runtime.exceptionThrown' ) {

					consoleErrors.push( message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text );

				}

			} );
			const send = ( method, params = {} ) => new Promise( ( resolve, reject ) => {

				const id = ++ serial; pending.set( id, { resolve, reject } ); socket.send( JSON.stringify( { id, method, params } ) );

			} );
			await send( 'Runtime.enable' );
			const evaluate = async ( expression ) => {

				const answer = await send( 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true } );
				if ( answer.exceptionDetails ) throw new Error( answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text );
				return answer.result.value;

			};
			await waitFor( () => evaluate( `(() => { const s=globalThis.__casimirExample;
				return s?.ready === true && s.frames >= 12 && s.errorSeq === 0; })()` ), 60000, `${file} ready` );
			row.state = await evaluate( 'JSON.parse(JSON.stringify(globalThis.__casimirExample))' );
			row.consoleErrors = consoleErrors;
			const dump = await callCasimirPipe( { method: 'dump_frame' }, 20000 );
			if ( ! dump.ok ) throw new Error( JSON.stringify( dump ) );
			const bmp = `${String( dump.prefix ).replaceAll( '\\\\', '\\' )}_out.bmp`;
			await waitFor( () => fs.existsSync( bmp ) && fs.statSync( bmp ).size > 54, 10000, `${file} numeric frame` );
			row.frame = readBmp( bmp );
			row.pass = row.state.ready && row.state.errorSeq === 0 && row.state.frames >= 12 &&
				row.frame.nonBlackRatio > 0.08 && row.frame.meanLuminance > 0.03 && consoleErrors.length === 0;
			if ( file.startsWith( 'three_13_' ) ) row.pass &&= row.state.computeReadbackNonZero === true &&
				row.state.firstParticleRadius > 2 && row.state.computeDispatches >= 12 && row.state.recompilations === 0;

		} catch ( error ) {

			row.error = String( error?.stack ?? error ); row.pass = false;

		} finally {

			try {

				if ( socket?.readyState === WebSocket.OPEN ) socket.close();

			} catch {

				// The debug socket may already be closed with the browser process.
			}
			await callCasimirPipe( { method: 'shutdown' }, 3000 ).catch( () => null );
			child.kill();
			try {

				await waitFor( () => child.exitCode !== null && owned().length === 0, 5000, `${file} cleanup` );

			} catch {

				stopOwned(); await waitFor( () => owned().length === 0, 5000, `${file} forced cleanup` );

			}

		}
		results.samples.push( row );

	}

} finally {

	stopOwned();
	results.remainingOwnedProcesses = owned().length; results.pass = results.samples.length === FILES.length &&
		results.samples.every( ( sample ) => sample.pass ); results.completedAt = new Date().toISOString();
	await new Promise( ( resolve ) => server.close( resolve ) );
	fs.writeFileSync( OUTPUT, `${JSON.stringify( results, null, 2 )}\n` );

}
console.log( JSON.stringify( { pass: results.pass, samples: results.samples.length, remainingOwnedProcesses: results.remainingOwnedProcesses } ) );
process.exitCode = results.pass && results.remainingOwnedProcesses === 0 ? 0 : 1;
