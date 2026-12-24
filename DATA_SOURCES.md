# Data Sources, Provenance & Scientific Caveats (`DATA_SOURCES.md`)

Prakriti Nepal · Nepal Open Observatory commits to **radical scientific honesty**. Every number, polygon, API endpoint, and model displayed in the observatory belongs to one of four clearly labeled provenance classes:

1. **Curated Static Baselines** — Vetted, peer-reviewed or official public tables stored under `data/` and released under `CC-BY-4.0` (with primary upstream attributions preserved).
2. **Live Browser CORS APIs** — Keyless, CORS-verified open endpoints queried on demand directly from the visitor's browser (`js/core/nepalCore.js`), with graceful offline fallback.
3. **Daily CI-Synced Snapshots** — Public APIs or feeds lacking browser CORS headers (or requiring safe HTML parsing / bounding-box filtering) fetched daily by Python 3.12 stdlib scripts in `.github/workflows/sync-open-data.yml` and validated before commit.
4. **Interactive Educational / Scenario Models** — Explicit mathematical or parametric simulations (e.g., Himalayan vertical transect warming slider, Dahal & Hasegawa 2008 landslide I–D curve) clearly marked as models rather than real-time sensor measurements.

---

## Critical Engineering & Scientific Caveats (Read Before Reusing Data)

### 1. Administrative Boundaries: OCHA COD-AB 753 + 22 Split & geoBoundaries Defect
- **77 Constitutional Districts (`data/geo/districts.json`)**: Nepal transitioned from 75 to **77 districts** under the 2015 Constitution (splitting Nawalparasi into *Nawalparasi East* and *Nawalparasi West*, and Rukum into *Rukum East* and *Rukum West*).
- **Why we reject `geoBoundaries` legacy Nepal ADM2 layers**: Several global boundary aggregators (including legacy geoBoundaries releases) retain the outdated **75-district defect**, causing broken joins against Nepal's 2021 National Census and federal agricultural statistics. `scripts/validate.py` enforces **EXACTLY 77 districts** on every pull request.
- **The 753 + 22 ADM3 Split (`data/geo/local_units.json`)**: Official OCHA COD-AB (`cod-ab-npl`) and Survey Department local-level polygons contain **775 ADM3 units**, NOT 753:
  - **753 statutory municipal local levels** (`is_local_level: true`: 6 Mahanagarpalikas, 11 Upamahanagarpalikas, 276 Nagarpalikas, 460 Gaunpalikas).
  - **22 non-municipal special/protected polygons** (`is_local_level: false`: National Parks, Wildlife Reserves, Hunting Reserves, and Watershed/Development zones such as Chitawan NP, Koshi Tappu WR, Parsa WR).
  - **Rule**: Always filter `is_local_level === true` when computing municipal counts or per-palika averages.
- **GoN 2020 vs. UN/OCHA Western Tri-Junction Alignment Note**: The geometries in `data/geo/districts.json` and `data/geo/nepal_outline.json` derive from the UN OCHA COD-AB humanitarian standard (`CC BY-IGO 3.0`), harmonized with official local-unit names from the Government of Nepal National Geoportal (`local_unit_nameupdated_wgs.shp`). Users should note that the official Government of Nepal Survey Department 2020 political map depicts the western Limpiyadhura–Kalapani–Lipulekh tri-junction differently from UN/OCHA COD-AB humanitarian cartography. Prakriti Nepal uses COD-AB strictly for reproducible international P-code interoperability (`NP0101`–`NP0777`) and does not take a legal or diplomatic stance on international boundary alignments.

### 2. Bikram Sambat Calendar: How It Was Checked, and Which Years Are Provisional
- `js/core/nepalCore.js` implements pure calendar-day arithmetic anchored at `2075-01-01 BS == 2018-04-14 AD` in **Nepal Time (NPT, UTC+05:45)** to prevent off-by-one date shifts for visitors browsing from Europe or the Americas.
- **Checked against a government source.** In December 2026 the first day of all 105 months from Baisakh 2075 to Poush 2083 was compared with the BS date printed on Kalimati market's price page (`kalimatimarket.gov.np/price`). All agree. The daily price sync goes on comparing.
- **Corrected in December 2026.** The month table for **2080, 2081 and 2082** was wrong, so 215 of the 4,018 days from 2075 to 2085 converted to a date one day out. The converter's dates for those days, and any CSV exported with them, should be regenerated.
- **Provisional years.** **2084 and 2085** are projections, marked `provisional: true`, and may move by a day when the official patro is published.
- `js/core/nepalCore.js` and `scripts/nepal_common.py` each hold the table; a test fails if they differ.
- **Nepal Fiscal Year**: Begins on **1 Shrawan BS** (~mid-July) and ends on the last day of **Ashadh BS** (~mid-July), matching MoALD SINA and Nepal Government budget reporting.

