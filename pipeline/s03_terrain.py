"""Step 3: terrain for every hex from Copernicus DEM GLO-30, ESA WorldCover 2021 and OSM rivers.

Method: build one 30 m analysis raster in UTM 34N covering the grid, rasterise hex ids
(clipped to the border, so edge hexes only count land inside Kosovo), then use bincount
for per-hex statistics.

Terrain rules (documented here and in SOURCES.md, values printed by the pipeline):
  base     LAKE       if WorldCover water (80) >= 50% of the hex
           MARSH      if herbaceous wetland (90) is the largest class
           PLAINS     if cropland (40) is the largest land class
           GRASSLAND  if grassland/shrubland (30/20) or tree cover is the largest class
           ROCKY      if bare/sparse (60), snow (70) or moss (100) is the largest class
  relief   MOUNTAIN   mean slope >= 20 deg, or local relief (p95-p5) >= 450 m with mean elevation >= 1400 m
           HILLS      mean slope >= 9 deg, or local relief >= 180 m
           FLAT       otherwise
  forest   tree cover (10) >= 45% of the hex
  river    the hex is crossed by an OSM waterway=river line
"""
import glob
import json
import numpy as np
import geopandas as gpd
import rasterio
import osmium
import shapely
import shapely.wkb
from rasterio.features import rasterize
from rasterio.merge import merge
from rasterio.transform import from_origin
from rasterio.warp import reproject, Resampling
from common import RAW, WORK, OUT, CRS, RASTER_RES_M, write_json, log

WC_CLASSES = {10: "tree", 20: "shrub", 30: "grass", 40: "crop", 50: "built", 60: "bare",
              70: "snow", 80: "water", 90: "wetland", 95: "mangrove", 100: "moss"}
BASE = ["GRASSLAND", "PLAINS", "MARSH", "ROCKY", "LAKE"]
RELIEF = ["FLAT", "HILLS", "MOUNTAIN"]


def target_grid(hexes):
    minx, miny, maxx, maxy = hexes.total_bounds
    minx, miny = np.floor([minx / 30, miny / 30]) * 30
    maxx, maxy = np.ceil([maxx / 30, maxy / 30]) * 30
    w, h = int((maxx - minx) / RASTER_RES_M), int((maxy - miny) / RASTER_RES_M)
    return from_origin(minx, maxy, RASTER_RES_M, RASTER_RES_M), (h, w)


def warp_into(paths, transform, shape, resampling, dtype, nodata):
    dst = np.full(shape, nodata, dtype=dtype)
    for p in paths:
        with rasterio.open(p) as src:
            tmp = np.full(shape, nodata, dtype=dtype)
            reproject(rasterio.band(src, 1), tmp, dst_transform=transform, dst_crs=CRS,
                      resampling=resampling, dst_nodata=nodata, num_threads=4)
            m = tmp != nodata
            dst[m] = tmp[m]
    return dst


def osm_rivers():
    fab = osmium.geom.WKBFactory()
    lines = []

    class H(osmium.SimpleHandler):
        def way(self, w):
            if w.tags.get("waterway") == "river":
                try:
                    lines.append({"name": w.tags.get("name", ""), "name_sr": w.tags.get("name:sr", ""),
                                  "geometry": shapely.wkb.loads(fab.create_linestring(w), hex=True)})
                except Exception:
                    pass   # ways with missing node locations at the extract edge
    H().apply_file(str(RAW / "osm/kosovo-latest.osm.pbf"), locations=True)
    return gpd.GeoDataFrame(lines, crs=4326).to_crs(CRS)


