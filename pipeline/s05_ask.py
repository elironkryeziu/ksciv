"""Step 5: Kosova Agency of Statistics (ASK) tables via the askdata PxWeb API.

Municipal population uses ASK's 2024 census tables "with estimation" (decision 2026-12-01):
ASK adds estimates for Leposaviq, Zubin Potok, Zveçan and North Mitrovica, where enumeration
was low. Those four are flagged `ask_estimate=True`. Their settlement counts are enumerated-only.

Outputs:
  raw/_work/muni_stats.parquet   one row per municipality (same order as munis.parquet)
  raw/_work/settlements.parquet  one row per settlement (2024 census population + households)
  raw/_work/gdp_2024.json        GVA by NACE section + taxes/subsidies/GDP (thousand EUR, current prices)
"""
import csv
import json
import time
import urllib.parse
import pandas as pd
import requests
from common import RAW, WORK, ROOT, log
from jsonstat import read

API = "https://askdata.rks-gov.net/api/v1/en/ASKdata/"
ASK = RAW / "ask"
TABLES = {
    "tab04census": "Census population/1_Demographic_Characteristics/tab04census.px",     # pop by age, with estimation
    "census2024_04": "Census population/1_Demographic_Characteristics/census2024_04.px",  # pop by age, enumerated
    "census2024_63": "Census population/1_Demographic_Characteristics/census2024_63.px",  # ethnicity, with estimation
    "tabcensusedu3": "Census population/2_Education/tabcensusedu3.px",                     # education attainment 15+
    "lc13ensus": "Census population/4_Labour market/lc13ensus.px",                          # employed by NACE
    "census2024_52": "Census population/5_Ndërtesat, banesat dhe ekonomitë familjare/census2024_52.px",  # households
    "gdp09": "National and government accounts/National accounts/Annual national accounts/gdp09.px",
}
SETTLEMENT_DIR = "Census population/6_Sipas vendbanimeve"


def url(path):
    return API + "/".join(urllib.parse.quote(p) for p in path.split("/"))


def fetch(name, path):
    dest = ASK / f"{name}.json"
    if dest.exists():
        return dest
    meta = requests.get(url(path), timeout=60).json()
    q = {"query": [{"code": v["code"], "selection": {"filter": "all", "values": ["*"]}} for v in meta["variables"]],
         "response": {"format": "json-stat2"}}
    r = requests.post(url(path), json=q, timeout=120)
    r.raise_for_status()
    dest.write_bytes(r.content)
    (ASK / f"{name}.meta.json").write_text(json.dumps(meta, ensure_ascii=False))
    time.sleep(0.4)
    return dest


