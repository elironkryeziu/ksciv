# Methods

How each number is derived. The sources themselves are listed in [../SOURCES.md](../SOURCES.md).

## Method notes

- **Hex grid:** pointy-top hexes, 1.5 km flat-to-flat, in UTM 34N (EPSG:32634), 5,585 tiles. A hex is in Kosova if its
  centre is inside the geoBoundaries ADM0 polygon.
- **Terrain rules:** see the `pipeline/s03_terrain.py` docstring.
- **Population (decision of 2026-12-01):** municipal totals are ASK's "with estimation" figures (national 1,602,515).
  ASK's estimates for Leposaviq, Zubin Potok, Zveçan and North Mitrovica are marked with `*` in the app.
- **Population per hex:** see the `pipeline/s06_population.py` docstring. 1,387 of 1,470 settlements (95.6% of
  enumerated people) were matched to OSM place nodes: 1,318 exact, 68 fuzzy, 1 curated alias. The rest, about 4%
  of the population, is spread by building count and marked "≈" in the tooltip.
  Curated exceptions: `pipeline/curated/settlement_aliases.csv`.
- **Gold (estimate):** see the `pipeline/s07_economy.py` docstring. Kosova publishes no GDP by municipality.
  The national 2024 GDP is spread by sector employment and spatial proxies, and the total equals GDP exactly (tested).
- **Gold, real estate (NACE L):** split by 2024 census households instead of jobs, because this section is mostly
  imputed rent on owner-occupied dwellings.
- **City View yields:** these are measured quantities, not game formulas. Food is ha of cropland and orchards. Production
  is manufacturing workers, with MW and mine ha shown alongside. Gold is the estimate. Science is tertiary-educated
  residents. Culture is listed heritage sites. Each is shown with its rank out of 38. See the `pipeline/s12_cityview.py`
  docstring.
- **Districts:** sector location quotient ≥ 1.25 and ≥ 300 workers, otherwise the top-LQ sector. Facility districts
  (aerodrome, power plant, mine) come from located facilities. See `pipeline/s07_economy.py`.
- **Cities:** one per municipality, at the settlement whose name matches the municipality's. Serbian names come from
  OSM `name:sr` with standard Cyrillic → Latin transliteration.
- **Power plants:** 25 of 48 ERO units (93% of net MW) were located from OSM features, uniquely named settlements, or the
  municipality named in the unit's name. The other 23 are listed as unlocated, and none were placed by guesswork.

- **Lenses:** 17 lenses. The min / max / missing summary is in `docs/lens_summary.md`, written by `s10_lenses.py`.
  Missing values are hatched and never filled in. Hexes with nothing to show (no plant, mine, road and so on) are dimmed.

- **Wonders:** ranked by one rule, `tier + size + fame`, with natural and cultural wonders ranked separately. See the
  `pipeline/s11_wonders.py` docstring. Natural candidates are in `pipeline/curated/wonder_candidates_natural.csv`.
  Cultural candidates are the UNESCO components plus Wikidata heritage items with at least 15 sitelinks. Fame and labels
  come from the Wikidata API (CC0).

## Licence consequences

- Data derived from OpenStreetMap (`public/data/*.json`) is © OpenStreetMap contributors, ODbL 1.0.
- The GEM seismic layer is CC BY-NC-SA 4.0, so the published site must stay non-commercial or drop the earthquake lens.
