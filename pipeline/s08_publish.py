"""Step 8: write the app's data files for cities, municipalities, settlements, plants and per-hex stats.

City rule: each municipality is one city. The city sits on the hex of the municipal seat, which is the
settlement whose name matches the municipality's name (any spelling in curated/municipalities.csv),
or the most populous located settlement when no name matches. The banner shows the municipality's
2024 population. Other settlements with >= 5,000 people are shown as towns.
Serbian names come from OpenStreetMap (name:sr, name:sr-Latn); Albanian names from ASK / OSM name:sq.
"""
import json
import math
import numpy as np
import pandas as pd
import csv
import geopandas as gpd
from common import WORK, OUT, ROOT, write_json, log
from s06_population import norm

TOWN_MIN_POP = 5000
# Serbian Cyrillic -> Gaj's Latin (official one-to-one mapping)
SR_LATN = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџшАБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ",
                   ["a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l", "lj", "m", "n", "nj", "o", "p",
                    "r", "s", "t", "ć", "u", "f", "h", "c", "č", "dž", "š",
                    "A", "B", "V", "G", "D", "Đ", "E", "Ž", "Z", "I", "J", "K", "L", "Lj", "M", "N", "Nj", "O", "P",
                    "R", "S", "T", "Ć", "U", "F", "H", "C", "Č", "Dž", "Š"]))


def sr_latin(cyr):
    return "".join(SR_LATN.get(ch, ch) for ch in cyr) if isinstance(cyr, str) else None


