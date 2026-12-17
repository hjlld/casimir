// Casimir reference asset-plugin protocol subprocess (MIT OR Apache-2.0).
// This executable intentionally has no third-party dependencies and never emits
// diagnostics on stdout. It is used by the host security and lifecycle tests.

#include "../casimir_cmeshpack.h"
#include "../casimir_ctexpack.h"

#include <algorithm>
#include <array>
#include <cerrno>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <thread>
#include <type_traits>
#include <utility>
#include <vector>

#if defined(_WIN32)
#include <fcntl.h>
#include <io.h>
#endif

namespace {

constexpr size_t kMaxFrameBytes = 16u * 1024u * 1024u;
constexpr uint32_t kMockBc7SrgbFormat = 17u;

class JsonValue {
 public:
  enum class Type { Null, Boolean, Number, String, Object, Array };

  Type type = Type::Null;
  bool booleanValue = false;
  double numberValue = 0.0;
  std::string stringValue;
  std::map<std::string, JsonValue> objectValue;
  std::vector<JsonValue> arrayValue;

  const JsonValue* Find(const std::string& key) const {
    if (type != Type::Object) return nullptr;
    const auto it = objectValue.find(key);
    return it == objectValue.end() ? nullptr : &it->second;
  }

  std::string AsString(const std::string& fallback = {}) const {
    return type == Type::String ? stringValue : fallback;
  }

  double AsNumber(double fallback = 0.0) const {
    return type == Type::Number ? numberValue : fallback;
  }

  std::string ToJson() const {
    std::string out;
    WriteJson(out);
    return out;
  }

  static void AppendUtf8(std::string& out, uint32_t codePoint) {
    if (codePoint <= 0x7Fu) {
      out.push_back(static_cast<char>(codePoint));
    } else if (codePoint <= 0x7FFu) {
      out.push_back(static_cast<char>(0xC0u | (codePoint >> 6)));
      out.push_back(static_cast<char>(0x80u | (codePoint & 0x3Fu)));
    } else if (codePoint <= 0xFFFFu) {
      out.push_back(static_cast<char>(0xE0u | (codePoint >> 12)));
      out.push_back(static_cast<char>(0x80u | ((codePoint >> 6) & 0x3Fu)));
      out.push_back(static_cast<char>(0x80u | (codePoint & 0x3Fu)));
    } else {
      out.push_back(static_cast<char>(0xF0u | (codePoint >> 18)));
      out.push_back(static_cast<char>(0x80u | ((codePoint >> 12) & 0x3Fu)));
      out.push_back(static_cast<char>(0x80u | ((codePoint >> 6) & 0x3Fu)));
      out.push_back(static_cast<char>(0x80u | (codePoint & 0x3Fu)));
    }
  }

 private:
  static void WriteEscapedString(std::string& out, const std::string& value) {
    out.push_back('"');
    for (const unsigned char ch : value) {
      switch (ch) {
        case '"':
          out += "\\\"";
          break;
        case '\\':
          out += "\\\\";
          break;
        case '\b':
          out += "\\b";
          break;
        case '\f':
          out += "\\f";
          break;
        case '\n':
          out += "\\n";
          break;
        case '\r':
          out += "\\r";
          break;
        case '\t':
          out += "\\t";
          break;
        default:
          if (ch < 0x20u) {
            char escaped[7]{};
            std::snprintf(escaped, sizeof(escaped), "\\u%04x", static_cast<unsigned>(ch));
            out += escaped;
          } else {
            out.push_back(static_cast<char>(ch));
          }
          break;
      }
    }
    out.push_back('"');
  }

  void WriteJson(std::string& out) const {
    switch (type) {
      case Type::Null:
        out += "null";
        break;
      case Type::Boolean:
        out += booleanValue ? "true" : "false";
        break;
      case Type::Number: {
        char number[64]{};
        std::snprintf(number, sizeof(number), "%.17g", numberValue);
        out += number;
        break;
      }
      case Type::String:
        WriteEscapedString(out, stringValue);
        break;
      case Type::Array:
        out.push_back('[');
        for (size_t index = 0; index < arrayValue.size(); ++index) {
          if (index != 0) out.push_back(',');
          arrayValue[index].WriteJson(out);
        }
        out.push_back(']');
        break;
      case Type::Object: {
        out.push_back('{');
        bool first = true;
        for (const auto& [key, value] : objectValue) {
          if (!first) out.push_back(',');
          first = false;
          WriteEscapedString(out, key);
          out.push_back(':');
          value.WriteJson(out);
        }
        out.push_back('}');
        break;
      }
    }
  }
};

class JsonParser {
 public:
  explicit JsonParser(const std::string& source) : source_(source) {}

