/**
 * Prakriti Nepal · Open Data, APIs, Pipelines & Citizen-Science Catalog Hub
 *
 * Exports:
 *  - renderCatalogHub(container, ctx)
 *
 * Sub-tabs:
 *  1. datasets   : 58 verified Nepal datasets, APIs, tools & scientific DOIs with search,
 *                  category chips, CORS-browser & No-Auth toggles, Copy URL, CSV/JSON export.
 *  2. pipelines  : Visual architecture of the 4 Python 3.12 stdlib GitHub Actions sync scripts,
 *                  validate.py QA suite, AND live Bikram Sambat <-> Gregorian (NPT) converter.
 *  3. contribute : 6 zero-backend GitHub Issue Form citizen-science launchers, 1-click BibTeX &
 *                  APA citations, and Zenodo archival + MIT / CC-BY-4.0 dual-licensing guide.
 */

import {
  loadJson,
  t,
  escapeHtml,
  formatNumber,
  downloadCSV,
  downloadJSON,
  copyText,
  adToBs,
  bsToAd,
  todayInNepal,
  formatBsDate,
  BS_MONTHS,
  BS_MONTH_DAYS,
  FIRST_PROVISIONAL_BS_YEAR,
  generateGitHubIssueUrl,
  REPO_SLUG,
  toDevanagariDigits,
  loadSnapshot,
  formatAge,
} from '../core/nepalCore.js';

const SUB_TABS = [
  { id: 'datasets', en: 'Datasets, APIs & DOIs', ne: 'डाटासेट, एपीआई र अनुसन्धान' },
  { id: 'pipelines', en: 'Python Pipelines & BS Converter', ne: 'पाइपलाइन र वि.सं. रूपान्तरक' },
  { id: 'contribute', en: 'Citizen Science & Cite', ne: 'नागरिक विज्ञान र उद्धरण' },
];

const PIPELINE_SPECS = [
  {
    script: 'scripts/sync_open_meteo.py',
    badge: 'Daily, about 11:00 NPT',
    badgeClass: 'badge-teal',
    output: 'data/monsoon/live_weather_snapshot.json',
    sources: 'Open-Meteo Forecast API + Open-Meteo CAMS Air Quality API (keyless, CC BY 4.0)',
    summaryEn: 'Fetches 7-day daily precipitation/temperature forecasts and live US AQI / PM2.5 / PM10 for 8 elevation-spanning Nepal stations (Kathmandu, Pokhara, Biratnagar, Nepalgunj, Jumla, Jomsom, Namche Bazaar, Dhangadhi).',
    summaryNe: '८ नेपाली जलवायु केन्द्रहरूको ७-दिने मौसम पूर्वानुमान र वायु गुणस्तर (PM2.5/AQI) अद्यावधिक गर्छ।',
    cli: 'python scripts/sync_open_meteo.py --dry-run',
  },
  {
    script: 'scripts/sync_gbif_inat.py',
    badge: 'Daily, about 11:00 NPT',
    badgeClass: 'badge-green',
    output: 'data/biodiversity/live_occurrences_snapshot.json',
    sources: 'GBIF API v1 (country=NP; Aves=212; 6 Papilionoidea family keys) + iNaturalist API v1 (place_id=7335)',
    summaryEn: 'Queries georeferenced bird and true-butterfly (excluding moths) occurrences in Nepal and recent research-grade iNaturalist citizen-science sightings with Nepal bounding-box verification.',
    summaryNe: 'नेपालका चरा र पुतली (६ Papilionoidea परिवार) को GBIF तथा iNaturalist अभिलेख संकलन गर्छ।',
    cli: 'python scripts/sync_gbif_inat.py --dry-run',
  },
  {
    script: 'scripts/sync_firms_bipad.py',
    badge: 'Daily, about 11:00 NPT',
    badgeClass: 'badge-coral',
    output: 'data/monsoon/live_hazards_snapshot.json',
    sources: 'NASA FIRMS VIIRS NOAA-20 and NOAA-21 24h CSVs (keyless) + NDRRMA BIPAD Portal API v1 (/incident/, /river-stations/, /rain-stations/)',
    summaryEn: 'Keeps NASA VIIRS 375 m heat detections that fall inside Nepal’s border, with their district, and adds recent BIPAD incidents and DHM river and rain gauges measured in the last 24 hours.',
    summaryNe: 'NASA FIRMS डढेलो डेटा र BIPAD विपद् तथा नदी सतह विवरण संकलन गर्छ।',
    cli: 'python scripts/sync_firms_bipad.py --dry-run',
  },
  {
    script: 'scripts/sync_kalimati.py',
    badge: 'Best-Effort Daily',
    badgeClass: 'badge-amber',
    output: 'data/agriculture/live_kalimati_snapshot.json (+ .csv), kalimati_history.json',
    sources: 'KFVMDB kalimatimarket.gov.np (HTML table parser with non-destructive fallback)',
    summaryEn: 'Reads KFVMDB’s daily wholesale price table with its own printed BS date, adds it to a price history that starts in Baisakh 2079, and picks up any recent day an earlier run missed.',
    summaryNe: 'कालीमाटी थोक बजारको दैनिक मूल्य तालिका ६-स्तम्भ संरचनामा सुरक्षित रूपान्तरण गर्छ।',
    cli: 'python scripts/sync_kalimati.py --dry-run',
  },
  {
    script: 'scripts/validate.py',
    badge: 'Every PR & Push',
    badgeClass: 'badge-indigo',
    output: 'Exit code 0 (PASS) / 1 (FAIL)',
    sources: 'All data/**/*.json, js/**/*.js, .github/workflows/*.yml, .github/ISSUE_TEMPLATE/*.yml',
    summaryEn: 'Enforces 77 districts, 753 local levels + 22 protected areas (775 ADM3), Nepal bbox coordinate bounds across all JSONs, ES module export signatures, and GitHub workflow/template presence.',
    summaryNe: '७७ जिल्ला, ७५३ स्थानीय तह + २२ संरक्षित क्षेत्र, नेपाल भौगोलिक सीमा र JSON शुद्धता परीक्षण गर्छ।',
    cli: 'python scripts/validate.py',
  },
];

