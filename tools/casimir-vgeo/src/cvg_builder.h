// Offline .cvg v1 builder powered by meshoptimizer + clusterlod.h + GDeflate.
// License: MIT OR Apache-2.0
#pragma once

#include "cvg_format.h"
#include "mesh_importer.h"

#include <cstdint>
#include <string>

namespace cvg {

enum class CompressionMode {
  Auto,     // Use GDeflate if dstorage.dll is available, else Raw
  GDeflate, // Require GDeflate (fail if unavailable)
  None,     // Uncompressed raw pages
};

struct BuildOptions {
  uint32_t pageSizeBytes = kCvgDefaultPageSize;
  uint32_t proxyTargetTriangles = 32000u;
  uint32_t threads = 4u;
  CompressionMode compression = CompressionMode::Auto;
  std::string dstorageDllDir;
};

struct BuildReport {
  bool ok = false;
  uint64_t sourceTriangles = 0u;
  uint64_t sourceVertices = 0u;
  uint32_t totalClusters = 0u;
  uint32_t totalGroups = 0u;
  uint32_t bvhNodes = 0u;
  uint32_t bvhLevels = 0u;
  uint32_t rootPages = 0u;
  uint32_t streamingPages = 0u;
  uint32_t gdeflatePages = 0u;
  uint32_t rawPages = 0u;
  uint32_t proxyVertices = 0u;
  uint32_t proxyTriangles = 0u;
  uint64_t uncompressedPageBytes = 0u;
  uint64_t compressedPageBytes = 0u;
  uint64_t outputFileBytes = 0u;
  double buildMs = 0.0;
  std::string error;
};

bool BuildCvgFile(const SourceScene& scene,
                  const std::string& outputPath,
                  const BuildOptions& options,
                  BuildReport& outReport);

} // namespace cvg
