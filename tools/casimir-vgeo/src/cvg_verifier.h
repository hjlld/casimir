// Structural, alignment, DAG acyclicity, and GDeflate round-trip verifier for .cvg v1 files.
// License: MIT OR Apache-2.0
#pragma once

#include "cvg_format.h"

#include <cstdint>
#include <string>
#include <vector>

namespace cvg {

struct VerifyReport {
  bool ok = false;
  CvgFileHeader header{};
  uint64_t fileBytes = 0u;
  uint32_t verifiedPages = 0u;
  uint32_t verifiedGDeflatePages = 0u;
  uint32_t verifiedClusters = 0u;
  uint64_t verifiedTriangles = 0u;
  std::vector<std::string> errors;
};

bool VerifyCvgFile(const std::string& filePath,
                   const std::string& dstorageDllDir,
                   VerifyReport& outReport);

} // namespace cvg