  bool Parse(JsonValue& out, std::string& error) {
    SkipWhitespace();
    if (!ParseValue(out, error)) return false;
    SkipWhitespace();
    if (position_ != source_.size()) {
      error = "trailing JSON content";
      return false;
    }
    return true;
  }

 private:
  void SkipWhitespace() {
    while (position_ < source_.size()) {
      const char ch = source_[position_];
      if (ch != ' ' && ch != '\t' && ch != '\r' && ch != '\n') break;
      ++position_;
    }
  }

  bool Consume(char expected) {
    if (position_ >= source_.size() || source_[position_] != expected) return false;
    ++position_;
    return true;
  }

  bool ParseHex4(uint32_t& value) {
    if (source_.size() - position_ < 4u) return false;
    value = 0;
    for (int index = 0; index < 4; ++index) {
      const char ch = source_[position_++];
      value <<= 4u;
      if (ch >= '0' && ch <= '9') {
        value |= static_cast<uint32_t>(ch - '0');
      } else if (ch >= 'a' && ch <= 'f') {
        value |= static_cast<uint32_t>(ch - 'a' + 10);
      } else if (ch >= 'A' && ch <= 'F') {
        value |= static_cast<uint32_t>(ch - 'A' + 10);
      } else {
        return false;
      }
    }
    return true;
  }

  bool ParseString(std::string& out, std::string& error) {
    if (!Consume('"')) {
      error = "expected JSON string";
      return false;
    }
    out.clear();
    while (position_ < source_.size()) {
      const char ch = source_[position_++];
      if (ch == '"') return true;
      if (static_cast<unsigned char>(ch) < 0x20u) {
        error = "control character in JSON string";
        return false;
      }
      if (ch != '\\') {
        out.push_back(ch);
        continue;
      }
      if (position_ >= source_.size()) {
        error = "truncated JSON escape";
        return false;
      }
      const char escaped = source_[position_++];
      switch (escaped) {
        case '"':
          out.push_back('"');
          break;
        case '\\':
          out.push_back('\\');
          break;
        case '/':
          out.push_back('/');
          break;
        case 'b':
          out.push_back('\b');
          break;
        case 'f':
          out.push_back('\f');
          break;
        case 'n':
          out.push_back('\n');
          break;
        case 'r':
          out.push_back('\r');
          break;
        case 't':
          out.push_back('\t');
          break;
        case 'u': {
          uint32_t codePoint = 0;
          if (!ParseHex4(codePoint)) {
            error = "invalid JSON unicode escape";
            return false;
          }
          if (codePoint >= 0xD800u && codePoint <= 0xDBFFu) {
            if (source_.size() - position_ < 6u || source_[position_] != '\\' ||
                source_[position_ + 1u] != 'u') {
              error = "missing low surrogate";
              return false;
            }
            position_ += 2u;
            uint32_t low = 0;
            if (!ParseHex4(low) || low < 0xDC00u || low > 0xDFFFu) {
              error = "invalid low surrogate";
              return false;
            }
            codePoint = 0x10000u + ((codePoint - 0xD800u) << 10u) + (low - 0xDC00u);
          } else if (codePoint >= 0xDC00u && codePoint <= 0xDFFFu) {
            error = "unexpected low surrogate";
            return false;
          }
          JsonValue::AppendUtf8(out, codePoint);
          break;
        }
        default:
          error = "invalid JSON escape";
          return false;
      }
    }
    error = "unterminated JSON string";
    return false;
  }

