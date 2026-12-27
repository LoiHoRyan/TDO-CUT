#ifndef TDOCUT_LUT_LOADER_HPP
#define TDOCUT_LUT_LOADER_HPP

#include <algorithm>
#include <array>
#include <charconv>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace tdocut::lut {

struct RgbF {
    float r = 0.0F;
    float g = 0.0F;
    float b = 0.0F;
};

struct CubeLutSummary {
    bool valid = false;
    int lut_size = 0;
    std::size_t entry_count = 0;
    double warmth_shift = 0.0;
    double brightness_shift = 0.0;
    double contrast_shift = 0.0;
};

namespace detail {

inline std::string_view trim_ascii(std::string_view sv) noexcept {
    while (!sv.empty()) {
        const char ch = sv.front();
        if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') {
            sv.remove_prefix(1);
        } else {
            break;
        }
    }
    while (!sv.empty()) {
        const char ch = sv.back();
        if (ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n') {
            sv.remove_suffix(1);
        } else {
            break;
        }
    }
    return sv;
}

inline bool split_tokens_3(
    std::string_view line,
    std::array<std::string_view, 3>& out_tokens) noexcept {
    std::size_t count = 0;
    std::size_t pos = 0;
    while (pos < line.size()) {
        while (pos < line.size() && (line[pos] == ' ' || line[pos] == '\t')) {
            ++pos;
        }
        if (pos >= line.size()) {
            break;
        }
        std::size_t end = pos;
        while (end < line.size() && line[end] != ' ' && line[end] != '\t') {
            ++end;
        }
        if (count >= 3) {
            return false;
        }
        out_tokens[count++] = line.substr(pos, end - pos);
        pos = end;
    }
    return count == 3;
}

inline bool parse_float_sv(std::string_view sv, float& out_val) noexcept {
    sv = trim_ascii(sv);
    if (sv.empty()) {
        return false;
    }
    float val = 0.0F;
    const char* begin = sv.data();
    const char* end = sv.data() + sv.size();
    const auto res = std::from_chars(begin, end, val);
    if (res.ec != std::errc() || res.ptr != end || !std::isfinite(val)) {
        return false;
    }
    out_val = val;
    return true;
}

inline bool parse_int_sv(std::string_view sv, int& out_val) noexcept {
    sv = trim_ascii(sv);
    if (sv.empty()) {
        return false;
    }
    int val = 0;
    const char* begin = sv.data();
    const char* end = sv.data() + sv.size();
    const auto res = std::from_chars(begin, end, val);
    if (res.ec != std::errc() || res.ptr != end) {
        return false;
    }
    out_val = val;
    return true;
}

inline std::uint8_t clamp_to_u8(double value) noexcept {
    if (!std::isfinite(value)) return 0;
    const long rounded = std::lround(std::clamp(value, 0.0, 255.0));
    return static_cast<std::uint8_t>(std::clamp(rounded, 0L, 255L));
}

inline float lerp_f(float a, float b, float t) noexcept {
    return a + (b - a) * t;
}

}  // namespace detail

class CubeLut3D {
public:
    std::string title;
    int lut_size = 0;
    std::array<float, 3> domain_min{0.0F, 0.0F, 0.0F};
    std::array<float, 3> domain_max{1.0F, 1.0F, 1.0F};
    std::vector<RgbF> table;

    [[nodiscard]] bool valid() const noexcept {
        if (lut_size < 2 || lut_size > 65) {
            return false;
        }
        const std::size_t n = static_cast<std::size_t>(lut_size);
        if (table.size() != n * n * n) {
            return false;
        }
        for (std::size_t c = 0; c < 3; ++c) {
            if (!std::isfinite(domain_min[c]) ||
                !std::isfinite(domain_max[c]) ||
                domain_max[c] <= domain_min[c]) {
                return false;
            }
        }
        return true;
    }

    [[nodiscard]] const RgbF& at(int r_idx, int g_idx, int b_idx) const noexcept {
        const std::size_t n = static_cast<std::size_t>(lut_size);
        const std::size_t ri = static_cast<std::size_t>(std::clamp(r_idx, 0, lut_size - 1));
        const std::size_t gi = static_cast<std::size_t>(std::clamp(g_idx, 0, lut_size - 1));
        const std::size_t bi = static_cast<std::size_t>(std::clamp(b_idx, 0, lut_size - 1));
        return table[(bi * n + gi) * n + ri];
    }

