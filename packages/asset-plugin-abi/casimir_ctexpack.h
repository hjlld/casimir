/* Casimir cooked texture package format (MIT OR Apache-2.0).
 * This header is dependency-free and can be included from C or C++.
 */
#ifndef CASIMIR_CTEXPACK_H
#define CASIMIR_CTEXPACK_H

#include <stdint.h>

#define CASIMIR_CTEXPACK_MAGIC 0x4B505443u
#define CASIMIR_CTEXPACK_VERSION 1u
#define CASIMIR_TEX_FLAG_SRGB 0x00000001u
#define CASIMIR_TEX_FLAG_NORMAL_RG_NRMR 0x00000002u
#define CASIMIR_TEX_FLAG_ATOS 0x00000004u /* A = SSS, never cavity */
#define CASIMIR_TEX_MIP_FLAG_ROW_PITCH_256B 0x00000001u
#define CASIMIR_TEX_COMPRESSION_NONE 0u
#define CASIMIR_TEX_COMPRESSION_GDEFLATE 1u

#pragma pack(push, 1)

typedef struct CasimirTexPackHeader {
  uint32_t magic;
  uint32_t version;
  uint32_t textureCount;
  uint32_t mipEntryCount;
  uint64_t textureTableOffset;
  uint64_t mipTableOffset;
  uint64_t payloadBaseOffset;
  uint64_t reserved;
} CasimirTexPackHeader;

typedef struct CasimirTexEntry {
  uint32_t textureId;
  uint32_t width;
  uint32_t height;
  uint32_t mipLevels;
  uint32_t arrayLayers;
  uint32_t format;
  uint32_t flags;
  uint32_t firstMipEntry;
} CasimirTexEntry;

typedef struct CasimirTexMipEntry {
  uint64_t fileOffset;
  uint32_t byteSize;
  uint32_t uncompressedSize;
  uint32_t rowPitch;
  uint32_t width;
  uint32_t height;
  uint32_t mipLevel;
  uint32_t arrayLayer;
  uint32_t compression;
} CasimirTexMipEntry;

#pragma pack(pop)

#if defined(__cplusplus)
static_assert(sizeof(CasimirTexPackHeader) == 48, "CasimirTexPackHeader must be 48 bytes");
static_assert(sizeof(CasimirTexEntry) == 32, "CasimirTexEntry must be 32 bytes");
static_assert(sizeof(CasimirTexMipEntry) == 40, "CasimirTexMipEntry must be 40 bytes");
#else
typedef char CasimirTexPackHeader_size_check[(sizeof(CasimirTexPackHeader) == 48) ? 1 : -1];
typedef char CasimirTexEntry_size_check[(sizeof(CasimirTexEntry) == 32) ? 1 : -1];
typedef char CasimirTexMipEntry_size_check[(sizeof(CasimirTexMipEntry) == 40) ? 1 : -1];
#endif

#endif /* CASIMIR_CTEXPACK_H */
