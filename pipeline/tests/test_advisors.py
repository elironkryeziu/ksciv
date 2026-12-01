"""Checks on advisors."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402

A = json.loads((OUT / "advisors.json").read_text())
L = {l["id"] for l in json.loads((OUT / "lenses.json").read_text())}


def test_four_to_six_advisors_with_sourced_insights():
    assert 4 <= len(A) <= 6
    for a in A:
        assert len(a["insights"]) >= 3
        assert all(x["source"] and x["text"] for x in a["insights"])


def test_insight_lenses_exist():
    for a in A:
        for x in a["insights"]:
            assert x["lens"] is None or x["lens"] in L