  bool ParseNumber(JsonValue& out, std::string& error) {
    const size_t begin = position_;
    if (position_ < source_.size() && source_[position_] == '-') ++position_;
    if (position_ >= source_.size()) {
      error = "truncated JSON number";
      return false;
    }
    if (source_[position_] == '0') {
      ++position_;
    } else if (source_[position_] >= '1' && source_[position_] <= '9') {
      while (position_ < source_.size() && source_[position_] >= '0' &&
             source_[position_] <= '9') {
        ++position_;
      }
    } else {
      error = "invalid JSON number";
      return false;
    }
    if (position_ < source_.size() && source_[position_] == '.') {
      ++position_;
      const size_t fractionBegin = position_;
      while (position_ < source_.size() && source_[position_] >= '0' &&
             source_[position_] <= '9') {
        ++position_;
      }
      if (fractionBegin == position_) {
        error = "invalid JSON fraction";
        return false;
      }
    }
    if (position_ < source_.size() &&
        (source_[position_] == 'e' || source_[position_] == 'E')) {
      ++position_;
      if (position_ < source_.size() &&
          (source_[position_] == '+' || source_[position_] == '-')) {
        ++position_;
      }
      const size_t exponentBegin = position_;
      while (position_ < source_.size() && source_[position_] >= '0' &&
             source_[position_] <= '9') {
        ++position_;
      }
      if (exponentBegin == position_) {
        error = "invalid JSON exponent";
        return false;
      }
    }
    const std::string token = source_.substr(begin, position_ - begin);
    char* end = nullptr;
    errno = 0;
    const double value = std::strtod(token.c_str(), &end);
    if (errno == ERANGE || end == nullptr || *end != '\0' || !std::isfinite(value)) {
      error = "JSON number out of range";
      return false;
    }
    out.type = JsonValue::Type::Number;
    out.numberValue = value;
    return true;
  }

  bool ParseValue(JsonValue& out, std::string& error) {
    SkipWhitespace();
    if (position_ >= source_.size()) {
      error = "unexpected end of JSON";
      return false;
    }
    const char ch = source_[position_];
    if (ch == '"') {
      out.type = JsonValue::Type::String;
      return ParseString(out.stringValue, error);
    }
    if (ch == '{') {
      ++position_;
      out.type = JsonValue::Type::Object;
      out.objectValue.clear();
      SkipWhitespace();
      if (Consume('}')) return true;
      while (true) {
        SkipWhitespace();
        std::string key;
        if (!ParseString(key, error)) return false;
        SkipWhitespace();
        if (!Consume(':')) {
          error = "expected ':' after object key";
          return false;
        }
        JsonValue value;
        if (!ParseValue(value, error)) return false;
        out.objectValue[std::move(key)] = std::move(value);
        SkipWhitespace();
        if (Consume('}')) return true;
        if (!Consume(',')) {
          error = "expected ',' or '}' in object";
          return false;
        }
      }
    }
    if (ch == '[') {
      ++position_;
      out.type = JsonValue::Type::Array;
      out.arrayValue.clear();
      SkipWhitespace();
      if (Consume(']')) return true;
      while (true) {
        JsonValue value;
        if (!ParseValue(value, error)) return false;
        out.arrayValue.push_back(std::move(value));
        SkipWhitespace();
        if (Consume(']')) return true;
        if (!Consume(',')) {
          error = "expected ',' or ']' in array";
          return false;
        }
      }
    }
    if (source_.compare(position_, 4u, "null") == 0) {
      position_ += 4u;
      out.type = JsonValue::Type::Null;
      return true;
    }
    if (source_.compare(position_, 4u, "true") == 0) {
      position_ += 4u;
      out.type = JsonValue::Type::Boolean;
      out.booleanValue = true;
      return true;
    }
    if (source_.compare(position_, 5u, "false") == 0) {
      position_ += 5u;
      out.type = JsonValue::Type::Boolean;
      out.booleanValue = false;
      return true;
    }
    if (ch == '-' || (ch >= '0' && ch <= '9')) return ParseNumber(out, error);
    error = "unexpected JSON token";
    return false;
  }

