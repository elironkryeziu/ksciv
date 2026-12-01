"""Step 11: wonders, ranked by one documented rule.

Natural wonders: candidates in pipeline/curated/wonder_candidates_natural.csv (the two national
parks, the user-named landmarks Gazivoda/Ujman Lake and Rugova Canyon, and protected areas with a
Wikidata article). Cultural ("world") wonders: every component of the UNESCO site plus every
Wikidata heritage item in Kosovo with >= 15 Wikipedia language editions (sitelinks). The parent
item "Medieval Monuments in Kosovo" (Q1982106) is excluded so its components are not counted twice.

Score (shown in the app with its parts):
  tier          UNESCO World Heritage component 3, national park 2, other protected area / landmark /
                listed heritage 1. Tier follows the legal category, not the OSM boundary tag.
  size          natural only: log10(area in ha inside Kosovo + 1); 0 when OSM maps it as a line
  fame          Wikidata sitelinks / 10
  score = tier + size + fame. Natural and cultural wonders are ranked separately.
"""
import json
import numpy as np
import pandas as pd
import geopandas as gpd
import osmium
import requests
import shapely
import shapely.wkb
from common import RAW, WORK, ROOT, CRS, write_json, OUT, log

TIER = {"unesco": 3, "national_park": 2, "protected": 1, "landmark": 1, "heritage": 1}
MIN_SITELINKS = 15
PARENT = "Q1982106"


def sitelinks(qids):
    cache = RAW / "wikidata/wonder_entities.json"
    data = json.loads(cache.read_text()) if cache.exists() else {}
    need = [q for q in qids if q not in data]
    for i in range(0, len(need), 40):
        r = requests.get("https://www.wikidata.org/w/api.php", timeout=60,
                         headers={"User-Agent": "kosovo-civ-pipeline/0.1 (open-data research)"},
                         params={"action": "wbgetentities", "ids": "|".join(need[i:i + 40]), "format": "json",
                                 "props": "sitelinks|labels", "languages": "en|sq|sr"})
        for q, e in r.json()["entities"].items():
            data[q] = {"sitelinks": len(e.get("sitelinks", {})),
                       "labels": {k: v["value"] for k, v in e.get("labels", {}).items()}}
    cache.write_text(json.dumps(data, ensure_ascii=False))
    return data


def osm_geoms(ids):
    fab = osmium.geom.WKBFactory()
    out = {}

    class H(osmium.SimpleHandler):
        def area(self, a):
            oid = f"w{a.orig_id()}" if a.from_way() else f"r{a.orig_id()}"
            if oid in ids:
                try:
                    out[oid] = (shapely.wkb.loads(fab.create_multipolygon(a), hex=True), dict(a.tags))
                except Exception:
                    pass

        def way(self, w):
            oid = f"w{w.id}"
            if oid in ids and oid not in out and not w.is_closed():
                out[oid] = (shapely.wkb.loads(fab.create_linestring(w), hex=True), dict(w.tags))
    H().apply_file(str(RAW / "osm/kosovo-latest.osm.pbf"), locations=True)
    return out


def main():
    hexes = gpd.read_parquet(WORK / "hexes_terrain.parquet")
    border = gpd.read_file(RAW / "geoboundaries/XKX-ADM0.geojson").to_crs(CRS).geometry.union_all()
    cand = pd.read_csv(ROOT / "pipeline/curated/wonder_candidates_natural.csv")
    her = pd.read_parquet(WORK / "heritage.parquet")
    cult = her[(her.unesco | (her.sitelinks >= MIN_SITELINKS)) & (her.qid != PARENT)].copy()
    ent = sitelinks(list(cand.qid) + list(cult.qid))
    centres = gpd.GeoDataFrame(geometry=gpd.points_from_xy(hexes.x, hexes.y), crs=CRS)

    wonders = []
    geoms = osm_geoms(set(cand.osm_id))
    for r in cand.itertuples():
        g, tags = geoms[r.osm_id]
        g = gpd.GeoSeries([g], crs=4326).to_crs(CRS).iloc[0].intersection(border)
        is_line = g.geom_type in ("LineString", "MultiLineString")
        area_ha = None if is_line else g.area / 1e4          # open ways (e.g. a valley line) have no area
        covered = (hexes.index[hexes.intersects(g)] if is_line else centres.index[centres.within(g)]).tolist()
        rep = g.representative_point()
        hex_rep = int(centres.distance(rep).idxmin())
        e = ent.get(r.qid, {"sitelinks": 0, "labels": {}})
        tier, size, fame = TIER[r.category], (np.log10(area_ha + 1) if area_ha else 0.0), e["sitelinks"] / 10
        wonders.append({"kind": "natural", "category": r.category, "nameEn": r.name_en,
                        "nameSq": tags.get("name:sq") or e["labels"].get("sq") or tags.get("name"),
                        "nameSr": tags.get("name:sr") or e["labels"].get("sr"),
                        "qid": r.qid, "osm": r.osm_id, "areaHa": round(area_ha) if area_ha else None, "sitelinks": e["sitelinks"],
                        "hex": hex_rep, "hexes": covered or [hex_rep],
                        "score": {"tier": tier, "size": round(size, 2), "fame": round(fame, 2), "total": round(tier + size + fame, 2)},
                        "note": r.note})
    hj = gpd.sjoin(gpd.GeoDataFrame(cult, geometry=gpd.points_from_xy(cult.lon, cult.lat), crs=4326).to_crs(CRS),
                   hexes[["geometry"]], predicate="within")
    for r in hj.itertuples():
        e = ent.get(r.qid, {"sitelinks": r.sitelinks, "labels": {}})
        cat = "unesco" if r.unesco else "heritage"
        tier, fame = TIER[cat], e["sitelinks"] / 10
        wonders.append({"kind": "cultural", "category": cat, "nameEn": r.name_en, "nameSq": r.name_sq, "nameSr": r.name_sr,
                        "qid": r.qid, "designations": list(r.designations), "sitelinks": e["sitelinks"],
                        "hex": int(r.index_right), "hexes": [int(r.index_right)],
                        "score": {"tier": tier, "size": 0, "fame": round(fame, 2), "total": round(tier + fame, 2)}})
    for kind in ("natural", "cultural"):
        ranked = sorted([w for w in wonders if w["kind"] == kind], key=lambda w: -w["score"]["total"])
        for i, w in enumerate(ranked):
            w["rank"] = i + 1
    wonders.sort(key=lambda w: (w["kind"], w["rank"]))
    rule_sq = ("niveli + madhësia + fama. Niveli: pjesë e Trashëgimisë Botërore të UNESCO-s 3, park kombëtar 2, "
               "zonë tjetër e mbrojtur / pikë natyrore / trashëgimi e listuar 1 (sipas kategorisë ligjore). "
               "Madhësia (vetëm natyrore): log10(sipërfaqja në ha brenda Kosovës + 1); 0 kur OSM e ka si vijë. "
               "Fama: numri i botimeve në Wikipedia ÷ 10. Mrekullitë natyrore dhe kulturore renditen veçmas.")
    write_json(OUT / "wonders.json", {"ruleSq": rule_sq, "rule": __doc__.split("Score (shown in the app with its parts):")[1].strip(),
                                      "wonders": wonders})
    for kind in ("natural", "cultural"):
        log("wonders", f"{kind}: " + "; ".join(f"{w['rank']}. {w['nameEn']} {w['score']['total']}"
                                              for w in wonders if w["kind"] == kind))


if __name__ == "__main__":
    main()