const ISSUE_FORMS = [
  {
    template: 'biodiversity-sighting.yml',
    icon: '🦋',
    badgeClass: 'badge-green',
    tagEn: 'Birds · Butterflies · Wildlife',
    tagNe: 'पक्षी · पुतली · वन्यजन्तु',
    titleEn: 'Biodiversity Sighting Report',
    titleNe: 'जैविक विविधता अवलोकन रिपोर्ट',
    defaultIssueTitle: '[Sighting] ',
    descEn: 'Log a Nepal bird, butterfly, mammal, amphibian, or flora sighting with GPS coordinates, elevation, BS/AD date, habitat, and photo evidence link.',
    descNe: 'जीपीएस स्थान, उचाइ, वि.सं. मिति र वासस्थानसहित वन्यजन्तु, पक्षी वा पुतली अवलोकन दर्ता गर्नुहोस्।',
  },
  {
    template: 'phenology-observation.yml',
    icon: '🌺',
    badgeClass: 'badge-crimson',
    tagEn: 'Bloom · Migration · Harvest',
    tagNe: 'फुल फुल्ने · बसाइँसराइ · बाली',
    titleEn: 'Himalayan Phenology Observation',
    titleNe: 'हिमाली ऋतुविज्ञान अवलोकन',
    defaultIssueTitle: '[Phenology] ',
    descEn: 'Track first blooming of Rhododendron (Lali Gurans), first cuckoo call (Kaphal Pakyo), apple flowering, or monsoon paddy transplanting across elevations.',
    descNe: 'लालीगुराँस फुल्ने, काफल पाक्यो कराउने वा बाली रोपाइँ समयको उचाइगत अभिलेख राख्नुहोस्।',
  },
  {
    template: 'springshed-log.yml',
    icon: '💧',
    badgeClass: 'badge-teal',
    tagEn: 'Mul · Dhara · Discharge',
    tagNe: 'मुल · धारा · पानी बहाव',
    titleEn: 'Springshed Discharge & Water Log',
    titleNe: 'मुहान तथा पानी बहाव अभिलेख',
    defaultIssueTitle: '[Springshed] ',
    descEn: 'Record spring (mul / kuuwa / dhara) flow rate (L/min), seasonal drying status, geology, and local recharge interventions aligned with the ICIMOD 6-Step Protocol.',
    descNe: 'पहाडी मुहानको पानी बहाव (लिटर/मिनेट), सुक्ने अवस्था र पुनर्भरण कार्य दर्ता गर्नुहोस्।',
  },
  {
    template: 'landslide-road-report.yml',
    icon: '⛰',
    badgeClass: 'badge-coral',
    tagEn: 'Slope Failure · Highway',
    tagNe: 'पहिरो · राजमार्ग अवरोध',
    titleEn: 'Landslide & Road Corridor Report',
    titleNe: 'पहिरो र राजमार्ग अवरोध रिपोर्ट',
    defaultIssueTitle: '[Landslide] ',
    descEn: 'Submit non-emergency scientific documentation of monsoon landslides, debris flows, or highway blockages with rainfall context and coordinates (in an emergency call the disaster hotline, 1234).',
    descNe: 'मनसुनी पहिरो तथा सडक अवरोधको वैज्ञानिक अभिलेख (आपतकालीन उद्धारको लागि सधैं १२३४ मा कल गर्नुहोस्)।',
  },
  {
    template: 'ethnobiology-name.yml',
    icon: '🗣',
    badgeClass: 'badge-indigo',
    tagEn: '7+ Nepal Languages',
    tagNe: 'बहुभाषिक स्थानीय नाम',
    titleEn: 'Multilingual Ethnobiology Record',
    titleNe: 'स्थानीय भाषामा जैविक नाम अभिलेख',
    defaultIssueTitle: '[Ethnobiology] ',
    descEn: 'Contribute verified Nepali, Maithili, Tamang, Gurung, Newar (Nepal Bhasa), Tharu, Limbu, Rai, Sherpa, or Magar names and ecological lore for plants, birds, or insects.',
    descNe: 'नेपाली, मैथिली, तामाङ, गुरुङ, नेपाल भाषा, थारू, लिम्बू लगायत भाषाका स्थानीय जैविक नाम थप्नुहोस्।',
  },
  {
    template: 'heirloom-seed-record.yml',
    icon: '🌾',
    badgeClass: 'badge-amber',
    tagEn: 'Landraces · Agrobiodiversity',
    tagNe: 'रैथाने बीउ · कृषि जैविक विविधता',
    titleEn: 'Heirloom Seed & Landrace Record',
    titleNe: 'रैथाने बीउ तथा जात अभिलेख',
    defaultIssueTitle: '[Heirloom Seed] ',
    descEn: 'Document Nepal heirloom crop landraces (Jumli Marshi, Kalo Musuro, Chino, Kaguno, local beans) with elevation band, BS sowing/harvest window, and community seed bank reference.',
    descNe: 'जुम्ली मार्सी, चिनो, कागुनो, अनदी जस्ता रैथाने बालीको उचाइ, खेती पात्रो र विशेषता अभिलेख गर्नुहोस्।',
  },
];

const BIBTEX_CITATION = `@software{prakriti_nepal_observatory_2026,
  title        = {{Prakriti Nepal: Nepal Open Observatory for Agriculture, Monsoon, Biodiversity, and Himalayan Science}},
  author       = {{Prakriti Nepal Contributors}},
  year         = {2026},
  version      = {1.0.0},
  url          = {https://github.com/${REPO_SLUG}},
  license      = {MIT AND CC-BY-4.0},
  keywords     = {Nepal, Himalaya, Open Science, Agriculture, Monsoon, Biodiversity, Bikram Sambat}
}`;

const APA_CITATION = `Prakriti Nepal Contributors. (2026). Prakriti Nepal: Nepal Open Observatory for Agriculture, Monsoon, Biodiversity, and Himalayan Science (Version 1.0.0) [Computer software & open datasets]. https://github.com/${REPO_SLUG}`;

function badgeForAuth(auth) {
  if (auth === 'None') return `<span class="badge badge-green">${escapeHtml(t('No Auth', 'कुञ्जी नचाहिने'))}</span>`;
  if (auth === 'Free API Key') return `<span class="badge badge-amber">${escapeHtml(t('Free API Key', 'निःशुल्क API कुञ्जी'))}</span>`;
  return `<span class="badge badge-indigo">${escapeHtml(t('Registration', 'दर्ता आवश्यक'))}</span>`;
}

function badgeForCors(cors) {
  if (cors === 'Yes') return `<span class="badge badge-teal">CORS: ${escapeHtml(t('Browser-Ready', 'ब्राउजर उपयुक्त'))}</span>`;
  if (cors === 'No/CI-Only') return `<span class="badge badge-amber">CORS: ${escapeHtml(t('CI / Server Only', 'CI / सर्भर मात्र'))}</span>`;
  return `<span class="badge badge-muted">CORS: N/A</span>`;
}

function dayOfWeekFromIso(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const enDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const neDays = ['आइतबार', 'सोमबार', 'मंगलबार', 'बुधबार', 'बिहीबार', 'शुक्रबार', 'शनिबार'];
  const idx = dt.getUTCDay();
  return t(enDays[idx], neDays[idx]);
}

