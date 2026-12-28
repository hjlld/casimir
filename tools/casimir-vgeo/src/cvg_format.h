// Casimir Virtual Geometry (.cvg) v1 Binary Container Specification.
// Shared byte-exact contract between the native C++ casimir-vgeo CLI and
// @casimir-gpu/three/addons/virtual-geometry runtime (CvgFormat.mjs + HLSL).
//
// License: MIT OR Apache-2.0
#pragma once

#include <cstdint>
#include <cstring>

namespace cvg {

static constexpr uint32_t kCvgFileMagic = 0x31475643u;  // 'CVG1'
static constexpr uint32_t kCvgPageMagic = 0x50475643u;  // 'CVGP'
static constexpr uint32_t kCvgVersion = 1u;
static constexpr uint32_t kCvgDiskAlignment = 4096u;    // 4KB NVMe / DirectStorage alignment
static constexpr uint32_t kCvgDefaultPageSize = 65536u; // 64KB default uncompressed page
static constexpr uint32_t kCvgMaxClusterVertices = 64u;
static constexpr uint32_t kCvgMaxClusterTriangles = 124u;
static constexpr uint32_t kCvgGlobalQuantMax = 16777215u; // 24-bit uniform global grid

enum CvgFeatureFlag : uint32_t {
  CVG_FEAT_HAS_UV0          = (1u << 0),
  CVG_FEAT_HAS_UV1          = (1u << 1),
  CVG_FEAT_HAS_COLOR        = (1u << 2),
  CVG_FEAT_HAS_TANGENT      = (1u << 3),
  CVG_FEAT_HAS_SKINNING     = (1u << 4),
  CVG_FEAT_HAS_ALPHA_MASKED = (1u << 5),
  CVG_FEAT_HAS_PROXY_MESH   = (1u << 6),
  CVG_FEAT_GDEFLATE_PAGES   = (1u << 7),
};

enum CvgCompressionCodec : uint16_t {
  CVG_CODEC_RAW      = 0u,
  CVG_CODEC_GDEFLATE = 1u,
};

enum CvgPageFlag : uint16_t {
  CVG_PAGE_IS_ROOT       = (1u << 0),
  CVG_PAGE_HAS_SKINNING  = (1u << 1),
  CVG_PAGE_FLOAT_POS     = (1u << 2), // Root/huge page uses exact quantized float3 positions
  CVG_PAGE_ALPHA_MASKED  = (1u << 3),
};

enum CvgGroupFlag : uint32_t {
  CVG_GROUP_IS_ROOT      = (1u << 0),
  CVG_GROUP_HAS_SKINNING = (1u << 1),
  CVG_GROUP_ALPHA_MASKED = (1u << 2),
};

enum CvgClusterFlag : uint32_t {
  CVG_CLUSTER_ALPHA_MASKED = (1u << 0),
  CVG_CLUSTER_HAS_SKINNING = (1u << 1),
  CVG_CLUSTER_DOUBLE_SIDED = (1u << 2),
};

enum CvgAlphaMode : uint32_t {
  CVG_ALPHA_OPAQUE = 0u,
  CVG_ALPHA_MASK   = 1u,
  CVG_ALPHA_BLEND  = 2u,
};

struct CvgSectionSpan {
  uint64_t offset;
  uint64_t sizeBytes;
};
static_assert(sizeof(CvgSectionSpan) == 16u, "CvgSectionSpan must be 16 bytes");

// Offset 0x0000 in every .cvg file. Always 256 bytes, little-endian.
struct CvgFileHeader {
  uint32_t magic;                  // 0x00: 'CVG1'
  uint32_t version;                // 0x04: 1
  uint32_t featureFlags;           // 0x08: CvgFeatureFlag bitmask
  uint32_t pageSizeBytes;          // 0x0C: target page size (default 65536)

  uint64_t sourceTriangleCount;    // 0x10
  uint64_t sourceVertexCount;      // 0x18

  uint32_t totalClusterCount;      // 0x20
  uint32_t totalGroupCount;        // 0x24
  uint32_t bvhNodeCount;           // 0x28
  uint32_t bvhLevelCount;          // 0x2C

  uint32_t rootPageCount;          // 0x30
  uint32_t streamingPageCount;     // 0x34
  uint32_t materialSlotCount;      // 0x38
  uint32_t maxPageUncompressed;    // 0x3C

  uint32_t proxyVertexCount;       // 0x40
  uint32_t proxyIndexCount;        // 0x44
  uint32_t quantGridBits;          // 0x48: 24 (uniform global grid)
  uint32_t headerCrc32;            // 0x4C: CRC32 over header with this field = 0

  float boundsMin[3];              // 0x50
  float quantStep;                 // 0x5C: uniform scalar step for global grid
  float boundsMax[3];              // 0x60
  float boundsRadius;              // 0x6C
  float boundsCenter[3];           // 0x70
  uint32_t reserved0;              // 0x7C

