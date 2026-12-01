"""Every generated text has an Albanian version."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402


def test_lenses_have_albanian():
    for l in json.loads((OUT / "lenses.json").read_text()):
        assert l["sq"]["label"] and l["sq"]["group"], l["id"]
        if l.get("categories"):
            assert len(l["sq"]["categories"]) == len(l["categories"])


def test_advisors_have_albanian():
    for a in json.loads((OUT / "advisors.json").read_text()):
        assert a["nameSq"] and a["focusSq"]
        assert all(x["textSq"] for x in a["insights"])


def test_sources_and_rule_have_albanian():
    s = json.loads((OUT / "sources.json").read_text())
    assert all(x["usedSq"] for x in s["sources"])
    assert len(s["estimatedSq"]) == len(s["estimated"]) and len(s["missingSq"]) == len(s["missing"])
    assert json.loads((OUT / "wonders.json").read_text())["ruleSq"]
    assert len(json.loads((OUT / "munis.json").read_text())["sections"]["namesSq"]) == 19
