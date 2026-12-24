/**
 * Prakriti Nepal · Nepal Open Observatory
 * Pillar 2: Agriculture & Markets Hub
 *
 * Sub-tabs:
 *  1. calendar — 7 Provinces -> 77 Districts -> 753 Palikas + Elevation Slider (60-4,200 m),
 *                BS 12-month Agro-Ecological Crop Calendar, MoALD SINA trends & NARC/SQCC varieties
 *  2. markets  — Kalimati (KFVMDB) daily wholesale prices and measured seasonality, Glut vs Peak selling matrix,
 *                and documented highway/border/cold-wave supply-shock alerts
 *  3. heirloom — Raithane Bali heirloom landraces, altitudinal range chart, interactive
 *                NAGRC + Community Seed Banks map & GitHub Issue submission builder
 *  4. pests    — Interactive Crop & Symptom IPM Triage (PQPMC/NARC dosages + Citrus <1,400 m
 *                HLB vector alert) & searchable 26 Banned Hazardous Pesticides drawer
 */

import {
  t,
  escapeHtml,
  formatNumber,
  BS_MONTHS,
  formatBsDate,
  loadJson,
  loadSnapshot,
  adToBs,
  bsToAd,
  toDevanagariDigits,
  downloadJSON,
  downloadCSV,
  generateGitHubIssueUrl,
  state,
  PROVINCE_COLORS,
} from '../core/nepalCore.js';

import { createNepalMap } from '../core/mapEngine.js';
import {
  renderLineChart,
  renderTimeSeriesChart,
  renderBarChart,
  renderElevationRangeChart,
  renderCalendarHeatmap,
} from '../core/charts.js';
import { monthlyPrices, priceChange, seasonalExtremes } from '../core/priceLogic.js';

/* Representative agricultural baseline elevation (m) for all 77 Nepal districts
   (matched to data/geo/local_units.json district names). Users can freely override
   with the 60–4,200 m elevation slider for ward-level altitude accuracy. */
const DISTRICT_DEFAULT_ELEV = {
  // Koshi
  Taplejung: 2150, Panchthar: 1450, Ilam: 1350, Jhapa: 120, Morang: 105,
  Sunsari: 110, Dhankuta: 1250, Terhathum: 1550, Sankhuwasabha: 2050,
  Bhojpur: 1500, Solukhumbu: 2650, Khotang: 1450, Okhaldhunga: 1650, Udayapur: 450,
  // Madhesh
  Saptari: 85, Siraha: 90, Dhanusha: 85, Mahottari: 90, Sarlahi: 110,
  Rautahat: 100, Bara: 120, Parsa: 115,
  // Bagmati
  Sindhuli: 750, Ramechhap: 1150, Dolakha: 2150, Sindhupalchok: 1550,
  Kabhrepalanchok: 1450, Lalitpur: 1400, Bhaktapur: 1330, Kathmandu: 1350,
  Nuwakot: 1050, Rasuwa: 2250, Dhading: 1100, Makawanpur: 850, Chitawan: 230,
  // Gandaki
  Gorkha: 1250, Lamjung: 1150, Tanahu: 750, Syangja: 1050, Kaski: 900,
  Manang: 3350, Mustang: 2800, Myagdi: 1450, Parbat: 1200, Baglung: 1350,
  Nawalparasi_E: 210,
  // Lumbini
  Nawalparasi_W: 130, Rupandehi: 120, Kapilbastu: 115, Palpa: 1300,
  Arghakhanchi: 1250, Gulmi: 1400, Rukum_E: 1900, Rolpa: 1600, Pyuthan: 1250,
  Dang: 580, Banke: 150, Bardiya: 160,
  // Karnali
  Dolpa: 2850, Mugu: 2650, Humla: 2950, Jumla: 2550, Kalikot: 2150,
  Dailekh: 1350, Jajarkot: 1400, Rukum_W: 1500, Salyan: 1450, Surkhet: 720,
  // Sudurpashchim
  Bajura: 2200, Bajhang: 2150, Darchula: 2150, Baitadi: 1500,
  Dadeldhura: 1650, Doti: 1150, Achham: 1350, Kailali: 170, Kanchanpur: 185,
};

const VALID_TABS = ['calendar', 'markets', 'heirloom', 'pests'];

/* Preserved in-memory UI state across EN/NE language & theme re-renders */
const ui = {
  // Sub-tab 1: Calendar
  province: 'Bagmati',
  district: 'Kabhrepalanchok',
  palika: 'Panchkhal',
  elevationM: 1200,
  varietyCrop: 'All',
  varietySearch: '',
  varietyMatchElev: true,

  // Sub-tab 2: Markets
  selectedCommodities: ['tomato_big'],
  priceSearch: '',
  priceSort: 'market',
  priceShowAll: false,
  priceFocus: 'गोलभेडा ठूलो(नेपाली)',

  // Sub-tab 3: Heirloom
  heirloomCategory: 'All',
  heirloomSearch: '',
  selectedBankId: 'nagrc-khumaltar',
  issueLandrace: '',
  issueDistrict: '',
  issueElevation: '',

  // Sub-tab 4: Pests
  pestCrop: 'All',
  pestElevationM: 1150,
  selectedSymptoms: new Set(),
  bannedDrawerOpen: false,
  bannedSearch: '',
  bannedClass: 'All',
};

let parsedLocalUnits = null;

async function getLocalUnitsIndex() {
  if (parsedLocalUnits) return parsedLocalUnits;
  const raw = await loadJson('./data/geo/local_units.json');
  const byProvince = new Map();
  let totalPalikas = 0;

  for (const [pcode, u] of Object.entries(raw.units || {})) {
    if (!u || !u.is_local_level) continue;
    totalPalikas++;
    if (!byProvince.has(u.province)) byProvince.set(u.province, new Map());
    const distMap = byProvince.get(u.province);
    if (!distMap.has(u.district)) distMap.set(u.district, []);
    distMap.get(u.district).push({
      pcode,
      name: u.name,
      type: u.type,
      district: u.district,
      province: u.province,
    });
  }

  const provinces = [...byProvince.keys()].sort();
  let totalDistricts = 0;
  for (const distMap of byProvince.values()) {
    totalDistricts += distMap.size;
    for (const list of distMap.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
  }

  parsedLocalUnits = {
    provinces,
    byProvince,
    totalPalikas,
    totalDistricts,
    totalProvinces: provinces.length,
    source: raw.source || {},
  };
  return parsedLocalUnits;
}

function classifyZoneId(elevM) {
  if (elevM < 600) return 'terai';
  if (elevM <= 2000) return 'midhills';
  return 'highmountains';
}

function prettyDistrictName(d) {
  return String(d || '')
    .replace(/_E$/, ' (East)')
    .replace(/_W$/, ' (West)');
}

function renderKpiRibbon(census) {
  const kpis = [
    {
      cls: '',
      label: t('Farm Households', 'कृषि परिवार संख्या'),
      value: t('4.13M', '४१.३ लाख'),
      note: t('~62% of Nepal HH · NSO 2021/22', 'कुल परिवारको ~६२% · कृषि गणना २०७८'),
    },
    {
      cls: 'amber',
      label: t('Avg Holding Size', 'औसत जग्गा क्षेत्रफल'),
      value: `${formatNumber(census.avgHoldingHa, 2)} ha`,
      note: t(`~${census.avgHoldingRopani} ropani · 2.22M ha total`, `~१०.६ रोपनी · कुल २२.२ लाख हेक्टर`),
    },
    {
      cls: 'teal',
      label: t('Irrigated Area', 'सिञ्चित क्षेत्रफल'),
      value: `${formatNumber(census.irrigatedPct, 1)}%`,
      note: t('1.21M ha (72.7% year-round)', '१२.०९ लाख हेक्टर (७२.७% बाह्रमासे)'),
    },
    {
      cls: '',
      label: t('Rice FY 2081/82', 'धान उत्पादन २०८१/८२'),
      value: t('5.96M Mt', '५९.५५ लाख मे.ट.'),
      note: t('5,955,476 Mt · MoALD SINA', '५९,५५,४७६ मे.ट. · कृषि मन्त्रालय'),
    },
    {
      cls: 'indigo',
      label: t('NAGRC Accessions', 'जिन बैंक संग्रह'),
      value: t('14,000+', '१४,०००+'),
      note: t('NPL069 · 100+ spp. to >4,700 m', 'NPL069 · १००+ प्रजाति (>४,७०० मि)'),
    },
    {
      cls: 'crimson',
      label: t('Banned Pesticides', 'प्रतिबन्धित विषादी'),
      value: formatNumber(26),
      note: t('Nepal Gazette · PQPMC', 'नेपाल राजपत्र · विषादी व्यवस्थापन'),
    },
  ];

  return `
    <div class="kpi-grid">
      ${kpis
        .map(
          (k) => `
        <div class="kpi-card ${k.cls}">
          <div class="kpi-label">${escapeHtml(k.label)}</div>
          <div class="kpi-value">${escapeHtml(k.value)}</div>
          <div class="kpi-note">${escapeHtml(k.note)}</div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

function renderLensBanner() {
  const lens = state.lens;
  if (lens === 'farmer') {
    return `<div class="callout science"><strong>${escapeHtml(t('Farmer & Extension Lens Active:', 'किसान / कृषि प्राविधिक दृष्टिकोण:'))}</strong> ${escapeHtml(
      t(
        'Pick your exact Palika & altitude below for BS planting windows, check Kalimati off-season peaks, and diagnose pests with verified PQPMC IPM dosages.',
        'तपाईंको पालिका र उचाइ छानी वि.सं. बाली पात्रो, कालीमाटी बेमौसमी मूल्य र PQPMC एकीकृत शत्रुजीव व्यवस्थापन (IPM) मात्रा हेर्नुहोस्।'
      )
    )}</div>`;
  }
  if (lens === 'researcher') {
    return `<div class="callout"><strong>${escapeHtml(t('Researcher Lens Active:', 'अनुसन्धानकर्ता दृष्टिकोण:'))}</strong> ${escapeHtml(
      t(
        'All tables include 1-click CSV & JSON export. Official NSO 2021/22, MoALD SINA, NARC/SQCC, NAGRC (WIEWS NPL069), and PQPMC baselines sit alongside measured Kalimati prices.',
        'सबै तालिकामा एक-क्लिक CSV/JSON निर्यात उपलब्ध छ। आधिकारिक कृषि गणना, नार्क/SQCC, NAGRC (NPL069) र मोडेल गरिएका कालीमाटी वक्रहरू स्पष्ट छुट्याइएका छन्।'
      )
    )}</div>`;
  }
  if (lens === 'policymaker') {
    return `<div class="callout warn"><strong>${escapeHtml(t('Policymaker & DRR Lens Active:', 'नीति निर्माता / विपद् दृष्टिकोण:'))}</strong> ${escapeHtml(
      t(
        'Track irrigation gaps (54.5% irrigated, 0.54 ha fragmented holdings), highway landslide shocks to Kalimati food prices, Schedule D landrace registries, and Nepal’s 26 banned pesticides.',
        'सिँचाइ अवस्था (५४.५%), राजमार्ग पहिरोले कालीमाटी मूल्यमा पार्ने असर, अनुसूची ' + 'घ' + ' स्थानीय जात दर्ता र २६ प्रतिबन्धित विषादीको निगरानी गर्नुहोस्।'
      )
    )}</div>`;
  }
  return '';
}

export async function renderAgricultureHub(container, ctx) {
  const activeTab = VALID_TABS.includes(ctx.subTab) ? ctx.subTab : 'calendar';

  // Load census baseline once so KPI ribbon is always accurate
  const calData = await loadJson('./data/agriculture/crop_calendar_varieties.json');

  const subTabs = [
    { id: 'calendar', icon: '📅', en: 'Palika Crop Calendar & NARC Varieties', ne: 'पालिका बाली पात्रो र नार्क जात' },
    { id: 'markets', icon: '📈', en: 'Kalimati Markets & Supply Shocks', ne: 'कालीमाटी बजार र आपूर्ति अवरोध' },
    { id: 'heirloom', icon: '🌱', en: 'Raithane Bali & Seed Banks', ne: 'रैथाने बाली र बीउ बैंक' },
    { id: 'pests', icon: '🪲', en: 'Pest IPM Triage & 26 Banned Pesticides', ne: 'रोग-कीरा IPM र २६ प्रतिबन्धित विषादी' },
  ];

  container.innerHTML = `
    <section class="hero-banner" style="background:linear-gradient(125deg, #1b4d38 0%, #2a5f3b 52%, #6b4914 100%)">
      <div class="hero-eyebrow">🌾 ${escapeHtml(t('Pillar 2 · Open Nepal Agrifood Observatory', 'स्तम्भ २ · खुला नेपाल कृषि र बजार वेधशाला'))}</div>
      <h1>${escapeHtml(t('Agriculture, Markets & Raithane Agrobiodiversity', 'नेपाल कृषि, कालीमाटी बजार र रैथाने बीउ विविधीकरण'))}</h1>
      <p>${escapeHtml(
        t(
          '753-Palika Bikram Sambat crop calendars (60–4,200 m), 32 NARC/SQCC crop varieties, daily Kalimati wholesale prices & highway shock alerts, NAGRC / Community Seed Bank landraces, and PQPMC Pest IPM triage.',
          '७५३ पालिकाको वि.सं. बाली पात्रो (६०–४,२०० मि), ३२ नार्क/SQCC जातहरू, कालीमाटीको दैनिक थोक मूल्य र राजमार्ग अवरोध, रैथाने बीउ बैंक तथा PQPMC रोग-कीरा IPM मार्गदर्शन।'
        )
      )}</p>
      <div class="hero-actions">
        <span class="bs-pill" style="background:rgba(255,255,255,0.16);border-color:rgba(255,255,255,0.28);color:#fff">
          <span class="dot" style="background:#9ef0c0"></span>
          ${escapeHtml(t('Active BS Month:', 'हालको वि.सं. महिना:'))} ${escapeHtml(formatBsDate(ctx.bsToday, state.lang))}
        </span>
      </div>
    </section>

    ${renderKpiRibbon(calData.census2021_22)}
    ${renderLensBanner()}

    <nav class="subnav" aria-label="${escapeHtml(t('Agriculture sections', 'कृषि खण्डहरू'))}">
      ${subTabs
        .map(
          (st) => `
        <button type="button" class="subnav-btn${activeTab === st.id ? ' active' : ''}" data-subtab="${st.id}">
          <span aria-hidden="true">${st.icon}</span> ${escapeHtml(t(st.en, st.ne))}
        </button>
      `
        )
        .join('')}
    </nav>

    <div id="agri-subtab-root"></div>
  `;

  container.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.navigate('agriculture', btn.dataset.subtab);
    });
  });

  const root = container.querySelector('#agri-subtab-root');

  if (activeTab === 'calendar') {
    await renderCalendarTab(root, ctx, calData);
  } else if (activeTab === 'markets') {
    await renderMarketsTab(root, ctx);
  } else if (activeTab === 'heirloom') {
    await renderHeirloomTab(root, ctx);
  } else if (activeTab === 'pests') {
    await renderPestsTab(root, ctx);
  }
}

