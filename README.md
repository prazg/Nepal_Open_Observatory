# Prakriti Nepal · Nepal Open Observatory (नेपाल खुला वेधशाला)

> **60 m to 8,848.86 m · Zero-Backend Open-Science Observatory for Nepal's Agriculture, Monsoon, Biodiversity, Hazards & Himalayan Commons.**

Prakriti Nepal (**प्रकृति नेपाल**) is a flagship, zero-build, offline-first GitHub Pages open-science platform uniting Nepal's elevation-aware Bikram Sambat agricultural calendars, Kalimati market analytics, monsoon hydrology & landslide thresholds, 695+ butterflies, 892 birds, Himalayan vertical transect warming simulator, springshed revival protocols, pollinator networks, and 7-language ethnobiology in a single transparent repository.

Built for **Researchers**, **Students & Educators**, **Farmers & Extension Officers**, **Naturalists & Birders**, and **Policymakers & DRR Planners** — in both **English** and **नेपाली (Devanagari)**.

---

## Key Architectural Highlights

| Design Principle | Implementation |
| --- | --- |
| **Zero Build Step** | Pure browser-native ES Modules (`index.html`, `css/style.css`, `js/app.js`, `js/core/*.js`, `js/modules/*.js`). Zero webpack, zero React/JSX, zero CDN lock-in. |
| **Offline-First Rural PWA** | `manifest.webmanifest` + `sw.js` Service Worker precache the app shell, 166 KB 77-district SVG geometry, and curated baseline datasets for 2G/3G or offline field work. |
| **Flawless Devanagari Cartography** | Native SVG 77-district vector map (`js/core/mapEngine.js`) + HTML overlays harness OS/browser HarfBuzz text shaping—completely avoiding WebGL/MapLibre GL JS Devanagari conjunct rendering defects. |
| **Verified Federal Boundaries** | 7 Provinces, **77 Districts**, and **753 statutory local levels + 22 protected/special areas (775 ADM3 units)** harmonized from OCHA COD-AB and the Survey Department of Nepal (`data/geo/`). |
| **NPT Bikram Sambat Engine** | Zero-dependency `adToBs` / `bsToAd` converter anchored to Nepal Panchanga (2075–2085 BS) in pure Nepal Time (**UTC+05:45**) with Nepal Fiscal Year (Shrawan–Ashadh) support. |
| **Zero-Pip Python 3.12 Pipelines** | Daily GitHub Actions ingestion (`scripts/sync_*.py`), QA validation (`scripts/validate.py`), and `unittest` suite (`tests/test_observatory.py`) run strictly on Python 3.12 stdlib. |
| **Honest Scientific Provenance** | Every chart and card explicitly distinguishes **Curated Baselines**, **Live CORS API Fetches**, **Daily CI Snapshots**, and **Interactive Warming / Scenario Models**. |

---

## Interactive Platform Map (6 Hubs · 19+ Open-Science Tools)

### 1. Overview & Himalayan Transect (`#overview`)
1. **National Open Observatory Dashboard & 77-District Interactive Atlas** — Choropleth exploration across 7 provinces, 77 districts, and 753+22 ADM3 units with 5-audience lens switcher and bilingual EN/नेपाली toggle.
2. **Himalayan Vertical Transect & Warming Simulator (60 m – 8,848.86 m)** — Interactive elevation profile from Kechana Kalan (Terai) to Sagarmatha (High Himal) modeling lapse-rate shifts, bioclimatic zones, snowline retreat, and species upslope displacement.

### 2. Agriculture & Markets (`#agriculture`)
3. **Elevation-Aware Bikram Sambat Crop Calendar & NARC Varieties Explorer** — Sowing/transplanting/harvest schedules across Terai, Mid-Hills, and High-Hills with SQCC/NARC released varieties and Nepal Fiscal Year windows.
4. **Kalimati Tarkari Wholesale Market Analytics** — Seasonal price trends, volatility diagnostics, and KFVMDB daily wholesale schema integration.
5. **Integrated Pest Management (IPM) & PQPMC Banned Pesticides Registry** — Quarantine pest diagnostics (e.g., Fall Armyworm, *Tuta absoluta*) and Nepal's officially banned hazardous pesticides reference.
6. **Heirloom Seeds, NAGRC Genebank (`NPL069`) & Community Seed Banks** — Indigenous Nepali landraces (Jumli Marshi, Anadi, Chino, Kaguno, mountain beans) linked to NAGRC Khumaltar, LI-BIRD, and CSBAN.

