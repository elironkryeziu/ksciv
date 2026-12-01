"""Step 9: context layers for the lenses: climate, hazards, transport, protected areas, heritage.

  climate     CHELSA V2.1 1981-2010 bio1 (mean annual air temperature, degC) and bio12 (annual
              precipitation, mm), read as windows from the CHELSA cloud-optimised GeoTIFFs; hex mean.
  flood       JRC CEMS-GloFAS v2.1.2 river flood depth, 100-year return period (~90 m; nodata = not flooded,
              the tile covers all of Kosova). Per hex: share of
              land (WorldCover class != water) with depth > 0, and mean depth there. Permanent water is
              excluded, because reservoirs carry spurious "depths" in this product.
  seismic     GEM Global Seismic Hazard Map v2023.1: PGA (g) with 10% chance of exceedance in 50 years
              (475-yr return period) on rock, ~5 km grid; hex value = bilinear sample at the hex centre.
  transport   km of OSM railway=rail and highway=motorway|trunk|primary per hex.
              Index = 3 x motorway + 2 x trunk + 1 x primary + 2 x rail (km); weights documented, not data.
  protected   share of the hex inside OSM protected areas (boundary=national_park|protected_area,
              leisure=nature_reserve), and the name of the largest one.
  heritage    Wikidata items with a heritage designation (P1435) and coordinates inside Kosova's border
              (bounding-box query, then clipped to the border so the result does not depend on which
              country an item is attributed to). Designations are reported verbatim from Wikidata.
"""
import json
import numpy as np
import pandas as pd
import geopandas as gpd
import rasterio
import requests
import shapely
from rasterio.features import rasterize
from rasterio.warp import Resampling
from rasterio.windows import from_bounds
from common import RAW, WORK, CRS, log, kosova
from s03_terrain import target_grid, warp_into

CHELSA = "https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/CHELSA_{v}_1981-2010_V.2.1.tif"
BBOX = (19.9, 41.75, 21.9, 43.35)
SPARQL = """
SELECT ?item ?label_en ?label_sq ?label_sr ?coord ?h ?hLabel ?links WHERE {
  SERVICE wikibase:box {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(%f %f)"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(%f %f)"^^geo:wktLiteral .
  }
  ?item wdt:P1435 ?h .
  ?item wikibase:sitelinks ?links .
  OPTIONAL { ?item rdfs:label ?label_en FILTER(lang(?label_en) = "en") }
  OPTIONAL { ?item rdfs:label ?label_sq FILTER(lang(?label_sq) = "sq") }
  OPTIONAL { ?item rdfs:label ?label_sr FILTER(lang(?label_sr) = "sr") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . ?h rdfs:label ?hLabel . }
}"""


def chelsa(var):
    dest = RAW / f"climate/CHELSA_{var}_1981-2010_V.2.1_kosovo.tif"
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        with rasterio.open("/vsicurl/" + CHELSA.format(v=var)) as s:
            win = from_bounds(*BBOX, s.transform)
            a = s.read(1, window=win)
            prof = s.profile | {"height": a.shape[0], "width": a.shape[1], "transform": s.window_transform(win),
                                "driver": "GTiff", "compress": "deflate", "tiled": False}
            prof.pop("blockxsize", None); prof.pop("blockysize", None)
            scale, offset = s.scales[0], s.offsets[0]
            with rasterio.open(dest, "w", **prof) as d:
                d.write(a, 1)
                d.scales, d.offsets = (scale,), (offset,)
    return dest


