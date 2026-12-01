"""Checks on the hex grid and terrain outputs."""
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import RAW, WORK, OUT, CRS  # noqa: E402

hexes = gpd.read_parquet(WORK / "hexes_terrain.parquet")
border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()


def test_all_38_municipalities_have_hexes():
    assert hexes.muni.nunique() == 38


def test_no_hex_outside_border():
    assert shapely.contains_xy(border, hexes.x.to_numpy(), hexes.y.to_numpy()).all()


def test_grid_covers_country_area():
    covered = (hexes.geometry.area * hexes.inside_frac).sum()
    assert abs(covered - border.area) / border.area < 0.03


def test_every_hex_has_terrain():
    assert hexes.elev.notna().all() and (hexes.elev > 200).all() and (hexes.elev < 2700).all()
    assert hexes.base.notna().all() and hexes.relief.notna().all()


def test_app_file_matches_grid():
    d = json.loads((OUT / "hexes.json").read_text())
    assert d["count"] == len(hexes) == len(d["row"]) == len(d["base"])
    assert set(np.unique(d["muni"])) == set(range(38))
