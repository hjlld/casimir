import assert from 'node:assert/strict';
import test from 'node:test';
import { npmVersionFromArgs } from '../scripts/bump_version.mjs';

test( 'P4.1 release date tags map deterministically to npm SemVer', () => {

	assert.equal( npmVersionFromArgs( [ '0.20261219.0' ] ), '0.20261219.0' );
	assert.equal( npmVersionFromArgs( [ '--from-date-tag', 'v20261219' ] ), '0.20261219.0' );
	assert.equal( npmVersionFromArgs( [ '--from-date-tag', 'v20261219.3' ] ), '0.20261219.3' );
	assert.throws( () => npmVersionFromArgs( [ '--from-date-tag', 'v20260230' ] ), /valid calendar date/ );
	assert.throws( () => npmVersionFromArgs( [ '--from-date-tag', '20261219' ] ), /Invalid date tag/ );

} );
