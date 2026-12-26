#pragma once

#include <cstdint>
#include <stdexcept>
#include <string>
#include <vector>

namespace web3d {

inline uint32_t crc32_ieee(const uint8_t* data, size_t length) {
  static uint32_t table[256] = {};
  static bool ready = false;
  if (!ready) {
    for (uint32_t i = 0; i < 256; ++i) {
      uint32_t value = i;
      for (int bit = 0; bit < 8; ++bit) {
        value = (value & 1u) ? (0xedb88320u ^ (value >> 1)) : (value >> 1);
      }
      table[i] = value;
    }
    ready = true;
  }
  uint32_t crc = 0xffffffffu;
  for (size_t i = 0; i < length; ++i) crc = table[(crc ^ data[i]) & 0xffu] ^ (crc >> 8);
  return crc ^ 0xffffffffu;
}

namespace detail {

struct BitReader {
  const uint8_t* data;
  size_t length;
  size_t byte_pos = 0;
  uint32_t bit_buffer = 0;
  int bit_count = 0;

  int bit() {
    if (bit_count == 0) {
      if (byte_pos >= length) throw std::runtime_error("raw deflate: unexpected end of input");
      bit_buffer = data[byte_pos++];
      bit_count = 8;
    }
    const int value = static_cast<int>(bit_buffer & 1u);
    bit_buffer >>= 1;
    --bit_count;
    return value;
  }

  uint32_t bits(int count) {
    uint32_t value = 0;
    for (int i = 0; i < count; ++i) value |= static_cast<uint32_t>(bit()) << i;
    return value;
  }

  void align_to_byte() {
    bit_buffer = 0;
    bit_count = 0;
  }

  uint8_t aligned_byte() {
    if (byte_pos >= length) throw std::runtime_error("raw deflate: unexpected end of stored block");
    return data[byte_pos++];
  }
};

// RFC1951 canonical Huffman decoder (bit-by-bit, max 15 bits).
struct Huffman {
  int count[16] = {};
  int first[16] = {};
  std::vector<int> symbols;

  void build(const uint8_t* lengths, int count_of_symbols) {
    count[0] = 0;
    first[0] = 0;
    for (int len = 1; len <= 15; ++len) count[len] = 0;
    for (int i = 0; i < count_of_symbols; ++i) {
      if (lengths[i] > 15) throw std::runtime_error("raw deflate: invalid code length");
      ++count[lengths[i]];
    }
    int left = 1;
    for (int len = 1; len <= 15; ++len) {
      left <<= 1;
      left -= count[len];
      if (left < 0) throw std::runtime_error("raw deflate: oversubscribed Huffman tree");
      first[len] = left;
    }
    int offsets[16] = {};
    for (int len = 2; len <= 15; ++len) offsets[len] = offsets[len - 1] + count[len - 1];
    symbols.resize(static_cast<size_t>(count_of_symbols));
    for (int i = 0; i < count_of_symbols; ++i) {
      const int len = lengths[i];
      if (len > 0) symbols[static_cast<size_t>(offsets[len]++)] = i;
    }
  }

