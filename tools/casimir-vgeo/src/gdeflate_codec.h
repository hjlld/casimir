// Open-source dynamic wrapper around Windows DirectStorage GDeflate codec
// (dstorage.dll -> DStorageCreateCompressionCodec).
// Zero closed-source dependencies; gracefully reports unavailable when
// dstorage.dll is absent so CLI can fall back cleanly to raw pages.
//
// License: MIT OR Apache-2.0
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

#if defined(_WIN32)
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <unknwn.h>
#endif

namespace cvg {

class GDeflateCodec {
 public:
  GDeflateCodec() = default;
  ~GDeflateCodec() { Shutdown(); }

  GDeflateCodec(const GDeflateCodec&) = delete;
  GDeflateCodec& operator=(const GDeflateCodec&) = delete;

  bool Initialize(uint32_t numThreads, const std::string& explicitDllDir = "") {
#if defined(_WIN32)
    Shutdown();
    // Standard Microsoft DirectStorage 1.2 IDStorageCompressionCodec IID:
    // {84ef5121-9b43-4d03-b5c1-cc34606b262d}
    static constexpr GUID kIidCompressionCodec = {
        0x84ef5121u, 0x9b43u, 0x4d03u,
        {0xb5u, 0xc1u, 0xccu, 0x34u, 0x60u, 0x6bu, 0x26u, 0x2du}};
    static constexpr uint8_t kFormatGDeflate = 1u;

    std::vector<std::wstring> searchDirs;
    if (!explicitDllDir.empty()) {
      searchDirs.push_back(Utf8ToWide(explicitDllDir));
    }
    wchar_t exePath[MAX_PATH]{};
    if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) > 0u) {
      std::wstring dir(exePath);
      const size_t slash = dir.find_last_of(L"\\/");
      if (slash != std::wstring::npos) {
        searchDirs.push_back(dir.substr(0, slash));
      }
    }

    for (const auto& dir : searchDirs) {
      const std::wstring corePath = dir + L"\\dstoragecore.dll";
      const std::wstring dsPath = dir + L"\\dstorage.dll";
      HMODULE coreMod = LoadLibraryW(corePath.c_str());
      HMODULE dsMod = LoadLibraryW(dsPath.c_str());
      if (dsMod) {
        coreModule_ = coreMod;
        module_ = dsMod;
        break;
      }
      if (coreMod) FreeLibrary(coreMod);
    }
    if (!module_) {
      module_ = LoadLibraryW(L"dstorage.dll");
    }
    if (!module_) {
      lastError_ = "dstorage.dll not found in executable directory or PATH";
      return false;
    }

    using CreateCodecFn = HRESULT(WINAPI*)(uint8_t, uint32_t, REFIID, void**);
    auto createFn = reinterpret_cast<CreateCodecFn>(
        GetProcAddress(module_, "DStorageCreateCompressionCodec"));
    if (!createFn) {
      lastError_ = "DStorageCreateCompressionCodec entry point missing";
      Shutdown();
      return false;
    }

    void* rawCodec = nullptr;
    const HRESULT hr =
        createFn(kFormatGDeflate, numThreads, kIidCompressionCodec, &rawCodec);
    if (FAILED(hr) || !rawCodec) {
      lastError_ = "DStorageCreateCompressionCodec(GDeflate) failed";
      Shutdown();
      return false;
    }
    codec_ = reinterpret_cast<IDStorageCompressionCodecAbi*>(rawCodec);
    return true;
#else
    (void)numThreads;
    (void)explicitDllDir;
    lastError_ = "DirectStorage GDeflate codec is currently Windows-only";
    return false;
#endif
  }

  void Shutdown() {
#if defined(_WIN32)
    if (codec_) {
      codec_->Release();
      codec_ = nullptr;
    }
    if (module_) {
      FreeLibrary(module_);
      module_ = nullptr;
    }
    if (coreModule_) {
      FreeLibrary(coreModule_);
      coreModule_ = nullptr;
    }
#endif
  }

  bool Available() const {
#if defined(_WIN32)
    return codec_ != nullptr;
#else
    return false;
#endif
  }

  const std::string& LastError() const { return lastError_; }

  bool Compress(const uint8_t* src,
                size_t srcBytes,
                std::vector<uint8_t>& outCompressed,
                int32_t level = 0 /* 0 = Default, -1 = Fastest, 1 = BestRatio */) const {
#if defined(_WIN32)
    if (!codec_ || !src || srcBytes == 0u) return false;
    const size_t bound = codec_->CompressBufferBound(srcBytes);
    if (bound == 0u) return false;
    outCompressed.resize(bound);
    size_t actualBytes = 0u;
    const HRESULT hr = codec_->CompressBuffer(
        src, srcBytes, level, outCompressed.data(), bound, &actualBytes);
    if (FAILED(hr) || actualBytes == 0u || actualBytes > bound) {
      outCompressed.clear();
      return false;
    }
    outCompressed.resize(actualBytes);
    return true;
#else
    (void)src;
    (void)srcBytes;
    (void)outCompressed;
    (void)level;
    return false;
#endif
  }

  bool Decompress(const uint8_t* src,
                  size_t srcBytes,
                  uint8_t* dst,
                  size_t dstBytes,
                  size_t* outActualBytes = nullptr) const {
#if defined(_WIN32)
    if (!codec_ || !src || srcBytes == 0u || !dst || dstBytes == 0u) {
      return false;
    }
    size_t actualBytes = 0u;
    const HRESULT hr =
        codec_->DecompressBuffer(src, srcBytes, dst, dstBytes, &actualBytes);
    if (outActualBytes) *outActualBytes = actualBytes;
    return SUCCEEDED(hr) && actualBytes == dstBytes;
#else
    (void)src;
    (void)srcBytes;
    (void)dst;
    (void)dstBytes;
    (void)outActualBytes;
    return false;
#endif
  }

 private:
#if defined(_WIN32)
  // Exact ABI mirror of Microsoft DirectStorage IDStorageCompressionCodec vtable.
  struct IDStorageCompressionCodecAbi : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE CompressBuffer(
        const void* uncompressedData,
        size_t uncompressedDataSize,
        int32_t compressionSetting,
        void* compressedBuffer,
        size_t compressedBufferSize,
        size_t* compressedDataSize) = 0;
    virtual HRESULT STDMETHODCALLTYPE DecompressBuffer(
        const void* compressedData,
        size_t compressedDataSize,
        void* uncompressedBuffer,
        size_t uncompressedBufferSize,
        size_t* uncompressedDataSize) = 0;
    virtual size_t STDMETHODCALLTYPE CompressBufferBound(
        size_t uncompressedDataSize) = 0;
  };

  static std::wstring Utf8ToWide(const std::string& utf8) {
    if (utf8.empty()) return {};
    const int n = MultiByteToWideChar(
        CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return {};
    std::wstring out(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()),
                        out.data(), n);
    return out;
  }

  HMODULE coreModule_ = nullptr;
  HMODULE module_ = nullptr;
  IDStorageCompressionCodecAbi* codec_ = nullptr;
#endif
  std::string lastError_;
};

} // namespace cvg