def main():
    hexes = gpd.read_parquet(WORK / "hexes.parquet")
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    transform, shape = target_grid(hexes)
    n = len(hexes)

    # Hex id raster (id+1; 0 = outside Kosovo)
    clipped = hexes.geometry.intersection(border)
    hid = rasterize(((g, i + 1) for i, g in enumerate(clipped)), out_shape=shape,
                    transform=transform, fill=0, dtype="int32")
    log("terrain", f"analysis raster {shape[1]}x{shape[0]} @ {RASTER_RES_M} m")

    # Elevation + slope
    dem_paths = sorted(glob.glob(str(RAW / "dem/*.tif")))
    dem = warp_into(dem_paths, transform, shape, Resampling.bilinear, "float32", -9999.0)
    valid = (dem > -1000) & (hid > 0)
    gy, gx = np.gradient(np.where(dem > -1000, dem, np.nan), RASTER_RES_M)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    valid &= np.isfinite(slope)
    ids = hid[valid] - 1
    cnt = np.bincount(ids, minlength=n)
    elev_mean = np.bincount(ids, dem[valid], n) / np.maximum(cnt, 1)
    slope_mean = np.bincount(ids, slope[valid], n) / np.maximum(cnt, 1)
    # Percentiles per hex: sort by (id, elevation) once and index into each group.
    order = np.lexsort((dem[valid], ids))
    e_sorted, starts = dem[valid][order], np.concatenate([[0], np.cumsum(cnt)[:-1]])
    pct = lambda q: np.where(cnt > 0, e_sorted[np.minimum(starts + (q * (cnt - 1)).astype(int), len(e_sorted) - 1)], np.nan)
    e_min, e_p05, e_p95, e_max = pct(0.0), pct(0.05), pct(0.95), pct(1.0)
    log("terrain", f"elevation {np.nanmin(e_min):.0f}-{np.nanmax(e_max):.0f} m, hexes without DEM: {(cnt == 0).sum()}")

    # Land cover fractions
    wc_paths = sorted(glob.glob(str(RAW / "worldcover/*.tif")))
    lc = warp_into(wc_paths, transform, shape, Resampling.mode, "uint8", 0)
    m = (lc > 0) & (hid > 0)
    lid, lcl = hid[m] - 1, lc[m]
    lcnt = np.bincount(lid, minlength=n)
    frac = {name: np.bincount(lid[lcl == code], minlength=n) / np.maximum(lcnt, 1)
            for code, name in WC_CLASSES.items()}
    log("terrain", f"hexes without land cover: {(lcnt == 0).sum()}")

    # Rivers
    rivers = osm_rivers()
    rivers = rivers[rivers.intersects(border.buffer(2000))]
    rivers["geometry"] = rivers.geometry.intersection(border)
    rivers = rivers[~rivers.geometry.is_empty]
    river_hex = np.zeros(n, bool)
    river_hex[gpd.sjoin(hexes[["geometry"]], rivers[["geometry"]], predicate="intersects").index.unique()] = True

    # Classification (rules in the module docstring)
    land = {k: v for k, v in frac.items() if k not in ("water", "built")}
    groups = {"GRASSLAND": land["grass"] + land["shrub"] + land["tree"], "PLAINS": land["crop"],
              "MARSH": land["wetland"] + land["mangrove"], "ROCKY": land["bare"] + land["snow"] + land["moss"]}
    gnames = list(groups)
    base = np.array(gnames)[np.argmax(np.vstack([groups[g] for g in gnames]), axis=0)]
    base[frac["water"] >= 0.5] = "LAKE"
    relief_m = e_p95 - e_p05
    relief = np.full(n, "FLAT", dtype=object)
    relief[(slope_mean >= 9) | (relief_m >= 180)] = "HILLS"
    relief[(slope_mean >= 20) | ((relief_m >= 450) & (elev_mean >= 1400))] = "MOUNTAIN"
    relief[base == "LAKE"] = "FLAT"
    forest = (frac["tree"] >= 0.45) & (base != "LAKE")

    hexes["elev"] = np.round(elev_mean).astype(int)
    hexes["elev_min"], hexes["elev_max"] = np.round(e_min), np.round(e_max)
    hexes["slope"] = np.round(slope_mean, 1)
    hexes["base"], hexes["relief"], hexes["forest"], hexes["river"] = base, relief, forest, river_hex
    for k in ("tree", "grass", "shrub", "crop", "built", "water", "wetland", "bare"):
        hexes[f"lc_{k}"] = np.round(frac[k], 3)
    hexes.to_parquet(WORK / "hexes_terrain.parquet")

    for col in ("base", "relief"):
        log("terrain", f"{col}: " + ", ".join(f"{k} {v}" for k, v in hexes[col].value_counts().items()))
    log("terrain", f"forest {forest.sum()}, river {river_hex.sum()}, lake {(base == 'LAKE').sum()}")

    # ---- App outputs (coordinates in metres relative to the grid origin) ----
    meta = json.loads((WORK / "grid_meta.json").read_text())
    x0, y0 = meta["x0"], meta["y0"]
    write_json(OUT / "hexes.json", {
        "crs": CRS, "hexWidth": 1500, "origin": [x0, y0], "count": n,
        "row": hexes.row.tolist(), "col": hexes.col.tolist(), "muni": hexes.muni.tolist(),
        "base": [BASE.index(b) for b in base], "relief": [RELIEF.index(r) for r in relief],
        "forest": forest.astype(int).tolist(), "river": river_hex.astype(int).tolist(),
        "elev": hexes.elev.tolist(), "slope": hexes.slope.tolist(),
        "inside": hexes.inside_frac.tolist(),
        "lcBuilt": hexes.lc_built.tolist(), "lcTree": hexes.lc_tree.tolist(), "lcCrop": hexes.lc_crop.tolist(),
        "enums": {"base": BASE, "relief": RELIEF},
    })

    def local_coords(geom, tol):
        g = geom.simplify(tol)
        parts = getattr(g, "geoms", [g])
        out = []
        for p in parts:
            rings = [p.exterior] + list(p.interiors) if p.geom_type == "Polygon" else [p]
            for r in rings:
                c = np.asarray(r.coords)[:, :2]
                out.append(np.round(np.column_stack([c[:, 0] - x0, c[:, 1] - y0])).astype(int).ravel().tolist())
        return out

    big = rivers.copy()
    big["len"] = big.length
    rv = big.dissolve(by="name").reset_index() if len(big) else big
    write_json(OUT / "rivers.json", [{"name": r["name"], "nameSr": r["name_sr"], "lines": local_coords(r.geometry, 60)}
                                     for _, r in rv.iterrows()])
    munis = gpd.read_parquet(WORK / "munis.parquet")
    write_json(OUT / "borders.json", {
        "country": local_coords(border, 80),
        "munis": [local_coords(g, 80) for g in munis.geometry],
        "muniNames": munis.name_sq.tolist(),
    })
    log("terrain", "wrote hexes.json, rivers.json, borders.json")


if __name__ == "__main__":
    main()
