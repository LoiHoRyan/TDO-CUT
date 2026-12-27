#ifndef TDOCUT_KEYFRAME_MATH_HPP
#define TDOCUT_KEYFRAME_MATH_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

namespace tdocut::keyframe {

enum class InterpMode {
    Step,
    Linear,
    EaseIn,
    EaseOut,
    EaseInOut,
    CubicBezier,
    Hermite,
    Spring
};

struct CubicBezierControl {
    double x1 = 0.25;
    double y1 = 0.1;
    double x2 = 0.25;
    double y2 = 1.0;

    [[nodiscard]] inline CubicBezierControl clamped() const noexcept {
        const auto safe_x = [](double v) noexcept -> double {
            return std::isfinite(v) ? std::clamp(v, 0.0, 1.0) : 0.5;
        };
        const auto safe_y = [](double v) noexcept -> double {
            return std::isfinite(v) ? std::clamp(v, -4.0, 4.0) : 0.5;
        };
        return CubicBezierControl{safe_x(x1), safe_y(y1), safe_x(x2), safe_y(y2)};
    }
};

struct SpringParams {
    double stiffness = 180.0;
    double damping = 18.0;
    double mass = 1.0;
    double initial_velocity = 0.0;
};

namespace detail {

[[nodiscard]] inline double bezier_sample(double p1, double p2, double u) noexcept {
    // B(u) = 3*(1-u)^2*u*p1 + 3*(1-u)*u^2*p2 + u^3
    const double c = 3.0 * p1;
    const double b = 3.0 * (p2 - p1) - c;
    const double a = 1.0 - c - b;
    return ((a * u + b) * u + c) * u;
}

[[nodiscard]] inline double bezier_derivative(double p1, double p2, double u) noexcept {
    const double c = 3.0 * p1;
    const double b = 3.0 * (p2 - p1) - c;
    const double a = 1.0 - c - b;
    return (3.0 * a * u + 2.0 * b) * u + c;
}

}  // namespace detail

[[nodiscard]] inline double clamp_unit(double t) noexcept {
    if (!std::isfinite(t)) {
        return 0.0;
    }
    return std::clamp(t, 0.0, 1.0);
}

[[nodiscard]] inline double eval_ease_in(double t) noexcept {
    const double u = clamp_unit(t);
    return u * u * u;
}

[[nodiscard]] inline double eval_ease_out(double t) noexcept {
    const double u = 1.0 - clamp_unit(t);
    return 1.0 - u * u * u;
}

[[nodiscard]] inline double eval_ease_in_out(double t) noexcept {
    const double u = clamp_unit(t);
    if (u < 0.5) {
        return 4.0 * u * u * u;
    }
    const double f = -2.0 * u + 2.0;
    return 1.0 - (f * f * f) * 0.5;
}

[[nodiscard]] inline double eval_cubic_bezier(
    double t,
    const CubicBezierControl& control) noexcept {
    const double x_target = clamp_unit(t);
    if (x_target <= 0.0) {
        return 0.0;
    }
    if (x_target >= 1.0) {
        return 1.0;
    }

    const CubicBezierControl c = control.clamped();
    if (std::abs(c.x1 - c.y1) < 1.0e-9 && std::abs(c.x2 - c.y2) < 1.0e-9) {
        return x_target;
    }

    double lo = 0.0;
    double hi = 1.0;
    double u = x_target;

    for (int iter = 0; iter < 12; ++iter) {
        const double x_err = detail::bezier_sample(c.x1, c.x2, u) - x_target;
        if (std::abs(x_err) < 1.0e-7) {
            break;
        }
        if (x_err < 0.0) {
            lo = std::max(lo, u);
        } else {
            hi = std::min(hi, u);
        }
        const double dx = detail::bezier_derivative(c.x1, c.x2, u);
        if (std::abs(dx) > 1.0e-6) {
            const double next_u = u - x_err / dx;
            if (next_u > lo && next_u < hi) {
                u = next_u;
                continue;
            }
        }
        u = 0.5 * (lo + hi);
    }

    return detail::bezier_sample(c.y1, c.y2, u);
}

[[nodiscard]] inline double eval_hermite(
    double p0,
    double out_tangent,
    double p1,
    double in_tangent,
    double t) noexcept {
    const double u = clamp_unit(t);
    const double u2 = u * u;
    const double u3 = u2 * u;
    const double h00 = 2.0 * u3 - 3.0 * u2 + 1.0;
    const double h10 = u3 - 2.0 * u2 + u;
    const double h01 = -2.0 * u3 + 3.0 * u2;
    const double h11 = u3 - u2;
    return h00 * p0 + h10 * out_tangent + h01 * p1 + h11 * in_tangent;
}

[[nodiscard]] inline double compute_clamped_catmull_rom_tangent(
    double prev_val,
    double curr_val,
    double next_val,
    double dt_prev,
    double dt_next) noexcept {
    if (!std::isfinite(prev_val) || !std::isfinite(curr_val) || !std::isfinite(next_val)) {
        return 0.0;
    }
    const double d1 = (dt_prev > 1.0e-9) ? (curr_val - prev_val) / dt_prev : 0.0;
    const double d2 = (dt_next > 1.0e-9) ? (next_val - curr_val) / dt_next : 0.0;
    // Fritsch-Carlson monotonic clamping prevents overshoot at local extrema.
    if (d1 * d2 <= 0.0) {
        return 0.0;
    }
    const double avg = 0.5 * (d1 + d2);
    const double bound = 3.0 * std::min(std::abs(d1), std::abs(d2));
    return std::clamp(avg, -bound, bound);
}

[[nodiscard]] inline double eval_spring_response(
    double elapsed_sec,
    const SpringParams& params) noexcept {
    if (!std::isfinite(elapsed_sec) || elapsed_sec <= 0.0) {
        return 0.0;
    }
    const double mass = std::clamp(std::isfinite(params.mass) ? params.mass : 1.0, 0.05, 100.0);
    const double stiffness = std::clamp(
        std::isfinite(params.stiffness) ? params.stiffness : 180.0, 1.0, 5000.0);
    const double damping = std::clamp(
        std::isfinite(params.damping) ? params.damping : 18.0, 0.1, 1000.0);
    const double v0 = std::clamp(
        std::isfinite(params.initial_velocity) ? params.initial_velocity : 0.0,
        -1.0e6,
        1.0e6);

    const double w0 = std::sqrt(stiffness / mass);
    const double zeta = damping / (2.0 * std::sqrt(stiffness * mass));
    const double t = elapsed_sec;

    // Initial displacement relative to target (1.0) is y(0) = -1.0; y'(0) = v0.
    double disp = 0.0;
    if (zeta < 0.999) {
        const double wd = w0 * std::sqrt(1.0 - zeta * zeta);
        const double env = std::exp(-zeta * w0 * t);
        const double a = -1.0;
        const double b = (v0 + zeta * w0 * a) / wd;
        disp = env * (a * std::cos(wd * t) + b * std::sin(wd * t));
    } else if (zeta <= 1.001) {
        const double env = std::exp(-w0 * t);
        disp = env * (-1.0 + (v0 - w0) * t);
    } else {
        const double sq = std::sqrt(zeta * zeta - 1.0);
        const double r1 = -w0 * (zeta - sq);
        const double r2 = -w0 * (zeta + sq);
        const double c2 = (v0 - r1 * (-1.0)) / (r2 - r1);
        const double c1 = -1.0 - c2;
        disp = c1 * std::exp(r1 * t) + c2 * std::exp(r2 * t);
    }

    return 1.0 + disp;
}

[[nodiscard]] inline double eval_spring_eased(
    double t_norm,
    double duration_sec,
    const SpringParams& params) noexcept {
    const double u = clamp_unit(t_norm);
    if (u <= 0.0) {
        return 0.0;
    }
    if (u >= 1.0) {
        return 1.0;
    }
    const double dur = std::max(1.0e-3, std::isfinite(duration_sec) ? duration_sec : 1.0);
    const double raw = eval_spring_response(u * dur, params);
    const double end_val = eval_spring_response(dur, params);
    // Blend residual error smoothly to 1.0 near u -> 1.0 so endpoints stay exact.
    const double tail = u * u * u;
    return raw + (1.0 - end_val) * tail;
}

struct Keyframe {
    double time = 0.0;
    double value = 0.0;
    InterpMode mode = InterpMode::Linear;
    CubicBezierControl bezier{};
    double in_tangent = 0.0;
    double out_tangent = 0.0;
    SpringParams spring{};
};

class KeyframeTrack {
public:
    void clear() noexcept {
        keys_.clear();
    }

