const CUSTOM_NODE_FIELDS = Object.freeze([
  'colorNode',
  'normalNode',
  'emissiveNode',
  'roughnessNode',
  'metalnessNode',
  'opacityNode',
  'alphaTestNode',
  'outputNode',
  'fragmentNode',
  'vertexNode',
  'backdropNode',
  'backdropAlphaNode',
]);

const EULER_ORDERS = new Set([
  'XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX',
]);

let registeredNodeBuilder = null;
let registeredSourceRenderer = null;
let registeredBuilderFactory = null;
let loweredMaterialCache = new WeakMap();

const _rotAcc = new Float32Array(16);
const _rotTmp = new Float32Array(16);
const _rotAxis = new Float32Array(16);

export function registerTslNodeBuilder(NodeBuilder, sourceRenderer = null) {
  let changed = false;
  if (typeof NodeBuilder === 'function' &&
      registeredNodeBuilder !== NodeBuilder) {
    registeredNodeBuilder = NodeBuilder;
    changed = true;
  }
  if (typeof sourceRenderer?.backend?.createNodeBuilder === 'function' &&
      registeredSourceRenderer !== sourceRenderer) {
    registeredSourceRenderer = sourceRenderer;
    registeredBuilderFactory = () =>
      sourceRenderer.backend.createNodeBuilder(null, sourceRenderer);
    changed = true;
  }
  if (changed) {
    loweredMaterialCache = new WeakMap();
  }
}

function nodeName(node) {
  if (node?.isShaderCallNodeInternal === true) return 'ShaderCallNodeInternal';
  if (node?.isSubBuildNode === true) return 'SubBuildNode';
  return String(node?.constructor?.type || node?.constructor?.name || '');
}

function attributeName(node) {
  return String(
    node?._attributeName || node?.attributeName || node?.name || '',
  ).toLowerCase();
}

function isLocalPositionRef(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 5) return false;
  const type = nodeName(node);
  if (type === 'AttributeNode') {
    return attributeName(node) === 'position';
  }
  if (type === 'VarNode' || type === 'VaryingNode' ||
      type === 'SubBuild' || type === 'SubBuildNode') {
    const name = String(node.name || '').toLowerCase();
    if (name === 'positionlocal' || name === 'positiongeometry') return true;
    return isLocalPositionRef(node.node, depth + 1);
  }
  return false;
}

function isLocalNormalRef(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 5) return false;
  const type = nodeName(node);
  if (type === 'AttributeNode') {
    return attributeName(node) === 'normal';
  }
  if (type === 'VarNode' || type === 'VaryingNode' ||
      type === 'SubBuild' || type === 'SubBuildNode') {
    const name = String(node.name || '').toLowerCase();
    if (name === 'normallocal' || name === 'normalgeometry') return true;
    return isLocalNormalRef(node.node, depth + 1);
  }
  return false;
}

function parseScalarExpr(node, state, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 10) return null;
  const type = nodeName(node);
  if (type === 'ConstNode') {
    if (typeof node.value === 'number' && Number.isFinite(node.value)) {
      return { kind: 'const', value: node.value };
    }
    return null;
  }
  if (type === 'UniformNode') {
    if (typeof node.value === 'number' && Number.isFinite(node.value)) {
      state.uniforms.add(node);
      return { kind: 'uniform', node };
    }
    return null;
  }
  if (type === 'IndexNode') {
    if (String(node.scope || '').toLowerCase() === 'instance') {
      state.hasPerInstanceTerm = true;
      return { kind: 'instanceIndex' };
    }
    return null;
  }
  if (type === 'ConvertNode' || type === 'VarNode' ||
      type === 'VaryingNode' || type === 'SubBuild' ||
      type === 'SubBuildNode') {
    return parseScalarExpr(node.node, state, depth + 1);
  }
  if (type === 'OperatorNode') {
    const op = String(node.op || '');
    if (op !== '+' && op !== '-' && op !== '*') return null;
    const a = parseScalarExpr(node.aNode, state, depth + 1);
    const b = parseScalarExpr(node.bNode, state, depth + 1);
    if (!a || !b) return null;
    return { kind: 'op', op, a, b };
  }
  return null;
}

function evalScalarExpr(expr, instanceIndex) {
  if (!expr) return 0;
  switch (expr.kind) {
    case 'const':
      return expr.value;
    case 'uniform':
      return Number(expr.node?.value) || 0;
    case 'instanceIndex':
      return instanceIndex;
    case 'op': {
      const a = evalScalarExpr(expr.a, instanceIndex);
      const b = evalScalarExpr(expr.b, instanceIndex);
      if (expr.op === '+') return a + b;
      if (expr.op === '-') return a - b;
      return a * b;
    }
    default:
      return 0;
  }
}

