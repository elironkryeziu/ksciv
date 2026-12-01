"""Walk the ASK PxWeb tree and list every table (id path + title)."""
import json, sys, time, urllib.parse, requests
BASE = "https://askdata.rks-gov.net/api/v1/en/ASKdata/"
roots = sys.argv[1:]
def walk(path, depth=0):
    url = BASE + "/".join(urllib.parse.quote(p) for p in path)
    for _ in range(3):
        try:
            r = requests.get(url, timeout=30); r.raise_for_status(); items = r.json(); break
        except Exception as e:
            time.sleep(2)
    else:
        print("  " * depth + f"!! failed {path}"); return
    for it in items:
        if it["type"] == "l":
            print("  " * depth + f"[{it['id']}] {it['text']}")
            walk(path + [it["id"]], depth + 1)
        else:
            print("  " * depth + f"- {'/'.join(path)}/{it['id']} :: {it['text']} {it.get('updated','')}")
        time.sleep(0.1)
for r in roots: print(f"#### {r}"); walk([r])
