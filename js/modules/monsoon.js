/**
 * Prakriti Nepal · Nepal Open Observatory
 * Pillar 3: Monsoon, Weather & Mountain Hazards Hub
 *
 * Sub-tabs:
 *  0. live         — River gauges, rain gauges, fires and incidents now (see livewatch.js)
 *  1. monsoon      — DHM 1991–2020 Normals, 4 River Basins, Live Open-Meteo + GloFAS, Asar 15 Ropai Calculator
 *  2. fire         — Pre-Monsoon Dadhelo Wildfires, Bimodal Haze/PM2.5, Live Open-Meteo CAMS AQI, NASA FIRMS & OpenAQ
 *  3. landslide    — Dahal & Hasegawa (2008) Log-Log I-D Interactive Simulator, 6 Highway Corridors, Live BIPAD & NASA COOLR
 *  4. microclimate — Lumle (#814) vs Jomsom (#601) 20x Rain Shadow, 8 DHM/Khumbu Stations, EDW, Yala Glacier & 47 PDGLs
 */

import {
  loadJson,
  t,
  escapeHtml,
  formatNumber,
  isInsideNepal,
  downloadJSON,
  downloadCSV,
  copyText,
  generateGitHubIssueUrl,
  fetchOpenMeteoForecast,
  fetchOpenMeteoAQI,
  fetchOpenMeteoFlood,
  fetchBipadNepal,
  fetchCoolrNepal,
  showToast,
  state,
} from '../core/nepalCore.js';

import { createNepalMap } from '../core/mapEngine.js';
import { renderLiveWatchTab } from './livewatch.js';
import {
  renderLineChart,
  renderBarChart,
  renderLandslideIDChart,
} from '../core/charts.js';

const VALID_TABS = ['live', 'monsoon', 'fire', 'landslide', 'microclimate'];

const BASIN_FILL_COLORS = {
  Koshi: 'rgba(15, 110, 140, 0.30)',
  Gandaki: 'rgba(57, 73, 137, 0.28)',
  Karnali: 'rgba(27, 94, 67, 0.30)',
  Mahakali: 'rgba(184, 111, 9, 0.30)',
};

const uiState = {
  selectedGaugeId: 'gandaki_devghat',
  activeBasins: new Set(['koshi', 'gandaki', 'karnali', 'mahakali']),
  ropaiRainMm: 280,
  ropaiRegion: 'central',
  ropaiIrrigation: 'rainfed',
  liveForecastCache: {},
  liveAqiCache: {},
  stormRainMm: 180,
  stormDurationH: 24,
  selectedCorridorId: 'all',
  bipadCache: null,
  coolrCache: null,
  microChartMode: 'rain',
};

/* ---------- Helper Functions ---------- */

function dahalThresholdIntensity(durationHours) {
  const d = Math.max(1, Number(durationHours) || 1);
  return 73.9 * Math.pow(d, -0.79);
}

function classifyUsAqi(aqi) {
  const n = Number(aqi);
  if (!Number.isFinite(n)) return { label: t('N/A', 'उपलब्ध छैन'), badge: 'badge-muted', color: 'var(--ink-muted)' };
  if (n <= 50) return { label: t('Good', 'राम्रो'), badge: 'badge-green', color: '#1b5e43' };
  if (n <= 100) return { label: t('Moderate', 'मध्यम'), badge: 'badge-amber', color: '#b86f09' };
  if (n <= 150) return { label: t('Unhealthy (Sensitive)', 'संवेदनशीलका लागि अस्वस्थ'), badge: 'badge-amber', color: '#d97706' };
  if (n <= 200) return { label: t('Unhealthy', 'अस्वस्थ'), badge: 'badge-coral', color: '#c94432' };
  if (n <= 300) return { label: t('Very Unhealthy', 'अत्यधिक अस्वस्थ'), badge: 'badge-crimson', color: '#b8323e' };
  return { label: t('Hazardous', 'खतरनाक'), badge: 'badge-crimson', color: '#7f1d1d' };
}

function formatDateSafe(val) {
  if (!val) return '—';
  if (typeof val === 'number') {
    const dt = new Date(val);
    return Number.isNaN(dt.getTime()) ? String(val) : dt.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function getLensHint() {
  const map = {
    farmer: {
      en: 'Farmer / Extension Lens: Use the Asar 15 Ropai Readiness Calculator and 7-day Open-Meteo rainfall forecasts to time paddy transplanting and field drainage.',
      ne: 'किसान दृष्टिकोण: असार १५ रोपाइँ तयारी क्यालकुलेटर र ७-दिने ओपन-मेटियो वर्षा पूर्वानुमानबाट धान रोपाइँ र खेत निकास योजना बनाउनुहोस्।',
    },
    policymaker: {
      en: 'Policymaker / DRR Lens: Key national triggers — DHM Flood Hotline 1155, Dahal–Hasegawa 144 mm/24h landslide threshold, JICA >200 mm Mugling rule, and 47 transboundary PDGLs (21 in Nepal, 25 in Tibet).',
      ne: 'नीति / विपद् दृष्टिकोण: DHM बाढी हटलाइन ११५५, १४४ मिमि/२४ घण्टा पहिरो सीमा, र नेपाललाई जोखिम पुर्‍याउने ४७ हिमताल (२१ नेपाल, २५ तिब्बत) निगरानी गर्नुहोस्।',
    },
    researcher: {
      en: 'Researcher Lens: Verified DHM (1991–2020 & 2017), Dahal & Hasegawa (2008, DOI:10.1016/j.geomorph.2008.01.014), ICIMOD HI-WISE (2023), NASA FIRMS 24h CSVs, Open-Meteo GloFAS/CAMS, and 1-click CSV/JSON downloads.',
      ne: 'अनुसन्धानकर्ता दृष्टिकोण: प्रमाणित DHM, ICIMOD, Dahal & Hasegawa (२००८) सूत्र, NASA FIRMS CSV र १-क्लिक JSON/CSV निर्यात उपलब्ध छन्।',
    },
    student: {
      en: 'Student / Educator Lens: Experiment with the interactive Log-Log Landslide I–D Simulator, compare the 20× Lumle–Jomsom rain shadow, and inspect Himalayan Elevation-Dependent Warming.',
      ne: 'विद्यार्थी दृष्टिकोण: अन्तरक्रियात्मक पहिरो I–D सिमुलेटर चलाउनुहोस्, २० गुणा लुम्ले–जोमसोम वृष्टिछाया तुलना गर्नुहोस् र हिमाली तापक्रम वृद्धि बुझ्नुहोस्।',
    },
    naturalist: {
      en: 'Naturalist Lens: Track how March–May Chure Sal & Mid-Hill Chir Pine fires, orographic rain shadows, and monsoon pulses shape Nepal’s wildlife habitats.',
      ne: 'प्रकृतिप्रेमी दृष्टिकोण: चैत–वैशाखको चुरे–पहाडी डढेलो, वृष्टिछाया र मनसुनले वन्यजन्तु वासस्थानमा पार्ने प्रभाव अवलोकन गर्नुहोस्।',
    },
  };
  return map[state.lens] || null;
}

function buildDistrictToBasinLookup(districtBasinMap) {
  const lookup = new Map();
  for (const [basin, list] of Object.entries(districtBasinMap || {})) {
    for (const d of list) {
      lookup.set(d.toLowerCase(), basin);
    }
  }
  return lookup;
}

/* ---------- Main Exported Entrypoint ---------- */

export async function renderMonsoonHub(container, ctx = {}) {
  const activeTab = VALID_TABS.includes(ctx.subTab) ? ctx.subTab : 'live';

  const [hydroData, fireData, landslideData, microData] = await Promise.all([
    loadJson('./data/monsoon/monsoon_hydrology.json'),
    loadJson('./data/monsoon/fire_aqi.json'),
    loadJson('./data/monsoon/landslides_highways.json'),
    loadJson('./data/monsoon/microclimate_cryosphere.json'),
  ]);

  const bsSeason = ctx.bsToday
    ? t(
        `Current BS Season: ${ctx.bsToday.monthNameEn} (${ctx.bsToday.season})`,
        `हालको ऋतु: ${ctx.bsToday.monthNameNe} (${ctx.bsToday.season})`
      )
    : '';

  const lensHint = getLensHint();

  const tabs = [
    { id: 'live', icon: '📡', en: 'Live Watch', ne: 'लाइभ वाच' },
    { id: 'monsoon', icon: '🌧', en: 'Monsoon & River Basins', ne: 'मनसुन र नदी बेसिन' },
    { id: 'fire', icon: '🔥', en: 'Wildfire (Dadhelo) & AQI', ne: 'डढेलो र वायु गुणस्तर' },
    { id: 'landslide', icon: '⛰', en: 'Landslides & Highways', ne: 'पहिरो र राजमार्ग' },
    { id: 'microclimate', icon: '❄', en: 'Microclimate & Cryosphere', ne: 'सूक्ष्म जलवायु र हिमनदी' },
  ];

  // Climate normals and reading advice. Left out of Live Watch, where someone may be
  // checking a river on a phone and current readings should come first.
  const baselineHtml = `
    <section class="kpi-grid" aria-label="${escapeHtml(t('National Hydro-Climate Key Indicators', 'राष्ट्रिय जलवायु प्रमुख सूचकहरू'))}">
      <div class="kpi-card teal">
        <div class="kpi-label">${escapeHtml(t('Normal Onset', 'सामान्य आगमन'))}</div>
        <div class="kpi-value">${escapeHtml(t('June 13', 'जुन १३'))}</div>
        <div class="kpi-note">${escapeHtml(t('Eastern Nepal (revised from Jun 10)', 'पूर्वी नेपाल (जुन १० बाट परिमार्जित)'))}</div>
      </div>
      <div class="kpi-card indigo">
        <div class="kpi-label">${escapeHtml(t('Normal Withdrawal', 'सामान्य बहिर्गमन'))}</div>
        <div class="kpi-value">${escapeHtml(t('Oct 2', 'अक्टोबर २'))}</div>
        <div class="kpi-note">${escapeHtml(t('DHM 2021 (revised from Sept 23)', 'DHM २०२१ (सेप्टेम्बर २३ बाट)'))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('Monsoon Duration', 'मनसुन अवधि'))}</div>
        <div class="kpi-value">${escapeHtml(t('112 Days', '११२ दिन'))}</div>
        <div class="kpi-note">${escapeHtml(t('Extended from 106 days (~80% rain)', '१०६ दिनबाट विस्तारित (~८०% वर्षा)'))}</div>
      </div>
      <div class="kpi-card coral">
        <div class="kpi-label">${escapeHtml(t('Landslide 24h Rule', 'पहिरो २४ घण्टा सीमा'))}</div>
        <div class="kpi-value">${escapeHtml(t('144 mm', '१४४ मिमि'))}</div>
        <div class="kpi-note">${escapeHtml(t('Dahal & Hasegawa (2008) I=73.9D^-0.79', 'दाहाल र हासेगावा (२००८) सूत्र'))}</div>
      </div>
      <div class="kpi-card crimson">
        <div class="kpi-label">${escapeHtml(t('Nepal PDGLs', 'जोखिमपूर्ण हिमताल'))}</div>
        <div class="kpi-value">${escapeHtml(t('21 / 47', '२१ / ४७'))}</div>
        <div class="kpi-note">${escapeHtml(t('21 Nepal · 25 Tibet · 1 India (ICIMOD)', '२१ नेपाल · २५ तिब्बत · १ भारत'))}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">${escapeHtml(t('Rain-Shadow Drop', 'वृष्टिछाया गिरावट'))}</div>
        <div class="kpi-value">${escapeHtml(t('20× Drop', '२० गुणा'))}</div>
        <div class="kpi-note">${escapeHtml(t('Lumle 5,425 mm → Jomsom 275 mm', 'लुम्ले ५,४२५ → जोमसोम २७५ मिमि'))}</div>
      </div>
    </section>

    ${
      lensHint
        ? `<div class="callout science"><strong>${escapeHtml(t('Active Audience Lens', 'सक्रिय दृष्टिकोण'))}:</strong> ${escapeHtml(t(lensHint.en, lensHint.ne))}</div>`
        : ''
    }
  `;

  container.innerHTML = `
    <section class="hero-banner${activeTab === 'live' ? ' compact' : ''}" aria-label="${escapeHtml(t('Monsoon, Weather and Mountain Hazards', 'मनसुन, मौसम र हिमाली विपद्'))}">
      <div class="hero-eyebrow">
        <span>🌧 ${escapeHtml(t('DHM 1991–2020 Normals · Live Open-Meteo & Hazard Observatory', 'DHM १९९१–२०२० सामान्य मान · प्रत्यक्ष मौसम र विपद् वेधशाला'))}</span>
      </div>
      <h1>${escapeHtml(t('Monsoon, Weather & Mountain Hazards', 'मनसुन, मौसम र हिमाली विपद्'))}</h1>
      <p>
        ${escapeHtml(
          t(
            'Integrated hydro-meteorological, wildfire, landslide, and Himalayan cryosphere intelligence for Nepal — pairing verified DHM & ICIMOD scientific baselines with keyless live forecasts, GloFAS discharge, CAMS air quality, and interactive hazard models.',
            'नेपालका लागि एकीकृत जलवायु, बाढी, डढेलो, पहिरो र हिमाली हिमनदी वेधशाला — प्रमाणित DHM र ICIMOD आधारभूत तथ्याङ्कलाई प्रत्यक्ष Open-Meteo, GloFAS प्रवाह, वायु गुणस्तर र अन्तरक्रियात्मक जोखिम मोडलसँग जोडिएको छ।'
          )
        )}
      </p>
      <div class="hero-actions">
        <span class="badge" style="background:rgba(255,255,255,0.18);color:#fff;padding:0.32rem 0.72rem">
          ☎ ${escapeHtml(t('DHM Flood Hotline: 1155 (Toll-Free)', 'DHM बाढी हटलाइन: ११५५ (निःशुल्क)'))}
        </span>
        ${bsSeason ? `<span class="badge" style="background:rgba(255,255,255,0.14);color:#fff;padding:0.32rem 0.72rem">📅 ${escapeHtml(bsSeason)}</span>` : ''}
        <a class="btn btn-sm" style="background:rgba(255,255,255,0.92);color:#162127;border:none" href="https://hydrology.gov.np/" target="_blank" rel="noopener">
          ${escapeHtml(t('DHM Flood Portal ↗', 'DHM बाढी पोर्टल ↗'))}
        </a>
        <a class="btn btn-sm" style="background:rgba(255,255,255,0.16);color:#fff;border-color:rgba(255,255,255,0.35)" href="https://bipadportal.gov.np/" target="_blank" rel="noopener">
          ${escapeHtml(t('BIPAD Portal (NDRRMA) ↗', 'बिपद पोर्टल ↗'))}
        </a>
      </div>
    </section>

    ${activeTab === 'live' ? '' : baselineHtml}

    <nav class="subnav" role="tablist" aria-label="${escapeHtml(t('Monsoon & Hazards Modules', 'मनसुन र विपद् खण्डहरू'))}">
      ${tabs
        .map(
          (tb) => `
          <button type="button" role="tab" aria-selected="${activeTab === tb.id}" class="subnav-btn${activeTab === tb.id ? ' active' : ''}" data-subtab="${tb.id}">
            <span aria-hidden="true">${tb.icon}</span> ${escapeHtml(t(tb.en, tb.ne))}
          </button>
        `
        )
        .join('')}
    </nav>

    <div id="monsoon-subtab-panel"></div>
  `;

  container.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.subtab;
      if (typeof ctx.navigate === 'function') {
        ctx.navigate('monsoon', next);
      } else {
        renderMonsoonHub(container, { ...ctx, subTab: next });
      }
    });
  });

  const panel = container.querySelector('#monsoon-subtab-panel');

  if (activeTab === 'live') {
    await renderLiveWatchTab(panel);
  } else if (activeTab === 'monsoon') {
    await renderMonsoonHydrologyTab(panel, hydroData);
  } else if (activeTab === 'fire') {
    await renderFireAqiTab(panel, fireData);
  } else if (activeTab === 'landslide') {
    await renderLandslideHighwayTab(panel, landslideData, ctx);
  } else if (activeTab === 'microclimate') {
    await renderMicroclimateCryosphereTab(panel, microData);
  }
}

