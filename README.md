# Kosovo Civ

A Civilization-style hex map of Kosovo, built from real public data. It's a static site with no backend.

```
make data   # python pipeline: download -> grid -> terrain -> tests (writes public/data)
make dev    # vite dev server for the app in /app
```

Setup: `python3 -m venv .venv && .venv/bin/pip install geopandas pyogrio rasterio shapely h3 pandas pyarrow requests osmium pyproj openpyxl pytest scipy`,
then `cd app && npm install`.

Data sources and licences: [SOURCES.md](SOURCES.md). Plan and data survey: [docs/PHASE0_PLAN.md](docs/PHASE0_PLAN.md).