### 3. MapLibre GL JS Devanagari HarfBuzz Text-Shaping Bug
- WebGL vector map renderers such as **MapLibre GL JS** do not ship native HarfBuzz complex-script shaping for Indic/Devanagari conjunct consonants (*samyuktakshar*) and pre-base *i-matras* (`ि`) inside WebGL SDF glyph layers—causing broken Nepali place names on canvas tiles.
- **Mitigation**: Prakriti Nepal's map engine (`js/core/mapEngine.js`) renders Nepal's 77 districts using **native SVG + DOM HTML tooltips/overlays**, allowing the user's browser and operating system HarfBuzz engine to shape Nepali Devanagari typography crisply while loading the entire national map in `<50 ms` (~166 KB offline).

### 4. ERA5 / Open-Meteo Orographic Bias in Trans-Himalayan Rain Shadows (Jomsom / Mustang)
- **Open-Meteo** provides keyless CORS access (`CC BY 4.0`) to NWP forecasts, ERA5 reanalysis (~9–25 km grid), GloFAS river discharge, 90 m DEM elevation, and Copernicus CAMS air quality.
- **Critical Himalayan Climate Caveat**: Because coarse reanalysis and global NWP cells straddle the Annapurna–Dhaulagiri crest, **ERA5 and gridded models systematically overestimate precipitation in trans-Himalayan rain-shadow stations** such as **Jomsom (Mustang)** and **Manang** (where actual annual rainfall is ~250–350 mm, versus 3,500–5,000+ mm just 45 km south in Lumle/Pokhara). Always validate rain-shadow water balance studies against ground gauges from **DHM (`dhm.gov.np`)**.

### 5. Kalimati (KFVMDB) Absence of an Official Versioned REST API
- The Kalimati Fruits and Vegetable Market Development Board (`kalimatimarket.gov.np`) publishes daily wholesale minimum, maximum, and average prices as public HTML tables rather than an official JSON REST API.
- `scripts/sync_kalimati.py` uses a browser `User-Agent`, handles both English and Devanagari numerals, takes the date from the page rather than the clock, and stores a day only if the page says it is for that day and lists at least 10 prices. Otherwise the existing files are left alone. Each run also collects any of the last 7 days that an earlier run missed.
- **`data/agriculture/kalimati_history.json`** holds measured average prices since Baisakh 2079: about one day a week in earlier years, every market day recently. Rebuild or extend it with `python scripts/sync_kalimati.py --backfill 2079-01 2083-08`.
- **Modelled seasonal curves were removed in December 2026.** The site used to show twelve modelled monthly prices for nine commodities. Measured prices did not support them. For big tomatoes the model had a monsoon peak 3.4 times the winter low; measured, the dearest month (Mangsir) is about 1.5 times the cheapest, and the same month varies more between years than that.
- Historical multi-year market baselines cross-reference OpenDataNepal (`kalimati-tarkari-dataset`) and open civic archives (`ErKiran/kalimati`, `adityathebe/kalimati-rate`). Watch for unit inconsistencies (`Kg` vs `Dozen`, `Piece`, or `Per Bundle`).

### 6. GBIF Butterfly Taxonomy Trap (Excluding Moths)
- Querying GBIF for `Lepidoptera` (`taxonKey=797`) mixes thousands of moth records with butterflies.
- Both `js/core/nepalCore.js` and `scripts/sync_gbif_inat.py` explicitly query the **6 Papilionoidea true butterfly family keys**:
  - `9417` — Papilionidae (Swallowtails)
  - `7017` — Nymphalidae (Brush-footed butterflies)
  - `5481` — Pieridae (Whites & Sulphurs)
  - `5473` — Lycaenidae (Blues, Coppers & Hairstreaks)
  - `6953` — Hesperiidae (Skippers)
  - `1933999` — Riodinidae (Metalmarks)
- National species counts anchor to **van der Poel & Smetacek (2022)** (*Bionotes*, 692 species baseline, expanded past 695+ with recent peer-reviewed additions).

