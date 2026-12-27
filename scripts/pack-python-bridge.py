import hashlib
import os
import py_compile
import struct
import sys
import tempfile
import zipfile
import zlib
from pathlib import Path

RUNTIME_MODULES = [
    "audio_loudness",
    "edl_fcpxml_exporter",
    "ffmpeg_engine",
    "project_validator",
    "proxy_generator",
    "studio_cli_bridge",
    "subtitle_aligner",
    "thumbnail_strip",
    "video_scopes",
    "waveform_peaks",
]

LOADER_SOURCE = '''
import hashlib
import importlib.abc
import importlib.util
import marshal
import os
import struct
import sys
import zipfile
import zlib

def _k():
    return hashlib.sha256(bytes([0x54,0x44,0x50,0x59,0x5f,0x32,0x30,0x32,0x36,0x5f,0x56,0x31,0x5f,0x53,0x45,0x41])).digest()

def _load_table():
    arc = sys.path[0]
    with zipfile.ZipFile(arc, "r") as zf:
        blob = bytearray(zf.read("bridge.dat"))
    if blob[:6] != b"TDPY1\\0":
        raise RuntimeError("Invalid bridge archive")
    key = _k()
    enc = blob[6:]
    for i in range(len(enc)):
        enc[i] ^= key[i % len(key)]
    raw = zlib.decompress(bytes(enc))
    pos = 0
    (count,) = struct.unpack_from("<I", raw, pos)
    pos += 4
    mods = {}
    for _ in range(count):
        (nlen, dlen) = struct.unpack_from("<HI", raw, pos)
        pos += 6
        name = raw[pos:pos + nlen].decode("utf-8")
        pos += nlen
        code_bytes = raw[pos:pos + dlen]
        pos += dlen
        mods[name] = code_bytes
    return mods

class _MemLoader(importlib.abc.Loader):
    def __init__(self, code_bytes):
        self.code_bytes = code_bytes
    def create_module(self, spec):
        return None
    def exec_module(self, module):
        module.__file__ = os.path.join(sys.path[0], f"{module.__name__}.py")
        module.__package__ = ""
        code_obj = marshal.loads(self.code_bytes)
        exec(code_obj, module.__dict__)

class _MemFinder(importlib.abc.MetaPathFinder):
    def __init__(self, mods):
        self.mods = mods
    def find_spec(self, fullname, path=None, target=None):
        if fullname in self.mods:
            return importlib.util.spec_from_loader(fullname, _MemLoader(self.mods[fullname]))
        return None

sys.meta_path.insert(0, _MemFinder(_load_table()))
from studio_cli_bridge import main
sys.exit(main())
'''

def main() -> int:
    if len(sys.argv) < 3:
        print("Usage: pack-python-bridge.py <python_src_dir> <out_pyz>", file=sys.stderr)
        return 2
    src_dir = Path(sys.argv[1]).resolve()
    out_pyz = Path(sys.argv[2]).resolve()
    out_pyz.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="tdocut-pypack-") as tmp:
        tmp_path = Path(tmp)
        parts = []
        packed_count = 0
        for mod in RUNTIME_MODULES:
            src_file = src_dir / f"{mod}.py"
            if not src_file.exists():
                raise FileNotFoundError(f"Missing runtime module: {src_file}")
            pyc_file = tmp_path / f"{mod}.pyc"
            py_compile.compile(
                str(src_file),
                cfile=str(pyc_file),
                dfile="<tdocut>",
                doraise=True,
                optimize=2,
            )
            pyc_data = pyc_file.read_bytes()
            code_payload = pyc_data[16:]  # strip 16-byte .pyc header
            name_b = mod.encode("utf-8")
            parts.append(struct.pack("<HI", len(name_b), len(code_payload)))
            parts.append(name_b)
            parts.append(code_payload)
            packed_count += 1

        raw_table = struct.pack("<I", packed_count) + b"".join(parts)
        compressed = bytearray(zlib.compress(raw_table, level=9))
        key = hashlib.sha256(bytes([0x54,0x44,0x50,0x59,0x5f,0x32,0x30,0x32,0x36,0x5f,0x56,0x31,0x5f,0x53,0x45,0x41])).digest()
        for i in range(len(compressed)):
            compressed[i] ^= key[i % len(key)]
        bridge_dat = b"TDPY1\0" + bytes(compressed)

        main_src = tmp_path / "__main__.py"
        main_src.write_text(LOADER_SOURCE, encoding="utf-8")
        main_pyc = tmp_path / "__main__.pyc"
        py_compile.compile(
            str(main_src),
            cfile=str(main_pyc),
            dfile="<tdocut>",
            doraise=True,
            optimize=2,
        )

        with zipfile.ZipFile(out_pyz, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            zf.writestr("__main__.pyc", main_pyc.read_bytes())
            zf.writestr("bridge.dat", bridge_dat)

    print(f"Packed {packed_count} Python -OO bytecode modules -> {out_pyz} ({out_pyz.stat().st_size} bytes)")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
