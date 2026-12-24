/**
 * Prakriti Nepal · Rules for reading live river and rain gauges
 *
 * Pure functions, no DOM and no network, so tests/core.test.mjs can check them.
 * The daily sync (scripts/sync_firms_bipad.py) applies the same age and plausibility
 * limits, so a saved copy and a live fetch have the same shape and mean the same thing.
 */

/** A reading older than this is not shown as current. */
export const MAX_READING_AGE_HOURS = 24;

/**
 * Totals above these (mm, by hours) are instrument faults. Nepal's 24 h record is 624 mm
 * (Dodhara, Kanchanpur, 8 July 2024), and the feed has carried values in the millions.
 */
export const MAX_PLAUSIBLE_RAIN_MM = { 1: 200, 3: 400, 6: 600, 12: 800, 24: 1000 };

const HOUR_MS = 3600000;

export function isRecent(timestamp, now = Date.now(), maxHours = MAX_READING_AGE_HOURS) {
  const measured = Date.parse(timestamp || '');
  if (Number.isNaN(measured)) return false;
  const age = now - measured;
  return age >= -HOUR_MS && age <= maxHours * HOUR_MS;
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function pointOf(row) {
  const c = row?.point?.coordinates;
  if (!Array.isArray(c)) return null;
  const lon = toNumber(c[0]);
  const lat = toNumber(c[1]);
  return lat === null || lon === null ? null : { lat, lon };
}

/** Turn a BIPAD /river-stations/ response into the shape the daily snapshot uses. */
export function readRiverStations(payload, now = Date.now()) {
  const rows = payload?.results || [];
  const stations = [];
  for (const row of rows) {
    const level = toNumber(row.waterLevel);
    const point = pointOf(row);
    if (level === null || !point || !isRecent(row.waterLevelOn, now)) continue;
    stations.push({
      id: row.id,
      title: row.title,
      basin: (row.basin || '').trim() || null,
      ...point,
      water_level: level,
      warning_level: toNumber(row.warningLevel),
      danger_level: toNumber(row.dangerLevel),
      measured_on: row.waterLevelOn,
      trend: row.steady || null,
    });
  }
  return { listed: rows.length, reporting: stations.length, stations };
}

/** Returns { totals: {hours: mm}, suspect }. One impossible value rejects the whole gauge. */
export function cleanRainTotals(averages) {
  const totals = {};
  for (const entry of averages || []) {
    const limit = MAX_PLAUSIBLE_RAIN_MM[entry.interval];
    const value = toNumber(entry.value);
    if (limit === undefined || value === null) continue;
    if (value < 0 || value > limit) return { totals: {}, suspect: true };
    totals[entry.interval] = value;
  }
  return { totals, suspect: false };
}

/** Turn a BIPAD /rain-stations/ response into the shape the daily snapshot uses. */
export function readRainStations(payload, now = Date.now()) {
  const rows = payload?.results || [];
  const stations = [];
  const rejected = [];
  for (const row of rows) {
    const point = pointOf(row);
    if (!point || !isRecent(row.measuredOn, now)) continue;
    const { totals, suspect } = cleanRainTotals(row.averages);
    if (suspect) {
      rejected.push(row.title);
      continue;
    }
    if (!Object.keys(totals).length) continue;
    stations.push({
      id: row.id,
      title: row.title,
      basin: (row.basin || '').trim() || null,
      ...point,
      rain_mm: totals,
      measured_on: row.measuredOn,
    });
  }
  return { listed: rows.length, reporting: stations.length, rejected_implausible: rejected, stations };
}

/**
 * Where a river gauge stands against its own DHM levels.
 * 'unrated' means DHM lists no warning level, so nothing can be said about it.
 */
export function riverState(station) {
  const { water_level: level, warning_level: warning, danger_level: danger } = station;
  if (danger !== null && danger > 0 && level >= danger) return 'danger';
  if (warning !== null && warning > 0 && level >= warning) return 'warning';
  if (!(warning > 0) && !(danger > 0)) return 'unrated';
  return 'below';
}

/** Metres left before the warning level (negative once it is passed), or null if unrated. */
export function metresToWarning(station) {
  const limit = station.warning_level > 0 ? station.warning_level : station.danger_level;
  return limit > 0 ? limit - station.water_level : null;
}

/** Dahal & Hasegawa (2008): rain total in mm over `hours` at which landslide risk is high. */
export function landslideThresholdMm(hours) {
  return 73.9 * Math.pow(hours, 0.21); // I = 73.90 D^-0.79 mm/h, times D hours
}

/**
 * How close a rain gauge is to the landslide threshold, taking whichever of its 1, 3, 6,
 * 12 and 24 h totals comes closest. share = 1 means the threshold is reached.
 */
export function landslideShare(station) {
  let best = null;
  for (const [key, mm] of Object.entries(station.rain_mm || {})) {
    const hours = Number(key);
    const share = mm / landslideThresholdMm(hours);
    if (!best || share > best.share) best = { share, hours, mm };
  }
  return best;
}