### 7. Xeno-canto API v3 Key & Per-Recording Creative Commons Licenses
- Xeno-canto deprecated API v2; **API v3** (`https://xeno-canto.org/api/3/recordings?query=cnt:Nepal`) requires a free API key and cannot be queried anonymously from public static client-side JavaScript without exposing credentials.
- Crucially, **every Xeno-canto recording carries its own per-track Creative Commons license** (many are `CC BY-NC-SA` or `CC BY-ND`). Prakriti Nepal therefore stores structured acoustic metadata and links rather than re-bundling third-party MP3 audio files into this `CC-BY-4.0` repository.

### 8. Key-Protected APIs (OpenAQ v3, eBird v2, NASA FIRMS Area API)
- Static GitHub Pages apps cannot keep private API keys secret in client-side JS.
- **OpenAQ v3** (`countries_id=145`, requires `X-API-Key`) and **eBird API v2** (`region/NP`, requires `X-eBirdApiToken`) are documented for GitHub Actions secret-based sync or local research scripts; in-browser live modules use keyless CORS equivalents (**Open-Meteo CAMS AQI**, **GBIF v1**, **iNaturalist v1**, **BIPAD v1**, **NASA COOLR**).
- For **NASA FIRMS**, `scripts/sync_firms_bipad.py` consumes the **keyless public 24h South Asia VIIRS CSVs** for NOAA-20 and NOAA-21, avoiding the need for a `MAP_KEY`. The Suomi-NPP file it used at first held only a header line whenever it was checked in December 2026. Detections are clipped to Nepal's **outline polygon**: the rectangle around Nepal also holds parts of India and Tibet, and on 24 December 2026 it held 137 detections, of which 46 were in Nepal. The district shapes are simplified, so thin gaps between them cover about 0.27% of the country. A detection in a gap is given the nearest district, which was never more than 0.8 km away in 150,000 random points; close to a district boundary, treat the name as approximate.

### 9. River and Rain Gauges: Use the Station Endpoints
- BIPAD's `/river/` and `/rain/` are archives. Their first page is from **2020**, and it has no obvious sign of its age. Until December 2026 the daily snapshot saved those readings as current. Use **`/river-stations/`** and **`/rain-stations/`**, which hold each gauge's latest reading.
- Even there, many gauges are silent: on 24 December 2026, 163 of 284 river gauges and 288 of 668 rain gauges had reported within 24 hours. Some of the silent ones still say "ABOVE DANGER LEVEL" from the day they stopped. The site ignores BIPAD's status text, drops readings over 24 hours old, and compares each level with the gauge's own warning and danger levels.
- The rain feed has carried impossible values, one of 858,993,472 mm. Totals over 200, 400, 600, 800 and 1,000 mm in 1, 3, 6, 12 and 24 hours are treated as faults. For comparison, Nepal's 24-hour record is 624 mm (Dodhara, Kanchanpur, 8 July 2024, DHM).

### 10. iNaturalist Place IDs
- Nepal is `place_id=7335`. The site used `6681`, which is **India**, until December 2026, so its "Nepal" totals and sightings were Indian. The sync now rejects a result if most of its records fall outside Nepal's outline.

### 11. When a Source Fails
- Each snapshot records, for every section, when its data was last fetched successfully (`metadata.sections`). A failed source keeps its last good data and its true age; it is never replaced with an empty list. The *How fresh is the data?* table on the site shows this, and the daily workflow fails visibly if any source is more than 3 days old.

### 12. Wildlife Anti-Poaching Privacy & Emergency Hazard Disclaimer
- **Threatened Wildlife**: Coordinates for poached or critically endangered fauna (Greater One-Horned Rhinoceros, Bengal Tiger, Snow Leopard, Red Panda, Pangolin, Musk Deer) must never be published at exact nest/den GPS resolution; iNaturalist automatically obscures threatened taxa (~0.2° grid), our citizen-science Issue Form instructs contributors to generalize sensitive locations, and the BioBlitz form rounds coordinates to about 1 km for these species before opening a public issue.
- **Hazard Non-Emergency Notice**: Landslide thresholds (`I = 73.90 * D^-0.79`, Dahal & Hasegawa 2008), NASA COOLR records, and BIPAD feeds are **open-science and DRR educational tools**, not a life-safety warning dispatch system. Always rely on official **DHM (`hydrology.gov.np`)** warnings and call the **national disaster hotline 1234** (it replaced 1149 in July 2026) during active emergencies.

---

## Primary Data Source Matrix

