"""Run the whole data pipeline in order, then the tests.  Usage: python pipeline/run_all.py"""
import importlib
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
STEPS = ["s01_download", "s02_grid", "s03_terrain"]

for name in STEPS:
    print(f"=== {name}", flush=True)
    importlib.import_module(name).main()

print("=== tests", flush=True)
sys.exit(subprocess.call([sys.executable, "-m", "pytest", "-q", str(HERE / "tests")]))