def settlement_tables():
    """Find the PopEF* table in every municipality folder under 'By settlements'."""
    cache = ASK / "settlement_tables.json"
    if cache.exists():
        return json.loads(cache.read_text())
    out = {}
    for folder in requests.get(url(SETTLEMENT_DIR), timeout=60).json():
        items = requests.get(url(f"{SETTLEMENT_DIR}/{folder['id']}"), timeout=60).json()
        pe = [i for i in items if i["type"] == "t" and i["id"].lower().startswith("popef")]
        if pe:
            out[folder["text"].strip()] = f"{SETTLEMENT_DIR}/{folder['id']}/{pe[0]['id']}"
        time.sleep(0.2)
    cache.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def main():
    ASK.mkdir(parents=True, exist_ok=True)
    for n, p in TABLES.items():
        fetch(n, p)
    xw = list(csv.DictReader(open(ROOT / "pipeline/curated/municipalities.csv")))
    munis = pd.read_parquet(WORK / "munis.parquet", columns=["gb_id", "name_sq"]).rename(columns={"name_sq": "gb_name"})
    alias = {a: r["gb_name"] for r in xw for a in r["ask_aliases"].split("|")}
    to_idx = {n: i for i, n in enumerate(munis.gb_name)}
    def midx(s):  # ASK municipality label -> municipality index, or None for national totals
        s = s.strip()
        return to_idx[alias[s]] if s in alias else None

    out = pd.DataFrame({"gb_name": munis.gb_name})
    out["name_sq"] = [next(r["name_sq"] for r in xw if r["gb_name"] == g) for g in munis.gb_name]

    # Population (with estimation) by age group
    d = read(ASK / "tab04census.json"); d.columns = ["muni", "sex", "age", "value"]
    d = d[d.sex == "Total"]; d["m"] = d.muni.map(midx)
    national_est = int(d[(d.muni.str.upper() == "KOSOVA") & (d.age == "Total")].value.iloc[0])
    d = d.dropna(subset=["m"])
    age = d.pivot_table(index="m", columns="age", values="value", aggfunc="sum")
    out["pop"] = age["Total"].reindex(out.index).astype(int)
    a = lambda groups: age[groups].sum(axis=1).reindex(out.index)
    out["age_0_14"] = a(["0-4", "5-9", "10-14"])
    out["age_65p"] = a([c for c in age.columns if c in ("65-69", "70-74", "75-79", "80-84", "85+")])
    out["age_15_64"] = out["pop"] - out.age_0_14 - out.age_65p
    # Enumerated population
    e = read(ASK / "census2024_04.json"); e.columns = ["muni", "year", "sex", "age", "value"]
    e = e[(e.sex == "Total") & (e.age == "Total")]
    e["m"] = e.muni.map(midx)
    e = e.dropna(subset=["m"])
    out["pop_enumerated"] = e[e.year == "2024"].set_index("m").value.reindex(out.index).astype(int)
    # 2011 census count; missing for the four municipalities not enumerated in 2011 (left missing)
    out["pop_2011"] = e[e.year == "2011"].set_index("m").value.reindex(out.index)
    out["ask_estimate"] = out["pop"] != out["pop_enumerated"]

    # Households (2024)
    h = read(ASK / "census2024_52.json"); h.columns = ["year", "muni", "members", "value"]
    h = h[(h.year == "2024") & (h.members == "Total")]; h["m"] = h.muni.map(midx)
    out["households"] = h.dropna(subset=["m"]).set_index("m").value.reindex(out.index)

    # Education: population 15+ by highest level completed
    ed = read(ASK / "tabcensusedu3.json"); ed.columns = ["sex", "muni", "level", "eth", "value"]
    ed = ed[(ed.sex == "Total") & (ed.eth == "Total")]; ed["m"] = ed.muni.map(midx)
    ed = ed.dropna(subset=["m"]).pivot_table(index="m", columns="level", values="value", aggfunc="sum").reindex(out.index)
    tertiary = [c for c in ed.columns if any(k in c.lower() for k in ("bachelor", "postgraduate", "master", "doctor", "higher school"))]
    out["edu_pop15"] = ed["Total"]
    out["edu_tertiary"] = ed[tertiary].sum(axis=1)
    out["edu_none"] = ed[[c for c in ed.columns if c.lower().startswith("no completed")]].sum(axis=1)
    log("ask", f"tertiary levels counted: {tertiary}")

    # Employment by NACE section (place of residence, ages 15-64)
    em = read(ASK / "lc13ensus.json"); em.columns = ["muni", "nace", "status", "sex", "value"]
    em = em[(em.status == "Total") & (em.sex == "Total")]; em["m"] = em.muni.map(midx)
    em["sec"] = em.nace.str.strip().str[0]
    em.loc[em.nace.str.startswith("Unknown"), "sec"] = "?"
    emp = em.dropna(subset=["m"]).pivot_table(index="m", columns="sec", values="value", aggfunc="sum").reindex(out.index)
    for s in emp.columns:
        out[f"emp_{s}"] = emp[s].fillna(0).astype(int)
    out["emp_total"] = emp.sum(axis=1).astype(int)

    # Ethnicity (2024, with estimation): neutral census lens only
    et = read(ASK / "census2024_63.json"); et.columns = ["sex", "muni", "year", "eth", "value"]
    et = et[(et.sex == "Total") & (et.year == "2024")]; et["m"] = et.muni.map(midx)
    et = et.dropna(subset=["m"]).pivot_table(index="m", columns="eth", values="value", aggfunc="sum").reindex(out.index)
    for c in et.columns:
        if c != "Total":
            out["eth_" + c.lower().replace(" ", "_").replace("/", "_")] = et[c]

    out.to_parquet(WORK / "muni_stats.parquet")
    log("ask", f"municipal pop sum {out['pop'].sum():,} vs national {national_est:,}; "
               f"ASK-estimated: {out.loc[out.ask_estimate, 'gb_name'].tolist()}")

    # GDP by activity, 2024
    g = read(ASK / "gdp09.json"); g.columns = ["gva", "nace", "year", "value"]
    g = g[g.year == "2024"]
    gdp = {}
    for _, r in g.iterrows():
        lab = r.nace.strip()
        if lab.startswith("GVA"): gdp["GVA"] = r.value
        elif lab.startswith("Taxes"): gdp["taxes"] = r.value
        elif lab.startswith("Subsidies"): gdp["subsidies"] = r.value
        elif lab.startswith("Gross Domestic"): gdp["GDP"] = r.value
        else: gdp[lab[0]] = r.value
    (WORK / "gdp_2024.json").write_text(json.dumps(gdp))
    log("ask", f"GDP 2024 = {gdp['GDP']:,} thousand EUR; GVA {gdp['GVA']:,}")

    # Settlements: one PopEF table per municipality; the first row is the municipality total.
    names = {**{a_: m for a_, m in alias.items()}, **{g: g for g in munis.gb_name}, **{r["name_sq"]: r["gb_name"] for r in xw}}
    rows = []
    tables = settlement_tables()
    for folder, path in tables.items():
        label = folder.replace("Population of ", "").replace(" municipality by settlement", "").strip()
        gb = names[label]                       # KeyError here = unmapped folder, fail loudly
        name = path.split("/")[-1].replace(".px", "")
        s = read(fetch(name, path)); s.columns = ["settlement", "year", "var", "value"]
        s = s[s.year == "2024"].copy()
        s["var"] = s["var"].str.lower().str[:3].map({"pop": "pop", "hou": "households"})
        s = s.pivot_table(index="settlement", columns="var", values="value", aggfunc="sum", sort=False).reset_index()
        for k, r in s.iterrows():
            rows.append({"muni": to_idx[gb], "settlement": r.settlement.strip(), "is_total": k == 0,
                         "pop": r.get("pop"), "households": r.get("households")})
    st = pd.DataFrame(rows)
    tot = st[st.is_total].set_index("muni")["pop"]
    body = st[~st.is_total].groupby("muni")["pop"].sum()
    bad = (tot - body).abs() > 0
    log("ask", f"settlement tables {len(tables)}, settlements {(~st.is_total).sum()}, "
               f"municipalities where settlements don't sum to the table total: {list(munis.gb_name[bad[bad].index])}")
    st[~st.is_total].drop(columns="is_total").to_parquet(WORK / "settlements.parquet")


if __name__ == "__main__":
    main()
