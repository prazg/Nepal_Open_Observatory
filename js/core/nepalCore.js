/**
 * Prakriti Nepal · Nepal Open Observatory
 * Shared Core Engine:
 *  - Verified Bikram Sambat (2075-2085 BS) <-> Gregorian (AD) converter in NPT (UTC+05:45)
 *  - Bilingual EN / नेपाली helper & Devanagari numerals
 *  - 5-Audience Lens state (All, Researcher, Student, Farmer, Naturalist, Policymaker)
 *  - Zero-dependency JSON/CSV export, BibTeX/APA citation, GitHub Issue builder
 *  - CORS-verified live open API connectors (Open-Meteo, BIPAD, GBIF, iNaturalist, NASA COOLR)
 */

export const REPO_SLUG = 'prazg/Nepal_Open_Observatory';

export const NEPAL_BBOX = {
  west: 80.058,
  south: 26.347,
  east: 88.201,
  north: 30.447,
};

export const PROVINCE_COLORS = {
  Koshi: 'var(--prov-koshi)',
  Madhesh: 'var(--prov-madhesh)',
  Bagmati: 'var(--prov-bagmati)',
  Gandaki: 'var(--prov-gandaki)',
  Lumbini: 'var(--prov-lumbini)',
  Karnali: 'var(--prov-karnali)',
  Sudurpashchim: 'var(--prov-sudurpashchim)',
  Sudurpaschim: 'var(--prov-sudurpashchim)',
};

export const BS_MONTHS = [
  { idx: 1, en: 'Baisakh', ne: 'वैशाख', adApprox: 'Apr–May', season: 'Pre-Monsoon' },
  { idx: 2, en: 'Jestha', ne: 'जेठ', adApprox: 'May–Jun', season: 'Pre-Monsoon' },
  { idx: 3, en: 'Ashadh', ne: 'असार', adApprox: 'Jun–Jul', season: 'Monsoon Onset' },
  { idx: 4, en: 'Shrawan', ne: 'साउन', adApprox: 'Jul–Aug', season: 'Peak Monsoon' },
  { idx: 5, en: 'Bhadra', ne: 'भदौ', adApprox: 'Aug–Sep', season: 'Late Monsoon' },
  { idx: 6, en: 'Ashwin', ne: 'असोज', adApprox: 'Sep–Oct', season: 'Post-Monsoon' },
  { idx: 7, en: 'Kartik', ne: 'कार्तिक', adApprox: 'Oct–Nov', season: 'Autumn Harvest' },
  { idx: 8, en: 'Mangsir', ne: 'मंसिर', adApprox: 'Nov–Dec', season: 'Early Winter' },
  { idx: 9, en: 'Poush', ne: 'पुस', adApprox: 'Dec–Jan', season: 'Peak Winter' },
  { idx: 10, en: 'Magh', ne: 'माघ', adApprox: 'Jan–Feb', season: 'Late Winter' },
  { idx: 11, en: 'Falgun', ne: 'फागुन', adApprox: 'Feb–Mar', season: 'Spring Bloom' },
  { idx: 12, en: 'Chaitra', ne: 'चैत', adApprox: 'Mar–Apr', season: 'Dry Spring' },
];

/**
 * Days in each Bikram Sambat month, 2075–2085 BS.
 * Anchor: 2075-01-01 BS == 2018-04-14 AD.
 *
 * scripts/nepal_common.py holds the same table and tests/test_observatory.py fails if the
 * two differ. Checked against the BS dates printed on Kalimati market's government price
 * page, which the daily price sync keeps comparing with this table.
 *
 * 2084 and 2085 are projections. They can move by a day when the official patro is
 * published, so adToBs() marks them provisional.
 */
export const BS_MONTH_DAYS = {
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365 -> 2019-04-14
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 365 -> 2020-04-13
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 366 -> 2021-04-14
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 365 -> 2022-04-14
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365 -> 2023-04-14
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 365 -> 2024-04-13
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 366 -> 2025-04-14
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365 -> 2026-04-14
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 365 -> 2027-04-14
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 365 -> 2028-04-13 (provisional)
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 366 -> 2029-04-14 (provisional)
};

export const FIRST_PROVISIONAL_BS_YEAR = 2084;

