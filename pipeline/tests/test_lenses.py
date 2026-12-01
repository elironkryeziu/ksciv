"""Checks on the lens file."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402

lenses = json.loads((OUT / "lenses.json").read_text())
n = json.loads((OUT / "hexes.json").read_text())["count"]
REQUIRED = {"population", "gold", "education", "age", "energy", "mining", "transport", "protected",
            "heritage", "temperature", "precipitation", "flood", "seismic", "coverage"}


def test_at_least_12_lenses_with_required_topics():
    assert len(lenses) >= 12
    assert REQUIRED <= {l["id"] for l in lenses}


def test_every_lens_names_its_source():
    assert all(l["source"] for l in lenses)


def test_value_lengths():
    for l in lenses:
        if l.get("groups"):
            assert all(len(v) == 38 for v in l["groups"].values())
        else:
            assert len(l["values"]) == (n if l["level"] == "hex" else 38), l["id"]


def test_missing_counts_are_honest():
    for l in lenses:
        if l.get("values") is not None:
            assert l["missing"] == sum(v is None for v in l["values"]), l["id"]


def test_gold_lens_is_labelled_estimate():
    g = next(l for l in lenses if l["id"] == "gold")
    assert "estimate" in g["label"].lower() or "ESTIMATE" in g["source"]