function parseRotationVector(rotNode) {
  if (!rotNode || typeof rotNode !== 'object') return null;
  if (rotNode.isUniformNode && rotNode.value &&
      ['x', 'y', 'z'].every((axis) =>
        typeof rotNode.value[axis] === 'number' &&
        Number.isFinite(rotNode.value[axis]))) {
    return {
      kind: 'uniformVec3',
      uniformNode: rotNode,
      hasPerInstanceTerm: false,
      uniforms: [rotNode],
    };
  }
  if (nodeName(rotNode) === 'JoinNode' &&
      Array.isArray(rotNode.nodes) &&
      rotNode.nodes.length === 3) {
    const state = { hasPerInstanceTerm: false, uniforms: new Set() };
    const x = parseScalarExpr(rotNode.nodes[0], state);
    const y = parseScalarExpr(rotNode.nodes[1], state);
    const z = parseScalarExpr(rotNode.nodes[2], state);
    if (!x || !y || !z) return null;
    return {
      kind: 'exprVec3',
      x,
      y,
      z,
      hasPerInstanceTerm: state.hasPerInstanceTerm,
      uniforms: [...state.uniforms],
    };
  }
  return null;
}

function extractPositionRotationOutput(outputNode) {
  if (!outputNode || typeof outputNode !== 'object') return null;
  if (nodeName(outputNode) === 'RotateNode' &&
      isLocalPositionRef(outputNode.positionNode)) {
    return outputNode;
  }
  if (nodeName(outputNode) === 'OperatorNode' && outputNode.op === '+') {
    const checkDelta = (base, delta) => {
      if (!isLocalPositionRef(base)) return null;
      if (nodeName(delta) !== 'OperatorNode' || delta.op !== '-') return null;
      if (nodeName(delta.aNode) !== 'RotateNode') return null;
      if (!isLocalPositionRef(delta.aNode.positionNode)) return null;
      if (!isLocalPositionRef(delta.bNode)) return null;
      return delta.aNode;
    };
    return checkDelta(outputNode.aNode, outputNode.bNode) ||
      checkDelta(outputNode.bNode, outputNode.aNode);
  }
  return null;
}

