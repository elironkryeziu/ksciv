"""Fetch ASK PxWeb tables: metadata + full data as json-stat2. Usage: ask_fetch.py OUTDIR path/to/table.px ..."""
import json, sys, time, urllib.parse, pathlib, requests
BASE = "https://askdata.rks-gov.net/api/v1/en/ASKdata/"
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
for path in sys.argv[2:]:
    url = BASE + "/".join(urllib.parse.quote(p) for p in path.split("/"))
    meta = requests.get(url, timeout=60).json()
    q = {"query": [{"code": v["code"], "selection": {"filter": "all", "values": ["*"]}} for v in meta["variables"]],
         "response": {"format": "json-stat2"}}
    r = requests.post(url, json=q, timeout=120)
    name = path.split("/")[-1].replace(".px", "").replace(" ", "_")
    (out / f"{name}.meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    (out / f"{name}.json").write_bytes(r.content)
    print(name, r.status_code, len(r.content), "|", meta["title"][:90])
    for v in meta["variables"]:
        vals = v["valueTexts"]; print(f"   {v['code']} ({len(vals)}): {vals[:6]}{' ...' if len(vals)>6 else ''}")
    time.sleep(0.5)