export async function renderCatalogHub(container, ctx = {}) {
  const catalog = await loadJson('./data/catalog/datasets_tools.json');
  const items = Array.isArray(catalog.items) ? catalog.items : [];
  const categories = Array.isArray(catalog.categories) && catalog.categories.length
    ? catalog.categories
    : [...new Set(items.map((i) => i.category))];

  const validTabs = new Set(SUB_TABS.map((s) => s.id));
  const activeTab = validTabs.has(ctx.subTab) ? ctx.subTab : 'datasets';

  const corsReadyCount = items.filter((i) => i.corsBrowser === 'Yes').length;
  const noAuthCount = items.filter((i) => i.auth === 'None').length;
  const sciCount = items.filter((i) => i.category === 'Scientific Benchmarks & DOIs').length;

  container.innerHTML = `
    <section class="hero-banner">
      <div class="hero-eyebrow">📦 ${escapeHtml(t('Open Data Catalog · Python Pipelines · Citizen Science', 'खुला डाटा सूची · पाइथन पाइपलाइन · नागरिक विज्ञान'))}</div>
      <h1>${escapeHtml(t('Open Data, Verified APIs & Reproducible Pipelines', 'खुला डाटा, प्रमाणित एपीआई र पुनरुत्पादनीय पाइपलाइन'))}</h1>
      <p>${escapeHtml(t(
        'Every dataset, government portal, CORS-verified live API, Bikram Sambat calendar library, and peer-reviewed Himalayan benchmark powering Prakriti Nepal—documented transparently with licenses, auth tiers, and real-world caveats.',
        'प्रकृति नेपालमा प्रयोग भएका सम्पूर्ण खुला डाटासेट, सरकारी पोर्टल, ब्राउजर-उपयुक्त एपीआई, वि.सं. पात्रो पुस्तकालय तथा वैज्ञानिक अनुसन्धान स्रोतहरूको इजाजतपत्र र सीमासहितको पारदर्शी सूची।'
      ))}</p>
    </section>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('Verified Resources', 'प्रमाणित स्रोतहरू'))}</div>
        <div class="kpi-value">${formatNumber(items.length)}</div>
        <div class="kpi-note">${escapeHtml(t('Across 6 Nepal science domains', '६ नेपाली विज्ञान क्षेत्रहरूमा'))}</div>
      </div>
      <div class="kpi-card teal">
        <div class="kpi-label">${escapeHtml(t('CORS Browser-Ready', 'ब्राउजर-उपयुक्त एपीआई'))}</div>
        <div class="kpi-value">${formatNumber(corsReadyCount)}</div>
        <div class="kpi-note">${escapeHtml(t('Callable directly from static Pages', 'ब्राउजरबाट सिधै चल्ने'))}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">${escapeHtml(t('Keyless / No Auth', 'निःशुल्क / बिना कुञ्जी'))}</div>
        <div class="kpi-value">${formatNumber(noAuthCount)}</div>
        <div class="kpi-note">${escapeHtml(t('Zero registration barrier', 'दर्ता बिना खुला पहुँच'))}</div>
      </div>
      <div class="kpi-card indigo">
        <div class="kpi-label">${escapeHtml(t('Scientific Benchmarks', 'वैज्ञानिक आधारहरू'))}</div>
        <div class="kpi-value">${formatNumber(sciCount)}</div>
        <div class="kpi-note">${escapeHtml(t('Peer-reviewed DOIs & protocols', 'समीक्षित DOI तथा प्रोटोकल'))}</div>
      </div>
    </div>

    <div class="subnav" role="tablist" aria-label="${escapeHtml(t('Catalog sections', 'डाटा सूची खण्डहरू'))}">
      ${SUB_TABS.map(
        (st) => `
          <button type="button" class="subnav-btn${activeTab === st.id ? ' active' : ''}" data-subtab="${st.id}" role="tab" aria-selected="${activeTab === st.id}">
            ${escapeHtml(t(st.en, st.ne))}
          </button>
        `
      ).join('')}
    </div>

    <div id="catalog-tab-panel"></div>
  `;

  container.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof ctx.navigate === 'function') {
        ctx.navigate('catalog', btn.dataset.subtab);
      } else {
        renderCatalogHub(container, { ...ctx, subTab: btn.dataset.subtab });
      }
    });
  });

  const panel = container.querySelector('#catalog-tab-panel');
  if (activeTab === 'datasets') {
    renderDatasetsTab(panel, items, categories);
  } else if (activeTab === 'pipelines') {
    renderPipelinesTab(panel);
  } else {
    renderContributeTab(panel);
  }
}

/* ==========================================================================
   Sub-Tab 1: Datasets, APIs, Tools & Scientific Benchmarks
   ========================================================================== */

