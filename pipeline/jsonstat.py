"""Minimal json-stat2 -> pandas long dataframe."""
import json, itertools, pandas as pd
def read(path):
    d = json.load(open(path))
    ids = d["id"]; dims = d["dimension"]
    labels = []
    for i in ids:
        cat = dims[i]["category"]; idx = cat["index"]
        order = sorted(idx, key=lambda k: idx[k]) if isinstance(idx, dict) else idx
        labels.append([cat["label"][k] for k in order])
    vals = d["value"]
    if isinstance(vals, dict):
        n = 1
        for l in labels: n *= len(l)
        full = [None]*n
        for k, v in vals.items(): full[int(k)] = v
        vals = full
    rows = [list(c) + [v] for c, v in zip(itertools.product(*labels), vals)]
    return pd.DataFrame(rows, columns=[dims[i].get("label", i) for i in ids] + ["value"])
