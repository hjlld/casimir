# `@casimir-gpu/vgeo-cli`

Native C++20 offline compiler for **Casimir Virtual Geometry (`.cvg`)**, powered by `meshoptimizer` (`clusterlod.h`) and Microsoft DirectStorage GDeflate.

## Quickstart

```bash
# Build a .cvg streaming asset from glTF/GLB, OBJ, or PLY
npx casimir-vgeo build scene.glb --out scene.cvg --page-size 64k --compress auto --verify

# Generate a procedural skinned benchmark asset (1M triangles, 24 bones)
npx casimir-vgeo bench-gen --tris 1000000 --materials 4 --skinned --bones 24 --out hero.cvg --verify

# Inspect and verify an existing .cvg container
npx casimir-vgeo verify scene.cvg --json
```

## Building Locally From Source

```bash
npm --prefix tools/casimir-vgeo run build:native
```

## License

Dual-licensed under `MIT OR Apache-2.0`.
