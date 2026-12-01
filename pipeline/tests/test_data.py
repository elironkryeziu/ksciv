"""Checks on population, gold and cities against the source totals."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import RAW, WORK, OUT  # noqa: E402
from jsonstat import read  # noqa: E402

munis = json.loads((OUT / "munis.json").read_text())["munis"]
hexstats = json.loads((OUT / "hexstats.json").read_text())
hexes = json.loads((OUT / "hexes.json").read_text())
cities = json.loads((OUT / "cities.json").read_text())


def national_pop_ask():
    d = read(RAW / "ask/tab04census.json")
    d.columns = ["muni", "sex", "age", "value"]
    return int(d[(d.muni.str.upper() == "KOSOVA") & (d.sex == "Total") & (d.age == "Total")].value.iloc[0])


def gdp_ask():
    g = read(RAW / "ask/gdp09.json")
    g.columns = ["gva", "nace", "year", "value"]
    return float(g[(g.year == "2024") & g.nace.str.strip().str.startswith("Gross Domestic")].value.iloc[0])


def test_all_38_municipalities_present():
    assert len(munis) == 38
    assert len({m["nameSq"] for m in munis}) == 38
    assert all(m["nameSr"] for m in munis)


def test_municipal_population_adds_up_to_national_total():
    assert sum(m["pop"] for m in munis) == national_pop_ask() == 1_602_515


def test_hex_population_matches_municipal_totals():
    pop = np.array(hexstats["pop"], float)
    muni = np.array(hexes["muni"])
    for m in munis:
        assert abs(pop[muni == m["id"]].sum() - m["pop"]) <= 40   # per-hex rounding to whole people
    assert (pop >= 0).all()


def test_settlements_sum_to_enumerated_population():
    st = pd.read_parquet(WORK / "settlements.parquet")
    by = st.groupby("muni")["pop"].sum()
    for m in munis:
        assert by[m["id"]] == m["popEnumerated"]


def test_gold_total_equals_national_gdp():
    gdp = gdp_ask()
    assert abs(sum(hexstats["gold"]) - gdp) < 5          # thousand EUR; rounding of 5,585 hex values
    assert abs(sum(m["gold"] for m in munis) - gdp) < 1
    assert min(hexstats["gold"]) >= 0


def test_gold_hexes_match_municipal_gold():
    gold = np.array(hexstats["gold"])
    muni = np.array(hexes["muni"])
    for m in munis:
        assert abs(gold[muni == m["id"]].sum() - m["gold"]) < 5


def test_low_confidence_flags_only_on_ask_estimates():
    flagged = {m["nameSq"] for m in munis if m["askEstimate"]}
    assert flagged == {"Leposaviq", "Mitrovicë e Veriut", "Zubin Potok", "Zveçan"}
    assert all(m["goldConfidence"] == "low" for m in munis if m["askEstimate"])


def test_power_capacity_matches_ero_total():
    plants = json.loads((OUT / "plants.json").read_text())
    inst = sum(p["installedMw"] for p in plants if p["inEroTotal"])
    assert abs(inst - 1593.07) < 0.01


def test_one_city_per_municipality_inside_it():
    c = cities["cities"]
    assert sorted(x["muni"] for x in c) == list(range(38))
    for x in c:
        assert hexes["muni"][x["hex"]] == x["muni"]