/* ==========================================================================
   SUB-TAB 1: MONSOON CLIMATOLOGY, 4 RIVER BASINS, LIVE FORECAST & ASAR 15
   ========================================================================== */

async function renderMonsoonHydrologyTab(panel, data) {
  const districtLookup = buildDistrictToBasinLookup(data.districtBasinMap);
  const liveStationChoices = [
    ...data.riverGauges.map((g) => ({
      id: g.id,
      label: `${g.basin}: ${g.river} at ${g.station} (${g.districts})`,
      lat: g.lat,
      lon: g.lon,
      gauge: g,
    })),
    {
      id: 'kathmandu_valley',
      label: 'Bagmati Basin: Kathmandu Valley (TIA, 1,336 m)',
      lat: 27.700,
      lon: 85.359,
      gauge: null,
    },
    {
      id: 'pokhara_seti',
      label: 'Gandaki Basin: Pokhara Valley (Seti Gorge, 827 m)',
      lat: 28.209,
      lon: 83.985,
      gauge: null,
    },
  ];

  panel.innerHTML = `
    <div class="split-60-40">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('4 Major River Basins & East-to-West Monsoon Onset', '४ प्रमुख नदी बेसिन र पूर्व-पश्चिम मनसुन आगमन'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Click any DHM river gauge to select it for live 7-day Open-Meteo & GloFAS flood discharge.', 'प्रत्यक्ष ७-दिने मौसम र GloFAS नदी प्रवाह हेर्न कुनै पनि DHM मापन केन्द्र क्लिक गर्नुहोस्।'))}</p>
          </div>
          <span class="badge badge-teal">${escapeHtml(t('DHM 1991–2020 Baseline', 'DHM १९९१–२०२० आधार'))}</span>
        </div>
        <div id="monsoon-basin-map"></div>
        <div class="grid-4 mt-2">
          ${data.onsetProgression
            .map(
              (cp) => `
              <div style="padding:0.6rem 0.7rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-elevated)">
                <div class="text-xs font-mono" style="color:var(--monsoon);font-weight:700">${escapeHtml(cp.normalWindow)}</div>
                <div style="font-size:0.83rem;font-weight:750;margin:0.15rem 0">${escapeHtml(t(cp.region, cp.regionNe))}</div>
                <div class="text-xs text-muted">${escapeHtml(cp.bsApprox)} · +${formatNumber(cp.lagDays)}d</div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Live 7-Day Forecast & GloFAS River Discharge', 'प्रत्यक्ष ७-दिने मौसम र GloFAS नदी प्रवाह'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Keyless live Open-Meteo Weather + GloFAS hydrological model API', 'प्रत्यक्ष Open-Meteo मौसम र GloFAS जलविज्ञान मोडल एपीआई'))}</p>
          </div>
          <span class="badge badge-green">LIVE API</span>
        </div>
        <div class="filter-bar" style="margin-bottom:0.75rem">
          <div class="field">
            <label for="gauge-live-select">${escapeHtml(t('Station / River Gauge', 'मापन केन्द्र / स्थान'))}</label>
            <select id="gauge-live-select">
              ${liveStationChoices
                .map(
                  (s) =>
                    `<option value="${escapeHtml(s.id)}" ${uiState.selectedGaugeId === s.id ? 'selected' : ''}>${escapeHtml(s.label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <button type="button" class="btn btn-monsoon" id="btn-fetch-live-hydro">
            ⚡ ${escapeHtml(t('Fetch Live Forecast & Discharge', 'प्रत्यक्ष पूर्वानुमान ल्याउनुहोस्'))}
          </button>
        </div>
        <div id="live-hydro-output">
          <div class="empty-state">
            <p style="margin-bottom:0.4rem"><strong>${escapeHtml(t('Ready to query live Open-Meteo + GloFAS', 'प्रत्यक्ष Open-Meteo र GloFAS जडानका लागि तयार'))}</strong></p>
            <p class="text-xs text-muted" style="margin:0">
              ${escapeHtml(
                t(
                  'Select a DHM benchmark gauge (Chatara, Devghat, Chisapani, Parigaun) and click Fetch to retrieve live current conditions, 7-day rain totals, and 10-day GloFAS discharge (m³/s).',
                  'चतरा, देवघाट, चिसापानी वा परिगाउँ छानी प्रत्यक्ष ७-दिने वर्षा र १०-दिने GloFAS नदी प्रवाह हेर्नुहोस्।'
                )
              )}
            </p>
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2 mt-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Basin Monthly Normal Rainfall Profiles', 'बेसिन अनुसार मासिक सामान्य वर्षा'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Curated regional climatology showing East-to-West monsoon decline & Far-West winter western disturbances', 'पूर्व-पश्चिम मनसुन भिन्नता र सुदूरपश्चिमको हिउँदे वर्षा देखाउने क्षेत्रीय आधारभूत वक्र'))}</p>
          </div>
          <span class="badge badge-muted">${escapeHtml(t('Curated Baseline', 'आधारभूत तथ्याङ्क'))}</span>
        </div>
        <div class="chip-row mb-1" id="basin-filter-chips">
          ${data.monthlyRainfallNormals.basins
            .map(
              (b) => `
              <button type="button" class="chip${uiState.activeBasins.has(b.id) ? ' active' : ''}" data-basin="${escapeHtml(b.id)}">
                <span class="legend-swatch" style="display:inline-block;width:9px;height:9px;background:${b.color};margin-right:4px"></span>
                ${escapeHtml(t(b.name, b.nameNe))}
              </button>
            `
            )
            .join('')}
        </div>
        <div id="basin-rainfall-chart"></div>
        <p class="text-xs text-muted mt-1">${escapeHtml(data.metadata.methodologyNote)}</p>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Asar 15 (Ropai) Paddy Readiness Calculator', 'असार १५ रोपाइँ तयारी क्यालकुलेटर'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Benchmark: 250–350 mm cumulative May–June rainfall for rainfed khet transplanting (~June 29)', 'आकाशे खेतमा धान रोपाइँका लागि मे–जुनको संचित २५०–३५० मिमि वर्षा मानक'))}</p>
          </div>
          <span class="badge badge-amber">🌾 ${escapeHtml(t('Interactive Tool', 'अन्तरक्रियात्मक उपकरण'))}</span>
        </div>

        <div class="filter-bar">
          <div class="field" style="flex:1 1 220px">
            <label for="ropai-rain-slider">${escapeHtml(t('Cumulative May–June Rain (mm)', 'मे–जुन संचित वर्षा (मिमि)'))}: <strong id="ropai-rain-val">${formatNumber(uiState.ropaiRainMm)} mm</strong></label>
            <input type="range" id="ropai-rain-slider" min="0" max="500" step="5" value="${uiState.ropaiRainMm}" />
          </div>
          <div class="field">
            <label for="ropai-region">${escapeHtml(t('Region / Basin', 'क्षेत्र / बेसिन'))}</label>
            <select id="ropai-region">
              <option value="east" ${uiState.ropaiRegion === 'east' ? 'selected' : ''}>${escapeHtml(t('Eastern / Koshi (Jun 13 onset)', 'पूर्व / कोशी (जुन १३)'))}</option>
              <option value="central" ${uiState.ropaiRegion === 'central' ? 'selected' : ''}>${escapeHtml(t('Central / Bagmati–Gandaki (Jun 15–17)', 'मध्य / बागमती–गण्डकी'))}</option>
              <option value="midwest" ${uiState.ropaiRegion === 'midwest' ? 'selected' : ''}>${escapeHtml(t('Mid-West / Karnali (Jun 18–20)', 'मध्य-पश्चिम / कर्णाली'))}</option>
              <option value="farwest" ${uiState.ropaiRegion === 'farwest' ? 'selected' : ''}>${escapeHtml(t('Far-West / Sudurpashchim (Jun 20–22)', 'सुदूरपश्चिम (जुन २०–२२)'))}</option>
            </select>
          </div>
          <div class="field">
            <label for="ropai-irrigation">${escapeHtml(t('Khet Water Regime', 'खेत सिँचाइ अवस्था'))}</label>
            <select id="ropai-irrigation">
              <option value="rainfed" ${uiState.ropaiIrrigation === 'rainfed' ? 'selected' : ''}>${escapeHtml(t('Rainfed Khet (आकाशे खेत)', 'आकाशे खेत'))}</option>
              <option value="partial" ${uiState.ropaiIrrigation === 'partial' ? 'selected' : ''}>${escapeHtml(t('Seasonal Kulo / Borewell Assist', 'मौसमी कुलो / बोरिङ सहयोग'))}</option>
              <option value="irrigated" ${uiState.ropaiIrrigation === 'irrigated' ? 'selected' : ''}>${escapeHtml(t('Year-Round Canal Irrigated', 'बाह्रैमासे नहर सिञ्चित'))}</option>
            </select>
          </div>
        </div>
        <div id="ropai-readiness-result"></div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('DHM Benchmark River Gauge Stations & Official Flood Thresholds', 'DHM प्रमुख नदी मापन केन्द्र र आधिकारिक बाढी सतर्कता तह'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Official Department of Hydrology and Meteorology flood warning benchmarks · Toll-Free Hotline 1155', 'जल तथा मौसम विज्ञान विभागका आधिकारिक बाढी सतर्कता र खतरा तह · हटलाइन ११५५'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-export-gauges-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-export-gauges-json">⬇ JSON</button>
        </div>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Basin', 'बेसिन'))}</th>
              <th>${escapeHtml(t('River & Station', 'नदी र केन्द्र'))}</th>
              <th>${escapeHtml(t('Districts', 'जिल्ला'))}</th>
              <th>${escapeHtml(t('Coordinates', 'निर्देशाङ्क'))}</th>
              <th>${escapeHtml(t('Warning Level', 'सतर्कता तह'))}</th>
              <th>${escapeHtml(t('Danger Level', 'खतरा तह'))}</th>
              <th>${escapeHtml(t('Catchment & Monitoring Note', 'बेसिन विवरण'))}</th>
            </tr>
          </thead>
          <tbody>
            ${data.riverGauges
              .map(
                (g) => `
                <tr>
                  <td><span class="badge badge-teal">${escapeHtml(t(g.basin, g.basinNe))}</span></td>
                  <td><strong>${escapeHtml(t(`${g.river} at ${g.station}`, g.stationNe))}</strong><div class="text-xs text-muted">${formatNumber(g.elevM)} m</div></td>
                  <td>${escapeHtml(g.districts)}</td>
                  <td class="font-mono text-xs">${g.lat.toFixed(3)}°N, ${g.lon.toFixed(3)}°E</td>
                  <td class="font-mono">${g.warningLevelM !== null ? `<strong style="color:var(--amber)">${g.warningLevelM.toFixed(2)} m</strong>` : `<span class="text-xs text-muted">${escapeHtml(t('Datum-dependent', 'डेटम-आधारित'))}</span>`}</td>
                  <td class="font-mono">${g.dangerLevelM !== null ? `<strong style="color:var(--crimson)">${g.dangerLevelM.toFixed(2)} m</strong>` : `<span class="text-xs text-muted">${escapeHtml(t('Discharge-monitored', 'प्रवाह मापन'))}</span>`}</td>
                  <td class="text-sm text-muted">${escapeHtml(g.catchmentNote)}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // 1. Mount 77-district basin & onset map
  const mapPoints = [
    ...data.riverGauges.map((g) => ({
      lat: g.lat,
      lon: g.lon,
      label: `${g.station} (${g.warningLevelM ? `${g.warningLevelM}/${g.dangerLevelM}m` : 'Datum'})`,
      showLabel: true,
      color: g.color,
      radius: 7,
      tooltipHtml: `
        <strong>${escapeHtml(g.river)} — ${escapeHtml(g.station)}</strong><br>
        <span style="color:var(--ink-muted)">${escapeHtml(g.basin)} · ${escapeHtml(g.districts)}</span><br>
        <strong>${escapeHtml(t(g.thresholdDisplay, g.thresholdDisplayNe))}</strong><br>
        <span style="font-size:0.74rem;color:var(--monsoon)">${escapeHtml(t('Click to select for Live Forecast & GloFAS', 'प्रत्यक्ष पूर्वानुमानका लागि क्लिक गर्नुहोस्'))}</span>
      `,
      onClick: () => {
        uiState.selectedGaugeId = g.id;
        const sel = panel.querySelector('#gauge-live-select');
        if (sel) sel.value = g.id;
        showToast(t(`Selected ${g.river} at ${g.station}`, `${g.station} केन्द्र छानियो`));
        runLiveHydroFetch(g.id);
      },
    })),
    ...data.onsetProgression.map((cp) => ({
      lat: cp.lat,
      lon: cp.lon,
      label: cp.normalWindow,
      showLabel: false,
      color: '#b8323e',
      radius: 4.5,
      tooltipHtml: `
        <strong>${escapeHtml(t(cp.region, cp.regionNe))}</strong><br>
        ${escapeHtml(t('Normal Monsoon Onset', 'सामान्य मनसुन आगमन'))}: <strong>${escapeHtml(cp.normalWindow)}</strong> (${escapeHtml(cp.bsApprox)})<br>
        <span style="color:var(--ink-muted)">${escapeHtml(cp.notes)}</span>
      `,
    })),
  ];

  const onsetLine = {
    coords: data.onsetProgression.map((cp) => [cp.lon, cp.lat]),
    label: 'East-to-West Monsoon Onset Track (June 13 → June 22)',
    color: '#b8323e',
    width: 2.2,
    dashed: true,
    tooltipHtml: `<strong>${escapeHtml(t('East-to-West Monsoon Progression', 'पूर्व-पश्चिम मनसुन प्रगति'))}</strong><br>June 13 (Koshi) → June 20–22 (Sudurpashchim)`,
  };

  await createNepalMap(panel.querySelector('#monsoon-basin-map'), {
    colorByDistrict: (props) => {
      const b = districtLookup.get(String(props.name || '').toLowerCase());
      return BASIN_FILL_COLORS[b] || '#dce3df';
    },
    districtTooltip: (props) => {
      const b = districtLookup.get(String(props.name || '').toLowerCase()) || 'Nepal';
      return `<strong>${escapeHtml(props.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(props.province)} · ${escapeHtml(b)} Basin</span>`;
    },
    points: mapPoints,
    lines: [onsetLine],
    legend: [
      { color: BASIN_FILL_COLORS.Koshi, label: t('Koshi Basin', 'कोशी बेसिन') },
      { color: BASIN_FILL_COLORS.Gandaki, label: t('Gandaki/Narayani', 'गण्डकी/नारायणी') },
      { color: BASIN_FILL_COLORS.Karnali, label: t('Karnali Basin', 'कर्णाली बेसिन') },
      { color: BASIN_FILL_COLORS.Mahakali, label: t('Mahakali Basin', 'महाकाली बेसिन') },
      { color: '#b8323e', label: t('Onset Track (Jun 13 → 22)', 'आगमन मार्ग (जुन १३ → २२)') },
    ],
  });

  // 2. Basin monthly rainfall line chart with toggleable chips
  const chartBox = panel.querySelector('#basin-rainfall-chart');
  function drawBasinRainChart() {
    const selected = data.monthlyRainfallNormals.basins.filter((b) => uiState.activeBasins.has(b.id));
    const series = (selected.length ? selected : data.monthlyRainfallNormals.basins).map((b) => ({
      name: t(b.name, b.nameNe),
      values: b.monthlyMm,
      color: b.color,
      fill: selected.length <= 2,
    }));
    chartBox.innerHTML = renderLineChart({
      labels: data.monthlyRainfallNormals.months,
      series,
      height: 255,
      yLabel: t('Monthly Rain (mm)', 'मासिक वर्षा (मिमि)'),
      unit: ' mm',
    });
  }
  drawBasinRainChart();

  panel.querySelectorAll('#basin-filter-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.basin;
      if (uiState.activeBasins.has(id) && uiState.activeBasins.size > 1) {
        uiState.activeBasins.delete(id);
        chip.classList.remove('active');
      } else {
        uiState.activeBasins.add(id);
        chip.classList.add('active');
      }
      drawBasinRainChart();
    });
  });

  // 3. Live Open-Meteo Forecast & GloFAS River Discharge handler
  const liveOutput = panel.querySelector('#live-hydro-output');
  const liveSelect = panel.querySelector('#gauge-live-select');
  const liveBtn = panel.querySelector('#btn-fetch-live-hydro');

  function renderLiveHydroResult(stationId) {
    const cached = uiState.liveForecastCache[stationId];
    const st = liveStationChoices.find((s) => s.id === stationId) || liveStationChoices[0];
    if (!cached) return;

    const { weather, flood, weatherErr, floodErr, fetchedAt } = cached;
    let html = `<div class="flex-between mb-1"><span class="badge badge-green">LIVE · ${escapeHtml(st.label)}</span><span class="text-xs text-muted">${escapeHtml(fetchedAt)}</span></div>`;

    if (weather && weather.current && weather.daily) {
      const c = weather.current;
      const d = weather.daily;
      const rain7d = (d.precipitation_sum || []).reduce((acc, v) => acc + (Number(v) || 0), 0);
      html += `
        <div class="grid-4" style="gap:0.5rem;margin-bottom:0.75rem">
          <div style="padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm)">
            <div class="text-xs text-muted">${escapeHtml(t('Temp Now', 'हाल तापक्रम'))}</div>
            <div style="font-weight:800;font-size:1.05rem">${formatNumber(c.temperature_2m, 1)} °C</div>
          </div>
          <div style="padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm)">
            <div class="text-xs text-muted">${escapeHtml(t('Humidity', 'आर्द्रता'))}</div>
            <div style="font-weight:800;font-size:1.05rem">${formatNumber(c.relative_humidity_2m, 0)}%</div>
          </div>
          <div style="padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm)">
            <div class="text-xs text-muted">${escapeHtml(t('Wind', 'हावा'))}</div>
            <div style="font-weight:800;font-size:1.05rem">${formatNumber(c.wind_speed_10m, 1)} km/h</div>
          </div>
          <div style="padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--monsoon-soft)">
            <div class="text-xs text-muted">${escapeHtml(t('7-Day Rain', '७-दिने वर्षा'))}</div>
            <div style="font-weight:800;font-size:1.05rem;color:var(--monsoon)">${formatNumber(rain7d, 1)} mm</div>
          </div>
        </div>
        <div class="data-table-wrap mb-1">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('Date', 'मिति'))}</th>
                <th>${escapeHtml(t('Min / Max °C', 'न्यून / अधिकतम'))}</th>
                <th>${escapeHtml(t('Precip (mm)', 'वर्षा (मिमि)'))}</th>
              </tr>
            </thead>
            <tbody>
              ${(d.time || [])
                .map((dt, idx) => {
                  const p = Number(d.precipitation_sum?.[idx] ?? 0);
                  const badgeCls = p >= 100 ? 'badge-crimson' : p >= 40 ? 'badge-amber' : 'badge-teal';
                  return `
                    <tr>
                      <td class="font-mono text-xs">${escapeHtml(dt)}</td>
                      <td class="font-mono text-xs">${formatNumber(d.temperature_2m_min?.[idx], 1)}° / ${formatNumber(d.temperature_2m_max?.[idx], 1)}°</td>
                      <td><span class="badge ${badgeCls}">${formatNumber(p, 1)} mm</span></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (weatherErr) {
      html += `<div class="callout warn"><strong>${escapeHtml(t('Open-Meteo Weather unavailable', 'मौसम एपीआई उपलब्ध भएन'))}:</strong> ${escapeHtml(weatherErr)}</div>`;
    }

    if (flood && flood.daily && Array.isArray(flood.daily.river_discharge)) {
      const dis = flood.daily.river_discharge.map((v) => (v === null ? NaN : Number(v)));
      const mean = (flood.daily.river_discharge_mean || []).map((v) => (v === null ? NaN : Number(v)));
      const hasValid = dis.some((v) => Number.isFinite(v));
      if (hasValid) {
        const peak = Math.max(...dis.filter((v) => Number.isFinite(v)));
        html += `
          <div class="mt-1">
            <div class="flex-between mb-1">
              <strong class="text-sm">${escapeHtml(t('GloFAS 10-Day River Discharge Forecast (m³/s)', 'GloFAS १०-दिने नदी प्रवाह पूर्वानुमान (m³/s)'))}</strong>
              <span class="badge badge-indigo">${escapeHtml(t('Peak', 'उच्चतम'))}: ${formatNumber(peak, 0)} m³/s</span>
            </div>
            ${renderLineChart({
              labels: (flood.daily.time || []).map((s) => s.slice(5)),
              series: [
                { name: t('Forecast Discharge', 'अनुमानित प्रवाह'), values: dis, color: '#0f6e8c', fill: true },
                ...(mean.some((v) => Number.isFinite(v))
                  ? [{ name: t('GloFAS Mean', 'औसत प्रवाह'), values: mean, color: '#b86f09' }]
                  : []),
              ],
              height: 175,
              yLabel: 'm³/s',
              unit: '',
            })}
            <p class="text-xs text-muted mt-1">
              ${escapeHtml(
                t(
                  'Note: GloFAS models gridded catchment discharge (m³/s), which differs from DHM physical river staff gauge height (m). Always verify official flood alerts via DHM Hotline 1155.',
                  'नोट: GloFAS ले मोडल प्रवाह (m³/s) देखाउँछ भने DHM ले प्रत्यक्ष जलसतह उचाइ (मि) नाप्छ। आधिकारिक बाढी सूचनाका लागि सधैं हटलाइन ११५५ प्रयोग गर्नुहोस्।'
                )
              )}
            </p>
          </div>
        `;
      } else {
        html += `<div class="callout">${escapeHtml(t('GloFAS returned no gridded river pixel directly at this headwater coordinate; try Chatara, Devghat, Chisapani, or Parigaun.', 'यस बिन्दुमा GloFAS नदी पिक्सेल उपलब्ध छैन; चतरा, देवघाट, चिसापानी वा परिगाउँ छान्नुहोस्।'))}</div>`;
      }
    } else if (floodErr) {
      html += `<div class="callout warn"><strong>${escapeHtml(t('GloFAS Flood API unavailable', 'GloFAS एपीआई उपलब्ध भएन'))}:</strong> ${escapeHtml(floodErr)}</div>`;
    }

    liveOutput.innerHTML = html;
  }

  async function runLiveHydroFetch(stationId) {
    const st = liveStationChoices.find((s) => s.id === stationId) || liveStationChoices[0];
    liveBtn.disabled = true;
    liveOutput.innerHTML = `<div class="empty-state">${escapeHtml(t(`Fetching live Open-Meteo & GloFAS data for ${st.label}…`, `${st.label} को प्रत्यक्ष डाटा लोड हुँदैछ…`))}</div>`;

    const [wRes, fRes] = await Promise.allSettled([
      fetchOpenMeteoForecast(st.lat, st.lon),
      fetchOpenMeteoFlood(st.lat, st.lon),
    ]);

    uiState.liveForecastCache[stationId] = {
      weather: wRes.status === 'fulfilled' ? wRes.value : null,
      weatherErr: wRes.status === 'rejected' ? wRes.reason?.message || 'Network/offline error' : null,
      flood: fRes.status === 'fulfilled' ? fRes.value : null,
      floodErr: fRes.status === 'rejected' ? fRes.reason?.message || 'Network/offline error' : null,
      fetchedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    liveBtn.disabled = false;
    renderLiveHydroResult(stationId);
  }

  liveSelect.addEventListener('change', (e) => {
    uiState.selectedGaugeId = e.target.value;
    if (uiState.liveForecastCache[uiState.selectedGaugeId]) {
      renderLiveHydroResult(uiState.selectedGaugeId);
    }
  });
  liveBtn.addEventListener('click', () => runLiveHydroFetch(liveSelect.value));
  if (uiState.liveForecastCache[uiState.selectedGaugeId]) {
    renderLiveHydroResult(uiState.selectedGaugeId);
  }

  // 4. Interactive Asar 15 Ropai Calculator
  const ropaiSlider = panel.querySelector('#ropai-rain-slider');
  const ropaiVal = panel.querySelector('#ropai-rain-val');
  const ropaiRegionSel = panel.querySelector('#ropai-region');
  const ropaiIrrSel = panel.querySelector('#ropai-irrigation');
  const ropaiResultEl = panel.querySelector('#ropai-readiness-result');

  function updateRopaiCalculator() {
    const rain = Number(ropaiSlider.value);
    const region = ropaiRegionSel.value;
    const irr = ropaiIrrSel.value;
    uiState.ropaiRainMm = rain;
    uiState.ropaiRegion = region;
    uiState.ropaiIrrigation = irr;
    ropaiVal.textContent = `${formatNumber(rain)} mm`;

    // Effective moisture credit for supplemental irrigation and regional onset lag
    const irrBonus = irr === 'irrigated' ? 140 : irr === 'partial' ? 65 : 0;
    const regionShift = region === 'farwest' ? 20 : region === 'midwest' ? 15 : 0;
    const effectiveMm = rain + irrBonus + regionShift;

    const tiers = data.asar15RopaiBenchmarks.advisoryTiers;
    const matched = tiers.find((tr) => effectiveMm >= tr.minMm) || tiers[tiers.length - 1];

    const pct = Math.min(100, Math.round((effectiveMm / 350) * 100));
    const calloutCls =
      matched.tier === 'optimal' || matched.tier === 'adequate'
        ? 'science'
        : matched.tier === 'borderline'
        ? 'warn'
        : 'danger';
    const barColor =
      matched.tier === 'optimal' || matched.tier === 'adequate'
        ? 'var(--pine)'
        : matched.tier === 'borderline'
        ? 'var(--amber)'
        : 'var(--coral)';

    ropaiResultEl.innerHTML = `
      <div class="callout ${calloutCls}" style="margin-top:0">
        <div class="flex-between mb-1">
          <strong>🌾 ${escapeHtml(t(matched.labelEn, matched.labelNe))}</strong>
          <span class="font-mono text-xs"><strong>${formatNumber(effectiveMm)} / 350 mm</strong> (${pct}%)</span>
        </div>
        <div class="meter-bar mb-1" style="height:10px">
          <div class="meter-fill" style="width:${pct}%;background:${barColor}"></div>
        </div>
        <p style="margin:0.35rem 0 0;color:var(--ink)">${escapeHtml(t(matched.guidanceEn, matched.guidanceNe))}</p>
        <div class="text-xs text-muted mt-1">
          ${escapeHtml(
            t(
              `Observed May–June rain: ${rain} mm · Target rainfed khet benchmark: 250–350 mm by Ashadh 15 (~June 29).`,
              `मापन मे–जुन वर्षा: ${rain} मिमि · आकाशे खेत लक्ष्य: असार १५ सम्म २५०–३५० मिमि।`
            )
          )}
        </div>
      </div>
    `;
  }

  ropaiSlider.addEventListener('input', updateRopaiCalculator);
  ropaiRegionSel.addEventListener('change', updateRopaiCalculator);
  ropaiIrrSel.addEventListener('change', updateRopaiCalculator);
  updateRopaiCalculator();

  // 5. Exports
  panel.querySelector('#btn-export-gauges-csv').addEventListener('click', () => {
    downloadCSV('nepal_dhm_river_gauges.csv', data.riverGauges, [
      'id',
      'basin',
      'river',
      'station',
      'districts',
      'province',
      'lat',
      'lon',
      'elevM',
      'warningLevelM',
      'dangerLevelM',
      'thresholdDisplay',
    ]);
  });
  panel.querySelector('#btn-export-gauges-json').addEventListener('click', () => {
    downloadJSON('nepal_monsoon_hydrology.json', data);
  });
}

/* ==========================================================================
   SUB-TAB 2: PRE-MONSOON WILDFIRE (DADHELO) & AIR QUALITY OBSERVATORY
   ========================================================================== */

async function renderFireAqiTab(panel, data) {
  const hotspotDistricts = new Set(
    data.monitoringRegions
      .filter((r) => r.category.includes('Fire'))
      .flatMap((r) => r.districts.map((d) => d.toLowerCase()))
  );
  const aqiCities = data.monitoringRegions.filter((r) => r.liveAqiPreset);

  panel.innerHTML = `
    <div class="callout warn" style="margin-top:0">
      <strong>🔥 ${escapeHtml(t('Nepal Pre-Monsoon Dadhelo (Wildfire) Benchmark — ICIMOD / DoFSC SERVIR-HKH', 'नेपाल प्रि-मनसुन डढेलो तथ्याङ्क — ICIMOD / वन विभाग SERVIR-HKH'))}:</strong>
      ${escapeHtml(
        t(
          `Peak fire window: ${data.dadheloBenchmarks.peakSeasonEn}. Severe wildfire seasons recorded ${data.dadheloBenchmarks.incidents2021} incidents in 2021 and ${data.dadheloBenchmarks.incidents2024} incidents in 2024 across dry Sal (Shorea robusta) Chure belts and Mid-Hill Chir Pine (Pinus roxburghii) forests.`,
          `उच्च डढेलो समय: ${data.dadheloBenchmarks.peakSeasonNe}। सन् २०२१ मा ६,००० भन्दा बढी र सन् २०२४ मा ५,००० भन्दा बढी वन डढेलोका घटना अभिलेख गरिएका छन्।`
        )
      )}
    </div>

    <div class="split-60-40">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Wildfire Corridors & Urban Air-Quality Bowls', 'डढेलो करिडोर र शहरी वायु गुणस्तर क्षेत्र'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('8 key Nepal monitoring zones · Click any marker to inspect or fetch live CAMS air quality', '८ प्रमुख निगरानी क्षेत्र · प्रत्यक्ष वायु गुणस्तर हेर्न मार्कर क्लिक गर्नुहोस्'))}</p>
          </div>
          <span class="badge badge-coral">${escapeHtml(t('Mar–May Peak', 'चैत–वैशाख उच्च'))}</span>
        </div>
        <div id="fire-aqi-map"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Live Open-Meteo CAMS Air Quality', 'प्रत्यक्ष Open-Meteo CAMS वायु गुणस्तर'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Keyless live hourly PM2.5, PM10, US AQI, O₃ & NO₂ across major Nepal cities', 'नेपालका प्रमुख शहरहरूको प्रत्यक्ष PM2.5, PM10 र US AQI'))}</p>
          </div>
          <span class="badge badge-green">LIVE CAMS</span>
        </div>

        <div class="flex-row mb-1">
          <button type="button" class="btn btn-primary btn-sm" id="btn-fetch-all-aqi">
            ⚡ ${escapeHtml(t('Fetch All 4 Cities Live', '४ शहरको प्रत्यक्ष AQI ल्याउनुहोस्'))}
          </button>
          ${aqiCities
            .map(
              (c) =>
                `<button type="button" class="btn btn-sm" data-aqi-city="${escapeHtml(c.id)}">${escapeHtml(c.name.split(' ')[0])}</button>`
            )
            .join('')}
        </div>

        <div id="live-aqi-cards">
          <div class="empty-state">
            <p style="margin-bottom:0.35rem"><strong>${escapeHtml(t('Click "Fetch All 4 Cities Live" for real-time CAMS AQI', 'प्रत्यक्ष CAMS AQI का लागि माथिको बटन थिच्नुहोस्'))}</strong></p>
            <p class="text-xs text-muted" style="margin:0">${escapeHtml(t('Monitors Kathmandu, Pokhara, Biratnagar & Nepalgunj via Open-Meteo Air Quality API.', 'काठमाडौं, पोखरा, विराटनगर र नेपालगञ्जको प्रत्यक्ष वायु गुणस्तर।'))}</p>
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2 mt-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('12-Month Bimodal Haze & Wildfire Seasonality', '१२-महिने डढेलो र वायु प्रदूषण मौसमी चक्र'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Winter thermal inversion (Dec–Feb) + Pre-monsoon Dadhelo spike (Mar–May) + Monsoon washout (Jul–Sep)', 'हिउँदे इन्भर्सन + चैत–वैशाख डढेलो धुवाँ + मनसुनी सफाइ'))}</p>
          </div>
          <span class="badge badge-muted">${escapeHtml(t('Curated Climatology', 'मौसमी आधार'))}</span>
        </div>
        <div id="fire-seasonality-chart"></div>
        <div class="grid-3 mt-2" style="gap:0.6rem">
          ${data.monthlySeasonality.regimes
            .map(
              (r) => `
              <div style="padding:0.6rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-elevated)">
                <div class="text-xs font-mono" style="color:var(--crimson);font-weight:700">${escapeHtml(r.months)}</div>
                <div style="font-size:0.82rem;font-weight:750;margin:0.15rem 0">${escapeHtml(t(r.labelEn, r.labelNe))}</div>
                <div class="text-xs text-muted">${escapeHtml(r.descEn)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('NASA FIRMS 24h Keyless CSV & OpenAQ v3 Feeds', 'NASA FIRMS २४ घण्टा CSV र OpenAQ v3 खुला एपीआई'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Direct open satellite active-fire feeds for researchers, automated scripts & GitHub Actions', 'अनुसन्धानकर्ता र स्वचालित स्क्रिप्टका लागि प्रत्यक्ष भू-उपग्रह डढेलो फिड'))}</p>
          </div>
          <span class="badge badge-indigo">Open Data</span>
        </div>

        <div style="display:flex;flex-direction:column;gap:0.5rem">
          ${data.openFeeds.nasaFirms24hCsv
            .map(
              (f) => `
              <div style="padding:0.6rem 0.75rem;border:1px solid var(--border);border-radius:var(--radius-sm);display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap">
                <div>
                  <div style="font-size:0.84rem;font-weight:750">🛰 ${escapeHtml(f.sensor)}</div>
                  <div class="text-xs text-muted">${escapeHtml(f.coverage)}</div>
                </div>
                <div class="flex-row">
                  <button type="button" class="btn btn-sm" data-copy-url="${escapeHtml(f.url)}">📋 ${escapeHtml(t('Copy URL', 'लिङ्क कपी'))}</button>
                  <a class="btn btn-sm" href="${escapeHtml(f.url)}" target="_blank" rel="noopener">CSV ↗</a>
                </div>
              </div>
            `
            )
            .join('')}
        </div>

        <div class="callout mt-2" style="margin-bottom:0.5rem">
          <strong>${escapeHtml(data.openFeeds.openAqV3.label)}:</strong>
          <code style="word-break:break-all">${escapeHtml(data.openFeeds.openAqV3.endpoint)}</code>
          <div class="flex-row mt-1">
            <button type="button" class="btn btn-sm" data-copy-url="${escapeHtml(data.openFeeds.openAqV3.endpoint)}">📋 ${escapeHtml(t('Copy OpenAQ v3 URL', 'OpenAQ लिङ्क कपी'))}</button>
            <span class="text-xs text-muted">${escapeHtml(data.openFeeds.openAqV3.authNote)}</span>
          </div>
        </div>

        <pre class="text-xs" style="margin-bottom:0"><code># NASA FIRMS 24h CSV, cut to the rectangle around Nepal. This still includes parts of
# India and Tibet; clip to data/geo/nepal_outline.json for Nepal alone.
import pandas as pd
df = pd.read_csv("${escapeHtml(data.openFeeds.nasaFirms24hCsv[0].url)}")
nepal = df[(df.latitude.between(26.347, 30.447)) & (df.longitude.between(80.058, 88.201))]
print(f"24h VIIRS detections in and around Nepal: {len(nepal)}")</code></pre>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('8 Priority Fire & Air-Quality Monitoring Regions', '८ प्रमुख डढेलो र वायु गुणस्तर निगरानी क्षेत्र'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Verified coordinates inside Nepal across Chure, Mid-Hill Pine, Valley Bowls, and Terai belts', 'चुरे, पहाडी सल्ला वन, उपत्यका र तराईका प्रमाणित निगरानी केन्द्रहरू'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-export-fire-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-export-fire-json">⬇ JSON</button>
        </div>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Region / Station', 'क्षेत्र / केन्द्र'))}</th>
              <th>${escapeHtml(t('Province', 'प्रदेश'))}</th>
              <th>${escapeHtml(t('Category', 'वर्ग'))}</th>
              <th>${escapeHtml(t('Peak Window', 'उच्च समय'))}</th>
              <th>${escapeHtml(t('Coordinates', 'निर्देशाङ्क'))}</th>
              <th>${escapeHtml(t('Primary Driver', 'मुख्य कारण'))}</th>
            </tr>
          </thead>
          <tbody>
            ${data.monitoringRegions
              .map(
                (r) => `
                <tr>
                  <td><strong>${escapeHtml(t(r.name, r.nameNe))}</strong></td>
                  <td>${escapeHtml(r.province)}</td>
                  <td><span class="badge ${r.category.includes('Fire') ? 'badge-coral' : 'badge-indigo'}">${escapeHtml(r.category)}</span></td>
                  <td class="font-mono text-xs">${escapeHtml(r.riskSeason)}</td>
                  <td class="font-mono text-xs">${r.lat.toFixed(3)}°N, ${r.lon.toFixed(3)}°E</td>
                  <td class="text-sm text-muted">${escapeHtml(r.driver)}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // 1. Fire & AQI Map
  await createNepalMap(panel.querySelector('#fire-aqi-map'), {
    colorByDistrict: (props) => {
      const dn = String(props.name || '').toLowerCase();
      if (hotspotDistricts.has(dn)) return 'rgba(201, 68, 50, 0.34)';
      if (['kathmandu', 'lalitpur', 'bhaktapur', 'kaski', 'morang'].includes(dn)) return 'rgba(57, 73, 137, 0.28)';
      return '#e7e4dc';
    },
    points: data.monitoringRegions.map((r) => {
      const isFire = r.category.includes('Fire');
      return {
        lat: r.lat,
        lon: r.lon,
        label: r.name.split(' (')[0].split(' ')[0],
        showLabel: true,
        color: isFire ? '#c94432' : '#394989',
        radius: isFire ? 6.5 : 6,
        tooltipHtml: `
          <strong>${escapeHtml(t(r.name, r.nameNe))}</strong><br>
          <span style="color:${isFire ? '#c94432' : '#394989'};font-weight:700">${escapeHtml(r.category)}</span> · ${escapeHtml(r.riskSeason)}<br>
          <span style="color:var(--ink-muted)">${escapeHtml(r.driver)}</span>
        `,
        onClick: () => fetchSingleOrMultiAqi([r]),
      };
    }),
    legend: [
      { color: '#c94432', label: t('Chure / Pine Wildfire Hotspot', 'चुरे / सल्ला वन डढेलो क्षेत्र') },
      { color: '#394989', label: t('Urban Bowl / Terai AQI Zone', 'शहरी / तराई वायु गुणस्तर केन्द्र') },
    ],
  });

  // 2. 12-Month Seasonality Chart
  panel.querySelector('#fire-seasonality-chart').innerHTML = renderLineChart({
    labels: data.monthlySeasonality.months,
    series: [
      {
        name: t('Wildfire Activity Index (0–100)', 'डढेलो सूचकाङ्क (०–१००)'),
        values: data.monthlySeasonality.wildfireRelativeIndex,
        color: '#c94432',
        fill: true,
      },
      {
        name: t('Valley PM2.5 Typical (µg/m³)', 'उपत्यका PM2.5 औसत'),
        values: data.monthlySeasonality.valleyPm25TypicalUgM3,
        color: '#394989',
      },
      {
        name: t('Terai PM2.5 Typical (µg/m³)', 'तराई PM2.5 औसत'),
        values: data.monthlySeasonality.teraiPm25TypicalUgM3,
        color: '#b86f09',
      },
    ],
    referenceLines: [
      { value: data.dadheloBenchmarks.nepalNaaqsPm2524h, label: 'Nepal NAAQS 24h (40 µg/m³)', color: '#b86f09' },
      { value: data.dadheloBenchmarks.whoPm25Guideline24h, label: 'WHO 24h (15 µg/m³)', color: '#1b5e43' },
    ],
    height: 255,
    yLabel: t('Index / PM2.5 (µg/m³)', 'सूचकाङ्क / PM2.5'),
    unit: '',
  });

  // 3. Live Open-Meteo CAMS AQI Fetcher
  const aqiCardsEl = panel.querySelector('#live-aqi-cards');

  function renderCachedAqiCards() {
    const entries = Object.values(uiState.liveAqiCache);
    if (!entries.length) return;
    aqiCardsEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:0.55rem">
        ${entries
          .map((item) => {
            if (item.error) {
              return `<div class="callout warn" style="margin:0"><strong>${escapeHtml(item.region.name)}:</strong> ${escapeHtml(item.error)}</div>`;
            }
            const cur = item.data?.current || {};
            const cls = classifyUsAqi(cur.us_aqi);
            return `
              <div style="padding:0.65rem 0.8rem;border:1px solid var(--border);border-left:4px solid ${cls.color};border-radius:var(--radius-sm);background:var(--surface-elevated)">
                <div class="flex-between">
                  <div>
                    <strong style="font-size:0.9rem">${escapeHtml(t(item.region.name, item.region.nameNe))}</strong>
                    <div class="text-xs text-muted">LIVE CAMS · ${escapeHtml(item.fetchedAt)}</div>
                  </div>
                  <div class="flex-row">
                    <span class="font-mono" style="font-size:1.1rem;font-weight:800;color:${cls.color}">AQI ${formatNumber(cur.us_aqi, 0)}</span>
                    <span class="badge ${cls.badge}">${escapeHtml(cls.label)}</span>
                  </div>
                </div>
                <div class="flex-row mt-1 text-xs font-mono text-muted" style="gap:0.85rem">
                  <span>PM2.5: <strong>${formatNumber(cur.pm2_5, 1)}</strong> µg/m³</span>
                  <span>PM10: <strong>${formatNumber(cur.pm10, 1)}</strong> µg/m³</span>
                  <span>O₃: <strong>${formatNumber(cur.ozone, 0)}</strong></span>
                  <span>NO₂: <strong>${formatNumber(cur.nitrogen_dioxide, 1)}</strong></span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  async function fetchSingleOrMultiAqi(regions) {
    aqiCardsEl.innerHTML = `<div class="empty-state">${escapeHtml(t('Fetching live Open-Meteo CAMS Air Quality…', 'प्रत्यक्ष Open-Meteo CAMS वायु गुणस्तर लोड हुँदैछ…'))}</div>`;
    const results = await Promise.allSettled(regions.map((r) => fetchOpenMeteoAQI(r.lat, r.lon)));
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    regions.forEach((r, idx) => {
      const res = results[idx];
      uiState.liveAqiCache[r.id] =
        res.status === 'fulfilled'
          ? { region: r, data: res.value, error: null, fetchedAt: stamp }
          : { region: r, data: null, error: res.reason?.message || 'Offline / API unavailable', fetchedAt: stamp };
    });
    renderCachedAqiCards();
  }

  panel.querySelector('#btn-fetch-all-aqi').addEventListener('click', () => fetchSingleOrMultiAqi(aqiCities));
  panel.querySelectorAll('[data-aqi-city]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = data.monitoringRegions.find((r) => r.id === btn.dataset.aqiCity);
      if (found) fetchSingleOrMultiAqi([found]);
    });
  });
  renderCachedAqiCards();

  // Copy buttons & Exports
  panel.querySelectorAll('[data-copy-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      copyText(btn.dataset.copyUrl, t('Feed URL copied to clipboard', 'एपीआई लिङ्क कपी भयो'));
    });
  });

  panel.querySelector('#btn-export-fire-csv').addEventListener('click', () => {
    downloadCSV('nepal_fire_aqi_regions.csv', data.monitoringRegions, [
      'id',
      'name',
      'province',
      'category',
      'riskSeason',
      'lat',
      'lon',
      'driver',
    ]);
  });
  panel.querySelector('#btn-export-fire-json').addEventListener('click', () => {
    downloadJSON('nepal_fire_aqi_observatory.json', data);
  });
}