function renderDatasetsTab(panel, items, categories) {
  let searchQuery = '';
  let selectedCategory = 'All';
  let corsOnly = false;
  let noAuthOnly = false;

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Nepal Open Data & API Registry', 'नेपाल खुला डाटा तथा एपीआई निर्देशिका'))}</h2>
          <p class="card-subtitle">${escapeHtml(t(
            'Filter by scientific domain, browser CORS compatibility, or keyless access. Every item lists known operational caveats.',
            'विज्ञान क्षेत्र, ब्राउजर CORS अनुकूलता वा बिना-कुञ्जी पहुँच अनुसार छान्नुहोस्।'
          ))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="cat-export-csv">⬇ ${escapeHtml(t('Export CSV', 'CSV डाउनलोड'))}</button>
          <button type="button" class="btn btn-sm" id="cat-export-json">⬇ ${escapeHtml(t('Export JSON', 'JSON डाउनलोड'))}</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field" style="flex: 2 1 260px;">
          <label for="cat-search">${escapeHtml(t('Search datasets, endpoints, DOIs, caveats', 'डाटासेट, एपीआई वा DOI खोज्नुहोस्'))}</label>
          <input type="text" id="cat-search" placeholder="${escapeHtml(t('e.g., GBIF, Open-Meteo, COD-AB, Kalimati, HarfBuzz, 10.1038…', 'उदा. GBIF, Open-Meteo, COD-AB, कालीमाटी…'))}" />
        </div>
        <div class="flex-row" style="padding-bottom: 0.3rem; gap: 0.9rem;">
          <label class="flex-row text-sm" style="cursor:pointer; font-weight:600;">
            <input type="checkbox" id="cat-cors-only" />
            <span>${escapeHtml(t('CORS Browser-Ready Only', 'ब्राउजर CORS मात्र'))}</span>
          </label>
          <label class="flex-row text-sm" style="cursor:pointer; font-weight:600;">
            <input type="checkbox" id="cat-noauth-only" />
            <span>${escapeHtml(t('No-Auth Only', 'कुञ्जी नचाहिने मात्र'))}</span>
          </label>
        </div>
      </div>

      <div class="chip-row mb-2" id="cat-chips"></div>
      <div class="flex-between mb-2">
        <span class="text-sm text-muted" id="cat-result-count"></span>
        <span class="text-xs text-muted">${escapeHtml(t('Tip: Click Copy URL to paste endpoints into Python, R, QGIS, or fetch()', 'सल्लाह: Python, QGIS वा fetch() मा प्रयोग गर्न URL कपी गर्नुहोस्'))}</span>
      </div>
      <div id="cat-grid" class="grid-2"></div>
    </div>
  `;

  const searchInput = panel.querySelector('#cat-search');
  const corsCheck = panel.querySelector('#cat-cors-only');
  const noAuthCheck = panel.querySelector('#cat-noauth-only');
  const chipsEl = panel.querySelector('#cat-chips');
  const countEl = panel.querySelector('#cat-result-count');
  const gridEl = panel.querySelector('#cat-grid');

  function getFiltered() {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (corsOnly && item.corsBrowser !== 'Yes') return false;
      if (noAuthOnly && item.auth !== 'None') return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.category,
        item.url,
        item.endpoint,
        item.format,
        item.license,
        item.description,
        item.caveat,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderChips() {
    const allCats = ['All', ...categories];
    chipsEl.innerHTML = allCats
      .map((cat) => {
        const cnt = cat === 'All' ? items.length : items.filter((i) => i.category === cat).length;
        const active = selectedCategory === cat ? ' active' : '';
        return `<button type="button" class="chip${active}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} (${formatNumber(cnt)})</button>`;
      })
      .join('');
    chipsEl.querySelectorAll('.chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCategory = btn.dataset.cat;
        renderChips();
        renderCards();
      });
    });
  }

  function renderCards() {
    const filtered = getFiltered();
    countEl.textContent = t(
      `Showing ${filtered.length} of ${items.length} curated resources`,
      `कुल ${toDevanagariDigits(items.length)} मध्ये ${toDevanagariDigits(filtered.length)} स्रोत देखाइँदैछ`
    );

    if (!filtered.length) {
      gridEl.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">${escapeHtml(
        t('No datasets match your active filters. Try clearing the search or toggles.', 'तपाईंको फिल्टरसँग मिल्ने कुनै डाटासेट भेटिएन।')
      )}</div>`;
      return;
    }

    gridEl.innerHTML = filtered
      .map(
        (item) => `
          <article class="card" style="display:flex; flex-direction:column; gap:0.55rem; margin:0;">
            <div class="flex-between" style="align-items:flex-start;">
              <div>
                <div class="text-xs text-muted" style="font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">
                  ${escapeHtml(item.category)}
                </div>
                <h3 class="card-title" style="margin-top:0.15rem;">
                  <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.name)} ↗</a>
                </h3>
              </div>
              <button type="button" class="btn btn-sm" data-copy-url="${escapeHtml(item.endpoint || item.url)}" title="${escapeHtml(t('Copy endpoint URL', 'एन्डपोइन्ट URL कपी गर्नुहोस्'))}">
                📋 ${escapeHtml(t('Copy URL', 'URL कपी'))}
              </button>
            </div>

            <div class="flex-row" style="gap:0.35rem;">
              ${badgeForAuth(item.auth)}
              ${badgeForCors(item.corsBrowser)}
              <span class="badge badge-muted">${escapeHtml(item.license)}</span>
              <span class="badge badge-muted">${escapeHtml(item.format)}</span>
            </div>

            <p class="text-sm" style="margin:0;">${escapeHtml(item.description)}</p>

            <div class="text-xs font-mono" style="background:var(--bg-subtle); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.38rem 0.55rem; word-break:break-all; color:var(--ink-muted);">
              ${escapeHtml(item.endpoint || item.url)}
            </div>

            <div class="callout warn" style="margin:0.15rem 0 0; padding:0.55rem 0.75rem; font-size:0.79rem;">
              <strong>${escapeHtml(t('Caveat', 'सावधानी'))}:</strong> ${escapeHtml(item.caveat)}
            </div>
          </article>
        `
      )
      .join('');

    gridEl.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        copyText(btn.dataset.copyUrl, t('Endpoint URL copied to clipboard', 'एन्डपोइन्ट URL कपी भयो'));
      });
    });
  }

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderCards();
  });
  corsCheck.addEventListener('change', (e) => {
    corsOnly = e.target.checked;
    renderCards();
  });
  noAuthCheck.addEventListener('change', (e) => {
    noAuthOnly = e.target.checked;
    renderCards();
  });

  panel.querySelector('#cat-export-csv').addEventListener('click', () => {
    const filtered = getFiltered();
    downloadCSV('prakriti_nepal_open_data_catalog.csv', filtered, [
      'id',
      'name',
      'category',
      'url',
      'endpoint',
      'format',
      'license',
      'auth',
      'corsBrowser',
      'description',
      'caveat',
    ]);
  });

  panel.querySelector('#cat-export-json').addEventListener('click', () => {
    const filtered = getFiltered();
    downloadJSON('prakriti_nepal_open_data_catalog.json', {
      exportedAt: new Date().toISOString(),
      count: filtered.length,
      items: filtered,
    });
  });

  renderChips();
  renderCards();
}

/* ==========================================================================
   Sub-Tab 2: Python 3.12 Pipelines & Live BS <-> AD (NPT) Utility Converter
   ========================================================================== */

/** Every part of every snapshot: where it comes from, and when its data was really fetched. */
async function readFreshness() {
  const [hazards, wildlife, weather, prices] = await Promise.all(
    [
      './data/monsoon/live_hazards_snapshot.json',
      './data/biodiversity/live_occurrences_snapshot.json',
      './data/monsoon/live_weather_snapshot.json',
      './data/agriculture/live_kalimati_snapshot.json',
    ].map((path) => loadSnapshot(path).catch(() => null))
  );
  const section = (file, name) => file?.metadata.sections?.[name] || {};
  const weatherTimes = (weather?.stations || []).map((s) => s.forecast_fetched_utc).filter(Boolean).sort();
  const price = prices?.metadata;
  return [
    [t('River gauges (DHM)', 'नदी मापन (DHM)'), section(hazards, 'bipad_river_stations'), hazards && t(`${hazards.bipad_river_stations?.reporting ?? 0} of ${hazards.bipad_river_stations?.listed ?? 0} reporting`, `${hazards.bipad_river_stations?.listed ?? 0} मध्ये ${hazards.bipad_river_stations?.reporting ?? 0} सक्रिय`)],
    [t('Rain gauges (DHM)', 'वर्षा मापन (DHM)'), section(hazards, 'bipad_rain_stations'), hazards && t(`${hazards.bipad_rain_stations?.reporting ?? 0} of ${hazards.bipad_rain_stations?.listed ?? 0} reporting`, `${hazards.bipad_rain_stations?.listed ?? 0} मध्ये ${hazards.bipad_rain_stations?.reporting ?? 0} सक्रिय`)],
    [t('Heat detections (NASA FIRMS)', 'ताप संकेत (NASA FIRMS)'), section(hazards, 'firms_active_fires_24h'), hazards && t(`${hazards.firms_active_fires_24h?.total ?? 0} inside Nepal`, `नेपालभित्र ${hazards.firms_active_fires_24h?.total ?? 0}`)],
    [t('Incidents (BIPAD)', 'घटना (BIPAD)'), section(hazards, 'bipad_recent_incidents'), hazards && `${hazards.bipad_recent_incidents?.length ?? 0}`],
    [t('Weather forecast (Open-Meteo)', 'मौसम पूर्वानुमान (Open-Meteo)'), { ok: weather?.metadata.successful_stations === weather?.metadata.station_count, fetched_utc: weatherTimes[0] }, weather && t(`${weather.metadata.station_count} stations`, `${weather.metadata.station_count} केन्द्र`)],
    [t('Bird records (GBIF)', 'चरा अभिलेख (GBIF)'), section(wildlife, 'gbif_aves'), wildlife && formatNumber(wildlife.gbif_aves?.total_count)],
    [t('Bird records (iNaturalist)', 'चरा अभिलेख (iNaturalist)'), section(wildlife, 'inat_birds'), wildlife && formatNumber(wildlife.inat_birds?.total_results)],
    [t('Butterfly records (iNaturalist)', 'पुतली अभिलेख (iNaturalist)'), section(wildlife, 'inat_butterflies'), wildlife && formatNumber(wildlife.inat_butterflies?.total_results)],
    [t('Market prices (Kalimati)', 'बजार मूल्य (कालीमाटी)'), { ok: Boolean(price), fetched_utc: price?.synced_utc }, price && t(`${price.row_count} commodities, ${price.observation_date_npt}`, `${price.row_count} वस्तु, ${price.observation_date_npt}`)],
  ].map(([label, status, detail]) => ({ label, detail, ...status }));
}

async function paintFreshness(host) {
  const rows = await readFreshness();
  if (!host.isConnected) return;
  const STALE_MS = 48 * 3600 * 1000;
  host.innerHTML = `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr>
          <th>${escapeHtml(t('Source', 'स्रोत'))}</th>
          <th>${escapeHtml(t('Fetched', 'ल्याइएको'))}</th>
          <th>${escapeHtml(t('Contents', 'सामग्री'))}</th>
          <th>${escapeHtml(t('State', 'अवस्था'))}</th>
        </tr></thead>
        <tbody>
          ${rows
            .map((r) => {
              const old = !r.fetched_utc || Date.now() - Date.parse(r.fetched_utc) > STALE_MS;
              const [badge, text] = !r.fetched_utc
                ? ['badge-crimson', t('No data', 'डाटा छैन')]
                : old
                  ? ['badge-crimson', t('Out of date', 'पुरानो')]
                  : r.ok
                    ? ['badge-green', t('Current', 'ताजा')]
                    : ['badge-amber', t('Last run failed, showing earlier data', 'पछिल्लो प्रयास असफल, अघिल्लो डाटा')];
              return `<tr>
                <td><strong>${escapeHtml(r.label)}</strong></td>
                <td style="white-space:nowrap">${escapeHtml(r.fetched_utc ? formatAge(r.fetched_utc) : '—')}</td>
                <td>${escapeHtml(r.detail || '—')}</td>
                <td><span class="badge ${badge}">${escapeHtml(text)}</span></td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>`;
}

function renderPipelinesTab(panel) {
  const todayIso = todayInNepal();
  const todayBs = adToBs(todayIso);

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">📅 ${escapeHtml(t('Bikram Sambat ↔ Gregorian (NPT UTC+05:45) Converter', 'विक्रम संवत् ↔ ईस्वी संवत् (नेपाली समय) रूपान्तरक'))}</h2>
          <p class="card-subtitle">${escapeHtml(t(
            'Zero-dependency calendar utility anchored to Nepal Panchanga (2075–2085 BS) with Nepal Fiscal Year (Shrawan–Ashadh) calculation.',
            'नेपाल पञ्चाङ्ग (२०७५–२०८५ वि.सं.) मा आधारित आर्थिक वर्ष (साउन–असार) सहितको प्रत्यक्ष मिति रूपान्तरक।'
          ))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="conv-preset-today">${escapeHtml(t('Today (NPT)', 'आज (नेपाल समय)'))}</button>
          <button type="button" class="btn btn-sm" id="conv-preset-newyear">${escapeHtml(t('New Year 2082 BS', 'नयाँ वर्ष २०८२'))}</button>
          <button type="button" class="btn btn-sm" id="conv-preset-fy">${escapeHtml(t('FY Start (Shrawan 1)', 'आ.व. सुरु (साउन १)'))}</button>
          <button type="button" class="btn btn-sm" id="conv-preset-monsoon">${escapeHtml(t('Monsoon Onset (~Jun 13)', 'मनसुन प्रवेश (~जुन १३)'))}</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="card" style="background:var(--surface-elevated); margin:0;">
          <h3>${escapeHtml(t('Gregorian (AD) → Bikram Sambat (BS)', 'ईस्वी (AD) → विक्रम संवत् (BS)'))}</h3>
          <div class="field mt-1">
            <label for="conv-ad-input">${escapeHtml(t('Gregorian Date (2018-04-14 to 2029-04-13)', 'ईस्वी मिति (२०१८-०४-१४ देखि २०२९-०४-१३)'))}</label>
            <input type="date" id="conv-ad-input" value="${escapeHtml(todayIso)}" min="2018-04-14" max="2029-04-13" />
          </div>
          <div id="conv-ad-output" class="mt-2"></div>
        </div>

        <div class="card" style="background:var(--surface-elevated); margin:0;">
          <h3>${escapeHtml(t('Bikram Sambat (BS) → Gregorian (AD)', 'विक्रम संवत् (BS) → ईस्वी (AD)'))}</h3>
          <div class="grid-3 mt-1" style="gap:0.5rem;">
            <div class="field" style="min-width:0;">
              <label for="conv-bs-year">${escapeHtml(t('BS Year', 'वि.सं. वर्ष'))}</label>
              <select id="conv-bs-year">
                ${Object.keys(BS_MONTH_DAYS)
                  .map((yr) => `<option value="${yr}" ${Number(yr) === todayBs.year ? 'selected' : ''}>${yr} BS (${toDevanagariDigits(yr)})</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field" style="min-width:0;">
              <label for="conv-bs-month">${escapeHtml(t('BS Month', 'महिना'))}</label>
              <select id="conv-bs-month">
                ${BS_MONTHS.map(
                  (m) => `<option value="${m.idx}" ${m.idx === todayBs.month ? 'selected' : ''}>${m.idx}. ${escapeHtml(m.en)} (${escapeHtml(m.ne)})</option>`
                ).join('')}
              </select>
            </div>
            <div class="field" style="min-width:0;">
              <label for="conv-bs-day">${escapeHtml(t('BS Day', 'गते'))}</label>
              <select id="conv-bs-day"></select>
            </div>
          </div>
          <div id="conv-bs-output" class="mt-2"></div>
        </div>
      </div>

      <div class="callout warn mt-2" style="margin-bottom:0;">
        <strong>${escapeHtml(t('Calendar Transparency Note', 'पात्रो पारदर्शिता नोट'))}:</strong>
        ${escapeHtml(t(
          'Every month from Baisakh 2075 to Poush 2083 was checked against the BS dates on Kalimati market’s government price page in December 2026. 2084 and 2085 are projections and may move by a day when the official patro is published. Dates are counted in Nepal time (UTC+05:45).',
          '२०७५ वैशाखदेखि २०८३ पुससम्मका हरेक महिना डिसेम्बर २०२६ मा कालीमाटी बजारको सरकारी मूल्य पृष्ठका मितिसँग जाँचिएका हुन्। २०८४ र २०८५ प्रक्षेपण हुन्, आधिकारिक पात्रो प्रकाशित भएपछि एक दिन फरक पर्न सक्छ। मिति नेपाली समय (UTC+05:45) मा गनिन्छ।'
        ))}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('How fresh is the data?', 'डाटा कति ताजा छ?'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('When a source fails, the site keeps the last good copy and says so here.', 'कुनै स्रोत असफल भए साइटले पछिल्लो सही प्रति राख्छ र यहाँ जनाउँछ।'))}</p>
        </div>
      </div>
      <div id="freshness-table"><p class="text-muted">…</p></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">⚙ ${escapeHtml(t('Zero-Dependency Python 3.12 Data Pipelines & CI QA', 'पाइथन ३.१२ डाटा पाइपलाइन र स्वचालित गुणस्तर परीक्षण'))}</h2>
          <p class="card-subtitle">${escapeHtml(t(
            'Runs daily in GitHub Actions (about 11:00 NPT / 05:17 UTC) using only Python 3.12 stdlib (urllib, json, csv, pathlib) so snapshots stay reproducible with zero external pip requirements.',
            'बाह्य प्याकेज बिना नै GitHub Actions मा दैनिक (करिब ११:०० NPT) चल्ने पाइथन ३.१२ डाटा सिङ्क र प्रमाणीकरण प्रणाली।'
          ))}</p>
        </div>
        <span class="badge badge-green">Python 3.12 stdlib · Zero pip deps</span>
      </div>

      <div class="callout science">
        <strong>${escapeHtml(t('GitHub Actions Architecture', 'GitHub Actions संरचना'))}:</strong>
        <code>.github/workflows/sync-open-data.yml</code> (daily cron <code>0 1 * * *</code> UTC) →
        runs 4 ingestion scripts with safe non-destructive fallback →
        <code>.github/workflows/validate-pr.yml</code> enforces <code>scripts/validate.py</code> + <code>tests/test_observatory.py</code> →
        <code>.github/workflows/deploy-pages.yml</code> publishes static bundle directly to GitHub Pages.
      </div>

      <div class="grid-2 mt-2">
        ${PIPELINE_SPECS.map(
          (p) => `
            <div class="card" style="margin:0; display:flex; flex-direction:column; gap:0.45rem;">
              <div class="flex-between">
                <code style="font-weight:700;">${escapeHtml(p.script)}</code>
                <span class="badge ${p.badgeClass}">${escapeHtml(p.badge)}</span>
              </div>
              <p class="text-sm" style="margin:0;">${escapeHtml(t(p.summaryEn, p.summaryNe))}</p>
              <div class="text-xs text-muted">
                <strong>${escapeHtml(t('Upstream', 'स्रोत'))}:</strong> ${escapeHtml(p.sources)}<br />
                <strong>${escapeHtml(t('Artifact', 'आउटपुट'))}:</strong> <code>${escapeHtml(p.output)}</code>
              </div>
              <div class="flex-between mt-1" style="background:var(--bg-subtle); padding:0.35rem 0.55rem; border-radius:var(--radius-sm); border:1px solid var(--border);">
                <code class="text-xs" style="background:transparent; padding:0;">${escapeHtml(p.cli)}</code>
                <button type="button" class="btn btn-sm" data-copy-cli="${escapeHtml(p.cli)}">📋 ${escapeHtml(t('Copy', 'कपी'))}</button>
              </div>
            </div>
          `
        ).join('')}
      </div>
    </div>
  `;

  paintFreshness(panel.querySelector('#freshness-table'));

  // Wire CLI copy buttons
  panel.querySelectorAll('[data-copy-cli]').forEach((btn) => {
    btn.addEventListener('click', () => {
      copyText(btn.dataset.copyCli, t('Command copied to clipboard', 'कमान्ड कपी भयो'));
    });
  });

  // Wire BS <-> AD Converter
  const adInput = panel.querySelector('#conv-ad-input');
  const adOut = panel.querySelector('#conv-ad-output');
  const bsYearEl = panel.querySelector('#conv-bs-year');
  const bsMonthEl = panel.querySelector('#conv-bs-month');
  const bsDayEl = panel.querySelector('#conv-bs-day');
  const bsOut = panel.querySelector('#conv-bs-output');

  function populateBsDays(selectedDay = null) {
    const yr = Number(bsYearEl.value);
    const mo = Number(bsMonthEl.value);
    const maxDays = (BS_MONTH_DAYS[yr] && BS_MONTH_DAYS[yr][mo - 1]) || 30;
    const prev = selectedDay || Number(bsDayEl.value) || todayBs.day;
    const clamped = Math.min(Math.max(1, prev), maxDays);
    bsDayEl.innerHTML = Array.from({ length: maxDays }, (_, i) => {
      const d = i + 1;
      return `<option value="${d}" ${d === clamped ? 'selected' : ''}>${d} (${toDevanagariDigits(d)})</option>`;
    }).join('');
  }

  function renderAdToBs() {
    const val = adInput.value;
    if (!val) {
      adOut.innerHTML = `<div class="text-sm text-muted">${escapeHtml(t('Select a Gregorian date above.', 'माथि ईस्वी मिति छान्नुहोस्।'))}</div>`;
      return;
    }
    const bs = adToBs(val);
    const dow = dayOfWeekFromIso(val);
    const formattedEn = formatBsDate(bs, 'en');
    const formattedNe = formatBsDate(bs, 'ne');
    adOut.innerHTML = `
      <div class="callout science" style="margin:0;">
        <div class="flex-between">
          <div>
            <div style="font-size:1.1rem; font-weight:800;">${escapeHtml(formattedEn)}</div>
            <div class="text-sm" style="font-weight:700; color:var(--pine);">${escapeHtml(formattedNe)}</div>
          </div>
          <button type="button" class="btn btn-sm" id="copy-ad-bs">📋 ${escapeHtml(t('Copy', 'कपी'))}</button>
        </div>
        <div class="flex-row mt-1">
          <span class="badge badge-teal">${escapeHtml(dow)}</span>
          <span class="badge badge-muted">ISO-BS: ${escapeHtml(bs.isoBs || `${bs.year}-${bs.month}-${bs.day}`)}</span>
          <span class="badge badge-amber">${escapeHtml(bs.season || '')}</span>
          ${bs.provisional ? `<span class="badge badge-crimson">${escapeHtml(t('Provisional (2084 BS on)', 'अनुमानित (२०८४ वि.सं. देखि)'))}</span>` : ''}
          ${bs.outOfRange ? `<span class="badge badge-coral">${escapeHtml(t('Clamped to 2075–2085 BS range', '२०७५–२०८५ सीमाभित्र सीमित'))}</span>` : ''}
        </div>
      </div>
    `;
    adOut.querySelector('#copy-ad-bs').addEventListener('click', () => {
      copyText(`${val} AD = ${bs.isoBs} BS (${formattedEn})`, t('Converted date copied', 'रूपान्तरित मिति कपी भयो'));
    });
  }

  function renderBsToAd() {
    const yr = Number(bsYearEl.value);
    const mo = Number(bsMonthEl.value);
    const dy = Number(bsDayEl.value);
    const adIso = bsToAd(yr, mo, dy);
    if (!adIso) {
      bsOut.innerHTML = `<div class="callout danger" style="margin:0;">${escapeHtml(t('Invalid BS date combination.', 'अमान्य वि.सं. मिति।'))}</div>`;
      return;
    }
    const bsMeta = adToBs(adIso);
    const dow = dayOfWeekFromIso(adIso);
    const mInfo = BS_MONTHS[mo - 1];
    bsOut.innerHTML = `
      <div class="callout" style="margin:0;">
        <div class="flex-between">
          <div>
            <div style="font-size:1.1rem; font-weight:800;">${escapeHtml(adIso)} AD</div>
            <div class="text-sm text-muted">${escapeHtml(dow)} · ${escapeHtml(mInfo.en)} (${escapeHtml(mInfo.ne)}) · ${escapeHtml(t(`Nepal FY ${bsMeta.fiscalYear}`, `आ.व. ${toDevanagariDigits(bsMeta.fiscalYear)}`))}</div>
          </div>
          <button type="button" class="btn btn-sm" id="copy-bs-ad">📋 ${escapeHtml(t('Copy', 'कपी'))}</button>
        </div>
        <div class="flex-row mt-1">
          <span class="badge badge-teal">${escapeHtml(mInfo.season)}</span>
          ${yr >= FIRST_PROVISIONAL_BS_YEAR ? `<span class="badge badge-crimson">${escapeHtml(t('Provisional (2084 BS on)', 'अनुमानित (२०८४ वि.सं. देखि)'))}</span>` : `<span class="badge badge-green">${escapeHtml(t('Gazetted Panchanga', 'राजपत्रित पञ्चाङ्ग'))}</span>`}
        </div>
      </div>
    `;
    bsOut.querySelector('#copy-bs-ad').addEventListener('click', () => {
      copyText(`${yr}-${String(mo).padStart(2, '0')}-${String(dy).padStart(2, '0')} BS = ${adIso} AD`, t('Converted date copied', 'रूपान्तरित मिति कपी भयो'));
    });
  }

  function syncBothFromAd(iso) {
    adInput.value = iso;
    const bs = adToBs(iso);
    bsYearEl.value = String(bs.year);
    bsMonthEl.value = String(bs.month);
    populateBsDays(bs.day);
    renderAdToBs();
    renderBsToAd();
  }

  adInput.addEventListener('change', renderAdToBs);
  bsYearEl.addEventListener('change', () => {
    populateBsDays();
    renderBsToAd();
  });
  bsMonthEl.addEventListener('change', () => {
    populateBsDays();
    renderBsToAd();
  });
  bsDayEl.addEventListener('change', renderBsToAd);

  panel.querySelector('#conv-preset-today').addEventListener('click', () => syncBothFromAd(todayIso));
  panel.querySelector('#conv-preset-newyear').addEventListener('click', () => {
    const ad = bsToAd(2082, 1, 1);
    if (ad) syncBothFromAd(ad);
  });
  panel.querySelector('#conv-preset-fy').addEventListener('click', () => {
    const ad = bsToAd(todayBs.year, 4, 1);
    if (ad) syncBothFromAd(ad);
  });
  panel.querySelector('#conv-preset-monsoon').addEventListener('click', () => {
    const yr = new Date().getUTCFullYear();
    const clampedYr = Math.min(Math.max(yr, 2018), 2028);
    syncBothFromAd(`${clampedYr}-06-13`);
  });

  populateBsDays(todayBs.day);
  renderAdToBs();
  renderBsToAd();
}

/* ==========================================================================
   Sub-Tab 3: Citizen Science Issue Forms, Citation & Dual Licensing
   ========================================================================== */

function renderContributeTab(panel) {
  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🤝 ${escapeHtml(t('Zero-Backend Citizen-Science Contribution Forms', 'नागरिक विज्ञान योगदान फारमहरू (GitHub Issues)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t(
            'Submit structured Nepal field observations directly via GitHub Issue Forms—reviewed transparently by maintainers, validated against Nepal coordinates, and merged into CC-BY-4.0 community datasets.',
            'कुनै छुट्टै सर्भर बिना GitHub Issue Forms मार्फत नेपालको स्थलगत वैज्ञानिक अवलोकन सिधै योगदान गर्नुहोस्।'
          ))}</p>
        </div>
        <span class="badge badge-green">CC-BY-4.0 Open Science</span>
      </div>

      <div class="grid-3">
        ${ISSUE_FORMS.map((f) => {
          const href = generateGitHubIssueUrl(f.template, f.defaultIssueTitle);
          return `
            <article class="card" style="margin:0; display:flex; flex-direction:column; justify-content:space-between; gap:0.65rem;">
              <div>
                <div class="flex-between mb-1">
                  <span style="font-size:1.35rem;" aria-hidden="true">${f.icon}</span>
                  <span class="badge ${f.badgeClass}">${escapeHtml(t(f.tagEn, f.tagNe))}</span>
                </div>
                <h3 class="card-title">${escapeHtml(t(f.titleEn, f.titleNe))}</h3>
                <p class="text-sm mt-1" style="margin-bottom:0;">${escapeHtml(t(f.descEn, f.descNe))}</p>
              </div>
              <div>
                <div class="text-xs font-mono text-muted mb-1">.github/ISSUE_TEMPLATE/${escapeHtml(f.template)}</div>
                <a class="btn btn-primary btn-sm" style="width:100%;" href="${escapeHtml(href)}" target="_blank" rel="noopener">
                  ${escapeHtml(t('Open GitHub Form ↗', 'फारम खोल्नुहोस् ↗'))}
                </a>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    </div>

    <div class="grid-2 mt-2">
      <div class="card" style="margin:0;">
        <div class="card-header">
          <div>
            <h2 class="card-title">📚 ${escapeHtml(t('Cite Prakriti Nepal (BibTeX & APA)', 'उद्धरण गर्नुहोस् (BibTeX र APA)'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Machine-readable metadata available in CITATION.cff and .zenodo.json', 'CITATION.cff र .zenodo.json मा मेसिन-पठनीय मेटाडेटा उपलब्ध'))}</p>
          </div>
          <div class="flex-row">
            <a class="btn btn-sm" href="./CITATION.cff" target="_blank" rel="noopener">CITATION.cff</a>
            <a class="btn btn-sm" href="./.zenodo.json" target="_blank" rel="noopener">.zenodo.json</a>
          </div>
        </div>

        <div class="flex-between mb-1">
          <strong class="text-sm">BibTeX</strong>
          <button type="button" class="btn btn-sm" id="copy-bibtex">📋 ${escapeHtml(t('Copy BibTeX', 'BibTeX कपी'))}</button>
        </div>
        <pre class="text-xs">${escapeHtml(BIBTEX_CITATION)}</pre>

        <div class="flex-between mb-1 mt-2">
          <strong class="text-sm">APA 7th Edition</strong>
          <button type="button" class="btn btn-sm" id="copy-apa">📋 ${escapeHtml(t('Copy APA', 'APA कपी'))}</button>
        </div>
        <pre class="text-xs" style="white-space:pre-wrap;">${escapeHtml(APA_CITATION)}</pre>
      </div>

      <div class="card" style="margin:0;">
        <div class="card-header">
          <div>
            <h2 class="card-title">⚖ ${escapeHtml(t('Zenodo Archival DOI & Dual-Licensing Guide', 'Zenodo अभिलेख र दोहोरो इजाजतपत्र मार्गदर्शिका'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Clear separation between software code, curated datasets, and upstream open APIs', 'सफ्टवेयर कोड, संकलित डाटासेट र बाह्य एपीआई बीच स्पष्ट इजाजतपत्र विभाजन'))}</p>
          </div>
        </div>

        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('Asset Layer', 'तह'))}</th>
                <th>${escapeHtml(t('License', 'इजाजतपत्र'))}</th>
                <th>${escapeHtml(t('Attribution Rule', 'श्रेय नियम'))}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>${escapeHtml(t('Web App, JS, CSS & Python Scripts', 'वेब एप, JS, CSS र पाइथन स्क्रिप्ट'))}</strong></td>
                <td><span class="badge badge-green">MIT</span></td>
                <td>${escapeHtml(t('Retain copyright & MIT notice in LICENSE.', 'LICENSE मा रहेको MIT सूचना राख्नुहोस्।'))}</td>
              </tr>
              <tr>
                <td><strong>${escapeHtml(t('Curated JSON/CSV Datasets & Docs', 'संकलित डाटासेट र दस्तावेज'))}</strong></td>
                <td><span class="badge badge-teal">CC-BY-4.0</span></td>
                <td>${escapeHtml(t('Cite Prakriti Nepal & underlying primary source (see LICENSE-DATA).', 'प्रकृति नेपाल तथा मूल स्रोत उल्लेख गर्नुहोस्।'))}</td>
              </tr>
              <tr>
                <td><strong>${escapeHtml(t('Admin Boundaries (COD-AB / Survey Dept.)', 'प्रशासनिक सीमा (COD-AB)'))}</strong></td>
                <td><span class="badge badge-indigo">CC BY-IGO 3.0</span></td>
                <td>${escapeHtml(t('Credit OCHA / Survey Dept. of Nepal; note 753+22 ADM3 split.', 'OCHA र नापी विभाग नेपाल उल्लेख गर्नुहोस्।'))}</td>
              </tr>
              <tr>
                <td><strong>${escapeHtml(t('Live APIs (GBIF, iNat, Xeno-canto, OSM)', 'प्रत्यक्ष एपीआई (GBIF, iNat, OSM)'))}</strong></td>
                <td><span class="badge badge-amber">Upstream</span></td>
                <td>${escapeHtml(t('Respect per-record CC / ODbL / NC-ND terms before redistribution.', 'पुनर्वितरण अघि प्रत्येक अभिलेखको इजाजतपत्र पालना गर्नुहोस्।'))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="callout science mt-2" style="margin-bottom:0;">
          <strong>${escapeHtml(t('Zenodo Release Archival', 'Zenodo स्थायी अभिलेख'))}:</strong>
          ${escapeHtml(t(
            'Enable the GitHub–Zenodo webhook on this repository and publish a tagged GitHub Release (e.g., v1.0.0) to mint an immutable concept & version DOI automatically populated from .zenodo.json.',
            'यस भण्डारमा GitHub–Zenodo जडान गरी Release (v1.0.0) प्रकाशित गर्दा .zenodo.json बाट स्वतः स्थायी DOI प्राप्त हुन्छ।'
          ))}
        </div>
      </div>
    </div>
  `;

  panel.querySelector('#copy-bibtex').addEventListener('click', () => {
    copyText(BIBTEX_CITATION, t('BibTeX citation copied', 'BibTeX उद्धरण कपी भयो'));
  });
  panel.querySelector('#copy-apa').addEventListener('click', () => {
    copyText(APA_CITATION, t('APA citation copied', 'APA उद्धरण कपी भयो'));
  });
}