def wikidata_heritage():
    dest = RAW / "wikidata/heritage.json"
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        q = SPARQL % (BBOX[0], BBOX[1], BBOX[2], BBOX[3])
        r = requests.get("https://query.wikidata.org/sparql", params={"query": q, "format": "json"},
                         headers={"User-Agent": "kosovo-civ-pipeline/0.1 (open-data research)"}, timeout=180)
        r.raise_for_status()
        dest.write_bytes(r.content)
    rows = []
    for b in json.loads(dest.read_text())["results"]["bindings"]:
        lon, lat = map(float, b["coord"]["value"].replace("Point(", "").rstrip(")").split())
        rows.append({"qid": b["item"]["value"].rsplit("/", 1)[1],
                     "name_en": kosova(b.get("label_en", {}).get("value")), "name_sq": b.get("label_sq", {}).get("value"),
                     "name_sr": b.get("label_sr", {}).get("value"),
                     "designation_qid": b["h"]["value"].rsplit("/", 1)[1], "designation": kosova(b.get("hLabel", {}).get("value")),
                     "sitelinks": int(b["links"]["value"]), "lon": lon, "lat": lat})
    df = pd.DataFrame(rows)
    agg = df.groupby("qid").agg(name_en=("name_en", "first"), name_sq=("name_sq", "first"), name_sr=("name_sr", "first"),
                                designations=("designation", lambda s: sorted(set(x for x in s if x))),
                                unesco=("designation", lambda s: any("World Heritage Site" in (x or "") for x in s)),
                                sitelinks=("sitelinks", "max"), lon=("lon", "first"), lat=("lat", "first")).reset_index()
    return gpd.GeoDataFrame(agg, geometry=gpd.points_from_xy(agg.lon, agg.lat), crs=4326).to_crs(CRS)


