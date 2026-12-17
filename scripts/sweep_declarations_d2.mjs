import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', 'packages');
const files = [];
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(target);
    else if (target.endsWith('.d.ts')) files.push(target);
  }
}
await walk(root);

const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
const parameter = (name) => {
  const fixed = {
    canvas: 'Canvas that receives the native device output.',
    backend: 'Native backend requested for shader compilation or execution.',
    asset: 'Resolved asset descriptor whose GPU resources are inspected.',
    assetUri: 'Authorized casimir-asset URI to read from hardware-backed storage.',
    camera: 'Camera supplying view and projection state.',
    commands: 'Encoded commands to submit on the selected device queue.',
    context: 'Canvas context selector used to create or replace the drawing context.',
    contextId: 'Context kind to create on the canvas.',
    direction: 'Normalized direction in world coordinates.',
    directions: 'Ordered direction vectors in world coordinates.',
    domElement: 'DOM element that receives pointer and wheel events.',
    eye: 'Camera position in world coordinates.',
    far: 'Far clipping-plane distance in world units.',
    near: 'Near clipping-plane distance in world units.',
    fov: 'Vertical field of view in radians.',
    initialValue: 'Initial completed timeline value for the new fence.',
    itemSize: 'Components copied into each vertex or buffer element.',
    m: '4x4 transformation matrix applied by this operation.',
    matrix: 'Transformation matrix applied by this operation.',
    object3d: 'Object whose transform is read or changed.',
    options: 'Native tuning and limit overrides applied to the call.',
    pixelRatio: 'Device-pixel ratio applied to the render target.',
    queue: 'Queue that performs the synchronization operation.',
    scene: 'Root scene graph to render.',
    texture: 'Native texture resource used by this operation.',
    workgroups: 'Compute thread-group counts along X, Y, and Z.',
    x: 'X coordinate or component in the operation coordinate system.',
    y: 'Y coordinate or component in the operation coordinate system.',
    z: 'Z coordinate or component in the operation coordinate system.',
    a: 'First vector or scalar operand.',
    b: 'Second vector or scalar operand.',
    c: 'Third vector or scalar operand.',
    d: 'Fourth homogeneous-coordinate component.',
    e: 'Fifth vector component.',
    f: 'Sixth vector component.',
    g: 'Seventh vector component.',
    h: 'Eighth vector component.',
    i: 'X coordinate of the first operand.',
    j: 'Y coordinate of the first operand.',
    k: 'Z coordinate of the first operand.',
    l: 'W coordinate of the first operand.',
    n: 'First operand vector or matrix.',
    o: 'Origin point of the ray or segment.',
    p: 'First operand vector or matrix.',
    q: 'Quaternion operand used by the calculation.',
    r: 'Radius or right bound of the source region.',
    s: 'Scale or source value consumed by the calculation.',
    t: 'Interpolation factor in the range zero to one.',
    u: 'Horizontal texture coordinate.',
    v: 'Target vector whose components are read or written.',
    w: 'Target vector or quaternion whose components are read or written.',
  };
  if (fixed[name]) return fixed[name];
  if (/Uri$|Url$|^url$/.test(name)) return `Address supplying the ${words(name)} resource.`;
  if (/Offset|ByteOffset/.test(name)) return `Byte offset for ${words(name)}.`;
  if (/Ids$/.test(name)) return `Identifiers selected for ${words(name)}.`;
  if (/Segments$/.test(name)) return `Subdivision count for ${words(name)}.`;
  return `${words(name).replace(/^./, (letter) => letter.toUpperCase())} accepted by this operation.`;
};

