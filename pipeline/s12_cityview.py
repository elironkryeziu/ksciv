"""Step 12: data for the City View: yields per municipality (in real units, with rank of 38) and
the settlement list.

Yields (each is a measured quantity, not a game formula):
  food        cropland (ESA WorldCover 2021) + orchards/vineyards (OSM), hectares
  production  net MW located (ERO 2025), mine/quarry land (OSM, ha), manufacturing workers (census, NACE C)
              ranked by manufacturing workers; MW and mines shown alongside
  gold        estimated GDP (k EUR) - the model in s07_economy.py
  science     residents 15+ with tertiary education (census) and OSM university/college features
  culture     Wikidata heritage items and wonders inside the municipality
"""
import json
import numpy as np
import pandas as pd
import geopandas as gpd
from common import WORK, OUT, CRS, write_json, log


def main():
    hexes = pd.read_parquet(WORK / "hex_econ.parquet")
    ctx = pd.read_parquet(WORK / "hex_context.parquet")
    munis = json.loads((OUT / "munis.json").read_text())["munis"]
    st = pd.read_parquet(WORK / "settlements_located.parquet")
    feats = gpd.read_parquet(WORK / "osm_features.parquet")
    mgeo = gpd.read_parquet(WORK / "munis.parquet")
    her = pd.read_parquet(WORK / "heritage.parquet")
    wonders = json.loads((OUT / "wonders.json").read_text())["wonders"]
    area_ha = (np.sqrt(3) / 2 * 1.5 ** 2) * 100 * hexes.inside_frac

    def count_osm(kind):
        f = feats[feats.kind == kind]
        f = gpd.GeoDataFrame(f, geometry=f.geometry.representative_point(), crs=CRS)
        j = gpd.sjoin(f, mgeo[["geometry"]], predicate="within")
        return j.groupby("index_right").size().reindex(range(len(mgeo))).fillna(0).astype(int), j

    uni, uj = count_osm("university")
    hosp, _ = count_osm("hospital")
    hex_muni = hexes.muni.to_numpy()
    by = lambda col: pd.Series(col).groupby(hex_muni).sum().reindex(range(len(mgeo))).fillna(0)
    crop_ha = by((hexes.lc_crop * area_ha).to_numpy()) + by(hexes.orchard_ha.to_numpy())
    mine_ha = by(hexes.mine_ha.to_numpy())
    her_n = her.assign(m=hex_muni[her.hex.to_numpy()]).groupby("m").size().reindex(range(len(mgeo))).fillna(0).astype(int)
    won_by = {}
    for w in wonders:
        won_by.setdefault(int(hex_muni[w["hex"]]), []).append({"name": w["nameEn"], "nameSq": w.get("nameSq") or w["nameEn"], "kind": w["kind"], "rank": w["rank"], "qid": w["qid"]})
    prot = by((ctx.protected_share * area_ha).to_numpy())

    rows = []
    for m in munis:
        i = m["id"]
        rows.append({
            "id": i,
            "food": {"value": round(float(crop_ha[i])), "unit": "ha cropland & orchards",
                     "agriWorkers": m["employment"]["A"]},
            "production": {"value": m["employment"]["C"], "unit": "manufacturing workers",
                           "mwNet": m["powerMwNet"], "mineHa": round(float(mine_ha[i])),
                           "miningWorkers": m["employment"]["B"]},
            "gold": {"value": m["gold"], "unit": "k€ (estimate)", "perCapita": m["goldPerCapita"]},
            "science": {"value": m["edu"]["tertiary"], "unit": "residents 15+ with tertiary education",
                        "universities": int(uni[i])},
            "culture": {"value": int(her_n[i]), "unit": "listed heritage sites", "wonders": won_by.get(i, [])},
            "hospitals": int(hosp[i]), "protectedHa": round(float(prot[i])),
            # territory (Municipality View): km of OSM motorway/trunk/primary/rail and protected areas by name
            "roadsKm": {k: round(float(ctx.loc[hex_muni == i, f"{k}_km"].sum()), 1) for k in ("motorway", "trunk", "primary", "rail")},
            "protectedNames": sorted({n for n in ctx.protected_name[hex_muni == i].dropna()}),
        })
    for key in ("food", "production", "gold", "science", "culture"):
        order = sorted(rows, key=lambda r: -(r[key]["value"] or 0))
        for k, r in enumerate(order):
            r[key]["rank"] = k + 1

    sett = []
    for s in st.itertuples():
        sett.append({"m": int(s.muni), "n": s.settlement, "sr": s.name_sr if isinstance(s.name_sr, str) else None,
                     "p": int(s.pop) if pd.notna(s.pop) else None,
                     "h": int(s.households) if pd.notna(s.households) else None, "loc": s.match})
    write_json(OUT / "cityview.json", {"munis": rows, "settlements": sett,
                                       "universityNames": {int(k): sorted(set(v.dropna())) for k, v in uj.groupby("index_right")["name"]}})
    log("cityview", f"yields for {len(rows)} municipalities, {len(sett)} settlements; top food: "
                    f"{[munis[r['id']]['nameSq'] for r in sorted(rows, key=lambda r: r['food']['rank'])[:3]]}")


if __name__ == "__main__":
    main()