    [[nodiscard]] RgbF sample_trilinear(float r, float g, float b) const noexcept {
        const float safe_r = std::isfinite(r) ? r : 0.0F;
        const float safe_g = std::isfinite(g) ? g : 0.0F;
        const float safe_b = std::isfinite(b) ? b : 0.0F;
        if (!valid()) {
            return RgbF{
                std::clamp(safe_r, 0.0F, 1.0F),
                std::clamp(safe_g, 0.0F, 1.0F),
                std::clamp(safe_b, 0.0F, 1.0F)
            };
        }

        const auto norm_channel = [](float val, float dmin, float dmax) noexcept -> float {
            const float lo = std::isfinite(dmin) ? dmin : 0.0F;
            const float hi = std::isfinite(dmax) ? dmax : 1.0F;
            const float span = hi - lo;
            if (!std::isfinite(span) || span <= 1.0e-7F) {
                return std::clamp(val, 0.0F, 1.0F);
            }
            return std::clamp((val - lo) / span, 0.0F, 1.0F);
        };
        const float nr = norm_channel(safe_r, domain_min[0], domain_max[0]);
        const float ng = norm_channel(safe_g, domain_min[1], domain_max[1]);
        const float nb = norm_channel(safe_b, domain_min[2], domain_max[2]);

        const float max_idx = static_cast<float>(lut_size - 1);
        const float rf = nr * max_idx;
        const float gf = ng * max_idx;
        const float bf = nb * max_idx;

        const int r0 = std::min(static_cast<int>(std::floor(rf)), lut_size - 1);
        const int g0 = std::min(static_cast<int>(std::floor(gf)), lut_size - 1);
        const int b0 = std::min(static_cast<int>(std::floor(bf)), lut_size - 1);
        const int r1 = std::min(r0 + 1, lut_size - 1);
        const int g1 = std::min(g0 + 1, lut_size - 1);
        const int b1 = std::min(b0 + 1, lut_size - 1);

        const float dr = rf - static_cast<float>(r0);
        const float dg = gf - static_cast<float>(g0);
        const float db = bf - static_cast<float>(b0);

        const RgbF& c000 = at(r0, g0, b0);
        const RgbF& c100 = at(r1, g0, b0);
        const RgbF& c010 = at(r0, g1, b0);
        const RgbF& c110 = at(r1, g1, b0);
        const RgbF& c001 = at(r0, g0, b1);
        const RgbF& c101 = at(r1, g0, b1);
        const RgbF& c011 = at(r0, g1, b1);
        const RgbF& c111 = at(r1, g1, b1);

        const auto interp_channel = [&](auto getter) noexcept -> float {
            const float c00 = detail::lerp_f(getter(c000), getter(c100), dr);
            const float c10 = detail::lerp_f(getter(c010), getter(c110), dr);
            const float c01 = detail::lerp_f(getter(c001), getter(c101), dr);
            const float c11 = detail::lerp_f(getter(c011), getter(c111), dr);
            const float c0 = detail::lerp_f(c00, c10, dg);
            const float c1 = detail::lerp_f(c01, c11, dg);
            return std::clamp(detail::lerp_f(c0, c1, db), 0.0F, 1.0F);
        };

        return RgbF{
            interp_channel([](const RgbF& p) noexcept { return p.r; }),
            interp_channel([](const RgbF& p) noexcept { return p.g; }),
            interp_channel([](const RgbF& p) noexcept { return p.b; })
        };
    }

