"""Step 6: settlements on the map and population per hex (dasymetric).

1. Locate each ASK 2024 settlement at an OSM place node inside its municipality:
   (a) exact match after normalisation (lower case, diacritics folded, Cyrillic transliterated) against
       name, name:sq, name:sr-Latn, name:sr, alt_name; (b) otherwise the single best fuzzy match with
       similarity >= 0.88. Anything else stays unlocated (reported).
2. Hex population: each hex is linked to its nearest located settlement in the same municipality;
   a settlement's population is spread over its linked hexes in proportion to OSM building counts
   (all on its own hex if those hexes have no buildings).
3. Residual = ASK municipal population (with estimation) - population placed in step 2. That is the
   unlocated settlements, plus ASK's estimate in the four northern municipalities. It is spread over
   all hexes of the municipality by building count and recorded per hex as `pop_residual`, so the app
   can show it as lower-confidence. Municipal sums are exact by construction (tested).
"""
import difflib
import re
import unicodedata
import numpy as np
import pandas as pd
import geopandas as gpd
from common import WORK, log

CYR = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџш", ["a", "b", "v", "g", "d", "dj", "e", "z", "z", "i", "j", "k", "l", "lj",
                                                  "m", "n", "nj", "o", "p", "r", "s", "t", "c", "u", "f", "h", "c", "c", "dz", "s"]))
PLACE_RANK = {"city": 0, "town": 1, "village": 2, "suburb": 3, "hamlet": 4, "isolated_dwelling": 5}


