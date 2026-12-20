import assert from 'node:assert/strict';
import { assertNoOwnedProcesses, runPage } from './lib/s5_e2e_runner.mjs';

const results = {};
let port = 19740;

async function run( name, query = `case=${name}`, key = name ) {

	const run = await runPage( { page: 'e2e_p4_radiometric_page.mjs', query, port: port ++ } );
	assert.equal( run.result.pass, true, `${name}: ${JSON.stringify( run.result )}` );
	assert.equal( run.result.result.error.seq, 0, `${name} raised a native GPU error` );
	results[ key ] = run.result.result;

}

try {

	await run( 'A' );
	await run( 'B' );
	await run( 'C' );
	await run( 'D' );
	await run( 'E' );
	await run( 'E', 'case=E&backend=fsr', 'E-FSR3' );
	await run( 'E', 'case=E&backend=dlss', 'E-DLSS' );
	await run( 'F' );
	await run( 'G' );
	await run( 'I', 'case=I', 'zero-readback-mipmaps' );
	await run( 'J', 'case=J', 'ibl-trilinear' );
	await run( 'K', 'case=K', 'jitter-free-motion' );
	await run( 'L', 'case=L', 'negative-motion-vectors' );
	await run( 'M', 'case=M', 'atrous-hdr-composite' );
	await run( 'N', 'case=N', 'exact-normal-roughness' );
	await run( 'O', 'case=O', 'hardware-mip-lod-selection' );
	assertNoOwnedProcesses();
	console.log( JSON.stringify( { pass: true, cases: results }, null, 2 ) );

} catch ( error ) {

	console.error( JSON.stringify( { pass: false, completed: results, error: String( error?.stack || error ) }, null, 2 ) );
	process.exitCode = 1;

} finally {

	try {
		assertNoOwnedProcesses();
	} catch ( error ) {
		console.error( String( error?.stack || error ) );
		process.exitCode = 1;
	}

}