  // 7 section spans * 16 bytes = 112 bytes (0x80..0xEF)
  CvgSectionSpan bvhSection;            // 0x80: CvgBvhNode[bvhNodeCount]
  CvgSectionSpan groupTableSection;     // 0x90: CvgGroupDesc[totalGroupCount]
  CvgSectionSpan pageDirectorySection;  // 0xA0: CvgPageDirEntry[root+streaming]
  CvgSectionSpan materialTableSection;  // 0xB0: CvgMaterialSlot[materialSlotCount]
  CvgSectionSpan proxyMeshSection;      // 0xC0: CvgProxyVertex[v] + uint32[i]
  CvgSectionSpan rootPagesSection;      // 0xD0: Contiguous 4KB-aligned root pages
  CvgSectionSpan streamingPagesSection; // 0xE0: Contiguous 4KB-aligned streaming pages

  uint32_t reservedTail[4];        // 0xF0..0xFF
};
static_assert(sizeof(CvgFileHeader) == 256u, "CvgFileHeader must be 256 bytes");

// 48-byte GPU-ready BVH node (mirrors clodNode, 16-byte aligned).
struct CvgBvhNode {
  float center[3];      // 0x00
  float radius;         // 0x0C
  float error;          // 0x10
  int32_t groupIndex;   // 0x14: >= 0 for leaf group, -1 for internal node
  uint32_t childOffset; // 0x18
  uint32_t childCount;  // 0x1C
  uint32_t level;       // 0x20: DAG level
  uint32_t reserved[3]; // 0x24..0x2F
};
static_assert(sizeof(CvgBvhNode) == 48u, "CvgBvhNode must be 48 bytes");

// 48-byte GPU-ready DAG group descriptor (resident in VRAM).
struct CvgGroupDesc {
  float simplifiedCenter[3]; // 0x00
  float simplifiedRadius;    // 0x0C
  float simplifiedError;     // 0x10: FLT_MAX for terminal coarsest root groups
  uint32_t depth;            // 0x14: DAG level (0 = finest)
  uint32_t pageId;           // 0x18: Page containing this group's clusters
  uint32_t localClusterStart;// 0x1C: First cluster index inside pageId
  uint32_t clusterCount;     // 0x20: Number of clusters in this group
  uint32_t materialSlot;     // 0x24: Primary material slot index
  uint32_t flags;            // 0x28: CvgGroupFlag bitmask
  uint32_t reserved;         // 0x2C
};
static_assert(sizeof(CvgGroupDesc) == 48u, "CvgGroupDesc must be 48 bytes");

// 32-byte page directory entry (DirectStorage & HTTP Range compatible).
struct CvgPageDirEntry {
  uint64_t fileOffset;       // 0x00: 4KB aligned offset in .cvg file
  uint32_t compressedSize;   // 0x08: bytes on disk (== uncompressedSize if raw)
  uint32_t uncompressedSize; // 0x0C: bytes after decompression
  uint16_t compressionCodec; // 0x10: CvgCompressionCodec
  uint16_t pageFlags;        // 0x12: CvgPageFlag bitmask
  uint32_t groupStart;       // 0x14: first group index in this page (informational)
  uint32_t groupCount;       // 0x18: number of groups in this page
  uint32_t clusterCount;     // 0x1C: total clusters stored in this page
};
static_assert(sizeof(CvgPageDirEntry) == 32u, "CvgPageDirEntry must be 32 bytes");

// 64-byte material slot metadata.
struct CvgMaterialSlot {
  char name[48];         // 0x00: UTF-8 null-terminated name
  uint32_t nameHash;     // 0x30: FNV-1a 32-bit hash
  uint32_t alphaMode;    // 0x34: CvgAlphaMode
  float alphaCutoff;     // 0x38
  uint32_t flags;        // 0x3C: bit0=DOUBLE_SIDED
};
static_assert(sizeof(CvgMaterialSlot) == 64u, "CvgMaterialSlot must be 64 bytes");

// 48-byte interleaved proxy vertex matching Casimir MeshletAsset / RayTracingSceneTable.
struct CvgProxyVertex {
  float position[4]; // xyz, 1.0
  float normal[4];   // nx, ny, nz, 0.0
  float uv[4];       // u, v, materialSlot, 0.0
};
static_assert(sizeof(CvgProxyVertex) == 48u, "CvgProxyVertex must be 48 bytes");

// 64-byte self-contained Geometry Page Header (at offset 0 of every decompressed Page).
struct CvgPageHeader {
  uint32_t magic;            // 0x00: 'CVGP'
  uint32_t pageId;           // 0x04
  uint32_t clusterCount;     // 0x08
  uint32_t groupCount;       // 0x0C
  uint32_t pageFlags;        // 0x10: CvgPageFlag bitmask
  uint32_t clustersOffset;   // 0x14: byte offset to CvgClusterDesc[clusterCount]
  uint32_t positionsOffset;  // 0x18: byte offset to quantized uint16x4 OR float3 positions
  uint32_t attributesOffset; // 0x1C: byte offset to CvgPackedAttr[totalVerts] (8B/vert)
  uint32_t trianglesOffset;  // 0x20: byte offset to uint32 packed tris (4B/tri)
  uint32_t skinningOffset;   // 0x24: 0 when static; byte offset when HAS_SKINNING
  uint32_t totalVertexCount; // 0x28
  uint32_t totalTriangleCount;// 0x2C
  int32_t pageGridBase[3];   // 0x30: exact global grid base for uint16 delta positions
  uint32_t reserved;         // 0x3C
};
static_assert(sizeof(CvgPageHeader) == 64u, "CvgPageHeader must be 64 bytes");

// 64-byte GPU-ready Cluster Descriptor inside a Geometry Page.
struct CvgClusterDesc {
  float boundsCenter[3];  // 0x00: culling bounding sphere center
  float boundsRadius;     // 0x0C: culling bounding sphere radius
  float coneAxis[3];      // 0x10: backface culling normal cone axis
  float coneCutoff;       // 0x1C: backface culling cone cutoff
  int32_t refinedGroup;   // 0x20: finer child group index, or -1 for leaf geometry
  uint32_t groupIndex;    // 0x24: owning group index in CvgGroupDesc[]
  uint32_t materialSlot;  // 0x28
  uint32_t vertexCount;   // 0x2C: <= 64
  uint32_t triangleCount; // 0x30: <= 124
  uint32_t vertexStart;   // 0x34: base vertex index inside this page
  uint32_t triangleStart; // 0x38: base triangle index inside this page
  uint32_t flags;         // 0x3C: CvgClusterFlag bitmask
};
static_assert(sizeof(CvgClusterDesc) == 64u, "CvgClusterDesc must be 64 bytes");

// 8-byte quantized position inside a streaming page (globalGridPos = pageGridBase + xyz).
struct CvgQuantPos {
  uint16_t x;
  uint16_t y;
  uint16_t z;
  uint16_t pad; // reserved / tangent sign bit
};
static_assert(sizeof(CvgQuantPos) == 8u, "CvgQuantPos must be 8 bytes");

// 12-byte fallback exact quantized float3 position (used when CVG_PAGE_FLOAT_POS is set).
struct CvgFloatPos {
  float x;
  float y;
  float z;
};
static_assert(sizeof(CvgFloatPos) == 12u, "CvgFloatPos must be 12 bytes");

// 8-byte packed vertex attribute: Octahedral Normal (snorm16x2) + UV0 (fp16x2).
struct CvgPackedAttr {
  int16_t octNormalX;
  int16_t octNormalY;
  uint16_t uvHalfX;
  uint16_t uvHalfY;
};
static_assert(sizeof(CvgPackedAttr) == 8u, "CvgPackedAttr must be 8 bytes");

// 16-byte per-cluster skinning bone bounds stored at pageBase + skinningOffset (when HAS_SKINNING).
struct CvgClusterSkinBounds {
  uint16_t boneIndices[4]; // Up to 4 dominant influencing bone indices
  uint16_t boneCount;      // 1..4 unique influencing bones (bit 15 set if >4 bones influence cluster)
  uint16_t pad;
  float maxBoneRadius;     // Conservative cluster sphere radius around deformed bones
};
static_assert(sizeof(CvgClusterSkinBounds) == 16u, "CvgClusterSkinBounds must be 16 bytes");

// 12-byte per-vertex skinning weights stored after CvgClusterSkinBounds[clusterCount].
struct CvgPackedSkinVertex {
  uint16_t joints[4]; // Direct bone palette indices (supports up to 65,535 bones)
  uint8_t weights[4]; // Normalized unorm8 weights summing to exact 255
};
static_assert(sizeof(CvgPackedSkinVertex) == 12u, "CvgPackedSkinVertex must be 12 bytes");

inline uint32_t ComputeCrc32(const void* data, size_t bytes) {
  const auto* p = static_cast<const uint8_t*>(data);
  uint32_t crc = 0xFFFFFFFFu;
  for (size_t i = 0; i < bytes; ++i) {
    crc ^= static_cast<uint32_t>(p[i]);
    for (int b = 0; b < 8; ++b) {
      const uint32_t mask = static_cast<uint32_t>(-static_cast<int32_t>(crc & 1u));
      crc = (crc >> 1u) ^ (0xEDB88320u & mask);
    }
  }
  return ~crc;
}

inline uint32_t Fnv1a32(const char* text) {
  uint32_t h = 2166136261u;
  if (!text) return h;
  while (*text) {
    h ^= static_cast<uint8_t>(*text++);
    h *= 16777619u;
  }
  return h;
}

inline uint64_t AlignUp64(uint64_t value, uint64_t alignment) {
  return (value + alignment - 1u) & ~(alignment - 1u);
}

inline uint32_t AlignUp32(uint32_t value, uint32_t alignment) {
  return (value + alignment - 1u) & ~(alignment - 1u);
}

} // namespace cvg
