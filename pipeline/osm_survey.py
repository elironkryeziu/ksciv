"""Survey a Geofabrik PBF: count features relevant to the game and print named examples."""
import sys, collections, osmium
C = collections.Counter(); EX = collections.defaultdict(list)
def keep(cat, o, extra=""):
    C[cat] += 1
    if len(EX[cat]) < 40: EX[cat].append(f"{o.tags.get('name','?')} {extra}".strip())
class H(osmium.SimpleHandler):
    def any(self, o, kind):
        t = o.tags
        if "building" in t: C["building"] += 1
        if t.get("power") in ("plant",): keep("power_plant", o, f"[{t.get('plant:source')}] {t.get('plant:output:electricity','')}")
        if t.get("power") == "generator" and t.get("generator:source") in ("wind","hydro","solar","coal"): C["gen_"+t.get("generator:source")] += 1
        if t.get("landuse") == "quarry" or t.get("man_made") == "mineshaft" or "mine" in t.get("industrial",""): keep("mine_quarry", o, t.get("resource",""))
        if t.get("aeroway") == "aerodrome": keep("aerodrome", o, t.get("iata",""))
        if t.get("amenity") == "hospital": keep("hospital", o)
        if t.get("amenity") in ("university","college"): keep("university", o)
        if t.get("place") in ("city","town","village","hamlet","suburb"): C["place_"+t["place"]] += 1
        if t.get("place") in ("city","town"): keep("city_town", o, t.get("name:sr",""))
        if t.get("boundary") in ("national_park","protected_area") or t.get("leisure")=="nature_reserve": keep("protected", o, f"{t.get('boundary')} {t.get('protect_class','')}")
        if "heritage" in t: keep("heritage", o, t.get("heritage",""))
        if t.get("historic") in ("monastery","church","castle","archaeological_site","monument","mosque","fort"): C["historic_"+t["historic"]] += 1
        if t.get("waterway") in ("river",): C["river"] += 1
        if t.get("natural") == "water" and t.get("water") == "reservoir": keep("reservoir", o)
        if t.get("railway") == "rail": C["rail_way"] += 1
        if t.get("highway") in ("motorway","trunk","primary"): C["hw_"+t["highway"]] += 1
        if t.get("place") and "population" in t: C["place_with_population"] += 1
        if t.get("boundary") == "administrative" and t.get("admin_level") == "6": keep("admin6", o, t.get("name:sr",""))
    def node(self, n): self.any(n, "n")
    def way(self, w): self.any(w, "w")
    def relation(self, r): self.any(r, "r")
H().apply_file(sys.argv[1])
for k, v in sorted(C.items()): print(f"{k:24}{v}")
for k in ["power_plant","aerodrome","university","hospital","protected","reservoir","city_town","heritage","mine_quarry","admin6"]:
    print(f"\n## {k}: {EX[k][:40]}")
