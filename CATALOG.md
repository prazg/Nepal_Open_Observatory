# Nepal Open Data, APIs, Tools & Scientific Benchmarks Catalog (`CATALOG.md`)

This Markdown catalog mirrors the machine-readable JSON registry at [`data/catalog/datasets_tools.json`](./data/catalog/datasets_tools.json) and powers the interactive searchable hub at `#catalog/datasets`.

- **Total Verified Entries:** 58 across 6 domains
- **License of Catalog Metadata:** `CC-BY-4.0` (upstream dataset licenses vary — see License column)
- **CORS Legend:** `Yes` = callable directly from browser `fetch()` on static GitHub Pages · `No/CI-Only` = sync via GitHub Actions/Python · `N/A` = library, publication, or portal

---

## 1. Geospatial & Admin (15 Entries)

| Resource | Format | License | Auth | CORS | Endpoint / URL | Key Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **HDX OCHA COD-AB Nepal (`cod-ab-npl`)** | Shapefile / GeoJSON / GPKG | CC BY-IGO 3.0 | None | No/CI-Only | `https://data.humdata.org/dataset/cod-ab-npl` | ADM3 has 753 local levels + 22 protected/special areas (775 total); UN boundary differs from GoN 2020 western alignment. |
| **Open Knowledge Nepal LocalBoundaries** | GeoJSON / TopoJSON | CC BY 4.0 | None | Yes | `https://github.com/openknowledgenp/localboundaries` | Harmonize municipal spellings via P-codes when joining NSO Census 2021 tables. |
| **YoungInnovations `nepal-locallevel-map`** | GeoJSON / JS | MIT | None | N/A | `https://github.com/younginnovations/nepal-locallevel-map` | Simplified web geometry; not intended for cadastral area calculation. |
| **ICIMOD Regional Database System (RDS)** | GeoTIFF / Shapefile / CSV | CC BY 4.0 / Open | Registration | No/CI-Only | `https://rds.icimod.org/` | Bulk glacier, GLOF, and land-cover downloads require free account registration. |
| **HydroSHEDS & HydroBASINS** | Shapefile / GPKG / GeoTIFF | Academic / CC BY 4.0 | None | No/CI-Only | `https://www.hydrosheds.org/` | 3-arc-sec SRTM base can shift narrow Himalayan gorge headwaters. |
| **AWS Mapzen Terrarium 3D DEM Tiles** | RGB PNG Tiles | Open (multi-source) | None | Yes | `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png` | Vertical datum offsets can reach 5–15 m on steep ridges. |
| **Copernicus DEM GLO-30** | Cloud-Optimized GeoTIFF | Copernicus Open | None | Yes | `https://copernicus-dem-30m.s3.amazonaws.com/` | DSM includes forest canopy/buildings; sample via COG range requests or CI. |
| **Geofabrik OSM Nepal Extracts** | OSM PBF / Shapefile | ODbL 1.0 | None | No/CI-Only | `https://download.geofabrik.de/asia/nepal.html` | Rural road passability changes rapidly during monsoon; ODbL share-alike applies. |
| **Protomaps PMTiles** | `.pmtiles` Archive | BSD-3 / ODbL | None | Yes | `https://protomaps.com/` | Keep national files below GitHub's 100 MB limit or host on object storage. |
| **OpenFreeMap** | Vector Tiles (Style JSON) | MIT / ODbL | None | Yes | `https://tiles.openfreemap.org/styles/liberty` | Requires internet; check Devanagari shaping when paired with WebGL renderers. |
| **MapLibre GL JS** | JS WebGL Library | BSD-3-Clause | None | N/A | `https://maplibre.org/` | **HarfBuzz Caveat:** Lacks native Indic/Devanagari conjunct shaping in WebGL labels. |
| **Leaflet** | JS Library | BSD-2-Clause | None | N/A | `https://leafletjs.com/` | Raster tiles consume more mobile bandwidth than vector SVG on rural 2G/3G. |
| **Observable Plot** | JS SVG Chart Library | ISC | None | N/A | `https://observablehq.com/plot/` | External CDN dependency avoided offline by `js/core/charts.js`. |
| **FlatGeobuf** | Binary Spatial (`.fgb`) | ISC | None | Yes | `https://flatgeobuf.org/` | Requires HTTP Range support and lightweight JS decoder. |
| **DuckDB-Wasm** | WebAssembly SQL Engine | MIT | None | N/A | `https://duckdb.org/docs/api/wasm/overview` | Large (~30+ MB) WASM download; best suited to desktop analytical sessions. |

