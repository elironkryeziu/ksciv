"""Step 7: power plants, mines, night lights, the GOLD estimate and districts.

GOLD = an ESTIMATE of where Kosovo's 2024 GDP is produced. Kosovo does not publish GDP by
municipality; this model spreads the national figure with documented proxies:

  1. For each NACE section s, take 2024 gross value added GVA_s (ASK gdp09, current prices).
  2. Split it across the 38 municipalities by each one's share of 2024 census employment in s
     (ASK lc13ensus, place of residence, age 15-64). Exceptions: section D (energy) is split by the
     net MW of ERO-listed plants located in each municipality; section L (real estate, mostly imputed
     rent on owner-occupied dwellings) is split by 2024 census households (ASK census2024_52).
  3. Inside each municipality, split across hexes with a sector weight:
       A agriculture          cropland + orchard/vineyard area (WorldCover, OSM)
       B mining               OSM mine/quarry area (falls back to the default weight if none)
       D energy              net MW of plants on the hex (ERO Annual Report 2025, Table 6.5)
       L real estate          OSM building count (mostly imputed rent on dwellings)
       O, P, Q public sector  population
       all other sections     OSM building count x (1 + night-light DN / 10)
     If a municipality has no weight for a sector, the share goes by population.
  4. Taxes on products minus subsidies (GDP - GVA), and the EUR 3k rounding gap between the sum of
     sections and published GVA, are spread in proportion to hex GVA: every hex is scaled by
     GDP / sum(GVA_s), so the total equals 2024 GDP exactly (tested).

Known biases, shown in the app: employment is counted where people live, not where they work
(commuting to Prishtina is not captured); informal work is not counted; and in the four northern
municipalities the census employment counts are enumerated-only, so their gold is LOW CONFIDENCE.

DISTRICTS (per municipality), from the same census employment table:
  location quotient LQ_s = (emp_s,m / emp_m) / (emp_s,KS / emp_KS)
  a district is granted when LQ_s >= 1.25 and emp_s,m >= 300; a municipality with none gets its
  single highest-LQ sector among those with >= 100 workers. One district per type.
  Infrastructure districts are granted from located facilities: Aerodrome (OSM aerodrome with an
  IATA code), Power Plant (>= 20 MW net located), Mine (OSM mine with a resource tag, or >= 50 ha
  of mine/quarry land).
"""
import csv
import json
import numpy as np
import pandas as pd
import geopandas as gpd
import rasterio
from rasterio.features import rasterize
from rasterio.warp import Resampling
from common import RAW, WORK, ROOT, CRS, log
from s03_terrain import target_grid, warp_into
from s06_population import norm
import shapely

SECTIONS = list("ABCDEFGHIJKLMNOPQRS")
DISTRICT = {  # NACE section -> district shown in the game
    "A": "Farmland", "B": "Mine", "C": "Industrial Zone", "D": "Power Plant", "E": "Utilities",
    "F": "Builders' Yard", "G": "Commercial Hub", "H": "Logistics Hub", "I": "Tourism Quarter",
    "J": "Tech Campus", "K": "Financial District", "L": "Real Estate", "M": "Science Campus",
    "N": "Business Services", "O": "Government Plaza", "P": "Campus", "Q": "Hospital",
    "R": "Entertainment Complex", "S": "Craft Quarter",
}
SECTION_NAME = {
    "A": "Agriculture, forestry & fishing", "B": "Mining & quarrying", "C": "Manufacturing", "D": "Energy",
    "E": "Water & waste", "F": "Construction", "G": "Trade", "H": "Transport & storage",
    "I": "Accommodation & food", "J": "Information & communication", "K": "Finance & insurance",
    "L": "Real estate", "M": "Professional & scientific", "N": "Administrative services",
    "O": "Public administration", "P": "Education", "Q": "Health & social work",
    "R": "Arts & recreation", "S": "Other services",
}
SECTION_NAME_SQ = {
    "A": "Bujqësia, pylltaria dhe peshkimi", "B": "Xehetaria dhe guroret", "C": "Industria përpunuese", "D": "Energjia",
    "E": "Uji dhe mbeturinat", "F": "Ndërtimtaria", "G": "Tregtia", "H": "Transporti dhe magazinimi",
    "I": "Akomodimi dhe ushqimi", "J": "Informacioni dhe komunikimi", "K": "Financat dhe sigurimet",
    "L": "Patundshmëritë", "M": "Veprimtari profesionale dhe shkencore", "N": "Shërbime administrative",
    "O": "Administrata publike", "P": "Arsimi", "Q": "Shëndetësia dhe puna sociale",
    "R": "Arti dhe rekreacioni", "S": "Shërbime të tjera",
}