/* ==========================================================================
   SUB-TAB 1: 753-PALIKA BS CROP CALENDAR & NARC/SQCC VARIETIES
   ========================================================================== */

async function renderCalendarTab(root, ctx, calData) {
  const geoIdx = await getLocalUnitsIndex();

  // Ensure stored selection is valid against local_units.json
  if (!geoIdx.byProvince.has(ui.province)) ui.province = geoIdx.provinces[0];
  const distMapInit = geoIdx.byProvince.get(ui.province);
  if (!distMapInit.has(ui.district)) ui.district = [...distMapInit.keys()].sort()[0];
  const palikasInit = distMapInit.get(ui.district);
  if (!palikasInit.some((p) => p.name === ui.palika)) ui.palika = palikasInit[0].name;

  const cropCategories = ['All', ...new Set(calData.varieties.map((v) => v.crop))];
  const activeMonthIdx = Math.max(0, Math.min(11, (ctx.bsToday?.month || 1) - 1));
  const activeBsMeta = BS_MONTHS[activeMonthIdx];

  root.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Interactive 753-Palika & Elevation Crop Calendar (Bikram Sambat)', '७५३ पालिका र उचाइ अनुसार वि.सं. बाली पात्रो'))}</h2>
          <p class="card-subtitle">${escapeHtml(
            t(
              `Select any of Nepal's ${geoIdx.totalProvinces} Provinces → ${geoIdx.totalDistricts} Districts → ${geoIdx.totalPalikas} Palikas and fine-tune farm altitude (60–4,200 m).`,
              `नेपालका ${formatNumber(geoIdx.totalProvinces)} प्रदेश → ${formatNumber(geoIdx.totalDistricts)} जिल्ला → ${formatNumber(geoIdx.totalPalikas)} पालिका छान्नुहोस् र बारीको उचाइ (६०–४,२०० मि) मिलाउनुहोस्।`
            )
          )}</p>
        </div>
        <span class="badge badge-green" id="agri-zone-badge"></span>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label for="agri-prov">${escapeHtml(t('Province (7)', 'प्रदेश (७)'))}</label>
          <select id="agri-prov">
            ${geoIdx.provinces.map((p) => `<option value="${escapeHtml(p)}" ${p === ui.province ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="agri-dist">${escapeHtml(t('District (77)', 'जिल्ला (७७)'))}</label>
          <select id="agri-dist"></select>
        </div>
        <div class="field">
          <label for="agri-palika">${escapeHtml(t('Local Unit / Palika (753)', 'स्थानीय तह / पालिका (७५३)'))}</label>
          <select id="agri-palika"></select>
        </div>
        <div class="field" style="flex:1.4 1 220px">
          <label for="agri-elev">
            ${escapeHtml(t('Farm Elevation:', 'खेतबारीको उचाइ:'))}
            <strong id="agri-elev-readout" class="font-mono">${formatNumber(ui.elevationM)} m</strong>
          </label>
          <input type="range" id="agri-elev" min="60" max="4200" step="20" value="${ui.elevationM}" />
          <div class="flex-between text-xs text-muted">
            <span>60m (${escapeHtml(t('Terai', 'तराई'))})</span>
            <span>600–2,000m (${escapeHtml(t('Mid-Hills', 'पहाड'))})</span>
            <span>4,200m (${escapeHtml(t('Himal', 'हिमाल'))})</span>
          </div>
        </div>
      </div>

      <div id="agri-zone-summary" class="callout science"></div>

      <div class="flex-between mb-1">
        <div class="flex-row text-xs">
          <span class="legend-item"><span class="legend-swatch" style="background:rgba(15,110,140,0.72)"></span>${escapeHtml(t('Sow / Nursery / Bloom', 'बीउ / रोपाइँ / फूल'))}</span>
          <span class="legend-item"><span class="legend-swatch" style="background:rgba(27,94,67,0.45)"></span>${escapeHtml(t('Vegetative / Growing', 'बढ्ने अवस्था'))}</span>
          <span class="legend-item"><span class="legend-swatch" style="background:rgba(184,111,9,0.82)"></span>${escapeHtml(t('Harvest Window', 'भित्र्याउने समय'))}</span>
          <span class="badge badge-teal">${escapeHtml(t(`Highlighted: ${activeBsMeta.en} (${activeBsMeta.adApprox})`, `हालको महिना: ${activeBsMeta.ne} (${activeBsMeta.adApprox})`))}</span>
        </div>
      </div>

      <div id="agri-heatmap-wrap"></div>
      <div id="agri-timing-notes" class="mt-2"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('NARC / SQCC Released & Recommended Varieties Registry', 'नार्क / SQCC उन्मोचित तथा सिफारिस बाली जातहरू'))}</h2>
          <p class="card-subtitle" id="agri-var-count"></p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-var-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-var-json">⬇ JSON</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field" style="flex:2 1 260px">
          <label>${escapeHtml(t('Filter by Crop', 'बाली छान्नुहोस्'))}</label>
          <div class="chip-row" id="agri-crop-chips">
            ${cropCategories
              .map(
                (c) =>
                  `<button type="button" class="chip${ui.varietyCrop === c ? ' active' : ''}" data-crop="${escapeHtml(c)}">${escapeHtml(c)}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="field">
          <label for="agri-var-search">${escapeHtml(t('Search Variety or Trait', 'जात वा विशेषता खोज्नुहोस्'))}</label>
          <input type="text" id="agri-var-search" value="${escapeHtml(ui.varietySearch)}" placeholder="${escapeHtml(t('e.g. blast, drought, zinc, Chaite…', 'जस्तै: मरुवा, खडेरी, जिङ्क…'))}" />
        </div>
        <div class="field" style="flex:0 1 auto;min-width:205px">
          <label>${escapeHtml(t('Altitude Filter', 'उचाइ छनोट'))}</label>
          <label style="display:flex;align-items:center;gap:0.45rem;text-transform:none;font-size:0.82rem;color:var(--ink);cursor:pointer;padding:0.4rem 0">
            <input type="checkbox" id="agri-match-elev" ${ui.varietyMatchElev ? 'checked' : ''} />
            <span>${escapeHtml(t('Suitable near selected altitude', 'छानिएको उचाइमा उपयुक्त मात्र'))}</span>
          </label>
        </div>
      </div>

      <div id="agri-var-table-wrap"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('MoALD SINA Official National Crop Production (FY 2022/23 – 2024/25)', 'कृषि मन्त्रालय (MoALD SINA) आधिकारिक राष्ट्रिय बाली उत्पादन'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Official baseline statistics in Metric Tonnes (Mt) alongside NSO 2021/22 Census structure', 'आधिकारिक उत्पादन तथ्याङ्क (मेट्रिक टनमा) र राष्ट्रिय कृषि गणना २०७८'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-sina-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-sina-json">⬇ JSON</button>
        </div>
      </div>

      <div class="split-60-40">
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('Crop', 'बाली'))}</th>
                <th>2022/23</th>
                <th>2023/24</th>
                <th>2024/25</th>
                <th>${escapeHtml(t('Notes', 'टिप्पणी'))}</th>
              </tr>
            </thead>
            <tbody>
              ${calData.sinaProduction.crops
                .map(
                  (c) => `
                <tr>
                  <td><strong>${escapeHtml(t(c.crop, c.nepali))}</strong><div class="text-xs text-muted"><em>${escapeHtml(c.scientific)}</em></div></td>
                  <td class="font-mono">${c.y2022_23 ? formatNumber(c.y2022_23) : '—'}</td>
                  <td class="font-mono">${c.y2023_24 ? formatNumber(c.y2023_24) : '—'}</td>
                  <td class="font-mono"><strong>${c.y2024_25 ? formatNumber(c.y2024_25) : escapeHtml(c.rangeMt || '—')}</strong></td>
                  <td class="text-xs text-muted">${escapeHtml(c.note)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div>
          <h3 class="mb-1">${escapeHtml(t('FY 2024/25 Major Staple Output (Mt)', 'आ.व. २०८१/८२ प्रमुख बाली उत्पादन (मे.ट.)'))}</h3>
          ${renderBarChart({
            items: calData.sinaProduction.crops
              .filter((c) => c.y2024_25)
              .map((c, i) => ({
                label: t(c.crop, c.nepali),
                sublabel: c.scientific,
                value: c.y2024_25,
                displayValue: `${formatNumber(c.y2024_25)} Mt`,
                color: ['var(--pine)', 'var(--amber)', 'var(--monsoon)', 'var(--indigo)'][i % 4],
              })),
          })}
          <div class="callout mt-2 text-xs">
            <strong>${escapeHtml(t('NSO 2021/22 Census Context:', 'कृषि गणना २०७८ सन्दर्भ:'))}</strong>
            ${escapeHtml(
              t(
                '4,130,789 agricultural households (~62%) farm 2,218,410 ha (0.54 ha / ~10.6 ropani average). 54.5% of holding area (1,209,265 ha) has irrigation, of which 72.7% is year-round.',
                '४१,३०,७८९ कृषि परिवार (~६२%) ले २२,१८,४१० हेक्टर (औसत ०.५४ हेक्टर / ~१०.६ रोपनी) खेती गर्छन्। ५४.५% (१२,०९,२६५ हेक्टर) सिञ्चित छ जसमा ७२.७% बाह्रमासे सिँचाइ छ।'
              )
            )}
          </div>
        </div>
      </div>
    </div>
  `;

  const provSel = root.querySelector('#agri-prov');
  const distSel = root.querySelector('#agri-dist');
  const palikaSel = root.querySelector('#agri-palika');
  const elevInput = root.querySelector('#agri-elev');
  const elevReadout = root.querySelector('#agri-elev-readout');
  const zoneBadge = root.querySelector('#agri-zone-badge');
  const zoneSummary = root.querySelector('#agri-zone-summary');
  const heatmapWrap = root.querySelector('#agri-heatmap-wrap');
  const timingNotesEl = root.querySelector('#agri-timing-notes');
  const varTableWrap = root.querySelector('#agri-var-table-wrap');
  const varCountEl = root.querySelector('#agri-var-count');
  const varSearchInput = root.querySelector('#agri-var-search');
  const matchElevChk = root.querySelector('#agri-match-elev');

  let filteredVarietiesCache = [];

  function populateDistricts() {
    const distMap = geoIdx.byProvince.get(ui.province);
    const districts = [...distMap.keys()].sort();
    if (!districts.includes(ui.district)) ui.district = districts[0];
    distSel.innerHTML = districts
      .map(
        (d) =>
          `<option value="${escapeHtml(d)}" ${d === ui.district ? 'selected' : ''}>${escapeHtml(prettyDistrictName(d))}</option>`
      )
      .join('');
    populatePalikas();
  }

  function populatePalikas() {
    const palikas = geoIdx.byProvince.get(ui.province).get(ui.district) || [];
    if (!palikas.some((p) => p.name === ui.palika)) ui.palika = palikas[0]?.name || '';
    palikaSel.innerHTML = palikas
      .map(
        (p) =>
          `<option value="${escapeHtml(p.name)}" ${p.name === ui.palika ? 'selected' : ''}>${escapeHtml(p.name)} (${escapeHtml(p.type)})</option>`
      )
      .join('');
  }

  function renderZoneAndCalendar() {
    const zoneId = classifyZoneId(ui.elevationM);
    const zone = calData.agroZones.find((z) => z.id === zoneId) || calData.agroZones[1];
    const palikas = geoIdx.byProvince.get(ui.province)?.get(ui.district) || [];
    const curPalikaObj = palikas.find((p) => p.name === ui.palika) || palikas[0];

    elevReadout.textContent = `${formatNumber(ui.elevationM)} m`;
    zoneBadge.textContent = `${t(zone.name, zone.nepali)} (${zone.elevLabel})`;

    // Current BS month active tasks
    const activeTasks = zone.calendar
      .map((row) => {
        const c = row.cells[activeMonthIdx];
        if (!c || !c.level) return null;
        return `${t(row.crop, row.nepali)}: ${c.title}`;
      })
      .filter(Boolean);

    zoneSummary.innerHTML = `
      <div class="flex-between">
        <div>
          <strong>${escapeHtml(curPalikaObj ? `${curPalikaObj.name} ${curPalikaObj.type}` : ui.palika)}, ${escapeHtml(prettyDistrictName(ui.district))} (${escapeHtml(ui.province)})</strong>
          · ${escapeHtml(t('Selected Altitude:', 'छानिएको उचाइ:'))} <strong>${formatNumber(ui.elevationM)} m</strong>
          → <span class="badge badge-green">${escapeHtml(t(zone.name, zone.nepali))} (${escapeHtml(zone.elevLabel)})</span>
        </div>
      </div>
      <div class="mt-1 text-sm">${escapeHtml(t(zone.climateSummary, zone.climateSummaryNe))}</div>
      <div class="mt-1 text-xs">
        <strong>${escapeHtml(t(`Current Month (${activeBsMeta.en} / ${activeBsMeta.adApprox}) Field Focus:`, `चालु महिना (${activeBsMeta.ne} / ${activeBsMeta.adApprox}) मुख्य कृषि कार्य:`))}</strong>
        ${
          activeTasks.length
            ? escapeHtml(activeTasks.slice(0, 3).join(' · '))
            : escapeHtml(t('Off-season land prep, composting, and nursery readiness.', 'जमिन तयारी, प्राङ्गारिक मल व्यवस्थापन र ब्याड तयारी।'))
        }
      </div>
    `;

    const cols = BS_MONTHS.map((m) => (state.lang === 'ne' ? m.ne : m.en.slice(0, 3)));
    const rows = zone.calendar.map((item) => ({
      label: t(item.crop, item.nepali),
      sub: item.scientific,
      cells: item.cells,
    }));

    heatmapWrap.innerHTML = renderCalendarHeatmap({
      rows,
      cols,
      activeColIndex: activeMonthIdx,
    });

    timingNotesEl.innerHTML = `
      <h3 class="mb-1">${escapeHtml(t('Bikram Sambat & Gregorian (BS/AD) Crop-Timing Notes', 'वि.सं. र इ.सं. बाली समय तालिका टिप्पणी'))}</h3>
      <div class="grid-2">
        ${zone.calendar
          .map(
            (item) => `
          <div style="padding:0.6rem 0.8rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-elevated)">
            <div class="flex-between">
              <strong>${escapeHtml(t(item.crop, item.nepali))}</strong>
              <span class="text-xs text-muted"><em>${escapeHtml(item.scientific)}</em></span>
            </div>
            <div class="text-xs text-muted mt-1">${escapeHtml(t(item.bsTimingNote, item.bsTimingNoteNe))}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderVarietiesTable() {
    const q = ui.varietySearch.trim().toLowerCase();
    const list = calData.varieties.filter((v) => {
      if (ui.varietyCrop !== 'All' && v.crop !== ui.varietyCrop) return false;
      if (ui.varietyMatchElev) {
        const tol = 200;
        if (ui.elevationM < v.elevMin - tol || ui.elevationM > v.elevMax + tol) return false;
      }
      if (q) {
        const hay = `${v.crop} ${v.cropNe} ${v.variety} ${v.zone} ${v.traits} ${v.releaseYear}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filteredVarietiesCache = list;
    varCountEl.textContent = t(
      `Showing ${list.length} of ${calData.varieties.length} verified NARC / SQCC varieties${ui.varietyMatchElev ? ` suitable near ${ui.elevationM} m (±200 m)` : ''}.`,
      `कुल ${formatNumber(calData.varieties.length)} मध्ये ${formatNumber(list.length)} नार्क / SQCC जातहरू देखाइएको छ${ui.varietyMatchElev ? ` (${formatNumber(ui.elevationM)} मि ±२०० मि)` : ''}।`
    );

    if (!list.length) {
      varTableWrap.innerHTML = `<div class="empty-state">${escapeHtml(
        t(
          'No varieties match the current crop + altitude filter. Try adjusting the elevation slider or turning off "Suitable near selected altitude".',
          'हालको बाली र उचाइ छनोटमा कुनै जात भेटिएन। उचाइ स्लाइडर सार्नुहोस् वा उचाइ फिल्टर हटाउनुहोस्।'
        )
      )}</div>`;
      return;
    }

    varTableWrap.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Crop', 'बाली'))}</th>
              <th>${escapeHtml(t('Variety', 'जात'))}</th>
              <th>${escapeHtml(t('Release / Status', 'उन्मोचन वर्ष'))}</th>
              <th>${escapeHtml(t('Maturity', 'पाक्ने अवधि'))}</th>
              <th>${escapeHtml(t('Yield Potential', 'उत्पादन क्षमता'))}</th>
              <th>${escapeHtml(t('Altitude Band', 'उचाइ दायरा'))}</th>
              <th>${escapeHtml(t('Zone & Key Traits', 'क्षेत्र र मुख्य विशेषता'))}</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (v) => `
              <tr>
                <td><span class="badge badge-muted">${escapeHtml(t(v.crop, v.cropNe))}</span></td>
                <td><strong>${escapeHtml(v.variety)}</strong></td>
                <td class="font-mono text-xs">${escapeHtml(v.releaseYear)}</td>
                <td class="text-xs">${escapeHtml(v.maturityDays)}</td>
                <td class="font-mono text-xs"><strong>${escapeHtml(v.yieldPotential)}</strong></td>
                <td class="font-mono text-xs">${formatNumber(v.elevMin)}–${formatNumber(v.elevMax)} m</td>
                <td class="text-xs">
                  <span class="badge badge-green" style="margin-bottom:0.2rem">${escapeHtml(v.zone)}</span><br/>
                  <span class="text-muted">${escapeHtml(v.traits)}</span>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  populateDistricts();
  renderZoneAndCalendar();
  renderVarietiesTable();

  provSel.addEventListener('change', () => {
    ui.province = provSel.value;
    populateDistricts();
    const defElev = DISTRICT_DEFAULT_ELEV[ui.district];
    if (defElev) {
      ui.elevationM = defElev;
      elevInput.value = String(defElev);
    }
    renderZoneAndCalendar();
    renderVarietiesTable();
  });

  distSel.addEventListener('change', () => {
    ui.district = distSel.value;
    populatePalikas();
    const defElev = DISTRICT_DEFAULT_ELEV[ui.district];
    if (defElev) {
      ui.elevationM = defElev;
      elevInput.value = String(defElev);
    }
    renderZoneAndCalendar();
    renderVarietiesTable();
  });

  palikaSel.addEventListener('change', () => {
    ui.palika = palikaSel.value;
    renderZoneAndCalendar();
  });

  elevInput.addEventListener('input', () => {
    ui.elevationM = Number(elevInput.value);
    renderZoneAndCalendar();
    renderVarietiesTable();
  });

  root.querySelectorAll('#agri-crop-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      ui.varietyCrop = chip.dataset.crop;
      root.querySelectorAll('#agri-crop-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.crop === ui.varietyCrop));
      renderVarietiesTable();
    });
  });

  varSearchInput.addEventListener('input', () => {
    ui.varietySearch = varSearchInput.value;
    renderVarietiesTable();
  });

  matchElevChk.addEventListener('change', () => {
    ui.varietyMatchElev = matchElevChk.checked;
    renderVarietiesTable();
  });

  root.querySelector('#btn-var-csv').addEventListener('click', () => {
    downloadCSV('nepal_narc_sqcc_varieties.csv', filteredVarietiesCache, [
      'crop', 'variety', 'releaseYear', 'maturityDays', 'yieldPotential', 'elevMin', 'elevMax', 'zone', 'traits',
    ]);
  });
  root.querySelector('#btn-var-json').addEventListener('click', () => {
    downloadJSON('nepal_narc_sqcc_varieties.json', filteredVarietiesCache);
  });
  root.querySelector('#btn-sina-csv').addEventListener('click', () => {
    downloadCSV('nepal_moald_sina_production.csv', calData.sinaProduction.crops, [
      'crop', 'nepali', 'scientific', 'y2022_23', 'y2023_24', 'y2024_25', 'rangeMt', 'note',
    ]);
  });
  root.querySelector('#btn-sina-json').addEventListener('click', () => {
    downloadJSON('nepal_moald_sina_production.json', calData.sinaProduction);
  });
}

/* ==========================================================================
   SUB-TAB 2: KALIMATI WHOLESALE MARKETS & SUPPLY-CORRIDOR SHOCKS
   ========================================================================== */

/** Draw a chart at the size it will be shown, so its text is neither tiny nor huge. */
function chartWidth(host) {
  return Math.max(300, Math.min(920, host.clientWidth || 500));
}

async function renderMarketsTab(root, ctx) {
  const mkt = await loadJson('./data/agriculture/kalimati_markets.json');
  let history = null;
  let latest = null;
  let loadError = null;
  try {
    [history, latest] = await Promise.all([
      loadSnapshot('./data/agriculture/kalimati_history.json'),
      loadSnapshot('./data/agriculture/live_kalimati_snapshot.json'),
    ]);
  } catch (err) {
    loadError = err;
  }
  if (!root.isConnected) return;

  const monthNames = BS_MONTHS.map((m) => t(m.en, m.ne));
  const shortMonths = BS_MONTHS.map((m) => (state.lang === 'ne' ? m.ne : m.en.slice(0, 3)));
  const priceDate = latest?.metadata.observation_date_npt;
  const daysOld = priceDate ? Math.floor((Date.now() + 345 * 60000 - Date.parse(priceDate)) / 86400000) : null;

  root.innerHTML = `
    ${
      loadError
        ? `<div class="callout danger"><strong>${escapeHtml(t('Prices could not be loaded', 'मूल्य लोड भएन'))}:</strong> ${escapeHtml(loadError.message)}</div>`
        : `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Kalimati wholesale prices', 'कालीमाटी थोक मूल्य'))}: ${escapeHtml(formatBsDate(adToBs(priceDate)))}</h2>
          <p class="card-subtitle">
            ${escapeHtml(t(`${latest.prices.length} commodities, as published by the market board.`, `बजार समितिले प्रकाशित गरेका ${formatNumber(latest.prices.length)} वस्तु।`))}
            ${daysOld > 1 ? `<strong>${escapeHtml(t(`These prices are ${daysOld} days old.`, `यो मूल्य ${formatNumber(daysOld)} दिन पुरानो हो।`))}</strong>` : ''}
            <a href="https://kalimatimarket.gov.np/price" target="_blank" rel="noopener">kalimatimarket.gov.np ↗</a>
          </p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-price-csv">⬇ ${escapeHtml(t('Today CSV', 'आजको CSV'))}</button>
          <button type="button" class="btn btn-sm" id="btn-history-csv">⬇ ${escapeHtml(t('History CSV', 'इतिहास CSV'))}</button>
        </div>
      </div>
      <div class="filter-bar">
        <div class="field">
          <label for="price-search">${escapeHtml(t('Find a commodity', 'वस्तु खोज्नुहोस्'))}</label>
          <input type="text" id="price-search" value="${escapeHtml(ui.priceSearch)}" placeholder="${escapeHtml(t('tomato, गोलभेडा, saag…', 'गोलभेडा, आलु, साग…'))}" autocomplete="off" />
        </div>
        <div class="field">
          <label for="price-sort">${escapeHtml(t('Order', 'क्रम'))}</label>
          <select id="price-sort">
            ${[
              ['market', t('Market order', 'बजारको क्रम')],
              ['up', t('Biggest rise this week', 'यो हप्ता सबैभन्दा बढी बढेको')],
              ['down', t('Biggest fall this week', 'यो हप्ता सबैभन्दा बढी घटेको')],
              ['cheap', t('Cheapest for the season', 'मौसमअनुसार सबैभन्दा सस्तो')],
            ]
              .map(([id, label]) => `<option value="${id}"${ui.priceSort === id ? ' selected' : ''}>${escapeHtml(label)}</option>`)
              .join('')}
          </select>
        </div>
      </div>
      <div class="split-60-40">
        <div id="price-table"></div>
        <div id="price-detail"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Measured price by month (NPR/kg)', 'महिनाअनुसार वास्तविक मूल्य (रू/केजी)'))}</h2>
          <p class="card-subtitle">${escapeHtml(
            t(
              `Middle value across years for each BS month, from ${history.metadata.day_count} market days since Baisakh 2079. Choose up to 4. With one chosen, the shaded band runs from the cheapest year to the dearest.`,
              `२०७९ वैशाखदेखिका ${formatNumber(history.metadata.day_count)} बजार दिनका आधारमा हरेक महिनाको बीचको मूल्य। ४ वटासम्म छान्नुहोस्। एउटा मात्र छान्दा छायाले सबैभन्दा सस्तो र महँगो वर्षबीचको दायरा देखाउँछ।`
            )
          )}</p>
        </div>
        <button type="button" class="btn btn-sm" id="btn-mkt-csv">⬇ CSV</button>
      </div>
      <div class="chip-row mb-2" id="mkt-commodity-chips">
        ${mkt.commodities
          .map(
            (c) => `
          <button type="button" class="chip${ui.selectedCommodities.includes(c.id) ? ' active' : ''}" aria-pressed="${ui.selectedCommodities.includes(c.id)}" data-cid="${escapeHtml(c.id)}">
            <span class="legend-swatch" style="display:inline-block;vertical-align:middle;margin-right:4px;background:${c.color}"></span>
            ${escapeHtml(t(c.name, c.nepali))}
          </button>`
          )
          .join('')}
      </div>
      <div id="mkt-chart-wrap" style="max-width:920px"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('When each crop is cheap and dear', 'कुन बाली कहिले सस्तो, कहिले महँगो'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('From measured prices. Where the same month differs a lot between years, the season alone is a poor guide.', 'वास्तविक मूल्यबाट। एउटै महिनाको मूल्य वर्षपिच्छे धेरै फरक भए मौसम मात्र हेरेर अनुमान गर्नु ठीक हुँदैन।'))}</p>
        </div>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Commodity', 'वस्तु'))}</th>
              <th>${escapeHtml(t('Cheapest month', 'सबैभन्दा सस्तो महिना'))}</th>
              <th>${escapeHtml(t('Dearest month', 'सबैभन्दा महँगो महिना'))}</th>
              <th class="num">${escapeHtml(t('Dear ÷ cheap', 'महँगो ÷ सस्तो'))}</th>
              <th class="num">${escapeHtml(t('Same month, between years', 'उही महिना, वर्षबीच'))}</th>
              <th style="min-width:280px">${escapeHtml(t('Marketing notes', 'बजार सुझाव'))}</th>
            </tr>
          </thead>
          <tbody>
            ${mkt.commodities
              .map((c) => {
                const monthly = monthlyPrices(history, c.historyNames);
                const season = seasonalExtremes(monthly);
                if (!season) return '';
                const spreads = monthly.filter((m) => m && m.years > 2).map((m) => m.high / m.low).sort((a, b) => a - b);
                const typicalSpread = spreads[spreads.length >> 1];
                return `
                  <tr>
                    <td><strong>${escapeHtml(t(c.name, c.nepali))}</strong><div class="text-xs text-muted">${escapeHtml(c.category)}</div></td>
                    <td>${escapeHtml(monthNames[season.low.month])}<div class="text-xs text-muted">${escapeHtml(t('NPR', 'रू'))} ${formatNumber(season.low.price)}</div></td>
                    <td>${escapeHtml(monthNames[season.high.month])}<div class="text-xs text-muted">${escapeHtml(t('NPR', 'रू'))} ${formatNumber(season.high.price)}</div></td>
                    <td class="num">${formatNumber(season.high.price / season.low.price, 1)}×</td>
                    <td class="num">${typicalSpread ? `${formatNumber(typicalSpread, 1)}×` : '—'}</td>
                    <td class="text-xs text-muted">${escapeHtml(t(c.farmerStrategy, c.farmerStrategyNe))}</td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
      <p class="text-xs text-muted" style="margin:0.7rem 0 0">${escapeHtml(t(mkt.metadata.benchmarkNotice, mkt.metadata.benchmarkNoticeNe))}</p>
    </div>`
    }

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Documented Highway, Border & Weather Supply-Shock Alerts', 'अभिलेखित राजमार्ग, सीमा र मौसमी आपूर्ति अवरोध चेतावनी'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Connecting monsoon landslide corridors and winter sheetlahar hazards directly to Kathmandu wholesale food inflation', 'मनसुनी पहिरो राजमार्ग र तराई शीतलहरको कालीमाटी मूल्यमा प्रत्यक्ष प्रभाव'))}</p>
        </div>
        <button type="button" class="btn btn-crimson btn-sm" id="btn-goto-landslide">
          ⛰ ${escapeHtml(t('Open Monsoon Landslide Thresholds & Highways →', 'मनसुन पहिरो र राजमार्ग विश्लेषण खोल्नुहोस् →'))}
        </button>
      </div>

      <div class="grid-2">
        ${mkt.supplyShocks
          .map(
            (sh) => `
          <div style="border:1px solid var(--border);border-left:4px solid var(--coral);border-radius:var(--radius-sm);padding:0.9rem 1rem;background:var(--surface-elevated)">
            <div class="flex-between">
              <span class="badge badge-coral">${escapeHtml(sh.season)}</span>
              <span class="badge badge-amber">${escapeHtml(sh.priceImpact)}</span>
            </div>
            <h3 class="mt-1">${escapeHtml(t(sh.title, sh.titleNe))}</h3>
            <div class="text-xs text-muted mb-1"><strong>${escapeHtml(t('Corridor:', 'करिडोर:'))}</strong> ${escapeHtml(sh.corridor)}</div>
            <p class="text-sm mb-1">${escapeHtml(sh.mechanism)}</p>
            <div class="text-xs" style="color:var(--pine)"><strong>${escapeHtml(t('Mitigation:', 'न्यूनीकरण:'))}</strong> ${escapeHtml(sh.mitigation)}</div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;

  root.querySelector('#btn-goto-landslide').addEventListener('click', () => {
    ctx.navigate('monsoon', 'landslide');
  });
  if (loadError) return;

  // 1. Today's prices, with how unusual each one is
  const { month: bsMonthNumber, year: thisYear } = adToBs(priceDate);
  const bsMonthNow = bsMonthNumber - 1;
  const rows = latest.prices.map((p) => {
    const usual = monthlyPrices(history, [p.commodity], thisYear)[bsMonthNow];
    return {
      ...p,
      week: priceChange(history, p.commodity, 7),
      usual,
      // Only call something cheap or dear when there are other years to compare with.
      vsUsual: usual && usual.years > 2 ? ((p.avg_price - usual.median) / usual.median) * 100 : null,
    };
  });
  const pct = (value) =>
    value === null || value === undefined
      ? '<span class="text-muted">—</span>'
      : Math.round(value) === 0
        ? '0%'
        : `<span class="${value > 0 ? 'pct-up' : 'pct-down'}">${value > 0 ? '▲' : '▼'} ${formatNumber(Math.abs(value))}%</span>`;
  const unitLabel = (unit) =>
    ({ kg: t('kg', 'केजी'), dozen: t('dozen', 'दर्जन'), piece: t('piece', 'गोटा') })[unit] || unit;
  const nameOf = (p) => t(p.commodity_en || p.commodity, p.commodity);

  const tableHost = root.querySelector('#price-table');
  const detailHost = root.querySelector('#price-detail');

  function paintPrices() {
    const query = ui.priceSearch.trim().toLowerCase();
    let list = rows.filter((r) => !query || `${r.commodity} ${r.commodity_en || ''}`.toLowerCase().includes(query));
    const by = (key, direction) => (a, b) => (key(a) === null) - (key(b) === null) || direction * (key(a) - key(b));
    if (ui.priceSort === 'up') list = [...list].sort(by((r) => r.week?.pct ?? null, -1));
    if (ui.priceSort === 'down') list = [...list].sort(by((r) => r.week?.pct ?? null, 1));
    if (ui.priceSort === 'cheap') list = [...list].sort(by((r) => r.vsUsual, 1));
    const shown = query || ui.priceShowAll ? list : list.slice(0, 14);
    tableHost.innerHTML = !list.length
      ? `<div class="empty-state">${escapeHtml(t('No commodity matches that search.', 'खोजसँग मिल्ने वस्तु छैन।'))}</div>`
      : `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Commodity', 'वस्तु'))}</th>
              <th class="num">${escapeHtml(t('Average, NPR', 'औसत, रू'))}</th>
              <th class="num">${escapeHtml(t('Low–high', 'न्यून–उच्च'))}</th>
              <th class="num">${escapeHtml(t('In a week', 'एक हप्तामा'))}</th>
              <th class="num">${escapeHtml(t(`Against a usual ${monthNames[bsMonthNow]}`, `सामान्य ${monthNames[bsMonthNow]}को तुलनामा`))}</th>
            </tr>
          </thead>
          <tbody>
            ${shown
              .map(
                (r) => `
              <tr data-row="${escapeHtml(r.commodity)}" aria-selected="${r.commodity === ui.priceFocus}">
                <td><button type="button" class="link-btn">${escapeHtml(nameOf(r))}</button></td>
                <td class="num"><strong>${formatNumber(r.avg_price, r.avg_price % 1 ? 1 : 0)}</strong> <span class="text-xs text-muted">/${escapeHtml(unitLabel(r.unit))}</span></td>
                <td class="num">${formatNumber(r.min_price)}–${formatNumber(r.max_price)}</td>
                <td class="num">${pct(r.week?.pct)}</td>
                <td class="num">${pct(r.vsUsual)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
      ${list.length > shown.length ? `<button type="button" class="btn btn-sm mt-1" id="btn-price-all">${escapeHtml(t(`Show all ${list.length}`, `सबै ${formatNumber(list.length)} देखाउनुहोस्`))}</button>` : ''}
    `;
    tableHost.querySelector('#btn-price-all')?.addEventListener('click', () => {
      ui.priceShowAll = true;
      paintPrices();
    });
    tableHost.querySelectorAll('[data-row]').forEach((tr) => {
      tr.addEventListener('click', () => {
        ui.priceFocus = tr.dataset.row;
        tableHost.querySelectorAll('[data-row]').forEach((el) => el.setAttribute('aria-selected', String(el === tr)));
        paintDetail();
        if (window.matchMedia('(max-width: 980px)').matches) detailHost.scrollIntoView({ block: 'nearest' });
      });
    });
  }

  function paintDetail() {
    const row = rows.find((r) => r.commodity === ui.priceFocus) || rows[0];
    const values = history.commodities[row.commodity].avg;
    const points = history.dates
      .map((date, i) => ({ date, value: values[i], title: formatBsDate(adToBs(date)).replace(/ \(.*\)$/, '') }))
      .filter((p) => p.value !== null);
    const firstYear = adToBs(history.dates[0]).year;
    const lastYear = adToBs(history.dates[history.dates.length - 1]).year;
    const ticks = [];
    for (let y = firstYear; y <= lastYear; y++) {
      ticks.push({ date: bsToAd(y, 1, 1), label: state.lang === 'ne' ? toDevanagariDigits(y) : `${y} BS` });
    }
    detailHost.innerHTML = `
      <h3 style="margin-bottom:0.15rem">${escapeHtml(nameOf(row))}</h3>
      <p class="text-sm" style="margin-bottom:0.4rem">${escapeHtml(t(row.commodity, row.commodity_en || ''))} · ${escapeHtml(t('NPR per', 'रू प्रति'))} ${escapeHtml(unitLabel(row.unit))}</p>
      ${renderTimeSeriesChart({
        points,
        ticks,
        color: 'var(--monsoon)',
        width: chartWidth(detailHost),
        label: t(`Wholesale price of ${nameOf(row)} over time`, `${nameOf(row)} को थोक मूल्य`),
        unit: ' NPR',
      })}
      <p class="text-xs text-muted" style="margin:0.4rem 0 0">
        ${escapeHtml(t('About one day a week in earlier years, every market day recently.', 'अघिल्ला वर्षमा हप्ताको करिब एक दिन, हालका महिनामा हरेक बजार दिन।'))}
        ${
          row.usual && row.usual.years > 2
            ? escapeHtml(
                t(
                  `In the ${row.usual.years} earlier years on record, it averaged ${formatNumber(row.usual.low)} to ${formatNumber(row.usual.high)} NPR in ${monthNames[bsMonthNow]}.`,
                  `अघिल्ला ${formatNumber(row.usual.years)} वर्षमा ${monthNames[bsMonthNow]} महिनाको औसत रू ${formatNumber(row.usual.low)} देखि ${formatNumber(row.usual.high)} सम्म छ।`
                )
              )
            : ''
        }
      </p>
    `;
  }

  paintPrices();
  paintDetail();
  root.querySelector('#price-search').addEventListener('input', (e) => {
    ui.priceSearch = e.target.value;
    paintPrices();
  });
  root.querySelector('#price-sort').addEventListener('change', (e) => {
    ui.priceSort = e.target.value;
    paintPrices();
  });
  root.querySelector('#btn-price-csv').addEventListener('click', () => {
    downloadCSV(`kalimati_prices_${priceDate}.csv`, latest.prices, latest.metadata.schema);
  });
  root.querySelector('#btn-history-csv').addEventListener('click', () => {
    const out = [];
    for (const [name, entry] of Object.entries(history.commodities)) {
      entry.avg.forEach((value, i) => {
        if (value !== null) {
          const bs = adToBs(history.dates[i]);
          out.push({ date_ad: history.dates[i], date_bs: bs.isoBs, commodity: name, commodity_en: entry.en, unit: entry.unit, avg_price_npr: value });
        }
      });
    }
    out.sort((a, b) => a.date_ad.localeCompare(b.date_ad));
    downloadCSV('kalimati_price_history.csv', out);
  });

  // 2. Measured seasonal curves
  const chartWrap = root.querySelector('#mkt-chart-wrap');
  function updateMarketChart() {
    const active = mkt.commodities.filter((c) => ui.selectedCommodities.includes(c.id));
    const curves = active.map((c) => ({ c, monthly: monthlyPrices(history, c.historyNames) }));
    const only = curves.length === 1 ? curves[0] : null;
    chartWrap.innerHTML = renderLineChart({
      labels: shortMonths,
      series: curves.map(({ c, monthly }) => ({
        name: t(c.name, c.nepali),
        color: c.color,
        values: monthly.map((m) => (m ? Math.round(m.median) : NaN)),
      })),
      band: only
        ? { low: only.monthly.map((m) => (m ? m.low : NaN)), high: only.monthly.map((m) => (m ? m.high : NaN)), color: only.c.color }
        : null,
      width: chartWidth(chartWrap),
      height: 270,
      yLabel: t('Wholesale NPR/kg', 'थोक मूल्य रू/केजी'),
    });
  }
  updateMarketChart();

  root.querySelectorAll('#mkt-commodity-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.cid;
      if (ui.selectedCommodities.includes(id)) {
        if (ui.selectedCommodities.length > 1) {
          ui.selectedCommodities = ui.selectedCommodities.filter((x) => x !== id);
        }
      } else {
        ui.selectedCommodities = [...ui.selectedCommodities.slice(-3), id];
      }
      root.querySelectorAll('#mkt-commodity-chips .chip').forEach((c) => {
        const on = ui.selectedCommodities.includes(c.dataset.cid);
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', String(on));
      });
      updateMarketChart();
    });
  });

  root.querySelector('#btn-mkt-csv').addEventListener('click', () => {
    downloadCSV(
      'kalimati_measured_price_by_bs_month.csv',
      mkt.commodities.flatMap((c) =>
        monthlyPrices(history, c.historyNames).map((m, i) => ({
          commodity: c.name,
          commodity_ne: c.nepali,
          bs_month: BS_MONTHS[i].en,
          median_npr: m ? m.median.toFixed(1) : '',
          cheapest_year_npr: m ? m.low.toFixed(1) : '',
          dearest_year_npr: m ? m.high.toFixed(1) : '',
          years: m ? m.years : 0,
        }))
      )
    );
  });
}

/* ==========================================================================
   SUB-TAB 3: RAITHANE BALI HEIRLOOM SEEDS & COMMUNITY SEED BANKS
   ========================================================================== */

async function renderHeirloomTab(root, ctx) {
  const data = await loadJson('./data/agriculture/heirloom_seeds.json');
  const categories = ['All', ...new Set(data.landraces.map((l) => l.category))];
  const bankDistrictSet = new Set(data.seedBanks.map((b) => b.district.toLowerCase()));

  root.innerHTML = `
    <div class="grid-3 mb-2">
      ${data.institutions
        .map(
          (inst) => `
        <div class="card" style="margin-top:0">
          <span class="badge badge-indigo">${escapeHtml(inst.code)}</span>
          <h3 class="mt-1">${escapeHtml(t(inst.name, inst.nepali))}</h3>
          <p class="text-xs mb-1">${escapeHtml(inst.metrics)}</p>
          <a class="text-xs font-mono" href="${escapeHtml(inst.url)}" target="_blank" rel="noopener">${escapeHtml(inst.url)} ↗</a>
        </div>
      `
        )
        .join('')}
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Raithane Bali (Indigenous Landraces) Explorer', 'रैथाने बाली (स्थानीय जात) विवरणिका'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('10 verified Himalayan heirloom crops from 400 m valleys to 3,500 m trans-Himalayan terraces', '४०० मि बेंसीदेखि ३,५०० मि उच्च हिमाली भेगसम्मका १० प्रमाणित रैथाने बालीहरू'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-heir-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-heir-json">⬇ JSON</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field" style="flex:2 1 260px">
          <label>${escapeHtml(t('Crop Category', 'बाली वर्ग'))}</label>
          <div class="chip-row" id="heir-cat-chips">
            ${categories
              .map(
                (cat) =>
                  `<button type="button" class="chip${ui.heirloomCategory === cat ? ' active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="field">
          <label for="heir-search">${escapeHtml(t('Search Landrace, District or Trait', 'जात, जिल्ला वा विशेषता खोज्नुहोस्'))}</label>
          <input type="text" id="heir-search" value="${escapeHtml(ui.heirloomSearch)}" placeholder="${escapeHtml(t('e.g. Jumla, Schedule D, aromatic, millet…', 'जस्तै: जुम्ला, कागुनो, चिनो, फापर…'))}" />
        </div>
      </div>

      <div id="heir-cards-grid" class="grid-2"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Altitudinal Niche of Nepal’s Raithane Bali (400 m – 3,500 m)', 'नेपालका रैथाने बालीको उचाइगत वितरण (४०० – ३,५०० मि)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Notice how indigenous cereals, millets, pseudocereals, and spices span every Himalayan agro-climatic belt', 'बेंसीको अनदीदेखि जुम्लाको ३,०५० मि मार्सी र ३,५०० मि तिते फापरसम्मको विस्तार'))}</p>
        </div>
      </div>
      ${renderElevationRangeChart({
        minElev: 0,
        maxElev: 4000,
        items: data.landraces.map((l) => ({
          label: t(l.name.replace(/\s*\([^)]*\)/, ''), l.nepali),
          elevMin: l.elevMin,
          elevMax: l.elevMax,
          color:
            l.category.includes('Rice')
              ? 'var(--pine)'
              : l.category.includes('Millet')
              ? 'var(--amber)'
              : l.category.includes('Pseudocereal')
              ? 'var(--indigo)'
              : 'var(--crimson)',
        })),
      })}
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('National Genebank (NAGRC) & Landmark Community Seed Banks Map', 'राष्ट्रिय जिन बैंक (NAGRC) र प्रमुख सामुदायिक बीउ बैंक नक्सा'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Hover or click markers across Nepal to inspect accession focus and conservation milestones', 'विस्तृत विवरण हेर्न नक्साका बिन्दुहरूमा क्लिक गर्नुहोस्'))}</p>
        </div>
      </div>

      <div class="split-60-40">
        <div id="heir-map-container"></div>
        <div id="heir-bank-detail"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Community Contribution · Submit a Raithane Bali Landrace Record', 'सामुदायिक सहभागिता · रैथाने बाली अभिलेख पठाउनुहोस्'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Pre-fill an open GitHub Issue for community seed bank verification and inclusion in Prakriti Nepal', 'सामुदायिक बीउ बैंक प्रमाणीकरणका लागि खुला GitHub Issue तयार गर्नुहोस्'))}</p>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field">
          <label for="iss-landrace">${escapeHtml(t('Landrace Local Name', 'स्थानीय जातको नाम'))}</label>
          <input type="text" id="iss-landrace" value="${escapeHtml(ui.issueLandrace)}" placeholder="e.g. Rato Marsi / Seto Kodo" />
        </div>
        <div class="field">
          <label for="iss-dist">${escapeHtml(t('District / Palika', 'जिल्ला / पालिका'))}</label>
          <input type="text" id="iss-dist" value="${escapeHtml(ui.issueDistrict)}" placeholder="e.g. Lamjung / Marsyangdi" />
        </div>
        <div class="field">
          <label for="iss-elev">${escapeHtml(t('Elevation (m)', 'उचाइ (मिटर)'))}</label>
          <input type="number" id="iss-elev" min="60" max="4700" value="${escapeHtml(ui.issueElevation)}" placeholder="e.g. 1650" />
        </div>
        <div class="field" style="flex:0 1 auto">
          <label>&nbsp;</label>
          <a id="btn-submit-landrace" class="btn btn-primary" target="_blank" rel="noopener">
            🌱 ${escapeHtml(t('Submit Landrace Record ↗', 'रैथाने अभिलेख पठाउनुहोस् ↗'))}
          </a>
        </div>
      </div>
    </div>
  `;

  const gridEl = root.querySelector('#heir-cards-grid');
  const searchEl = root.querySelector('#heir-search');
  const bankDetailEl = root.querySelector('#heir-bank-detail');

  let filteredLandraces = data.landraces;

  function renderLandraceCards() {
    const q = ui.heirloomSearch.trim().toLowerCase();
    filteredLandraces = data.landraces.filter((l) => {
      if (ui.heirloomCategory !== 'All' && l.category !== ui.heirloomCategory) return false;
      if (q) {
        const hay = `${l.name} ${l.nepali} ${l.scientific} ${l.category} ${l.districts.join(' ')} ${l.status} ${l.traits.join(' ')} ${l.culturalNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filteredLandraces.length) {
      gridEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1">${escapeHtml(t('No landraces match your search filter.', 'खोजिएको रैथाने बाली भेटिएन।'))}</div>`;
      return;
    }

    gridEl.innerHTML = filteredLandraces
      .map(
        (l) => `
      <article style="border:1px solid var(--border);border-radius:var(--radius);padding:0.95rem 1.05rem;background:var(--surface-elevated);display:flex;flex-direction:column;gap:0.45rem">
        <div class="flex-between">
          <div>
            <h3 style="margin:0">${escapeHtml(l.name)} <span class="text-muted" style="font-weight:500">· ${escapeHtml(l.nepali)}</span></h3>
            <div class="text-xs text-muted"><em>${escapeHtml(l.scientific)}</em></div>
          </div>
          <span class="badge ${l.status.includes('Registered') || l.status.includes('PPB') ? 'badge-green' : 'badge-amber'}">${escapeHtml(l.status)}</span>
        </div>

        <div class="flex-row text-xs">
          <span class="badge badge-teal">⛰ ${formatNumber(l.elevMin)}–${formatNumber(l.elevMax)} m</span>
          <span class="badge badge-muted">${escapeHtml(l.category)}</span>
          <span class="text-muted"><strong>${escapeHtml(t('Districts:', 'जिल्ला:'))}</strong> ${escapeHtml(l.districts.map(prettyDistrictName).join(', '))}</span>
        </div>

        <div class="text-xs"><strong>${escapeHtml(t('Yield & Registry:', 'उत्पादन र दर्ता:'))}</strong> ${escapeHtml(l.yieldNote)}</div>
        <div class="chip-row">
          ${l.traits.map((tr) => `<span class="badge badge-muted" style="font-weight:600">${escapeHtml(tr)}</span>`).join('')}
        </div>
        <div class="text-xs text-muted" style="border-top:1px solid var(--border);padding-top:0.45rem;margin-top:auto">
          <strong>${escapeHtml(t('Cultural Heritage:', 'सांस्कृतिक महत्व:'))}</strong> ${escapeHtml(l.culturalNote)}
        </div>
      </article>
    `
      )
      .join('');
  }

  let mapApi = null;

  function renderBankDetail(bankId) {
    ui.selectedBankId = bankId;
    const bank = data.seedBanks.find((b) => b.id === bankId) || data.seedBanks[0];
    if (mapApi) mapApi.update({ selectedDistrict: bank.district });
    bankDetailEl.innerHTML = `
      <div style="border:1px solid var(--border);border-top:4px solid ${bank.color};border-radius:var(--radius);padding:1rem;background:var(--surface-elevated)">
        <span class="badge ${bank.type === 'National Genebank' ? 'badge-crimson' : 'badge-green'}">${escapeHtml(bank.type)}</span>
        <h3 class="mt-1">${escapeHtml(t(bank.name, bank.nepali))}</h3>
        <div class="text-xs text-muted mb-1">
          ${escapeHtml(bank.district)}, ${escapeHtml(bank.province)} Province ·
          <span class="font-mono">${bank.lat.toFixed(3)}°N, ${bank.lon.toFixed(3)}°E</span>
        </div>
        <div class="text-xs mb-1"><strong>${escapeHtml(t('Milestone:', 'स्थापना / कोसेढुङ्गा:'))}</strong> ${escapeHtml(bank.established)}</div>
        <div class="text-xs mb-1"><strong>${escapeHtml(t('Collections:', 'बीउ संग्रह:'))}</strong> ${escapeHtml(bank.accessions)}</div>
        <p class="text-sm mb-2">${escapeHtml(bank.focusCrops)}</p>

        <div style="border-top:1px solid var(--border);padding-top:0.65rem">
          <div class="text-xs text-muted mb-1"><strong>${escapeHtml(t('Jump to Seed Bank:', 'बीउ बैंक छान्नुहोस्:'))}</strong></div>
          <div class="chip-row">
            ${data.seedBanks
              .map(
                (b) =>
                  `<button type="button" class="chip${b.id === bank.id ? ' active' : ''}" data-bank-btn="${escapeHtml(b.id)}">${escapeHtml(b.name.replace(' Community Seed Bank', '').replace(' National Genebank', ''))}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    bankDetailEl.querySelectorAll('[data-bank-btn]').forEach((btn) => {
      btn.addEventListener('click', () => renderBankDetail(btn.dataset.bankBtn));
    });
  }

  renderLandraceCards();
  renderBankDetail(ui.selectedBankId);

  // Mount interactive Nepal 77-district map
  const mapEl = root.querySelector('#heir-map-container');
  const initBank = data.seedBanks.find((b) => b.id === ui.selectedBankId) || data.seedBanks[0];
  mapApi = await createNepalMap(mapEl, {
    selectedDistrict: initBank.district,
    colorByDistrict: (p) => {
      if (bankDistrictSet.has((p.name || '').toLowerCase())) {
        return 'rgba(27, 94, 67, 0.42)';
      }
      return PROVINCE_COLORS[p.province] || '#dce3df';
    },
    points: data.seedBanks.map((b) => ({
      lat: b.lat,
      lon: b.lon,
      label: b.name.replace(' Community Seed Bank', '').replace(' National Genebank', ''),
      color: b.color,
      radius: b.type === 'National Genebank' ? 7.5 : 6,
      showLabel: true,
      tooltipHtml: `<strong>${escapeHtml(b.name)}</strong><br><span class="text-xs">${escapeHtml(b.district)} · ${escapeHtml(b.established)}</span><br><span class="text-xs text-muted">${escapeHtml(b.accessions)}</span>`,
      onClick: () => renderBankDetail(b.id),
    })),
    legend: [
      { color: '#b8323e', label: t('NAGRC National Genebank (NPL069)', 'राष्ट्रिय जिन बैंक (NAGRC)') },
      { color: '#1b5e43', label: t('Landmark Community Seed Banks (5)', 'प्रमुख सामुदायिक बीउ बैंक (५)') },
      { color: 'rgba(27, 94, 67, 0.42)', label: t('Host Districts', 'बीउ बैंक जिल्ला') },
    ],
  });

  // Wire filters
  root.querySelectorAll('#heir-cat-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      ui.heirloomCategory = chip.dataset.cat;
      root.querySelectorAll('#heir-cat-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.cat === ui.heirloomCategory));
      renderLandraceCards();
    });
  });

  searchEl.addEventListener('input', () => {
    ui.heirloomSearch = searchEl.value;
    renderLandraceCards();
  });

  // Wire GitHub Issue builder
  const issLandrace = root.querySelector('#iss-landrace');
  const issDist = root.querySelector('#iss-dist');
  const issElev = root.querySelector('#iss-elev');
  const issBtn = root.querySelector('#btn-submit-landrace');

  function syncIssueUrl() {
    ui.issueLandrace = issLandrace.value;
    ui.issueDistrict = issDist.value;
    ui.issueElevation = issElev.value;
    const title = ui.issueLandrace
      ? `[Raithane Bali] ${ui.issueLandrace}${ui.issueDistrict ? ` (${ui.issueDistrict})` : ''}`
      : '[Raithane Bali] New Heirloom Landrace Submission';
    issBtn.href = generateGitHubIssueUrl('heirloom-seed-record.yml', title, {
      landrace_name: ui.issueLandrace,
      district: ui.issueDistrict,
      elevation_m: ui.issueElevation,
    });
  }
  syncIssueUrl();
  [issLandrace, issDist, issElev].forEach((el) => el.addEventListener('input', syncIssueUrl));

  // Wire exports
  root.querySelector('#btn-heir-csv').addEventListener('click', () => {
    downloadCSV('nepal_raithane_bali_landraces.csv', filteredLandraces, [
      'id', 'name', 'nepali', 'scientific', 'category', 'elevMin', 'elevMax', 'districts', 'status', 'yieldNote', 'traits', 'culturalNote',
    ]);
  });
  root.querySelector('#btn-heir-json').addEventListener('click', () => {
    downloadJSON('nepal_raithane_bali_landraces.json', data);
  });
}

