# Contributing to Prakriti Nepal · Nepal Open Observatory

Welcome! We warmly invite Nepali farmers, naturalists, citizen scientists, students, agronomists, hydrologists, linguists, cartographers, and software engineers worldwide to contribute to **Prakriti Nepal · Nepal Open Observatory**.

---

## 1. Zero-Code Citizen-Science Contributions (Recommended for Field Observers)

You do **not** need Git or programming skills to contribute scientific observations. Use one of our 6 structured GitHub Issue Forms:

- **Biodiversity Sighting** (`.github/ISSUE_TEMPLATE/biodiversity-sighting.yml`) — Birds, butterflies, mammals, pollinators, flora, or invasive species.
- **Himalayan Phenology Observation** (`.github/ISSUE_TEMPLATE/phenology-observation.yml`) — *Lali Gurans* bloom dates, *Kaphal Pakyo* cuckoo calls, crop flowering/harvest timing.
- **Springshed Discharge Log** (`.github/ISSUE_TEMPLATE/springshed-log.yml`) — Mid-hill *mul*/*dhara* L/min discharge and recharge activities.
- **Landslide & Road Corridor Report** (`.github/ISSUE_TEMPLATE/landslide-road-report.yml`) — Non-emergency scientific hazard documentation (for active emergencies call the **national disaster hotline, 1234**).
- **Multilingual Ethnobiology Record** (`.github/ISSUE_TEMPLATE/ethnobiology-name.yml`) — Verified Nepali, Maithili, Nepal Bhasa, Tamang, Gurung, Tharu, Limbu, Rai, Sherpa, or Magar species names.
- **Heirloom Seed & Landrace Record** (`.github/ISSUE_TEMPLATE/heirloom-seed-record.yml`) — Traditional landraces, elevation bands, BS calendars, and seed bank metadata.

---

## 2. Code & Dataset Pull Requests

### Engineering Standards
1. **Zero Build Step**: All frontend files MUST remain pure browser-native ES Modules (`js/app.js`, `js/core/*.js`, `js/modules/*.js`) and vanilla CSS3 (`css/style.css`). Do not introduce npm bundlers, JSX, or required external CDNs.
2. **Zero External Python Dependencies**: Core scripts under `scripts/` and tests under `tests/` MUST run cleanly on **Python 3.12 standard library only**.
3. **Bilingual & Accessible**: Pair English labels with Nepali Devanagari (`t(en, ne)`), escape all untrusted/API HTML with `escapeHtml()`, and preserve keyboard navigation and dark-mode contrast.
4. **Scientific Integrity**:
   - Cite primary sources (DOI, URL, official bulletin) in `DATA_SOURCES.md` and `data/catalog/datasets_tools.json`.
   - Clearly label **Curated Baselines** vs. **Live API Fetches** vs. **Scenario / Educational Models**.
   - Never fabricate statistics, DOIs, or GPS coordinates.
   - Generalize coordinates (~1 km / 2 decimal places) for poached or critically endangered wildlife (rhino, tiger, snow leopard, red panda, pangolin, musk deer).
   - Never commit personal API keys (`OpenAQ`, `eBird`, `Xeno-canto`, `FIRMS MAP_KEY`) to git.

### Local Verification Checklist (Required Before Opening a PR)

```bash
# 1. Verify Python syntax
python -m compileall -q scripts tests

# 2. Run the comprehensive observatory QA harness
python scripts/validate.py

# 3. Run unit tests
python -m unittest discover -s tests -v
node --test tests/core.test.mjs

# If you added or removed a script, stylesheet or data file
python scripts/build_sw.py

# If you added or changed a DOI (needs a connection)
python scripts/verify_refs.py

# 4. Smoke-test locally in browser
python -m http.server 8000
```

Every pull request automatically triggers `.github/workflows/validate-pr.yml`, which enforces:
- Exactly **77 districts** (`data/geo/districts.json`) and **753 local levels + 22 protected/special areas** (`data/geo/local_units.json`).
- Valid UTF-8 JSON across all `data/**/*.json` files.
- Every `(lat, lon)` coordinate pair strictly inside Nepal's bounding box (`26.25 <= lat <= 30.55`, `79.95 <= lon <= 88.32`).
- Required ES module `export` signatures and passing `unittest` assertions.

---

## 3. Licensing Agreement for Contributions

By submitting a pull request or citizen-science Issue Form:
- Code contributions are licensed under the **MIT License** (`LICENSE`).
- Curated dataset, linguistic, and documentation contributions are licensed under **CC-BY-4.0** (`LICENSE-DATA`), while respecting community Prior Informed Consent (PIC) and Indigenous Cultural Intellectual Property (ICIP) norms.