---

## 2. Agriculture & Markets (11 Entries)

| Resource | Format | License | Auth | CORS | Endpoint / URL | Key Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **OpenDataNepal Kalimati Tarkari Dataset** | CSV / CKAN JSON | Public Data | None | No/CI-Only | `https://opendatanepal.com/dataset/kalimati-tarkari-dataset` | No official KFVMDB REST API; verify commodity names and Kg/Dozen units. |
| **`ErKiran/kalimati`** | CSV / JSON / Python | Open Source | None | No/CI-Only | `https://github.com/ErKiran/kalimati` | HTML table scrapers break when upstream site markup shifts. |
| **`adityathebe/kalimati-rate`** | JSON / CSV / CLI | Open Source | None | No/CI-Only | `https://github.com/adityathebe/kalimati-rate` | Dependent on upstream KFVMDB daily web publication. |
| **NARC (Nepal Agricultural Research Council)** | PDF / HTML Bulletins | GoN Public Info | None | N/A | `https://narc.gov.np/` | Variety and agronomy packages published primarily as PDFs. |
| **MoALD SINA** | PDF / Excel Yearbook | GoN Public Data | None | N/A | `https://moald.gov.np/` | Reported by Nepali Fiscal Year (Shrawan–Ashadh BS). |
| **SQCC ESIS** | Web Registry / PDF | GoN Public Registry | None | N/A | `https://sqcc.gov.np/` | No public CORS API; check notified vs. denotified cultivar status. |
| **NAGRC Genebank on Genesys (`NPL069`)** | MCPD / CSV Metadata | ITPGRFA / Open | None | No/CI-Only | `https://www.genesys-pgr.org/wiews/NPL069` | Ex-situ passport coordinates may be district centroids. |
| **LI-BIRD** | Reports / Seed Catalogues | Open Access | None | N/A | `https://libird.org/` | Open research briefs and community registers rather than live APIs. |
| **CSBAN** | Directory / Reports | Community Reference | None | N/A | `https://csbnepal.org/` | Respect community Prior Informed Consent (PIC) for germplasm exchange. |
| **PQPMC / NPPO Nepal** | Gazette PDFs / Alerts | GoN Regulatory Data | None | N/A | `https://npponepal.gov.np/` | Cross-check latest Nepal Gazette pesticide bans before field advisory use. |
| **NSO Census 2021 & Agriculture Census 2021/22** | CSV / Excel / Portal | GoN Open Data | None | No/CI-Only | `https://data.nsonepal.gov.np/` | Harmonize local-level names against OCHA/Survey Dept. P-codes. |

---

## 3. Monsoon, Weather & Hazards (9 Entries)

