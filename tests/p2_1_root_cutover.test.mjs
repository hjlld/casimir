import test from 'node:test';
import assert from 'node:assert/strict';
import * as three from '@casimir-gpu/three';
import { EventDispatcher } from '../packages/three/src/events.mjs';
import { BufferGeometry as ShimGeometry } from '../packages/three/src/geometry.mjs';
import { MeshStandardMaterial as ShimMaterial } from '../packages/three/src/materials.mjs';
import { Object3D as ShimObject } from '../packages/three/src/scene.mjs';
import { OBJLoader } from '../packages/three/addons/loaders/OBJLoader.mjs';
import { TransformControls } from '../packages/three/addons/controls/TransformControls.mjs';
import { NativeRenderer } from '../packages/three/src/renderer/NativeRenderer.mjs';

test( 'root and compatibility shims share the r187 class identities', () => {

	assert.equal( ShimObject, three.Object3D );
	assert.equal( ShimGeometry, three.BufferGeometry );
	assert.equal( ShimMaterial, three.MeshStandardMaterial );
	assert.equal( EventDispatcher, three.EventDispatcher );
	const mesh = new three.Mesh();
	assert.equal( mesh instanceof three.Object3D, true );
	assert.equal( mesh instanceof ShimObject, true );
	assert.equal( new three.Scene() instanceof three.Object3D, true );
	assert.equal( typeof OBJLoader, 'function' ); assert.equal( typeof TransformControls, 'function' );
	assert.equal( typeof NativeRenderer, 'function' );

} );

test( 'OBJLoader produces objects from the unified root class graph', () => {

	const group = new OBJLoader().parse( 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n' );
	const mesh = group.children[ 0 ];
	assert.ok( mesh instanceof three.Mesh ); assert.ok( mesh instanceof three.Object3D );
	assert.ok( mesh.geometry instanceof three.BufferGeometry );
	assert.ok( mesh.material instanceof three.MeshPhongMaterial );

} );