/* ==========================================================================
   SUB-TAB 4: INTERACTIVE PEST IPM TRIAGE & 26 BANNED HAZARDOUS PESTICIDES
   ========================================================================== */

async function renderPestsTab(root, ctx) {
  const data = await loadJson('./data/agriculture/pest_ipm.json');
  const crops = ['All', ...new Set(data.pests.map((p) => p.crop))];
  const chemClasses = ['All', ...new Set(data.bannedPesticides.map((b) => b.chemicalClass))];

  root.innerHTML = `
    <div class="callout science">
      <strong>${escapeHtml(t('PQPMC / NARC Integrated Pest Management (IPM) Protocol:', 'PQPMC / नार्क एकीकृत शत्रुजीव व्यवस्थापन (IPM) सिद्धान्त:'))}</strong>
      ${escapeHtml(t(data.metadata.safetyNotice, data.metadata.safetyNoticeNe))}
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Interactive Crop & Symptom Diagnostic Triage Tool', 'बाली र लक्षण अनुसार रोग-कीरा पहिचान तथा IPM उपचार'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Step 1: Select Crop & Farm Altitude → Step 2: Toggle observed symptoms → Live scored IPM protocol with exact PQPMC dosages.', 'चरण १: बाली र उचाइ छान्नुहोस् → चरण २: देखिएको लक्षण छान्नुहोस् → प्रत्यक्ष IPM तथा प्रमाणित PQPMC मात्रा प्राप्त गर्नुहोस्।'))}</p>
        </div>
        <button type="button" class="btn btn-sm" id="btn-pest-reset">↺ ${escapeHtml(t('Clear Symptoms', 'लक्षण खाली गर्नुहोस्'))}</button>
      </div>

      <div class="filter-bar">
        <div class="field" style="flex:1.8 1 260px">
          <label>${escapeHtml(t('Step 1 · Select Crop', 'चरण १ · बाली छान्नुहोस्'))}</label>
          <div class="chip-row" id="pest-crop-chips">
            ${crops
              .map(
                (c) =>
                  `<button type="button" class="chip${ui.pestCrop === c ? ' active' : ''}" data-pcrop="${escapeHtml(c)}">${escapeHtml(c)}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="field" style="flex:1 1 200px">
          <label for="pest-elev">
            ${escapeHtml(t('Farm / Orchard Elevation:', 'खेत / बगैंचाको उचाइ:'))}
            <strong id="pest-elev-val" class="font-mono">${formatNumber(ui.pestElevationM)} m</strong>
          </label>
          <input type="range" id="pest-elev" min="60" max="3600" step="50" value="${ui.pestElevationM}" />
          <div class="text-xs text-muted">${escapeHtml(t('Checks Citrus Greening vector (<1,400 m) & high-altitude pest range', 'सुन्तला ग्रिनिङ कीरा (<१,४०० मि) र उचाइ जोखिम जाँच गर्छ'))}</div>
        </div>
      </div>

      <div id="pest-elev-alert"></div>

      <div class="mb-2">
        <div class="text-xs text-muted mb-1" style="text-transform:uppercase;font-weight:700;letter-spacing:0.03em">
          ${escapeHtml(t('Step 2 · Toggle Observed Field Symptoms (click all that apply):', 'चरण २ · खेतबारीमा देखिएका लक्षणहरू छान्नुहोस्:'))}
        </div>
        <div class="chip-row" id="pest-symptom-chips"></div>
      </div>

      <div id="pest-results-wrap"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Nepal’s 26 Banned Hazardous Pesticides (Gazette Reference Drawer)', 'नेपालमा प्रतिबन्धित २६ घातक रासायनिक विषादी (राजपत्र सन्दर्भ)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Gazetted bans under Nepal’s Pesticide Management Act — illegal to import, sell, distribute, or apply', 'विषादी व्यवस्थापन ऐन अन्तर्गत आयात, बिक्री र प्रयोग पूर्ण प्रतिबन्धित २६ विषादी'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-crimson btn-sm" id="btn-toggle-banned">
            ${ui.bannedDrawerOpen ? escapeHtml(t('Hide 26 Banned List', 'सूची लुकाउनुहोस्')) : escapeHtml(t('Open 26 Banned Pesticides Drawer', '२६ प्रतिबन्धित विषादी सूची खोल्नुहोस्'))}
          </button>
          <button type="button" class="btn btn-sm" id="btn-banned-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="btn-banned-json">⬇ JSON</button>
        </div>
      </div>

      <div id="banned-drawer" style="display:${ui.bannedDrawerOpen ? 'block' : 'none'}">
        <div class="filter-bar">
          <div class="field">
            <label for="banned-search">${escapeHtml(t('Search Banned Active Ingredient', 'प्रतिबन्धित विषादी खोज्नुहोस्'))}</label>
            <input type="text" id="banned-search" value="${escapeHtml(ui.bannedSearch)}" placeholder="${escapeHtml(t('e.g. Chlorpyrifos, Paraquat, DDT, Carbofuran…', 'जस्तै: क्लोरपाइरिफस, पाराक्वाट, डिडिटी…'))}" />
          </div>
          <div class="field">
            <label for="banned-class">${escapeHtml(t('Chemical Class', 'रासायनिक वर्ग'))}</label>
            <select id="banned-class">
              ${chemClasses
                .map((cc) => `<option value="${escapeHtml(cc)}" ${cc === ui.bannedClass ? 'selected' : ''}>${escapeHtml(cc)}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div id="banned-table-wrap"></div>
      </div>
    </div>
  `;

  const elevInput = root.querySelector('#pest-elev');
  const elevValEl = root.querySelector('#pest-elev-val');
  const elevAlertEl = root.querySelector('#pest-elev-alert');
  const symChipsEl = root.querySelector('#pest-symptom-chips');
  const resultsEl = root.querySelector('#pest-results-wrap');
  const bannedDrawer = root.querySelector('#banned-drawer');
  const toggleBannedBtn = root.querySelector('#btn-toggle-banned');
  const bannedSearchEl = root.querySelector('#banned-search');
  const bannedClassEl = root.querySelector('#banned-class');
  const bannedTableWrap = root.querySelector('#banned-table-wrap');

  function getRelevantPests() {
    return ui.pestCrop === 'All' ? data.pests : data.pests.filter((p) => p.crop === ui.pestCrop);
  }

  function renderSymptomChips() {
    const pests = getRelevantPests();
    const allSymptoms = pests.flatMap((p) =>
      p.symptoms.map((s) => ({
        ...s,
        crop: p.crop,
        cropNe: p.cropNe,
      }))
    );

    symChipsEl.innerHTML = allSymptoms
      .map((s) => {
        const active = ui.selectedSymptoms.has(s.id);
        return `
          <button type="button" class="chip${active ? ' active' : ''}" data-sym="${escapeHtml(s.id)}" style="text-align:left;border-radius:var(--radius-sm);padding:0.4rem 0.65rem">
            <strong>[${escapeHtml(t(s.crop, s.cropNe))}]</strong> ${escapeHtml(t(s.en, s.ne))}
          </button>
        `;
      })
      .join('');

    symChipsEl.querySelectorAll('[data-sym]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.sym;
        if (ui.selectedSymptoms.has(sid)) ui.selectedSymptoms.delete(sid);
        else ui.selectedSymptoms.add(sid);
        btn.classList.toggle('active', ui.selectedSymptoms.has(sid));
        renderTriageResults();
      });
    });
  }

  function renderTriageResults() {
    elevValEl.textContent = `${formatNumber(ui.pestElevationM)} m`;
    const pests = getRelevantPests();

    // Score each pest against toggled symptoms
    const scored = pests
      .map((p) => {
        const total = p.symptoms.length;
        const matched = p.symptoms.filter((s) => ui.selectedSymptoms.has(s.id)).length;
        const scorePct = total ? Math.round((matched / total) * 100) : 0;
        return { pest: p, matched, total, scorePct };
      })
      .sort((a, b) => b.scorePct - a.scorePct || b.matched - a.matched);

    const anySelected = [...ui.selectedSymptoms].some((sid) =>
      pests.some((p) => p.symptoms.some((s) => s.id === sid))
    );

    // Elevation warning for Citrus HLB (<1,400 m)
    const citrusActive =
      ui.pestCrop === 'Citrus' ||
      scored.some((item) => item.pest.id === 'citrus-greening' && item.matched > 0);
    const hlbPest = data.pests.find((p) => p.id === 'citrus-greening');

    if (citrusActive && ui.pestElevationM < 1400 && hlbPest) {
      elevAlertEl.innerHTML = `
        <div class="callout danger">
          <strong>⚠ ${escapeHtml(t('ELEVATION VECTOR WARNING (< 1,400 m):', 'उचाइगत कीरा जोखिम चेतावनी (< १,४०० मि):'))}</strong>
          ${escapeHtml(t(hlbPest.elevationWarning, hlbPest.elevationWarningNe))}
        </div>
      `;
    } else if (citrusActive && ui.pestElevationM >= 1400) {
      elevAlertEl.innerHTML = `
        <div class="callout science">
          <strong>✓ ${escapeHtml(t(`Citrus Nursery Elevation Note (${formatNumber(ui.pestElevationM)} m ≥ 1,400 m):`, `सुन्तला नर्सरी उचाइ सूचना (${formatNumber(ui.pestElevationM)} मि ≥ १,४०० मि):`))}</strong>
          ${escapeHtml(
            t(
              'Historically above the primary Diaphorina citri (Asian Citrus Psyllid) zone, though warming is shifting vectors upslope — still enforce certified disease-free saplings and prohibit bringing budwood from lower valleys.',
              'ऐतिहासिक रूपमा सिट्रस सिला कीराको मुख्य क्षेत्रभन्दा माथि भए तापनि जलवायु परिवर्तनले जोखिम बढ्दैछ — सधैं प्रमाणित रोगरहित बेर्ना मात्र प्रयोग गर्नुहोस्।'
            )
          )}
        </div>
      `;
    } else {
      elevAlertEl.innerHTML = '';
    }

    const displayList = anySelected ? scored.filter((s) => s.matched > 0) : scored;

    resultsEl.innerHTML = `
      <div class="flex-between mb-1">
        <h3>${escapeHtml(
          anySelected
            ? t(`Scored Diagnostic Matches (${displayList.length})`, `लक्षण मिलेका रोग-कीरा नतिजा (${formatNumber(displayList.length)})`)
            : t(`All Verified Nepal IPM Profiles (${displayList.length}) — toggle symptoms above to diagnose`, `प्रमाणित नेपाल IPM प्रोफाइलहरू (${formatNumber(displayList.length)}) — पहिचानका लागि माथि लक्षण छान्नुहोस्`)
        )}</h3>
      </div>

      <div style="display:flex;flex-direction:column;gap:0.9rem">
        ${displayList
          .map(({ pest: p, matched, total, scorePct }) => {
            const isCitrusLow = p.id === 'citrus-greening' && ui.pestElevationM < p.elevMaxM;
            const outOfElev = ui.pestElevationM > p.elevMaxM;
            return `
            <article style="border:1px solid ${scorePct >= 50 ? 'var(--crimson)' : 'var(--border)'};border-left:5px solid ${scorePct >= 50 ? 'var(--crimson)' : 'var(--pine)'};border-radius:var(--radius);padding:1rem 1.1rem;background:var(--surface-elevated)">
              <div class="flex-between">
                <div>
                  <div class="flex-row">
                    <span class="badge badge-teal">${escapeHtml(t(p.crop, p.cropNe))}</span>
                    <h3 style="margin:0">${escapeHtml(p.name)} <span class="text-muted" style="font-weight:500">· ${escapeHtml(p.nepali)}</span></h3>
                  </div>
                  <div class="text-xs text-muted mt-1">
                    <em>${escapeHtml(p.scientific)}</em> ·
                    ${escapeHtml(t('First reported in Nepal:', 'नेपालमा पहिलो अभिलेख:'))} ${escapeHtml(p.firstReportedNepal)}
                  </div>
                </div>
                <div style="min-width:155px;text-align:right">
                  ${
                    anySelected
                      ? `<div class="font-mono" style="font-weight:800;font-size:1.05rem;color:${scorePct >= 50 ? 'var(--crimson)' : 'var(--pine)'}">${formatNumber(scorePct)}% ${escapeHtml(t('Match', 'मिलान'))} (${matched}/${total})</div>
                         <div class="meter-bar mt-1"><div class="meter-fill" style="width:${scorePct}%;background:${scorePct >= 50 ? 'var(--crimson)' : 'var(--pine)'}"></div></div>`
                      : `<span class="badge badge-muted">Max Elev: ${formatNumber(p.elevMaxM)} m</span>`
                  }
                </div>
              </div>

              ${
                isCitrusLow
                  ? `<div class="callout danger mt-1 mb-1 text-xs"><strong>⚠ ${escapeHtml(t('HLB Vector Zone Alert:', 'सिट्रस सिला क्षेत्र चेतावनी:'))}</strong> ${escapeHtml(t(p.elevationWarning, p.elevationWarningNe))}</div>`
                  : ''
              }
              ${
                outOfElev
                  ? `<div class="callout mt-1 mb-1 text-xs">${escapeHtml(t(`Note: Selected elevation (${ui.pestElevationM} m) exceeds typical upper limit (${p.elevMaxM} m) for ${p.name}.`, `सूचना: छानिएको उचाइ (${formatNumber(ui.pestElevationM)} मि) सामान्य माथिल्लो सीमा (${formatNumber(p.elevMaxM)} मि) भन्दा बढी छ।`))}</div>`
                  : ''
              }

              <div class="grid-2 mt-1 mb-1 text-xs">
                <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.55rem 0.7rem">
                  <strong>${escapeHtml(t('Documented Yield Loss:', 'उत्पादन क्षति:'))}</strong> ${escapeHtml(p.yieldLoss)}
                </div>
                <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.55rem 0.7rem">
                  <strong>${escapeHtml(t('Economic Threshold Level (ETL):', 'आर्थिक क्षति स्तर (ETL):'))}</strong> ${escapeHtml(p.etl)}
                </div>
              </div>

              <div class="grid-3 mt-1">
                <div>
                  <h4 class="text-xs" style="text-transform:uppercase;color:var(--pine)">1. ${escapeHtml(t('Cultural IPM', 'कृषिकर्म व्यवस्थापन'))}</h4>
                  <ul class="text-xs text-muted" style="margin:0.3rem 0 0;padding-left:1.1rem">
                    ${p.culturalIpm.map((x) => `<li style="margin-bottom:0.25rem">${escapeHtml(x)}</li>`).join('')}
                  </ul>
                </div>
                <div>
                  <h4 class="text-xs" style="text-transform:uppercase;color:var(--monsoon)">2. ${escapeHtml(t('Biological & Traps', 'जैविक तथा पासो विधि'))}</h4>
                  <ul class="text-xs text-muted" style="margin:0.3rem 0 0;padding-left:1.1rem">
                    ${p.biologicalIpm.map((x) => `<li style="margin-bottom:0.25rem">${escapeHtml(x)}</li>`).join('')}
                  </ul>
                </div>
                <div>
                  <h4 class="text-xs" style="text-transform:uppercase;color:var(--crimson)">3. ${escapeHtml(t('PQPMC / NARC Dosages', 'PQPMC / नार्क विषादी मात्रा'))}</h4>
                  <div style="display:flex;flex-direction:column;gap:0.35rem;margin-top:0.3rem">
                    ${p.chemicalProtocol
                      .map(
                        (cp) => `
                      <div class="text-xs" style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.4rem 0.55rem">
                        <strong>${escapeHtml(cp.active)}</strong><br/>
                        <span class="font-mono" style="color:var(--crimson);font-weight:700">${escapeHtml(cp.dosage)}</span>
                        <div class="text-muted">${escapeHtml(cp.timing)}</div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              </div>
            </article>
          `;
          })
          .join('')}
      </div>
    `;
  }

  let filteredBanned = data.bannedPesticides;

  function renderBannedTable() {
    const q = ui.bannedSearch.trim().toLowerCase();
    filteredBanned = data.bannedPesticides.filter((b) => {
      if (ui.bannedClass !== 'All' && b.chemicalClass !== ui.bannedClass) return false;
      if (q) {
        const hay = `${b.name} ${b.nepali} ${b.chemicalClass} ${b.whoHazard} ${b.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filteredBanned.length) {
      bannedTableWrap.innerHTML = `<div class="empty-state">${escapeHtml(t('No banned pesticides match that search term.', 'खोजिएको प्रतिबन्धित विषादी भेटिएन।'))}</div>`;
      return;
    }

    bannedTableWrap.innerHTML = `
      <div class="text-xs text-muted mb-1">${escapeHtml(t(`Showing ${filteredBanned.length} of ${data.bannedPesticides.length} gazetted banned pesticides in Nepal.`, `नेपालमा प्रतिबन्धित कुल ${formatNumber(data.bannedPesticides.length)} मध्ये ${formatNumber(filteredBanned.length)} देखाइएको छ।`))}</div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${escapeHtml(t('Banned Active Ingredient', 'प्रतिबन्धित विषादी'))}</th>
              <th>${escapeHtml(t('Chemical Class', 'रासायनिक वर्ग'))}</th>
              <th>${escapeHtml(t('WHO / Convention Risk', 'खतरा वर्ग'))}</th>
              <th>${escapeHtml(t('Regulatory Basis', 'प्रतिबन्धको आधार'))}</th>
            </tr>
          </thead>
          <tbody>
            ${filteredBanned
              .map(
                (b) => `
              <tr>
                <td class="font-mono text-xs">${formatNumber(b.rank)}</td>
                <td><strong>${escapeHtml(b.name)}</strong> <span class="text-xs text-muted">· ${escapeHtml(b.nepali)}</span></td>
                <td><span class="badge badge-muted">${escapeHtml(b.chemicalClass)}</span></td>
                <td><span class="badge badge-crimson">${escapeHtml(b.whoHazard)}</span></td>
                <td class="text-xs text-muted">${escapeHtml(b.reason)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  renderSymptomChips();
  renderTriageResults();
  renderBannedTable();

  // Wire crop selector
  root.querySelectorAll('#pest-crop-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      ui.pestCrop = chip.dataset.pcrop;
      root.querySelectorAll('#pest-crop-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.pcrop === ui.pestCrop));
      renderSymptomChips();
      renderTriageResults();
    });
  });

  elevInput.addEventListener('input', () => {
    ui.pestElevationM = Number(elevInput.value);
    renderTriageResults();
  });

  root.querySelector('#btn-pest-reset').addEventListener('click', () => {
    ui.selectedSymptoms.clear();
    renderSymptomChips();
    renderTriageResults();
  });

  // Wire banned drawer
  toggleBannedBtn.addEventListener('click', () => {
    ui.bannedDrawerOpen = !ui.bannedDrawerOpen;
    bannedDrawer.style.display = ui.bannedDrawerOpen ? 'block' : 'none';
    toggleBannedBtn.textContent = ui.bannedDrawerOpen
      ? t('Hide 26 Banned List', 'सूची लुकाउनुहोस्')
      : t('Open 26 Banned Pesticides Drawer', '२६ प्रतिबन्धित विषादी सूची खोल्नुहोस्');
  });

  bannedSearchEl.addEventListener('input', () => {
    ui.bannedSearch = bannedSearchEl.value;
    renderBannedTable();
  });

  bannedClassEl.addEventListener('change', () => {
    ui.bannedClass = bannedClassEl.value;
    renderBannedTable();
  });

  root.querySelector('#btn-banned-csv').addEventListener('click', () => {
    downloadCSV('nepal_26_banned_pesticides.csv', filteredBanned, [
      'rank', 'name', 'nepali', 'chemicalClass', 'whoHazard', 'reason',
    ]);
  });
  root.querySelector('#btn-banned-json').addEventListener('click', () => {
    downloadJSON('nepal_26_banned_pesticides.json', data.bannedPesticides);
  });
}