| Resource | Format | License | Auth | CORS | Endpoint / URL | Key Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **DHM (`dhm.gov.np` / `hydrology.gov.np`)** | Telemetry Portal | GoN Public Hazard | None | No/CI-Only | `https://hydrology.gov.np/` | Missing consistent browser CORS headers; historical station archives gated. |
| **BIPAD Portal API v1 (NDRRMA)** | JSON REST API | GoN Open Disaster | None | Yes | `https://bipadportal.gov.np/api/v1/` | Use `/river-stations/` and `/rain-stations/` for current gauges; `/river/` and `/rain/` start in 2020. Incident counts lag local verification. |
| **Open-Meteo Suite (Forecast/ERA5/GloFAS/Elevation/AQI)** | JSON REST API | CC BY 4.0 | None | Yes | `https://api.open-meteo.com/v1/forecast` | Coarse ERA5 grids **overestimate rainfall** in rain-shadow Jomsom/Mustang. |
| **CHIRPS v3.0 Gridded Rainfall** | GeoTIFF / NetCDF (0.05°) | Public Domain | None | No/CI-Only | `https://data.chc.ucsb.edu/products/CHIRPS/v3.0/` | Can underestimate extreme localized Himalayan cloudbursts (>150 mm/day). |
| **NASA POWER Agroclimatology API** | JSON / CSV / NetCDF | Public Domain | None | Yes | `https://power.larc.nasa.gov/api/temporal/daily/point` | Coarse 0.5°×0.625° MERRA-2 grid requires lapse-rate elevation correction. |
| **NASA FIRMS South Asia 24h CSV & Area API** | CSV / GeoJSON / WMS | Public Domain | None | No/CI-Only | `https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_South_Asia_24h.csv` | 24h CSV is keyless (Area API needs free MAP_KEY); clouds mask small fires. |
| **OpenAQ v3 (`countries_id=145`)** | JSON REST API | CC BY 4.0 / Source | Free API Key | Yes | `https://api.openaq.org/v3/locations?countries_id=145` | Requires `X-API-Key`; sync via CI secrets or use Open-Meteo CAMS AQI in browser. |
| **NASA COOLR Landslide Catalog FeatureServer** | GeoJSON / ArcGIS REST | Public Domain | None | Yes | `https://maps.nccs.nasa.gov/server/rest/services/global_landslide_catalog/glc_viewer_service/FeatureServer/0/query?where=country_name%3D%27Nepal%27&f=geojson` | Media-biased toward major highways and populated valleys. |
| **ICIMOD SERVIR-HKH & HI-WISE** | WMS / Reports / GeoTIFF | CC BY 4.0 / Open | None | No/CI-Only | `https://servir.icimod.org/` | Verify service terms before hotlinking external tile endpoints. |

---

## 4. Biodiversity & Bioacoustics (10 Entries)

| Resource | Format | License | Auth | CORS | Endpoint / URL | Key Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **GBIF API v1 (`country=NP`)** | JSON REST / DwC-A | Per-record CC | None | Yes | `https://api.gbif.org/v1/occurrence/search?country=NP&hasCoordinate=true` | Use 6 Papilionoidea keys (`9417,7017,5481,5473,6953,1933999`) to exclude moths. |
| **iNaturalist API v1 (`place_id=7335`)** | JSON REST API | Per-obs CC | None | Yes | `https://api.inaturalist.org/v1/observations?place_id=7335&quality_grade=research` | Respect ~60 req/min rate limit; threatened species coordinates obscured. |
| **eBird API v2 (`NP`)** | JSON REST / EBD | eBird ToU | Free API Key | No/CI-Only | `https://api.ebird.org/v2/data/obs/NP/recent` | Requires `X-eBirdApiToken`; never expose token in client-side JS. |
| **Xeno-canto API v3 (`cnt:Nepal`)** | JSON + Audio/Sonogram | Per-track CC | Free API Key | No/CI-Only | `https://xeno-canto.org/api/3/recordings?query=cnt:Nepal` | v3 requires free key; many tracks are NC/ND—do not re-bundle blindly. |
| **BirdLife DataZone — Nepal IBAs** | Web Portal / Factsheets | BirdLife Terms | Registration | N/A | `https://datazone.birdlife.org/country/nepal` | Spatial IBA shapefiles require submitting a data request. |
| **Bird Conservation Nepal (BCN)** | Red Data Book / PDFs | Open Reference | None | N/A | `https://www.birdlifenepal.org/` | National Red List status differs from global IUCN status. |
| **Butterfly Watchers Nepal (BWN)** | Citizen-Science Network | Contributor-owned | None | N/A | `https://www.facebook.com/groups/butterflywatchersnepal/` | Require verification & explicit CC-BY-4.0 consent before ingesting photos. |
| **Butterfly Explorers Nepal Reference** | Field Checklists | Open Reference | None | N/A | `https://www.gbif.org/country/NP/summary` | Harmonize legacy synonyms against van der Poel & Smetacek (2022). |
| **NTNC** | Conservation Reports | Public Reports | None | N/A | `https://ntnc.org.np/` | Sensitive megafauna GPS coordinates intentionally withheld. |
| **DNPWC** | Protected Area Reports | GoN Public Data | None | N/A | `https://dnpwc.gov.np/` | Park census figures published as periodic PDF reports. |

