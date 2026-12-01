"""Shared paths and constants for the Kosova Civ pipeline."""
from pathlib import Path
import json
import math

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"                 # downloaded source files (gitignored)
WORK = ROOT / "raw" / "_work"      # intermediate products (gitignored)
OUT = ROOT / "public" / "data"     # compact files served to the app

CRS = "EPSG:32634"                 # UTM zone 34N: metric, low distortion over Kosova
HEX_WIDTH_M = 1500.0               # flat-to-flat width of a pointy-top hex (decision 2026-12-01)
HEX_SIZE_M = HEX_WIDTH_M / math.sqrt(3)   # centre-to-corner distance
HEX_ROW_STEP_M = 1.5 * HEX_SIZE_M
RASTER_RES_M = 30.0                # common analysis raster resolution

for p in (RAW, WORK, OUT):
    p.mkdir(parents=True, exist_ok=True)


def write_json(path: Path, obj) -> None:
    """Compact JSON (no spaces) so the app downloads less."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))


def log(step: str, msg: str) -> None:
    print(f"[{step}] {msg}", flush=True)


def kosova(text):
    """English labels from outside sources (e.g. Wikidata) say "Kosovo"; this project writes "Kosova"."""
    return text.replace("Kosovo", "Kosova") if isinstance(text, str) else text
