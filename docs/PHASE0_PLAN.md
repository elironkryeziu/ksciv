# Kosova Civ — Phase 0 plan

Status: **approved 2026-12-01**. All facts below come
from files that were downloaded and opened (scripts in `pipeline/ask_tree.py`,
`pipeline/ask_fetch.py`, `pipeline/osm_survey.py`), checked on 2026-12-01.

## 1. Datasets (checked)

| # | Dataset | URL | Licence | Format | Year | Geography | What's actually inside |
|---|---|---|---|---|---|---|---|
| 1 | geoBoundaries XKX ADM0 + ADM2 | geoboundaries.org API `gbOpen/XKX/ADM2` | CC BY-SA 2.0 (from OSM) | GeoJSON | 2017 (ADM2) | Country, 38 municipalities | 38 units, 10,906 km². Names in Albanian/English ("Municipality of Deçan", …) |
| – | GADM 4.1 XKO | geodata.ucdavis.edu | GADM (non-commercial) | GeoJSON | – | – | **Rejected**: only the 30 municipalities from before 2008 |
| 2 | ASK Census 2024: population by municipality, sex and age | askdata PxWeb `census2024_04`, `tab04census` | ASK terms (attribution; **to confirm**) | json-stat2 via API | 2024 | 38 municipalities | Enumerated 1,585,566; "with estimation" 1,602,515 (see Q1) |
| 3 | ASK Census 2024: population by settlement | `6_Sipas vendbanimeve/*/PopEF*.px` (38 tables) | same | json-stat2 | 1948–2024 | ~1,470 settlements | Population and households. In the 4 northern municipalities these are enumerated counts only (e.g. Zveçan 434, many villages 0) |
| 4 | ASK Census 2024: education | `tabcensusedu3` | same | json-stat2 | 2024 | 38 municipalities × ethnicity | Highest level completed, age 15+ |
| 5 | ASK Census 2024: employment by NACE sector | `lc13ensus` | same | json-stat2 | 2024 | 38 municipalities | 443,364 employed (age 15–64) by place of residence, in 21 NACE sections |
| 6 | ASK Census 2024: ethnicity | `census2024_05` / `census2024_63` (with estimation) | same | json-stat2 | 2011, 2024 | 38 municipalities | Neutral lens only |
| 7 | ASK Census 2024: households | `census2024_52` | same | json-stat2 | 2024 | 38 municipalities | Household size |
| 8 | ASK GDP by economic activity | `gdp09` | same | json-stat2 | 2008–2024 | National | 2024 GDP €10,350,373k; GVA by sector A–S |
| 9 | World Bank WDI GDP (cross-check) | api.worldbank.org `NY.GDP.MKTP.CN` | CC BY 4.0 | JSON | 2024 | National | €10,350,370,000, matches ASK |
| 10 | ASK business register | `enterprises03`, `tab05r` | same | json-stat2 | 2019Q1–2023Q4 | 38 municipalities | **New registrations per quarter only**. The stock of businesses is published by region, not by municipality |
| 11 | Copernicus DEM GLO-30 | copernicus-dem-30m.s3.amazonaws.com (6 tiles N41–43 E020–021) | Copernicus DEM licence (free, attribution) | COG GeoTIFF | 2011–2015 acquisition | 30 m | Downloaded |
| 12 | ESA WorldCover 2021 v200 | esa-worldcover.s3 (4 tiles) | CC BY 4.0 | COG GeoTIFF | 2021 | 10 m | Downloaded |
| 13 | OpenStreetMap (Geofabrik Kosova) | download.geofabrik.de/europe/kosovo-latest.osm.pbf | ODbL | PBF, 31 MB | Dec 2026 | Kosova + border buffer | 320k buildings, 1,537 villages, 23 power plants, 50 wind generators, 311 mines/quarries (Trepça tagged lead;zinc), 468 rail ways, 378 motorway segments, 2 aerodromes (PRN, Gjakova), 131 hospital features, 60 university/college features, 76 protected areas, 43 heritage-tagged sites. Settlements carry `name:sr` |
| 14 | ERO Annual Report 2025, Table 6.5 (generating capacities) | ero-ks.org (PDF p. 92) | Public document | PDF table (image); will be transcribed into a CSV with a page reference | 2025 | Plant level | ~50 units, 1,593.07 MW installed / 1,261.12 MW net. Kosova A 610 MW (A1/A2 not operating), Kosova B 678, Ujmani 35, Kitka 32.4, SOWI/Bajgora 103.41, plus small hydro and solar. Locations come from OSM |
| 15 | Harmonised DMSP/VIIRS night lights | figshare 9828827 (`Harmonized_DN_NTL_2024_simVIIRS.tif`) | CC BY 4.0 | GeoTIFF ~1 km | 2024 | Global | Open download. DN 0–63, so city centres saturate |
| – | EOG VNL v2 / NASA Black Marble | eogdata.mines.edu / LAADS | – | – | – | – | **Login required** (see Q3) |
| 16 | CHELSA V2.1 climatologies (bio1 temperature, bio12 precipitation) | os.zhdk.cloud.switch.ch/chelsav2 (COG, read remotely) | opendata.swiss open terms | COG | 1981–2010 | ~1 km | Mean annual temperature in the Kosova window is −1.2 to 14.5 °C; precipitation 440–2,844 mm |
| 17 | GEM Global Seismic Hazard Map v2023.1 (PGA, 475-yr) | zenodo 8409647 | **CC BY-NC-SA 4.0** (non-commercial) | zipped raster | 2023 | Global | Coarse. Exists |
| 18 | JRC/CEMS GloFAS river flood hazard v2.1.2 (RP100 depth) | jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/CEMS-GLOFAS/flood_hazard/ | JRC open data (to confirm) | GeoTIFF tiles ~90 m | 2026 release | Global | README confirmed; exact tile name for Kosova still to be located |
| 19 | Wikidata: heritage designations with coordinates in Kosova | query.wikidata.org | CC0 | SPARQL JSON | live | Point | 473 items. Includes UNESCO 724 components. Also gives sitelink counts for the wonder ranking |
| – | WDPA / Protected Planet | protectedplanet.net | non-commercial, no redistribution | – | – | – | **No Kosova download found**. OSM protected areas used instead: Sharr 53,238 ha (law: 53,272), Bjeshkët e Nemuna 63,040 ha (law: 63,028) |
| – | Municipal budgets | Ministry of Finance (Law on Budget annex) | – | PDF | – | – | **Not verified yet**: optional, see below |
| – | Official heritage list (Ministry of Culture) | – | – | – | – | – | **Not verified**: Wikidata + OSM used |
| – | Official university list (Kosova Accreditation Agency) | – | – | – | – | – | **Not verified**: OSM features are messy (language schools, faculties counted separately) and would need a curated list |

