"""Step 14: the list of sources. This list is the single source of truth: it writes
public/data/sources.json (the in-app "?" panel) and regenerates SOURCES.md.
"""
from common import OUT, ROOT, write_json, log

SOURCES = [
    {"id": "geoboundaries", "name": "geoBoundaries gbOpen XKX ADM0 / ADM2", "publisher": "geoBoundaries (William & Mary), from OpenStreetMap",
     "year": "ADM2 2017", "licence": "CC BY-SA 2.0", "url": "https://www.geoboundaries.org/",
     "used": "national border, 38 municipalities"},
    {"id": "cop-dem", "name": "Copernicus DEM GLO-30", "publisher": "ESA / Copernicus (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA)",
     "year": "2011–2015", "licence": "Copernicus DEM licence (free, attribution)", "url": "https://registry.opendata.aws/copernicus-dem/",
     "used": "elevation, slope, hills and mountains"},
    {"id": "worldcover", "name": "ESA WorldCover 10 m v200", "publisher": "ESA WorldCover consortium", "year": "2021",
     "licence": "CC BY 4.0", "url": "https://esa-worldcover.org/", "used": "terrain, forest, cropland, built-up; flood land mask"},
    {"id": "osm", "name": "OpenStreetMap (Geofabrik Kosovo extract)", "publisher": "© OpenStreetMap contributors", "year": "Dec 2026",
     "licence": "ODbL 1.0", "url": "https://download.geofabrik.de/europe/kosovo.html",
     "used": "rivers, settlement locations, Serbian names, buildings, mines, plant locations, roads, rail, protected areas, universities, hospitals"},
    {"id": "ask-census", "name": "ASK Census 2024 tables (tab04census, census2024_04/05/52/63, tabcensusedu3, lc13ensus, PopEF01–38)",
     "publisher": "Kosovo Agency of Statistics (askdata.rks-gov.net)", "year": "2024",
     "licence": "ASK terms of use (attribution; terms not yet confirmed)", "url": "https://askdata.rks-gov.net/",
     "used": "population, age, education, households, jobs by sector, settlements, neutral ethnicity table"},
    {"id": "ask-gdp", "name": "ASK GDP by economic activity, current prices (gdp09)", "publisher": "Kosovo Agency of Statistics",
     "year": "2024", "licence": "ASK terms of use (attribution; terms not yet confirmed)", "url": "https://askdata.rks-gov.net/",
     "used": "gold total (€10.35bn) and sector value added"},
    {"id": "wb", "name": "World Bank WDI NY.GDP.MKTP.CN", "publisher": "World Bank", "year": "2024", "licence": "CC BY 4.0",
     "url": "https://data.worldbank.org/", "used": "cross-check of GDP only"},
    {"id": "ero", "name": "ERO Annual Report 2025, Table 6.5 (generating capacities)", "publisher": "Energy Regulatory Office",
     "year": "2025", "licence": "public document", "url": "https://www.ero-ks.org/",
     "used": "48 generating units, installed and net MW (transcribed in pipeline/curated/ero_2025_units.csv)"},
    {"id": "ntl", "name": "Harmonized DMSP/VIIRS night-time lights", "publisher": "Li, Zhou, Zhao & Zhao (figshare 10.6084/m9.figshare.9828827.v10)",
     "year": "2024", "licence": "CC BY 4.0", "url": "https://doi.org/10.6084/m9.figshare.9828827.v10", "used": "gold model proxy, night-lights lens"},
    {"id": "chelsa", "name": "CHELSA V2.1 climatologies (bio1, bio12)", "publisher": "Karger et al., WSL / EnviDat (doi 10.16904/envidat.228)",
     "year": "1981–2010", "licence": "opendata.swiss open terms", "url": "https://www.chelsa-climate.org/", "used": "temperature and precipitation"},
    {"id": "jrc-flood", "name": "JRC CEMS-GloFAS river flood hazard v2.1.2, RP100 depth (tile ID134_N50_E20)", "publisher": "European Commission JRC",
     "year": "2026 release", "licence": "JRC open data (terms not yet confirmed)", "url": "https://data.jrc.ec.europa.eu/",
     "used": "flood lens. Downloaded from the Source Cooperative mirror nlebovits/jrc-glofas because the JRC server returned errors"},
    {"id": "gem", "name": "GEM Global Seismic Hazard Map v2023.1 (PGA, 475-yr, rock)", "publisher": "Global Earthquake Model Foundation (zenodo 8409647)",
     "year": "2023", "licence": "CC BY-NC-SA 4.0 (non-commercial)", "url": "https://doi.org/10.5281/zenodo.8409647", "used": "earthquake lens"},
    {"id": "wikidata", "name": "Wikidata heritage designations (P1435) and sitelinks", "publisher": "Wikidata contributors",
     "year": "queried Dec 2026", "licence": "CC0", "url": "https://www.wikidata.org/", "used": "heritage lens, UNESCO components, wonder fame and labels"},
]

ESTIMATED = [
    "Gold (GDP by hex and municipality) is a modelled estimate. Kosovo publishes no municipal GDP.",
    "Population of Leposaviq, Zubin Potok, Zveçan and North Mitrovica is ASK's estimate. The census enumerated far fewer people there.",
    "Population per hex is placed from settlements and OSM building counts (dasymetric mapping).",
    "Districts are derived from census job specialisation (location quotients).",
]
MISSING = [
    "Municipal GDP: not published, so it is estimated (see above).",
    "WDPA / Protected Planet: no downloadable Kosovo extract was found, so OpenStreetMap protected areas are used.",
    "Business register: ASK publishes new registrations by municipality, but the stock of businesses only by region. Not used.",
    "Municipal budgets, the official heritage list (Ministry of Culture) and the official university list: not verified, not used.",
    "23 small generating units (about 82 MW net) could not be located and are listed only.",
    "83 of 1,470 settlements (about 50,000 people) could not be matched to an OpenStreetMap place.",
]


def main():
    write_json(OUT / "sources.json", {"sources": SOURCES, "estimated": ESTIMATED, "missing": MISSING})
    lines = ["# Sources", "", "Generated by `pipeline/s14_sources.py`, which also feeds the in-app \"?\" panel. "
             "How each number is derived: [docs/METHODS.md](docs/METHODS.md). Lens summary: [docs/lens_summary.md](docs/lens_summary.md).", "",
             "| Dataset | Publisher | Year | Licence | Used for |", "|---|---|---|---|---|"]
    for s in SOURCES:
        lines.append(f"| [{s['name']}]({s['url']}) | {s['publisher']} | {s['year']} | {s['licence']} | {s['used']} |")
    lines += ["", "## Estimated", ""] + [f"- {x}" for x in ESTIMATED]
    lines += ["", "## Missing or not used", ""] + [f"- {x}" for x in MISSING]
    lines += ["", "## Licence consequences", "",
              "- Data derived from OpenStreetMap (`public/data/*.json`) is © OpenStreetMap contributors, ODbL 1.0.",
              "- The GEM seismic layer is CC BY-NC-SA 4.0, so the published site must stay non-commercial or drop the earthquake lens.", ""]
    (ROOT / "SOURCES.md").write_text("\n".join(lines))
    log("sources", f"{len(SOURCES)} sources written to sources.json and SOURCES.md")


if __name__ == "__main__":
    main()