/* ==========================================================================
   SUB-TAB 3: LANDSLIDE THRESHOLDS (DAHAL & HASEGAWA 2008) & HIGHWAY CORRIDORS
   ========================================================================== */

async function renderLandslideHighwayTab(panel, data, ctx) {
  const issueHref = generateGitHubIssueUrl('landslide-road-report.yml', '[Landslide/Road] ', {
    bs_date: ctx.bsToday?.isoBs ? `${ctx.bsToday.isoBs} BS` : '',
  });

  panel.innerHTML = `
    <div class="split-60-40">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Dahal & Hasegawa (2008) Interactive Landslide Threshold Simulator', 'दाहाल र हासेगावा (२००८) अन्तरक्रियात्मक पहिरो वर्षा सिमुलेटर'))}</h2>
            <p class="card-subtitle">
              ${escapeHtml(t('Empirical Nepal Himalaya threshold (193 landslides):', 'नेपाल हिमालय अनुभवजन्य सीमा (१९३ पहिरो):'))}
              <code>${escapeHtml(data.thresholds.dahalHasegawa2008.formulaText)}</code>
              · <a href="https://doi.org/${escapeHtml(data.thresholds.dahalHasegawa2008.doi)}" target="_blank" rel="noopener">DOI ↗</a>
            </p>
          </div>
          <span class="badge badge-crimson">${escapeHtml(t('24h Rule ≈ 144 mm', '२४ घण्टा ≈ १४४ मिमि'))}</span>
        </div>

        <div class="filter-bar">
          <div class="field" style="flex:1 1 200px">
            <label for="storm-rain-slider">${escapeHtml(t('Storm Rainfall Total (mm)', 'कुल वर्षा (मिमि)'))}: <strong id="storm-rain-readout">${formatNumber(uiState.stormRainMm, 1)} mm</strong></label>
            <input type="range" id="storm-rain-slider" min="10" max="600" step="1" value="${uiState.stormRainMm}" />
          </div>
          <div class="field" style="flex:0 0 115px;min-width:105px">
            <label for="storm-rain-num">${escapeHtml(t('Exact mm', 'मिमि'))}</label>
            <input type="number" id="storm-rain-num" min="1" max="800" step="0.5" value="${uiState.stormRainMm}" />
          </div>
          <div class="field" style="flex:1 1 200px">
            <label for="storm-dur-slider">${escapeHtml(t('Storm Duration D (hours)', 'वर्षा अवधि D (घण्टा)'))}: <strong id="storm-dur-readout">${formatNumber(uiState.stormDurationH)} h</strong></label>
            <input type="range" id="storm-dur-slider" min="1" max="168" step="1" value="${uiState.stormDurationH}" />
          </div>
          <div class="field" style="flex:0 0 105px;min-width:95px">
            <label for="storm-dur-num">${escapeHtml(t('Hours', 'घण्टा'))}</label>
            <input type="number" id="storm-dur-num" min="1" max="240" step="1" value="${uiState.stormDurationH}" />
          </div>
        </div>

        <div class="chip-row mb-1" id="storm-preset-chips">
          <span class="text-xs text-muted" style="align-self:center;font-weight:700">${escapeHtml(t('Load Real Storm:', 'वास्तविक घटना परीक्षण:'))}</span>
          ${data.stormBenchmarks
            .map(
              (ev) =>
                `<button type="button" class="chip" data-preset-rain="${ev.rainMm}" data-preset-dur="${ev.durationHours}" data-preset-label="${escapeHtml(ev.shortLabel)}">${escapeHtml(ev.shortLabel)} (${ev.rainMm}mm/${ev.durationHours}h)</button>`
            )
            .join('')}
        </div>

        <div id="landslide-verdict-box"></div>
        <div id="landslide-id-chart"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('High-Risk Nepal Highway Corridors', 'उच्च जोखिम नेपाली राजमार्ग करिडोर'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('6 lifeline corridors with bottlenecks, geology & Sept 2024 / Jan 2025 milestones', '६ प्रमुख राजमार्ग — अवरोध बिन्दु, भूगर्भ र पछिल्ला उपलब्धिहरू'))}</p>
          </div>
          <a class="btn btn-crimson btn-sm" href="${escapeHtml(issueHref)}" target="_blank" rel="noopener">
            🚧 ${escapeHtml(t('Report Road Blockage', 'सडक अवरोध रिपोर्ट'))}
          </a>
        </div>

        <div class="chip-row mb-1" id="corridor-filter-chips">
          <button type="button" class="chip${uiState.selectedCorridorId === 'all' ? ' active' : ''}" data-corridor="all">${escapeHtml(t('All 6 Corridors', 'सबै ६ राजमार्ग'))}</button>
          ${data.highwayCorridors
            .map(
              (c) =>
                `<button type="button" class="chip${uiState.selectedCorridorId === c.id ? ' active' : ''}" data-corridor="${escapeHtml(c.id)}">${escapeHtml(c.name.split(' (')[0])}</button>`
            )
            .join('')}
        </div>

        <div id="highway-corridor-map"></div>

        <div class="flex-row mt-2">
          <button type="button" class="btn btn-sm btn-monsoon" id="btn-fetch-coolr">
            🛰 ${escapeHtml(t('Fetch NASA COOLR Nepal Landslides', 'NASA COOLR पहिरो डाटा ल्याउनुहोस्'))}
          </button>
          <button type="button" class="btn btn-sm" id="btn-fetch-bipad">
            📡 ${escapeHtml(t('Fetch Live BIPAD Incidents', 'प्रत्यक्ष BIPAD घटना ल्याउनुहोस्'))}
          </button>
        </div>
        <div id="live-hazard-feed-box" class="mt-1"></div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('6 Priority Highway Corridor Geotechnical Dossiers', '६ प्रमुख राजमार्ग भूगर्भीय जोखिम विवरण'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Including the January 2025 1,126 m Siddhababa Tunnel breakthrough and September 2024 extreme monsoon impacts', 'जनवरी २०२५ को १,१२६ मिटर सिद्धबाबा सुरुङ ब्रेकथ्रु र सेप्टेम्बर २०२४ को बाढी-पहिरो प्रभाव सहित'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-export-highways-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-export-highways-json">⬇ JSON</button>
        </div>
      </div>
      <div class="grid-3">
        ${data.highwayCorridors
          .map((c) => {
            const badgeCls = c.riskLevel.includes('Extreme')
              ? 'badge-crimson'
              : c.riskLevel.includes('Tunnel')
              ? 'badge-amber'
              : 'badge-coral';
            return `
              <article style="padding:0.85rem;border:1px solid var(--border);border-top:3px solid ${c.color};border-radius:var(--radius-sm);background:var(--surface-elevated)">
                <div class="flex-between mb-1">
                  <strong style="font-size:0.9rem">${escapeHtml(t(c.name, c.nameNe))}</strong>
                  <span class="badge ${badgeCls}">${escapeHtml(c.riskLevel)}</span>
                </div>
                <div class="text-xs text-muted mb-1">${escapeHtml(c.riverValley)} · ${formatNumber(c.lengthKm)} km</div>
                <p class="text-xs" style="margin-bottom:0.45rem"><strong>${escapeHtml(t('Geology', 'भूगर्भ'))}:</strong> ${escapeHtml(c.geology)}</p>
                <p class="text-xs" style="margin-bottom:0.45rem"><strong>${escapeHtml(t('Bottlenecks', 'अवरोध बिन्दु'))}:</strong> ${escapeHtml(c.keyBottlenecks.join(' · '))}</p>
                <p class="text-xs" style="margin-bottom:0;color:var(--ink)"><strong>${escapeHtml(t('Recent Milestone / Event', 'पछिल्लो घटना / उपलब्धि'))}:</strong> ${escapeHtml(c.recentMilestone)}</p>
              </article>
            `;
          })
          .join('')}
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Verified Extreme Storm Benchmarks vs. Dahal & Hasegawa (2008)', 'प्रमाणित अतिवृष्टि घटनाहरू बनाम दाहाल र हासेगावा (२००८) सीमा'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Sept 2024 Kathmandu/Lalitpur/Makwanpur record cloudbursts, 1993 Tistung extreme & safe reference', 'सेप्टेम्बर २०२४ को कीर्तिमानी वर्षा, १९९३ टिस्टुङ अतिवृष्टि र सामान्य वर्षा तुलना'))}</p>
        </div>
        <button type="button" class="btn btn-sm" id="btn-export-storms-csv">⬇ ${escapeHtml(t('Export Storms CSV', 'वर्षा CSV निर्यात'))}</button>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Event', 'घटना'))}</th>
              <th>${escapeHtml(t('Date', 'मिति'))}</th>
              <th>${escapeHtml(t('Rain (mm)', 'वर्षा (मिमि)'))}</th>
              <th>${escapeHtml(t('Duration', 'अवधि'))}</th>
              <th>${escapeHtml(t('Mean I (mm/h)', 'औसत तीव्रता'))}</th>
              <th>${escapeHtml(t('Threshold I_crit', 'सीमा I_crit'))}</th>
              <th>${escapeHtml(t('Status', 'अवस्था'))}</th>
              <th>${escapeHtml(t('Impact Notes', 'प्रभाव विवरण'))}</th>
            </tr>
          </thead>
          <tbody>
            ${data.stormBenchmarks
              .map((ev) => {
                const meanI = ev.rainMm / ev.durationHours;
                const critI = dahalThresholdIntensity(ev.durationHours);
                const ratio = meanI / critI;
                const ex = meanI >= critI;
                return `
                  <tr>
                    <td><strong>${escapeHtml(ev.name)}</strong></td>
                    <td class="font-mono text-xs">${escapeHtml(ev.date)}</td>
                    <td class="font-mono"><strong>${formatNumber(ev.rainMm, 1)}</strong></td>
                    <td class="font-mono">${formatNumber(ev.durationHours)} h</td>
                    <td class="font-mono">${meanI.toFixed(2)}</td>
                    <td class="font-mono">${critI.toFixed(2)}</td>
                    <td><span class="badge ${ex ? 'badge-crimson' : 'badge-green'}">${ex ? `${ratio.toFixed(1)}× EXCEEDED` : 'BELOW'}</span></td>
                    <td class="text-sm text-muted">${escapeHtml(ev.note)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // 1. Interactive Dahal & Hasegawa Simulator
  const rainSlider = panel.querySelector('#storm-rain-slider');
  const rainNum = panel.querySelector('#storm-rain-num');
  const durSlider = panel.querySelector('#storm-dur-slider');
  const durNum = panel.querySelector('#storm-dur-num');
  const rainOut = panel.querySelector('#storm-rain-readout');
  const durOut = panel.querySelector('#storm-dur-readout');
  const verdictBox = panel.querySelector('#landslide-verdict-box');
  const idChartBox = panel.querySelector('#landslide-id-chart');
  let activeTestLabel = t('Your Test Storm', 'परीक्षण वर्षा');

  function updateSimulator() {
    const rain = Math.max(1, Number(uiState.stormRainMm) || 1);
    const dur = Math.max(1, Number(uiState.stormDurationH) || 1);
    rainOut.textContent = `${formatNumber(rain, 1)} mm`;
    durOut.textContent = `${formatNumber(dur)} h`;

    const intensity = rain / dur;
    const critI = dahalThresholdIntensity(dur);
    const critRain = critI * dur;
    const ratio = intensity / critI;
    const exceeded = intensity >= critI;
    const jicaWarn = dur >= 24 && dur <= 48 && rain >= 200;

    verdictBox.innerHTML = `
      <div class="callout ${exceeded ? 'danger' : 'science'}" style="margin-top:0.25rem">
        <div class="flex-between">
          <strong>${
            exceeded
              ? `⚠ ${escapeHtml(t('HIGH LANDSLIDE EXCEEDANCE ZONE', 'उच्च पहिरो जोखिम क्षेत्र पार'))} (${ratio.toFixed(2)}×)`
              : `✓ ${escapeHtml(t('BELOW REGIONAL THRESHOLD', 'क्षेत्रीय पहिरो सीमाभन्दा कम'))} (${ratio.toFixed(2)}×)`
          }</strong>
          <span class="badge ${exceeded ? 'badge-crimson' : 'badge-green'}">I = ${intensity.toFixed(2)} mm/h vs I_crit = ${critI.toFixed(2)} mm/h</span>
        </div>
        <p class="text-xs" style="margin:0.4rem 0 0;color:var(--ink)">
          ${escapeHtml(
            t(
              `At duration D = ${dur} h, Dahal & Hasegawa (2008) threshold is ${critRain.toFixed(1)} mm total (${critI.toFixed(2)} mm/h). Your test storm (${rain} mm / ${dur} h) is ${exceeded ? 'ABOVE' : 'BELOW'} the regional exceedance curve.`,
              `${dur} घण्टा अवधिका लागि दाहाल र हासेगावा (२००८) सीमा ${critRain.toFixed(1)} मिमि (${critI.toFixed(2)} मिमि/घण्टा) हो। तपाईंको परीक्षण वर्षा (${rain} मिमि) यो सीमा भन्दा ${exceeded ? 'माथि' : 'तल'} छ।`
            )
          )}
          ${
            jicaWarn
              ? ` <strong>${escapeHtml(t('JICA Narayangadh–Mugling Alert: >200 mm in 24–48h after antecedent rain signals extreme gorge rockfall/debris-flow hazard!', 'JICA नारायणगढ–मुग्लिन सतर्कता: २०० मिमि भन्दा बढी वर्षाले गम्भीर पहिरो जोखिम जनाउँछ!'))}</strong>`
              : ''
          }
        </p>
      </div>
    `;

    idChartBox.innerHTML = renderLandslideIDChart({
      events: data.stormBenchmarks,
      userPoint: {
        rainMm: rain,
        durationHours: dur,
        label: activeTestLabel,
      },
    });
  }

  function syncStormInputs(rain, dur, label) {
    uiState.stormRainMm = rain;
    uiState.stormDurationH = dur;
    if (label) activeTestLabel = label;
    rainSlider.value = Math.min(600, Math.max(10, rain));
    rainNum.value = rain;
    durSlider.value = Math.min(168, Math.max(1, dur));
    durNum.value = dur;
    updateSimulator();
  }

  rainSlider.addEventListener('input', () => syncStormInputs(Number(rainSlider.value), uiState.stormDurationH, t('Test Storm', 'परीक्षण वर्षा')));
  rainNum.addEventListener('input', () => syncStormInputs(Number(rainNum.value) || 1, uiState.stormDurationH, t('Test Storm', 'परीक्षण वर्षा')));
  durSlider.addEventListener('input', () => syncStormInputs(uiState.stormRainMm, Number(durSlider.value), t('Test Storm', 'परीक्षण वर्षा')));
  durNum.addEventListener('input', () => syncStormInputs(uiState.stormRainMm, Number(durNum.value) || 1, t('Test Storm', 'परीक्षण वर्षा')));

  panel.querySelectorAll('#storm-preset-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      syncStormInputs(
        Number(chip.dataset.presetRain),
        Number(chip.dataset.presetDur),
        chip.dataset.presetLabel
      );
    });
  });

  updateSimulator();

  // 2. Interactive Highway Corridor Map
  const corridorDistricts = new Set(
    data.highwayCorridors.flatMap((c) => c.districts.map((d) => d.toLowerCase()))
  );

  function buildCorridorMapLayers(coolrFeatures = []) {
    const visibleCorridors =
      uiState.selectedCorridorId === 'all'
        ? data.highwayCorridors
        : data.highwayCorridors.filter((c) => c.id === uiState.selectedCorridorId);

    const lines = visibleCorridors.map((c) => ({
      coords: c.coords,
      label: c.name,
      color: c.color,
      width: uiState.selectedCorridorId === 'all' ? 3.2 : 4.6,
      dashed: false,
      tooltipHtml: `
        <strong>${escapeHtml(t(c.name, c.nameNe))}</strong><br>
        <span style="color:${c.color};font-weight:700">${escapeHtml(c.riskLevel)}</span> · ${formatNumber(c.lengthKm)} km<br>
        <span style="color:var(--ink-muted)">${escapeHtml(c.recentMilestone)}</span>
      `,
    }));

    const points = [
      ...visibleCorridors.map((c) => ({
        lat: c.hotspotMarker.lat,
        lon: c.hotspotMarker.lon,
        label: c.hotspotMarker.label,
        showLabel: true,
        color: c.color,
        radius: 5.5,
        tooltipHtml: `
          <strong>${escapeHtml(c.hotspotMarker.label)}</strong><br>
          ${escapeHtml(c.name)}<br>
          <span style="color:var(--ink-muted)">${escapeHtml(c.geology)}</span>
        `,
      })),
      ...coolrFeatures.map((feat) => {
        const p = feat.properties || {};
        const lat = Number(p.latitude ?? feat.geometry?.coordinates?.[1]);
        const lon = Number(p.longitude ?? feat.geometry?.coordinates?.[0]);
        return {
          lat,
          lon,
          label: p.event_title || 'COOLR Landslide',
          showLabel: false,
          color: '#0f6e8c',
          radius: 4.5,
          tooltipHtml: `
            <strong>🛰 NASA COOLR: ${escapeHtml(p.event_title || 'Landslide')}</strong><br>
            ${escapeHtml(formatDateSafe(p.event_date))} · ${escapeHtml(p.landslide_trigger || 'Unknown trigger')}<br>
            ${p.fatality_count ? `Fatalities: ${formatNumber(p.fatality_count)}` : ''}
          `,
        };
      }),
    ];

    return { lines, points };
  }

  const initialCoolr = uiState.coolrCache?.features || [];
  const initialLayers = buildCorridorMapLayers(initialCoolr);

  const highwayMap = await createNepalMap(panel.querySelector('#highway-corridor-map'), {
    colorByDistrict: (props) => {
      const dn = String(props.name || '').toLowerCase();
      return corridorDistricts.has(dn) ? 'rgba(184, 50, 62, 0.16)' : '#eceae2';
    },
    lines: initialLayers.lines,
    points: initialLayers.points,
    legend: [
      { color: '#b8323e', label: t('Extreme Risk Highway', 'अति उच्च जोखिम राजमार्ग') },
      { color: '#b86f09', label: t('Siddhababa (Tunnel Mitigating)', 'सिद्धबाबा (सुरुङ प्रगति)') },
      { color: '#0f6e8c', label: t('Karnali / Live COOLR Points', 'कर्णाली / NASA COOLR बिन्दु') },
    ],
  });

  panel.querySelectorAll('#corridor-filter-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      uiState.selectedCorridorId = chip.dataset.corridor;
      panel.querySelectorAll('#corridor-filter-chips .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      const layers = buildCorridorMapLayers(uiState.coolrCache?.features || []);
      highwayMap.update(layers);
    });
  });

  // 3. Live NASA COOLR & BIPAD Portal Fetchers
  const feedBox = panel.querySelector('#live-hazard-feed-box');

  panel.querySelector('#btn-fetch-coolr').addEventListener('click', async () => {
    feedBox.innerHTML = `<div class="callout">${escapeHtml(t('Querying NASA Global Landslide Catalog (COOLR) for Nepal…', 'NASA COOLR नेपाल पहिरो डाटा लोड हुँदैछ…'))}</div>`;
    try {
      const geo = await fetchCoolrNepal(25);
      const validFeatures = (geo?.features || []).filter((f) => {
        const lat = Number(f.properties?.latitude ?? f.geometry?.coordinates?.[1]);
        const lon = Number(f.properties?.longitude ?? f.geometry?.coordinates?.[0]);
        return isInsideNepal(lat, lon);
      });
      uiState.coolrCache = { features: validFeatures };
      highwayMap.update(buildCorridorMapLayers(validFeatures));

      feedBox.innerHTML = `
        <div class="callout science">
          <strong>🛰 NASA COOLR Live:</strong> ${escapeHtml(t(`Plotted ${validFeatures.length} verified Nepal catalog landslides on map above.`, `${validFeatures.length} प्रमाणित पहिरो बिन्दु नक्सामा देखाइयो।`))}
        </div>
        <div class="data-table-wrap" style="max-height:200px;overflow-y:auto">
          <table class="data-table">
            <thead><tr><th>${escapeHtml(t('Event', 'घटना'))}</th><th>${escapeHtml(t('Date', 'मिति'))}</th><th>${escapeHtml(t('Trigger', 'कारण'))}</th></tr></thead>
            <tbody>
              ${validFeatures
                .slice(0, 10)
                .map(
                  (f) => `
                  <tr>
                    <td class="text-xs"><strong>${escapeHtml(f.properties?.event_title || 'Landslide')}</strong></td>
                    <td class="font-mono text-xs">${escapeHtml(formatDateSafe(f.properties?.event_date))}</td>
                    <td class="text-xs text-muted">${escapeHtml(f.properties?.landslide_trigger || '—')}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      feedBox.innerHTML = `
        <div class="callout warn">
          <strong>${escapeHtml(t('NASA COOLR fetch unavailable (offline/CORS)', 'NASA COOLR जडान असफल'))}:</strong>
          ${escapeHtml(err.message || 'Network error')}.
          <a href="https://gpm.nasa.gov/landslides/" target="_blank" rel="noopener">${escapeHtml(t('Open NASA Landslides Portal ↗', 'NASA पोर्टल खोल्नुहोस् ↗'))}</a>
        </div>
      `;
    }
  });

  panel.querySelector('#btn-fetch-bipad').addEventListener('click', async () => {
    feedBox.innerHTML = `<div class="callout">${escapeHtml(t('Connecting to Nepal NDRRMA BIPAD Portal API…', 'नेपाल बिपद पोर्टल (BIPAD) एपीआई जडान हुँदैछ…'))}</div>`;
    try {
      const res = await fetchBipadNepal('incident', 'limit=12&ordering=-incident_on');
      const items = Array.isArray(res) ? res : res?.results || [];
      uiState.bipadCache = items;
      if (!items.length) {
        feedBox.innerHTML = `<div class="callout">${escapeHtml(t('BIPAD API responded with 0 incidents in query window.', 'कुनै घटना फेला परेन।'))}</div>`;
        return;
      }
      feedBox.innerHTML = `
        <div class="callout science">
          <strong>📡 BIPAD Portal Live (${items.length} recent incidents):</strong>
        </div>
        <div class="data-table-wrap" style="max-height:210px;overflow-y:auto">
          <table class="data-table">
            <thead><tr><th>${escapeHtml(t('Incident', 'घटना'))}</th><th>${escapeHtml(t('Date', 'मिति'))}</th><th>${escapeHtml(t('Location', 'स्थान'))}</th></tr></thead>
            <tbody>
              ${items
                .slice(0, 10)
                .map(
                  (it) => `
                  <tr>
                    <td class="text-xs"><strong>${escapeHtml(it.title || it.titleNe || 'Incident')}</strong></td>
                    <td class="font-mono text-xs">${escapeHtml(formatDateSafe(it.incidentOn))}</td>
                    <td class="text-xs text-muted">${escapeHtml(it.streetAddress || 'Nepal')}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      feedBox.innerHTML = `
        <div class="callout warn">
          <strong>${escapeHtml(t('BIPAD Portal Live API unavailable from browser (CORS/timeout)', 'ब्राउजरबाट BIPAD एपीआई उपलब्ध भएन'))}:</strong>
          ${escapeHtml(err.message || 'Network/CORS blocked')}.
          ${escapeHtml(t('Inspect official real-time disaster alerts directly on', 'आधिकारिक प्रत्यक्ष विपद् सूचना हेर्नुहोस्:'))}
          <a href="https://bipadportal.gov.np/" target="_blank" rel="noopener">bipadportal.gov.np ↗</a>
        </div>
      `;
    }
  });

  // 4. Exports
  panel.querySelector('#btn-export-highways-csv').addEventListener('click', () => {
    downloadCSV('nepal_high_risk_highways.csv', data.highwayCorridors, [
      'id',
      'name',
      'riskLevel',
      'lengthKm',
      'riverValley',
      'geology',
      'keyBottlenecks',
      'recentMilestone',
    ]);
  });
  panel.querySelector('#btn-export-highways-json').addEventListener('click', () => {
    downloadJSON('nepal_landslides_highways.json', data);
  });
  panel.querySelector('#btn-export-storms-csv').addEventListener('click', () => {
    downloadCSV('nepal_extreme_storm_benchmarks.csv', data.stormBenchmarks, [
      'id',
      'name',
      'date',
      'district',
      'rainMm',
      'durationHours',
      'note',
    ]);
  });
}