---

## 5. Calendar & Civic-Tech Tools (6 Entries)

| Resource | Format | License | Auth | CORS | Endpoint / URL | Key Caveat |
| --- | --- | --- | --- | --- | --- | --- |
| **`nepali-date-converter`** | JS / TS NPM Package | MIT | None | N/A | `https://github.com/sushantbajracharya/nepali-date-converter` | Years 2083+ BS are astronomical projections subject to ±1 day revision. |
| **`nepali-date-library`** | JavaScript Library | MIT | None | N/A | `https://github.com/opensource-nepal/nepali-date-library` | Always anchor date math in NPT (UTC+05:45) to avoid off-by-one shifts. |
| **`nepali-datetime` (Python)** | Python Package | Apache-2.0 | None | N/A | `https://github.com/dxillar/nepali-datetime` | Verify BS lookup coverage beyond 2082 BS before statutory use. |
| **`py-nepali` (Python)** | Python Package | MIT | None | N/A | `https://github.com/opensource-nepal/py-nepali` | Recommended for local notebooks; CI scripts stay zero-pip stdlib. |
| **OpenDataNepal Catalogue** | Web catalogue | Per-dataset CC | None | No/CI-Only | `https://opendatanepal.com/` | Its CKAN API returned 404 in December 2026; use the website. |
| **NepalMap (`nepalmap_app`)** | Open-Source Web App | MIT | None | N/A | `https://github.com/CodeforNepal/nepalmap_app` | Distinguish 2011 vs. 2021 census vintages across federal units. |

---

## 6. Scientific Benchmarks & DOIs (7 Entries)

| Resource | Format | License | Endpoint / DOI | Key Caveat |
| --- | --- | --- | --- | --- |
| **Devkota et al. (2024) — *Scientific Reports*** | Peer-Reviewed DOI | CC BY 4.0 | `https://doi.org/10.1038/s41598-024-75584-x` | Landscape-specific pollinator baselines; validate locally across transects. |
| **Timberlake et al. (2026) — *Nature*** | Peer-Reviewed DOI | Publisher / OA | `https://doi.org/10.1038/s41586-026-10421-x` | Scientific benchmark; observatory visualizes network syntheses, not microdata. |
| **Dahal & Hasegawa (2008) — *Geomorphology*** | Power-Law Threshold | Published Formula | `I = 73.90 * D^(-0.79)` | Regional lower-bound threshold; antecedent moisture & road cuts shift local failure. |
| **ICIMOD HI-WISE (2023)** | Assessment Report | CC BY 4.0 | `https://lib.icimod.org/` | Basin-scale SSP projections carry high sub-catchment uncertainty. |
| **van der Poel & Smetacek (2022) — *Bionotes*** | Taxonomic Catalogue | Open Access | `https://bionotes.org.in/` | 692-species baseline continuously updated by new peer-reviewed records. |
| **Shrestha et al. (2012) & Ranjitkar et al. (2013)** | Phenology Studies | Academic | Himalayan *Rhododendron* & greening benchmarks | Satellite NDVI vs. ground bloom respond differently to winter drought. |
| **ICIMOD (2018) 6-Step Springshed Manual** | Field Protocol | CC BY 4.0 | `https://lib.icimod.org/` | Recharge zones often lie across ridge lines outside the outlet ward. |
