"""Checks on the city-to-city road links."""
import json
import sys
from pathlib import Path

import networkx as nx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import OUT  # noqa: E402

R = json.loads((OUT / "cityroads.json").read_text())["links"]


def test_every_city_is_reachable():
    g = nx.Graph([(l["a"], l["b"]) for l in R])
    assert set(g.nodes) == set(range(38))
    assert nx.is_connected(g)


def test_routes_are_plausible():
    for l in R:
        assert l["km"] >= l["straightKm"] * 0.98          # a road can't beat the straight line
        assert l["minutes"] > 0 and len(l["line"]) >= 4
