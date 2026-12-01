"""Step 15: roads that connect the cities, routed on the real OpenStreetMap road network.

1. Graph: every OSM way with highway=motorway|trunk|primary|secondary|tertiary|unclassified (and their
   _link ramps) that touches Kosovo (border + 2 km); nodes are OSM nodes, so junctions are exact.
   Edge cost = travel time at an assumed speed per road class (km/h, stated here, not measured):
       motorway 110 · trunk 80 · primary 70 · secondary 60 · tertiary 50 · unclassified 40 · *_link 50
   The fastest route therefore prefers motorways, as a driver would.
2. City pairs: Delaunay triangulation of the 38 city seats, keeping edges up to 35 km straight-line
   (neighbouring cities), plus each city's nearest neighbour so that every city is linked.
3. Each pair is routed with Dijkstra. A link whose road route is more than 1.8x the straight-line
   distance (e.g. around a mountain range) is dropped unless it is a city's only link. Pairs with no
   road inside Kosovo are left unlinked. the route's real length (km), estimated minutes and the share
   of motorway/trunk are published. Routes are simplified (25 m) for drawing.
Output: public/data/cityroads.json
"""
import json
import math
import numpy as np
import networkx as nx
import osmium
import geopandas as gpd
import shapely
from pyproj import Transformer
from scipy.spatial import Delaunay
from common import RAW, WORK, OUT, CRS, write_json, log

SPEED = {"motorway": 110, "trunk": 80, "primary": 70, "secondary": 60, "tertiary": 50, "unclassified": 40}
LINK_SPEED = 50
MAX_PAIR_KM = 35