def main():
    hexes = gpd.read_parquet(WORK / "hexes_terrain.parquet")
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    n = len(hexes)
    out = pd.DataFrame(index=hexes.index)
    transform, shape = target_grid(hexes)
    hid = rasterize(((g, i + 1) for i, g in enumerate(hexes.geometry.intersection(border))), out_shape=shape,
                    transform=transform, fill=0, dtype="int32")

    def zonal_mean(arr, valid):
        m = (hid > 0) & valid
        c = np.bincount(hid[m] - 1, minlength=n)
        s = np.bincount(hid[m] - 1, arr[m], n)
        return np.where(c > 0, s / np.maximum(c, 1), np.nan)

    # climate
    for var, col in (("bio1", "temp_c"), ("bio12", "precip_mm")):
        p = chelsa(var)
        with rasterio.open(p) as s:
            scale, offset = s.scales[0], s.offsets[0]
        a = warp_into([p], transform, shape, Resampling.bilinear, "float32", -1.0)
        out[col] = zonal_mean(a * scale + offset, a > 0)

    # flood: share of land with RP100 depth > 0
    depth = warp_into([RAW / "flood/ID134_N50_E20_RP100_depth.tif"], transform, shape, Resampling.nearest, "float32", -9999.0)
    import glob
    lc = warp_into(sorted(glob.glob(str(RAW / "worldcover/*.tif"))), transform, shape, Resampling.mode, "uint8", 0)
    land = (lc > 0) & (lc != 80)
    # the product stores "not flooded" as nodata (-9999); inside the tile that means depth 0
    m = (hid > 0) & land
    c_all = np.bincount(hid[m] - 1, minlength=n)
    wet = m & (depth > 0)
    c_wet = np.bincount(hid[wet] - 1, minlength=n)
    out["flood_share"] = np.where(c_all > 0, c_wet / np.maximum(c_all, 1), np.nan)
    out["flood_depth_m"] = np.where(c_wet > 0, np.bincount(hid[wet] - 1, depth[wet], n) / np.maximum(c_wet, 1), 0)

    # seismic: sample at hex centres
    centres = gpd.GeoSeries(gpd.points_from_xy(hexes.x, hexes.y), crs=CRS).to_crs(4326)
    with rasterio.open(RAW / "seismic/v2023_1_pga_475_rock_3min.tif") as s:
        vals = np.array([v[0] for v in s.sample(zip(centres.x, centres.y))], float)
        vals[(vals > 10) | (vals < 0)] = np.nan
    out["pga_g"] = vals

    # transport
    lines = gpd.read_parquet(WORK / "osm_lines.parquet")
    lines = lines[lines.intersects(border)]
    pairs = gpd.sjoin(lines[["kind", "geometry"]], hexes[["geometry"]], predicate="intersects")
    seg = shapely.intersection(pairs.geometry.to_numpy(), hexes.geometry.loc[pairs.index_right].to_numpy())
    pairs["km"] = shapely.length(seg) / 1000
    km = pairs.pivot_table(index="index_right", columns="kind", values="km", aggfunc="sum").reindex(hexes.index).fillna(0)
    for k in ("motorway", "trunk", "primary", "rail"):
        out[f"{k}_km"] = km[k] if k in km else 0.0
    out["transport_index"] = 3 * out.motorway_km + 2 * out.trunk_km + out.primary_km + 2 * out.rail_km

    # protected areas
    feats = gpd.read_parquet(WORK / "osm_features.parquet")
    prot = feats[(feats.kind == "protected") & feats.geom_type.isin(["Polygon", "MultiPolygon"])].copy()
    prot["geometry"] = prot.geometry.intersection(border)
    prot = prot[~prot.geometry.is_empty]
    union = prot.geometry.union_all()
    clipped = hexes.geometry.intersection(border)
    out["protected_share"] = (clipped.intersection(union).area / clipped.area).fillna(0).round(3)
    ovp = gpd.overlay(hexes[["geometry"]].reset_index(), prot[["name", "boundary", "geometry"]], how="intersection")
    ovp["a"] = ovp.area
    top = ovp.sort_values("a").groupby("index").tail(1).set_index("index")
    out["protected_name"] = top["name"].reindex(hexes.index)

    # heritage
    her = wikidata_heritage()
    her = her[her.within(border)]
    hj = gpd.sjoin(her, hexes[["geometry"]], predicate="within")
    her = her.loc[hj.index].assign(hex=hj["index_right"].to_numpy())
    out["heritage_n"] = her.groupby("hex").size().reindex(hexes.index).fillna(0).astype(int)
    her.drop(columns="geometry").to_parquet(WORK / "heritage.parquet")
    prot.drop(columns="geometry").assign(area_ha=prot.area / 1e4).to_parquet(WORK / "protected.parquet")

    # main roads and rail for drawing (motorway, trunk, primary, rail), clipped and simplified, origin-relative metres
    meta = json.loads((WORK / "grid_meta.json").read_text())
    x0, y0 = meta["x0"], meta["y0"]
    roads = {}
    for kind in ("motorway", "trunk", "primary", "rail"):
        g = lines[lines.kind == kind].geometry.intersection(border).union_all().simplify(40)
        parts = getattr(g, "geoms", [g])
        roads[kind] = [np.round(np.asarray(p.coords)[:, :2] - [x0, y0]).astype(int).ravel().tolist()
                       for p in parts if p.geom_type == "LineString" and len(p.coords) > 1]
    # motorways by route number, with name and approximate route length. OSM maps both carriageways,
    # so length = area of the 30 m buffer of all carriageways / 60 m (the centreline length).
    mw = lines[(lines.kind == "motorway")].copy()
    mw["ref"] = mw["ref"].fillna("").str.replace(" ", "")
    routes = []
    for ref, g in mw.groupby("ref"):
        geom = g.geometry.intersection(border).union_all()
        if geom.is_empty or not ref:
            continue
        km = geom.buffer(30).area / 60 / 1000
        names = g["name"].dropna()
        name = names.value_counts().index[0] if len(names) else ""
        parts = getattr(geom.simplify(40), "geoms", [geom.simplify(40)])
        rl = [np.round(np.asarray(p.coords)[:, :2] - [x0, y0]).astype(int).ravel().tolist()
              for p in parts if p.geom_type == "LineString" and len(p.coords) > 1]
        if km >= 2:   # drop stubs that only touch the border
            routes.append({"ref": ref, "name": name, "km": round(km), "lines": rl})
    roads["motorways"] = routes
    log("context", "motorways: " + ", ".join(f"{r['ref']} {r['name']} ~{r['km']} km" for r in routes))
    from common import OUT, write_json
    write_json(OUT / "roads.json", roads)

    out.to_parquet(WORK / "hex_context.parquet")
    log("context", f"temp {np.nanmin(out.temp_c):.1f}..{np.nanmax(out.temp_c):.1f} C, precip "
                   f"{np.nanmin(out.precip_mm):.0f}..{np.nanmax(out.precip_mm):.0f} mm, PGA "
                   f"{np.nanmin(out.pga_g):.2f}..{np.nanmax(out.pga_g):.2f} g, flood hexes {(out.flood_share > 0).sum()}")
    log("context", "transport km: " + ", ".join(f"{k} {out[k + '_km'].sum():.0f}" for k in ("motorway", "trunk", "primary", "rail")))
    log("context", f"UNESCO-designated items: {her[her.unesco].name_en.tolist()}")
    log("context", f"heritage items in Kosova: {len(her)} (UNESCO-designated: {int(her.unesco.sum())}), "
                   f"protected areas {len(prot)}, hexes touching a protected area {(out.protected_share > 0).sum()}")


if __name__ == "__main__":
    main()
