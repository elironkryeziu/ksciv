"""Step 13: advisors. Each insight is a sentence generated from the computed data, carrying its
numbers, its source, and optionally a lens to switch on and a hex to fly to. No insight is written
by hand, and none expresses an opinion or a political position.
"""
import json
import numpy as np
import pandas as pd
from common import WORK, OUT, write_json, log


def main():
    munis = json.loads((OUT / "munis.json").read_text())["munis"]
    cities = {c["muni"]: c for c in json.loads((OUT / "cities.json").read_text())["cities"]}
    econ = pd.read_parquet(WORK / "hex_econ.parquet")
    ctx = pd.read_parquet(WORK / "hex_context.parquet")
    gdp = json.loads((WORK / "gdp_2024.json").read_text())
    sections = json.loads((WORK / "sections.json").read_text())["names"]
    plants = json.loads((OUT / "plants.json").read_text())
    wonders = json.loads((OUT / "wonders.json").read_text())["wonders"]
    cv = json.loads((OUT / "cityview.json").read_text())["munis"]
    her = pd.read_parquet(WORK / "heritage.parquet")
    hexes = pd.read_parquet(WORK / "hexes_terrain.parquet", columns=["muni", "lc_tree", "inside_frac"])
    name = lambda i: munis[i]["nameSq"]
    seat_hex = lambda i: cities[i]["hex"]
    pop_tot = sum(m["pop"] for m in munis)
    gold_tot = sum(m["gold"] for m in munis)
    ok = [m for m in munis if not m["askEstimate"]]        # extremes exclude low-coverage municipalities
    pct = lambda x: f"{100 * x:.1f}%"
    eur = lambda k: f"€{k / 1e6:.2f}bn" if k >= 1e6 else f"€{k / 1e3:.0f}m"
    A = {}

    def add(adv, text, source, lens=None, hex_=None):
        A.setdefault(adv, []).append({"text": text, "source": source, "lens": lens,
                                      "hex": int(hex_) if hex_ is not None else None})

    # ---- Economy ----
    top = max(munis, key=lambda m: m["gold"])
    add("economy", f"{top['nameSq']} produces an estimated {pct(top['gold'] / gold_tot)} of Kosovo's 2024 GDP "
                   f"({eur(top['gold'])}) with {pct(top['pop'] / pop_tot)} of its people.",
        "Gold model (estimate) · ASK Census 2024", "gold", seat_hex(top["id"]))
    secs = sorted(((k, v) for k, v in gdp.items() if len(k) == 1), key=lambda kv: -kv[1])
    k0, v0 = secs[0]
    add("economy", f"The largest sector is {sections[k0].lower()}: {eur(v0)} of value added, "
                   f"{pct(v0 / gdp['GVA'])} of gross value added in 2024.", "ASK gdp09 (2024, current prices)")
    pc = sorted(ok, key=lambda m: -m["goldPerCapita"])
    add("economy", f"Highest estimated gold per person: {pc[0]['nameSq']} (€{pc[0]['goldPerCapita']:,}). Lowest: "
                   f"{pc[-1]['nameSq']} (€{pc[-1]['goldPerCapita']:,}). National average: €{round(gold_tot * 1000 / pop_tot):,}.",
        "Gold model (estimate); excludes the 4 municipalities with ASK population estimates", "gold", seat_hex(pc[0]["id"]))
    emp = pd.DataFrame([m["employment"] for m in munis]).astype(float)
    lq = (emp.div(emp.sum(axis=1), axis=0)) / (emp.sum(axis=0) / emp.values.sum())
    lqC = lq["C"].where(emp["C"] >= 300)
    i = int(lqC.idxmax())
    add("economy", f"Manufacturing is most concentrated in {name(i)}: {int(emp.loc[i, 'C']):,} manufacturing workers, "
                   f"{lq.loc[i, 'C']:.1f}× the national share.", "ASK Census 2024, lc13ensus", None, seat_hex(i))
    tot_emp = int(emp.values.sum())
    add("economy", f"The census counted {tot_emp:,} employed residents aged 15–64 with a known sector of work ({pct(tot_emp / pop_tot)} of the population).",
        "ASK Census 2024, lc13ensus")
    hb = int(econ.ntl.idxmax())
    add("economy", f"The brightest night-light hex is in {name(int(econ.muni[hb]))}.", "Harmonized DMSP/VIIRS 2024", "nightlights", hb)

    # ---- Science ----
    edu = sorted(ok, key=lambda m: -m["edu"]["tertiary"] / m["edu"]["pop15"])
    nat = sum(m["edu"]["tertiary"] for m in ok) / sum(m["edu"]["pop15"] for m in ok)
    add("science", f"Tertiary education among adults is highest in {edu[0]['nameSq']} "
                   f"({pct(edu[0]['edu']['tertiary'] / edu[0]['edu']['pop15'])}) and lowest in {edu[-1]['nameSq']} "
                   f"({pct(edu[-1]['edu']['tertiary'] / edu[-1]['edu']['pop15'])}). Across all fully counted municipalities: {pct(nat)}.",
        "ASK Census 2024, tabcensusedu3", "education", seat_hex(edu[0]["id"]))
    uni = sorted(cv, key=lambda r: -r["science"]["universities"])
    add("science", f"OpenStreetMap maps {sum(r['science']['universities'] for r in cv)} university or college features. "
                   f"{uni[0]['science']['universities']} are in {name(uni[0]['id'])}.", "OpenStreetMap amenity=university|college")
    jm = max(ok, key=lambda m: m["employment"]["J"] / max(m["employmentTotal"], 1))
    add("science", f"Information & communication jobs make up the largest share of work in {jm['nameSq']} "
                   f"({pct(jm['employment']['J'] / jm['employmentTotal'])}).", "ASK Census 2024, lc13ensus", None, seat_hex(jm["id"]))
    young = max(ok, key=lambda m: m["age"]["0-14"] / m["pop"])
    add("science", f"The youngest population is in {young['nameSq']}, where {pct(young['age']['0-14'] / young['pop'])} are aged 0–14.",
        "ASK Census 2024, tab04census", "youth", seat_hex(young["id"]))

    # ---- Culture ----
    hm = her.assign(m=hexes.muni.to_numpy()[her.hex.to_numpy()]).groupby("m").size().sort_values(ascending=False)
    add("culture", f"Wikidata lists {len(her)} sites with a heritage designation in Kosovo. "
                   f"The most are in {name(int(hm.index[0]))} ({int(hm.iloc[0])}).",
        "Wikidata P1435 (CC0)", "heritage", seat_hex(int(hm.index[0])))
    un = [w for w in wonders if w["category"] == "unesco"]
    add("culture", f"{len(un)} components of a UNESCO World Heritage site are in Kosovo: "
                   f"{', '.join(w['nameEn'] for w in sorted(un, key=lambda w: w['rank']))}.", "Wikidata P1435", "heritage", un[0]["hex"])
    nw = min((w for w in wonders if w["kind"] == "natural"), key=lambda w: w["rank"])
    add("culture", f"The top natural wonder by the ranking rule is {nw['nameEn']} (score {nw['score']['total']}).",
        "Wonder rule: tier + size + fame", "protected", nw["hex"])
    cw = [w for w in wonders if w["kind"] == "cultural" and w["category"] != "unesco"]
    cw0 = min(cw, key=lambda w: w["rank"])
    add("culture", f"Among listed sites outside the UNESCO group, {cw0['nameEn']} has the most Wikipedia editions ({cw0['sitelinks']}).",
        "Wikidata sitelinks", None, cw0["hex"])

    # ---- Infrastructure ----
    tot_net = sum(p["netMw"] for p in plants if p["inEroTotal"])
    coal = sum(p["netMw"] for p in plants if p["inEroTotal"] and p["source"] == "coal")
    add("infrastructure", f"Kosova A and B provide {coal:.0f} of {tot_net:,.0f} MW of net generating capacity ({pct(coal / tot_net)}).",
        "ERO Annual Report 2025, Table 6.5", "energy", int(econ.mw_net.idxmax()))
    wind = sum(p["netMw"] for p in plants if p["source"] == "wind")
    solar = sum(p["netMw"] for p in plants if p["source"] == "solar")
    hydro = sum(p["netMw"] for p in plants if p["source"] == "hydro")
    add("infrastructure", f"Renewables: {wind:.0f} MW wind, {hydro:.0f} MW hydro and {solar:.0f} MW solar (net).",
        "ERO Annual Report 2025, Table 6.5", "energy")
    unl = [p for p in plants if p["hex"] is None]
    add("infrastructure", f"{len(unl)} small generating units ({sum(p['netMw'] for p in unl):.0f} MW net) could not be located "
                          "on the map and are listed only.", "ERO 2025 · OpenStreetMap")
    add("infrastructure", f"OpenStreetMap maps {ctx.motorway_km.sum():.0f} km of motorway, {ctx.trunk_km.sum():.0f} km of trunk road "
                          f"and {ctx.rail_km.sum():.0f} km of railway in Kosovo.", "OpenStreetMap", "transport")
    mh = int(econ.mine_ha.idxmax())
    add("infrastructure", f"The largest area of mines and quarries is in {name(int(econ.muni[mh]))} "
                          f"({econ.mine_ha.max():.0f} ha on one hex).", "OpenStreetMap landuse=quarry/mine", "mining", mh)

    # ---- Environment ----
    area = (np.sqrt(3) / 2 * 1.5 ** 2) * hexes.inside_frac.to_numpy()
    prot = float((ctx.protected_share.to_numpy() * area).sum() / area.sum())
    add("environment", f"Protected areas mapped in OpenStreetMap cover {pct(prot)} of Kosovo.", "OpenStreetMap", "protected")
    forest = float((hexes.lc_tree.to_numpy() * area).sum() / area.sum())
    add("environment", f"Tree cover is {pct(forest)} of the land.", "ESA WorldCover 2021")
    fl = ctx.flood_share.fillna(0)
    fm = pd.Series(fl.to_numpy() * area).groupby(hexes.muni.to_numpy()).sum().sort_values(ascending=False)
    add("environment", f"The modelled 100-year river flood covers the most land in {name(int(fm.index[0]))} "
                       f"(about {fm.iloc[0]:.0f} km²).", "JRC GloFAS v2.1.2 RP100", "flood", seat_hex(int(fm.index[0])))
    sh = int(ctx.pga_g.idxmax())
    add("environment", f"Earthquake hazard is highest in {name(int(hexes.muni[sh]))} "
                       f"(PGA {ctx.pga_g.max():.2f} g, 10% chance of being exceeded in 50 years).", "GEM GSHM v2023.1", "seismic", sh)
    wet = int(ctx.precip_mm.idxmax()); warm = int(ctx.temp_c.idxmax())
    add("environment", f"Precipitation ranges from {ctx.precip_mm.min():.0f} to {ctx.precip_mm.max():.0f} mm/year. "
                       f"The wettest hex is in {name(int(hexes.muni[wet]))}; the warmest ({ctx.temp_c.max():.1f} °C) is in {name(int(hexes.muni[warm]))}.",
        "CHELSA V2.1 (1981–2010)", "precipitation", wet)

    # ---- Demography ----
    add("demography", f"Kosovo's 2024 population is {pop_tot:,} (ASK, with estimation). The census counted "
                      f"{sum(m['popEnumerated'] for m in munis):,}.", "ASK Census 2024", "population")
    old = max(ok, key=lambda m: m["age"]["65+"] / m["pop"])
    add("demography", f"The oldest population is in {old['nameSq']}, where {pct(old['age']['65+'] / old['pop'])} are 65 or older.",
        "ASK Census 2024, tab04census", "age", seat_hex(old["id"]))
    hh = sorted(ok, key=lambda m: -m["popEnumerated"] / m["households"])
    add("demography", f"Households are largest in {hh[0]['nameSq']} ({hh[0]['popEnumerated'] / hh[0]['households']:.1f} people on average) "
                      f"and smallest in {hh[-1]['nameSq']} ({hh[-1]['popEnumerated'] / hh[-1]['households']:.1f}).",
        "ASK Census 2024, census2024_52")
    low = [m["nameSq"] for m in munis if m["askEstimate"]]
    add("demography", f"In {', '.join(low)}, the census counted far fewer people than ASK estimates live there. "
                      "Their breakdowns are shown with a hatch for low coverage.", "ASK Census 2024", "coverage")

    advisors = [
        {"id": "economy", "name": "Economic Advisor", "icon": "💰", "focus": "gold, sectors, jobs"},
        {"id": "science", "name": "Science Advisor", "icon": "🔬", "focus": "education, universities, youth"},
        {"id": "culture", "name": "Culture Advisor", "icon": "🎭", "focus": "heritage and wonders"},
        {"id": "infrastructure", "name": "Infrastructure Advisor", "icon": "⚙", "focus": "energy, mines, transport"},
        {"id": "environment", "name": "Environment Advisor", "icon": "🌲", "focus": "nature, climate, hazards"},
        {"id": "demography", "name": "Census Advisor", "icon": "👥", "focus": "population and households"},
    ]
    for a in advisors:
        a["insights"] = A[a["id"]]
    write_json(OUT / "advisors.json", advisors)
    log("advisors", f"{sum(len(a['insights']) for a in advisors)} insights from {len(advisors)} advisors")
    for a in advisors:
        for x in a["insights"]:
            print(f"  [{a['id']}] {x['text']}")


if __name__ == "__main__":
    main()
