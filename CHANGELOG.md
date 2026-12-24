# Changelog

## Unreleased

### Corrections to published data

If you reused data from this site before this release, please check these.

- **Bikram Sambat dates.** The month table for 2080, 2081 and 2082 BS was wrong, so 215 of 4,018 days converted one day out: all of Falgun 2080, Asar, Bhadau and Chait 2081, Kartik, Mangsir and Magh 2082, and one day in each of four other months. All months to Poush 2083 now match the dates printed on a government site.
- **River gauges.** The daily snapshot saved BIPAD readings from October 2020 as current. It now uses the station endpoints, stores each reading's time, and leaves out gauges silent for 24 hours.
- **iNaturalist.** Sightings and totals labelled Nepal were India's (`place_id` 6681). Nepal is 7335.
- **Fires.** The feed in use had no rows, so the site reported no fires. It now uses NOAA-20 and NOAA-21, and counts only detections inside Nepal's border.
- **Kalimati seasonal prices.** Modelled curves were replaced with measured prices. Advice that monsoon tomatoes earn 2.5 to 3.4 times the winter price was removed, because measured prices do not support it.
- **Phenology.** The Ranjitkar et al. (2013) DOI led to an unrelated cancer paper. The growing season advanced 4.7 days over 25 years, not per decade. The "15 to 30 days earlier" calendar had no source and is now labelled a teaching scenario.
- **Pollinators.** Two papers had wrong titles and one a wrong author list. Pollination is worth 9% of agricultural revenue (Devkota et al., 2024), not "9 to 10% of AGDP". The Partap & Partap (2002) DOI led to a different report.
- **Emergency number.** The disaster hotline is now 1234. It replaced 1149 in July 2026.

### Added

- Live Watch: river and rain gauges, fires and incidents on one page, in the browser, with a saved copy offline.
- "Nepal today" on the overview.
- Daily Kalimati prices for every commodity, with history since Baisakh 2079.
- "How fresh is the data?" table. The daily workflow now fails visibly when a source is over 3 days old.
- Installable app, and a prompt when a newer version is ready.
- `scripts/verify_refs.py`, JavaScript tests, and checks on what snapshots contain.
- Maps can be moved by touch and by keyboard.

### Fixed

- A fire in a thin gap between two simplified district shapes had no district. It now gets the nearest one. The gaps cover about 0.27% of Nepal.
- The site was never redeployed after a daily sync, so visitors did not get new data.
- "Report Road Blockage" and "Report Spring" opened forms that do not exist, and the sighting form dropped most of what it was given.
- The simulator described rain below the landslide threshold as safe (सुरक्षित).
- When a source failed, its data was replaced with an empty list.
- The offline copy left out the curated datasets, and visitors saw old files after an update.
- Pages were wider than the screen on phones.
- Exported CSVs showed Devanagari as garbage in Excel.

### Privacy

- The BioBlitz form rounds coordinates to about 1 km for poached species before it opens a public issue.