    [[nodiscard]] RgbF sample_tetrahedral(float r, float g, float b) const noexcept {
        if (!valid()) {
            return sample_trilinear(r, g, b);
        }

        const float safe_r = std::isfinite(r) ? r : 0.0F;
        const float safe_g = std::isfinite(g) ? g : 0.0F;
        const float safe_b = std::isfinite(b) ? b : 0.0F;
        const auto norm_channel = [](float val, float dmin, float dmax) noexcept -> float {
            const float lo = std::isfinite(dmin) ? dmin : 0.0F;
            const float hi = std::isfinite(dmax) ? dmax : 1.0F;
            const float span = hi - lo;
            if (!std::isfinite(span) || span <= 1.0e-7F) {
                return std::clamp(val, 0.0F, 1.0F);
            }
            return std::clamp((val - lo) / span, 0.0F, 1.0F);
        };
        const float nr = norm_channel(safe_r, domain_min[0], domain_max[0]);
        const float ng = norm_channel(safe_g, domain_min[1], domain_max[1]);
        const float nb = norm_channel(safe_b, domain_min[2], domain_max[2]);

        const float max_idx = static_cast<float>(lut_size - 1);
        const float rf = nr * max_idx;
        const float gf = ng * max_idx;
        const float bf = nb * max_idx;

        const int r0 = std::min(static_cast<int>(std::floor(rf)), lut_size - 1);
        const int g0 = std::min(static_cast<int>(std::floor(gf)), lut_size - 1);
        const int b0 = std::min(static_cast<int>(std::floor(bf)), lut_size - 1);
        const int r1 = std::min(r0 + 1, lut_size - 1);
        const int g1 = std::min(g0 + 1, lut_size - 1);
        const int b1 = std::min(b0 + 1, lut_size - 1);

        const float dr = rf - static_cast<float>(r0);
        const float dg = gf - static_cast<float>(g0);
        const float db = bf - static_cast<float>(b0);

        const RgbF& c000 = at(r0, g0, b0);
        const RgbF& c111 = at(r1, g1, b1);

        float w0 = 0.0F, w1 = 0.0F, w2 = 0.0F, w3 = 0.0F;
        RgbF v1{}, v2{};
        if (dr >= dg) {
            if (dg >= db) {
                w0 = 1.0F - dr; w1 = dr - dg; w2 = dg - db; w3 = db;
                v1 = at(r1, g0, b0); v2 = at(r1, g1, b0);
            } else if (dr >= db) {
                w0 = 1.0F - dr; w1 = dr - db; w2 = db - dg; w3 = dg;
                v1 = at(r1, g0, b0); v2 = at(r1, g0, b1);
            } else {
                w0 = 1.0F - db; w1 = db - dr; w2 = dr - dg; w3 = dg;
                v1 = at(r0, g0, b1); v2 = at(r1, g0, b1);
            }
        } else {
            if (db >= dg) {
                w0 = 1.0F - db; w1 = db - dg; w2 = dg - dr; w3 = dr;
                v1 = at(r0, g0, b1); v2 = at(r0, g1, b1);
            } else if (db >= dr) {
                w0 = 1.0F - dg; w1 = dg - db; w2 = db - dr; w3 = dr;
                v1 = at(r0, g1, b0); v2 = at(r0, g1, b1);
            } else {
                w0 = 1.0F - dg; w1 = dg - dr; w2 = dr - db; w3 = db;
                v1 = at(r0, g1, b0); v2 = at(r1, g1, b0);
            }
        }

        return RgbF{
            std::clamp(w0 * c000.r + w1 * v1.r + w2 * v2.r + w3 * c111.r, 0.0F, 1.0F),
            std::clamp(w0 * c000.g + w1 * v1.g + w2 * v2.g + w3 * c111.g, 0.0F, 1.0F),
            std::clamp(w0 * c000.b + w1 * v1.b + w2 * v2.b + w3 * c111.b, 0.0F, 1.0F)
        };
    }

    bool apply_rgba(
        std::uint8_t* rgba,
        std::size_t pixel_count,
        float intensity = 1.0F,
        bool tetrahedral = false) const noexcept {
        if (!valid() || rgba == nullptr || pixel_count == 0) {
            return false;
        }
        const float blend = std::clamp(std::isfinite(intensity) ? intensity : 1.0F, 0.0F, 1.0F);
        for (std::size_t i = 0; i < pixel_count; ++i) {
            const std::size_t off = i * 4;
            const float sr = static_cast<float>(rgba[off + 0]) / 255.0F;
            const float sg = static_cast<float>(rgba[off + 1]) / 255.0F;
            const float sb = static_cast<float>(rgba[off + 2]) / 255.0F;

            const RgbF mapped = tetrahedral
                ? sample_tetrahedral(sr, sg, sb)
                : sample_trilinear(sr, sg, sb);

            rgba[off + 0] = detail::clamp_to_u8((sr + (mapped.r - sr) * blend) * 255.0);
            rgba[off + 1] = detail::clamp_to_u8((sg + (mapped.g - sg) * blend) * 255.0);
            rgba[off + 2] = detail::clamp_to_u8((sb + (mapped.b - sb) * blend) * 255.0);
        }
        return true;
    }

    [[nodiscard]] CubeLutSummary summarize() const noexcept {
        CubeLutSummary out;
        out.valid = valid();
        out.lut_size = lut_size;
        out.entry_count = table.size();
        if (!out.valid || table.empty()) {
            return out;
        }

        double sum_rb = 0.0;
        double sum_luma = 0.0;
        const double first_luma = 0.2126 * table[0].r + 0.7152 * table[0].g + 0.0722 * table[0].b;
        double min_luma = first_luma;
        double max_luma = first_luma;
        for (const RgbF& p : table) {
            sum_rb += static_cast<double>(p.r) - static_cast<double>(p.b);
            const double luma = 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b;
            sum_luma += luma;
            min_luma = std::min(min_luma, luma);
            max_luma = std::max(max_luma, luma);
        }
        const double inv_n = 1.0 / static_cast<double>(table.size());
        out.warmth_shift = sum_rb * inv_n;
        out.brightness_shift = (sum_luma * inv_n) - 0.5;
        out.contrast_shift = (max_luma - min_luma) - 1.0;
        return out;
    }
};

struct LutParseResult {
    bool ok = false;
    std::string error;
    CubeLut3D lut;
};

