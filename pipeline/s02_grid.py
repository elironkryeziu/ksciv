"""Step 2: municipalities + the hex grid.

Grid: pointy-top hexes, 1.5 km flat-to-flat, in UTM 34N, laid out in "odd-r" offset rows
(odd rows shifted right by half a hex). A hex belongs to Kosova if its centre lies inside the
geoBoundaries ADM0 polygon. Each hex is assigned to the municipality containing its centre
(nearest municipality for the few centres that fall in sliver gaps between ADM2 polygons).

Outputs:
  raw/_work/hexes.parquet      one row per hex with polygon geometry (for later zonal steps)
  raw/_work/munis.parquet      38 municipalities in UTM 34N
"""
import json
import math
import numpy as np
import geopandas as gpd
import shapely
from common import RAW, WORK, CRS, HEX_WIDTH_M, HEX_SIZE_M, HEX_ROW_STEP_M, log


def hex_polygon(cx: float, cy: float) -> shapely.Polygon:
    # pointy-top: corners at 30 + 60k degrees
    return shapely.Polygon([(cx + HEX_SIZE_M * math.cos(math.radians(30 + 60 * k)),
                             cy + HEX_SIZE_M * math.sin(math.radians(30 + 60 * k))) for k in range(6)])


def load_munis() -> gpd.GeoDataFrame:
    m = gpd.read_file(RAW / "geoboundaries/XKX-ADM2.geojson").to_crs(CRS)
    m["name_sq"] = m["shapeName"].str.replace("Municipality of ", "", regex=False)
    m = m[["shapeID", "name_sq", "geometry"]].rename(columns={"shapeID": "gb_id"})
    return m.sort_values("name_sq").reset_index(drop=True)


def main() -> None:
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    munis = load_munis()
    minx, miny, maxx, maxy = border.bounds
    # Anchor the grid on round kilometres so it's identical on every run.
    x0 = math.floor(minx / 1000) * 1000 - HEX_WIDTH_M
    y0 = math.floor(miny / 1000) * 1000 - HEX_ROW_STEP_M
    ncol = int((maxx - x0) / HEX_WIDTH_M) + 3
    nrow = int((maxy - y0) / HEX_ROW_STEP_M) + 3
    rows, cols = np.mgrid[0:nrow, 0:ncol]
    rows, cols = rows.ravel(), cols.ravel()
    xs = x0 + cols * HEX_WIDTH_M + (rows % 2) * HEX_WIDTH_M / 2
    ys = y0 + rows * HEX_ROW_STEP_M
    inside = shapely.contains_xy(border, xs, ys)
    rows, cols, xs, ys = rows[inside], cols[inside], xs[inside], ys[inside]

    hexes = gpd.GeoDataFrame({"row": rows, "col": cols, "x": xs, "y": ys},
                             geometry=[hex_polygon(x, y) for x, y in zip(xs, ys)], crs=CRS)
    pts = gpd.GeoDataFrame(geometry=gpd.points_from_xy(xs, ys), crs=CRS)
    j = gpd.sjoin_nearest(pts, munis[["geometry"]], how="left")
    j = j[~j.index.duplicated()]
    hexes["muni"] = j["index_right"].to_numpy().astype(int)
    # Share of each hex's area that is inside the national border (edge hexes < 1).
    hexes["inside_frac"] = (hexes.geometry.intersection(border).area / hexes.geometry.area).round(3)
    hexes = hexes.sort_values(["row", "col"]).reset_index(drop=True)
    hexes["id"] = np.arange(len(hexes))
    hexes.to_parquet(WORK / "hexes.parquet")
    munis.to_parquet(WORK / "munis.parquet")
    meta = {"x0": x0, "y0": y0}
    (WORK / "grid_meta.json").write_text(json.dumps(meta))
    log("grid", f"{len(hexes)} hexes, {len(munis)} municipalities, "
                f"{(hexes.inside_frac < 1).sum()} edge hexes, origin {meta}")


if __name__ == "__main__":
    main()