### 3. Monsoon, Weather & Hazards (`#monsoon`)
7. **Monsoon Onset, Live Open-Meteo 7-Day Forecast & River Hydrology Watch** — Live keyless browser queries to Open-Meteo Forecast/GloFAS Flood + NDRRMA BIPAD river watch gauges.
8. **Landslide I–D Threshold & Highway Corridor Hazard Explorer** — Interactive Dahal & Hasegawa (2008) Nepal rainfall threshold ($I = 73.90 \cdot D^{-0.79}$, ~6.00 mm/h or ~144.0 mm over 24 h), live NASA COOLR GeoJSON, and critical monsoon highway corridors.
9. **Pre-Monsoon Forest Fire & Air Quality Monitor** — NASA FIRMS VIIRS 375m Nepal hotspot feeds alongside live keyless Open-Meteo CAMS AQI (PM2.5, PM10, US AQI) and OpenAQ v3 guidance.
10. **Microclimate Rain-Shadow & Cryosphere / GLOF Explorer** — Orographic precipitation gradients (Pokhara vs. Jomsom rain shadow) and ICIMOD HI-WISE glacial lake hazard synthesis.

### 4. Butterflies, Birds & Wildlife (`#biodiversity`)
11. **Nepal Butterflies Atlas (695+ Species)** — Built on the van der Poel & Smetacek (2022) 692-species baseline and live GBIF queries strictly filtered to the **6 Papilionoidea family keys** (`9417, 7017, 5481, 5473, 6953, 1933999`) to exclude moths.
12. **Nepal Birds & Priority Important Bird Areas (IBAs)** — 892-species national context, endemic Spiny Babbler (*Turdoides nipalensis*), priority IBAs (Koshi Tappu, Phulchowki, Chitwan, etc.), and live GBIF (`taxonKey=212`) + iNaturalist (`place_id=6681`) streams.
13. **Terai Arc Landscape (TAL) Wildlife Corridors & Protected Areas** — Nepal's 20 protected areas (~23.39% land coverage) and transboundary wildlife connectivity bottlenecks.
14. **Citizen-Science BioBlitz Checklist & Sighting Logger** — Printable/exportable district field checklists and direct zero-backend GitHub Issue sighting submission.

