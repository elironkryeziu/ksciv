"""Step 10: lens values for the app plus a summary table (min, max, missing) of every lens.

Hex-level lenses carry one value per hex; municipal lenses carry one value per municipality and are
painted on all of its hexes. Missing values are null in the JSON and drawn hatched; they are never
filled in. Values from the four municipalities ASK estimated (decision 2026-12-01) are flagged
`lowCoverage` and drawn with a light hatch on top of their colour.
"""
import json
import numpy as np
import pandas as pd
from common import WORK, OUT, ROOT, write_json, log


def arr(v, nd=3):
    v = np.asarray(v, float)
    return [None if not np.isfinite(x) else round(float(x), nd) for x in v]


def main():
    econ = pd.read_parquet(WORK / "hex_econ.parquet")
    ctx = pd.read_parquet(WORK / "hex_context.parquet")
    munis = json.loads((OUT / "munis.json").read_text())["munis"]
    area_km2 = (np.sqrt(3) / 2 * 1.5 ** 2) * econ.inside_frac.to_numpy()
    low = [m["id"] for m in munis if m["askEstimate"]]
    share = lambda num, den: [round(num(m) / den(m), 4) if den(m) else None for m in munis]

    L = []
    def hex_lens(id_, label, group, values, unit, scale, palette, source, nd=2, note=""):
        L.append({"id": id_, "label": label, "group": group, "level": "hex", "values": arr(values, nd), "unit": unit,
                  "scale": scale, "palette": palette, "source": source, "note": note})
    def muni_lens(id_, label, group, values, unit, scale, palette, source, note="", **extra):
        L.append({"id": id_, "label": label, "group": group, "level": "muni", "values": values, "unit": unit,
                  "scale": scale, "palette": palette, "source": source, "note": note, "lowCoverage": low, **extra})

    hex_lens("population", "Population density", "People", econ["pop"] / area_km2, "people/km²", "log", "heat",
             "ASK Census 2024 (with estimation), placed by settlement + OSM buildings", 1)
    hex_lens("gold", "Gold: estimated GDP", "Economy", econ.gold / area_km2, "k€/km²", "log", "gold",
             "ESTIMATE: ASK GDP 2024 split by census employment and proxies (see SOURCES.md)", 1,
             "Kosova publishes no GDP by municipality; this is a documented model whose total equals 2024 GDP.")
    hex_lens("nightlights", "Night lights", "Economy", econ.ntl, "DN (0–63)", "linear", "night",
             "Harmonized DMSP/VIIRS 2024 (Li et al., CC BY 4.0)", 1)
    muni_lens("education", "Tertiary education", "People",
              share(lambda m: m["edu"]["tertiary"], lambda m: m["edu"]["pop15"]), "share of 15+", "linear", "blue",
              "ASK Census 2024, tabcensusedu3 (higher school, bachelor, postgraduate, doctorate)")
    muni_lens("age", "Aged 65+", "People", share(lambda m: m["age"]["65+"], lambda m: m["pop"]), "share of population",
              "linear", "purple", "ASK Census 2024 with estimation, tab04census")
    muni_lens("youth", "Aged 0–14", "People", share(lambda m: m["age"]["0-14"], lambda m: m["pop"]), "share of population",
              "linear", "green", "ASK Census 2024 with estimation, tab04census")
    hex_lens("energy", "Power generation", "Infrastructure", np.where(econ.mw_net > 0, econ.mw_net, np.nan), "MW net",
             "log", "gold", "ERO Annual Report 2025, Table 6.5; locations from OSM", 2,
             "Hexes without a located plant are blank. 23 small units (82 MW net) could not be located.")
    hex_lens("mining", "Mines & quarries", "Infrastructure", np.where(econ.mine_ha > 0, econ.mine_ha, np.nan), "ha",
             "sqrt", "brown", "OpenStreetMap landuse=quarry / mine", 1)
    hex_lens("transport", "Transport", "Infrastructure", np.where(ctx.transport_index > 0, ctx.transport_index, np.nan),
             "index (km-weighted)", "sqrt", "blue", "OpenStreetMap: 3×motorway + 2×trunk + 1×primary + 2×rail km", 2)
    hex_lens("protected", "Protected areas", "Nature", np.where(ctx.protected_share > 0, ctx.protected_share, np.nan),
             "share of hex", "linear", "green", "OpenStreetMap protected areas (national parks, reserves, monuments)", 3,
             "WDPA has no downloadable Kosova extract; OSM areas match the founding laws of both national parks within 0.1%.")
    hex_lens("heritage", "Listed heritage", "Culture", np.where(ctx.heritage_n > 0, ctx.heritage_n, np.nan), "sites",
             "sqrt", "purple", "Wikidata (CC0): items with a heritage designation (P1435)", 0,
             "Designations are shown as recorded in Wikidata.")
    hex_lens("temperature", "Mean temperature", "Climate", ctx.temp_c, "°C (1981–2010)", "linear", "thermal",
             "CHELSA V2.1 bio1", 1)
    hex_lens("precipitation", "Precipitation", "Climate", ctx.precip_mm, "mm/year (1981–2010)", "linear", "blue",
             "CHELSA V2.1 bio12", 0)
    hex_lens("flood", "Flood hazard (100-yr)", "Hazards", ctx.flood_share, "share of land flooded", "sqrt", "blue",
             "JRC CEMS-GloFAS v2.1.2 river flood depth RP100 (via Source Cooperative mirror)", 3,
             "Modelled river floods only; not an official national flood map.")
    hex_lens("seismic", "Earthquake hazard", "Hazards", ctx.pga_g, "PGA g (475-yr)", "linear", "heat",
             "GEM Global Seismic Hazard Map v2023.1 (CC BY-NC-SA 4.0)", 3)
    groups = sorted({k for m in munis for k in m["ethnicity"]})
    muni_lens("ethnicity", "Census: ethnic affiliation", "People", None, "share of population", "linear", "purple",
              "ASK Census 2024 with estimation, census2024_63",
              "A neutral census lens: pick a group to see its share. Not used anywhere in the game.",
              groups={g: share(lambda m, g=g: m["ethnicity"].get(g) or 0, lambda m: m["pop"]) for g in groups})

    # null means "nothing here" (drawn dimmed) for presence lenses, "missing data" (hatched) otherwise
    for l in L:
        l["nullMeans"] = "none" if l["id"] in ("energy", "mining", "transport", "protected", "heritage") else "missing"

    # data coverage (categorical)
    lowm = set(low)
    muni_of = pd.read_json(OUT / "hexes.json", typ="series")["muni"]
    resid = np.where(econ["pop"] > 0, econ.pop_residual / econ["pop"].clip(lower=1e-9), 0)
    miss_any = ctx[["temp_c", "precip_mm", "flood_share", "pga_g"]].isna().any(axis=1).to_numpy() | econ.ntl.isna().to_numpy()
    cov = np.zeros(len(econ))
    cov[resid >= 0.5] = 1
    cov[np.isin(muni_of, list(lowm))] = 2
    cov[miss_any] = 3
    L.append({"id": "coverage", "label": "Data coverage", "group": "Data", "level": "hex", "values": cov.astype(int).tolist(),
              "unit": "", "scale": "categorical", "palette": "categorical",
              "categories": ["Census counted, settlements located", "Population mostly spread by buildings (unlocated settlements)",
                             "ASK estimate (low census enumeration)", "A hex-level input is missing"],
              "hatched": [2, 3], "source": "Derived from all inputs", "note": ""})

    # Albanian text for every lens (label, group, unit, note, categories)
    SQ = {
        "population": ("Dendësia e popullsisë", "Njerëzit", "banorë/km²", ""),
        "gold": ("Ari: BPV e vlerësuar", "Ekonomia", "mijë €/km²",
                 "Kosova nuk publikon BPV sipas komunave; ky është një model i dokumentuar, totali i të cilit është i barabartë me BPV-në e 2024."),
        "nightlights": ("Dritat e natës", "Ekonomia", "DN (0–63)", ""),
        "education": ("Arsimi i lartë", "Njerëzit", "pjesë e moshës 15+", ""),
        "age": ("Mosha 65+", "Njerëzit", "pjesë e popullsisë", ""),
        "youth": ("Mosha 0–14", "Njerëzit", "pjesë e popullsisë", ""),
        "energy": ("Prodhimi i energjisë", "Infrastruktura", "MW neto",
                   "Gjashtëkëndëshat pa central të gjetur janë bosh. 23 njësi të vogla (82 MW neto) nuk u gjetën në hartë."),
        "mining": ("Minierat dhe guroret", "Infrastruktura", "ha", ""),
        "transport": ("Transporti", "Infrastruktura", "indeks (km të peshuar)", ""),
        "protected": ("Zonat e mbrojtura", "Natyra", "pjesë e gjashtëkëndëshit",
                      "WDPA nuk ka shkarkim për Kosovën; zonat e OSM përputhen brenda 0,1% me ligjet themeluese të dy parqeve kombëtare."),
        "heritage": ("Trashëgimia e listuar", "Kultura", "vende", "Statuset shfaqen siç janë regjistruar në Wikidata."),
        "temperature": ("Temperatura mesatare", "Klima", "°C (1981–2010)", ""),
        "precipitation": ("Reshjet", "Klima", "mm/vit (1981–2010)", ""),
        "flood": ("Rreziku nga përmbytjet (100 vjet)", "Rreziqet", "pjesë e tokës së përmbytur",
                  "Vetëm përmbytje të modeluara të lumenjve; nuk është hartë zyrtare kombëtare e përmbytjeve."),
        "seismic": ("Rreziku nga tërmetet", "Rreziqet", "PGA g (475 vjet)", ""),
        "ethnicity": ("Regjistrimi: përkatësia etnike", "Njerëzit", "pjesë e popullsisë",
                      "Lente neutrale e regjistrimit: zgjidhni një grup për të parë pjesën e tij. Nuk përdoret askund në lojë."),
        "coverage": ("Mbulimi i të dhënave", "Të dhënat", "", ""),
    }
    for l in L:
        lab, grp, unit, note = SQ[l["id"]]
        l["sq"] = {"label": lab, "group": grp, "unit": unit, "note": note}
    next(l for l in L if l["id"] == "coverage")["sq"]["categories"] = ["Regjistrim i plotë, vendbanimet të gjetura",
                                 "Popullsia kryesisht e shpërndarë sipas ndërtesave (vendbanime pa vendndodhje)",
                                 "Vlerësim i ASK (numërim i ulët në regjistrim)", "Mungon një e dhënë e gjashtëkëndëshit"]

    # summary
    rows = []
    for l in L:
        if l["id"] == "ethnicity":
            vals = [v for g in l["groups"].values() for v in g]
        else:
            vals = l["values"]
        v = np.array([x for x in vals if x is not None], float)
        n = len(vals) if l["id"] != "ethnicity" else len(munis)
        miss = sum(1 for x in l["values"] if x is None) if l["id"] != "ethnicity" else 0
        l["missing"] = miss
        l["min"], l["max"] = (round(float(v.min()), 4), round(float(v.max()), 4)) if len(v) else (None, None)
        rows.append({"lens": l["id"], "level": l["level"], "n": n, "min": l["min"], "max": l["max"], "missing / blank": miss,
                     "low coverage": len(l.get("lowCoverage", [])) if l["level"] == "muni" else int((cov == 2).sum()) if l["id"] == "coverage" else ""})
    write_json(OUT / "lenses.json", L)
    df = pd.DataFrame(rows)
    print(df.to_string(index=False))
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs/lens_summary.md").write_text(
        "# Lens summary\n\nWritten by `pipeline/s10_lenses.py`. For hex lenses, 'missing / blank' counts hexes with no value: "
        "either a missing input, or nothing to show (no plant, mine, road, protected area or heritage site).\n\n"
        + df.to_markdown(index=False) + "\n")
    log("lenses", f"{len(L)} lenses written")


if __name__ == "__main__":
    main()
