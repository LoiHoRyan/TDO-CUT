"""Pure-Python RGBA8 RGB/Rec.709 Luma histogram, parade scope, and broadcast legality analyzer."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Sequence


@dataclass(frozen=True)
class VideoScopeSummary:
    valid: bool
    pixel_count: int
    mean_luma: float
    mean_r: float
    mean_g: float
    mean_b: float
    p5_luma: float
    p50_luma: float
    p95_luma: float
    clipped_white_pct: float
    crushed_black_pct: float
    broadcast_legal_pct: float


@dataclass(frozen=True)
class ParadeColumn:
    r_min: int
    r_max: int
    r_avg: float
    g_min: int
    g_max: int
    g_avg: float
    b_min: int
    b_max: int
    b_avg: float
    luma_avg: float


@dataclass(frozen=True)
class RgbaScopeAnalysis:
    red_hist: List[int]
    green_hist: List[int]
    blue_hist: List[int]
    luma_hist: List[int]
    summary: VideoScopeSummary
    parade: List[ParadeColumn]

    def to_dict(self) -> Dict[str, object]:
        return {
            "summary": {
                "valid": self.summary.valid,
                "pixel_count": self.summary.pixel_count,
                "mean_luma": round(self.summary.mean_luma, 3),
                "mean_r": round(self.summary.mean_r, 3),
                "mean_g": round(self.summary.mean_g, 3),
                "mean_b": round(self.summary.mean_b, 3),
                "p5_luma": self.summary.p5_luma,
                "p50_luma": self.summary.p50_luma,
                "p95_luma": self.summary.p95_luma,
                "clipped_white_pct": round(self.summary.clipped_white_pct, 3),
                "crushed_black_pct": round(self.summary.crushed_black_pct, 3),
                "broadcast_legal_pct": round(self.summary.broadcast_legal_pct, 3),
            },
            "red_hist": self.red_hist,
            "green_hist": self.green_hist,
            "blue_hist": self.blue_hist,
            "luma_hist": self.luma_hist,
            "parade": [
                {
                    "r_min": c.r_min,
                    "r_max": c.r_max,
                    "r_avg": round(c.r_avg, 2),
                    "g_min": c.g_min,
                    "g_max": c.g_max,
                    "g_avg": round(c.g_avg, 2),
                    "b_min": c.b_min,
                    "b_max": c.b_max,
                    "b_avg": round(c.b_avg, 2),
                    "luma_avg": round(c.luma_avg, 2),
                }
                for c in self.parade
            ],
        }


def rec709_luma_u8(r: int, g: int, b: int) -> int:
    y = int(round(0.2126 * r + 0.7152 * g + 0.0722 * b))
    return 0 if y < 0 else (255 if y > 255 else y)


def _percentile_from_hist(hist: Sequence[int], total_pixels: int, pct: float) -> float:
    if total_pixels <= 0:
        return 0.0
    clamped = max(0.0, min(1.0, float(pct)))
    target = clamped * (total_pixels - 1)
    cumulative = 0
    for idx, count in enumerate(hist):
        cumulative += count
        if cumulative > target:
            return float(idx)
    return 255.0


def analyze_rgba_scopes(
    rgba: bytes | bytearray | memoryview,
    width: int,
    height: int,
    parade_columns: int = 32,
) -> RgbaScopeAnalysis:
    red = [0] * 256
    green = [0] * 256
    blue = [0] * 256
    luma = [0] * 256

    if width <= 0 or height <= 0:
        raise ValueError(f"width and height must be positive, got {width}x{height}")
    total = width * height
    expected_len = total * 4
    if len(rgba) < expected_len:
        raise ValueError(f"Expected at least {expected_len} RGBA bytes, got {len(rgba)}")

    sum_r = 0
    sum_g = 0
    sum_b = 0
    sum_y = 0
    clipped_white = 0
    crushed_black = 0
    legal_count = 0

    view = memoryview(rgba)[:expected_len]
    for off in range(0, expected_len, 4):
        r = view[off]
        g = view[off + 1]
        b = view[off + 2]
        y = rec709_luma_u8(r, g, b)

        red[r] += 1
        green[g] += 1
        blue[b] += 1
        luma[y] += 1

        sum_r += r
        sum_g += g
        sum_b += b
        sum_y += y

        if r >= 250 or g >= 250 or b >= 250 or y >= 250:
            clipped_white += 1
        if y <= 10:
            crushed_black += 1
        if (
            16 <= y <= 235
            and 16 <= r <= 235
            and 16 <= g <= 235
            and 16 <= b <= 235
        ):
            legal_count += 1

    inv_n = 100.0 / float(total)
    summary = VideoScopeSummary(
        valid=True,
        pixel_count=total,
        mean_luma=sum_y / float(total),
        mean_r=sum_r / float(total),
        mean_g=sum_g / float(total),
        mean_b=sum_b / float(total),
        p5_luma=_percentile_from_hist(luma, total, 0.05),
        p50_luma=_percentile_from_hist(luma, total, 0.50),
        p95_luma=_percentile_from_hist(luma, total, 0.95),
        clipped_white_pct=clipped_white * inv_n,
        crushed_black_pct=crushed_black * inv_n,
        broadcast_legal_pct=legal_count * inv_n,
    )

    cols = max(0, min(int(parade_columns), width))
    parade: List[ParadeColumn] = []
    for c in range(cols):
        x0 = (c * width) // cols
        x1 = max(x0 + 1, ((c + 1) * width) // cols)
        r_min = 255
        r_max = 0
        g_min = 255
        g_max = 0
        b_min = 255
        b_max = 0
        sr = sg = sb = sy = cnt = 0
        for row in range(height):
            row_base = row * width
            for x in range(x0, x1):
                off = (row_base + x) * 4
                r = view[off]
                g = view[off + 1]
                b = view[off + 2]
                y = rec709_luma_u8(r, g, b)
                if r < r_min:
                    r_min = r
                if r > r_max:
                    r_max = r
                if g < g_min:
                    g_min = g
                if g > g_max:
                    g_max = g
                if b < b_min:
                    b_min = b
                if b > b_max:
                    b_max = b
                sr += r
                sg += g
                sb += b
                sy += y
                cnt += 1
        inv_c = 1.0 / float(max(1, cnt))
        parade.append(
            ParadeColumn(
                r_min=r_min,
                r_max=r_max,
                r_avg=sr * inv_c,
                g_min=g_min,
                g_max=g_max,
                g_avg=sg * inv_c,
                b_min=b_min,
                b_max=b_max,
                b_avg=sb * inv_c,
                luma_avg=sy * inv_c,
            )
        )

    return RgbaScopeAnalysis(
        red_hist=red,
        green_hist=green,
        blue_hist=blue,
        luma_hist=luma,
        summary=summary,
        parade=parade,
    )