export function extractUniformLocalEulerRotation(
  material,
  options = {},
) {
  if (!material || material.positionNode == null) return null;
  if (CUSTOM_NODE_FIELDS.some((name) => material[name] != null)) {
    return null;
  }
  const NodeBuilder = options.NodeBuilder ||
    (typeof globalThis !== 'undefined'
      ? globalThis.THREE?.NodeBuilder
      : null) ||
    registeredNodeBuilder;
  const createBuilder = typeof options.createBuilder === 'function'
    ? options.createBuilder
    : typeof NodeBuilder === 'function'
    ? () => new NodeBuilder(null, null, null)
    : registeredBuilderFactory;

  let outputNode = material.positionNode;
  let stackNodes = [];
  if (outputNode?.isShaderCallNodeInternal === true) {
    if (typeof createBuilder !== 'function') return null;
    try {
      const builder = createBuilder();
      if (!builder) return null;
      if (typeof outputNode.setupOutput === 'function') {
        const stack = outputNode.setupOutput(builder);
        stackNodes = Array.isArray(stack?.nodes) ? stack.nodes : [];
        outputNode = stack?.outputNode ?? null;
      } else if (typeof builder.addStack === 'function' &&
                 typeof outputNode.shaderNode?.jsFunc === 'function') {
        builder.addStack();
        try {
          outputNode = outputNode.shaderNode.jsFunc(builder);
          stackNodes = Array.isArray(builder.stack?.nodes)
            ? [...builder.stack.nodes]
            : [];
        } finally {
          builder.removeStack?.();
        }
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }

  const posRotate = extractPositionRotationOutput(outputNode);
  if (!posRotate) return null;
  const order = String(posRotate._order || 'XYZ').toUpperCase();
  if (!EULER_ORDERS.has(order)) return null;

  const parsedRotation = parseRotationVector(posRotate.rotationNode);
  if (!parsedRotation) return null;

  for (const statement of stackNodes) {
    const type = nodeName(statement);
    if (type === 'OperatorNode') continue;
    if (type === 'AssignNode') {
      if (!isLocalNormalRef(statement.targetNode)) return null;
      const src = statement.sourceNode;
      if (nodeName(src) !== 'RotateNode') return null;
      if (!isLocalNormalRef(src.positionNode)) return null;
      if (src.rotationNode !== posRotate.rotationNode) return null;
      if (String(src._order || 'XYZ').toUpperCase() !== order) return null;
      continue;
    }
    return null;
  }

  return {
    ...parsedRotation,
    order,
  };
}

export function uniformLocalEulerRotation(material) {
  if (!material || typeof material !== 'object' ||
      material.positionNode == null) {
    return null;
  }
  const cached = loweredMaterialCache.get(material);
  if (cached &&
      cached.positionNode === material.positionNode &&
      (cached.descriptor != null ||
       registeredNodeBuilder != null ||
       registeredBuilderFactory != null)) {
    return cached.descriptor;
  }
  const descriptor = extractUniformLocalEulerRotation(material);
  if (descriptor != null ||
      registeredNodeBuilder != null ||
      registeredBuilderFactory != null) {
    loweredMaterialCache.set(material, {
      positionNode: material.positionNode,
      descriptor,
    });
  }
  return descriptor;
}

function writeAxisRotation(out, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  out.fill(0);
  out[15] = 1;
  if (axis === 'X') {
    out[0] = 1;
    out[5] = c;
    out[6] = s;
    out[9] = -s;
    out[10] = c;
  } else if (axis === 'Y') {
    out[0] = c;
    out[2] = -s;
    out[5] = 1;
    out[8] = s;
    out[10] = c;
  } else {
    out[0] = c;
    out[1] = s;
    out[4] = -s;
    out[5] = c;
    out[10] = 1;
  }
}

function multiply4x4Into(out, left, right) {
  for (let column = 0; column < 4; column++) {
    const r0 = right[column * 4];
    const r1 = right[column * 4 + 1];
    const r2 = right[column * 4 + 2];
    const r3 = right[column * 4 + 3];
    for (let row = 0; row < 4; row++) {
      out[column * 4 + row] =
        left[row] * r0 +
        left[4 + row] * r1 +
        left[8 + row] * r2 +
        left[12 + row] * r3;
    }
  }
}

export function localEulerRotationMatrixInto(
  out,
  descriptor,
  instanceIndex = 0,
) {
  if (!descriptor || !out) return null;
  const order = descriptor.order;
  if (!EULER_ORDERS.has(order)) return null;
  let rx = 0;
  let ry = 0;
  let rz = 0;
  if (descriptor.kind === 'uniformVec3') {
    const value = descriptor.uniformNode?.value;
    if (!value) return null;
    rx = Number(value.x) || 0;
    ry = Number(value.y) || 0;
    rz = Number(value.z) || 0;
  } else if (descriptor.kind === 'exprVec3') {
    const idx = Math.max(0, Number(instanceIndex) || 0);
    rx = evalScalarExpr(descriptor.x, idx);
    ry = evalScalarExpr(descriptor.y, idx);
    rz = evalScalarExpr(descriptor.z, idx);
  } else {
    return null;
  }

  const angleFor = (axis) => (axis === 'X' ? rx : axis === 'Y' ? ry : rz);
  writeAxisRotation(_rotAcc, order.charAt(0), angleFor(order.charAt(0)));
  writeAxisRotation(_rotAxis, order.charAt(1), angleFor(order.charAt(1)));
  multiply4x4Into(_rotTmp, _rotAcc, _rotAxis);
  writeAxisRotation(_rotAxis, order.charAt(2), angleFor(order.charAt(2)));
  multiply4x4Into(out, _rotTmp, _rotAxis);
  return out;
}

export function localEulerRotationMatrix(descriptor, instanceIndex = 0) {
  if (!descriptor) return null;
  return localEulerRotationMatrixInto(
    new Float32Array(16),
    descriptor,
    instanceIndex,
  );
}

export function localEulerRotationSignature(descriptor, instanceIndex = 0) {
  if (!descriptor) return '';
  if (descriptor.kind === 'uniformVec3') {
    const value = descriptor.uniformNode?.value;
    return value
      ? `${descriptor.order}:${value.x}:${value.y}:${value.z}`
      : '';
  }
  if (descriptor.kind === 'exprVec3') {
    const uniforms = (descriptor.uniforms || [])
      .map((u) => Number(u?.value) || 0)
      .join(',');
    return `${descriptor.order}:${uniforms}:${
      descriptor.hasPerInstanceTerm ? instanceIndex : 'u'}`;
  }
  return '';
}