const ANCHOR_AD_UTC = Date.UTC(2018, 3, 14); // 2018-04-14 == 2075-01-01 BS
const MS_PER_DAY = 86400000;

export function toDevanagariDigits(value) {
  const map = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  return String(value).replace(/\d/g, (d) => map[Number(d)]);
}

/**
 * Convert a Gregorian YYYY-MM-DD string or Date into Bikram Sambat { year, month, day, monthNameEn, monthNameNe, fiscalYear }.
 * Uses pure calendar day arithmetic anchored in NPT (UTC+05:45) to prevent timezone off-by-one shifts.
 */
export function adToBs(dateInput) {
  let y, m, d;
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    [y, m, d] = dateInput.slice(0, 10).split('-').map(Number);
  } else {
    const dt = dateInput instanceof Date ? dateInput : new Date();
    // Shift to Nepal Time (UTC+05:45 = +345 min)
    const nptMs = dt.getTime() + 345 * 60 * 1000;
    const npt = new Date(nptMs);
    y = npt.getUTCFullYear();
    m = npt.getUTCMonth() + 1;
    d = npt.getUTCDate();
  }
  const targetUtc = Date.UTC(y, m - 1, d);
  let diffDays = Math.round((targetUtc - ANCHOR_AD_UTC) / MS_PER_DAY);

  if (diffDays < 0) {
    return { year: 2075, month: 1, day: 1, monthNameEn: 'Baisakh', monthNameNe: 'वैशाख', fiscalYear: '2074/75', outOfRange: true };
  }

  for (let bsYear = 2075; bsYear <= 2085; bsYear++) {
    const months = BS_MONTH_DAYS[bsYear];
    for (let mi = 0; mi < 12; mi++) {
      const mDays = months[mi];
      if (diffDays < mDays) {
        const month = mi + 1;
        const day = diffDays + 1;
        const mMeta = BS_MONTHS[mi];
        const fyStart = month >= 4 ? bsYear : bsYear - 1;
        return {
          year: bsYear,
          month,
          day,
          monthNameEn: mMeta.en,
          monthNameNe: mMeta.ne,
          season: mMeta.season,
          fiscalYear: `${fyStart}/${String((fyStart + 1) % 100).padStart(2, '0')}`,
          isoBs: `${bsYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          provisional: bsYear >= FIRST_PROVISIONAL_BS_YEAR,
        };
      }
      diffDays -= mDays;
    }
  }
  return { year: 2085, month: 12, day: 30, monthNameEn: 'Chaitra', monthNameNe: 'चैत', fiscalYear: '2085/86', outOfRange: true };
}

/** Today's Gregorian date in Nepal, as YYYY-MM-DD, wherever the visitor is. */
export function todayInNepal(now = Date.now()) {
  return new Date(now + 345 * 60 * 1000).toISOString().slice(0, 10);
}

export function bsToAd(bsYear, bsMonth, bsDay) {
  if (!BS_MONTH_DAYS[bsYear]) return null;
  let totalDays = 0;
  for (let y = 2075; y < bsYear; y++) {
    totalDays += BS_MONTH_DAYS[y].reduce((a, b) => a + b, 0);
  }
  const months = BS_MONTH_DAYS[bsYear];
  if (bsMonth < 1 || bsMonth > 12 || bsDay < 1 || bsDay > months[bsMonth - 1]) return null;
  for (let m = 0; m < bsMonth - 1; m++) totalDays += months[m];
  totalDays += bsDay - 1;
  const ad = new Date(ANCHOR_AD_UTC + totalDays * MS_PER_DAY);
  return ad.toISOString().slice(0, 10);
}

export function formatBsDate(bs, lang = state.lang) {
  if (!bs) return '';
  if (lang === 'ne') {
    return `${toDevanagariDigits(bs.year)} ${bs.monthNameNe} ${toDevanagariDigits(bs.day)} (आ.व. ${toDevanagariDigits(bs.fiscalYear)})`;
  }
  return `${bs.day} ${bs.monthNameEn} ${bs.year} BS (FY ${bs.fiscalYear})`;
}

/* ---------- Shared Reactive State ---------- */

export const state = {
  lang: localStorage.getItem('noo_lang') || 'en',
  lens: localStorage.getItem('noo_lens') || 'all',
  theme: localStorage.getItem('noo_theme') || 'light',
  activeHub: 'overview',
};

const listeners = new Set();

export function onStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateState(patch) {
  Object.assign(state, patch);
  if (patch.lang) localStorage.setItem('noo_lang', state.lang);
  if (patch.lens) localStorage.setItem('noo_lens', state.lens);
  if (patch.theme) {
    localStorage.setItem('noo_theme', state.theme);
    document.documentElement.setAttribute('data-theme', state.theme);
  }
  listeners.forEach((fn) => fn(state, patch));
}

export function t(en, ne) {
  return state.lang === 'ne' && ne ? ne : en;
}

export const AUDIENCE_LENSES = [
  { id: 'all', en: 'All Audiences', ne: 'सबै प्रयोगकर्ता', desc: 'Full observatory across science, agriculture, weather, wildlife & policy.' },
  { id: 'researcher', en: 'Researcher', ne: 'अनुसन्धानकर्ता', desc: 'DOIs, open API endpoints, GBIF taxon keys, JSON/CSV exports & schemas.' },
  { id: 'student', en: 'Student / Educator', ne: 'विद्यार्थी / शिक्षक', desc: 'Vertical transect warming simulator, quizzes, microclimate & ecology.' },
  { id: 'farmer', en: 'Farmer / Extension', ne: 'किसान / कृषि प्राविधिक', desc: 'BS crop calendars, NARC varieties, pest IPM, Kalimati trends & pollinators.' },
  { id: 'naturalist', en: 'Naturalist / Birder', ne: 'प्रकृतिप्रेमी / पक्षीविद्', desc: 'Butterflies, birds, 9 priority IBAs, BioBlitz checklists & soundscapes.' },
  { id: 'policymaker', en: 'Policymaker / DRR', ne: 'नीति निर्माता / विपद्', desc: 'National KPIs, landslide thresholds, TAL corridors, springsheds & bans.' },
];

/* ---------- Utilities ---------- */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNumber(n, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const s = Number(n).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return state.lang === 'ne' ? toDevanagariDigits(s) : s;
}

export function isInsideNepal(lat, lon) {
  const la = Number(lat);
  const lo = Number(lon);
  return (
    Number.isFinite(la) &&
    Number.isFinite(lo) &&
    la >= NEPAL_BBOX.south &&
    la <= NEPAL_BBOX.north &&
    lo >= NEPAL_BBOX.west &&
    lo <= NEPAL_BBOX.east
  );
}

const jsonCache = new Map();

export async function loadJson(path) {
  if (jsonCache.has(path)) return jsonCache.get(path);
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (HTTP ${res.status})`);
  const data = await res.json();
  jsonCache.set(path, data);
  return data;
}

/**
 * Load a file that the daily sync rewrites. Unlike loadJson this asks the server for the
 * current copy; offline, the service worker answers with the last one it saw.
 */
const snapshotCache = new Map();
const SNAPSHOT_REUSE_MS = 5 * 60 * 1000;

export async function loadSnapshot(path) {
  const held = snapshotCache.get(path);
  if (held && Date.now() - held.at < SNAPSHOT_REUSE_MS) return held.data;
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Failed to load ${path} (HTTP ${res.status})`);
  const data = await res.json();
  snapshotCache.set(path, { at: Date.now(), data });
  return data;
}

/** "12 min ago", "5 h ago", "3 days ago" in the current language. */
export function formatAge(isoTime, now = Date.now()) {
  const then = Date.parse(isoTime || '');
  if (Number.isNaN(then)) return t('time unknown', 'समय अज्ञात');
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 60) return t(`${minutes} min ago`, `${toDevanagariDigits(minutes)} मिनेट अघि`);
  const hours = Math.round(minutes / 60);
  if (hours < 48) return t(`${hours} h ago`, `${toDevanagariDigits(hours)} घण्टा अघि`);
  const days = Math.round(hours / 24);
  return t(`${days} days ago`, `${toDevanagariDigits(days)} दिन अघि`);
}

/** Clock time in Nepal, as "14:05". */
export function formatNptTime(isoTime) {
  const then = Date.parse(isoTime || '');
  if (Number.isNaN(then)) return '—';
  const text = new Date(then + 345 * 60000).toISOString().slice(11, 16);
  return state.lang === 'ne' ? toDevanagariDigits(text) : text;
}

export function showToast(msg) {
  let el = document.getElementById('noo-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'noo-toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function downloadJSON(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(filename, blob);
  showToast(t(`Downloaded ${filename}`, `${filename} डाउनलोड भयो`));
}

export function downloadCSV(filename, rows, columns = null) {
  if (!rows || !rows.length) {
    showToast(t('No rows to export', 'निर्यात गर्न डाटा छैन'));
    return;
  }
  const cols = columns || Object.keys(rows[0]);
  const esc = (v) => {
    const s = Array.isArray(v) ? v.join('; ') : String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  // The byte-order mark makes Excel read the Devanagari columns as UTF-8.
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  triggerDownload(filename, blob);
  showToast(t(`Exported ${rows.length} rows to ${filename}`, `${filename} निर्यात भयो`));
}

function triggerDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label);
  }
}

export function generateGitHubIssueUrl(templateFile, title, bodyParams = {}) {
  const params = new URLSearchParams({ template: templateFile, title });
  for (const [k, v] of Object.entries(bodyParams)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  return `https://github.com/${REPO_SLUG}/issues/new?${params.toString()}`;
}

/* ---------- CORS-Verified Live Open-API Clients ---------- */

async function fetchWithTimeout(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(id);
  }
}

export async function fetchOpenMeteoForecast(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&timezone=Asia%2FKathmandu&forecast_days=7`;
  return fetchWithTimeout(url);
}

export async function fetchOpenMeteoAQI(lat, lon) {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,ozone&timezone=Asia%2FKathmandu`;
  return fetchWithTimeout(url);
}

export async function fetchOpenMeteoFlood(lat, lon) {
  const url = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}&daily=river_discharge,river_discharge_mean&forecast_days=10`;
  return fetchWithTimeout(url);
}

export async function fetchOpenMeteoElevation(lat, lon) {
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`;
  return fetchWithTimeout(url);
}