def main():
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    zone = border.buffer(2000)
    to_utm = Transformer.from_crs(4326, CRS, always_xy=True)
    meta = json.loads((WORK / "grid_meta.json").read_text())
    x0, y0 = meta["x0"], meta["y0"]

    coords, ways = {}, []

    class H(osmium.SimpleHandler):
        def way(self, w):
            hw = w.tags.get("highway", "")
            base = hw.replace("_link", "")
            if base not in SPEED:
                return
            try:
                pts = [(n.ref, n.lon, n.lat) for n in w.nodes]
            except osmium.InvalidLocationError:
                return
            oneway = w.tags.get("oneway") == "yes" or hw == "motorway"
            ways.append((hw, base, oneway, [p[0] for p in pts]))
            for ref, lon, lat in pts:
                coords[ref] = (lon, lat)
    H().apply_file(str(RAW / "osm/kosovo-latest.osm.pbf"), locations=True)

    ids = np.fromiter(coords.keys(), dtype=np.int64)
    ll = np.array([coords[i] for i in ids])
    xs, ys = to_utm.transform(ll[:, 0], ll[:, 1])
    inside = shapely.contains_xy(zone, xs, ys)
    xy = {int(i): (x, y) for i, x, y, ok in zip(ids, xs, ys, inside) if ok}

    G = nx.DiGraph()
    for hw, base, oneway, refs in ways:
        v = LINK_SPEED if hw.endswith("_link") else SPEED[base]
        for a, b in zip(refs, refs[1:]):
            if a not in xy or b not in xy:
                continue
            d = math.dist(xy[a], xy[b])
            attrs = {"m": d, "s": d / (v / 3.6), "cls": base}
            G.add_edge(a, b, **attrs)
            if not oneway:
                G.add_edge(b, a, **attrs)
    # keep the largest weakly connected component (drops stray fragments at the extract edge)
    big = max(nx.weakly_connected_components(G), key=len)
    G = G.subgraph(big).copy()
    node_ids = np.array(list(G.nodes))
    node_xy = np.array([xy[n] for n in node_ids])
    log("roads", f"graph: {G.number_of_nodes():,} nodes, {G.number_of_edges():,} edges")

    cities = json.loads((OUT / "cities.json").read_text())["cities"]
    hexes = json.loads((OUT / "hexes.json").read_text())
    W = hexes["hexWidth"]; S = W / math.sqrt(3)
    # city seat position = its hex centre (origin-relative) -> absolute UTM
    cxy = np.array([[x0 + hexes["col"][c["hex"]] * W + (hexes["row"][c["hex"]] & 1) * W / 2,
                     y0 + hexes["row"][c["hex"]] * 1.5 * S] for c in cities])
    snap = [int(node_ids[np.argmin(((node_xy - p) ** 2).sum(1))]) for p in cxy]
    snap_m = [float(np.min(np.sqrt(((node_xy - p) ** 2).sum(1)))) for p in cxy]

    pairs = set()
    tri = Delaunay(cxy)
    for s in tri.simplices:
        for a, b in ((s[0], s[1]), (s[1], s[2]), (s[0], s[2])):
            if math.dist(cxy[a], cxy[b]) <= MAX_PAIR_KM * 1000:
                pairs.add((min(a, b), max(a, b)))
    for a in range(len(cities)):
        d = [math.dist(cxy[a], cxy[b]) if b != a else 1e18 for b in range(len(cities))]
        b = int(np.argmin(d))
        pairs.add((min(a, b), max(a, b)))

    links = []
    for a, b in sorted(pairs):
        try:
            path = nx.shortest_path(G, snap[a], snap[b], weight="s")
        except nx.NetworkXNoPath:
            log("roads", f"no route {cities[a]['name']} - {cities[b]['name']}")
            continue
        m = s = fast = 0.0
        for u, v in zip(path, path[1:]):
            e = G.edges[u, v]
            m += e["m"]; s += e["s"]
            if e["cls"] in ("motorway", "trunk"):
                fast += e["m"]
        line = shapely.LineString([xy[n] for n in path]).simplify(25)
        pts = np.round(np.asarray(line.coords) - [x0, y0]).astype(int).ravel().tolist()
        links.append({"a": cities[a]["muni"], "b": cities[b]["muni"], "km": round(m / 1000, 1),
                      "minutes": round(s / 60), "fastShare": round(fast / m, 2) if m else 0,
                      "straightKm": round(math.dist(cxy[a], cxy[b]) / 1000, 1), "line": pts})
    deg = {}
    for l in links:
        deg[l["a"]] = deg.get(l["a"], 0) + 1; deg[l["b"]] = deg.get(l["b"], 0) + 1
    kept = []
    for l in sorted(links, key=lambda l: -l["km"] / l["straightKm"]):
        if l["km"] / l["straightKm"] > 1.8 and deg[l["a"]] > 1 and deg[l["b"]] > 1:
            deg[l["a"]] -= 1; deg[l["b"]] -= 1
            continue
        kept.append(l)
    log("roads", f"dropped {len(links) - len(kept)} detour links (> 1.8x straight line)")
    links = sorted(kept, key=lambda l: (l["a"], l["b"]))
    write_json(OUT / "cityroads.json", {
        "speedsKmh": SPEED, "linkSpeedKmh": LINK_SPEED,
        "note": "Routes follow OpenStreetMap roads. Minutes are estimates from assumed speeds per road class, not measured travel times.",
        "noteSq": "Rrugët ndjekin rrjetin rrugor të OpenStreetMap. Minutat janë vlerësime nga shpejtësi të supozuara sipas llojit të rrugës, jo kohë të matura udhëtimi.",
        "links": links})
    connected = {l["a"] for l in links} | {l["b"] for l in links}
    log("roads", f"{len(links)} city links, cities connected {len(connected)}/38, "
                 f"max seat snap distance {max(snap_m):.0f} m; median detour factor "
                 f"{np.median([l['km'] / l['straightKm'] for l in links]):.2f}")
    for l in sorted(links, key=lambda l: -l["km"])[:3]:
        log("roads", f"  longest: {cities[[c['muni'] for c in cities].index(l['a'])]['name']} - "
                     f"{cities[[c['muni'] for c in cities].index(l['b'])]['name']}: {l['km']} km, ~{l['minutes']} min")


if __name__ == "__main__":
    main()
