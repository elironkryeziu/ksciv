"""Step 1: download raw source files into /raw (skips files that already exist).

Every source here is listed in SOURCES.md with its licence and year.
"""
import shutil
import zipfile
import requests
from common import RAW, log

GB = "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/XKX"

FILES = {
    # Boundaries: geoBoundaries gbOpen (OSM-derived, CC BY-SA 2.0)
    "geoboundaries/XKX-ADM0.geojson": f"{GB}/ADM0/geoBoundaries-XKX-ADM0.geojson",
    "geoboundaries/XKX-ADM2.geojson": f"{GB}/ADM2/geoBoundaries-XKX-ADM2.geojson",
    # OpenStreetMap extract (ODbL)
    "osm/kosovo-latest.osm.pbf": "https://download.geofabrik.de/europe/kosovo-latest.osm.pbf",
}
# Harmonised DMSP/VIIRS night lights 2024 (Li et al., figshare 9828827 v10, CC BY 4.0)
FILES["nightlights/Harmonized_DN_NTL_2024_simVIIRS.tif"] = "https://ndownloader.figshare.com/files/57065306"
# JRC CEMS-GloFAS river flood hazard v2.1.2, 100-year depth, tile ID134_N50_E20 (40-50N, 20-30E).
# The JRC server (jeodpp.jrc.ec.europa.eu) returned "500 Proxy Error" on 2026-12-01, so the identical file
# is taken from the Source Cooperative mirror nlebovits/jrc-glofas (listed in its all_urls.txt).
FILES["flood/ID134_N50_E20_RP100_depth.tif"] = \
    "https://data.source.coop/nlebovits/jrc-glofas/depth-rp100/ID134_N50_E20/ID134_N50_E20_RP100_depth.tif"
# GEM Global Seismic Hazard Map v2023.1, PGA 475-yr on rock (zenodo 8409647, CC BY-NC-SA 4.0)
FILES["seismic/GEM-GSHM_PGA-475y-rock_v2023.zip"] = \
    "https://zenodo.org/records/8409647/files/GEM-GSHM_PGA-475y-rock_v2023.zip?download=1"
# Copernicus DEM GLO-30 (1 deg tiles)
for lat in (41, 42, 43):
    for lon in ("020", "021"):
        n = f"Copernicus_DSM_COG_10_N{lat}_00_E{lon}_00_DEM"
        FILES[f"dem/{n}.tif"] = f"https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif"
# ESA WorldCover 2021 v200 (3 deg tiles)
for t in ("N39E018", "N39E021", "N42E018", "N42E021"):
    n = f"ESA_WorldCover_10m_2021_v200_{t}_Map.tif"
    FILES[f"worldcover/{n}"] = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{n}"


def fetch(rel: str, url: str) -> None:
    dest = RAW / rel
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    log("download", f"{rel} <- {url}")
    tmp = dest.with_suffix(dest.suffix + ".part")
    with requests.get(url, stream=True, timeout=300) as r:
        r.raise_for_status()
        with open(tmp, "wb") as f:
            shutil.copyfileobj(r.raw, f, length=1 << 20)
    tmp.rename(dest)
    if dest.suffix == ".zip":
        with zipfile.ZipFile(dest) as z:
            z.extractall(dest.parent)


def main() -> None:
    for rel, url in FILES.items():
        fetch(rel, url)
    log("download", f"{len(FILES)} files present")


if __name__ == "__main__":
    main()