export async function fetchGBIFNepal({ taxonKeys = [212], limit = 25 } = {}) {
  const keys = taxonKeys.map((k) => `taxonKey=${encodeURIComponent(k)}`).join('&');
  const url = `https://api.gbif.org/v1/occurrence/search?country=NP&${keys}&hasCoordinate=true&limit=${limit}`;
  return fetchWithTimeout(url);
}

/** iNaturalist's place id for Nepal. (6681, used before, is India.) */
export const INAT_NEPAL_PLACE_ID = 7335;

export async function fetchINatNepal({ taxonId = 47224, perPage = 16 } = {}) {
  const url = `https://api.inaturalist.org/v1/observations?place_id=${INAT_NEPAL_PLACE_ID}&taxon_id=${encodeURIComponent(taxonId)}&quality_grade=research&per_page=${perPage}`;
  return fetchWithTimeout(url);
}

export async function fetchBipadNepal(endpoint = 'incident', query = 'limit=20') {
  const url = `https://bipadportal.gov.np/api/v1/${endpoint}/?${query}`;
  return fetchWithTimeout(url);
}

/** Current level at every DHM river gauge. (/river/ is an archive that starts in 2020.) */
export async function fetchRiverStations() {
  const fields = 'id,title,basin,point,water_level,warning_level,danger_level,water_level_on,steady';
  return fetchWithTimeout(`https://bipadportal.gov.np/api/v1/river-stations/?limit=2000&fields=${fields}`, 20000);
}

/** Current 1–24 h totals at every DHM rain gauge. */
export async function fetchRainStations() {
  const fields = 'id,title,basin,point,measured_on,averages';
  return fetchWithTimeout(`https://bipadportal.gov.np/api/v1/rain-stations/?limit=2000&fields=${fields}`, 20000);
}

export async function fetchCoolrNepal(limit = 40) {
  const url = `https://maps.nccs.nasa.gov/server/rest/services/global_landslide_catalog/glc_viewer_service/FeatureServer/0/query?where=country_name%3D%27Nepal%27&outFields=event_title,event_date,landslide_category,landslide_trigger,fatality_count,latitude,longitude&resultRecordCount=${limit}&f=geojson`;
  return fetchWithTimeout(url);
}
