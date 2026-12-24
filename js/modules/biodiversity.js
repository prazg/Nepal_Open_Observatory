/**
 * Prakriti Nepal · Nepal Open Observatory
 * Pillar 4: Biodiversity Hub (Butterflies, Birds & IBAs, Palika BioBlitz & TAL Wildlife Corridors)
 *
 * Strictly zero-build browser ES module.
 * Clearly distinguishes Curated Baseline Datasets, Live Open API queries (GBIF / iNaturalist / Open-Meteo),
 * and Web Audio synthesized cadence demonstrations.
 */

import {
  t,
  state,
  escapeHtml,
  formatNumber,
  loadJson,
  isInsideNepal,
  adToBs,
  todayInNepal,
  formatBsDate,
  downloadJSON,
  downloadCSV,
  copyText,
  showToast,
  generateGitHubIssueUrl,
  fetchGBIFNepal,
  fetchINatNepal,
  fetchOpenMeteoElevation,
  NEPAL_BBOX,
  PROVINCE_COLORS,
} from '../core/nepalCore.js';

import { createNepalMap, loadNepalGeo, findDistrictAt } from '../core/mapEngine.js';
import {
  renderElevationRangeChart,
  renderBarChart,
  renderLineChart,
  renderCalendarHeatmap,
} from '../core/charts.js';

const BIOBLITZ_STORAGE_KEY = 'noo_bioblitz_sightings_v1';

const FAMILY_COLORS = {
  Papilionidae: '#1b5e43',
  Nymphalidae: '#b86f09',
  Pieridae: '#0f6e8c',
  Lycaenidae: '#394989',
  Hesperiidae: '#73828c',
  Riodinidae: '#b8323e',
};

const VALID_SUBTABS = ['butterflies', 'birds', 'bioblitz', 'corridors'];

/* ---------- Persistent Module-Level UI State ---------- */
const ui = {
  // Butterfly filters
  bfElevEnabled: false,
  bfElev: 1600,
  bfFamily: 'ALL',
  bfSeason: 'ALL',
  bfSpecial: 'ALL',
  bfQuery: '',
  gbifBfCache: null,
  iNatBfCache: null,

  // Birds & IBAs
  selectedIbaCode: 'NP012',
  birdMigrationFilter: 'ALL',
  gbifAvesCache: null,
  quizAnswers: {},

  // BioBlitz draft
  bbProvince: 'Bagmati',
  bbDistrict: 'Lalitpur',
  bbPcode: '',

  // Corridors
  selectedParkId: 'chitwan',
  selectedCorridorId: 'barandabhar',
};

/* ---------- Web Audio API Bird Call Cadence Synthesizer ---------- */
let audioCtx = null;
let activeOscillators = [];

function stopBirdAudio() {
  activeOscillators.forEach((osc) => {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      /* ignore already stopped */
    }
  });
  activeOscillators = [];
}

function playBirdCadence(bird) {
  if (!bird || !Array.isArray(bird.synthNotes) || !bird.synthNotes.length) return;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      showToast(t('Web Audio is unavailable in this browser.', 'यो ब्राउजरमा Web Audio उपलब्ध छैन।'));
      return;
    }
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    stopBirdAudio();

    let cursor = audioCtx.currentTime + 0.04;
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.16, cursor);
    master.connect(audioCtx.destination);

    // Play the phrase twice for recognizable acoustic rhythm
    const phrase = [...bird.synthNotes, ...bird.synthNotes];
    for (const note of phrase) {
      const osc = audioCtx.createOscillator();
      const env = audioCtx.createGain();
      osc.type = note.wave || 'sine';
      const startFreq = Math.max(120, Number(note.freq) || 880);
      osc.frequency.setValueAtTime(startFreq, cursor);
      if (note.glideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(120, Number(note.glideTo)), cursor + note.dur);
      }

      env.gain.setValueAtTime(0.0001, cursor);
      env.gain.linearRampToValueAtTime(0.9, cursor + Math.min(0.025, note.dur * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, cursor + note.dur);

      osc.connect(env);
      env.connect(master);
      osc.start(cursor);
      osc.stop(cursor + note.dur + 0.02);
      activeOscillators.push(osc);

      cursor += note.dur + (note.gap || 0.06);
    }
    showToast(
      t(
        `Playing cadence demo: ${bird.common} (${bird.nepali})`,
        `स्वर लय डेमो बज्दैछ: ${bird.nepali} (${bird.common})`
      )
    );
  } catch (err) {
    showToast(t(`Audio synthesis error: ${err.message}`, `ध्वनि समस्या: ${err.message}`));
  }
}

/* ---------- Helper Utilities ---------- */
/** The app's short taxon names, as the options of the GitHub sighting form. */
const ISSUE_TAXON_OPTIONS = {
  Butterfly: 'Butterfly (Papilionoidea)',
  Bird: 'Bird (Aves)',
  Mammal: 'Mammal',
  Flora: 'Native Flora / Orchid / Rhododendron',
  Invasive: 'Invasive Alien Species',
};

/** Poached species: public reports carry coordinates rounded to about 1 km. */
const SENSITIVE_SPECIES =
  /tigris|\btiger|unicornis|rhino|uncia|snow leopard|ailurus|red panda|\bmanis\b|pangolin|moschus|musk deer|elephas|elephant|ursus|\bbear|pardus|leopard|gavialis|gharial|houbaropsis|florican|buceros|hornbill|paphiopedilum/i;

function normalizeDistrictForGeo(name) {
  if (!name) return '';
  return String(name)
    .replace(/_E$/i, ' East')
    .replace(/_W$/i, ' West')
    .trim();
}

function getIucnBadgeClass(iucn) {
  const s = String(iucn || '').toUpperCase();
  if (s.startsWith('CR')) return 'badge-coral';
  if (s.startsWith('EN') || s.startsWith('VU')) return 'badge-amber';
  if (s.startsWith('NT')) return 'badge-crimson';
  return 'badge-green';
}