const property = (name) => {
  const fixed = {
    accelerationStructures: 'Top-level and bottom-level acceleration structures owned by the scene.',
    canvasColor: 'Reserved handle for the default canvas color target.',
    canvasDepth: 'Reserved handle for the default canvas depth target.',
    aoPass: 'Ambient-occlusion pass attached to the render stack.',
    asset: 'Loaded asset and its native resource state.',
    audioTrack: 'Audio stream mixed into the exported recording.',
    backend: 'Graphics backend selected for the native device.',
    blas: 'Bottom-level acceleration structure referenced by the renderer.',
    body: 'Physics body represented by this wrapper.',
    bodyA: 'First rigid body participating in the contact.',
    bodyB: 'Second rigid body participating in the contact.',
    bodyIds: 'Rigid-body identifiers selected for the query.',
    boneMatrices: 'Skinned bone matrices in column-major order.',
    callback: 'Function invoked when the operation completes.',
    center: 'Center point in local coordinates.',
    diagnostics: 'Structured diagnostics from the most recent operation.',
    direction: 'Normalized direction in the active coordinate system.',
    directions: 'Direction vectors sampled or returned by the operation.',
    emissive: 'Self-illumination color contributed without incoming light.',
    energy: 'Energy scale applied to the sampled light or effect.',
    features: 'Capabilities reported by the active graphics adapter.',
    geometry: 'Geometry buffers and primitive layout used for rasterization.',
    gpu: 'Native GPU resource associated with this object.',
    gpuBuffer: 'GPU buffer that stores this attribute or payload.',
    graph: 'Render graph that schedules the recorded passes.',
    gravity: 'Acceleration vector applied to dynamic bodies in meters per second squared.',
    handle: 'Opaque native handle used to identify the GPU resource.',
    hits: 'Ordered raycast intersections returned by the query.',
    image: 'Source image used as a texture.',
    inputPass: 'Pass whose output is consumed by this stage.',
    layers: 'Bit mask selecting the scene layers included in rendering.',
    matrixWorld: 'Object-to-world transform matrix.',
    matrixWorldInverse: 'World-to-object transform matrix.',
    meshlets: 'Meshlet descriptors and geometry ranges produced for rendering.',
    normal: 'Unit surface normal in the relevant coordinate space.',
    object: 'Scene object affected by this operation.',
    origin: 'Start point of the ray or coordinate frame.',
    origins: 'Start points of rays traced by the operation.',
    physicsWorld: 'Physics world that advances bodies and reports contacts.',
    point: 'Position in the coordinate system named by the property.',
    pointA: 'First endpoint of the segment.',
    pointB: 'Second endpoint of the segment.',
    projectionMatrix: 'Camera projection transform.',
    projectionMatrixInverse: 'Inverse camera projection transform.',
    quaternion: 'Unit rotation encoded as X, Y, Z, and W.',
    recorderStats: 'Counters reported by the hardware recorder.',
    reflection: 'Shader binding layout recovered through DXC reflection.',
    scene: 'Root scene graph rendered by this renderer.',
    shape: 'Collision shape geometry used by the body.',
    skeleton: 'Skeleton whose joints and inverse bind matrices drive skinning.',
    texture: 'Native texture resource displayed by this material.',
    times: 'Sample times used by the animation tracks.',
    triangleIndices: 'Vertex indices grouped in triples for each triangle.',
    triangles: 'Triangle topology produced or consumed by the mesh.',
    up: 'Up direction of the camera coordinate frame.',
    vendor: 'Vendor and adapter metadata reported by the GPU.',
    vertexData: 'Interleaved vertex bytes uploaded to the mesh buffer.',
    vertexIndices: 'Vertex indices defining the indexed primitive topology.',
    world: 'Physics world simulation state.',
  };
  if (fixed[name]) return fixed[name];
  if (/^needs[A-Z]/.test(name)) return `Whether the renderer requires the ${words(name.slice(5))} input.`;
  if (/^validate|^reject|^enforce/.test(name)) return `Whether ${words(name)} is enforced during evaluation.`;
  return `${words(name).replace(/^./, (letter) => letter.toUpperCase())} stored by this object.`;
};