    [[nodiscard]] std::size_t size() const noexcept {
        return keys_.size();
    }

    [[nodiscard]] bool empty() const noexcept {
        return keys_.empty();
    }

    [[nodiscard]] const std::vector<Keyframe>& keyframes() const noexcept {
        return keys_;
    }

    void insert_or_assign(const Keyframe& kf) {
        if (!std::isfinite(kf.time) || !std::isfinite(kf.value)) {
            return;
        }
        for (auto& existing : keys_) {
            if (std::abs(existing.time - kf.time) <= 1.0e-9) {
                existing = kf;
                return;
            }
        }
        keys_.push_back(kf);
        sort();
    }

    bool remove_at(double time, double tolerance = 1.0e-6) {
        const auto it = std::find_if(keys_.begin(), keys_.end(), [&](const Keyframe& k) noexcept {
            return std::abs(k.time - time) <= tolerance;
        });
        if (it == keys_.end()) {
            return false;
        }
        keys_.erase(it);
        return true;
    }

    void sort() {
        std::sort(keys_.begin(), keys_.end(), [](const Keyframe& a, const Keyframe& b) noexcept {
            return a.time < b.time;
        });
    }

    void recompute_smooth_tangents() noexcept {
        const std::size_t n = keys_.size();
        if (n < 2) {
            return;
        }
        for (std::size_t i = 0; i < n; ++i) {
            if (i == 0) {
                const double dt = std::max(1.0e-9, keys_[1].time - keys_[0].time);
                const double slope = (keys_[1].value - keys_[0].value) / dt;
                keys_[0].in_tangent = slope;
                keys_[0].out_tangent = slope;
            } else if (i + 1 == n) {
                const double dt = std::max(1.0e-9, keys_[n - 1].time - keys_[n - 2].time);
                const double slope = (keys_[n - 1].value - keys_[n - 2].value) / dt;
                keys_[n - 1].in_tangent = slope;
                keys_[n - 1].out_tangent = slope;
            } else {
                const double t = compute_clamped_catmull_rom_tangent(
                    keys_[i - 1].value,
                    keys_[i].value,
                    keys_[i + 1].value,
                    keys_[i].time - keys_[i - 1].time,
                    keys_[i + 1].time - keys_[i].time);
                keys_[i].in_tangent = t;
                keys_[i].out_tangent = t;
            }
        }
    }

