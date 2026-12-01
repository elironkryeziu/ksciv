# Kosovo Civ

[Shqip](README.sq.md)

A Civilization-style hex map of Kosovo built from real public data. It's a static site with no backend: every number
is computed ahead of time by the Python pipeline into `public/data/`.

Features: terrain on a 1.5 km hex grid (5,585 tiles), 38 cities with districts and an estimated gold yield, 17 data
lenses, natural and cultural wonders ranked by one rule, City View, six advisors, an Explorer (table + scatter for any
municipal column) and a Sources panel.

```
make data    # pipeline: download -> grid -> terrain -> OSM -> ASK -> population -> economy -> lenses -> ... -> tests
make dev     # dev server (Vite) for /app
make build   # static site in dist/; GitHub Pages via .github/workflows/pages.yml
```

Setup:
`python3 -m venv .venv && .venv/bin/pip install geopandas pyogrio rasterio shapely h3 pandas pyarrow requests osmium pyproj openpyxl pytest scipy tabulate`,
then `cd app && npm install`.

- Sources, years, licences: [SOURCES.md](SOURCES.md)
- Methods for every derived number: [docs/METHODS.md](docs/METHODS.md)
- Lens summary (min / max / missing): [docs/lens_summary.md](docs/lens_summary.md)
- Original plan and data survey: [docs/PHASE0_PLAN.md](docs/PHASE0_PLAN.md)

Licences: data derived from OpenStreetMap is ODbL. The earthquake layer (GEM) is CC BY-NC-SA, so keep the site non-commercial.