function loadBioBlitzRecords() {
  try {
    const raw = localStorage.getItem(BIOBLITZ_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBioBlitzRecords(records) {
  try {
    localStorage.setItem(BIOBLITZ_STORAGE_KEY, JSON.stringify(records));
  } catch {
    /* quota/private mode fallback */
  }
}

function matchesSeasonFilter(flightMonths, seasonKey) {
  if (seasonKey === 'ALL') return true;
  const set = new Set(flightMonths || []);
  if (seasonKey === 'SPRING') return [3, 4, 5].some((m) => set.has(m));
  if (seasonKey === 'MONSOON') return [6, 7, 8].some((m) => set.has(m));
  if (seasonKey === 'AUTUMN') return [9, 10, 11].some((m) => set.has(m));
  if (seasonKey === 'WINTER') return [12, 1, 2].some((m) => set.has(m));
  return true;
}

function getLensCalloutHtml() {
  const lens = state.lens;
  if (lens === 'farmer') {
    return `<div class="callout science"><strong>${escapeHtml(t('Farmer / Extension Lens', 'किसान / कृषि प्राविधिक दृष्टिकोण'))}:</strong> ${escapeHtml(
      t(
        'Watch for host-plant links between swallowtail butterflies and Nepali Citrus/Timur orchards, seasonal Kaphal Pakyo phenology, and low-cost HWC deterrents (chili-tobacco ropes, unpalatable buffer crops, predator-proof corrals).',
        'सुन्तला र टिमुर बगैंचासँग जोडिएका पुतलीका पोषक बिरुवा, काफल पाक्योको मौसमी संकेत, र वन्यजन्तु क्षति न्यूनीकरणका सस्तो सामुदायिक उपायहरू यहाँ हेर्नुहोस्।'
      )
    )}</div>`;
  }
  if (lens === 'researcher') {
    return `<div class="callout"><strong>${escapeHtml(t('Researcher Lens', 'अनुसन्धानकर्ता दृष्टिकोण'))}:</strong> ${escapeHtml(
      t(
        'Includes exact GBIF Backbone family taxonKeys (Papilionoidea 6 families + Aves 212), iNaturalist place_id=7335, BirdLife IBA codes, Darwin Core CSV/GeoJSON BioBlitz exports, and transparent distinction between curated baselines vs. live APIs.',
        'GBIF ट्याक्सन कुञ्जी (६ पुतली परिवार र Aves 212), iNaturalist place_id=7335, BirdLife IBA कोड, र Darwin Core CSV/GeoJSON निर्यात सुविधा उपलब्ध छ।'
      )
    )}</div>`;
  }
  if (lens === 'student') {
    return `<div class="callout"><strong>${escapeHtml(t('Student / Educator Lens', 'विद्यार्थी / शिक्षक दृष्टिकोण'))}:</strong> ${escapeHtml(
      t(
        'Explore Nepal’s 60 m–5,300 m butterfly elevation bands, compare summer vs. winter vertical bird migration, listen to the 4-note Kaphal Pakyo cadence, and test your knowledge with the 6-question Nepal Bird ID Quiz.',
        '६० मि.–५,३०० मि. उचाइमा पुतलीहरूको वितरण, चराहरूको मौसमी उचाइ बसाइँसराइ, काफल पाक्योको भाका र ६-प्रश्नको चरा पहिचान क्विज अभ्यास गर्नुहोस्।'
      )
    )}</div>`;
  }
  if (lens === 'policymaker') {
    return `<div class="callout warn"><strong>${escapeHtml(t('Policymaker / DRR Lens', 'नीति निर्माता दृष्टिकोण'))}:</strong> ${escapeHtml(
      t(
        'Tracks NPWC Act 1973 Schedule 1 (9 strictly protected birds; insects regulated under CITES Act 2017 instead), 42 IBAs, 10 Ramsar sites, 2026 Tiger (429) & 2021 Rhino (752) censuses, 4 TAL corridors, and 753-Palika BioBlitz register tools.',
        'NPWC ऐन १९७३ अनुसूची १ (९ संरक्षित चरा; कीराहरू CITES ऐन २०१७ अन्तर्गत), ४२ IBA, १० रामसार क्षेत्र, २०२६ बाघ (४२९) र २०२१ गैंडा (७५२) गणना, र ७५३ पालिका BioBlitz पञ्जिका हेर्नुहोस्।'
      )
    )}</div>`;
  }
  if (lens === 'naturalist') {
    return `<div class="callout science"><strong>${escapeHtml(t('Naturalist / Birder Lens', 'प्रकृतिप्रेमी / पक्षीविद् दृष्टिकोण'))}:</strong> ${escapeHtml(
      t(
        'Field tips for Batesian mimicry & alpine Apollos, 9 priority IBAs with trigger species, Xeno-canto acoustic links, live GBIF/iNaturalist Nepal sightings, and offline-ready Palika BioBlitz recording.',
        'पुतली पहिचान संकेत, ९ प्रमुख IBA र मुख्य चरा प्रजाति, Xeno-canto ध्वनि लिङ्क, प्रत्यक्ष GBIF/iNaturalist अवलोकन र पालिका BioBlitz रेकर्डिङ।'
      )
    )}</div>`;
  }
  return '';
}

/* ---------- Custom Dual-Season Vertical Migration SVG Chart ---------- */
function renderVerticalMigrationChart(birds) {
  if (!birds.length) {
    return `<div class="empty-state">${escapeHtml(t('No birds match this migration filter.', 'यो फिल्टरमा कुनै चरा परेन।'))}</div>`;
  }
  const W = 740;
  const rowH = 34;
  const pad = { top: 32, right: 24, bottom: 34, left: 195 };
  const H = pad.top + pad.bottom + birds.length * rowH;
  const maxElev = 7500;
  const plotW = W - pad.left - pad.right;
  const xOf = (m) => pad.left + (Math.max(0, Math.min(maxElev, m)) / maxElev) * plotW;

  const ticks = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000];
  const gridSvg = ticks
    .map((v) => {
      const x = xOf(v);
      return `
        <line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border)" stroke-dasharray="2,3" />
        <text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${v}m</text>
      `;
    })
    .join('');

  const rowsSvg = birds
    .map((b, i) => {
      const y = pad.top + i * rowH;
      const s1 = xOf(b.summerElevMin);
      const s2 = Math.max(s1 + 7, xOf(b.summerElevMax));
      const w1 = xOf(b.winterElevMin);
      const w2 = Math.max(w1 + 7, xOf(b.winterElevMax));
      const isShift = b.summerElevMin !== b.winterElevMin || b.summerElevMax !== b.winterElevMax;

      const midS = (s1 + s2) / 2;
      const midW = (w1 + w2) / 2;
      const shiftLine = isShift
        ? `<line x1="${midS.toFixed(1)}" y1="${y + 11}" x2="${midW.toFixed(1)}" y2="${y + 23}" stroke="var(--indigo)" stroke-width="1.4" stroke-dasharray="3,2" opacity="0.85" />`
        : '';

      return `
        <g>
          <text x="${pad.left - 8}" y="${y + 15}" text-anchor="end" font-size="11" font-weight="700" fill="var(--ink)">${escapeHtml(b.common)}</text>
          <text x="${pad.left - 8}" y="${y + 26}" text-anchor="end" font-size="9.5" fill="var(--ink-faint)">${escapeHtml(b.nepali)} · ${escapeHtml(b.iucn)}</text>
          ${shiftLine}
          <rect x="${s1.toFixed(1)}" y="${y + 5}" width="${(s2 - s1).toFixed(1)}" height="9" rx="3" fill="var(--crimson)" opacity="0.88">
            <title>${escapeHtml(b.common)} Summer / Breeding or Crossing: ${b.summerElevMin}–${b.summerElevMax} m</title>
          </rect>
          <rect x="${w1.toFixed(1)}" y="${y + 17}" width="${(w2 - w1).toFixed(1)}" height="9" rx="3" fill="var(--monsoon)" opacity="0.88">
            <title>${escapeHtml(b.common)} Winter / Non-breeding: ${b.winterElevMin}–${b.winterElevMax} m</title>
          </rect>
        </g>
      `;
    })
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nepal birds summer versus winter elevation migration chart">
        <text x="${pad.left}" y="16" font-size="10.5" font-weight="700" fill="var(--ink-muted)">${escapeHtml(
          t('Elevation Band Comparison (0 m – 7,500 m ASL)', 'उचाइ तुलना (० मि. – ७,५०० मि.)')
        )}</text>
        ${gridSvg}
        ${rowsSvg}
      </svg>
      <div class="flex-row text-xs text-muted mt-1">
        <span class="legend-item"><span class="legend-swatch" style="background:var(--crimson)"></span>${escapeHtml(t('Summer Breeding / Trans-Himalayan Flight', 'ग्रीष्मकालीन प्रजनन / हिमाल पार उडान'))}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:var(--monsoon)"></span>${escapeHtml(t('Winter Non-Breeding Range', 'हिउँदे बसाइँ क्षेत्र'))}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:var(--indigo)"></span>${escapeHtml(t('Vertical Seasonal Shift', 'मौसमी उचाइ परिवर्तन'))}</span>
      </div>
    </div>
  `;
}

/* ============================================================================
 * SUB-TAB 1: BUTTERFLIES, ELEVATION & HOST PLANTS
 * ============================================================================ */
function renderButterfliesTab(panel, bfData, ctx) {
  const meta = bfData.metadata;
  const allSpecies = bfData.species;
  const allGbifKeys = meta.gbifFamilies.map((f) => f.taxonKey);

  panel.innerHTML = `
    <div class="callout science">
      <strong>${escapeHtml(t('Verified Checklist & Legal Protection Note', 'प्रमाणित सूची र कानुनी संरक्षण नोट'))}:</strong>
      ${escapeHtml(
        t(
          `Nepal hosts ~695+ verified butterfly species (Colin Smith 660–661 baseline → van der Poel & Smetacek 2022 Bionotes Occasional Paper 1 = 692 species → 2023–2025 additions by Sajan KC, Piet van der Poel & Mahendra Singh Limbu). ${meta.legalNoteEn}`,
          meta.legalNoteNe
        )
      )}
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Elevation Band & Host-Plant Explorer (60 m – 5,300 m)', 'उचाइ र पोषक वनस्पति अन्वेषक (६० मि. – ५,३०० मि.)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Curated baseline of 16 iconic Nepal butterflies spanning Terai to High Alpine scree. Click crop-linked hosts to jump to Agriculture.', 'तराईदेखि उच्च हिमालसम्मका १६ प्रतिनिधि पुतलीहरूको प्रमाणित विवरण।'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="bf-export-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm" id="bf-export-json">⬇ JSON</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="field" style="flex:1.6 1 230px">
          <label for="bf-elev-slider">
            <input type="checkbox" id="bf-elev-toggle" ${ui.bfElevEnabled ? 'checked' : ''} style="margin-right:4px" />
            ${escapeHtml(t('Filter by Elevation', 'उचाइ अनुसार छान्नुहोस्'))}:
            <strong id="bf-elev-readout">${ui.bfElevEnabled ? `${formatNumber(ui.bfElev)} m` : t('All (60–5,300 m)', 'सबै उचाइ')}</strong>
          </label>
          <input type="range" id="bf-elev-slider" min="60" max="5300" step="20" value="${ui.bfElev}" />
        </div>

        <div class="field">
          <label for="bf-season-select">${escapeHtml(t('Flight Season', 'उडान मौसम'))}</label>
          <select id="bf-season-select">
            <option value="ALL" ${ui.bfSeason === 'ALL' ? 'selected' : ''}>${escapeHtml(t('All Seasons', 'सबै मौसम'))}</option>
            <option value="SPRING" ${ui.bfSeason === 'SPRING' ? 'selected' : ''}>${escapeHtml(t('Spring (Mar–May)', 'वसन्त (चैत–जेठ)'))}</option>
            <option value="MONSOON" ${ui.bfSeason === 'MONSOON' ? 'selected' : ''}>${escapeHtml(t('Monsoon (Jun–Aug)', 'वर्षा (असार–भदौ)'))}</option>
            <option value="AUTUMN" ${ui.bfSeason === 'AUTUMN' ? 'selected' : ''}>${escapeHtml(t('Autumn (Sep–Nov)', 'शरद (असोज–मंसिर)'))}</option>
            <option value="WINTER" ${ui.bfSeason === 'WINTER' ? 'selected' : ''}>${escapeHtml(t('Winter (Dec–Feb)', 'हिउँद (पुस–फागुन)'))}</option>
          </select>
        </div>

        <div class="field">
          <label for="bf-search">${escapeHtml(t('Search Species / Host / Site', 'प्रजाति / बिरुवा / स्थान खोज्नुहोस्'))}</label>
          <input type="text" id="bf-search" placeholder="${escapeHtml(t('e.g. Timur, Citrus, Phulchoki, Apollo…', 'जस्तै: Timur, Phulchoki, Apollo…'))}" value="${escapeHtml(ui.bfQuery)}" />
        </div>
      </div>

      <div class="flex-between mb-1">
        <div class="chip-row" id="bf-family-chips" role="group" aria-label="Filter by butterfly family">
          ${['ALL', 'Papilionidae', 'Nymphalidae', 'Pieridae', 'Lycaenidae', 'Riodinidae']
            .map((fam) => {
              const metaFam = meta.gbifFamilies.find((f) => f.family === fam);
              const label = fam === 'ALL' ? t('All Families (16)', 'सबै परिवार (१६)') : `${fam} (${metaFam?.taxonKey || ''})`;
              return `<button type="button" class="chip${ui.bfFamily === fam ? ' active' : ''}" data-fam="${fam}">${escapeHtml(label)}</button>`;
            })
            .join('')}
        </div>

        <div class="chip-row" id="bf-special-chips" role="group" aria-label="Special filters">
          <button type="button" class="chip${ui.bfSpecial === 'ALL' ? ' active' : ''}" data-spec="ALL">${escapeHtml(t('All Traits', 'सबै'))}</button>
          <button type="button" class="chip${ui.bfSpecial === 'CITES' ? ' active' : ''}" data-spec="CITES">CITES App II</button>
          <button type="button" class="chip${ui.bfSpecial === 'CROP' ? ' active' : ''}" data-spec="CROP">🌾 ${escapeHtml(t('Crop Host (Citrus / Timur)', 'बाली पोषक (सुन्तला / टिमुर)'))}</button>
          <button type="button" class="chip${ui.bfSpecial === 'ALPINE' ? ' active' : ''}" data-spec="ALPINE">❄ ${escapeHtml(t('Alpine >3,000 m', 'हिमाली >३,००० मि.'))}</button>
        </div>
      </div>

      <div id="bf-elev-chart" class="mt-1"></div>
      <div class="flex-between mt-2 mb-1">
        <h3 id="bf-count-heading" style="margin:0"></h3>
        <span class="text-xs text-muted">${escapeHtml(t('Note: Hesperiidae (Skippers, GBIF key 6953) is included in live GBIF Nepal queries below.', 'नोट: Hesperiidae (GBIF 6953) तलको प्रत्यक्ष GBIF खोजमा समावेश छ।'))}</span>
      </div>
      <div id="bf-cards-grid" class="grid-2"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Live Open-Science Nepal Butterfly Sightings (GBIF & iNaturalist)', 'प्रत्यक्ष खुला-विज्ञान पुतली अवलोकन (GBIF र iNaturalist)'))}</h2>
          <p class="card-subtitle">${escapeHtml(
            t(
              'Queries live public APIs on demand: GBIF Papilionoidea (all 6 family keys: 9417, 7017, 5481, 5473, 6953, 1933999) and iNaturalist Research-Grade Nepal (place_id=7335, taxon_id=47224).',
              'माग अनुसार प्रत्यक्ष GBIF (६ वटै परिवार कुञ्जी) र iNaturalist (place_id=7335, taxon_id=47224) बाट नेपालका प्रमाणित अवलोकन तान्नुहोस्।'
            )
          )}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-primary btn-sm" id="btn-fetch-gbif-bf">🌐 ${escapeHtml(t('Fetch Live GBIF Nepal', 'प्रत्यक्ष GBIF तान्नुहोस्'))}</button>
          <button type="button" class="btn btn-monsoon btn-sm" id="btn-fetch-inat-bf">📸 ${escapeHtml(t('Fetch Live iNaturalist', 'प्रत्यक्ष iNaturalist तान्नुहोस्'))}</button>
          <a class="btn btn-sm" href="${escapeHtml(meta.iNaturalist.exploreUrl)}" target="_blank" rel="noopener">↗ iNaturalist Nepal</a>
        </div>
      </div>

      <div class="grid-2">
        <div id="bf-gbif-output">
          <div class="empty-state">${escapeHtml(t('Click "Fetch Live GBIF Nepal" to query georeferenced occurrences across all 6 Papilionoidea families.', 'नेपालका ६ वटै पुतली परिवारको प्रत्यक्ष GBIF तथ्याङ्क हेर्न माथिको बटन थिच्नुहोस्।'))}</div>
        </div>
        <div id="bf-inat-output">
          <div class="empty-state">${escapeHtml(t('Click "Fetch Live iNaturalist" to load recent Research-Grade citizen observations from Nepal.', 'नेपालका ताजा iNaturalist Research-Grade तस्बिर र अवलोकन हेर्न माथिको बटन थिच्नुहोस्।'))}</div>
        </div>
      </div>
    </div>
  `;

  const elevToggle = panel.querySelector('#bf-elev-toggle');
  const elevSlider = panel.querySelector('#bf-elev-slider');
  const elevReadout = panel.querySelector('#bf-elev-readout');
  const seasonSel = panel.querySelector('#bf-season-select');
  const searchInp = panel.querySelector('#bf-search');
  const chartBox = panel.querySelector('#bf-elev-chart');
  const cardsBox = panel.querySelector('#bf-cards-grid');
  const countHeading = panel.querySelector('#bf-count-heading');

  function getFiltered() {
    const q = ui.bfQuery.trim().toLowerCase();
    return allSpecies.filter((sp) => {
      if (ui.bfFamily !== 'ALL' && sp.family !== ui.bfFamily) return false;
      if (ui.bfElevEnabled && (ui.bfElev < sp.elevMin || ui.bfElev > sp.elevMax)) return false;
      if (!matchesSeasonFilter(sp.flightMonths, ui.bfSeason)) return false;
      if (ui.bfSpecial === 'CITES' && !String(sp.cites).includes('Appendix')) return false;
      if (ui.bfSpecial === 'CROP' && !sp.cropLink) return false;
      if (ui.bfSpecial === 'ALPINE' && sp.elevMax < 3000) return false;
      if (q) {
        const hay = [
          sp.scientific,
          sp.common,
          sp.nepali,
          sp.family,
          sp.zone,
          sp.cropLink || '',
          ...(sp.hostPlants || []),
          ...(sp.hotspots || []),
          sp.idTip,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function repaintFiltered() {
    const filtered = getFiltered();
    elevReadout.textContent = ui.bfElevEnabled ? `${formatNumber(ui.bfElev)} m` : t('All (60–5,300 m)', 'सबै उचाइ');

    chartBox.innerHTML = filtered.length
      ? renderElevationRangeChart({
          items: filtered.map((sp) => ({
            label: `${sp.common}`,
            elevMin: sp.elevMin,
            elevMax: sp.elevMax,
            color: FAMILY_COLORS[sp.family] || 'var(--pine)',
          })),
          minElev: 0,
          maxElev: 5500,
          highlightElev: ui.bfElevEnabled ? ui.bfElev : null,
        })
      : `<div class="empty-state">${escapeHtml(t('No curated butterfly species match the selected elevation/filters.', 'छानिएको फिल्टरमा कुनै पुतली प्रजाति भेटिएन।'))}</div>`;

    countHeading.textContent = t(
      `Showing ${filtered.length} of ${allSpecies.length} Curated Indicator Species`,
      `${allSpecies.length} मध्ये ${formatNumber(filtered.length)} प्रतिनिधि पुतली प्रजाति`
    );

    if (!filtered.length) {
      cardsBox.innerHTML = '';
      return;
    }

    cardsBox.innerHTML = filtered
      .map((sp) => {
        const citesBadge = String(sp.cites).includes('Appendix')
          ? `<span class="badge badge-crimson">CITES ${escapeHtml(sp.cites)}</span>`
          : '';
        const cropBtn = sp.cropLink
          ? `<button type="button" class="btn btn-sm" data-crop-link="${escapeHtml(sp.cropLink)}" style="border-color:var(--amber);color:var(--amber);margin-top:0.35rem">🌾 ${escapeHtml(
              t(`Crop Host: ${sp.cropLink} → Open Agriculture Hub`, `बाली पोषक: ${sp.cropLink} → कृषि हब हेर्नुहोस्`)
            )}</button>`
          : '';

        return `
          <article class="card" style="margin-top:0;border-left:4px solid ${FAMILY_COLORS[sp.family] || 'var(--pine)'}">
            <div class="flex-between">
              <div>
                <h3 style="margin:0">${escapeHtml(sp.common)} <span class="text-sm text-muted" style="font-weight:500">· ${escapeHtml(sp.nepali)}</span></h3>
                <div class="text-sm text-muted"><em>${escapeHtml(sp.scientific)}</em></div>
              </div>
              <span class="badge badge-muted font-mono">${escapeHtml(sp.family)} · #${sp.gbifFamilyKey}</span>
            </div>

            <div class="flex-row mt-1 mb-1">
              <span class="badge badge-teal">⛰ ${formatNumber(sp.elevMin)}–${formatNumber(sp.elevMax)} m</span>
              <span class="badge badge-muted">🗓 ${escapeHtml(sp.flightSeason)}</span>
              <span class="badge ${getIucnBadgeClass(sp.iucn)}">IUCN: ${escapeHtml(sp.iucn)}</span>
              ${citesBadge}
            </div>

            <div class="text-sm mb-1">
              <strong>${escapeHtml(t('Larval Host Plants', 'लार्भा पोषक वनस्पति'))}:</strong>
              ${escapeHtml((sp.hostPlants || []).join(', '))}
            </div>

            <p class="text-sm" style="margin-bottom:0.45rem">
              <strong>${escapeHtml(t('Field ID & Ecology', 'पहिचान संकेत'))}:</strong>
              ${escapeHtml(sp.idTip)}
            </p>

            <div class="text-xs text-muted">
              <strong>${escapeHtml(t('Nepal Hotspots', 'प्रमुख स्थान'))}:</strong>
              ${escapeHtml((sp.hotspots || []).join(' · '))}
            </div>
            ${cropBtn}
          </article>
        `;
      })
      .join('');

    cardsBox.querySelectorAll('[data-crop-link]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const crop = btn.dataset.cropLink;
        showToast(t(`Cross-linking host crop (${crop}) to Agriculture Hub…`, `${crop} बालीको लागि कृषि हब खुल्दैछ…`));
        ctx.navigate('agriculture');
      });
    });
  }

  elevToggle.addEventListener('change', () => {
    ui.bfElevEnabled = elevToggle.checked;
    repaintFiltered();
  });
  elevSlider.addEventListener('input', () => {
    ui.bfElev = Number(elevSlider.value);
    if (!ui.bfElevEnabled) {
      ui.bfElevEnabled = true;
      elevToggle.checked = true;
    }
    repaintFiltered();
  });
  seasonSel.addEventListener('change', () => {
    ui.bfSeason = seasonSel.value;
    repaintFiltered();
  });
  searchInp.addEventListener('input', () => {
    ui.bfQuery = searchInp.value;
    repaintFiltered();
  });

  panel.querySelectorAll('#bf-family-chips .chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      ui.bfFamily = ch.dataset.fam;
      panel.querySelectorAll('#bf-family-chips .chip').forEach((x) => x.classList.toggle('active', x === ch));
      repaintFiltered();
    });
  });

  panel.querySelectorAll('#bf-special-chips .chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      ui.bfSpecial = ch.dataset.spec;
      panel.querySelectorAll('#bf-special-chips .chip').forEach((x) => x.classList.toggle('active', x === ch));
      repaintFiltered();
    });
  });

  panel.querySelector('#bf-export-csv').addEventListener('click', () => {
    downloadCSV('nepal_butterflies_filtered.csv', getFiltered(), [
      'id',
      'scientific',
      'common',
      'nepali',
      'family',
      'gbifFamilyKey',
      'elevMin',
      'elevMax',
      'zone',
      'hostPlants',
      'cropLink',
      'flightSeason',
      'iucn',
      'cites',
      'hotspots',
    ]);
  });
  panel.querySelector('#bf-export-json').addEventListener('click', () => {
    downloadJSON('nepal_butterflies_filtered.json', { metadata: meta, species: getFiltered() });
  });

  // Live GBIF rendering helper
  const gbifBox = panel.querySelector('#bf-gbif-output');
  const iNatBox = panel.querySelector('#bf-inat-output');

  function renderGbifBf(data) {
    const rows = (data.results || []).slice(0, 12);
    gbifBox.innerHTML = `
      <div class="flex-between mb-1">
        <span class="badge badge-green">LIVE GBIF API</span>
        <span class="text-xs font-mono"><strong>${formatNumber(data.count || 0)}</strong> ${escapeHtml(t('georeferenced Nepal records (6 families)', 'नेपालका प्रमाणित रेकर्ड'))}</span>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Species', 'प्रजाति'))}</th>
              <th>${escapeHtml(t('Family', 'परिवार'))}</th>
              <th>${escapeHtml(t('Coords / Date', 'निर्देशाङ्क / मिति'))}</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
                <tr>
                  <td>
                    <a href="https://www.gbif.org/occurrence/${encodeURIComponent(r.key)}" target="_blank" rel="noopener">
                      <em>${escapeHtml(r.species || r.scientificName || 'Papilionoidea sp.')}</em>
                    </a>
                    ${r.locality ? `<div class="text-xs text-muted">${escapeHtml(r.locality)}</div>` : ''}
                  </td>
                  <td><span class="badge badge-muted">${escapeHtml(r.family || '—')}</span></td>
                  <td class="text-xs font-mono">
                    ${r.decimalLatitude ? `${Number(r.decimalLatitude).toFixed(3)}, ${Number(r.decimalLongitude).toFixed(3)}` : '—'}<br/>
                    <span class="text-muted">${escapeHtml((r.eventDate || '').slice(0, 10) || '—')}</span>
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

  function renderINatBf(data) {
    const obs = (data.results || []).slice(0, 8);
    iNatBox.innerHTML = `
      <div class="flex-between mb-1">
        <span class="badge badge-teal">LIVE iNATURALIST API</span>
        <span class="text-xs font-mono"><strong>${formatNumber(data.total_results || 0)}</strong> ${escapeHtml(t('Research-Grade Nepal obs', 'Research-Grade अवलोकन'))}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:0.55rem">
        ${obs
          .map((o) => {
            const img = o.photos?.[0]?.url ? o.photos[0].url.replace('square', 'small') : null;
            const taxon = o.taxon || {};
            return `
              <div class="flex-row" style="padding:0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);align-items:flex-start">
                ${
                  img
                    ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(taxon.name || 'Butterfly')}" width="54" height="54" style="border-radius:6px;object-fit:cover;flex-shrink:0" loading="lazy" />`
                    : ''
                }
                <div style="min-width:0;flex:1">
                  <a href="${escapeHtml(o.uri || `https://www.inaturalist.org/observations/${o.id}`)}" target="_blank" rel="noopener" style="font-weight:700;font-size:0.86rem">
                    ${escapeHtml(taxon.preferred_common_name || taxon.name || 'Butterfly')}
                  </a>
                  <div class="text-xs text-muted"><em>${escapeHtml(taxon.name || '')}</em> · ${escapeHtml(o.observed_on || '—')}</div>
                  <div class="text-xs text-muted">${escapeHtml(o.place_guess || 'Nepal')} · @${escapeHtml(o.user?.login || 'observer')}</div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (ui.gbifBfCache) renderGbifBf(ui.gbifBfCache);
  if (ui.iNatBfCache) renderINatBf(ui.iNatBfCache);

  panel.querySelector('#btn-fetch-gbif-bf').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    gbifBox.innerHTML = `<div class="empty-state">${escapeHtml(t('Querying GBIF Nepal Papilionoidea (6 family keys)…', 'GBIF नेपाल डाटा तानिँदैछ…'))}</div>`;
    try {
      const data = await fetchGBIFNepal({ taxonKeys: allGbifKeys, limit: 25 });
      ui.gbifBfCache = data;
      renderGbifBf(data);
    } catch (err) {
      gbifBox.innerHTML = `<div class="callout danger"><strong>${escapeHtml(t('Live GBIF unavailable', 'GBIF जडान असफल'))}:</strong> ${escapeHtml(err.message)}. ${escapeHtml(t('Curated baseline above remains 100% functional offline.', 'माथिको प्रमाणित डाटासेट अफलाइनमा पनि पूर्ण रूपमा काम गर्छ।'))}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  panel.querySelector('#btn-fetch-inat-bf').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    iNatBox.innerHTML = `<div class="empty-state">${escapeHtml(t('Fetching iNaturalist Research-Grade Nepal butterflies…', 'iNaturalist अवलोकन तानिँदैछ…'))}</div>`;
    try {
      const data = await fetchINatNepal({ taxonId: meta.iNaturalist.taxonId, perPage: 12 });
      ui.iNatBfCache = data;
      renderINatBf(data);
    } catch (err) {
      iNatBox.innerHTML = `<div class="callout danger"><strong>${escapeHtml(t('Live iNaturalist unavailable', 'iNaturalist जडान असफल'))}:</strong> ${escapeHtml(err.message)}. <a href="${escapeHtml(meta.iNaturalist.exploreUrl)}" target="_blank" rel="noopener">${escapeHtml(t('Open iNaturalist directly ↗', 'सीधा iNaturalist खोल्नुहोस् ↗'))}</a></div>`;
    } finally {
      btn.disabled = false;
    }
  });

  repaintFiltered();
}

/* ============================================================================
 * SUB-TAB 2: BIRDS, 9 PRIORITY IBAs, VERTICAL MIGRATION, AUDIO & QUIZ
 * ============================================================================ */
async function renderBirdsTab(panel, birdData) {
  const meta = birdData.metadata;
  const ibas = birdData.priorityIbas;
  const focalBirds = birdData.focalBirds;
  const protectedBirds = birdData.npwcProtectedBirds;
  const quiz = birdData.quiz;

  const ibaDistrictSet = new Set(ibas.flatMap((i) => i.districts || []));

  panel.innerHTML = `
    <div class="split-60-40">
      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('9 Priority Important Bird & Biodiversity Areas (IBAs)', '९ प्रमुख महत्वपूर्ण पक्षी क्षेत्र (IBAs) नक्सा'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Verified BirdLife International codes & coordinates across Nepal’s 42 IBAs and 10 Ramsar sites. Click any marker to inspect trigger species.', 'नेपालका ४२ IBA र १० रामसार क्षेत्रमध्ये ९ प्रमुख पक्षी क्षेत्र। विस्तृत विवरणका लागि नक्साको बिन्दुमा क्लिक गर्नुहोस्।'))}</p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="birds-iba-csv">⬇ IBAs CSV</button>
          </div>
        </div>
        <div id="birds-iba-map"></div>
        <div class="chip-row mt-1" id="iba-quick-chips">
          ${ibas
            .map(
              (iba) =>
                `<button type="button" class="chip${ui.selectedIbaCode === iba.code ? ' active' : ''}" data-iba="${escapeHtml(iba.code)}">${escapeHtml(iba.code)} · ${escapeHtml(iba.name.replace(/ National Park| Wildlife Reserve| Conservation Area| Mountain Forest/g, ''))}</button>`
            )
            .join('')}
        </div>
      </div>

      <div class="card" style="margin-top:0" id="iba-inspector-card"></div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">${escapeHtml(t('Himalayan Vertical Migration & Seasonal Elevation Shifts (10 Focal Birds)', 'हिमाली उचाइ बसाइँसराइ र मौसमी वितरण (१० प्रमुख चरा)'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Compare summer breeding / trans-Himalayan elevations vs. winter downslope ranges — from Wallcreeper’s >3,000 m vertical drop to Bar-headed Goose’s >7,000 m pass crossings.', 'ग्रीष्म र हिउँदे उचाइ वितरणको तुलना (पुतलीचराको ३,०००+ मि. उचाइ बसाइँसराइ र खोया हाँसको ७,०००+ मि. हिमाल पार उडान)।'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="birds-focal-csv">⬇ Focal Birds CSV</button>
          <button type="button" class="btn btn-sm" id="birds-focal-json">⬇ JSON</button>
        </div>
      </div>

      <div class="chip-row mb-1" id="bird-mig-chips">
        ${[
          ['ALL', t('All 10 Focal Birds', 'सबै १० प्रमुख चरा')],
          ['Altitudinal Vertical Migrant', t('Altitudinal Vertical Migrants', 'उचाइ बसाइँसराइ गर्ने')],
          ['Endemic Resident', t('Nepal Endemic', 'नेपाल रैथाने')],
          ['Trans-Himalayan Winter Migrant', t('Trans-Himalayan Migrant', 'हिमाल पार आगन्तुक')],
          ['Summer Breeding Migrant', t('Summer Migrant (Kaphal Pakyo)', 'ग्रीष्म आगन्तुक')],
          ['Lowland Resident', t('Lowland Residents', 'तराई रैथाने')],
        ]
          .map(
            ([val, lbl]) =>
              `<button type="button" class="chip${ui.birdMigrationFilter === val ? ' active' : ''}" data-mig="${escapeHtml(val)}">${escapeHtml(lbl)}</button>`
          )
          .join('')}
      </div>

      <div id="birds-vertical-chart"></div>

      <div class="callout mt-2">
        <strong>🎧 ${escapeHtml(t('Acoustic Ecology & Xeno-canto API v3 Note', 'ध्वनि पारिस्थितिकी र Xeno-canto API v3 नोट'))}:</strong>
        ${escapeHtml(
          t(
            `Play buttons below synthesize simplified pitch-and-rhythm cadences via your browser’s Web Audio API for educational pattern training (e.g. Indian Cuckoo’s 4-note "ka-phal pak-yo" cadence). For authentic field recordings, click any Xeno-canto link — ${meta.xenoCanto.authNote}`,
            `तलका Play बटनहरूले सिकाइका लागि वेब अडियो मार्फत चराको स्वरको लय (जस्तै काफल पाक्योको ४-स्वर लय) सुनाउँछन्। वास्तविक वनको ध्वनिका लागि Xeno-canto लिङ्क खोल्नुहोस् (API v3 का लागि निःशुल्क व्यक्तिगत API key चाहिन्छ; प्रत्येक रेकर्डिङमा CC इजाजतपत्र लागू हुन्छ)।`
          )
        )}
      </div>

      <div id="birds-focal-grid" class="grid-2 mt-1"></div>
    </div>

    <div class="split-60-40 mt-2">
      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">🧠 ${escapeHtml(t('Interactive Nepal Bird & Call ID Quiz (6 Questions)', 'नेपाल चरा र स्वर पहिचान क्विज (६ प्रश्न)'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Test your field knowledge across endemics, Ramsar IBAs, vertical migrants, and iconic Nepal calls.', 'रैथाने चरा, रामसार IBA, उचाइ बसाइँसराइ र आवाज पहिचान अभ्यास गर्नुहोस्।'))}</p>
          </div>
          <div class="flex-row">
            <span class="badge badge-indigo" id="quiz-score-badge"></span>
            <button type="button" class="btn btn-sm" id="quiz-reset-btn">↺ ${escapeHtml(t('Reset Quiz', 'पुनः सुरु'))}</button>
          </div>
        </div>
        <div id="birds-quiz-box" style="display:flex;flex-direction:column;gap:0.85rem"></div>
      </div>

      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">🌐 ${escapeHtml(t('Live GBIF Nepal Aves Explorer', 'प्रत्यक्ष GBIF नेपाल पक्षी तथ्याङ्क'))}</h2>
            <p class="card-subtitle">${escapeHtml(t(`Live occurrences for Class Aves (GBIF taxonKey=${meta.gbifAvesTaxonKey}) in Nepal.`, `नेपालका चराहरूको प्रत्यक्ष GBIF अवलोकन (taxonKey=${meta.gbifAvesTaxonKey})।`))}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="btn-fetch-gbif-aves">🌐 ${escapeHtml(t('Query Live GBIF Aves', 'GBIF Aves तान्नुहोस्'))}</button>
        </div>
        <div id="birds-gbif-output">
          <div class="empty-state">${escapeHtml(t('Click "Query Live GBIF Aves" to fetch recent georeferenced bird records from Nepal.', 'ताजा GBIF चरा अवलोकन हेर्न माथिको बटन थिच्नुहोस्।'))}</div>
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">⚖ ${escapeHtml(t('All 9 Strictly Protected Birds — NPWC Act 1973 (2029 BS), Schedule 1', 'नेपालका ९ पूर्ण संरक्षित चराहरू — NPWC ऐन २०२९ (१९७३), अनुसूची १'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Complete statutory list of strictly protected avian species in Nepal alongside IUCN Red List & CITES status.', 'राष्ट्रिय निकुञ्ज तथा वन्यजन्तु संरक्षण ऐन २०२९ अनुसूची १ मा सूचीकृत सबै ९ पक्षी प्रजातिहरू।'))}</p>
        </div>
        <button type="button" class="btn btn-sm" id="birds-npwc-csv">⬇ Schedule 1 CSV</button>
      </div>
      <div class="grid-3">
        ${protectedBirds
          .map(
            (b, idx) => `
            <div class="card" style="margin-top:0;padding:0.85rem 1rem">
              <div class="flex-between">
                <span class="badge badge-indigo">#${idx + 1} NPWC Sched. 1</span>
                <span class="badge ${getIucnBadgeClass(b.iucn)}">IUCN ${escapeHtml(b.iucn)}</span>
              </div>
              <h3 class="mt-1" style="margin-bottom:0.15rem">${escapeHtml(b.common)}</h3>
              <div class="text-xs text-muted"><em>${escapeHtml(b.scientific)}</em></div>
              <div class="text-sm" style="font-weight:650;color:var(--pine);margin:0.25rem 0">${escapeHtml(b.nepali)}</div>
              <div class="text-xs text-muted mb-1">CITES: <strong>${escapeHtml(b.cites)}</strong></div>
              <p class="text-xs" style="margin:0">${escapeHtml(b.habitat)}</p>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  // Render IBA Inspector
  const ibaInspector = panel.querySelector('#iba-inspector-card');
  function renderIbaInspector(code) {
    ui.selectedIbaCode = code;
    const iba = ibas.find((i) => i.code === code) || ibas[0];
    panel.querySelectorAll('#iba-quick-chips .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.iba === iba.code);
    });
    ibaInspector.innerHTML = `
      <div class="flex-between">
        <span class="badge badge-indigo font-mono">${escapeHtml(iba.code)}</span>
        <span class="badge ${iba.ramsar ? 'badge-teal' : 'badge-green'}">${escapeHtml(iba.ramsarBadge)}</span>
      </div>
      <h2 class="mt-1" style="margin-bottom:0.2rem">${escapeHtml(iba.name)}</h2>
      <div class="text-sm" style="font-weight:650;color:var(--pine);margin-bottom:0.65rem">${escapeHtml(iba.nepali)}</div>

      <div class="grid-2" style="gap:0.55rem;margin-bottom:0.75rem">
        <div class="card" style="margin:0;padding:0.6rem 0.75rem;background:var(--bg-subtle)">
          <div class="text-xs text-muted">${escapeHtml(t('Bird Richness', 'पक्षी विविधता'))}</div>
          <div style="font-weight:800;font-size:1.1rem">${escapeHtml(iba.speciesCount)} spp.</div>
        </div>
        <div class="card" style="margin:0;padding:0.6rem 0.75rem;background:var(--bg-subtle)">
          <div class="text-xs text-muted">${escapeHtml(t('Area / Elevation', 'क्षेत्रफल / उचाइ'))}</div>
          <div style="font-weight:750;font-size:0.9rem">${formatNumber(iba.areaHa)} ha · ${escapeHtml(iba.elevRange)}</div>
        </div>
      </div>

      <p class="text-sm">${escapeHtml(iba.highlight)}</p>

      <div class="text-xs text-muted mb-1">
        <strong>${escapeHtml(t('Coordinates', 'निर्देशाङ्क'))}:</strong> <span class="font-mono">${iba.lat.toFixed(3)}°N, ${iba.lon.toFixed(3)}°E</span><br/>
        <strong>${escapeHtml(t('Districts / Province', 'जिल्ला / प्रदेश'))}:</strong> ${escapeHtml(iba.districts.join(', '))} (${escapeHtml(iba.province)})
      </div>

      <div class="mt-1">
        <div class="text-xs text-muted mb-1" style="font-weight:700;text-transform:uppercase">${escapeHtml(t('Priority Trigger Species', 'प्रमुख सूचक प्रजातिहरू'))}</div>
        <div class="flex-row">
          ${iba.triggerSpecies.map((sp) => `<span class="badge badge-amber">${escapeHtml(sp)}</span>`).join('')}
        </div>
      </div>

      <div class="mt-2 pt-1">
        <a class="btn btn-sm" href="https://datazone.birdlife.org/site/search?query=${encodeURIComponent(iba.code)}" target="_blank" rel="noopener">↗ BirdLife DataZone (${escapeHtml(iba.code)})</a>
      </div>
    `;
  }

  // Mount Interactive IBA Map
  const mapEl = panel.querySelector('#birds-iba-map');
  await createNepalMap(mapEl, {
    colorByDistrict: (p) => (ibaDistrictSet.has(p.name) ? 'rgba(27, 94, 67, 0.38)' : PROVINCE_COLORS[p.province] || 'var(--bg-subtle)'),
    points: ibas.map((iba) => ({
      lat: iba.lat,
      lon: iba.lon,
      label: iba.code,
      showLabel: true,
      radius: iba.ramsar ? 7 : 6,
      color: iba.ramsar ? '#0f6e8c' : '#b8323e',
      tooltipHtml: `<strong>${escapeHtml(iba.code)} · ${escapeHtml(iba.name)}</strong><br/>${escapeHtml(iba.ramsarBadge)}<br/>${escapeHtml(iba.speciesCount)} spp. · ${escapeHtml(iba.elevRange)}<br/><em>${escapeHtml(t('Click to inspect trigger species', 'विस्तृत हेर्न क्लिक गर्नुहोस्'))}</em>`,
      onClick: () => renderIbaInspector(iba.code),
    })),
    legend: [
      { color: '#0f6e8c', label: t('Ramsar-linked Priority IBA', 'रामसार जोडिएको प्रमुख IBA') },
      { color: '#b8323e', label: t('Mountain / Grassland Priority IBA', 'पहाडी / घाँसेमैदान प्रमुख IBA') },
      { color: 'rgba(27, 94, 67, 0.35)', label: t('Priority IBA Host Districts', 'प्रमुख IBA भएका जिल्ला') },
    ],
  });

  panel.querySelectorAll('#iba-quick-chips .chip').forEach((c) => {
    c.addEventListener('click', () => renderIbaInspector(c.dataset.iba));
  });
  renderIbaInspector(ui.selectedIbaCode);

  // Focal Birds & Vertical Migration Chart
  const chartBox = panel.querySelector('#birds-vertical-chart');
  const focalGrid = panel.querySelector('#birds-focal-grid');

  function repaintBirds() {
    const filtered =
      ui.birdMigrationFilter === 'ALL'
        ? focalBirds
        : focalBirds.filter((b) => b.migrationType === ui.birdMigrationFilter);

    chartBox.innerHTML = renderVerticalMigrationChart(filtered);
    focalGrid.innerHTML = filtered
      .map(
        (b) => `
        <article class="card" style="margin-top:0">
          <div class="flex-between">
            <div>
              <h3 style="margin:0">${escapeHtml(b.common)} <span class="text-sm text-muted" style="font-weight:500">· ${escapeHtml(b.nepali)}</span></h3>
              <div class="text-xs text-muted"><em>${escapeHtml(b.scientific)}</em></div>
            </div>
            <div class="flex-row">
              <span class="badge ${getIucnBadgeClass(b.iucn)}">IUCN ${escapeHtml(b.iucn)}</span>
              ${b.npwcProtected ? `<span class="badge badge-indigo">NPWC Sched. 1</span>` : ''}
            </div>
          </div>

          <div class="flex-row mt-1 mb-1">
            <span class="badge badge-crimson">☀ ${escapeHtml(t('Summer', 'गर्मी'))}: ${formatNumber(b.summerElevMin)}–${formatNumber(b.summerElevMax)} m</span>
            <span class="badge badge-teal">❄ ${escapeHtml(t('Winter', 'जाडो'))}: ${formatNumber(b.winterElevMin)}–${formatNumber(b.winterElevMax)} m</span>
            <span class="badge badge-muted">${escapeHtml(b.migrationType)}</span>
          </div>

          <p class="text-sm" style="margin-bottom:0.45rem">${escapeHtml(b.ecologyNote)}</p>
          <p class="text-xs text-muted" style="margin-bottom:0.65rem"><strong>${escapeHtml(t('Call Mnemonic', 'स्वर पहिचान'))}:</strong> ${escapeHtml(b.callMnemonic)}</p>

          <div class="flex-row">
            <button type="button" class="btn btn-primary btn-sm" data-play-bird="${escapeHtml(b.id)}">▶ ${escapeHtml(t('Play Cadence Demo', 'स्वर लय सुन्नुहोस्'))}</button>
            <a class="btn btn-sm" href="${escapeHtml(meta.xenoCanto.webBase + b.xenoCantoQuery)}" target="_blank" rel="noopener">🎧 Xeno-canto ↗</a>
          </div>
        </article>
      `
      )
      .join('');

    focalGrid.querySelectorAll('[data-play-bird]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bird = focalBirds.find((x) => x.id === btn.dataset.playBird);
        if (bird) playBirdCadence(bird);
      });
    });
  }

  panel.querySelectorAll('#bird-mig-chips .chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      ui.birdMigrationFilter = ch.dataset.mig;
      panel.querySelectorAll('#bird-mig-chips .chip').forEach((x) => x.classList.toggle('active', x === ch));
      repaintBirds();
    });
  });
  repaintBirds();

  // Interactive 6-Question Nepal Bird & Call ID Quiz
  const quizBox = panel.querySelector('#birds-quiz-box');
  const quizScoreBadge = panel.querySelector('#quiz-score-badge');

  function renderQuiz() {
    let correct = 0;
    let answered = 0;
    quiz.forEach((q) => {
      if (ui.quizAnswers[q.id] !== undefined) {
        answered++;
        if (ui.quizAnswers[q.id] === q.correctIndex) correct++;
      }
    });
    quizScoreBadge.textContent = t(`Score: ${correct}/${quiz.length} (${answered} answered)`, `अंक: ${formatNumber(correct)}/${formatNumber(quiz.length)}`);

    quizBox.innerHTML = quiz
      .map((q, qi) => {
        const chosen = ui.quizAnswers[q.id];
        const isAnswered = chosen !== undefined;
        const isCorrect = chosen === q.correctIndex;
        const audioBtn = q.audioBirdId
          ? `<button type="button" class="btn btn-sm" data-quiz-audio="${escapeHtml(q.audioBirdId)}" style="margin-bottom:0.45rem">🔊 ${escapeHtml(t('Play Call Cadence Clue', 'स्वर संकेत सुन्नुहोस्'))}</button>`
          : '';

        return `
          <div style="padding:0.8rem 0.95rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface-elevated)">
            <div class="text-sm" style="font-weight:700;margin-bottom:0.45rem">
              Q${qi + 1}. ${escapeHtml(t(q.promptEn, q.promptNe))}
            </div>
            ${audioBtn}
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:0.4rem">
              ${q.options
                .map((opt, oi) => {
                  let style = '';
                  if (isAnswered) {
                    if (oi === q.correctIndex) style = 'border-color:var(--pine);background:var(--pine-soft);color:var(--pine);';
                    else if (oi === chosen) style = 'border-color:var(--coral);background:var(--coral-soft);color:var(--coral);';
                  }
                  return `<button type="button" class="btn btn-sm" style="justify-content:flex-start;text-align:left;${style}" data-qid="${escapeHtml(q.id)}" data-oidx="${oi}">${escapeHtml(opt)}</button>`;
                })
                .join('')}
            </div>
            ${
              isAnswered
                ? `<div class="text-xs mt-1" style="color:${isCorrect ? 'var(--pine)' : 'var(--coral)'};font-weight:600">
                    ${isCorrect ? '✓ ' : '✗ '}${escapeHtml(q.explanation)}
                  </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    quizBox.querySelectorAll('[data-qid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.quizAnswers[btn.dataset.qid] = Number(btn.dataset.oidx);
        renderQuiz();
      });
    });

    quizBox.querySelectorAll('[data-quiz-audio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bird = focalBirds.find((b) => b.id === btn.dataset.quizAudio);
        if (bird) playBirdCadence(bird);
      });
    });
  }

  panel.querySelector('#quiz-reset-btn').addEventListener('click', () => {
    ui.quizAnswers = {};
    stopBirdAudio();
    renderQuiz();
  });
  renderQuiz();

  // Live GBIF Aves
  const gbifAvesBox = panel.querySelector('#birds-gbif-output');
  function renderGbifAves(data) {
    const rows = (data.results || []).slice(0, 12);
    gbifAvesBox.innerHTML = `
      <div class="flex-between mb-1">
        <span class="badge badge-green">LIVE GBIF AVES</span>
        <span class="text-xs font-mono"><strong>${formatNumber(data.count || 0)}</strong> ${escapeHtml(t('Nepal georeferenced bird records', 'नेपालका चरा रेकर्ड'))}</span>
      </div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Species', 'प्रजाति'))}</th>
              <th>${escapeHtml(t('Location & Date', 'स्थान र मिति'))}</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
                <tr>
                  <td>
                    <a href="https://www.gbif.org/occurrence/${encodeURIComponent(r.key)}" target="_blank" rel="noopener">
                      <em>${escapeHtml(r.species || r.scientificName || 'Aves sp.')}</em>
                    </a>
                    ${r.vernacularName ? `<div class="text-xs text-muted">${escapeHtml(r.vernacularName)}</div>` : ''}
                  </td>
                  <td class="text-xs">
                    ${escapeHtml(r.locality || r.stateProvince || 'Nepal')}<br/>
                    <span class="font-mono text-muted">${r.decimalLatitude ? `${Number(r.decimalLatitude).toFixed(3)}, ${Number(r.decimalLongitude).toFixed(3)}` : '—'} · ${escapeHtml((r.eventDate || '').slice(0, 10) || '—')}</span>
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

  if (ui.gbifAvesCache) renderGbifAves(ui.gbifAvesCache);

  panel.querySelector('#btn-fetch-gbif-aves').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    gbifAvesBox.innerHTML = `<div class="empty-state">${escapeHtml(t('Querying live GBIF Nepal Aves (taxonKey=212)…', 'GBIF Aves डाटा तानिँदैछ…'))}</div>`;
    try {
      const data = await fetchGBIFNepal({ taxonKeys: [meta.gbifAvesTaxonKey], limit: 25 });
      ui.gbifAvesCache = data;
      renderGbifAves(data);
    } catch (err) {
      gbifAvesBox.innerHTML = `<div class="callout danger"><strong>${escapeHtml(t('GBIF Aves unreachable', 'GBIF जडान असफल'))}:</strong> ${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  });

  // Exports
  panel.querySelector('#birds-iba-csv').addEventListener('click', () => {
    downloadCSV('nepal_priority_ibas.csv', ibas, [
      'code',
      'name',
      'nepali',
      'lat',
      'lon',
      'areaHa',
      'elevRange',
      'ramsar',
      'ramsarBadge',
      'speciesCount',
      'districts',
      'province',
      'triggerSpecies',
    ]);
  });
  panel.querySelector('#birds-focal-csv').addEventListener('click', () => {
    downloadCSV('nepal_focal_birds_migration.csv', focalBirds, [
      'id',
      'common',
      'scientific',
      'nepali',
      'summerElevMin',
      'summerElevMax',
      'winterElevMin',
      'winterElevMax',
      'migrationType',
      'iucn',
      'npwcProtected',
      'callMnemonic',
    ]);
  });
  panel.querySelector('#birds-focal-json').addEventListener('click', () => {
    downloadJSON('nepal_birds_ibas.json', birdData);
  });
  panel.querySelector('#birds-npwc-csv').addEventListener('click', () => {
    downloadCSV('nepal_npwc_1973_schedule1_birds.csv', protectedBirds);
  });
}

/* ============================================================================
 * SUB-TAB 3: ZERO-BACKEND PALIKA BIODIVERSITY REGISTER & BIOBLITZ BUILDER
 * ============================================================================ */
async function renderBioBlitzTab(panel, bfData, birdData) {
  const [localUnitsData, geo] = await Promise.all([
    loadJson('./data/geo/local_units.json'),
    loadNepalGeo(),
  ]);

  const allUnits = Object.entries(localUnitsData.units || {}).map(([pcode, u]) => ({
    pcode,
    ...u,
  }));

  const provinces = [...new Set(allUnits.map((u) => u.province))].sort();
  if (!provinces.includes(ui.bbProvince)) ui.bbProvince = provinces[0] || 'Bagmati';

  const centroidByDistrict = new Map();
  geo.districts.forEach((f) => {
    centroidByDistrict.set(f.properties.name.toLowerCase(), f._centroid);
  });

  const speciesSuggestions = [
    ...bfData.species.map((s) => `${s.scientific} (${s.common})`),
    ...birdData.focalBirds.map((b) => `${b.scientific} (${b.common})`),
    ...birdData.npwcProtectedBirds.map((b) => `${b.scientific} (${b.common})`),
    'Panthera tigris (Bengal Tiger)',
    'Rhinoceros unicornis (Greater One-Horned Rhino)',
    'Elephas maximus (Asian Elephant)',
    'Ailurus fulgens (Red Panda)',
    'Mikania micrantha (Mile-a-minute Invasive)',
    'Lantana camara (Banphanda Invasive)',
    'Rhododendron arboreum (Lali Gurans)',
    'Zanthoxylum armatum (Timur)',
  ];

  const todayIso = todayInNepal();
  const initialBs = adToBs(todayIso);

  panel.innerHTML = `
    <div class="callout science">
      <strong>📋 ${escapeHtml(t('Zero-Backend Palika Biodiversity Register (7 Provinces · 77 Districts · 753 Local Levels + 22 Protected Areas)', 'पालिका जैविक विविधता पञ्जिका र नागरिक विज्ञान (७ प्रदेश · ७७ जिल्ला · ७५३ स्थानीय तह + २२ संरक्षित क्षेत्र)'))}:</strong>
      ${escapeHtml(
        t(
          'Record georeferenced wildlife sightings offline in your browser with automatic Bikram Sambat conversion, Nepal bounding-box verification, local GeoJSON/CSV export, and 1-click GitHub Issue submission.',
          'बिक्रम संवत् स्वचालित रूपान्तरण, नेपाल सिमाना प्रमाणीकरण, GeoJSON/CSV निर्यात र १-क्लिक GitHub Issue पेश गर्ने सुविधासहित अफलाइन जैविक विविधता अवलोकन दर्ता गर्नुहोस्।'
        )
      )}
    </div>

    <div class="split-40-60">
      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Log New BioBlitz Sighting', 'नयाँ अवलोकन दर्ता गर्नुहोस्'))}</h2>
            <p class="card-subtitle">${escapeHtml(t(`Loaded ${formatNumber(localUnitsData.counts?.local_levels || 753)} local levels & ${formatNumber(localUnitsData.counts?.other || 22)} protected areas from National Geoportal / COD-AB.`, `${formatNumber(localUnitsData.counts?.local_levels || 753)} स्थानीय तह र ${formatNumber(localUnitsData.counts?.other || 22)} संरक्षित क्षेत्र लोड भयो।`))}</p>
          </div>
        </div>

        <form id="bioblitz-form" style="display:flex;flex-direction:column;gap:0.7rem">
          <div class="grid-3" style="gap:0.55rem">
            <div class="field" style="min-width:0">
              <label for="bb-province">${escapeHtml(t('1. Province', '१. प्रदेश'))}</label>
              <select id="bb-province">
                ${provinces.map((p) => `<option value="${escapeHtml(p)}" ${p === ui.bbProvince ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('')}
              </select>
            </div>
            <div class="field" style="min-width:0">
              <label for="bb-district">${escapeHtml(t('2. District', '२. जिल्ला'))}</label>
              <select id="bb-district"></select>
            </div>
            <div class="field" style="min-width:0">
              <label for="bb-palika">${escapeHtml(t('3. Palika / Protected Area', '३. पालिका / संरक्षित क्षेत्र'))}</label>
              <select id="bb-palika"></select>
            </div>
          </div>

          <div class="grid-2" style="gap:0.55rem">
            <div class="field" style="min-width:0">
              <label for="bb-taxon">${escapeHtml(t('Taxon Group', 'जीव समूह'))}</label>
              <select id="bb-taxon">
                <option value="Butterfly">🦋 ${escapeHtml(t('Butterfly (Papilionoidea)', 'पुतली (Butterfly)'))}</option>
                <option value="Bird">🦅 ${escapeHtml(t('Bird (Aves)', 'चरा (Bird)'))}</option>
                <option value="Mammal">🐅 ${escapeHtml(t('Mammal (Mammalia)', 'स्तनधारी (Mammal)'))}</option>
                <option value="Flora">🌿 ${escapeHtml(t('Flora / Host Plant', 'वनस्पति / पोषक बिरुवा'))}</option>
                <option value="Invasive">⚠ ${escapeHtml(t('Invasive Alien Species', 'मिचाहा प्रजाति (Invasive)'))}</option>
              </select>
            </div>
            <div class="field" style="min-width:0">
              <label for="bb-count">${escapeHtml(t('Individual Count', 'संख्या'))}</label>
              <input type="number" id="bb-count" min="1" max="10000" value="1" required />
            </div>
          </div>

          <div class="field">
            <label for="bb-species">${escapeHtml(t('Species Name (Scientific or Common)', 'प्रजातिको नाम (वैज्ञानिक वा स्थानीय)'))}</label>
            <input type="text" id="bb-species" list="bb-species-datalist" placeholder="${escapeHtml(t('e.g. Teinopalpus imperialis (Kaiser-i-Hind)', 'जस्तै: Argya nipalensis (Spiny Babbler)'))}" required />
            <datalist id="bb-species-datalist">
              ${speciesSuggestions.map((s) => `<option value="${escapeHtml(s)}"></option>`).join('')}
            </datalist>
          </div>

          <div class="grid-3" style="gap:0.55rem">
            <div class="field" style="min-width:0">
              <label for="bb-lat">${escapeHtml(t('Latitude (°N)', 'अक्षांश (°N)'))}</label>
              <input type="number" id="bb-lat" step="0.0001" value="27.5710" required />
            </div>
            <div class="field" style="min-width:0">
              <label for="bb-lon">${escapeHtml(t('Longitude (°E)', 'देशान्तर (°E)'))}</label>
              <input type="number" id="bb-lon" step="0.0001" value="85.4050" required />
            </div>
            <div class="field" style="min-width:0">
              <label for="bb-elev">${escapeHtml(t('Elevation (m)', 'उचाइ (मि.)'))}</label>
              <input type="number" id="bb-elev" min="55" max="8849" placeholder="e.g. 2100" />
            </div>
          </div>

          <div class="flex-between">
            <span id="bb-coord-status" class="badge badge-green"></span>
            <div class="flex-row">
              <button type="button" class="btn btn-sm" id="bb-use-centroid">📍 ${escapeHtml(t('District Centroid', 'जिल्ला केन्द्र'))}</button>
              <button type="button" class="btn btn-sm" id="bb-use-gps">🛰 GPS</button>
              <button type="button" class="btn btn-sm" id="bb-fetch-elev">⛰ ${escapeHtml(t('Auto Elevation', 'उचाइ तान्नुहोस्'))}</button>
            </div>
          </div>

          <div class="grid-2" style="gap:0.55rem">
            <div class="field" style="min-width:0">
              <label for="bb-date">${escapeHtml(t('Observation Date (AD)', 'अवलोकन मिति (AD)'))}</label>
              <input type="date" id="bb-date" value="${todayIso}" required />
            </div>
            <div class="field" style="min-width:0">
              <label>${escapeHtml(t('Auto Bikram Sambat (NPT)', 'स्वचालित विक्रम संवत्'))}</label>
              <div id="bb-bs-preview" class="bs-pill" style="height:36px;justify-content:flex-start">${escapeHtml(formatBsDate(initialBs, state.lang))}</div>
            </div>
          </div>

          <div class="field">
            <label for="bb-observer">${escapeHtml(t('Observer / School / Community Forest', 'अवलोकनकर्ता / विद्यालय / सामुदायिक वन'))}</label>
            <input type="text" id="bb-observer" placeholder="${escapeHtml(t('Optional observer name or affiliation', 'ऐच्छिक नाम वा संस्था'))}" />
          </div>

          <div class="field">
            <label for="bb-notes">${escapeHtml(t('Habitat, Host Plant, Behavior or Photo Link', 'बासस्थान, पोषक बिरुवा वा टिपोट'))}</label>
            <textarea id="bb-notes" rows="2" placeholder="${escapeHtml(t('e.g. Perched on Magnolia campbellii ridge top at 09:30 NPT', 'जस्तै: बिहान ९:३० बजे चाँपको रूख नजिक देखिएको'))}"></textarea>
          </div>

          <div class="flex-row">
            <button type="submit" class="btn btn-primary">+ ${escapeHtml(t('Add to BioBlitz Checklist', 'BioBlitz सूचीमा थप्नुहोस्'))}</button>
            <a class="btn btn-monsoon" id="bb-github-draft-link" href="#" target="_blank" rel="noopener">↗ ${escapeHtml(t('Submit via GitHub Issue Form', 'GitHub Issue बाट पेश गर्नुहोस्'))}</a>
          </div>
        </form>
      </div>

      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Session BioBlitz Checklist (Saved Locally)', 'तपाईंको BioBlitz पञ्जिका (स्थानीय रूपमा सुरक्षित)'))}</h2>
            <p class="card-subtitle" id="bb-list-subtitle"></p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm btn-primary" id="bb-export-geojson">⬇ GeoJSON</button>
            <button type="button" class="btn btn-sm" id="bb-export-csv">⬇ CSV</button>
            <button type="button" class="btn btn-sm" id="bb-copy-md">📋 Markdown</button>
            <button type="button" class="btn btn-sm" id="bb-clear-all" style="color:var(--coral)">✕ ${escapeHtml(t('Clear', 'खाली'))}</button>
          </div>
        </div>
        <div id="bb-checklist-table"></div>
      </div>
    </div>
  `;

  const provSel = panel.querySelector('#bb-province');
  const distSel = panel.querySelector('#bb-district');
  const palikaSel = panel.querySelector('#bb-palika');
  const taxonSel = panel.querySelector('#bb-taxon');
  const countInp = panel.querySelector('#bb-count');
  const speciesInp = panel.querySelector('#bb-species');
  const latInp = panel.querySelector('#bb-lat');
  const lonInp = panel.querySelector('#bb-lon');
  const elevInp = panel.querySelector('#bb-elev');
  const dateInp = panel.querySelector('#bb-date');
  const bsPreview = panel.querySelector('#bb-bs-preview');
  const coordStatus = panel.querySelector('#bb-coord-status');
  const obsInp = panel.querySelector('#bb-observer');
  const notesInp = panel.querySelector('#bb-notes');
  const ghDraftLink = panel.querySelector('#bb-github-draft-link');
  const listTableBox = panel.querySelector('#bb-checklist-table');
  const listSub = panel.querySelector('#bb-list-subtitle');

  function populateDistricts() {
    const prov = provSel.value;
    ui.bbProvince = prov;
    const dists = [...new Set(allUnits.filter((u) => u.province === prov).map((u) => u.district))].sort();
    if (!dists.includes(ui.bbDistrict)) ui.bbDistrict = dists[0] || '';
    distSel.innerHTML = dists
      .map((d) => `<option value="${escapeHtml(d)}" ${d === ui.bbDistrict ? 'selected' : ''}>${escapeHtml(normalizeDistrictForGeo(d))}</option>`)
      .join('');
    populatePalikas();
  }

  function populatePalikas() {
    const prov = provSel.value;
    const dist = distSel.value;
    ui.bbDistrict = dist;
    const palikas = allUnits
      .filter((u) => u.province === prov && u.district === dist)
      .sort((a, b) => Number(b.is_local_level) - Number(a.is_local_level) || a.name.localeCompare(b.name));

    if (!palikas.some((p) => p.pcode === ui.bbPcode)) ui.bbPcode = palikas[0]?.pcode || '';
    palikaSel.innerHTML = palikas
      .map((u) => {
        const tag = u.is_local_level ? u.type : `PA · ${u.type}`;
        return `<option value="${escapeHtml(u.pcode)}" ${u.pcode === ui.bbPcode ? 'selected' : ''}>${escapeHtml(u.name)} (${escapeHtml(tag)}) [${escapeHtml(u.pcode)}]</option>`;
      })
      .join('');
    updateDraftMeta();
  }

  function buildIssueUrlForRecord(rec) {
    const title = `[BioBlitz · ${rec.taxonGroup}] ${rec.scientificName} — ${rec.localUnit}, ${rec.district}`;
    // Keys must be field ids in .github/ISSUE_TEMPLATE/biodiversity-sighting.yml, and dropdown
    // values must equal its options, or GitHub silently drops them. tests/ checks the ids.
    const sensitive = SENSITIVE_SPECIES.test(`${rec.scientificName} ${rec.notes || ''}`);
    const places = sensitive ? 2 : 5;
    return generateGitHubIssueUrl('biodiversity-sighting.yml', title, {
      taxon_group: ISSUE_TAXON_OPTIONS[rec.taxonGroup] || '',
      species_name: rec.scientificName,
      province: rec.province === 'Sudurpashchim' ? 'Sudurpaschim' : rec.province,
      district: `${rec.district} — ${rec.localUnit} (${rec.pcode})`,
      bs_date: `${rec.eventDateBS} BS / ${rec.eventDateAD} AD`,
      coordinates: `${rec.decimalLatitude.toFixed(places)}, ${rec.decimalLongitude.toFixed(places)}`,
      elevation_m: rec.elevationM || '',
      habitat_notes: [
        `Count: ${rec.individualCount}`,
        rec.observer ? `Observer: ${rec.observer}` : '',
        sensitive ? 'Coordinates rounded to about 1 km to protect a poached species.' : '',
        rec.notes || '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  function readDraftRecord() {
    const unit = allUnits.find((u) => u.pcode === palikaSel.value) || {
      pcode: palikaSel.value,
      name: palikaSel.value,
      type: 'Local Unit',
      is_local_level: true,
    };
    const bs = adToBs(dateInp.value || todayIso);
    return {
      id: `bb-${Date.now()}`,
      eventDateAD: dateInp.value || todayIso,
      eventDateBS: bs.isoBs || `${bs.year}-${bs.month}-${bs.day}`,
      eventDateBsLabel: formatBsDate(bs, state.lang),
      fiscalYear: bs.fiscalYear,
      province: provSel.value,
      district: normalizeDistrictForGeo(distSel.value),
      localUnit: unit.name,
      unitType: unit.type,
      pcode: unit.pcode,
      taxonGroup: taxonSel.value,
      scientificName: speciesInp.value.trim() || 'Unspecified species',
      individualCount: Math.max(1, Number(countInp.value) || 1),
      decimalLatitude: Number(latInp.value),
      decimalLongitude: Number(lonInp.value),
      elevationM: elevInp.value ? Number(elevInp.value) : null,
      observer: obsInp.value.trim(),
      notes: notesInp.value.trim(),
    };
  }

  function updateDraftMeta() {
    ui.bbPcode = palikaSel.value;
    const lat = Number(latInp.value);
    const lon = Number(lonInp.value);
    const ok = isInsideNepal(lat, lon);
    coordStatus.className = `badge ${ok ? 'badge-green' : 'badge-coral'}`;
    coordStatus.textContent = ok
      ? t(`Checking (${lat.toFixed(3)}°N, ${lon.toFixed(3)}°E)…`, 'जाँच हुँदैछ…')
      : t(`✗ Outside Nepal BBOX (${NEPAL_BBOX.south}–${NEPAL_BBOX.north}°N, ${NEPAL_BBOX.west}–${NEPAL_BBOX.east}°E)`, `✗ नेपालको सिमाना बाहिरको निर्देशाङ्क`);

    if (ok) {
      findDistrictAt(lat, lon).then((district) => {
        if (Number(latInp.value) !== lat || Number(lonInp.value) !== lon) return; // edited since
        coordStatus.className = `badge ${district ? 'badge-green' : 'badge-coral'}`;
        coordStatus.textContent = district
          ? t(`✓ In ${district.name} district`, `✓ ${district.name} जिल्लाभित्र`)
          : t('✗ Outside Nepal’s border', '✗ नेपालको सिमाना बाहिर');
      });
    }

    const bs = adToBs(dateInp.value || todayIso);
    bsPreview.textContent = formatBsDate(bs, state.lang);
    ghDraftLink.href = buildIssueUrlForRecord(readDraftRecord());
  }

  function renderChecklist() {
    const records = loadBioBlitzRecords();
    const uniquePalikas = new Set(records.map((r) => r.pcode)).size;
    listSub.textContent = t(
      `${records.length} sighting(s) logged across ${uniquePalikas} palika/PA unit(s) · Stored in browser localStorage.`,
      `${formatNumber(records.length)} अवलोकन (${formatNumber(uniquePalikas)} पालिका/संरक्षित क्षेत्र) स्थानीय रूपमा सुरक्षित।`
    );

    if (!records.length) {
      listTableBox.innerHTML = `<div class="empty-state">${escapeHtml(t('No BioBlitz sightings recorded in this browser yet. Fill the form on the left and click "+ Add to BioBlitz Checklist".', 'अहिलेसम्म कुनै अवलोकन थपिएको छैन। बायाँतर्फको फारम भरेर थप्नुहोस्।'))}</div>`;
      return;
    }

    listTableBox.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${escapeHtml(t('Species & Group', 'प्रजाति र समूह'))}</th>
              <th>${escapeHtml(t('Palika / PCode', 'पालिका / कोड'))}</th>
              <th>${escapeHtml(t('Date (AD / BS)', 'मिति (AD / BS)'))}</th>
              <th>${escapeHtml(t('Coords & Elev', 'निर्देशाङ्क / उचाइ'))}</th>
              <th>${escapeHtml(t('Actions', 'कार्य'))}</th>
            </tr>
          </thead>
          <tbody>
            ${records
              .map(
                (r) => `
                <tr>
                  <td>
                    <span class="badge badge-green">${escapeHtml(r.taxonGroup)}</span>
                    <div style="font-weight:700;margin-top:0.2rem">${escapeHtml(r.scientificName)} <span class="text-xs text-muted">(×${formatNumber(r.individualCount)})</span></div>
                    ${r.notes ? `<div class="text-xs text-muted">${escapeHtml(r.notes)}</div>` : ''}
                  </td>
                  <td class="text-xs">
                    <strong>${escapeHtml(r.localUnit)}</strong><br/>
                    ${escapeHtml(r.district)}, ${escapeHtml(r.province)}<br/>
                    <span class="font-mono text-muted">${escapeHtml(r.pcode)}</span>
                  </td>
                  <td class="text-xs">
                    <span class="font-mono">${escapeHtml(r.eventDateAD)}</span><br/>
                    <span class="text-muted">${escapeHtml(r.eventDateBS)} BS</span>
                  </td>
                  <td class="text-xs font-mono">
                    ${Number(r.decimalLatitude).toFixed(4)}, ${Number(r.decimalLongitude).toFixed(4)}<br/>
                    ${r.elevationM ? `${formatNumber(r.elevationM)} m` : '—'}
                  </td>
                  <td>
                    <div class="flex-row" style="gap:0.3rem">
                      <a class="btn btn-sm" href="${escapeHtml(buildIssueUrlForRecord(r))}" target="_blank" rel="noopener" title="Submit via GitHub Issue Form">↗ Issue</a>
                      <button type="button" class="btn btn-sm" data-del-bb="${escapeHtml(r.id)}" title="Remove">✕</button>
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    listTableBox.querySelectorAll('[data-del-bb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = loadBioBlitzRecords().filter((x) => x.id !== btn.dataset.delBb);
        saveBioBlitzRecords(next);
        renderChecklist();
      });
    });
  }

  provSel.addEventListener('change', populateDistricts);
  distSel.addEventListener('change', populatePalikas);
  [palikaSel, taxonSel, countInp, speciesInp, latInp, lonInp, elevInp, dateInp, obsInp, notesInp].forEach((el) => {
    el.addEventListener('input', updateDraftMeta);
    el.addEventListener('change', updateDraftMeta);
  });

  panel.querySelector('#bb-use-centroid').addEventListener('click', () => {
    const geoName = normalizeDistrictForGeo(distSel.value).toLowerCase();
    const c = centroidByDistrict.get(geoName);
    if (c) {
      lonInp.value = c[0].toFixed(4);
      latInp.value = c[1].toFixed(4);
      updateDraftMeta();
      showToast(t(`Set coordinates to ${normalizeDistrictForGeo(distSel.value)} centroid`, `जिल्ला केन्द्र निर्देशाङ्क राखियो`));
    }
  });

  panel.querySelector('#bb-use-gps').addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast(t('Geolocation is not supported in this browser.', 'GPS उपलब्ध छैन।'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        latInp.value = pos.coords.latitude.toFixed(5);
        lonInp.value = pos.coords.longitude.toFixed(5);
        if (pos.coords.altitude) elevInp.value = Math.round(pos.coords.altitude);
        updateDraftMeta();
        showToast(t('GPS coordinates populated.', 'GPS निर्देशाङ्क राखियो।'));
      },
      (err) => showToast(t(`GPS error: ${err.message}`, `GPS समस्या: ${err.message}`))
    );
  });

  panel.querySelector('#bb-fetch-elev').addEventListener('click', async (e) => {
    const lat = Number(latInp.value);
    const lon = Number(lonInp.value);
    if (!isInsideNepal(lat, lon)) {
      showToast(t('Enter valid coordinates inside Nepal first.', 'पहिले नेपाल भित्रको मान्य निर्देशाङ्क राख्नुहोस्।'));
      return;
    }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const data = await fetchOpenMeteoElevation(lat, lon);
      const val = Array.isArray(data.elevation) ? data.elevation[0] : data.elevation;
      if (Number.isFinite(val)) {
        elevInp.value = Math.round(val);
        updateDraftMeta();
        showToast(t(`Open-Meteo DEM elevation: ${Math.round(val)} m`, `उचाइ प्राप्त भयो: ${Math.round(val)} मि.`));
      }
    } catch (err) {
      showToast(t(`Elevation API unavailable offline: ${err.message}`, `उचाइ API उपलब्ध भएन`));
    } finally {
      btn.disabled = false;
    }
  });

  panel.querySelector('#bioblitz-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const rec = readDraftRecord();
    if (!isInsideNepal(rec.decimalLatitude, rec.decimalLongitude)) {
      showToast(t('Blocked: Coordinates must fall inside Nepal bounding box!', 'रोकियो: निर्देशाङ्क नेपालको सिमाना भित्र हुनुपर्छ!'));
      return;
    }
    if (!speciesInp.value.trim()) {
      showToast(t('Please enter a species name.', 'कृपया प्रजातिको नाम लेख्नुहोस्।'));
      return;
    }
    const current = loadBioBlitzRecords();
    current.unshift(rec);
    saveBioBlitzRecords(current);
    speciesInp.value = '';
    notesInp.value = '';
    updateDraftMeta();
    renderChecklist();
    showToast(t(`Added ${rec.scientificName} to Palika BioBlitz Checklist!`, `${rec.scientificName} BioBlitz सूचीमा थपियो!`));
  });

  panel.querySelector('#bb-export-geojson').addEventListener('click', () => {
    const records = loadBioBlitzRecords();
    if (!records.length) {
      showToast(t('No sightings to export.', 'निर्यात गर्न अवलोकन छैन।'));
      return;
    }
    const fc = {
      type: 'FeatureCollection',
      name: 'prakriti_nepal_palika_bioblitz',
      generatedAt: new Date().toISOString(),
      features: records.map((r) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [r.decimalLongitude, r.decimalLatitude] },
        properties: { ...r },
      })),
    };
    downloadJSON('nepal_palika_bioblitz.geojson', fc);
  });

  panel.querySelector('#bb-export-csv').addEventListener('click', () => {
    downloadCSV('nepal_palika_bioblitz.csv', loadBioBlitzRecords(), [
      'id',
      'eventDateAD',
      'eventDateBS',
      'fiscalYear',
      'province',
      'district',
      'localUnit',
      'unitType',
      'pcode',
      'taxonGroup',
      'scientificName',
      'individualCount',
      'decimalLatitude',
      'decimalLongitude',
      'elevationM',
      'observer',
      'notes',
    ]);
  });

  panel.querySelector('#bb-copy-md').addEventListener('click', () => {
    const records = loadBioBlitzRecords();
    if (!records.length) {
      showToast(t('No sightings to copy.', 'प्रतिलिपि गर्न अवलोकन छैन।'));
      return;
    }
    const md = [
      '| Date (AD / BS) | Taxon | Species | Count | Palika (PCode) | Coordinates | Elev (m) |',
      '|---|---|---|---:|---|---|---:|',
      ...records.map(
        (r) =>
          `| ${r.eventDateAD} / ${r.eventDateBS} BS | ${r.taxonGroup} | ${r.scientificName} | ${r.individualCount} | ${r.localUnit}, ${r.district} (${r.pcode}) | ${r.decimalLatitude}, ${r.decimalLongitude} | ${r.elevationM ?? '—'} |`
      ),
    ].join('\n');
    copyText(md, t('Copied BioBlitz Markdown table!', 'BioBlitz Markdown प्रतिलिपि भयो!'));
  });

  panel.querySelector('#bb-clear-all').addEventListener('click', () => {
    saveBioBlitzRecords([]);
    renderChecklist();
    showToast(t('Cleared local BioBlitz checklist.', 'स्थानीय BioBlitz सूची खाली गरियो।'));
  });

  populateDistricts();
  renderChecklist();
}

/* ============================================================================
 * SUB-TAB 4: TERAI ARC LANDSCAPE CORRIDORS, CENSUSES & HWC COEXISTENCE
 * ============================================================================ */
async function renderCorridorsTab(panel, corrData) {
  const meta = corrData.metadata;
  const parks = corrData.tigerCensus.parks;
  const trend = corrData.tigerCensus.historicalTrend;
  const rhinos = corrData.rhinoCensus.parks;
  const corridors = corrData.corridors;
  const hwc = corrData.hwcMatrix;
  const playbook = corrData.mitigationPlaybook;
  const talSet = new Set(meta.talDistricts || []);
  const activeMonthIdx = new Date().getMonth();

  panel.innerHTML = `
    <div class="callout science">
      <strong>🌿 ${escapeHtml(meta.landscape)} (Launched ${meta.launchedYear} · ~${formatNumber(meta.nepalAreaKm2)} km² in Nepal · ${escapeHtml(meta.recognition)}):</strong>
      ${escapeHtml(
        t(
          'Connects Nepal’s lowland Protected Areas across 14 Terai/Chure districts and transboundary Indian reserves (Dudhwa & Katarniaghat), anchoring one of the world’s most successful big-mammal recoveries (429 Bengal Tigers in 2026; 752 Greater One-Horned Rhinos in 2021).',
          'सन् २००१ मा सुरु भई संयुक्त राष्ट्रसंघको विश्व पुनर्स्थापना फ्ल्यागशिप घोषित तराई भूपरिधि (~२४,७१० वर्ग कि.मी.) ले नेपालका तराई निकुञ्ज र सीमापार भारतीय आरक्ष जोड्दै ४२९ पाटेबाघ (२०२६) र ७५२ एकसिंगे गैंडा (२०२१) संरक्षणमा ऐतिहासिक भूमिका खेलेको छ।'
        )
      )}
    </div>

    <div class="split-60-40">
      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Interactive TAL Corridors & Tiger/Rhino Park Map', 'तराई भूपरिधि जैविक मार्ग र निकुञ्ज नक्सा'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Click any protected area centroid or hover any of the 4 wildlife corridors (Barandabhar, Khata, Basanta, Laljhadi–Mohana).', 'कुनै पनि निकुञ्ज बिन्दुमा क्लिक गर्नुहोस् वा ४ जैविक मार्गमा माउस लैजानुहोस्।'))}</p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="corr-export-csv">⬇ Corridors CSV</button>
            <button type="button" class="btn btn-sm" id="corr-export-json">⬇ JSON</button>
          </div>
        </div>
        <div id="tal-corridors-map"></div>
      </div>

      <div class="card" style="margin-top:0" id="tal-park-inspector"></div>
    </div>

    <div class="grid-2 mt-2">
      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">🐅 ${escapeHtml(t('2026 5th National Bengal Tiger Survey — 429 Tigers', '२०२६ पाँचौं राष्ट्रिय बाघ गणना — ४२९ बाघ'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Official park-by-park distribution across all 5 tiger-bearing National Parks of Nepal.', 'नेपालका ५ वटै बाघ पाइने राष्ट्रिय निकुञ्जको आधिकारिक संख्या।'))}</p>
          </div>
          <span class="badge badge-crimson font-mono">Total: 429</span>
        </div>
        ${renderBarChart({
          items: parks.map((p) => ({
            label: p.name,
            sublabel: p.corridor,
            value: p.tigers2026,
            displayValue: `${formatNumber(p.tigers2026)} (${((p.tigers2026 / 429) * 100).toFixed(1)}%)`,
            color: '#b8323e',
          })),
          maxVal: 160,
        })}
        <div class="mt-2">
          <h3 class="text-sm" style="margin-bottom:0.35rem">${escapeHtml(t('National Tiger Recovery Trend (2009 → 2026)', 'राष्ट्रिय बाघ वृद्धि प्रवृत्ति (२००९ → २०२६)'))}</h3>
          ${renderLineChart({
            labels: trend.map((x) => x.year),
            series: [{ name: 'Bengal Tigers in Nepal', values: trend.map((x) => x.count), color: '#b8323e', fill: true }],
            referenceLines: [{ value: 250, label: 'TX2 Goal (250)', color: '#1b5e43' }],
            height: 205,
            yLabel: 'Tigers',
          })}
        </div>
      </div>

      <div class="card" style="margin-top:0">
        <div class="card-header">
          <div>
            <h2 class="card-title">🦏 ${escapeHtml(t('2021 National Greater One-Horned Rhino Census — 752 Rhinos', '२०२१ राष्ट्रिय एकसिंगे गैंडा गणना — ७५२ गैंडा'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Chitwan NP holds 92.3% (694) of Nepal’s population, making Barandabhar flood-refuge connectivity vital.', 'चितवन निकुञ्जमा नेपालको ९२.३% (६९४) गैंडा छन्।'))}</p>
          </div>
          <span class="badge badge-green font-mono">Total: 752</span>
        </div>
        ${renderBarChart({
          items: rhinos.map((r) => ({
            label: r.name,
            sublabel: `${r.sharePct}% of Nepal`,
            value: r.count,
            displayValue: formatNumber(r.count),
            color: '#1b5e43',
          })),
          maxVal: 720,
        })}

        <h3 class="mt-2 mb-1">${escapeHtml(t('4 Priority TAL Wildlife Corridors', '४ प्रमुख तराई भूपरिधि जैविक मार्ग'))}</h3>
        <div style="display:flex;flex-direction:column;gap:0.6rem">
          ${corridors
            .map(
              (c) => `
              <div style="padding:0.7rem 0.85rem;border:1px solid var(--border);border-left:4px solid ${escapeHtml(c.color)};border-radius:var(--radius-sm);background:var(--surface-elevated)">
                <div class="flex-between">
                  <strong>${escapeHtml(c.name)} <span class="text-xs text-muted" style="font-weight:500">· ${escapeHtml(c.nepali)}</span></strong>
                  <span class="badge badge-muted font-mono">~${formatNumber(c.areaKm2)} km² · ${escapeHtml(c.district)}</span>
                </div>
                <div class="text-xs mt-1"><strong>${escapeHtml(t('Linkage', 'जडान'))}:</strong> ${escapeHtml(c.linkage)}</div>
                <div class="text-xs text-muted mt-1"><strong>${escapeHtml(t('Key Pressures', 'प्रमुख चुनौती'))}:</strong> ${escapeHtml(c.pressures.slice(0, 2).join(' · '))}</div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h2 class="card-title">⚠ ${escapeHtml(t('12-Month Human–Wildlife Conflict (HWC) Seasonal Risk Matrix', '१२-महिने मानव–वन्यजन्तु द्वन्द्व मौसमी जोखिम तालिका'))}</h2>
          <p class="card-subtitle">${escapeHtml(hwc.scaleNote)} ${escapeHtml(t('Current month highlighted. Hover cells for seasonal ecological drivers.', 'चालु महिना हाइलाइट गरिएको छ।'))}</p>
        </div>
        <div class="flex-row text-xs">
          <span class="badge badge-muted">0 Low</span>
          <span class="badge badge-green">1 Moderate</span>
          <span class="badge badge-amber">2 High</span>
          <span class="badge badge-crimson">3 Peak Risk</span>
        </div>
      </div>

      ${renderCalendarHeatmap({
        cols: hwc.months,
        activeColIndex: activeMonthIdx,
        rows: hwc.species.map((sp) => ({
          label: sp.label,
          sub: sp.sub,
          cells: sp.intensities.map((lvl, mi) => ({
            level: lvl,
            text: String(lvl),
            title: `${sp.label} · ${hwc.months[mi]} (${hwc.monthsBs[mi]}): Risk ${lvl}/3 — ${sp.drivers}`,
          })),
        })),
      })}

      <div class="callout warn mt-2">
        <strong>🌕 ${escapeHtml(t(hwc.fullMoonCallout.titleEn, hwc.fullMoonCallout.titleNe))}:</strong>
        ${escapeHtml(t(hwc.fullMoonCallout.bodyEn, hwc.fullMoonCallout.bodyNe))}
      </div>

      <h3 class="mt-2 mb-1">🤝 ${escapeHtml(t('Low-Cost Community Coexistence & HWC Mitigation Playbook', 'कम लागतको सामुदायिक सहअस्तित्व र द्वन्द्व न्यूनीकरण मार्गदर्शिका'))}</h3>
      <div class="grid-3">
        ${playbook
          .map(
            (item) => `
            <article class="card" style="margin-top:0;padding:0.85rem 1rem">
              <div class="flex-between mb-1">
                <span class="badge badge-green">${escapeHtml(item.costLevel)}</span>
              </div>
              <h4 style="margin:0 0 0.2rem">${escapeHtml(t(item.title, item.titleNe))}</h4>
              <div class="flex-row mb-1">
                ${item.targets.map((tg) => `<span class="badge badge-muted">${escapeHtml(tg)}</span>`).join('')}
              </div>
              <p class="text-xs" style="margin:0">${escapeHtml(item.details)}</p>
            </article>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  const parkInspector = panel.querySelector('#tal-park-inspector');
  function renderParkInspector(parkId) {
    ui.selectedParkId = parkId;
    const p = parks.find((x) => x.id === parkId) || parks[0];
    const relatedCorridor = corridors.find(
      (c) => c.districtGeoName.toLowerCase() === p.district.toLowerCase()
    );
    parkInspector.innerHTML = `
      <div class="flex-between">
        <span class="badge badge-crimson">TAL Protected Area</span>
        <span class="badge badge-muted">${escapeHtml(p.district)}</span>
      </div>
      <h2 class="mt-1" style="margin-bottom:0.15rem">${escapeHtml(p.name)}</h2>
      <div class="text-sm" style="color:var(--pine);font-weight:650;margin-bottom:0.75rem">${escapeHtml(p.nepali)}</div>

      <div class="grid-2" style="gap:0.55rem;margin-bottom:0.8rem">
        <div class="card" style="margin:0;padding:0.65rem 0.8rem;background:var(--crimson-soft)">
          <div class="text-xs text-muted">2026 Tiger Survey</div>
          <div style="font-size:1.45rem;font-weight:800;color:var(--crimson)">${formatNumber(p.tigers2026)}</div>
          <div class="text-xs text-muted">${((p.tigers2026 / 429) * 100).toFixed(1)}% of Nepal (429)</div>
        </div>
        <div class="card" style="margin:0;padding:0.65rem 0.8rem;background:var(--pine-soft)">
          <div class="text-xs text-muted">2021 Rhino Census</div>
          <div style="font-size:1.45rem;font-weight:800;color:var(--pine)">${formatNumber(p.rhinos2021)}</div>
          <div class="text-xs text-muted">${p.rhinos2021 ? `${((p.rhinos2021 / 752) * 100).toFixed(1)}% of Nepal (752)` : 'Tiger-priority dry Sal park'}</div>
        </div>
      </div>

      <div class="text-sm mb-1">
        <strong>${escapeHtml(t('Connected Landscape Linkage', 'जडित जैविक मार्ग'))}:</strong> ${escapeHtml(p.corridor)}
      </div>

      ${
        relatedCorridor
          ? `
          <div style="padding:0.75rem;border:1px solid var(--border);border-left:4px solid ${escapeHtml(relatedCorridor.color)};border-radius:var(--radius-sm);background:var(--bg-subtle);margin-top:0.65rem">
            <div style="font-weight:750">${escapeHtml(relatedCorridor.name)} (~${formatNumber(relatedCorridor.areaKm2)} km²)</div>
            <div class="text-xs text-muted mt-1">${escapeHtml(relatedCorridor.linkage)}</div>
            <div class="flex-row mt-1">
              ${relatedCorridor.keySpecies.map((s) => `<span class="badge badge-amber">${escapeHtml(s)}</span>`).join('')}
            </div>
            <ul class="text-xs text-muted" style="margin:0.5rem 0 0;padding-left:1.1rem">
              ${relatedCorridor.pressures.map((pr) => `<li>${escapeHtml(pr)}</li>`).join('')}
            </ul>
          </div>
        `
          : `<p class="text-xs text-muted mt-1">${escapeHtml(t('Forms a continuous transboundary tiger recovery complex with adjacent TAL parks and Chure foothills.', 'नजिकको तराई निकुञ्ज र चुरे पहाडसँग जोडिएको महत्वपूर्ण बाघ संरक्षण क्षेत्र।'))}</p>`
      }

      <div class="chip-row mt-2">
        ${parks
          .map(
            (pk) =>
              `<button type="button" class="chip${pk.id === p.id ? ' active' : ''}" data-pick-park="${escapeHtml(pk.id)}">${escapeHtml(pk.name.replace(' National Park', ''))} (${pk.tigers2026})</button>`
          )
          .join('')}
      </div>
    `;

    parkInspector.querySelectorAll('[data-pick-park]').forEach((btn) => {
      btn.addEventListener('click', () => renderParkInspector(btn.dataset.pickPark));
    });
  }

  const talMapEl = panel.querySelector('#tal-corridors-map');
  await createNepalMap(talMapEl, {
    colorByDistrict: (p) => (talSet.has(p.name) ? 'rgba(184, 111, 9, 0.32)' : 'var(--bg-subtle)'),
    lines: corridors.map((c) => ({
      coords: c.coords,
      label: c.name,
      color: c.color,
      width: 4.2,
      dashed: false,
      tooltipHtml: `<strong>${escapeHtml(c.name)}</strong> (${escapeHtml(c.district)})<br/>~${formatNumber(c.areaKm2)} km²<br/>${escapeHtml(c.linkage)}`,
    })),
    points: parks.map((p) => ({
      lat: p.lat,
      lon: p.lon,
      label: `${p.name.replace(' National Park', '')} (${p.tigers2026})`,
      showLabel: true,
      radius: Math.max(5.5, Math.min(10.5, 4.5 + p.tigers2026 / 26)),
      color: '#b8323e',
      tooltipHtml: `<strong>${escapeHtml(p.name)}</strong><br/>2026 Tigers: <strong>${p.tigers2026}</strong> · 2021 Rhinos: <strong>${p.rhinos2021}</strong><br/><em>${escapeHtml(t('Click to inspect census & corridor details', 'विस्तृत हेर्न क्लिक गर्नुहोस्'))}</em>`,
      onClick: () => renderParkInspector(p.id),
    })),
    legend: [
      { color: '#b8323e', label: t('Tiger Park Centroid (scaled by 2026 count)', 'बाघ निकुञ्ज (२०२६ संख्या अनुसार)') },
      { color: '#1b5e43', label: t('4 Priority TAL Wildlife Corridors', '४ प्रमुख जैविक मार्ग') },
      { color: 'rgba(184, 111, 9, 0.35)', label: t('Terai Arc Landscape Districts (~24,710 km²)', 'तराई भूपरिधि जिल्लाहरू') },
    ],
  });

  renderParkInspector(ui.selectedParkId);

  panel.querySelector('#corr-export-csv').addEventListener('click', () => {
    downloadCSV('nepal_tal_corridors.csv', corridors, [
      'id',
      'name',
      'nepali',
      'district',
      'province',
      'areaKm2',
      'coreKm2',
      'linkage',
      'keySpecies',
      'pressures',
    ]);
  });
  panel.querySelector('#corr-export-json').addEventListener('click', () => {
    downloadJSON('nepal_tal_wildlife_corridors.json', corrData);
  });
}

/* ============================================================================
 * MAIN HUB ENTRYPOINT
 * ============================================================================ */
export async function renderBiodiversityHub(container, ctx) {
  stopBirdAudio();
  const activeTab = VALID_SUBTABS.includes(ctx.subTab) ? ctx.subTab : 'butterflies';

  const [bfData, birdData, corrData] = await Promise.all([
    loadJson('./data/biodiversity/butterflies.json'),
    loadJson('./data/biodiversity/birds_ibas.json'),
    loadJson('./data/biodiversity/wildlife_corridors.json'),
  ]);

  const tabs = [
    { id: 'butterflies', icon: '🦋', en: 'Butterflies & Host Plants', ne: 'पुतली र पोषक बिरुवा' },
    { id: 'birds', icon: '🦅', en: 'Birds, 9 IBAs & Calls', ne: 'चरा, ९ IBA र ध्वनि' },
    { id: 'bioblitz', icon: '📋', en: 'Palika BioBlitz Builder', ne: 'पालिका BioBlitz पञ्जिका' },
    { id: 'corridors', icon: '🐅', en: 'TAL Corridors & HWC', ne: 'जैविक मार्ग र सहअस्तित्व' },
  ];

  container.innerHTML = `
    <section class="hero-banner">
      <div class="hero-eyebrow">🦋 ${escapeHtml(t('Biodiversity Pillar · 60 m – 5,300+ m Living Observatory', 'जैविक विविधता स्तम्भ · ६० मि. – ५,३००+ मि.'))}</div>
      <h1>${escapeHtml(t('Butterflies, Birds, Citizen BioBlitz & Wildlife Corridors of Nepal', 'नेपालका पुतली, चरा, नागरिक BioBlitz र वन्यजन्तु जैविक मार्ग'))}</h1>
      <p>${escapeHtml(
        t(
          'Integrating verified national checklists (695+ butterflies, 892 official birds, 42 IBAs, 10 Ramsar wetlands, 429 tigers [2026], 752 rhinos [2021]) with live GBIF/iNaturalist APIs, vertical migration acoustics, and a 753-Palika BioBlitz register.',
          'नेपालको प्रमाणित जैविक विविधता सूची (६९५+ पुतली, ८९२ चरा, ४२ IBA, १० रामसार क्षेत्र, ४२९ बाघ [२०२६], ७५२ गैंडा [२०२१]), प्रत्यक्ष GBIF/iNaturalist डाटा, र ७५३ पालिकाको BioBlitz पञ्जिका एकै स्थानमा।'
        )
      )}</p>
    </section>

    <div class="kpi-grid" aria-label="Nepal Biodiversity National KPIs">
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('Butterflies', 'पुतली प्रजाति'))}</div>
        <div class="kpi-value">${escapeHtml(bfData.metadata.speciesCountDisplay)}</div>
        <div class="kpi-note">${escapeHtml(t('692 (2022) + 2023–25 records', '६९२ (२०२२) + नयाँ अभिलेख'))}</div>
      </div>
      <div class="kpi-card teal">
        <div class="kpi-label">${escapeHtml(t('Official Birds', 'आधिकारिक चरा'))}</div>
        <div class="kpi-value">${formatNumber(birdData.metadata.officialSpeciesCount)}</div>
        <div class="kpi-note">${escapeHtml(t('BCN/DNPWC · 886–899+ working', 'BCN/DNPWC · ९ अनुसूची १ संरक्षित'))}</div>
      </div>
      <div class="kpi-card indigo">
        <div class="kpi-label">${escapeHtml(t('Important Bird Areas', 'महत्वपूर्ण पक्षी क्षेत्र'))}</div>
        <div class="kpi-value">${formatNumber(birdData.metadata.ibaCount)}</div>
        <div class="kpi-note">${escapeHtml(t('9 Priority IBAs mapped', '९ प्रमुख IBA नक्सामा'))}</div>
      </div>
      <div class="kpi-card teal">
        <div class="kpi-label">${escapeHtml(t('Ramsar Wetlands', 'रामसार सिमसार'))}</div>
        <div class="kpi-value">${formatNumber(birdData.metadata.ramsarCount)}</div>
        <div class="kpi-note">${escapeHtml(t('Koshi Tappu #1 (1987)', 'कोशी टप्पु पहिलो (१९८७)'))}</div>
      </div>
      <div class="kpi-card crimson">
        <div class="kpi-label">${escapeHtml(t('Bengal Tigers (2026)', 'पाटेबाघ (२०२६)'))}</div>
        <div class="kpi-value">${formatNumber(corrData.metadata.tigerTotal2026)}</div>
        <div class="kpi-note">${escapeHtml(t('5th National Survey (+255% vs 2009)', 'पाँचौं राष्ट्रिय गणना'))}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">${escapeHtml(t('Greater One-Horned Rhinos', 'एकसिंगे गैंडा (२०२१)'))}</div>
        <div class="kpi-value">${formatNumber(corrData.metadata.rhinoTotal2021)}</div>
        <div class="kpi-note">${escapeHtml(t('2021 Census · Chitwan 694', '२०२१ गणना · चितवन ६९४'))}</div>
      </div>
    </div>

    ${getLensCalloutHtml()}

    <nav class="subnav" aria-label="Biodiversity sub-modules">
      ${tabs
        .map(
          (tab) => `
          <button type="button" class="subnav-btn${activeTab === tab.id ? ' active' : ''}" data-subtab="${tab.id}">
            <span aria-hidden="true">${tab.icon}</span> ${escapeHtml(t(tab.en, tab.ne))}
          </button>
        `
        )
        .join('')}
    </nav>

    <div id="biodiversity-panel"></div>
  `;

  container.querySelectorAll('.subnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopBirdAudio();
      ctx.navigate('biodiversity', btn.dataset.subtab);
    });
  });

  const panel = container.querySelector('#biodiversity-panel');

  if (activeTab === 'butterflies') {
    renderButterfliesTab(panel, bfData, ctx);
  } else if (activeTab === 'birds') {
    await renderBirdsTab(panel, birdData);
  } else if (activeTab === 'bioblitz') {
    await renderBioBlitzTab(panel, bfData, birdData);
  } else if (activeTab === 'corridors') {
    await renderCorridorsTab(panel, corrData);
  }
}
