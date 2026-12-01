"""Checks on wonders."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402

W = json.loads((OUT / "wonders.json").read_text())["wonders"]


def test_required_wonders_present():
    names = {w["nameEn"] for w in W}
    for n in ("Sharr Mountains National Park", "Bjeshkët e Nemuna National Park", "Gazivoda / Ujman Lake", "Rugova Canyon",
              "Visoki Dečani", "Patriarchate of Peć", "Gračanica monastery"):
        assert n in names, n
    assert sum(w["category"] == "unesco" for w in W) == 4      # 4 components, parent excluded


def test_ranking_follows_rule():
    for kind in ("natural", "cultural"):
        ws = sorted([w for w in W if w["kind"] == kind], key=lambda w: w["rank"])
        assert [w["rank"] for w in ws] == list(range(1, len(ws) + 1))
        totals = [w["score"]["total"] for w in ws]
        assert totals == sorted(totals, reverse=True)
        for w in ws:
            s = w["score"]
            assert abs(s["tier"] + s["size"] + s["fame"] - s["total"]) < 0.02


def test_national_park_areas_match_founding_laws():
    a = {w["nameEn"]: w.get("areaHa") for w in W if w["kind"] == "natural"}
    assert abs(a["Sharr Mountains National Park"] - 53272) / 53272 < 0.01
    assert abs(a["Bjeshkët e Nemuna National Park"] - 63028) / 63028 < 0.01
