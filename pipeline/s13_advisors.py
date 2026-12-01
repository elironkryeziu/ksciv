"""Step 13: advisors. Each insight is a sentence generated from the computed data, in English and
Albanian, carrying its numbers, its source, and optionally a lens to switch on and a hex to fly to.
No insight is written by hand, and none expresses an opinion or a political position.
"""
import json
import numpy as np
import pandas as pd
from common import WORK, OUT, write_json, log


# number formatting: English 1,602,515 / 17.2%; Albanian 1.602.515 / 17,2%
def n_en(v): return f"{round(v):,}"
def n_sq(v): return f"{round(v):,}".replace(",", ".")
def p_en(x): return f"{100 * x:.1f}%"
def p_sq(x): return f"{100 * x:.1f}%".replace(".", ",")
def d_sq(v, k=1): return f"{v:.{k}f}".replace(".", ",")
def eur_en(k): return f"€{k / 1e6:.2f}bn" if k >= 1e6 else f"€{k / 1e3:.0f}m"
def eur_sq(k): return f"€{k / 1e6:.2f} mld".replace(".", ",") if k >= 1e6 else f"€{k / 1e3:.0f} mln"


def main():
    munis = json.loads((OUT / "munis.json").read_text())["munis"]
    cities = {c["muni"]: c for c in json.loads((OUT / "cities.json").read_text())["cities"]}
    econ = pd.read_parquet(WORK / "hex_econ.parquet")
    ctx = pd.read_parquet(WORK / "hex_context.parquet")
    gdp = json.loads((WORK / "gdp_2024.json").read_text())
    sec = json.loads((WORK / "sections.json").read_text())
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
    A = {}

    def add(adv, en, sq, source, lens=None, hex_=None):
        A.setdefault(adv, []).append({"text": en, "textSq": sq, "source": source, "lens": lens,
                                      "hex": int(hex_) if hex_ is not None else None})

    # ---- Economy ----
    top = max(munis, key=lambda m: m["gold"])
    s1, s2 = top["gold"] / gold_tot, top["pop"] / pop_tot
    add("economy",
        f"{top['nameSq']} produces an estimated {p_en(s1)} of Kosovo's 2024 GDP ({eur_en(top['gold'])}) with {p_en(s2)} of its people.",
        f"{top['nameSq']} prodhon rreth {p_sq(s1)} të BPV-së së Kosovës për 2024 ({eur_sq(top['gold'])}, vlerësim) me {p_sq(s2)} të popullsisë.",
        "Gold model (estimate) · ASK Census 2024", "gold", seat_hex(top["id"]))
    k0, v0 = max(((k, v) for k, v in gdp.items() if len(k) == 1), key=lambda kv: kv[1])
    add("economy",
        f"The largest sector is {sec['names'][k0].lower()}: {eur_en(v0)} of value added, {p_en(v0 / gdp['GVA'])} of gross value added in 2024.",
        f"Sektori më i madh është {sec['namesSq'][k0].lower()}: {eur_sq(v0)} vlerë e shtuar, {p_sq(v0 / gdp['GVA'])} e vlerës së shtuar bruto në 2024.",
        "ASK gdp09 (2024, current prices)")
    pc = sorted(ok, key=lambda m: -m["goldPerCapita"])
    avg = round(gold_tot * 1000 / pop_tot)
    add("economy",
        f"Highest estimated gold per person: {pc[0]['nameSq']} (€{n_en(pc[0]['goldPerCapita'])}). Lowest: {pc[-1]['nameSq']} (€{n_en(pc[-1]['goldPerCapita'])}). National average: €{n_en(avg)}.",
        f"Ari i vlerësuar për banor më i lartë: {pc[0]['nameSq']} (€{n_sq(pc[0]['goldPerCapita'])}). Më i ulëti: {pc[-1]['nameSq']} (€{n_sq(pc[-1]['goldPerCapita'])}). Mesatarja kombëtare: €{n_sq(avg)}.",
        "Gold model (estimate); excludes the 4 municipalities with ASK population estimates", "gold", seat_hex(pc[0]["id"]))
    emp = pd.DataFrame([m["employment"] for m in munis]).astype(float)
    lq = (emp.div(emp.sum(axis=1), axis=0)) / (emp.sum(axis=0) / emp.values.sum())
    i = int(lq["C"].where(emp["C"] >= 300).idxmax())
    add("economy",
        f"Manufacturing is most concentrated in {name(i)}: {n_en(emp.loc[i, 'C'])} manufacturing workers, {lq.loc[i, 'C']:.1f}× the national share.",
        f"Industria përpunuese është më e përqendruar në {name(i)}: {n_sq(emp.loc[i, 'C'])} punëtorë, {d_sq(lq.loc[i, 'C'])}× pjesa kombëtare.",
        "ASK Census 2024, lc13ensus", None, seat_hex(i))
    tot_emp = emp.values.sum()
    add("economy",
        f"The census counted {n_en(tot_emp)} employed residents aged 15–64 with a known sector of work ({p_en(tot_emp / pop_tot)} of the population).",
        f"Regjistrimi numëroi {n_sq(tot_emp)} banorë të punësuar 15–64 vjeç me sektor të njohur pune ({p_sq(tot_emp / pop_tot)} e popullsisë).",
        "ASK Census 2024, lc13ensus")
    hb = int(econ.ntl.idxmax())
    add("economy", f"The brightest night-light hex is in {name(int(econ.muni[hb]))}.",
        f"Gjashtëkëndëshi me dritat më të forta të natës është në {name(int(econ.muni[hb]))}.",
        "Harmonized DMSP/VIIRS 2024", "nightlights", hb)

    # ---- Science ----
    edu = sorted(ok, key=lambda m: -m["edu"]["tertiary"] / m["edu"]["pop15"])
    sh = lambda m: m["edu"]["tertiary"] / m["edu"]["pop15"]
    nat = sum(m["edu"]["tertiary"] for m in ok) / sum(m["edu"]["pop15"] for m in ok)
    add("science",
        f"Tertiary education among adults is highest in {edu[0]['nameSq']} ({p_en(sh(edu[0]))}) and lowest in {edu[-1]['nameSq']} ({p_en(sh(edu[-1]))}). Across all fully counted municipalities: {p_en(nat)}.",
        f"Arsimi i lartë te të rriturit është më i lartë në {edu[0]['nameSq']} ({p_sq(sh(edu[0]))}) dhe më i ulët në {edu[-1]['nameSq']} ({p_sq(sh(edu[-1]))}). Në të gjitha komunat e numëruara plotësisht: {p_sq(nat)}.",
        "ASK Census 2024, tabcensusedu3", "education", seat_hex(edu[0]["id"]))
    uni = sorted(cv, key=lambda r: -r["science"]["universities"])
    nu = sum(r["science"]["universities"] for r in cv)
    add("science",
        f"OpenStreetMap maps {nu} university or college features. {uni[0]['science']['universities']} are in {name(uni[0]['id'])}.",
        f"OpenStreetMap ka {nu} objekte universitetesh ose kolegjesh. {uni[0]['science']['universities']} prej tyre janë në {name(uni[0]['id'])}.",
        "OpenStreetMap amenity=university|college")
    jm = max(ok, key=lambda m: m["employment"]["J"] / max(m["employmentTotal"], 1))
    js = jm["employment"]["J"] / jm["employmentTotal"]
    add("science",
        f"Information & communication jobs make up the largest share of work in {jm['nameSq']} ({p_en(js)}).",
        f"Vendet e punës në informacion dhe komunikim kanë pjesën më të madhe në {jm['nameSq']} ({p_sq(js)}).",
        "ASK Census 2024, lc13ensus", None, seat_hex(jm["id"]))
    young = max(ok, key=lambda m: m["age"]["0-14"] / m["pop"])
    ys = young["age"]["0-14"] / young["pop"]
    add("science", f"The youngest population is in {young['nameSq']}, where {p_en(ys)} are aged 0–14.",
        f"Popullsia më e re është në {young['nameSq']}, ku {p_sq(ys)} janë 0–14 vjeç.",
        "ASK Census 2024, tab04census", "youth", seat_hex(young["id"]))

    # ---- Culture ----
    hm = her.assign(m=hexes.muni.to_numpy()[her.hex.to_numpy()]).groupby("m").size().sort_values(ascending=False)
    add("culture",
        f"Wikidata lists {len(her)} sites with a heritage designation in Kosovo. The most are in {name(int(hm.index[0]))} ({int(hm.iloc[0])}).",
        f"Wikidata rendit {len(her)} vende me status trashëgimie në Kosovë. Më së shumti janë në {name(int(hm.index[0]))} ({int(hm.iloc[0])}).",
        "Wikidata P1435 (CC0)", "heritage", seat_hex(int(hm.index[0])))
    un = sorted([w for w in wonders if w["category"] == "unesco"], key=lambda w: w["rank"])
    add("culture",
        f"{len(un)} components of a UNESCO World Heritage site are in Kosovo: {', '.join(w['nameEn'] for w in un)}.",
        f"{len(un)} pjesë të një vendi të Trashëgimisë Botërore të UNESCO-s janë në Kosovë: {', '.join(w['nameSq'] or w['nameEn'] for w in un)}.",
        "Wikidata P1435", "heritage", un[0]["hex"])
    nw = min((w for w in wonders if w["kind"] == "natural"), key=lambda w: w["rank"])
    add("culture", f"The top natural wonder by the ranking rule is {nw['nameEn']} (score {nw['score']['total']}).",
        f"Mrekullia natyrore e para sipas rregullit të renditjes është {nw['nameSq']} (pikë {d_sq(nw['score']['total'], 2)}).",
        "Wonder rule: tier + size + fame", "protected", nw["hex"])
    cw0 = min((w for w in wonders if w["kind"] == "cultural" and w["category"] != "unesco"), key=lambda w: w["rank"])
    add("culture",
        f"Among listed sites outside the UNESCO group, {cw0['nameEn']} has the most Wikipedia editions ({cw0['sitelinks']}).",
        f"Ndër vendet e listuara jashtë grupit të UNESCO-s, {cw0['nameSq'] or cw0['nameEn']} ka më shumë botime në Wikipedia ({cw0['sitelinks']}).",
        "Wikidata sitelinks", None, cw0["hex"])

    # ---- Infrastructure ----
    tot_net = sum(p["netMw"] for p in plants if p["inEroTotal"])
    coal = sum(p["netMw"] for p in plants if p["inEroTotal"] and p["source"] == "coal")
    add("infrastructure",
        f"Kosova A and B provide {coal:.0f} of {n_en(tot_net)} MW of net generating capacity ({p_en(coal / tot_net)}).",
        f"Kosova A dhe B japin {coal:.0f} nga {n_sq(tot_net)} MW kapacitet neto prodhues ({p_sq(coal / tot_net)}).",
        "ERO Annual Report 2025, Table 6.5", "energy", int(econ.mw_net.idxmax()))
    wind = sum(p["netMw"] for p in plants if p["source"] == "wind")
    solar = sum(p["netMw"] for p in plants if p["source"] == "solar")
    hydro = sum(p["netMw"] for p in plants if p["source"] == "hydro")
    add("infrastructure", f"Renewables: {wind:.0f} MW wind, {hydro:.0f} MW hydro and {solar:.0f} MW solar (net).",
        f"Burimet e ripërtëritshme: {wind:.0f} MW erë, {hydro:.0f} MW ujë dhe {solar:.0f} MW diell (neto).",
        "ERO Annual Report 2025, Table 6.5", "energy")
    unl = [p for p in plants if p["hex"] is None]
    um = sum(p["netMw"] for p in unl)
    add("infrastructure",
        f"{len(unl)} small generating units ({um:.0f} MW net) could not be located on the map and are listed only.",
        f"{len(unl)} njësi të vogla prodhuese ({um:.0f} MW neto) nuk u gjetën në hartë dhe vetëm janë listuar.",
        "ERO 2025 · OpenStreetMap")
    add("infrastructure",
        f"OpenStreetMap maps {ctx.motorway_km.sum():.0f} km of motorway, {ctx.trunk_km.sum():.0f} km of trunk road and {ctx.rail_km.sum():.0f} km of railway in Kosovo.",
        f"OpenStreetMap ka {ctx.motorway_km.sum():.0f} km autostradë, {ctx.trunk_km.sum():.0f} km rrugë magjistrale dhe {ctx.rail_km.sum():.0f} km hekurudhë në Kosovë.",
        "OpenStreetMap", "transport")
    mh = int(econ.mine_ha.idxmax())
    add("infrastructure",
        f"The largest area of mines and quarries is in {name(int(econ.muni[mh]))} ({econ.mine_ha.max():.0f} ha on one hex).",
        f"Sipërfaqja më e madhe e minierave dhe guroreve është në {name(int(econ.muni[mh]))} ({econ.mine_ha.max():.0f} ha në një gjashtëkëndësh).",
        "OpenStreetMap landuse=quarry/mine", "mining", mh)

    # ---- Environment ----
    area = (np.sqrt(3) / 2 * 1.5 ** 2) * hexes.inside_frac.to_numpy()
    prot = float((ctx.protected_share.to_numpy() * area).sum() / area.sum())
    add("environment", f"Protected areas mapped in OpenStreetMap cover {p_en(prot)} of Kosovo.",
        f"Zonat e mbrojtura në OpenStreetMap mbulojnë {p_sq(prot)} të Kosovës.", "OpenStreetMap", "protected")
    forest = float((hexes.lc_tree.to_numpy() * area).sum() / area.sum())
    add("environment", f"Tree cover is {p_en(forest)} of the land.", f"Mbulesa me drunj është {p_sq(forest)} e tokës.",
        "ESA WorldCover 2021")
    fm = pd.Series(ctx.flood_share.fillna(0).to_numpy() * area).groupby(hexes.muni.to_numpy()).sum().sort_values(ascending=False)
    add("environment",
        f"The modelled 100-year river flood covers the most land in {name(int(fm.index[0]))} (about {fm.iloc[0]:.0f} km²).",
        f"Përmbytja e modeluar e lumenjve 100-vjeçare mbulon më shumë tokë në {name(int(fm.index[0]))} (rreth {fm.iloc[0]:.0f} km²).",
        "JRC GloFAS v2.1.2 RP100", "flood", seat_hex(int(fm.index[0])))
    sh_ = int(ctx.pga_g.idxmax())
    add("environment",
        f"Earthquake hazard is highest in {name(int(hexes.muni[sh_]))} (PGA {ctx.pga_g.max():.2f} g, 10% chance of being exceeded in 50 years).",
        f"Rreziku nga tërmetet është më i lartë në {name(int(hexes.muni[sh_]))} (PGA {d_sq(ctx.pga_g.max(), 2)} g, 10% gjasë të tejkalohet në 50 vjet).",
        "GEM GSHM v2023.1", "seismic", sh_)
    wet, warm = int(ctx.precip_mm.idxmax()), int(ctx.temp_c.idxmax())
    add("environment",
        f"Precipitation ranges from {ctx.precip_mm.min():.0f} to {ctx.precip_mm.max():.0f} mm/year. The wettest hex is in {name(int(hexes.muni[wet]))}; the warmest ({ctx.temp_c.max():.1f} °C) is in {name(int(hexes.muni[warm]))}.",
        f"Reshjet variojnë nga {ctx.precip_mm.min():.0f} deri në {n_sq(ctx.precip_mm.max())} mm/vit. Gjashtëkëndëshi më i lagësht është në {name(int(hexes.muni[wet]))}; më i ngrohti ({d_sq(ctx.temp_c.max())} °C) në {name(int(hexes.muni[warm]))}.",
        "CHELSA V2.1 (1981–2010)", "precipitation", wet)

    # ---- Demography ----
    enum = sum(m["popEnumerated"] for m in munis)
    add("demography", f"Kosovo's 2024 population is {n_en(pop_tot)} (ASK, with estimation). The census counted {n_en(enum)}.",
        f"Popullsia e Kosovës në 2024 është {n_sq(pop_tot)} (ASK, me vlerësim). Regjistrimi numëroi {n_sq(enum)}.",
        "ASK Census 2024", "population")
    old = max(ok, key=lambda m: m["age"]["65+"] / m["pop"])
    os_ = old["age"]["65+"] / old["pop"]
    add("demography", f"The oldest population is in {old['nameSq']}, where {p_en(os_)} are 65 or older.",
        f"Popullsia më e vjetër është në {old['nameSq']}, ku {p_sq(os_)} janë 65 vjeç e lart.",
        "ASK Census 2024, tab04census", "age", seat_hex(old["id"]))
    hh = sorted(ok, key=lambda m: -m["popEnumerated"] / m["households"])
    a, b = hh[0]["popEnumerated"] / hh[0]["households"], hh[-1]["popEnumerated"] / hh[-1]["households"]
    add("demography",
        f"Households are largest in {hh[0]['nameSq']} ({a:.1f} people on average) and smallest in {hh[-1]['nameSq']} ({b:.1f}).",
        f"Ekonomitë familjare janë më të mëdha në {hh[0]['nameSq']} ({d_sq(a)} persona mesatarisht) dhe më të vogla në {hh[-1]['nameSq']} ({d_sq(b)}).",
        "ASK Census 2024, census2024_52")
    low = ", ".join(m["nameSq"] for m in munis if m["askEstimate"])
    add("demography",
        f"In {low}, the census counted far fewer people than ASK estimates live there. Their breakdowns are shown with a hatch for low coverage.",
        f"Në {low}, regjistrimi numëroi shumë më pak njerëz nga sa vlerëson ASK se jetojnë atje. Ndarjet e tyre shfaqen me vija për mbulim të ulët.",
        "ASK Census 2024", "coverage")

    advisors = [
        {"id": "economy", "name": "Economic Advisor", "nameSq": "Këshilltari ekonomik", "icon": "💰",
         "focus": "gold, sectors, jobs", "focusSq": "ari, sektorët, punësimi"},
        {"id": "science", "name": "Science Advisor", "nameSq": "Këshilltari i shkencës", "icon": "🔬",
         "focus": "education, universities, youth", "focusSq": "arsimi, universitetet, të rinjtë"},
        {"id": "culture", "name": "Culture Advisor", "nameSq": "Këshilltari i kulturës", "icon": "🎭",
         "focus": "heritage and wonders", "focusSq": "trashëgimia dhe mrekullitë"},
        {"id": "infrastructure", "name": "Infrastructure Advisor", "nameSq": "Këshilltari i infrastrukturës", "icon": "⚙",
         "focus": "energy, mines, transport", "focusSq": "energjia, minierat, transporti"},
        {"id": "environment", "name": "Environment Advisor", "nameSq": "Këshilltari i mjedisit", "icon": "🌲",
         "focus": "nature, climate, hazards", "focusSq": "natyra, klima, rreziqet"},
        {"id": "demography", "name": "Census Advisor", "nameSq": "Këshilltari i regjistrimit", "icon": "👥",
         "focus": "population and households", "focusSq": "popullsia dhe ekonomitë familjare"},
    ]
    for a_ in advisors:
        a_["insights"] = A[a_["id"]]
    write_json(OUT / "advisors.json", advisors)
    log("advisors", f"{sum(len(a_['insights']) for a_ in advisors)} insights from {len(advisors)} advisors (en + sq)")
    for a_ in advisors:
        for x in a_["insights"]:
            print(f"  [{a_['id']}] {x['textSq']}")


if __name__ == "__main__":
    main()
