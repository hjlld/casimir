# Debugging and fallback

## Inspect the adapter first

```ts
const info = gpu.getAdapterInfo();
console.table(info.features);
console.table(info.apiSupport);
console.table(info.limits);
```

If a feature is false in `apiSupport`, use the documented fallback even when the identical field is
true in `features`.

## Error scopes

```ts
gpu.pushErrorScope('validation');
const bytes = gpu.createBuffer({ size: 999, data: new Uint8Array(1024) });
const error = await gpu.popErrorScope(3);
```

The scope resolves only when the error category matches. A non-matching error remains visible to an
outer scope.

## Structured errors

`getLastError()` returns:

- `seq`
- `code`
- `category`
- `phase`
- `context`
- `message`

Use `code` for logic and `message` for display. Do not parse the human-readable text.

## Shader compilation

Read `getLastShaderDiag().message` for DXC's source line and column. A successful compile can still
contain warnings; inspect `warningCount` during shader development.

## Common failure modes

| Symptom | Check |
| :--- | :--- |
| Black canvas | Composite source dimensions, UAV writes, and final `compositeToCanvas` |
| No ray hits | BLAS vertices, TLAS transforms, instance mask, and ray `TMin` / `TMax` |
| Shader creation succeeds but pipeline fails | Root signature layout and target profile |
| Constants disappear | Use at most 64 DWORDs; the contract rejects rather than truncates |
| Standard Chrome does nothing | Expected: `gpu.isNative` is false |
| Device removed or TDR | Check debug-layer output, command duration, and resource lifetime |

## Browser fallback

Every method must remain safe outside Casimir. A fallback resource has a zero handle, a mutating
method returns false or zero, and `popErrorScope()` resolves to `null`.

Do not hide a fallback behind a silent scale of zero. Surface the reason in product diagnostics.