  int decode(BitReader& reader) const {
    int code = 0;
    int first_code = 0;
    int index = 0;
    for (int len = 1; len <= 15; ++len) {
      code |= reader.bit();
      const int n = count[len];
      if (code - first_code < n) return symbols[static_cast<size_t>(index + code - first_code)];
      index += n;
      first_code = (first_code + n) << 1;
      code <<= 1;
    }
    throw std::runtime_error("raw deflate: invalid Huffman code");
  }
};

const int LENGTH_BASE[29] = {
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27,
  31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
};
const int LENGTH_EXTRA[29] = {
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2,
  2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
};
const int DIST_BASE[30] = {
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129,
  193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
};
const int DIST_EXTRA[30] = {
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6,
  6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
};
const int CL_ORDER[19] = {
  16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
};

}  // namespace detail

/** 自包含 RFC1951 RAW DEFLATE 解压（无 zlib 符号依赖，Node 与 Electron 通用）。 */
inline std::vector<uint8_t> inflate_raw(const uint8_t* data, size_t length) {
  using namespace detail;
  BitReader reader{data, length, 0, 0, 0};
  std::vector<uint8_t> output;
  bool final_block = false;

  while (!final_block) {
    final_block = reader.bit() != 0;
    const int type = static_cast<int>(reader.bits(2));
    if (type == 0) {
      reader.align_to_byte();
      const uint16_t len = static_cast<uint16_t>(reader.aligned_byte())
        | (static_cast<uint16_t>(reader.aligned_byte()) << 8);
      const uint16_t nlen = static_cast<uint16_t>(reader.aligned_byte())
        | (static_cast<uint16_t>(reader.aligned_byte()) << 8);
      if ((len ^ 0xffffu) != nlen) throw std::runtime_error("raw deflate: stored block length mismatch");
      for (uint16_t i = 0; i < len; ++i) output.push_back(reader.aligned_byte());
      continue;
    }
    if (type == 3) throw std::runtime_error("raw deflate: reserved block type");

    Huffman literals;
    Huffman distances;
    if (type == 1) {
      uint8_t lit_lengths[288];
      for (int i = 0; i <= 143; ++i) lit_lengths[i] = 8;
      for (int i = 144; i <= 255; ++i) lit_lengths[i] = 9;
      for (int i = 256; i <= 279; ++i) lit_lengths[i] = 7;
      for (int i = 280; i <= 287; ++i) lit_lengths[i] = 8;
      literals.build(lit_lengths, 288);
      uint8_t dist_lengths[32] = {};
      for (int i = 0; i < 32; ++i) dist_lengths[i] = 5;
      distances.build(dist_lengths, 32);
    } else {
      const int hlit = static_cast<int>(reader.bits(5)) + 257;
      const int hdist = static_cast<int>(reader.bits(5)) + 1;
      const int hclen = static_cast<int>(reader.bits(4)) + 4;
      uint8_t cl_lengths[19] = {};
      for (int i = 0; i < hclen; ++i) cl_lengths[CL_ORDER[i]] = static_cast<uint8_t>(reader.bits(3));
      Huffman code_lengths;
      code_lengths.build(cl_lengths, 19);
      uint8_t lengths[320] = {};
      int index = 0;
      while (index < hlit + hdist) {
        const int symbol = code_lengths.decode(reader);
        if (symbol < 16) {
          lengths[index++] = static_cast<uint8_t>(symbol);
        } else if (symbol == 16) {
          if (index == 0) throw std::runtime_error("raw deflate: repeat without previous length");
          const uint8_t previous = lengths[index - 1];
          int repeat = 3 + static_cast<int>(reader.bits(2));
          while (repeat-- > 0 && index < hlit + hdist) lengths[index++] = previous;
        } else if (symbol == 17) {
          int repeat = 3 + static_cast<int>(reader.bits(3));
          while (repeat-- > 0 && index < hlit + hdist) lengths[index++] = 0;
        } else if (symbol == 18) {
          int repeat = 11 + static_cast<int>(reader.bits(7));
          while (repeat-- > 0 && index < hlit + hdist) lengths[index++] = 0;
        } else {
          throw std::runtime_error("raw deflate: invalid code-length symbol");
        }
      }
      literals.build(lengths, hlit);
      distances.build(lengths + hlit, hdist);
    }

    while (true) {
      const int symbol = literals.decode(reader);
      if (symbol < 256) {
        output.push_back(static_cast<uint8_t>(symbol));
        continue;
      }
      if (symbol == 256) break;
      const int length_index = symbol - 257;
      if (length_index < 0 || length_index >= 29) throw std::runtime_error("raw deflate: invalid length symbol");
      const size_t match_len = static_cast<size_t>(LENGTH_BASE[length_index] + static_cast<int>(reader.bits(LENGTH_EXTRA[length_index])));
      const int dist_symbol = distances.decode(reader);
      if (dist_symbol < 0 || dist_symbol >= 30) throw std::runtime_error("raw deflate: invalid distance symbol");
      const size_t distance = static_cast<size_t>(DIST_BASE[dist_symbol] + static_cast<int>(reader.bits(DIST_EXTRA[dist_symbol])));
      if (distance == 0 || distance > output.size()) throw std::runtime_error("raw deflate: distance exceeds output");
      const size_t start = output.size() - distance;
      for (size_t i = 0; i < match_len; ++i) output.push_back(output[start + i]);
    }
  }
  return output;
}

}  // namespace web3d