inline LutParseResult parse_cube_lut(std::string_view cube_text) {
    LutParseResult res;
    if (cube_text.empty()) {
        res.error = "Cube LUT text is empty.";
        return res;
    }

    CubeLut3D lut;
    std::size_t pos = 0;
    std::size_t line_no = 0;

    while (pos < cube_text.size()) {
        std::size_t nl = cube_text.find('\n', pos);
        if (nl == std::string_view::npos) {
            nl = cube_text.size();
        }
        ++line_no;
        std::string_view line = cube_text.substr(pos, nl - pos);
        pos = nl + 1;

        const std::size_t comment_pos = line.find('#');
        if (comment_pos != std::string_view::npos) {
            line = line.substr(0, comment_pos);
        }
        line = detail::trim_ascii(line);
        if (line.empty()) {
            continue;
        }

        if (line.rfind("TITLE", 0) == 0 && (line.size() == 5 || line[5] == ' ' || line[5] == '\t')) {
            std::string_view rest = detail::trim_ascii(line.substr(5));
            if (rest.size() >= 2 && rest.front() == '"' && rest.back() == '"') {
                rest = rest.substr(1, rest.size() - 2);
            }
            lut.title.assign(rest);
            continue;
        }

        if (line.rfind("LUT_3D_SIZE", 0) == 0 &&
            (line.size() > 11 && (line[11] == ' ' || line[11] == '\t'))) {
            int sz = 0;
            if (!detail::parse_int_sv(line.substr(11), sz) || sz < 2 || sz > 65) {
                res.error = "Invalid LUT_3D_SIZE on line " + std::to_string(line_no);
                return res;
            }
            if (lut.lut_size != 0) {
                res.error = "Duplicate LUT_3D_SIZE on line " + std::to_string(line_no);
                return res;
            }
            lut.lut_size = sz;
            const std::size_t n = static_cast<std::size_t>(sz);
            lut.table.reserve(n * n * n);
            continue;
        }

        if (line.rfind("DOMAIN_MIN", 0) == 0 &&
            (line.size() > 10 && (line[10] == ' ' || line[10] == '\t'))) {
            std::array<std::string_view, 3> tok{};
            if (!detail::split_tokens_3(detail::trim_ascii(line.substr(10)), tok) ||
                !detail::parse_float_sv(tok[0], lut.domain_min[0]) ||
                !detail::parse_float_sv(tok[1], lut.domain_min[1]) ||
                !detail::parse_float_sv(tok[2], lut.domain_min[2])) {
                res.error = "Invalid DOMAIN_MIN on line " + std::to_string(line_no);
                return res;
            }
            continue;
        }

        if (line.rfind("DOMAIN_MAX", 0) == 0 &&
            (line.size() > 10 && (line[10] == ' ' || line[10] == '\t'))) {
            std::array<std::string_view, 3> tok{};
            if (!detail::split_tokens_3(detail::trim_ascii(line.substr(10)), tok) ||
                !detail::parse_float_sv(tok[0], lut.domain_max[0]) ||
                !detail::parse_float_sv(tok[1], lut.domain_max[1]) ||
                !detail::parse_float_sv(tok[2], lut.domain_max[2])) {
                res.error = "Invalid DOMAIN_MAX on line " + std::to_string(line_no);
                return res;
            }
            continue;
        }

        if (line.rfind("LUT_1D_SIZE", 0) == 0) {
            res.error = "1D LUTs are not supported; expected LUT_3D_SIZE.";
            return res;
        }

        std::array<std::string_view, 3> rgb_tok{};
        RgbF entry{};
        if (!detail::split_tokens_3(line, rgb_tok) ||
            !detail::parse_float_sv(rgb_tok[0], entry.r) ||
            !detail::parse_float_sv(rgb_tok[1], entry.g) ||
            !detail::parse_float_sv(rgb_tok[2], entry.b)) {
            res.error = "Malformed LUT entry on line " + std::to_string(line_no);
            return res;
        }
        lut.table.push_back(entry);
    }

    if (lut.lut_size < 2) {
        res.error = "Missing LUT_3D_SIZE header.";
        return res;
    }
    const std::size_t expected =
        static_cast<std::size_t>(lut.lut_size) *
        static_cast<std::size_t>(lut.lut_size) *
        static_cast<std::size_t>(lut.lut_size);
    if (lut.table.size() != expected) {
        res.error = "LUT entry count mismatch: expected " +
                    std::to_string(expected) + ", got " +
                    std::to_string(lut.table.size());
        return res;
    }
    if (!lut.valid()) {
        res.error = "Invalid DOMAIN_MIN/DOMAIN_MAX bounds.";
        return res;
    }

    res.ok = true;
    res.lut = std::move(lut);
    return res;
}

}  // namespace tdocut::lut

#endif  // TDOCUT_LUT_LOADER_HPP