/* ==========================================================================
   SUB-TAB 4: MICROCLIMATE (20x RAIN SHADOW) & HIMALAYAN CRYOSPHERE / EDW
   ========================================================================== */

async function renderMicroclimateCryosphereTab(panel, data) {
  const lumle = data.climateStations.find((s) => s.id === 'lumle');
  const jomsom = data.climateStations.find((s) => s.id === 'jomsom');
  const cryo = data.cryosphereBenchmarks;

  panel.innerHTML = `
    <div class="card" style="border-top:4px solid var(--monsoon)">
      <div class="card-header">
        <div>
          <h2 class="card-title">⛰ ${escapeHtml(t('The 20× Himalayan Rain-Shadow Phenomenon: Lumle (#814) vs. Jomsom (#601)', '२० गुणा हिमाली वृष्टिछाया चमत्कार: लुम्ले (#८१४) बनाम जोमसोम (#६०१)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t(data.rainShadowSpotlight.summaryEn, data.rainShadowSpotlight.summaryNe))}</p>
        </div>
        <span class="badge badge-teal">${escapeHtml(data.rainShadowSpotlight.displayRatio)} ${escapeHtml(t('Drop in ~54 km', 'गिरावट (~५४ किमी भित्र)'))}</span>
      </div>

      <div class="grid-3">
        <div style="padding:0.9rem;border-radius:var(--radius-sm);background:var(--monsoon-soft);border:1px solid var(--monsoon)">
          <div class="text-xs font-mono" style="font-weight:700;color:var(--monsoon)">DHM ${escapeHtml(lumle.dhmId)} · ${formatNumber(lumle.elevM)} m · WINDWARD</div>
          <h3 style="margin:0.2rem 0">${escapeHtml(t(lumle.name, lumle.nameNe))} (${escapeHtml(lumle.district)})</h3>
          <div style="font-size:1.75rem;font-weight:850;color:var(--monsoon);line-height:1.1">${formatNumber(lumle.annualRainMm)} mm/yr</div>
          <div class="text-xs text-muted mt-1">${escapeHtml(lumle.feature)}</div>
        </div>

        <div style="padding:0.9rem;border-radius:var(--radius-sm);background:var(--amber-soft);border:1px solid var(--amber)">
          <div class="text-xs font-mono" style="font-weight:700;color:var(--amber)">DHM ${escapeHtml(jomsom.dhmId)} · ${formatNumber(jomsom.elevM)} m · RAIN SHADOW</div>
          <h3 style="margin:0.2rem 0">${escapeHtml(t(jomsom.name, jomsom.nameNe))} (${escapeHtml(jomsom.district)})</h3>
          <div style="font-size:1.75rem;font-weight:850;color:var(--amber);line-height:1.1">${formatNumber(jomsom.annualRainMm)} mm/yr</div>
          <div class="text-xs text-muted mt-1">${escapeHtml(jomsom.feature)}</div>
        </div>

        <div style="padding:0.9rem;border-radius:var(--radius-sm);background:var(--indigo-soft);border:1px solid var(--indigo)">
          <div class="text-xs font-mono" style="font-weight:700;color:var(--indigo)">EVEREST / KHUMBU VALLEY GRADIENT</div>
          <h3 style="margin:0.2rem 0">${escapeHtml(t('Lukla → Namche → Pyramid', 'लुक्ला → नाम्चे → पिरामिड'))}</h3>
          <div class="text-xs" style="display:flex;flex-direction:column;gap:0.3rem;margin-top:0.4rem">
            ${data.everestRainGradient
              .map(
                (st) =>
                  `<div><strong>${escapeHtml(st.station)}</strong> (${formatNumber(st.elevM)} m): <span class="font-mono" style="font-weight:700">${formatNumber(st.annualRainMm)} mm</span></div>`
              )
              .join('')}
          </div>
          <div class="text-xs text-muted mt-1">${escapeHtml(t('~50% rainfall drop from Lukla (2,860 m) to Namche (3,440 m), falling to ~500 mm at NCO-P (5,050 m).', 'लुक्लाबाट नाम्चे पुग्दा ५०% वर्षा घट्छ र पिरामिडमा करिब ५०० मिमि मात्र रहन्छ।'))}</div>
        </div>
      </div>
    </div>

    <div class="split-60-40 mt-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('8 Verified DHM & Khumbu Climate Stations', '८ प्रमाणित DHM र खुम्बु जलवायु केन्द्र'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Spanning 72 m (Biratnagar) to 5,050 m (Khumbu Pyramid NCO-P) · Plus Imja Tsho & Tsho Rolpa PDGLs', '७२ मि (विराटनगर) देखि ५,०५० मि (खुम्बु पिरामिड) सम्मका केन्द्र र इम्जा/छो रोल्पा हिमताल'))}</p>
          </div>
          <span class="badge badge-indigo">72 m → 5,050 m</span>
        </div>
        <div id="microclimate-station-map"></div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Station Precipitation & Thermal Contrast', 'केन्द्र अनुसार वर्षा र तापक्रम तुलना'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Compare annual rainfall (mm) or summer/winter temperature extremes', 'वार्षिक वर्षा वा गर्मी/जाडो तापक्रम तुलना गर्नुहोस्'))}</p>
          </div>
          <div class="chip-row">
            <button type="button" class="chip${uiState.microChartMode === 'rain' ? ' active' : ''}" data-micro-mode="rain">${escapeHtml(t('Rainfall (mm)', 'वर्षा (मिमि)'))}</button>
            <button type="button" class="chip${uiState.microChartMode === 'temp' ? ' active' : ''}" data-micro-mode="temp">${escapeHtml(t('Summer Max °C', 'अधिकतम तापक्रम'))}</button>
          </div>
        </div>
        <div id="microclimate-bar-chart"></div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">❄ ${escapeHtml(t('Elevation-Dependent Warming (EDW) & Himalayan Cryosphere Dossier', 'उचाइ-आधारित तापक्रम वृद्धि (EDW) र हिमाली हिमनदी दस्तावेज'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Verified peer-reviewed and agency syntheses from DHM (2017), ICIMOD HI-WISE (2023), Bajracharya et al. (2014), and ICIMOD & UNDP (2020)', 'DHM (२०१७), ICIMOD HI-WISE (२०२३), र ICIMOD/UNDP (२०२०) का प्रमाणित वैज्ञानिक निष्कर्ष'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-export-micro-csv">⬇ ${escapeHtml(t('Stations CSV', 'केन्द्र CSV'))}</button>
          <button type="button" class="btn btn-sm" id="btn-export-micro-json">⬇ ${escapeHtml(t('Full JSON', 'पूर्ण JSON'))}</button>
        </div>
      </div>

      <div class="grid-2">
        <article class="card" style="background:var(--surface-elevated);margin:0">
          <div class="flex-between mb-1">
            <h3 style="margin:0">📈 ${escapeHtml(t('Elevation-Dependent Warming (DHM 2017)', 'उचाइ-आधारित तापक्रम वृद्धि (DHM २०१७)'))}</h3>
            <span class="badge badge-crimson">+0.56 °C/decade</span>
          </div>
          <p class="text-sm">${escapeHtml(cryo.edwDhm2017.summary)}</p>
          ${renderBarChart({
            items: [
              { label: t('Terai Plains Tmax Trend', 'तराई अधिकतम तापक्रम वृद्धि'), value: 0.021, displayValue: '+0.021 °C/yr', color: '#1b5e43' },
              { label: t('All-Nepal Mean Tmax Trend (1971–2014)', 'नेपाल औसत वृद्धि (१९७१–२०१४)'), value: 0.056, displayValue: '+0.056 °C/yr', color: '#b86f09' },
              { label: t('Manang High Mountain Tmax Trend', 'मनाङ उच्च हिमाली वृद्धि'), value: 0.103, displayValue: '+0.086–0.12 °C/yr', color: '#b8323e' },
            ],
            maxVal: 0.12,
          })}
        </article>

        <article class="card" style="background:var(--surface-elevated);margin:0">
          <div class="flex-between mb-1">
            <h3 style="margin:0">🧊 ${escapeHtml(t('Accelerated HKH Glacier Melt (ICIMOD HI-WISE 2023)', 'तीव्र हिमनदी पग्लिने क्रम (ICIMOD HI-WISE २०२३)'))}</h3>
            <span class="badge badge-coral">65% Faster</span>
          </div>
          <p class="text-sm">${escapeHtml(cryo.hiWise2023.summary)}</p>
          <div class="grid-3" style="gap:0.5rem">
            <div style="padding:0.55rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
              <div class="text-xs text-muted">2000–2009 → 2010–2019</div>
              <div class="font-mono" style="font-weight:800;color:var(--crimson)">-0.17 → -0.28</div>
              <div class="text-xs text-muted">m w.e./yr (+65%)</div>
            </div>
            <div style="padding:0.55rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
              <div class="text-xs text-muted">4,500–6,000 m Band</div>
              <div class="font-mono" style="font-weight:800;color:var(--indigo)">78%</div>
              <div class="text-xs text-muted">HKH Glacier Area</div>
            </div>
            <div style="padding:0.55rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
              <div class="text-xs text-muted">High-Emissions 2100</div>
              <div class="font-mono" style="font-weight:800;color:var(--coral)">Up to 80%</div>
              <div class="text-xs text-muted">Projected Loss</div>
            </div>
          </div>
        </article>

        <article class="card" style="background:var(--surface-elevated);margin:0">
          <div class="flex-between mb-1">
            <h3 style="margin:0">🏔 ${escapeHtml(t('Nepal Glaciers & Yala Benchmark (Langtang)', 'नेपाल हिमनदी र याला हिमनदी (लाङटाङ)'))}</h3>
            <span class="badge badge-amber">3,808 Glaciers</span>
          </div>
          <p class="text-sm">${escapeHtml(cryo.glacierInventoryAndYala.summary)}</p>
          <ul class="text-xs text-muted" style="margin:0.25rem 0 0;padding-left:1.15rem">
            <li><strong>Bajracharya et al. (2014):</strong> 3,808 Nepal glaciers lost <strong>24% area</strong> between 1977 and 2010.</li>
            <li><strong>Yala Glacier (Langtang):</strong> Shrunk <strong>36% to 70%</strong>; projected to <strong>vanish by the 2040s</strong>.</li>
            <li><strong>Langtang Snowline Rise:</strong> <strong>+2.24 m/yr</strong> (&gt;22 m/decade) upward snowline migration.</li>
          </ul>
        </article>

        <article class="card" style="background:var(--surface-elevated);margin:0">
          <div class="flex-between mb-1">
            <h3 style="margin:0">🌊 ${escapeHtml(t('Glacial Lakes & 47 PDGLs (ICIMOD & UNDP 2020)', 'हिमताल र ४७ जोखिमपूर्ण हिमताल (ICIMOD/UNDP २०२०)'))}</h3>
            <span class="badge badge-crimson">2,070 Lakes</span>
          </div>
          <p class="text-sm">
            ${escapeHtml(
              t(
                '2,070 glacial lakes mapped in Nepal. Of 47 Potentially Dangerous Glacial Lakes (PDGLs) threatening Nepalese basins: 21 lie inside Nepal, 25 lie in Tibet (China) draining southward into Nepal, and 1 lies in India.',
                'नेपालमा २,०७० हिमताल पहिचान गरिएका छन्। नेपाललाई जोखिम पुर्‍याउने ४७ हिमतालमध्ये २१ नेपालभित्र, २५ तिब्बतमा (नेपालतर्फ बग्ने) र १ भारतमा पर्दछन्।'
              )
            )}
          </p>
          <div style="display:flex;flex-direction:column;gap:0.4rem">
            ${cryo.glacialLakesPdgl.flagshipLakes
              .map(
                (lk) => `
                <div class="text-xs" style="padding:0.45rem 0.6rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
                  <strong>${escapeHtml(lk.name)}</strong> (${escapeHtml(lk.district)}, ${formatNumber(lk.elevM)} m · ${escapeHtml(lk.basin)}): ${escapeHtml(lk.status)}
                </div>
              `
              )
              .join('')}
          </div>
        </article>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Verified Climate Station Reference Table', 'प्रमाणित जलवायु केन्द्र तालिका'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Annual rainfall normals, elevation, summer max / winter min temperatures & microclimate signatures', 'वार्षिक वर्षा, उचाइ, अधिकतम/न्यूनतम तापक्रम र सूक्ष्म जलवायु विशेषता'))}</p>
        </div>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Station (ID)', 'केन्द्र'))}</th>
              <th>${escapeHtml(t('Zone', 'क्षेत्र'))}</th>
              <th>${escapeHtml(t('Elevation', 'उचाइ'))}</th>
              <th>${escapeHtml(t('Annual Rain', 'वार्षिक वर्षा'))}</th>
              <th>${escapeHtml(t('Summer Max', 'गर्मी अधिकतम'))}</th>
              <th>${escapeHtml(t('Winter Min', 'जाडो न्यूनतम'))}</th>
              <th>${escapeHtml(t('Microclimate Signature', 'सूक्ष्म जलवायु विशेषता'))}</th>
            </tr>
          </thead>
          <tbody>
            ${data.climateStations
              .map(
                (s) => `
                <tr>
                  <td><strong>${escapeHtml(t(s.name, s.nameNe))}</strong> <span class="text-xs font-mono text-muted">${escapeHtml(s.dhmId)}</span></td>
                  <td><span class="badge badge-muted">${escapeHtml(s.zone)}</span></td>
                  <td class="font-mono">${formatNumber(s.elevM)} m</td>
                  <td class="font-mono"><strong>${formatNumber(s.annualRainMm)} mm</strong><div class="text-xs text-muted">${escapeHtml(s.rainRange)}</div></td>
                  <td class="font-mono">${formatNumber(s.summerMaxC)} °C</td>
                  <td class="font-mono">${formatNumber(s.winterMinC)} °C</td>
                  <td class="text-sm text-muted">${escapeHtml(s.feature)}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  // 1. Station & PDGL Map
  const rainColor = (mm) => {
    if (mm >= 3500) return '#0f6e8c';
    if (mm >= 1400) return '#1b5e43';
    if (mm >= 700) return '#b86f09';
    return '#b8323e';
  };

  await createNepalMap(panel.querySelector('#microclimate-station-map'), {
    points: [
      ...data.climateStations.map((s) => ({
        lat: s.lat,
        lon: s.lon,
        label: `${s.name} (${formatNumber(s.annualRainMm)}mm)`,
        showLabel: true,
        color: rainColor(s.annualRainMm),
        radius: Math.max(5, Math.min(10, 4.5 + s.annualRainMm / 950)),
        tooltipHtml: `
          <strong>${escapeHtml(t(s.name, s.nameNe))} (${escapeHtml(s.dhmId)})</strong><br>
          ${formatNumber(s.elevM)} m · ${escapeHtml(s.zone)}<br>
          <strong>${formatNumber(s.annualRainMm)} mm/yr</strong> (${escapeHtml(s.rainRange)})<br>
          Summer Max: ${s.summerMaxC}°C · Winter Min: ${s.winterMinC}°C
        `,
      })),
      ...cryo.glacialLakesPdgl.flagshipLakes.map((lk) => ({
        lat: lk.lat,
        lon: lk.lon,
        label: lk.name,
        showLabel: false,
        color: '#394989',
        radius: 5.5,
        tooltipHtml: `<strong>🌊 PDGL: ${escapeHtml(lk.name)}</strong> (${formatNumber(lk.elevM)} m)<br>${escapeHtml(lk.status)}`,
      })),
    ],
    lines: [
      {
        coords: [
          [lumle.lon, lumle.lat],
          [jomsom.lon, jomsom.lat],
        ],
        label: 'Lumle → Jomsom 20× Rain-Shadow Transect (~54 km)',
        color: '#b8323e',
        width: 2.5,
        dashed: true,
        tooltipHtml: '<strong>Lumle (#814, 5,425 mm) → Jomsom (#601, 275 mm)</strong><br>20× precipitation drop across Annapurna–Dhaulagiri!',
      },
    ],
    legend: [
      { color: '#0f6e8c', label: t('Hyper-Wet (≥3,500 mm)', 'अत्यधिक वर्षा (≥३,५०० मिमि)') },
      { color: '#1b5e43', label: t('Humid (1,400–3,499 mm)', 'ओसिलो (१,४००–३,४९९ मिमि)') },
      { color: '#b86f09', label: t('Semi-Arid (700–1,399 mm)', 'अर्ध-शुष्क (७००–१,३९९ मिमि)') },
      { color: '#b8323e', label: t('Rain Shadow / Alpine (<700 mm)', 'वृष्टिछाया / उच्च हिमाली (<७०० मिमि)') },
      { color: '#394989', label: t('Flagship PDGL (Imja / Tsho Rolpa)', 'हिमताल (इम्जा / छो रोल्पा)') },
    ],
  });

  // 2. Bar Chart (Rainfall / Summer Max toggle)
  const barBox = panel.querySelector('#microclimate-bar-chart');
  function drawMicroBar() {
    if (uiState.microChartMode === 'rain') {
      const sorted = [...data.climateStations].sort((a, b) => b.annualRainMm - a.annualRainMm);
      barBox.innerHTML = renderBarChart({
        items: sorted.map((s) => ({
          label: `${t(s.name, s.nameNe)} (${s.dhmId})`,
          sublabel: `${formatNumber(s.elevM)} m`,
          value: s.annualRainMm,
          displayValue: `${formatNumber(s.annualRainMm)} mm`,
          color: rainColor(s.annualRainMm),
        })),
        maxVal: 5600,
      });
    } else {
      const sorted = [...data.climateStations].sort((a, b) => b.summerMaxC - a.summerMaxC);
      barBox.innerHTML = renderBarChart({
        items: sorted.map((s) => ({
          label: `${t(s.name, s.nameNe)}`,
          sublabel: `${formatNumber(s.elevM)} m · Winter Min ${s.winterMinC}°C`,
          value: s.summerMaxC,
          displayValue: `${s.summerMaxC}°C / ${s.winterMinC}°C`,
          color: s.summerMaxC >= 35 ? '#c94432' : s.summerMaxC >= 25 ? '#b86f09' : '#0f6e8c',
        })),
        maxVal: 44,
      });
    }
  }
  drawMicroBar();

  panel.querySelectorAll('[data-micro-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiState.microChartMode = btn.dataset.microMode;
      panel.querySelectorAll('[data-micro-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      drawMicroBar();
    });
  });

  // 3. Exports
  panel.querySelector('#btn-export-micro-csv').addEventListener('click', () => {
    downloadCSV('nepal_microclimate_stations.csv', data.climateStations, [
      'id',
      'name',
      'dhmId',
      'district',
      'zone',
      'elevM',
      'lat',
      'lon',
      'annualRainMm',
      'rainRange',
      'summerMaxC',
      'winterMinC',
      'feature',
    ]);
  });
  panel.querySelector('#btn-export-micro-json').addEventListener('click', () => {
    downloadJSON('nepal_microclimate_cryosphere.json', data);
  });
}