### 5. Cross-Disciplinary Himalayan Observatory (`#observatory`)
15. **Himalayan Phenology Tracker** — Elevation-linked flowering and migration timelines (*Rhododendron arboreum* / Lali Gurans, Indian Cuckoo / Kaphal Pakyo) grounded in Shrestha et al. (2012) & Ranjitkar et al. (2013).
16. **Mid-Hill Springshed Revival Explorer** — Dip-slope hydrogeology and seasonal spring (*mul*/*dhara*) discharge diagnostics following the ICIMOD (2018) 6-Step Springshed Protocol.
17. **Pollinator–Mountain Crop Bipartite Network** — Interactive ecological web connecting Himalayan pollinators (*Apis laboriosa*, *Apis cerana*, bumblebees, hoverflies) to micronutrient-rich mountain crops (Devkota et al., 2024; Timberlake et al., 2026).
18. **Invasive Alien Species Watch, Bioacoustic Soundscapes & 7-Language Ethnobiology Rosetta Stone** — Tracking *Ageratina adenophora*, *Mikania micrantha*, and *Lantana camara*, Xeno-canto bioacoustic profiles, and multilingual indigenous species terminology across Nepali, Tharu, Maithili, Newari (Nepal Bhasa), Tamang, Gurung, and Sherpa.

### 6. Open Data, APIs, Pipelines & Citizen Science (`#catalog`)
19. **Open Data Catalog, Live BS↔AD (NPT) Converter & Citizen-Science Hub** — Searchable registry of **58 verified Nepal datasets, APIs, tools & DOIs** with CORS/Auth filters, live Bikram Sambat ↔ Gregorian converter, Python pipeline telemetry, 6 structured GitHub Issue Forms, and 1-click BibTeX/APA citation export.

---

## Quickstart (Local Development & Verification)

No `npm install`, bundler, or database is required. You only need **Python 3.12+**:

```bash
# 1. Clone the repository
git clone https://github.com/prazg/Nepal_Open_Observatory.git
cd Nepal_Open_Observatory

# 2. Launch a local static server (required for ES Modules & fetch())
python -m http.server 8000
# Open http://localhost:8000 in your browser

# 3. Run the comprehensive QA validator (77 districts, 753+22 ADM3, Nepal bbox, ES exports)
python scripts/validate.py

# 4. Run the stdlib unit test suite
python -m unittest discover -s tests -v

# 5. Inspect any data-sync pipeline safely in dry-run mode
python scripts/sync_open_meteo.py --dry-run
python scripts/sync_gbif_inat.py --dry-run
python scripts/sync_firms_bipad.py --dry-run
python scripts/sync_kalimati.py --dry-run
```

---

## 1-Click GitHub Pages Deployment

Live GitHub Pages site: **https://prazg.github.io/Nepal_Open_Observatory/**

1. Fork or push this repository to GitHub (default branch `main`).
2. Go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push to `main` or manually trigger **Actions → Deploy Prakriti Nepal to GitHub Pages → Run workflow**.
4. Optionally enable **Actions → Sync Nepal Open Data Snapshots** (scheduled daily at `01:00 UTC` / `~06:45 NPT`) to refresh live weather, biodiversity, fire/hazard, and Kalimati price snapshots automatically after passing `scripts/validate.py`.

---

## Repository Structure

```text
.
├── index.html                        # Zero-build entry shell & semantic landmarks
├── manifest.webmanifest              # Offline-first PWA manifest
├── sw.js                             # Cache-first static / network-first API Service Worker
├── css/style.css                     # Editorial Himalayan Cartography CSS3 (Light/Dark + Devanagari)
├── js/
│   ├── app.js                        # Hash router, 5-audience lens & bilingual chrome
│   ├── core/
│   │   ├── nepalCore.js              # BS<->AD (NPT), i18n, CSV/JSON export, CORS API clients
│   │   ├── mapEngine.js              # 77-district interactive SVG vector map engine
│   │   └── charts.js                 # Zero-dependency SVG charts & Dahal-Hasegawa I-D plot
│   └── modules/                      # 6 domain hub ES modules (transect, agriculture, monsoon,
│                                     # biodiversity, observatory, catalog)
├── data/
│   ├── geo/                          # 77 districts, 753+22 local units, Nepal outline GeoJSON
│   ├── agriculture/                  # Crop calendars, Kalimati markets, pest IPM, heirloom seeds
│   ├── monsoon/                      # Monsoon hydrology, landslides, fire/AQI, cryosphere
│   ├── biodiversity/                 # Butterflies, birds & IBAs, TAL wildlife corridors
│   ├── observatory/                  # Transects, phenology, springsheds, pollinators, invasives,
│   │                                 # soundscapes, 7-language ethnobiology
│   └── catalog/datasets_tools.json   # 58 verified Nepal open datasets, APIs, libraries & DOIs
├── scripts/                          # Python 3.12 stdlib ingestion scripts & validate.py QA harness
├── tests/test_observatory.py         # Python stdlib unittest suite
├── .github/
│   ├── workflows/                    # deploy-pages.yml, sync-open-data.yml, validate-pr.yml
│   └── ISSUE_TEMPLATE/               # 6 structured zero-backend citizen-science Issue Forms
├── DATA_SOURCES.md                   # Honest provenance, API caveats & boundary audit
├── CATALOG.md                        # Markdown mirror of the 58-item Open Data Catalog
├── CONTRIBUTING.md                   # Contributor & scientific PR guidelines
├── CITATION.cff & .zenodo.json       # Software & open-dataset citation / DOI archival metadata
└── LICENSE & LICENSE-DATA            # MIT (code) + CC-BY-4.0 (curated datasets)
```

---

## Licensing & Citation

- **Source Code** (`index.html`, `css/`, `js/`, `scripts/`, `tests/`, `.github/`): Licensed under the **MIT License** — see [`LICENSE`](./LICENSE).
- **Curated Datasets & Documentation** (`data/`, `*.md`): Licensed under **CC-BY-4.0** — see [`LICENSE-DATA`](./LICENSE-DATA) and [`DATA_SOURCES.md`](./DATA_SOURCES.md) for upstream attributions (OCHA COD-AB CC BY-IGO 3.0, Open-Meteo CC BY 4.0, NASA Public Domain, GBIF/iNaturalist/Xeno-canto per-record licenses).
- **Cite this project**: See [`CITATION.cff`](./CITATION.cff) or use the 1-click BibTeX / APA copy tool inside `#catalog/contribute`.
