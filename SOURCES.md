# Sources

Every number in the app traces back to one of these sources. Each entry gives the year, licence and where it is
used. Entries are added as features are built. The plan with every dataset surveyed is in `docs/PHASE0_PLAN.md`.

| Dataset | Publisher | Year | Licence | Used for | Pipeline step |
|---|---|---|---|---|---|
| geoBoundaries gbOpen XKX ADM0 / ADM2 | geoBoundaries (William & Mary), derived from OpenStreetMap | ADM2 2017 | CC BY-SA 2.0 | national border, 38 municipalities, hex-to-municipality assignment | `s02_grid.py` |
| Copernicus DEM GLO-30 | ESA / Copernicus (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA) | 2011–2015 acquisition | Copernicus DEM licence (free use with attribution) | elevation, slope, hills/mountains | `s03_terrain.py` |
| ESA WorldCover 10 m v200 | ESA WorldCover project | 2021 | CC BY 4.0 | land cover fractions, terrain base, forest, built-up | `s03_terrain.py` |
| OpenStreetMap (Geofabrik Kosovo extract) | © OpenStreetMap contributors | extract of Dec 2026 | ODbL 1.0 | rivers (`waterway=river`) | `s03_terrain.py` |

## Method notes

- **Hex grid:** pointy-top hexes, 1.5 km flat-to-flat, in UTM 34N (EPSG:32634), 5,585 tiles. A hex is in Kosovo if its
  centre is inside the geoBoundaries ADM0 polygon. Each hex is assigned to the municipality that contains its centre.
- **Terrain rules:** see the docstring of `pipeline/s03_terrain.py`. The thresholds are fixed numbers, not tuned per area.

## Licence consequences

- Hex data derived from OpenStreetMap (`public/data/rivers.json`, `borders.json`) is © OpenStreetMap contributors, ODbL.
