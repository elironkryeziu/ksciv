"""Step 4: extract every OpenStreetMap layer the game uses into raw/_work/osm_*.parquet (EPSG:32634).

Layers (tag rules):
  places       nodes with place=city|town|village|hamlet|suburb|isolated_dwelling
  admin        boundary=administrative + admin_level=6 (municipalities; carry name:sq / name:sr)
  buildings    centroid of every building=* way (count per hex = building density)
  features     points/polygons for: power plants & wind generators, mines/quarries, aerodromes,
               hospitals, universities/colleges, heritage, protected areas, vineyards/orchards
  lines        railway=rail, highway=motorway|trunk|primary
  refs         locations of the OSM ids referenced in curated/ero_2025_units.csv
"""
import csv
import numpy as np
import geopandas as gpd
import osmium
import shapely
import shapely.wkb
from common import RAW, WORK, CRS, log

PBF = str(RAW / "osm/kosovo-latest.osm.pbf")
NAME_KEYS = ("name", "name:sq", "name:sr", "name:sr-Latn", "name:en", "alt_name")


def feature_kind(t) -> str | None:
    if t.get("power") == "plant":
        return "power_plant"
    if t.get("power") == "generator" and t.get("generator:source") == "wind":
        return "wind_turbine"
    if t.get("landuse") == "quarry" or t.get("man_made") == "mineshaft" or t.get("industrial") == "mine" \
            or t.get("landuse") == "mine":
        return "mine"
    if t.get("aeroway") == "aerodrome":
        return "aerodrome"
    if t.get("amenity") == "hospital" or t.get("healthcare") == "hospital":
        return "hospital"
    if t.get("amenity") in ("university", "college"):
        return "university"
    if t.get("boundary") in ("national_park", "protected_area") or t.get("leisure") == "nature_reserve":
        return "protected"
    if "heritage" in t:
        return "heritage"
    if t.get("landuse") in ("vineyard", "orchard"):
        return "orchard_vineyard"
    return None


KEEP_TAGS = NAME_KEYS + ("place", "population", "resource", "plant:source", "plant:output:electricity",
                         "generator:source", "iata", "icao", "heritage", "heritage:operator", "boundary",
                         "protect_class", "leisure", "landuse", "amenity", "historic", "wikidata",
                         "admin_level", "operator")


def tags(t):
    return {k: t.get(k) for k in KEEP_TAGS if k in t}


def main():
    refs = {r["locate_ref"] for r in csv.DictReader(open(WORK.parent.parent / "pipeline/curated/ero_2025_units.csv"))
            if r["locate_by"] == "osm"}
    fab = osmium.geom.WKBFactory()
    places, admin, feats, lines, ref_geoms, rel_members = [], [], [], [], {}, {}
    bx, by = [], []

    class Pass1(osmium.SimpleHandler):
        def node(self, n):
            t = n.tags
            pt = shapely.Point(n.location.lon, n.location.lat)
            if t.get("place") in ("city", "town", "village", "hamlet", "suburb", "isolated_dwelling") and "name" in t:
                places.append({"osm_id": f"n{n.id}", **tags(t), "geometry": pt})
            k = feature_kind(t)
            if k:
                feats.append({"osm_id": f"n{n.id}", "kind": k, **tags(t), "geometry": pt})
            if f"n{n.id}" in refs:
                ref_geoms[f"n{n.id}"] = pt

        def way(self, w):
            t = w.tags
            if "building" in t:
                try:
                    xs = [nd.lon for nd in w.nodes]
                    ys = [nd.lat for nd in w.nodes]
                    bx.append(sum(xs) / len(xs)); by.append(sum(ys) / len(ys))
                except osmium.InvalidLocationError:
                    pass
            hw = t.get("highway")
            if t.get("railway") == "rail" or hw in ("motorway", "trunk", "primary"):
                try:
                    lines.append({"osm_id": f"w{w.id}", "kind": "rail" if t.get("railway") == "rail" else hw,
                                  "ref": t.get("ref"), "name": t.get("name"),
                                  "geometry": shapely.wkb.loads(fab.create_linestring(w), hex=True)})
                except Exception:
                    pass
            if f"w{w.id}" in refs:
                try:
                    ref_geoms[f"w{w.id}"] = shapely.MultiPoint([(nd.lon, nd.lat) for nd in w.nodes]).centroid
                except osmium.InvalidLocationError:
                    pass

        def area(self, a):
            t = a.tags
            oid = f"w{a.orig_id()}" if a.from_way() else f"r{a.orig_id()}"
            try:
                geom = None
                k = feature_kind(t)
                is_admin = t.get("boundary") == "administrative" and t.get("admin_level") == "6"
                if k or is_admin or oid in refs:
                    geom = shapely.wkb.loads(fab.create_multipolygon(a), hex=True)
                if oid in refs and oid not in ref_geoms:
                    ref_geoms[oid] = geom.centroid
                if k:
                    feats.append({"osm_id": oid, "kind": k, **tags(t), "geometry": geom})
                if is_admin:
                    admin.append({"osm_id": oid, **tags(t), "geometry": geom})
            except Exception:
                pass

        def relation(self, r):
            if f"r{r.id}" in refs:
                rel_members[f"r{r.id}"] = [(m.type, m.ref) for m in r.members]

    Pass1().apply_file(PBF, locations=True)

    # Site relations (e.g. wind farms) have no area: locate them by their member nodes/ways.
    if rel_members:
        want_nodes = {ref for ms in rel_members.values() for (ty, ref) in ms if ty == "n"}
        want_ways = {ref for ms in rel_members.values() for (ty, ref) in ms if ty == "w"}
        coords = {}

        class Pass2(osmium.SimpleHandler):
            def node(self, n):
                if n.id in want_nodes:
                    coords[("n", n.id)] = (n.location.lon, n.location.lat)

            def way(self, w):
                if w.id in want_ways:
                    try:
                        pts = [(nd.lon, nd.lat) for nd in w.nodes]
                        coords[("w", w.id)] = tuple(np.mean(pts, axis=0))
                    except osmium.InvalidLocationError:
                        pass
        Pass2().apply_file(PBF, locations=True)
        for rid, ms in rel_members.items():
            pts = [coords[(ty, ref)] for ty, ref in ms if (ty, ref) in coords]
            if pts:
                ref_geoms[rid] = shapely.MultiPoint(pts).centroid

    def save(rows, name):
        g = gpd.GeoDataFrame(rows, crs=4326).to_crs(CRS)
        g.to_parquet(WORK / f"osm_{name}.parquet")
        return g

    save(places, "places"); save(admin, "admin"); save(feats, "features"); save(lines, "lines")
    save([{"osm_id": k, "geometry": v} for k, v in ref_geoms.items()], "refs")
    b = gpd.GeoDataFrame(geometry=gpd.points_from_xy(bx, by), crs=4326).to_crs(CRS)
    b.to_parquet(WORK / "osm_buildings.parquet")
    missing = sorted(refs - set(ref_geoms))
    log("osm", f"places {len(places)}, admin {len(admin)}, features {len(feats)}, lines {len(lines)}, "
               f"buildings {len(b)}, ero refs located {len(ref_geoms)}/{len(refs)} missing={missing}")


if __name__ == "__main__":
    main()
