# Sources

Every number in the app traces back to one of these sources. Each entry gives the year, licence and where it is
used. The plan with every dataset surveyed is in `docs/PHASE0_PLAN.md`.

| Dataset | Publisher | Year | Licence | Used for | Pipeline step |
|---|---|---|---|---|---|
| geoBoundaries gbOpen XKX ADM0 / ADM2 | geoBoundaries (William & Mary), derived from OpenStreetMap | ADM2 2017 | CC BY-SA 2.0 | national border, 38 municipalities | `s02_grid.py` |
| Copernicus DEM GLO-30 | ESA / Copernicus (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA) | 2011–2015 acquisition | Copernicus DEM licence (free use with attribution) | elevation, slope, hills/mountains | `s03_terrain.py` |
| ESA WorldCover 10 m v200 | ESA WorldCover project | 2021 | CC BY 4.0 | land cover, terrain base, forest, cropland (gold model: agriculture) | `s03_terrain.py` |
| OpenStreetMap (Geofabrik Kosovo extract) | © OpenStreetMap contributors | extract of Dec 2026 | ODbL 1.0 | rivers, settlement locations, Serbian names, building counts, mines/quarries, plant locations, aerodromes | `s03`, `s04_osm.py` |
| ASK Census 2024: population by municipality, sex and age, "with estimation" (`tab04census`) | Kosovo Agency of Statistics (askdata.rks-gov.net) | 2024 | ASK terms of use (attribution; still to be confirmed) | municipal population, age structure | `s05_ask.py` |
| ASK Census 2024: population by municipality, enumerated (`census2024_04`) | ASK | 2024 | as above | enumerated population; flags the 4 municipalities ASK estimated | `s05_ask.py` |
| ASK Census 2024: population and households by settlement (`PopEF01`–`PopEF38`) | ASK | 2024 | as above | 1,470 settlements, city seats, population per hex | `s05`, `s06_population.py` |
| ASK Census 2024: educational attainment 15+ (`tabcensusedu3`) | ASK | 2024 | as above | education | `s05_ask.py` |
| ASK Census 2024: employed by NACE section (`lc13ensus`) | ASK | 2024 | as above | districts (location quotients), gold model (municipal split) | `s05`, `s07_economy.py` |
| ASK Census 2024: households by size (`census2024_52`) | ASK | 2024 | as above | households | `s05_ask.py` |
| ASK Census 2024: ethnicity, with estimation (`census2024_63`) | ASK | 2024 | as above | neutral census lens only, no game mechanic | `s05_ask.py` |
| ASK GDP by economic activity, current prices (`gdp09`) | ASK | 2024 | as above | gold total (€10,350,373k) and sector GVA | `s05`, `s07` |
| World Bank WDI `NY.GDP.MKTP.CN` | World Bank | 2024 | CC BY 4.0 | cross-check of GDP (€10,350,370,000) | – |
| ERO Annual Report 2025, Table 6.5 "Generating capacities" (p. 92) | Energy Regulatory Office (ero-ks.org) | 2025 | public document | 48 generating units: installed and net MW, year. Transcribed in `pipeline/curated/ero_2025_units.csv` | `s07_economy.py` |
| Harmonized DMSP/VIIRS night-time lights, `Harmonized_DN_NTL_2024_simVIIRS.tif` | Li, Zhou, Zhao & Zhao, figshare 10.6084/m9.figshare.9828827.v10 | 2024 | CC BY 4.0 | gold model (spatial weight for services/industry) | `s07_economy.py` |
| CHELSA V2.1 climatologies bio1, bio12 | Karger et al., WSL / EnviDat (doi 10.16904/envidat.228) | 1981–2010 | opendata.swiss open terms (attribution recommended) | temperature and precipitation lenses | `s09_context.py` |
| JRC CEMS-GloFAS river flood hazard maps v2.1.2, RP100 depth, tile ID134_N50_E20 | European Commission JRC | 2026 release | JRC open data (to confirm) | flood lens. On 2026-12-01 the JRC server returned "500 Proxy Error", so the identical file came from the Source Cooperative mirror `nlebovits/jrc-glofas` | `s09_context.py` |
| GEM Global Seismic Hazard Map v2023.1, PGA 475-yr on rock | Global Earthquake Model Foundation (zenodo 8409647) | 2023 | **CC BY-NC-SA 4.0** (non-commercial) | earthquake lens | `s09_context.py` |
| Wikidata heritage designations (P1435) with coordinates in Kosovo | Wikidata contributors | live query, Dec 2026 | CC0 | heritage lens, UNESCO components. Designations shown as recorded | `s09_context.py` |
| OpenStreetMap protected areas, railways and roads | © OpenStreetMap contributors | Dec 2026 | ODbL 1.0 | protected areas lens (WDPA has no Kosovo download), transport lens | `s09_context.py` |

## Method notes

- **Hex grid:** pointy-top hexes, 1.5 km flat-to-flat, in UTM 34N (EPSG:32634), 5,585 tiles. A hex is in Kosovo if its
  centre is inside the geoBoundaries ADM0 polygon.
- **Terrain rules:** see the `pipeline/s03_terrain.py` docstring.
- **Population (decision of 2026-12-01):** municipal totals are ASK's "with estimation" figures (national 1,602,515).
  ASK's estimates for Leposaviq, Zubin Potok, Zveçan and North Mitrovica are marked with `*` in the app.
- **Population per hex:** see the `pipeline/s06_population.py` docstring. 1,387 of 1,470 settlements (95.6% of
  enumerated people) were matched to OSM place nodes: 1,318 exact, 68 fuzzy, 1 curated alias. The rest, about 4%
  of the population, is spread by building count and marked "≈" in the tooltip.
  Curated exceptions: `pipeline/curated/settlement_aliases.csv`.
- **Gold (estimate):** see the `pipeline/s07_economy.py` docstring. Kosovo publishes no GDP by municipality.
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
