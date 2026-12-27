# -*- coding: utf-8 -*-
"""
TDO CUT - Contact-Sheet & Timeline Sprite Tile Geometry + FFmpeg Command Builder
================================================================================
Computes deterministic sprite sheet tile coordinates, WebVTT scrub cues, and
FFmpeg 9+ compatible contact-sheet / timeline strip extraction commands.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, List, Tuple


class ThumbnailStripError(ValueError):
    """Raised when thumbnail strip geometry or FFmpeg command arguments are invalid."""


@dataclass(frozen=True)
class SpriteTile:
    index: int
    col: int
    row: int
    x: int
    y: int
    width: int
    height: int
    timestamp_sec: float


@dataclass(frozen=True)
class SpriteSheetLayout:
    duration_sec: float
    interval_sec: float
    tile_count: int
    columns: int
    rows: int
    tile_width: int
    tile_height: int
    sheet_width: int
    sheet_height: int
    tiles: List[SpriteTile]

    def to_dict(self) -> Dict[str, Any]:
        return {
            "duration_sec": self.duration_sec,
            "interval_sec": self.interval_sec,
            "tile_count": self.tile_count,
            "columns": self.columns,
            "rows": self.rows,
            "tile_width": self.tile_width,
            "tile_height": self.tile_height,
            "sheet_width": self.sheet_width,
            "sheet_height": self.sheet_height,
            "tiles": [
                {
                    "index": t.index,
                    "col": t.col,
                    "row": t.row,
                    "x": t.x,
                    "y": t.y,
                    "width": t.width,
                    "height": t.height,
                    "timestamp_sec": t.timestamp_sec,
                }
                for t in self.tiles
            ],
        }


def _validate_path(raw: str, label: str) -> str:
    val = str(raw or "").strip()
    if not val:
        raise ThumbnailStripError(f"{label} cannot be empty.")
    if "\x00" in val or "\n" in val or "\r" in val:
        raise ThumbnailStripError(f"{label} contains disallowed control characters.")
    return val


def compute_sprite_geometry(
    duration_sec: float,
    interval_sec: float = 2.0,
    tile_width: int = 160,
    tile_height: int = 90,
    columns: int = 10,
    max_tiles: int = 200,
) -> SpriteSheetLayout:
    """
    Compute grid geometry (columns x rows, x/y pixel offsets, and timestamps)
    for a video contact-sheet or timeline scrub sprite sheet.
    """
    if not math.isfinite(float(duration_sec)) or float(duration_sec) <= 0.0:
        raise ThumbnailStripError(f"duration_sec must be finite > 0, got {duration_sec!r}.")
    if not math.isfinite(float(interval_sec)) or float(interval_sec) <= 0.0:
        raise ThumbnailStripError(f"interval_sec must be finite > 0, got {interval_sec!r}.")
    if not isinstance(tile_width, int) or tile_width < 16 or tile_width % 2 != 0:
        raise ThumbnailStripError(f"tile_width must be an even integer >= 16, got {tile_width!r}.")
    if not isinstance(tile_height, int) or tile_height < 16 or tile_height % 2 != 0:
        raise ThumbnailStripError(f"tile_height must be an even integer >= 16, got {tile_height!r}.")
    if not isinstance(columns, int) or columns < 1 or columns > 64:
        raise ThumbnailStripError(f"columns must be an integer in [1, 64], got {columns!r}.")
    if not isinstance(max_tiles, int) or max_tiles < 1 or max_tiles > 2000:
        raise ThumbnailStripError(f"max_tiles must be an integer in [1, 2000], got {max_tiles!r}.")

    dur = float(duration_sec)
    eff_interval = float(interval_sec)
    ratio = dur / eff_interval
    if not math.isfinite(ratio) or ratio > max_tiles:
        eff_interval = dur / float(max_tiles)
        tile_count = max_tiles
    else:
        tile_count = max(1, int(math.ceil(ratio)))

    eff_cols = min(columns, tile_count)
    rows = int(math.ceil(tile_count / float(eff_cols)))
    sheet_width = eff_cols * tile_width
    sheet_height = rows * tile_height

    tiles: List[SpriteTile] = []
    for idx in range(tile_count):
        col = idx % eff_cols
        row = idx // eff_cols
        ts = min(dur, round(idx * eff_interval, 3))
        tiles.append(
            SpriteTile(
                index=idx,
                col=col,
                row=row,
                x=col * tile_width,
                y=row * tile_height,
                width=tile_width,
                height=tile_height,
                timestamp_sec=ts,
            )
        )

    return SpriteSheetLayout(
        duration_sec=round(dur, 4),
        interval_sec=round(eff_interval, 4),
        tile_count=tile_count,
        columns=eff_cols,
        rows=rows,
        tile_width=tile_width,
        tile_height=tile_height,
        sheet_width=sheet_width,
        sheet_height=sheet_height,
        tiles=tiles,
    )


def build_contact_sheet_command(
    input_path: str,
    output_path: str,
    duration_sec: float,
    interval_sec: float = 2.0,
    tile_width: int = 160,
    tile_height: int = 90,
    columns: int = 10,
    max_tiles: int = 200,
    quality: int = 4,
    ffmpeg_bin: str = "ffmpeg",
    overwrite: bool = True,
) -> Tuple[List[str], SpriteSheetLayout]:
    """
    Build an FFmpeg 9+ command to render a single tiled contact-sheet image and return its layout.
    Uses `-fps_mode vfr` for FFmpeg 9 compatibility.
    """
    src = _validate_path(input_path, "input_path")
    dst = _validate_path(output_path, "output_path")
    if not isinstance(quality, int) or quality < 1 or quality > 31:
        raise ThumbnailStripError(f"quality must be an integer in [1, 31], got {quality!r}.")

    layout = compute_sprite_geometry(
        duration_sec=duration_sec,
        interval_sec=interval_sec,
        tile_width=tile_width,
        tile_height=tile_height,
        columns=columns,
        max_tiles=max_tiles,
    )
    safe_interval = max(1e-6, layout.interval_sec)
    fps_expr = f"1/{safe_interval:.6f}"
    vf = (
        f"fps={fps_expr},"
        f"scale={layout.tile_width}:{layout.tile_height}:force_original_aspect_ratio=decrease,"
        f"pad={layout.tile_width}:{layout.tile_height}:(ow-iw)/2:(oh-ih)/2:black,"
        f"setsar=1,"
        f"tile={layout.columns}x{layout.rows}"
    )

    cmd: List[str] = [
        ffmpeg_bin,
        "-hide_banner",
        "-y" if overwrite else "-n",
        "-i",
        src,
        "-vf",
        vf,
        "-fps_mode",
        "vfr",
        "-frames:v",
        "1",
    ]
    lower_dst = dst.lower()
    if lower_dst.endswith((".jpg", ".jpeg")):
        cmd.extend(["-q:v", str(quality)])
    cmd.append(dst)
    return (cmd, layout)


def build_timeline_strip_commands(
    input_path: str,
    output_pattern: str,
    duration_sec: float,
    tile_count: int = 10,
    tile_width: int = 160,
    tile_height: int = 90,
    quality: int = 5,
    ffmpeg_bin: str = "ffmpeg",
    overwrite: bool = True,
) -> List[str]:
    """
    Build an FFmpeg 9+ command to extract evenly spaced individual thumbnail strip frames.
    """
    src = _validate_path(input_path, "input_path")
    pattern = _validate_path(output_pattern, "output_pattern")
    if not math.isfinite(float(duration_sec)) or float(duration_sec) <= 0.0:
        raise ThumbnailStripError(f"duration_sec must be finite > 0, got {duration_sec!r}.")
    if not isinstance(tile_count, int) or tile_count < 1 or tile_count > 500:
        raise ThumbnailStripError(f"tile_count must be an integer in [1, 500], got {tile_count!r}.")
    if not isinstance(tile_width, int) or tile_width < 16 or tile_width % 2 != 0:
        raise ThumbnailStripError(f"tile_width must be an even integer >= 16, got {tile_width!r}.")
    if not isinstance(tile_height, int) or tile_height < 16 or tile_height % 2 != 0:
        raise ThumbnailStripError(f"tile_height must be an even integer >= 16, got {tile_height!r}.")

    interval = max(1e-6, float(duration_sec) / float(tile_count))
    vf = (
        f"fps=1/{interval:.6f},"
        f"scale={tile_width}:{tile_height}:force_original_aspect_ratio=decrease,"
        f"pad={tile_width}:{tile_height}:(ow-iw)/2:(oh-ih)/2:black,"
        f"setsar=1"
    )
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-y" if overwrite else "-n",
        "-i",
        src,
        "-vf",
        vf,
        "-fps_mode",
        "vfr",
        "-frames:v",
        str(tile_count),
    ]
    if pattern.lower().endswith((".jpg", ".jpeg")):
        cmd.extend(["-q:v", str(max(1, min(31, int(quality))))])
    cmd.append(pattern)
    return cmd


def _format_vtt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000.0)))
    hrs, rem = divmod(ms_total, 3600000)
    mins, rem = divmod(rem, 60000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def build_webvtt_sprite_cues(layout: SpriteSheetLayout, sprite_url: str) -> str:
    """Render WebVTT thumbnail sprite `#xywh=x,y,w,h` cues from a SpriteSheetLayout."""
    clean_url = _validate_path(sprite_url, "sprite_url")
    lines: List[str] = ["WEBVTT", ""]
    for idx, tile in enumerate(layout.tiles):
        start_s = tile.timestamp_sec
        end_s = (
            layout.tiles[idx + 1].timestamp_sec
            if idx + 1 < len(layout.tiles)
            else layout.duration_sec
        )
        if end_s <= start_s:
            end_s = start_s + 0.1
        lines.append(f"{idx + 1}")
        lines.append(f"{_format_vtt_ts(start_s)} --> {_format_vtt_ts(end_s)}")
        lines.append(f"{clean_url}#xywh={tile.x},{tile.y},{tile.width},{tile.height}")
        lines.append("")
    return "\n".join(lines)