| Domain | Source | Access Mode | Auth | Browser CORS | License |
| --- | --- | --- | --- | --- | --- |
| Geospatial | HDX OCHA COD-AB (`cod-ab-npl`) + GoN National Geoportal | Static GeoJSON (`data/geo/`) | None | No/CI-Only | CC BY-IGO 3.0 |
| Geospatial | Open Knowledge Nepal `localboundaries` | Direct / Static | None | Yes | CC BY 4.0 |
| Geospatial | AWS Mapzen Terrarium DEM & Copernicus GLO-30 | Tile / COG | None | Yes | Open / Copernicus |
| Geospatial | ICIMOD RDS & HydroSHEDS / HydroBASINS | Curated Reference | Reg. / None | No/CI-Only | CC BY 4.0 / Academic |
| Agriculture | NARC, SQCC ESIS, MoALD SINA, PQPMC / NPPO Nepal | Curated Baselines | None | N/A | GoN Public Data |
| Agriculture | NAGRC Genesys (`NPL069`), LI-BIRD, CSBAN | Curated Baselines | None | No/CI-Only | ITPGRFA / Open |
| Agriculture | KFVMDB Kalimati daily price page | Daily CI + measured history | None | No/CI-Only | Public Data |
| Agriculture | NSO National Census 2021 & Agriculture Census 2021/22 | Curated Baselines | None | No/CI-Only | GoN Open Data |
| Monsoon & Hazards | Open-Meteo (Forecast, ERA5, GloFAS, Elevation, CAMS AQI) | Live Browser + Daily CI | None | Yes | CC BY 4.0 |
| Monsoon & Hazards | NDRRMA BIPAD Portal API v1 (`/incident/`, `/river-stations/`, `/rain-stations/`) | Live Browser + Daily CI | None | Yes | GoN Open Data |
| Monsoon & Hazards | NASA COOLR Landslide ArcGIS FeatureServer | Live Browser GeoJSON | None | Yes | Public Domain |
| Monsoon & Hazards | NASA FIRMS South Asia 24h VIIRS CSVs (NOAA-20, NOAA-21) | Daily CI Sync | None | No/CI-Only | Public Domain |
| Monsoon & Hazards | DHM (`dhm.gov.np`, `hydrology.gov.np`) & CHIRPS v3.0 | Curated + Reference | None | No/CI-Only | GoN / Public Domain |
| Monsoon & Hazards | NASA POWER & OpenAQ v3 (`countries_id=145`) | Live / Keyed CI | None / Free Key | Yes | Public Domain / CC BY 4.0 |
| Biodiversity | GBIF API v1 (`country=NP`, Aves `212`, 6 butterfly families) | Live Browser + Daily CI | None | Yes | Per-record CC0/CC BY |
| Biodiversity | iNaturalist API v1 (`place_id=7335`, `taxon_id=3/47224`) | Live Browser + Daily CI | None | Yes | Per-record CC |
| Biodiversity | eBird API v2 (`NP`) & Xeno-canto API v3 (`cnt:Nepal`) | Reference / Keyed CI | Free Key | No/CI-Only | eBird ToU / Per-track CC |
| Biodiversity | BirdLife DataZone, BCN, BWN, NTNC, DNPWC | Curated Baselines | Reg. / None | N/A | Reference / GoN |

---

## Core Peer-Reviewed Scientific Benchmarks

- **Dahal, R. K., & Hasegawa, S. (2008).** Representative rainfall thresholds for landslides in the Nepal Himalaya. *Geomorphology*, 100(3–4), 429–443. (`I = 73.90 * D^-0.79`)
- **Devkota, K., et al. (2024).** *Scientific Reports*. DOI: `10.1038/s41598-024-75584-x`
- **Timberlake, T. P., et al. (2026).** *Nature*. DOI: `10.1038/s41586-026-10421-x`
- **van der Poel, P., & Smetacek, P. (2022).** An Annotated Catalogue of the Butterflies of Nepal. *Bionotes* (692-species national baseline).
- **ICIMOD (2023).** *Water, Ice, Society, and Ecosystems in the Hindu Kush Himalaya (HI-WISE)*.
- **ICIMOD (2018).** *Protocol for Reviving Springs in the Hindu Kush Himalayas: A Practitioner's Manual* (6-Step Springshed Methodology).
- **Shrestha, U. B., Gautam, S., & Bawa, K. S. (2012)** & **Ranjitkar, S., et al. (2013).** Himalayan warming, growing-season change and *Rhododendron* flowering. DOIs: `10.1371/journal.pone.0036741`, `10.1007/s00484-012-0548-4`
