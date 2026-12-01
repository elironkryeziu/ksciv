"""Every lens source and every advisor source must map to a dataset in the sources list."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402

S = json.loads((OUT / "sources.json").read_text())["sources"]
KEYS = {"ask": "ask-census", "census": "ask-census", "gdp": "ask-gdp", "openstreetmap": "osm", "osm": "osm",
        "worldcover": "worldcover", "copernicus dem": "cop-dem", "ero": "ero", "dmsp": "ntl", "viirs": "ntl",
        "chelsa": "chelsa", "glofas": "jrc-flood", "gem": "gem", "wikidata": "wikidata", "gold model": "ask-gdp",
        "wonder rule": "wikidata", "derived from all inputs": "osm"}
IDS = {s["id"] for s in S}


def resolves(text):
    t = text.lower()
    return any(k in t and v in IDS for k, v in KEYS.items())


def test_all_sources_have_year_and_licence():
    assert all(s["year"] and s["licence"] and s["url"] for s in S)


def test_every_lens_source_is_listed():
    for l in json.loads((OUT / "lenses.json").read_text()):
        assert resolves(l["source"]), l["id"]


def test_every_advisor_source_is_listed():
    for a in json.loads((OUT / "advisors.json").read_text()):
        for x in a["insights"]:
            assert resolves(x["source"]), x["source"]