    [[nodiscard]] double evaluate(double time) const noexcept {
        if (keys_.empty() || !std::isfinite(time)) {
            return 0.0;
        }
        if (time <= keys_.front().time) {
            return keys_.front().value;
        }
        if (time >= keys_.back().time) {
            return keys_.back().value;
        }

        const auto upper = std::upper_bound(
            keys_.begin(),
            keys_.end(),
            time,
            [](double t, const Keyframe& k) noexcept { return t < k.time; });
        const std::size_t idx1 = static_cast<std::size_t>(upper - keys_.begin());
        const Keyframe& k0 = keys_[idx1 - 1];
        const Keyframe& k1 = keys_[idx1];

        const double dt = k1.time - k0.time;
        if (dt <= 1.0e-12) {
            return k1.value;
        }
        const double u = clamp_unit((time - k0.time) / dt);

        switch (k0.mode) {
            case InterpMode::Step:
                return k0.value;
            case InterpMode::Linear:
                return k0.value + (k1.value - k0.value) * u;
            case InterpMode::EaseIn:
                return k0.value + (k1.value - k0.value) * eval_ease_in(u);
            case InterpMode::EaseOut:
                return k0.value + (k1.value - k0.value) * eval_ease_out(u);
            case InterpMode::EaseInOut:
                return k0.value + (k1.value - k0.value) * eval_ease_in_out(u);
            case InterpMode::CubicBezier: {
                const double e = eval_cubic_bezier(u, k0.bezier);
                return k0.value + (k1.value - k0.value) * e;
            }
            case InterpMode::Hermite:
                return eval_hermite(
                    k0.value,
                    k0.out_tangent * dt,
                    k1.value,
                    k1.in_tangent * dt,
                    u);
            case InterpMode::Spring: {
                const double e = eval_spring_eased(u, dt, k0.spring);
                return k0.value + (k1.value - k0.value) * e;
            }
        }
        return k0.value + (k1.value - k0.value) * u;
    }

    [[nodiscard]] double evaluate_clamped(
        double time,
        double min_val,
        double max_val) const noexcept {
        if (!std::isfinite(min_val) || !std::isfinite(max_val)) {
            return evaluate(time);
        }
        const double lo = std::min(min_val, max_val);
        const double hi = std::max(min_val, max_val);
        return std::clamp(evaluate(time), lo, hi);
    }

private:
    std::vector<Keyframe> keys_;
};

}  // namespace tdocut::keyframe

#endif  // TDOCUT_KEYFRAME_MATH_HPP