## 2. Hex grid

Custom pointy-top hex grid in UTM 34N (EPSG:32634): every hex the same size and shape,
axial coordinates, no H3 pentagons or distortion. Counts are tiles whose centre falls inside the border:

| Hex width (flat-to-flat) | Area per hex | Tiles |
|---|---|---|
| 1.0 km | 0.87 km² | 12,591 |
| 1.25 km | 1.35 km² | 8,045 |
| **1.5 km (recommended)** | **1.95 km²** | **5,591** |
| 2.0 km | 3.46 km² | 3,145 |
| 2.5 km | 5.41 km² | 2,027 |
| (H3 res 7) | 5.16 km² | 1,929 |
| (H3 res 8) | 0.74 km² | 13,485 |

At 1.5 km a typical village falls in its own hex or shares one with a neighbour, and 5.6k hexes
render easily in a single WebGL draw call.

## 3. Game mapping

- **Terrain (per hex):** relief and slope from the DEM → mountains / hills / flat. Majority WorldCover class
  → forest, grassland, plains (cropland), marsh (wetland), lake (water), urban. OSM rivers → river edges.
- **Food:** cropland and grassland share (WorldCover) plus OSM vineyards/orchards.
- **Production:** mine and quarry area, power capacity in MW (ERO), forest share, manufacturing employment.
- **Gold:** the modelled GDP estimate below.
- **Science:** universities and faculties, plus the tertiary-education share (`tabcensusedu3`).
- **Culture:** heritage sites (Wikidata/OSM), UNESCO components, museums.
- **Resources (icons):** lignite (Sibovc/Obiliq OSM coal mines), lead/zinc (Trepça), other OSM `resource=` tags,
  wine (vineyards), hydro, wind, solar (from ERO units).
- **Districts (per municipality):** sector location quotient from `lc13ensus`, where LQ ≥ 1.25 and at least 300 workers gives a district.
  C → Industrial Zone, B/D → Mine/Power, G/K/L → Commercial Hub, P + universities → Campus,
  I/R + heritage → Theatre/Tourism, H + airport/rail → Aerodrome/Logistics, A → Farmland, Q → Hospital.
  No military or religious mechanics.
- **Gold model (estimate, labelled as such):**
  1. For each NACE section *s*, take 2024 GVA from `gdp09`.
  2. Split it across municipalities by their share of census employment in *s* (`lc13ensus`).
     Exception: section D is split by the ERO MW located in each municipality.
  3. Split each municipality's share across its hexes by a spatial weight for that sector:
     cropland for A, mine/quarry area for B, plant MW for D, population for O/P/Q,
     and night lights × building count for everything else.
  4. Taxes less subsidies (€2.19bn) are spread in proportion to GVA, so the total equals €10,350,373k exactly (this is a test).
  - Known biases: employment is counted where people live, not where they work, so Prishtina is understated.
    Informal work is not counted. In the north, low enumeration means low estimates, and those
    municipalities are flagged "low confidence".
- **Wonders, ranked by one rule:** score = tier (UNESCO 3, national park 2, nature reserve/monument 1)
  + log10(area in ha + 1) for natural sites + number of Wikidata sitelinks / 10. Candidates: Sharr, Bjeshkët e Nemuna,
  Medieval Monuments (Dečani, Patriarchate of Peć, Gračanica, Ljeviš), Gazivoda/Ujman lake, Rugova gorge, Mirusha falls,
  Gërmia, Ulpiana, Prizren fortress, and so on. The scores will be printed and kept in the repo.
- **Lenses (13):** population, gold estimate, education, age, energy, mining, transport, protected areas, heritage,
  climate, flood/seismic hazard, night lights, data coverage.

## 4. Licence notes

- OSM (ODbL) means the derived hex data must be published under ODbL with attribution.
- GEM seismic is CC BY-NC-SA, so the site must stay non-commercial, or the seismic layer gets dropped.
- ASK reuse terms still need confirming.

## 5. Decisions (2026-12-01)

1. **Population:** municipal totals use ASK's "with estimation" tables (`tab04census` / `census2024_63`, national total 1,602,515).
   Leposaviq, Zubin Potok, Zveçan and North Mitrovica are flagged as "ASK estimate". Their age, education, employment and
   settlement breakdowns are enumerated-only and are shown hatched as low coverage.
2. **Hex grid:** 1.5 km flat-to-flat, pointy-top, UTM 34N, 5,591 tiles.
3. **Night lights:** harmonised DMSP/VIIRS 2024 (figshare 9828827, CC BY 4.0).