def clean(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    return v


def main():
    hexes = pd.read_parquet(WORK / "hex_econ.parquet")
    munis = gpd.read_parquet(WORK / "munis.parquet")
    stats = pd.read_parquet(WORK / "muni_stats.parquet")
    admin = gpd.read_parquet(WORK / "osm_admin.parquet")
    st = pd.read_parquet(WORK / "settlements_located.parquet")
    units = pd.read_parquet(WORK / "ero_units.parquet")
    gold_sec = pd.read_parquet(WORK / "gold_muni_sector.parquet")
    districts = json.loads((WORK / "districts.json").read_text())
    sections = json.loads((WORK / "sections.json").read_text())
    meta = json.loads((WORK / "grid_meta.json").read_text())
    x0, y0 = meta["x0"], meta["y0"]

    # Serbian municipality names: OSM admin_level=6 polygon with the largest overlap
    ov = gpd.overlay(munis[["geometry"]].reset_index(), admin, how="intersection")
    ov["a"] = ov.area
    best = ov.sort_values("a").groupby("index").tail(1).set_index("index")
    strip = lambda s, p: s.replace(p, "").strip() if isinstance(s, str) else None
    name_sr = [strip(best.loc[i].get("name:sr"), "Општина") for i in range(len(munis))]
    # Latin from the Cyrillic name for every municipality (OSM name:sr-Latn is incomplete and has typos)
    name_sr_latn = [sr_latin(name_sr[i]) for i in range(len(munis))]

    # hex lookup for settlements
    hexes_g = gpd.GeoDataFrame(hexes[["muni"]], geometry=gpd.points_from_xy(hexes.x, hexes.y), crs="EPSG:32634")
    loc = st[st.x.notna()].copy()
    for i, s in loc.iterrows():
        c = hexes_g[hexes_g.muni == s.muni]
        loc.loc[i, "hex"] = c.distance(gpd.points_from_xy([s.x], [s.y])[0]).idxmin()
    st.loc[loc.index, "hex"] = loc.hex

    seat_names = {r["gb_name"]: [r["gb_name"], r["name_sq"], *r["ask_aliases"].split("|")]
                  for r in csv.DictReader(open(ROOT / "pipeline/curated/municipalities.csv"))}
    cities, towns, muni_out = [], [], []
    for m in range(len(munis)):
        row = stats.loc[m]
        sm = st[(st.muni == m) & st.hex.notna()].sort_values("pop", ascending=False)
        seat_keys = {norm(a) for a in seat_names[row.gb_name]}
        seat = sm[sm.settlement.map(norm).isin(seat_keys)]
        city = seat.iloc[0] if len(seat) else (sm.iloc[0] if len(sm) else None)
        if city is not None:
            cities.append({"muni": m, "name": row.name_sq, "nameSr": name_sr[m], "nameSrLatn": name_sr_latn[m],
                           "seat": city.settlement.title() if city.settlement.isupper() else city.settlement,
                           "seatRule": "name match" if len(seat) else "largest settlement",
                           "seatPop": int(city["pop"]), "pop": int(row["pop"]), "hex": int(city.hex),
                           "askEstimate": bool(row.ask_estimate)})
        for _, t in sm.iterrows():
            if city is not None and t.name == city.name:
                continue
            if t["pop"] >= TOWN_MIN_POP:
                towns.append({"muni": m, "name": t.settlement, "nameSr": clean(t.name_sr),
                              "nameSrLatn": clean(t.name_sr_latn), "pop": int(t["pop"]), "hex": int(t.hex)})
        hm = hexes[hexes.muni == m]
        emp = {s: int(row[f"emp_{s}"]) for s in sections["names"]}
        g = gold_sec.loc[m]
        eth = {c[4:]: clean(row[c]) for c in stats.columns if c.startswith("eth_")}
        muni_out.append({
            "id": m, "nameSq": row.name_sq, "nameSr": name_sr[m], "nameSrLatn": name_sr_latn[m],
            "pop": int(row["pop"]), "popEnumerated": int(row.pop_enumerated), "askEstimate": bool(row.ask_estimate),
            "pop2011": clean(row.pop_2011),
            # change between the 2011 and 2024 census counts (same enumerated basis); None where 2011 is missing
            "growth": round(float(row.pop_enumerated / row.pop_2011 - 1), 4) if row.pop_2011 == row.pop_2011 else None,
            "households": clean(row.households),
            "age": {"0-14": clean(row.age_0_14), "15-64": clean(row.age_15_64), "65+": clean(row.age_65p)},
            "edu": {"pop15": clean(row.edu_pop15), "tertiary": clean(row.edu_tertiary), "none": clean(row.edu_none)},
            "employment": emp, "employmentTotal": int(row.emp_total), "ethnicity": eth,
            "gold": round(float(g.sum()), 1), "goldBySector": {s: round(float(v), 1) for s, v in g.items()},
            "goldPerCapita": round(float(g.sum()) * 1000 / row["pop"]),
            "goldConfidence": "low" if row.ask_estimate else "model",
            "areaKm2": round(float(munis.geometry[m].area / 1e6), 1), "hexes": int(len(hm)),
            "buildings": int(hm.buildings.sum()),
            "settlements": int((st.muni == m).sum()), "settlementsLocated": int(((st.muni == m) & st.hex.notna()).sum()),
            "districts": districts[m],
            "powerMwNet": round(float(units[(units.muni == m) & units.located].net_mw.sum()), 2),
        })

    sec_list = list(sections["names"])
    res_vals = sorted({r for r in hexes.resource.dropna()})
    write_json(OUT / "hexstats.json", {
        "pop": hexes["pop"].round().astype(int).tolist(),
        "popResidualShare": np.where(hexes["pop"] > 0, hexes.pop_residual / hexes["pop"].clip(lower=1e-9), 0).round(2).tolist(),
        "gold": hexes.gold.round(1).tolist(),
        "goldTop": [sec_list.index(s) if isinstance(s, str) else -1 for s in hexes.gold_top_sector],
        "buildings": hexes.buildings.astype(int).tolist(),
        "ntl": hexes.ntl.round(1).fillna(-1).tolist(),
        "mwNet": hexes.mw_net.round(2).tolist(),
        "mineHa": hexes.mine_ha.round(1).tolist(),
        "resource": [res_vals.index(r) if isinstance(r, str) else -1 for r in hexes.resource],
        "enums": {"sections": sec_list, "resource": res_vals},
    })
    write_json(OUT / "munis.json", {"munis": muni_out, "sections": sections,
                                    "national": {"pop": int(stats["pop"].sum()), "gdp2024": round(float(gold_sec.values.sum()))}})
    write_json(OUT / "cities.json", {"cities": cities, "towns": towns})
    plants = []
    for u in units.itertuples():
        plants.append({"unit": u.unit, "source": u.source, "installedMw": u.installed_mw, "netMw": u.net_mw,
                       "year": int(u.entry_year), "inEroTotal": bool(u.in_ero_total),
                       "hex": clean(int(u.hex)) if u.located else None, "precision": u.location_precision,
                       "note": clean(u.note)})
    write_json(OUT / "plants.json", plants)
    log("publish", f"{len(cities)} cities, {len(towns)} towns, {len(plants)} plant units, "
                   f"Serbian names found {sum(1 for n in name_sr if n)}/38")
    log("publish", "seats: " + ", ".join(f"{c['seat']}{'' if c['seatRule'] == 'name match' else '*'}" for c in cities)
        + "  (* = largest settlement, no name match)")


if __name__ == "__main__":
    main()
