// Casimir Open-Source Pluggable Asset Importer C ABI (MIT OR Apache-2.0)
// Allows community plugins to unpack user-owned local archives (.archive, .pak, .vpk, .caspack)
// strictly ON-DEVICE into Casimir's local DirectStorage cache (glTF / KTX2 / .casasset).
// Casimir NEVER distributes or embeds copyrighted third-party game assets.
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define CASIMIR_ASSET_PLUGIN_ABI_VERSION 1u

#if defined(_WIN32)
#  if defined(CASIMIR_PLUGIN_EXPORTS)
#    define CASIMIR_PLUGIN_API __declspec(dllexport)
#  else
#    define CASIMIR_PLUGIN_API __declspec(dllimport)
#  endif
#else
#  define CASIMIR_PLUGIN_API __attribute__((visibility("default")))
#endif

typedef struct CasimirAssetPluginInfo {
  uint32_t structSize;       // sizeof(CasimirAssetPluginInfo)
  uint32_t abiVersion;       // CASIMIR_ASSET_PLUGIN_ABI_VERSION
  const char* pluginId;      // e.g. "casimir.sample.caspack"
  const char* displayName;   // Human-readable importer name
  const char* extensionsCsv; // Comma-separated extensions, e.g. ".caspack,.pak"
  const char* license;       // e.g. "MIT OR Apache-2.0"
} CasimirAssetPluginInfo;

typedef struct CasimirUnpackResult {
  uint32_t structSize;       // sizeof(CasimirUnpackResult)
  uint32_t filesExtracted;
  uint64_t bytesExtracted;
  int32_t statusCode;        // 0 = OK, non-zero = error
  char errorMessage[256];
} CasimirUnpackResult;

// Required plugin exports:
typedef int32_t (*PFN_casimir_plugin_get_info)(CasimirAssetPluginInfo* outInfo);
typedef int32_t (*PFN_casimir_plugin_unpack_to_cache)(const char* archivePathUtf8,
                                                       const char* outputCacheDirUtf8,
                                                       CasimirUnpackResult* outResult);

CASIMIR_PLUGIN_API int32_t casimir_plugin_get_info(CasimirAssetPluginInfo* outInfo);
CASIMIR_PLUGIN_API int32_t casimir_plugin_unpack_to_cache(const char* archivePathUtf8,
                                                          const char* outputCacheDirUtf8,
                                                          CasimirUnpackResult* outResult);

#ifdef __cplusplus
}
#endif
