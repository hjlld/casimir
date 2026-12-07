/* Casimir cooked mesh package format (MIT OR Apache-2.0).
 * This header is dependency-free and can be included from C or C++.
 */
#ifndef CASIMIR_CMESHPACK_H
#define CASIMIR_CMESHPACK_H

#include <stdint.h>

#define CASIMIR_CMESHPACK_MAGIC 0x4B504D43u
#define CASIMIR_CMESHPACK_VERSION 1u
#define CASIMIR_MESH_FLAG_RIGHT_HANDED_Y_UP 0x00000001u
#define CASIMIR_MESH_FLAG_UV_TOP_LEFT 0x00000002u
#define CASIMIR_SUBMESH_FLAG_ALPHA_CUTOUT 0x00000001u

#pragma pack(push, 1)

typedef struct CasimirMeshPackHeader {
  uint32_t magic;
  uint32_t version;
  uint32_t flags;
  uint32_t submeshCount;
  uint32_t meshletCount;
  uint32_t vertexCount;
  uint32_t vertexStride;
  uint32_t globalIndexCount;
  uint64_t vertexDataOffset;
  uint64_t vertexDataBytes;
  uint64_t globalIndexDataOffset;
  uint64_t globalIndexDataBytes;
  uint64_t meshletDescOffset;
  uint64_t meshletVertexOffset;
  uint64_t meshletTriOffset;
  uint64_t submeshTableOffset;
} CasimirMeshPackHeader;

typedef struct CasimirSubmeshEntry {
  uint64_t vertexByteOffset;
  uint32_t vertexCount;
  uint64_t globalIndexByteOffset;
  uint32_t globalIndexCount;
  uint32_t firstMeshlet;
  uint32_t meshletCount;
  uint32_t materialIndex;
  uint32_t flags;
  float aabbMin[3];
  float aabbMax[3];
} CasimirSubmeshEntry;

typedef struct CasimirMeshletDesc {
  uint32_t vertexOffset;
  uint32_t triangleOffset;
  uint32_t vertexCount;
  uint32_t triangleCount;
  float boundCenter[3];
  float boundRadius;
  float coneApex[3];
  float coneAxis[3];
  float coneCutoff;
} CasimirMeshletDesc;

#pragma pack(pop)

/* The field contract above is eight uint32_t values followed by eight uint64_t
 * values. That is 96 bytes; the prose label "64 bytes" is therefore a typo.
 * Keeping this assertion prevents accidental layout drift.
 */
#if defined(__cplusplus)
static_assert(sizeof(CasimirMeshPackHeader) == 96, "CasimirMeshPackHeader must be 96 bytes");
static_assert(sizeof(CasimirSubmeshEntry) == 64, "CasimirSubmeshEntry must be 64 bytes");
static_assert(sizeof(CasimirMeshletDesc) == 60, "CasimirMeshletDesc must be 60 bytes");
#else
typedef char CasimirMeshPackHeader_size_check[(sizeof(CasimirMeshPackHeader) == 96) ? 1 : -1];
typedef char CasimirSubmeshEntry_size_check[(sizeof(CasimirSubmeshEntry) == 64) ? 1 : -1];
typedef char CasimirMeshletDesc_size_check[(sizeof(CasimirMeshletDesc) == 60) ? 1 : -1];
#endif

#endif /* CASIMIR_CMESHPACK_H */