const method = (name) => {
  const fixed = {
    acquire: 'Acquires a resource from the owning pool.',
    angleTo: 'Returns the angle in radians from this vector to the target.',
    attach: 'Attaches this stage to the render pipeline.',
    beginRenderPass: 'Opens a render pass and configures its attachments.',
    bindCanvas: 'Binds a canvas as the native composition target.',
    castRay: 'Traces a ray through the world and returns the nearest hit.',
    close: 'Releases resources and closes the stream or device scope.',
    compositeToCanvas: 'Blends a rendered texture into the canvas back buffer.',
    computeBoundingBox: 'Computes an axis-aligned box enclosing the geometry.',
    computeBoundingSphere: 'Computes a sphere enclosing the geometry.',
    computeVertexNormals: 'Recomputes smooth vertex normals from triangle adjacency.',
    connect: 'Connects this input to a downstream render stage.',
    disable: 'Disables this feature for subsequent frames.',
    disconnect: 'Disconnects this stage from its downstream consumers.',
    distanceToPoint: 'Returns the Euclidean distance from this object to a point.',
    dolly: 'Moves the camera along its viewing direction.',
    enable: 'Enables this feature for subsequent frames.',
    endRenderPass: 'Closes the active render pass.',
    ensure: 'Creates the required resource when it is not already present.',
    ensureTexture: 'Returns an existing texture or allocates and initializes one.',
    executeIndirect: 'Executes draw or mesh work described by GPU argument buffers.',
    finish: 'Closes command recording and returns the encoded byte stream.',
    identity: 'Resets this matrix or quaternion to its identity transform.',
    inspect: 'Returns a snapshot of the current resource or render state.',
    inspectRenderGraph: 'Returns pass execution order, flags, and dependencies.',
    invert: 'Replaces this matrix with its inverse when invertible.',
    lookAt: 'Orients the object so its forward axis points at a target.',
    open: 'Opens the stream and prepares its native resource for use.',
    pack: 'Packs reflected values into a GPU constant-buffer layout.',
    pan: 'Translates the camera in its local image plane.',
    pause: 'Pauses playback while retaining the current position.',
    play: 'Starts or resumes playback.',
    pumpFrame: 'Advances native canvas composition by one frame.',
    queueSignal: 'Enqueues a monotonic fence signal on a device queue.',
    queueWait: 'Makes a queue wait until a fence reaches the requested value.',
    render: 'Records and submits one rendered frame.',
    renderRange: 'Renders the selected range of objects or passes.',
    rotate: 'Rotates the object by the supplied angular amount.',
    scale: 'Scales the object along its local axes.',
    seek: 'Moves playback to the requested time or frame.',
    slerp: 'Interpolates this quaternion toward another by spherical linear interpolation.',
    start: 'Starts the activity or playback loop.',
    stop: 'Stops the activity and releases transient work.',
    test: 'Tests the condition and returns its boolean result.',
    timestampMarker: 'Inserts a named begin or end marker for GPU profiling.',
    toUint8Array: 'Serializes the current payload into an owned byte array.',
    toggle: 'Switches a boolean feature between its enabled and disabled states.',
    translate: 'Translates the object by a vector in its parent coordinate space.',
    transpose: 'Replaces this matrix with its transpose.',
    traverse: 'Visits this object and every descendant in depth-first order.',
    traverseVisible: 'Visits visible objects in this hierarchy in depth-first order.',
    union: 'Expands this volume to enclose the supplied volume or point.',
    upload: 'Copies the prepared payload into its native GPU resource.',
    waitForShader: 'Waits for asynchronous shader compilation and returns its diagnostic.',
    worldToLocal: 'Transforms a world-space vector into this object coordinate space.',
  };
  if (fixed[name]) return fixed[name];
  const readable = words(name).replace(/^./, (letter) => letter.toUpperCase());
  return `${readable} using the native resources bound to the owning object.`;
};

for (const file of files) {
  let text = await readFile(file, 'utf8');
  text = text.replace(/Value (?:supplied|passed) (?:for|as) `([^`]+)`\./g, (_, name) => parameter(name));
  text = text.replace(/Current value of `([^`]+)`\./g, (_, name) => property(name));
  text = text.replace(/Performs the operation declared by this signature\./g, (match, offset, source) => {
    const tail = source.slice(offset);
    const signature = tail.match(/\n\s*\*\/\s*\n\s*(?:(?:readonly|static)\s+)*([A-Za-z_$][\w$]*)\s*[<(?:]/);
    return method(signature?.[1] ?? 'operation');
  });
  text = text.replace(/Creates an instance configured by the supplied values\./g, 'Creates the native wrapper and prepares its resource bindings.');
  text = text.replace(/Record carrying the values associated with this declaration\./g, 'Structured native record returned or accepted by this facade.');
  text = text.replace(/Configuration values for this operation\./g, 'Options controlling this operation.');
  text = text.replace(/Options controlling this operation\./g, 'Native tuning and limit overrides applied to the call.');
  text = text.replace(/ accepted by this operation\./g, ' supplied to the call.');
  text = text.replace(/Current boolean state of `([^`]+)`\./g, (_, name) => property(name));
  text = text.replace(/ supplied to the call\./g, ' used by this call.');
  text = text.replace(/Returns the numeric result in the unit documented by the member\./g, 'Returns the scalar quantity computed by this call.');
  text = text.replace(/Reports whether the condition or operation succeeded\./g, 'Returns true when the native operation accepts the request.');
  text = text.replace(/Returns the ([a-z][a-z ]+) represented by this NativeGpuDevice\./g, (_, noun) => `Returns ${noun} for this device.`);
  text = text.replace(/ represented by this NativeGpuDevice/g, ' for this device');
  await writeFile(file, text, 'utf8');
}
process.stdout.write(`Updated declaration documentation in ${files.length} files.\n`);