  const std::string& source_;
  size_t position_ = 0;
};

bool ReadFrame(std::string& payload, std::string& error) {
  payload.clear();
  error.clear();
  std::string header;
  size_t contentLength = 0;
  bool foundLength = false;

  while (true) {
    header.clear();
    int ch = 0;
    while ((ch = std::fgetc(stdin)) != EOF && ch != '\n') {
      if (header.size() >= 8192u) {
        error = "frame header too large";
        return false;
      }
      header.push_back(static_cast<char>(ch));
    }
    if (ch == EOF && header.empty()) return false;
    if (ch == EOF) {
      error = "truncated frame header";
      return false;
    }
    if (!header.empty() && header.back() == '\r') header.pop_back();
    if (header.empty()) break;

    constexpr const char* kPrefix = "content-length:";
    constexpr size_t kPrefixLength = 15u;
    if (header.size() < kPrefixLength) continue;
    bool matches = true;
    for (size_t index = 0; index < kPrefixLength; ++index) {
      const unsigned char chValue = static_cast<unsigned char>(header[index]);
      const char lower = (chValue >= 'A' && chValue <= 'Z')
                             ? static_cast<char>(chValue - 'A' + 'a')
                             : static_cast<char>(chValue);
      if (lower != kPrefix[index]) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;
    size_t cursor = kPrefixLength;
    while (cursor < header.size() &&
           (header[cursor] == ' ' || header[cursor] == '\t')) {
      ++cursor;
    }
    if (cursor == header.size()) {
      error = "missing frame Content-Length";
      return false;
    }
    size_t parsed = 0;
    while (cursor < header.size() && header[cursor] >= '0' && header[cursor] <= '9') {
      const size_t digit = static_cast<size_t>(header[cursor] - '0');
      if (parsed > (kMaxFrameBytes - digit) / 10u) {
        error = "frame exceeds 16 MiB";
        return false;
      }
      parsed = parsed * 10u + digit;
      ++cursor;
    }
    if (cursor != header.size()) {
      error = "invalid frame Content-Length";
      return false;
    }
    contentLength = parsed;
    foundLength = true;
  }

  if (!foundLength || contentLength == 0u) {
    error = "missing or empty Content-Length";
    return false;
  }
  payload.resize(contentLength);
  const size_t readBytes = std::fread(payload.data(), 1u, contentLength, stdin);
  if (readBytes != contentLength) {
    error = "truncated frame payload";
    return false;
  }
  return true;
}

bool WriteFrame(const std::string& payload) {
  if (std::fprintf(stdout, "Content-Length: %zu\r\n\r\n", payload.size()) < 0) {
    return false;
  }
  if (!payload.empty() &&
      std::fwrite(payload.data(), 1u, payload.size(), stdout) != payload.size()) {
    return false;
  }
  return std::fflush(stdout) == 0;
}

void SendResult(const std::string& idJson, const std::string& result) {
  WriteFrame("{\"jsonrpc\":\"2.0\",\"id\":" + idJson + ",\"result\":" + result + "}");
}

void SendError(const std::string& idJson, int code, const std::string& message) {
  JsonValue messageValue;
  messageValue.type = JsonValue::Type::String;
  messageValue.stringValue = message;
  const std::string response = "{\"jsonrpc\":\"2.0\",\"id\":" + idJson +
                               ",\"error\":{\"code\":" + std::to_string(code) +
                               ",\"message\":" + messageValue.ToJson() + "}}";
  WriteFrame(response);
}

std::string ParamsString(const JsonValue& params, const char* key,
                         const std::string& fallback = {}) {
  const JsonValue* value = params.Find(key);
  return value ? value->AsString(fallback) : fallback;
}

bool IsSafeRelativePath(const std::string& path) {
  if (path.empty() || path.front() == '/' || path.find("..") != std::string::npos ||
      path.find('\\') != std::string::npos || path.find(':') != std::string::npos) {
    return false;
  }
  return true;
}

class Sha256 {
 public:
  Sha256() { Reset(); }

  void Update(const uint8_t* data, size_t bytes) {
    bitLength_ += static_cast<uint64_t>(bytes) * 8u;
    while (bytes > 0u) {
      const size_t copyBytes = std::min(bytes, buffer_.size() - bufferSize_);
      std::memcpy(buffer_.data() + bufferSize_, data, copyBytes);
      bufferSize_ += copyBytes;
      data += copyBytes;
      bytes -= copyBytes;
      if (bufferSize_ == buffer_.size()) {
        Transform(buffer_.data());
        bufferSize_ = 0u;
      }
    }
  }

  std::string FinishHex() {
    const uint64_t originalBitLength = bitLength_;
    const uint8_t padBegin = 0x80u;
    Update(&padBegin, 1u);
    const uint8_t zero = 0u;
    while (bufferSize_ != 56u) Update(&zero, 1u);
    uint8_t lengthBytes[8]{};
    for (int index = 7; index >= 0; --index) {
      lengthBytes[index] = static_cast<uint8_t>(originalBitLength >> (8 * (7 - index)));
    }
    Update(lengthBytes, sizeof(lengthBytes));

    static constexpr char kHex[] = "0123456789abcdef";
    std::string out;
    out.reserve(64u);
    for (uint32_t word : state_) {
      for (int shift = 28; shift >= 0; shift -= 4) {
        out.push_back(kHex[(word >> shift) & 0x0Fu]);
      }
    }
    return out;
  }

 private:
  static uint32_t RotateRight(uint32_t value, uint32_t bits) {
    return (value >> bits) | (value << (32u - bits));
  }

  void Reset() {
    state_ = {
        0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
        0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
    bufferSize_ = 0u;
    bitLength_ = 0u;
  }

  void Transform(const uint8_t* block) {
    static constexpr std::array<uint32_t, 64> kConstants = {
        0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u,
        0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
        0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u,
        0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
        0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
        0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
        0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
        0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
        0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u,
        0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
        0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u,
        0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
        0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u,
        0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
        0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
        0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u};
    std::array<uint32_t, 64> words{};
    for (size_t index = 0u; index < 16u; ++index) {
      words[index] =
          (static_cast<uint32_t>(block[index * 4u]) << 24u) |
          (static_cast<uint32_t>(block[index * 4u + 1u]) << 16u) |
          (static_cast<uint32_t>(block[index * 4u + 2u]) << 8u) |
          static_cast<uint32_t>(block[index * 4u + 3u]);
    }
    for (size_t index = 16u; index < words.size(); ++index) {
      const uint32_t s0 = RotateRight(words[index - 15u], 7u) ^
                          RotateRight(words[index - 15u], 18u) ^
                          (words[index - 15u] >> 3u);
      const uint32_t s1 = RotateRight(words[index - 2u], 17u) ^
                          RotateRight(words[index - 2u], 19u) ^
                          (words[index - 2u] >> 10u);
      words[index] = words[index - 16u] + s0 + words[index - 7u] + s1;
    }

    uint32_t a = state_[0];
    uint32_t b = state_[1];
    uint32_t c = state_[2];
    uint32_t d = state_[3];
    uint32_t e = state_[4];
    uint32_t f = state_[5];
    uint32_t g = state_[6];
    uint32_t h = state_[7];
    for (size_t index = 0u; index < words.size(); ++index) {
      const uint32_t s1 =
          RotateRight(e, 6u) ^ RotateRight(e, 11u) ^ RotateRight(e, 25u);
      const uint32_t choose = (e & f) ^ ((~e) & g);
      const uint32_t temp1 = h + s1 + choose + kConstants[index] + words[index];
      const uint32_t s0 =
          RotateRight(a, 2u) ^ RotateRight(a, 13u) ^ RotateRight(a, 22u);
      const uint32_t majority = (a & b) ^ (a & c) ^ (b & c);
      const uint32_t temp2 = s0 + majority;
      h = g;
      g = f;
      f = e;
      e = d + temp1;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2;
    }
    state_[0] += a;
    state_[1] += b;
    state_[2] += c;
    state_[3] += d;
    state_[4] += e;
    state_[5] += f;
    state_[6] += g;
    state_[7] += h;
  }

  std::array<uint32_t, 8> state_{};
  std::array<uint8_t, 64> buffer_{};
  size_t bufferSize_ = 0u;
  uint64_t bitLength_ = 0u;
};

std::string Sha256Hex(const std::vector<uint8_t>& bytes) {
  Sha256 hash;
  hash.Update(bytes.data(), bytes.size());
  return hash.FinishHex();
}

bool WriteBytes(const std::filesystem::path& path, const std::vector<uint8_t>& bytes) {
  std::error_code error;
  if (!path.parent_path().empty()) {
    std::filesystem::create_directories(path.parent_path(), error);
    if (error) return false;
  }
  std::ofstream file(path, std::ios::binary | std::ios::trunc);
  if (!file.is_open()) return false;
  if (!bytes.empty()) {
    file.write(reinterpret_cast<const char*>(bytes.data()),
               static_cast<std::streamsize>(bytes.size()));
  }
  file.close();
  return static_cast<bool>(file);
}

template <typename T>
void WriteAt(std::vector<uint8_t>& bytes, uint64_t offset, const T& value) {
  static_assert(std::is_trivially_copyable_v<T>);
  if (offset > bytes.size() || sizeof(T) > bytes.size() - static_cast<size_t>(offset)) {
    return;
  }
  std::memcpy(bytes.data() + static_cast<size_t>(offset), &value, sizeof(T));
}

std::vector<uint8_t> BuildMockMeshPack() {
  const size_t vertexOffset = sizeof(CasimirMeshPackHeader);
  const size_t vertexBytes = 3u * 32u;
  const size_t indexOffset = vertexOffset + vertexBytes;
  const size_t indexBytes = 3u * sizeof(uint32_t);
  const size_t meshletOffset = indexOffset + indexBytes;
  const size_t submeshOffset = meshletOffset + sizeof(CasimirMeshletDesc);
  const size_t fileSize = submeshOffset + sizeof(CasimirSubmeshEntry);
  std::vector<uint8_t> bytes(fileSize, 0u);

  CasimirMeshPackHeader header{};
  header.magic = CASIMIR_CMESHPACK_MAGIC;
  header.version = CASIMIR_CMESHPACK_VERSION;
  header.flags = CASIMIR_MESH_FLAG_RIGHT_HANDED_Y_UP | CASIMIR_MESH_FLAG_UV_TOP_LEFT;
  header.submeshCount = 1u;
  header.meshletCount = 1u;
  header.vertexCount = 3u;
  header.vertexStride = 32u;
  header.globalIndexCount = 3u;
  header.vertexDataOffset = vertexOffset;
  header.vertexDataBytes = vertexBytes;
  header.globalIndexDataOffset = indexOffset;
  header.globalIndexDataBytes = indexBytes;
  header.meshletDescOffset = meshletOffset;
  header.meshletVertexOffset = 0u;
  header.meshletTriOffset = 0u;
  header.submeshTableOffset = submeshOffset;
  WriteAt(bytes, 0u, header);

  const std::array<float, 24> vertices = {
      -0.5f, -0.5f, 0.0f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f,
      0.5f,  -0.5f, 0.0f, 0.0f, 0.0f, 1.0f, 1.0f, 0.0f,
      0.0f,  0.5f,  0.0f, 0.0f, 0.0f, 1.0f, 0.5f, 1.0f,
  };
  std::memcpy(bytes.data() + static_cast<size_t>(header.vertexDataOffset),
              vertices.data(), sizeof(vertices));
  const std::array<uint32_t, 3> indices = {0u, 1u, 2u};
  std::memcpy(bytes.data() + static_cast<size_t>(header.globalIndexDataOffset),
              indices.data(), sizeof(indices));

  CasimirMeshletDesc meshlet{};
  meshlet.vertexOffset = 0u;
  meshlet.triangleOffset = 0u;
  meshlet.vertexCount = 3u;
  meshlet.triangleCount = 1u;
  meshlet.boundCenter[0] = 0.0f;
  meshlet.boundCenter[1] = 0.0f;
  meshlet.boundCenter[2] = 0.0f;
  meshlet.boundRadius = 0.70710678f;
  meshlet.coneApex[2] = 0.5f;
  meshlet.coneAxis[2] = -1.0f;
  meshlet.coneCutoff = -2.0f;
  WriteAt(bytes, header.meshletDescOffset, meshlet);

  CasimirSubmeshEntry submesh{};
  submesh.vertexByteOffset = 0u;
  submesh.vertexCount = 3u;
  submesh.globalIndexByteOffset = 0u;
  submesh.globalIndexCount = 3u;
  submesh.firstMeshlet = 0u;
  submesh.meshletCount = 1u;
  submesh.materialIndex = 0u;
  submesh.aabbMin[0] = -0.5f;
  submesh.aabbMin[1] = -0.5f;
  submesh.aabbMin[2] = 0.0f;
  submesh.aabbMax[0] = 0.5f;
  submesh.aabbMax[1] = 0.5f;
  submesh.aabbMax[2] = 0.0f;
  WriteAt(bytes, submeshOffset, submesh);
  return bytes;
}

std::vector<uint8_t> BuildMockTexturePack() {
  constexpr uint32_t kMipCount = 3u;
  const size_t mipTableOffset = sizeof(CasimirTexPackHeader) + sizeof(CasimirTexEntry);
  const size_t payloadOffset =
      mipTableOffset + kMipCount * sizeof(CasimirTexMipEntry);
  constexpr size_t kMipBytes = 16u;
  std::vector<uint8_t> bytes(payloadOffset + kMipCount * kMipBytes, 0u);

  CasimirTexPackHeader header{};
  header.magic = CASIMIR_CTEXPACK_MAGIC;
  header.version = CASIMIR_CTEXPACK_VERSION;
  header.textureCount = 1u;
  header.mipEntryCount = kMipCount;
  header.textureTableOffset = sizeof(CasimirTexPackHeader);
  header.mipTableOffset = mipTableOffset;
  header.payloadBaseOffset = payloadOffset;
  WriteAt(bytes, 0u, header);

  CasimirTexEntry texture{};
  texture.textureId = 0u;
  texture.width = 4u;
  texture.height = 4u;
  texture.mipLevels = kMipCount;
  texture.arrayLayers = 1u;
  texture.format = kMockBc7SrgbFormat;
  texture.flags = CASIMIR_TEX_FLAG_SRGB;
  texture.firstMipEntry = 0u;
  WriteAt(bytes, header.textureTableOffset, texture);

  const std::array<uint32_t, kMipCount> widths = {4u, 2u, 1u};
  const std::array<uint32_t, kMipCount> heights = {4u, 2u, 1u};
  for (uint32_t mip = 0u; mip < kMipCount; ++mip) {
    CasimirTexMipEntry entry{};
    entry.fileOffset = payloadOffset + static_cast<size_t>(mip) * kMipBytes;
    entry.byteSize = kMipBytes;
    entry.uncompressedSize = kMipBytes;
    entry.rowPitch = 0u;
    entry.width = widths[mip];
    entry.height = heights[mip];
    entry.mipLevel = mip;
    entry.arrayLayer = 0u;
    entry.compression = CASIMIR_TEX_COMPRESSION_NONE;
    WriteAt(bytes, mipTableOffset + static_cast<size_t>(mip) * sizeof(entry), entry);
    for (size_t byte = 0u; byte < kMipBytes; ++byte) {
      bytes[payloadOffset + static_cast<size_t>(mip) * kMipBytes + byte] =
          static_cast<uint8_t>((mip + 1u) * 17u);
    }
  }
  return bytes;
}

bool WaitForCancel(const std::string& requestId) {
  while (true) {
    std::string payload;
    std::string error;
    if (!ReadFrame(payload, error)) return false;
    JsonValue request;
    if (!JsonParser(payload).Parse(request, error)) continue;
    const std::string method = request.Find("method") != nullptr
                                   ? request.Find("method")->AsString()
                                   : std::string();
    const JsonValue* id = request.Find("id");
    const std::string idJson = id ? id->ToJson() : "null";
    if (method != "cancel") {
      SendError(idJson, -32601, "method unavailable while resolve is active");
      continue;
    }
    const JsonValue* params = request.Find("params");
    if (!params || ParamsString(*params, "requestId") != requestId) {
      SendResult(idJson, "{\"ok\":true,\"cancelled\":false}");
      continue;
    }
    SendResult(idJson, "{\"ok\":true,\"cancelled\":true}");
    return true;
  }
}

void HandleResolve(const JsonValue& params, const std::string& idJson) {
  const std::string requestId = ParamsString(params, "requestId");
  const std::string virtualPath = ParamsString(params, "virtualPath");
  const std::string outputDir = ParamsString(params, "outputDir");

  if (requestId.empty() || outputDir.empty() || !IsSafeRelativePath(virtualPath)) {
    SendError(idJson, -32602, "invalid resolve parameters");
    return;
  }
  if (virtualPath == "mock/crash_now") {
    std::_Exit(99);
  }
  if (virtualPath == "mock/slow_cancel") {
    if (!WaitForCancel(requestId)) {
      std::_Exit(98);
    }
    SendResult(idJson, "{\"ok\":true,\"files\":[],\"dependencies\":[],\"meta\":{\"cancelled\":true}}");
    return;
  }
  if (virtualPath == "mock/evil_escape") {
    SendResult(idJson,
               "{\"ok\":true,\"files\":[{\"relPath\":\"../escape.bin\","
               "\"sha256\":\"0000000000000000000000000000000000000000000000000000000000000000\","
               "\"byteSize\":1,\"kind\":\"mesh\"}],\"dependencies\":[],\"meta\":{}}");
    return;
  }

  std::filesystem::path outputPath(outputDir);
  std::vector<uint8_t> bytes;
  std::string relPath;
  std::string kind;
  if (virtualPath == "mock/hall.cmeshpack") {
    relPath = "mock_hall.cmeshpack";
    kind = "cmeshpack";
    bytes = BuildMockMeshPack();
  } else if (virtualPath == "mock/albedo.ctexpack") {
    relPath = "mock_albedo.ctexpack";
    kind = "ctexpack";
    bytes = BuildMockTexturePack();
  } else {
    SendError(idJson, -32004, "asset not found");
    return;
  }
  if (!WriteBytes(outputPath / std::filesystem::path(relPath), bytes)) {
    SendError(idJson, -32005, "failed to write cooked asset");
    return;
  }
  const std::string digest = Sha256Hex(bytes);
  const std::string result =
      "{\"ok\":true,\"files\":[{\"relPath\":\"" + relPath +
      "\",\"sha256\":\"" + digest + "\","
      "\"byteSize\":" + std::to_string(bytes.size()) + ",\"kind\":\"" + kind +
      "\"}],\"dependencies\":[],\"meta\":{}}";
  SendResult(idJson, result);
}

void HandleRequest(const JsonValue& request) {
  const JsonValue* id = request.Find("id");
  const std::string idJson = id ? id->ToJson() : "null";
  const JsonValue* version = request.Find("jsonrpc");
  const JsonValue* methodValue = request.Find("method");
  if (version == nullptr || version->AsString() != "2.0" || methodValue == nullptr ||
      methodValue->type != JsonValue::Type::String) {
    SendError(idJson, -32600, "invalid JSON-RPC 2.0 request");
    return;
  }
  const std::string method = methodValue->stringValue;
  JsonValue emptyParams;
  emptyParams.type = JsonValue::Type::Object;
  const JsonValue* params = request.Find("params");
  if (params == nullptr) params = &emptyParams;

  if (method == "manifest") {
    SendResult(
        idJson,
        "{\"abiVersion\":2,\"providerId\":\"mock\",\"displayName\":\"Casimir Mock Asset Plugin\","
        "\"supportedKinds\":[\"scene\",\"mesh\",\"texture\"],"
        "\"configSchema\":[{\"key\":\"gameDir\",\"type\":\"directory\",\"required\":true}]}");
    return;
  }
  if (method == "probe") {
    SendResult(
        idJson,
        "{\"ok\":true,\"archiveCount\":2,\"assetCount\":4,\"gameVersion\":\"mock-1\","
        "\"error\":\"\"}");
    return;
  }
  if (method == "list") {
    SendResult(
        idJson,
        "{\"items\":["
        "{\"virtualPath\":\"mock/hall.cmeshpack\",\"kind\":\"mesh\",\"sizeHint\":328},"
        "{\"virtualPath\":\"mock/albedo.ctexpack\",\"kind\":\"texture\",\"sizeHint\":260},"
        "{\"virtualPath\":\"mock/evil_escape\",\"kind\":\"mesh\",\"sizeHint\":1},"
        "{\"virtualPath\":\"mock/crash_now\",\"kind\":\"mesh\",\"sizeHint\":1}],"
        "\"nextCursor\":\"\"}");
    return;
  }
  if (method == "resolve") {
    HandleResolve(*params, idJson);
    return;
  }
  if (method == "cancel") {
    SendResult(idJson, "{\"ok\":true,\"cancelled\":true}");
    return;
  }
  SendError(idJson, -32601, "method not found");
}

}  // namespace

int main() {
#if defined(_WIN32)
  _setmode(_fileno(stdin), _O_BINARY);
  _setmode(_fileno(stdout), _O_BINARY);
#endif
  while (true) {
    std::string payload;
    std::string error;
    if (!ReadFrame(payload, error)) {
      if (!error.empty()) {
        std::fprintf(stderr, "mock_asset_plugin: %s\n", error.c_str());
      }
      return error.empty() ? 0 : 2;
    }
    JsonValue request;
    if (!JsonParser(payload).Parse(request, error)) {
      SendError("null", -32700, "parse error");
      continue;
    }
    HandleRequest(request);
  }
}
