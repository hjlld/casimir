// Casimir Open-Source Reference Asset Importer Plugin (.caspack -> local DirectStorage cache)
// Demonstrates the pure C ABI for on-device archive unpacking without bundling any proprietary assets.
// Binary format of .caspack:
//   [4B magic 'CPK1'][4B fileCount]
//   Repeated fileCount times:
//     [2B nameLen][nameLen bytes UTF-8 relative path][4B dataLen][dataLen bytes payload]
#define CASIMIR_PLUGIN_EXPORTS
#include "../casimir_asset_plugin_abi.h"

#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

namespace {

std::filesystem::path Utf8Path(const char* utf8) {
  return std::filesystem::path(reinterpret_cast<const char8_t*>(utf8 ? utf8 : ""));
}

bool IsSafeRelName(const std::string& name) {
  if (name.empty() || name.size() > 240) return false;
  if (name.find("..") != std::string::npos) return false;
  if (name.find(':') != std::string::npos) return false;
  if (name.find('\\') != std::string::npos) return false;
  if (name[0] == '/') return false;
  return true;
}

void SetErr(CasimirUnpackResult* r, int32_t code, const char* msg) {
  if (!r) return;
  r->statusCode = code;
  std::snprintf(r->errorMessage, sizeof(r->errorMessage), "%s", msg ? msg : "unknown error");
}

} // namespace

extern "C" {

CASIMIR_PLUGIN_API int32_t casimir_plugin_get_info(CasimirAssetPluginInfo* outInfo) {
  if (!outInfo || outInfo->structSize < sizeof(CasimirAssetPluginInfo)) return 0;
  outInfo->abiVersion = CASIMIR_ASSET_PLUGIN_ABI_VERSION;
  outInfo->pluginId = "casimir.reference.caspack";
  outInfo->displayName = "Casimir Reference .caspack Archive Importer";
  outInfo->extensionsCsv = ".caspack";
  outInfo->license = "MIT OR Apache-2.0";
  return 1;
}

CASIMIR_PLUGIN_API int32_t casimir_plugin_unpack_to_cache(const char* archivePathUtf8,
                                                          const char* outputCacheDirUtf8,
                                                          CasimirUnpackResult* outResult) {
  if (!outResult || outResult->structSize < sizeof(CasimirUnpackResult)) return 0;
  outResult->filesExtracted = 0;
  outResult->bytesExtracted = 0;
  outResult->statusCode = 0;
  outResult->errorMessage[0] = '\0';

  if (!archivePathUtf8 || !outputCacheDirUtf8) {
    SetErr(outResult, 1, "null path argument");
    return 0;
  }

  std::ifstream ifs(Utf8Path(archivePathUtf8), std::ios::binary);
  if (!ifs.is_open()) {
    SetErr(outResult, 2, "failed to open archive");
    return 0;
  }

  char magic[4]{};
  uint32_t count = 0;
  ifs.read(magic, 4);
  ifs.read(reinterpret_cast<char*>(&count), 4);
  if (!ifs || std::memcmp(magic, "CPK1", 4) != 0 || count > 4096u) {
    SetErr(outResult, 3, "invalid .caspack header");
    return 0;
  }

  const auto outRoot = Utf8Path(outputCacheDirUtf8);
  std::error_code ec;
  std::filesystem::create_directories(outRoot, ec);

  for (uint32_t i = 0; i < count; ++i) {
    uint16_t nameLen = 0;
    ifs.read(reinterpret_cast<char*>(&nameLen), 2);
    if (!ifs || nameLen == 0 || nameLen > 240u) {
      SetErr(outResult, 4, "corrupt entry name length");
      return 0;
    }
    std::string relName(nameLen, '\0');
    ifs.read(relName.data(), nameLen);
    uint32_t dataLen = 0;
    ifs.read(reinterpret_cast<char*>(&dataLen), 4);
    if (!ifs || !IsSafeRelName(relName) || dataLen > (64u * 1024u * 1024u)) {
      SetErr(outResult, 5, "unsafe entry path or payload size");
      return 0;
    }
    std::vector<char> payload(dataLen);
    if (dataLen > 0) {
      ifs.read(payload.data(), dataLen);
      if (!ifs) {
        SetErr(outResult, 6, "truncated archive payload");
        return 0;
      }
    }

    const auto dstPath = outRoot / Utf8Path(relName.c_str());
    if (dstPath.has_parent_path()) {
      std::filesystem::create_directories(dstPath.parent_path(), ec);
    }
    std::ofstream ofs(dstPath, std::ios::binary | std::ios::trunc);
    if (!ofs.is_open()) {
      SetErr(outResult, 7, "failed to create extracted cache file");
      return 0;
    }
    if (dataLen > 0) {
      ofs.write(payload.data(), static_cast<std::streamsize>(dataLen));
    }
    outResult->filesExtracted++;
    outResult->bytesExtracted += dataLen;
  }

  return 1;
}

} // extern "C"
