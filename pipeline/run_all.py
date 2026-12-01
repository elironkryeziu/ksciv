"""Run the whole data pipeline in order, then the tests.  Usage: python pipeline/run_all.py"""
import importlib
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
STEPS = ["s01_download", "s02_grid", "s03_terrain", "s04_osm", "s05_ask", "s06_population", "s07_economy", "s08_publish", "s09_context", "s10_lenses", "s11_wonders", "s12_cityview", "s13_advisors", "s14_sources", "s15_city_roads"]

for name in STEPS:
    print(f"=== {name}", flush=True)
    importlib.import_module(name).main()

print("=== tests", flush=True)
sys.exit(subprocess.call([sys.executable, "-m", "pytest", "-q", str(HERE / "tests")]))