def norm(s) -> str:
    if not isinstance(s, str) or not s:
        return ""
    s = "".join(CYR.get(c, c) for c in s.lower())
    s = s.replace("đ", "dj").replace("ë", "e")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def main():
    hexes = gpd.read_parquet(WORK / "hexes_terrain.parquet")
    munis = gpd.read_parquet(WORK / "munis.parquet")
    stats = pd.read_parquet(WORK / "muni_stats.parquet")
    st = pd.read_parquet(WORK / "settlements.parquet")
    places = gpd.read_parquet(WORK / "osm_places.parquet")
    buildings = gpd.read_parquet(WORK / "osm_buildings.parquet")

    # OSM places -> municipality (inside polygon, 500 m tolerance for border villages)
    pj = gpd.sjoin_nearest(places, munis[["geometry"]], how="left", max_distance=500)
    places["muni"] = pj[~pj.index.duplicated()]["index_right"]
    places = places.dropna(subset=["muni"])
    places["muni"] = places.muni.astype(int)
    places["rank"] = places.place.map(PLACE_RANK).fillna(9)
    keys = []
    for i, p in places.iterrows():
        for k in ("name", "name:sq", "name:sr-Latn", "name:sr", "alt_name"):
            v = p.get(k)
            if isinstance(v, str):
                for part in v.split(";"):
                    if norm(part):
                        keys.append((p.muni, norm(part), i))
    kdf = pd.DataFrame(keys, columns=["muni", "key", "pidx"]).drop_duplicates()

    # curated aliases (pipeline/curated/settlement_aliases.csv), one row per documented exception
    al = pd.read_csv(WORK.parent.parent / "pipeline/curated/settlement_aliases.csv")
    gb_idx = {g: i for i, g in enumerate(munis.name_sq)}
    alias = {(gb_idx[r.municipality], norm(r.ask_settlement)): norm(r.osm_name) for r in al.itertuples()}
    blocked = {k for k, v in alias.items() if not v}      # empty osm_name = known to have no OSM place

    loc, how = [None] * len(st), [None] * len(st)
    # pass 1: exact (and curated alias) matches
    for k, (_, s) in enumerate(st.iterrows()):
        n = alias.get((s.muni, norm(s.settlement)), norm(s.settlement))
        cand = kdf[(kdf.muni == s.muni) & (kdf.key == n)].pidx.unique()
        if len(cand):
            loc[k] = places.loc[cand].sort_values("rank").index[0]
            how[k] = "alias" if (s.muni, norm(s.settlement)) in alias else "exact"
    taken = {l for l in loc if l is not None}
    # pass 2: fuzzy, only against OSM places not already matched exactly to another settlement
    for k, (_, s) in enumerate(st.iterrows()):
        if loc[k] is not None:
            continue
        n = norm(s.settlement)
        if (s.muni, n) in blocked:
            how[k] = "unlocated"; continue
        pool = kdf[(kdf.muni == s.muni) & ~kdf.pidx.isin(taken)]
        scores = pool.key.map(lambda k: difflib.SequenceMatcher(None, n, k).ratio())
        if len(scores) and scores.max() >= 0.88:
            top = pool[scores == scores.max()].pidx.unique()
            if len(top) == 1:
                loc[k] = top[0]; how[k] = "fuzzy"; continue
        how[k] = "unlocated"
    st["place_idx"], st["match"] = loc, how
    st["osm_id"] = st.place_idx.map(lambda i: places.loc[i, "osm_id"] if pd.notna(i) else None)
    st["name_sr"] = st.place_idx.map(lambda i: places.loc[i].get("name:sr") if pd.notna(i) else None)
    st["name_sr_latn"] = st.place_idx.map(lambda i: places.loc[i].get("name:sr-Latn") if pd.notna(i) else None)
    st["x"] = st.place_idx.map(lambda i: places.loc[i].geometry.x if pd.notna(i) else np.nan)
    st["y"] = st.place_idx.map(lambda i: places.loc[i].geometry.y if pd.notna(i) else np.nan)

    # Buildings per hex
    bj = gpd.sjoin(buildings, hexes[["geometry"]], predicate="within")
    hexes["buildings"] = bj.groupby("index_right").size().reindex(hexes.index).fillna(0).astype(int)

    # Step 2: settlements -> hexes
    n = len(hexes)
    pop = np.zeros(n)
    located = st[st.match != "unlocated"].copy()
    # several ASK settlements can share one OSM node: keep all, they add up on the same hexes
    lg = gpd.GeoDataFrame(located, geometry=gpd.points_from_xy(located.x, located.y), crs=hexes.crs)
    own = gpd.sjoin(lg, hexes[["geometry"]], predicate="within")["index_right"]
    lg["own_hex"] = own[~own.index.duplicated()].reindex(lg.index)
    # a settlement point near a border can fall in a neighbouring municipality's hex: ignore that hex
    same = lg.own_hex.notna() & (hexes.muni.reindex(lg.own_hex.fillna(0).astype(int)).to_numpy() == lg.muni.to_numpy())
    lg.loc[~same, "own_hex"] = np.nan
    hexes_pt = gpd.GeoDataFrame(hexes[["muni"]], geometry=gpd.points_from_xy(hexes.x, hexes.y), crs=hexes.crs)
    link = np.full(n, -1)
    for m in range(len(munis)):
        hm = hexes_pt[hexes_pt.muni == m]
        sm = lg[lg.muni == m]
        if len(sm) == 0 or len(hm) == 0:
            continue
        j = gpd.sjoin_nearest(hm, sm[["geometry"]], how="left")
        j = j[~j.index.duplicated()]
        link[j.index] = j["index_right"].to_numpy()
    b = hexes.buildings.to_numpy().astype(float)
    for si, s in lg.iterrows():
        hs = np.where(link == si)[0]
        if pd.notna(s.own_hex):
            hs = np.union1d(hs, [int(s.own_hex)])
        if len(hs) == 0:
            continue
        w = b[hs]
        if w.sum() == 0:
            if pd.notna(s.own_hex):
                pop[int(s.own_hex)] += s["pop"]
            else:
                pop[hs] += s["pop"] / len(hs)
        else:
            pop[hs] += s["pop"] * w / w.sum()

    # Step 3: residual to reach ASK municipal totals
    residual = np.zeros(n)
    for m, row in stats.iterrows():
        hs = np.where(hexes.muni.to_numpy() == m)[0]
        r = row["pop"] - pop[hs].sum()
        w = b[hs] if b[hs].sum() > 0 else np.ones(len(hs))
        residual[hs] += r * w / w.sum()
    hexes["pop"] = pop + residual
    hexes["pop_residual"] = residual
    hexes.drop(columns="geometry").to_parquet(WORK / "hex_pop.parquet")
    st.drop(columns=["place_idx"]).to_parquet(WORK / "settlements_located.parquet")

    by = st.groupby("match")["pop"].agg(["count", "sum"])
    log("pop", "settlement matching: " + ", ".join(f"{k} {int(v['count'])} ({int(v['sum']):,} people)" for k, v in by.iterrows()))
    unl = st[st.match == "unlocated"].groupby("muni")["pop"].sum().sort_values(ascending=False).head(6)
    log("pop", "largest unlocated by municipality: " + ", ".join(f"{munis.name_sq[m]} {int(v):,}" for m, v in unl.items()))
    log("pop", f"hex pop total {hexes['pop'].sum():,.0f}; residual share {residual.sum() / hexes['pop'].sum():.1%}; "
               f"min hex pop {hexes['pop'].min():.1f}")


if __name__ == "__main__":
    main()