def main():
    hexes = gpd.read_parquet(WORK / "hexes_terrain.parquet")
    hp = pd.read_parquet(WORK / "hex_pop.parquet")
    hexes["pop"], hexes["buildings"], hexes["pop_residual"] = hp["pop"], hp["buildings"], hp["pop_residual"]
    munis = gpd.read_parquet(WORK / "munis.parquet")
    stats = pd.read_parquet(WORK / "muni_stats.parquet")
    gdp = json.loads((WORK / "gdp_2024.json").read_text())
    feats = gpd.read_parquet(WORK / "osm_features.parquet")
    refs = gpd.read_parquet(WORK / "osm_refs.parquet").set_index("osm_id")
    sett = pd.read_parquet(WORK / "settlements_located.parquet")
    sett["key"] = sett.settlement.map(norm)
    n, M = len(hexes), len(munis)
    area_km2 = (hexes.geometry.area * hexes.inside_frac / 1e6).to_numpy()

    # ---- night lights: mean DN per hex on the 30 m analysis grid ----
    transform, shape = target_grid(hexes)
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    hid = rasterize(((g, i + 1) for i, g in enumerate(hexes.geometry.intersection(border))), out_shape=shape,
                    transform=transform, fill=0, dtype="int32")
    ntl = warp_into([RAW / "nightlights/Harmonized_DN_NTL_2024_simVIIRS.tif"], transform, shape,
                    Resampling.bilinear, "float32", -1.0)
    m = (hid > 0) & (ntl >= 0)
    cnt = np.bincount(hid[m] - 1, minlength=n)
    hexes["ntl"] = np.where(cnt > 0, np.bincount(hid[m] - 1, ntl[m], n) / np.maximum(cnt, 1), np.nan)

    # ---- power plants (ERO 2025, Table 6.5) ----
    units = pd.read_csv(ROOT / "pipeline/curated/ero_2025_units.csv")
    pts = []
    for _, u in units.iterrows():
        geom = None
        if u.locate_by == "osm":
            geom = refs.geometry.get(u.locate_ref)
        elif u.locate_by == "settlement":   # ASK settlement located in step 6; only names unique in Kosovo
            c = sett[(sett.key == norm(u.locate_ref)) & sett.x.notna()]
            geom = shapely.Point(c.x.iloc[0], c.y.iloc[0]) if len(c) == 1 else None
        elif u.locate_by == "municipality":
            idx = stats.index[stats.name_sq == u.locate_ref]
            geom = munis.geometry[idx[0]].representative_point() if len(idx) else None
        pts.append(geom)
    units["geometry"] = pts
    units["located"] = units.geometry.notna()
    # municipality = polygon containing the unit; hex = nearest hex centre of that same municipality
    ug = gpd.GeoDataFrame(units[units.located], geometry="geometry", crs=CRS)
    mj = gpd.sjoin_nearest(ug, munis[["geometry"]], how="left")
    units.loc[ug.index, "muni"] = mj[~mj.index.duplicated()]["index_right"]
    centres = gpd.GeoDataFrame(hexes[["muni"]], geometry=gpd.points_from_xy(hexes.x, hexes.y), crs=CRS)
    for i, u in units[units.located].iterrows():
        c = centres[centres.muni == u.muni]
        units.loc[i, "hex"] = c.distance(u.geometry).idxmin()
    units["location_precision"] = units.locate_by.replace({"osm": "OSM feature", "settlement": "settlement",
                                                           "municipality": "municipality only"}).fillna("unlocated")
    units.loc[~units.located, "location_precision"] = "unlocated"
    hexes["mw_net"] = units[units.located].groupby("hex").net_mw.sum().reindex(hexes.index).fillna(0).to_numpy()
    hexes["mw_installed"] = units[units.located & (units.in_ero_total == 1)].groupby("hex").installed_mw.sum() \
        .reindex(hexes.index).fillna(0).to_numpy()
    log("econ", f"ERO units located {units.located.sum()}/{len(units)}; "
                f"net MW located {units[units.located].net_mw.sum():.1f} of {units.net_mw.sum():.1f}")

    # ---- mines, orchards/vineyards (OSM) ----
    def area_per_hex(kind, point_ha=1.0):
        f = feats[feats.kind == kind]
        polys = f[f.geom_type.isin(["Polygon", "MultiPolygon"])]
        pts_ = f[f.geom_type == "Point"]
        out = np.zeros(n)
        if len(polys):
            ov = gpd.overlay(hexes[["geometry"]].reset_index(), polys[["geometry"]], how="intersection")
            out += ov.assign(a=ov.area / 1e4).groupby("index").a.sum().reindex(hexes.index).fillna(0).to_numpy()
        if len(pts_):
            pj = gpd.sjoin(pts_, hexes[["geometry"]], predicate="within")
            out += pj.groupby("index_right").size().reindex(hexes.index).fillna(0).to_numpy() * point_ha
        return out
    hexes["mine_ha"] = area_per_hex("mine")
    hexes["orchard_ha"] = area_per_hex("orchard_vineyard")
    mines = feats[feats.kind == "mine"]
    res = mines[mines["resource"].notna()]
    rj = gpd.sjoin(gpd.GeoDataFrame(res, geometry=res.geometry.representative_point(), crs=CRS),
                   hexes[["geometry"]], predicate="within")
    hexes["resource"] = rj.groupby("index_right")["resource"].first().reindex(hexes.index)

    # ---- GOLD ----
    emp = stats[[f"emp_{s}" for s in SECTIONS]].to_numpy(float)           # M x 19
    mw_muni = units[units.located].groupby("muni").net_mw.sum().reindex(range(M)).fillna(0).to_numpy()
    popw = hexes["pop"].to_numpy()
    crop = hexes.lc_crop.to_numpy() * area_km2 * 100 + hexes.orchard_ha.to_numpy()   # ha
    ntlv = np.nan_to_num(hexes.ntl.to_numpy())
    default_w = hexes.buildings.to_numpy() * (1 + ntlv / 10)
    weights = {"A": crop, "B": hexes.mine_ha.to_numpy(), "D": hexes.mw_net.to_numpy(),
               "L": hexes.buildings.to_numpy().astype(float),
               "O": popw, "P": popw, "Q": popw}
    muni_of = hexes.muni.to_numpy()
    gva_hex = np.zeros(n)
    gva_muni_sec = np.zeros((M, len(SECTIONS)))
    hex_sec_top = np.full(n, -1)
    best = np.zeros(n)
    for k, s in enumerate(SECTIONS):
        total = gdp.get(s, 0.0)
        if s == "D":
            share = mw_muni / mw_muni.sum()
        elif s == "L":
            hh = stats.households.to_numpy(float)
            share = hh / hh.sum()
        else:
            share = emp[:, k] / emp[:, k].sum()
        gva_muni_sec[:, k] = total * share
        w_all = weights.get(s, default_w)
        contrib = np.zeros(n)
        for mi in range(M):
            hs = np.where(muni_of == mi)[0]
            w = w_all[hs]
            if w.sum() <= 0:
                w = default_w[hs] if default_w[hs].sum() > 0 else popw[hs]
            contrib[hs] = gva_muni_sec[mi, k] * w / w.sum()
        gva_hex += contrib
        better = contrib > best
        hex_sec_top[better] = k
        best[better] = contrib[better]
    scale = gdp["GDP"] / gva_hex.sum()
    gold = gva_hex * scale
    hexes["gold"] = gold                       # thousand EUR
    hexes["gold_top_sector"] = [SECTIONS[i] if i >= 0 else None for i in hex_sec_top]
    gold_muni_sec = gva_muni_sec * scale
    log("econ", f"gold total {gold.sum():,.0f} thousand EUR vs GDP {gdp['GDP']:,}")

    # ---- districts ----
    emp_tot = emp.sum(axis=1, keepdims=True)
    lq = (emp / emp_tot) / (emp.sum(axis=0) / emp.sum())
    aero = feats[(feats.kind == "aerodrome") & feats["iata"].notna()]
    aj = gpd.sjoin(gpd.GeoDataFrame(aero, geometry=aero.geometry.representative_point(), crs=CRS),
                   hexes[["geometry", "muni"]], predicate="within")
    districts = []
    for mi in range(M):
        ds = []
        for k, s in enumerate(SECTIONS):
            if lq[mi, k] >= 1.25 and emp[mi, k] >= 300:
                ds.append({"type": DISTRICT[s], "section": s, "sectionName": SECTION_NAME[s],
                           "basis": "employment", "workers": int(emp[mi, k]), "lq": round(float(lq[mi, k]), 2)})
        for _, a in aj[aj.muni == mi].iterrows():
            ds.append({"type": "Aerodrome", "basis": "facility", "facility": a["name"], "iata": a["iata"],
                       "hex": int(a.index_right), "source": f"OSM {a.osm_id}"})
        big_mw = units[(units.muni == mi) & units.located].groupby("hex").net_mw.sum()
        for h, mw in big_mw[big_mw >= 20].items():
            names = units[(units.hex == h)].unit.tolist()
            ds.append({"type": "Power Plant", "basis": "facility", "facility": ", ".join(names), "mwNet": round(float(mw), 2),
                       "hex": int(h), "source": "ERO Annual Report 2025, Table 6.5"})
        mh = np.where((muni_of == mi) & ((hexes.mine_ha.to_numpy() >= 50) | hexes.resource.notna().to_numpy()))[0]
        if len(mh):
            top = mh[np.argmax(hexes.mine_ha.to_numpy()[mh])]
            ds.append({"type": "Mine", "basis": "facility", "hex": int(top), "mineHa": round(float(hexes.mine_ha[top]), 1),
                       "resource": hexes.resource[top] if isinstance(hexes.resource[top], str) else None,
                       "source": "OpenStreetMap landuse=quarry / mine"})
        # every municipality gets at least its most specialised sector (>= 100 workers)
        if not any(d["basis"] == "employment" for d in ds):
            ok = np.where(emp[mi] >= 100)[0]
            if len(ok):
                k = ok[np.argmax(lq[mi, ok])]
                ds.append({"type": DISTRICT[SECTIONS[k]], "section": SECTIONS[k], "sectionName": SECTION_NAME[SECTIONS[k]],
                           "basis": "employment (top LQ)", "workers": int(emp[mi, k]), "lq": round(float(lq[mi, k]), 2)})
        # one district per type; facilities and employment evidence merged
        merged = {}
        for d in ds:
            t = merged.setdefault(d["type"], {"type": d["type"], "evidence": []})
            t["evidence"].append({k: v for k, v in d.items() if k != "type"})
            if "hex" in d and "hex" not in t:
                t["hex"] = d["hex"]
        districts.append(list(merged.values()))

    hexes.drop(columns="geometry").to_parquet(WORK / "hex_econ.parquet")
    log("econ", "unlocated ERO units: " + ", ".join(f"{u.unit} ({u.net_mw} MW)" for u in units[~units.located].itertuples()))
    units.drop(columns="geometry").to_parquet(WORK / "ero_units.parquet")
    pd.DataFrame(gold_muni_sec, columns=SECTIONS).to_parquet(WORK / "gold_muni_sector.parquet")
    (WORK / "districts.json").write_text(json.dumps(districts, ensure_ascii=False))
    (WORK / "sections.json").write_text(json.dumps({"names": SECTION_NAME, "namesSq": SECTION_NAME_SQ, "districts": DISTRICT}))
    gm = gold_muni_sec.sum(axis=1)
    order = np.argsort(-gm)
    log("econ", "top gold: " + ", ".join(f"{stats.name_sq[i]} €{gm[i] / 1e6:.2f}bn" for i in order[:5]))
    log("econ", f"districts granted: {sum(len(d) for d in districts)} "
                f"(municipalities without any: {sum(1 for d in districts if not d)})")


if __name__ == "__main__":
    main()
