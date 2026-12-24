/**
 * Prakriti Nepal · Cross-Disciplinary Observatory Hub
 *
 * 6 Interactive Open-Science Modules (selected via ctx.subTab):
 *  1. phenology   — Ritu Watch 12-BS-month phenology calendar & +1.5 °C shift comparator
 *  2. invasives   — Banmara Watch (1825–1967 timeline, elevation range, Chitwan 44% spotlight, playbooks)
 *  3. pollinators — Interactive Bipartite Pollinator <-> Crop Network + Devkota 2024 & Timberlake 2026 Nature + Safe-Spray
 *  4. springsheds — ICIMOD/NWCF drivers, Kavre 5,700 springs, 6-Step Revival Stepper, Pilot Map & Pokhari Calculator
 *  5. rosetta     — 7-Language Nepal Ethnobiology Rosetta Stone (fuzzy search, GBIF/Wikidata, CSV/JSON export)
 *  6. soundscapes — Nepal Open Soundscape Map + Offline Web Audio API Synthesizer + Live Spectrum Bars + Xeno-canto links
 */

import {
  loadJson,
  t,
  escapeHtml,
  formatNumber,
  downloadJSON,
  downloadCSV,
  generateGitHubIssueUrl,
  BS_MONTHS,
  PROVINCE_COLORS,
  showToast,
} from '../core/nepalCore.js';
import { createNepalMap } from '../core/mapEngine.js';
import {
  renderCalendarHeatmap,
  renderElevationRangeChart,
  renderBipartiteNetwork,
  renderBarChart,
} from '../core/charts.js';

const SUBTABS = [
  { id: 'phenology', icon: '🌸', en: 'Ritu Watch (Phenology)', ne: 'ऋतु वाच (जैविक चक्र)' },
  { id: 'invasives', icon: '🌿', en: 'Banmara Watch (IAPS)', ne: 'बनमारा वाच (मिचाहा वनस्पति)' },
  { id: 'pollinators', icon: '🐝', en: 'Pollinators & Crops', ne: 'परागसेचक र कृषि' },
  { id: 'springsheds', icon: '💧', en: 'Springsheds & Pokhari', ne: 'मूल संरक्षण र पोखरी' },
  { id: 'rosetta', icon: '🗣️', en: '7-Lang Rosetta Stone', ne: '७-भाषा शब्दकोश' },
  { id: 'soundscapes', icon: '🔊', en: 'Open Soundscape Map', ne: 'नेपाल साउन्डस्केप' },
];

/* ---------- Offline Web Audio API Soundscape Engine ---------- */

let activeAudio = null;

function stopActiveAudio() {
  if (!activeAudio) return;
  try {
    if (activeAudio.rafId) cancelAnimationFrame(activeAudio.rafId);
    activeAudio.timers.forEach((id) => clearInterval(id));
    activeAudio.nodes.forEach((n) => {
      try {
        if (typeof n.stop === 'function') n.stop();
        if (typeof n.disconnect === 'function') n.disconnect();
      } catch {
        /* already stopped */
      }
    });
    if (activeAudio.ctx && activeAudio.ctx.state !== 'closed') {
      activeAudio.ctx.close().catch(() => {});
    }
  } finally {
    activeAudio = null;
  }
}

function createNoiseBuffer(audioCtx, seconds = 2.5) {
  const sr = audioCtx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buffer = audioCtx.createBuffer(1, len, sr);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    // Softly pink-weighted noise for natural outdoor acoustics
    last = (last + 0.08 * white) / 1.08;
    data[i] = white * 0.45 + last * 1.6;
  }
  return buffer;
}

function startSoundscapePreview(mode, onBarLevels) {
  stopActiveAudio();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    showToast(t('Web Audio API unavailable in this browser', 'यो ब्राउजरमा Web Audio उपलब्ध छैन'));
    return false;
  }

  const audioCtx = new AudioCtx();
  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0.001, audioCtx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.22, audioCtx.currentTime + 0.25);

  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 64;
  master.connect(analyser);
  analyser.connect(audioCtx.destination);

  const nodes = [master, analyser];
  const timers = [];

  const addNoiseBed = (filterType, freq, Q, gainVal) => {
    const src = audioCtx.createBufferSource();
    src.buffer = createNoiseBuffer(audioCtx, 3);
    src.loop = true;
    const flt = audioCtx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.value = freq;
    flt.Q.value = Q;
    const g = audioCtx.createGain();
    g.gain.value = gainVal;
    src.connect(flt);
    flt.connect(g);
    g.connect(master);
    src.start();
    nodes.push(src, flt, g);
    return { src, flt, g };
  };

  if (mode === 'cuckoo') {
    // Soft forest canopy breeze + iconic 4-note Indian Cuckoo ("Ka-phal Pak-yo") cadence
    addNoiseBed('bandpass', 650, 0.8, 0.14);
    const playCall = () => {
      if (audioCtx.state === 'closed') return;
      const now = audioCtx.currentTime;
      const notes = [
        { t: 0.0, f1: 1320, f2: 1290, d: 0.22 },
        { t: 0.28, f1: 1180, f2: 1150, d: 0.22 },
        { t: 0.56, f1: 1050, f2: 1020, d: 0.20 },
        { t: 0.82, f1: 930, f2: 880, d: 0.34 },
      ];
      notes.forEach((n) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.f1, now + n.t);
        osc.frequency.linearRampToValueAtTime(n.f2, now + n.t + n.d);
        g.gain.setValueAtTime(0.001, now + n.t);
        g.gain.linearRampToValueAtTime(0.32, now + n.t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
        osc.connect(g);
        g.connect(master);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.d + 0.02);
      });
    };
    playCall();
    timers.push(setInterval(playCall, 2400));
  } else if (mode === 'monsoon') {
    // Lumle dense monsoon downpour + low distant thunder swells
    addNoiseBed('lowpass', 2400, 0.6, 0.52);
    addNoiseBed('bandpass', 4800, 0.9, 0.18);
    const rumble = () => {
      if (audioCtx.state === 'closed') return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(68, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 1.4);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 1.6);
    };
    rumble();
    timers.push(setInterval(rumble, 3600));
  } else if (mode === 'chorus') {
    // Chitwan wetland frog croaks + nocturnal cricket chirps
    addNoiseBed('bandpass', 900, 0.7, 0.15);
    const croak = () => {
      if (audioCtx.state === 'closed') return;
      const now = audioCtx.currentTime;
      [0, 0.22].forEach((offset, i) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sawtooth';
        const flt = audioCtx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.value = 340 + i * 70;
        flt.Q.value = 4;
        osc.frequency.setValueAtTime(145 + i * 22, now + offset);
        osc.frequency.linearRampToValueAtTime(215 + i * 18, now + offset + 0.13);
        g.gain.setValueAtTime(0.001, now + offset);
        g.gain.linearRampToValueAtTime(0.28, now + offset + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
        osc.connect(flt);
        flt.connect(g);
        g.connect(master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      });
      // Cricket burst
      const cOsc = audioCtx.createOscillator();
      const cG = audioCtx.createGain();
      cOsc.type = 'sine';
      cOsc.frequency.value = 3650;
      cG.gain.setValueAtTime(0.001, now + 0.5);
      cG.gain.linearRampToValueAtTime(0.08, now + 0.54);
      cG.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      cOsc.connect(cG);
      cG.connect(master);
      cOsc.start(now + 0.5);
      cOsc.stop(now + 0.74);
    };
    croak();
    timers.push(setInterval(croak, 1250));
  } else if (mode === 'wind') {
    // Jomsom Kali Gandaki sweeping canyon gusts
    const bed = addNoiseBed('bandpass', 420, 3.2, 0.58);
    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.frequency.value = 0.24;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(bed.flt.frequency);
    lfo.start();
    nodes.push(lfo, lfoGain);
  } else if (mode === 'cicada') {
    // Ilam mid-hill cicada high-frequency stridulation
    const bed = addNoiseBed('bandpass', 4400, 5.5, 0.36);
    const osc = audioCtx.createOscillator();
    const mod = audioCtx.createOscillator();
    const modGain = audioCtx.createGain();
    const outG = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 4150;
    outG.gain.value = 0.07;
    mod.frequency.value = 17;
    modGain.gain.value = 0.05;
    mod.connect(modGain);
    modGain.connect(outG.gain);
    modGain.connect(bed.g.gain);
    osc.connect(outG);
    outG.connect(master);
    osc.start();
    mod.start();
    nodes.push(osc, mod, modGain, outG);
  } else if (mode === 'stream') {
    // Langtang Yala glacial meltwater over cobbles
    const low = addNoiseBed('bandpass', 620, 1.3, 0.44);
    const hi = addNoiseBed('bandpass', 2350, 2.2, 0.24);
    const lfo = audioCtx.createOscillator();
    const lfoG = audioCtx.createGain();
    lfo.frequency.value = 0.9;
    lfoG.gain.value = 380;
    lfo.connect(lfoG);
    lfoG.connect(hi.flt.frequency);
    lfo.start();
    nodes.push(lfo, lfoG, low.g);
  } else if (mode === 'buzz') {
    // Jumla Apis cerana & Bombus foraging wingbeat chorus
    const freqs = [208, 224, 246];
    freqs.forEach((f, idx) => {
      const osc = audioCtx.createOscillator();
      const flt = audioCtx.createBiquadFilter();
      const g = audioCtx.createGain();
      const lfo = audioCtx.createOscillator();
      const lfoG = audioCtx.createGain();
      osc.type = idx === 1 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      flt.type = 'lowpass';
      flt.frequency.value = 680;
      g.gain.value = 0.14;
      lfo.frequency.value = 0.45 + idx * 0.22;
      lfoG.gain.value = 0.05;
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      osc.connect(flt);
      flt.connect(g);
      g.connect(master);
      osc.start();
      lfo.start();
      nodes.push(osc, flt, g, lfo, lfoG);
    });
  } else {
    // dusk: Koshi Tappu wetland ripples + periodic waterbird roost calls
    addNoiseBed('lowpass', 720, 0.9, 0.26);
    const call = () => {
      if (audioCtx.state === 'closed') return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.28);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.2, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + 0.36);
    };
    call();
    timers.push(setInterval(call, 1900));
  }

  const bins = new Uint8Array(analyser.frequencyBinCount);
  const loop = () => {
    if (!activeAudio) return;
    analyser.getByteFrequencyData(bins);
    if (typeof onBarLevels === 'function') onBarLevels(bins);
    activeAudio.rafId = requestAnimationFrame(loop);
  };

  activeAudio = { ctx: audioCtx, nodes, timers, rafId: null, mode };
  activeAudio.rafId = requestAnimationFrame(loop);
  return true;
}

/* ---------- Sub-Tab 1: Ritu Watch (Phenology) ---------- */

async function renderPhenologyTab(host, ctx) {
  const data = await loadJson('./data/observatory/phenology.json');
  let mode = 'baseline'; // 'baseline' | 'shifted'

  const renderInner = () => {
    const cols = BS_MONTHS.map((m) => (ctx?.state?.lang === 'ne' ? m.ne : m.en.slice(0, 3)));
    const activeColIndex = Math.max(0, Math.min(11, (ctx?.bsToday?.month || 1) - 1));

    const rows = data.markers.map((mk) => {
      const mapObj = mode === 'baseline' ? mk.historicMonths : mk.shiftedMonths;
      const cells = BS_MONTHS.map((m) => mapObj[String(m.idx)] || 0);
      return {
        label: t(`${mk.commonEn} (${mk.species})`, `${mk.commonNe}`),
        sub: `${mk.elevMin}–${mk.elevMax} m · ${mk.category}`,
        cells,
      };
    });

    const issueUrl = generateGitHubIssueUrl('phenology-observation.yml', '[Ritu Watch] Phenology Observation: ', {
      indicator_type: 'Rhododendron arboreum (Lali Gurans / लालीगुराँस) Flowering',
      bs_date: ctx?.bsToday?.isoBs ? `${ctx.bsToday.isoBs} BS` : '',
    });

    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🌸 ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
            <p class="card-subtitle">${escapeHtml(t(data.meta.warmingSignal, data.meta.warmingSignalNe))}</p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="btn-pheno-json">⬇ JSON</button>
            <button type="button" class="btn btn-sm" id="btn-pheno-csv">⬇ CSV</button>
            <a class="btn btn-sm btn-primary" href="${escapeHtml(issueUrl)}" target="_blank" rel="noopener">
              ＋ ${escapeHtml(t('Submit Phenology Observation', 'ऋतु अवलोकन दर्ता'))}
            </a>
          </div>
        </div>

        <div class="callout science">
          <strong>${escapeHtml(t('Peer-Reviewed Evidence:', 'वैज्ञानिक आधार:'))}</strong>
          ${data.meta.citations
            .map(
              (c) =>
                `${escapeHtml(c.authors)} (${c.year}, <em>${escapeHtml(c.journal)}</em>, DOI <a href="https://doi.org/${encodeURIComponent(c.doi)}" target="_blank" rel="noopener">${escapeHtml(c.doi)}</a>): ${escapeHtml(c.finding)}`
            )
            .join(' · ')}
        </div>

        <div class="flex-between mb-2 mt-2">
          <div class="chip-row">
            <button type="button" class="chip${mode === 'baseline' ? ' active' : ''}" data-pheno-mode="baseline">
              📅 ${escapeHtml(t('Historical Baseline Calendar', 'ऐतिहासिक आधारभूत पात्रो'))}
            </button>
            <button type="button" class="chip${mode === 'shifted' ? ' active' : ''}" data-pheno-mode="shifted">
              🌡 ${escapeHtml(t('Scenario: 15–30 days earlier', 'परिदृश्य: १५–३० दिन अगाडि'))}
            </button>
          </div>
          <div class="flex-row text-xs text-muted">
            <span class="badge badge-crimson">Bloom / Peak</span>
            <span class="badge badge-amber">Fruit / Harvest</span>
            <span class="badge badge-indigo">Shifted Early / Lag</span>
            <span class="badge badge-green">${escapeHtml(t('Highlighted column = Current BS Month', 'हरियो स्तम्भ = हालको विक्रम संवत् महिना'))}</span>
          </div>
        </div>

        ${mode === 'shifted' ? `<div class="callout warn">${escapeHtml(t(data.meta.scenarioNote, data.meta.scenarioNoteNe))}</div>` : ''}
        ${renderCalendarHeatmap({ rows, cols, activeColIndex })}
      </div>

      <div class="grid-2 mt-2">
        ${data.markers
          .map(
            (mk) => `
            <div class="card">
              <div class="flex-between mb-1">
                <span class="badge badge-green">${escapeHtml(mk.category)}</span>
                <span class="font-mono text-xs text-muted">${formatNumber(mk.elevMin)}–${formatNumber(mk.elevMax)} m</span>
              </div>
              <h3>${escapeHtml(t(mk.commonEn, mk.commonNe))} <span class="text-sm text-muted" style="font-style:italic;font-weight:500">${escapeHtml(mk.species)}</span></h3>
              <div class="text-xs mt-1"><strong>${escapeHtml(t('Historic Window:', 'ऐतिहासिक समय:'))}</strong> <span class="text-muted">${escapeHtml(mk.historicWindow)}</span></div>
              <div class="text-xs mt-1"><strong>${escapeHtml(t('Scenario:', 'परिदृश्य:'))}</strong> <span style="color:var(--crimson);font-weight:600">${escapeHtml(mk.shiftedWindow)}</span></div>
              <p class="text-xs text-muted mt-1">${escapeHtml(t(mk.ecologicalRisk, mk.ecologicalRiskNe))}</p>
            </div>
          `
          )
          .join('')}
      </div>
    `;

    host.querySelectorAll('[data-pheno-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.phenoMode;
        renderInner();
      });
    });

    host.querySelector('#btn-pheno-json').addEventListener('click', () => downloadJSON('nepal_ritu_watch_phenology.json', data));
    host.querySelector('#btn-pheno-csv').addEventListener('click', () => {
      downloadCSV(
        'nepal_ritu_watch_phenology.csv',
        data.markers.map((m) => ({
          id: m.id,
          species: m.species,
          commonEn: m.commonEn,
          commonNe: m.commonNe,
          category: m.category,
          elevMinM: m.elevMin,
          elevMaxM: m.elevMax,
          historicWindow: m.historicWindow,
          shiftedWindow: m.shiftedWindow,
          ecologicalRisk: m.ecologicalRisk,
        }))
      );
    });
  };

  renderInner();
}

/* ---------- Sub-Tab 2: Banmara Watch (Invasives) ---------- */

async function renderInvasivesTab(host) {
  const data = await loadJson('./data/observatory/invasives.json');
  let shiftMeters = 0;

  const chronological = [...data.species].sort((a, b) => a.firstRecordYear - b.firstRecordYear);

  const renderInner = () => {
    const rangeItems = data.species.map((s) => ({
      label: `${s.scientific.split(' ')[0]} ${s.scientific.split(' ')[1]}`,
      elevMin: s.elevMin,
      elevMax: s.elevMax,
      color: s.color,
    }));

    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🌿 ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
            <p class="card-subtitle">${escapeHtml(t(data.meta.nationalInventorySummary, data.meta.nationalInventorySummaryNe))}</p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="btn-iaps-json">⬇ JSON</button>
            <button type="button" class="btn btn-sm" id="btn-iaps-csv">⬇ CSV</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card coral">
            <div class="kpi-label">${escapeHtml(t('National IAPS Growth', 'राष्ट्रिय मिचाहा सूची'))}</div>
            <div class="kpi-value">26 → 29</div>
            <div class="kpi-note">${escapeHtml(t('Out of ~180 naturalized alien plants', '~१८० बाह्य वनस्पतिमध्ये'))}</div>
          </div>
          <div class="kpi-card crimson">
            <div class="kpi-label">${escapeHtml(t('Chitwan Mikania Spotlight', 'चितवन लहरे बनमारा'))}</div>
            <div class="kpi-value">~44%</div>
            <div class="kpi-note">${escapeHtml(t('Core Rhino habitat infested', 'गैंडाको मुख्य वासस्थान प्रभावित'))}</div>
          </div>
          <div class="kpi-card indigo">
            <div class="kpi-label">${escapeHtml(t('Highest Invasive Reach', 'अधिकतम उचाइ विस्तार'))}</div>
            <div class="kpi-value">2,600 m</div>
            <div class="kpi-note">${escapeHtml(t('Ageratina adenophora (Kalo Banmara)', 'कालो बनमारा (बढ्दो क्रममा)'))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('Lead Research Curators', 'मुख्य अनुसन्धानकर्ता'))}</div>
            <div class="kpi-value" style="font-size:1rem">TU · NAST · ICIMOD</div>
            <div class="kpi-note">Dr. Bharat Babu Shrestha (CDB-TU)</div>
          </div>
        </div>

        <div class="callout danger">
          <strong>🦏 ${escapeHtml(t('Chitwan National Park Spotlight (~44% Core Rhino Habitat):', 'चितवन राष्ट्रिय निकुञ्ज विशेष (~४४% गैंडा वासस्थान प्रभावित):'))}</strong>
          ${escapeHtml(data.meta.chitwanSpotlight.summary)}
        </div>

        <h3 class="mt-2 mb-1">⏳ ${escapeHtml(t('1825–1967 Historical Arrival Timeline in Nepal', '१८२५–१९६७ नेपालमा मिचाहा वनस्पति प्रवेश समयरेखा'))}</h3>
        <div class="grid-3">
          ${chronological
            .map(
              (sp) => `
              <div class="card" style="padding:0.75rem;border-left:4px solid ${sp.color}">
                <div class="flex-between">
                  <span class="font-mono" style="font-weight:800;font-size:1.05rem;color:${sp.color}">${sp.firstRecordYear}</span>
                  <span class="badge badge-muted">${sp.elevMin}–${sp.elevMax} m</span>
                </div>
                <div class="text-sm mt-1"><strong><em>${escapeHtml(sp.scientific)}</em></strong></div>
                <div class="text-xs text-muted">${escapeHtml(sp.nepali)} · ${escapeHtml(sp.firstLocation)}</div>
              </div>
            `
            )
            .join('')}
        </div>

        <div class="flex-between mt-2 mb-1">
          <h3>⛰ ${escapeHtml(t('Altitudinal Distribution Across Nepal (75 m – 2,600 m+)', 'नेपालमा उचाइगत फैलावट (७५ मि – २,६०० मि+)'))}</h3>
          <div class="chip-row">
            <button type="button" class="chip${shiftMeters === 0 ? ' active' : ''}" data-iaps-shift="0">${escapeHtml(t('Current Baseline', 'वर्तमान उचाइ'))}</button>
            <button type="button" class="chip${shiftMeters === 250 ? ' active' : ''}" data-iaps-shift="250">${escapeHtml(t('+1.5 °C Upslope Creep (+250 m)', '+१.५ °से माथि फैलावट (+२५० मि)'))}</button>
          </div>
        </div>
        ${renderElevationRangeChart({ items: rangeItems, minElev: 0, maxElev: 3500, shiftMeters })}
      </div>

      <h3 class="mt-2 mb-1">🛠 ${escapeHtml(t('Community Management & Biocontrol Playbooks (Top 6 IAPS)', 'सामुदायिक नियन्त्रण र जैविक व्यवस्थापन पुस्तिका (मुख्य ६ प्रजाति)'))}</h3>
      <div class="grid-2">
        ${data.species
          .map(
            (sp) => `
            <div class="card" style="border-top:3px solid ${sp.color}">
              <div class="flex-between mb-1">
                <span class="badge badge-coral">${escapeHtml(sp.severity)}</span>
                <span class="font-mono text-xs text-muted">First: ${sp.firstRecordYear} · ${sp.elevMin}–${sp.elevMax} m</span>
              </div>
              <h3><em>${escapeHtml(sp.scientific)}</em> — ${escapeHtml(sp.nepali)}</h3>
              <div class="text-xs text-muted mb-1"><strong>${escapeHtml(t('Habitats:', 'वासस्थान:'))}</strong> ${escapeHtml(sp.habitats)}</div>
              <p class="text-xs" style="color:var(--ink)"><strong>${escapeHtml(t('Ecological Impact:', 'पारिस्थितिक असर:'))}</strong> ${escapeHtml(t(sp.ecologicalImpact, sp.ecologicalImpactNe))}</p>
              <div class="callout science" style="margin:0.5rem 0 0;padding:0.65rem 0.8rem">
                <strong>${escapeHtml(t('Management Playbook:', 'नियन्त्रण विधि:'))}</strong> ${escapeHtml(sp.managementPlaybook)}
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    `;

    host.querySelectorAll('[data-iaps-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shiftMeters = Number(btn.dataset.iapsShift);
        renderInner();
      });
    });

    host.querySelector('#btn-iaps-json').addEventListener('click', () => downloadJSON('nepal_invasives_banmara.json', data));
    host.querySelector('#btn-iaps-csv').addEventListener('click', () => {
      downloadCSV(
        'nepal_invasives_banmara.csv',
        data.species.map((s) => ({
          scientific: s.scientific,
          commonEn: s.commonEn,
          nepali: s.nepali,
          firstRecordYear: s.firstRecordYear,
          firstLocation: s.firstLocation,
          elevMinM: s.elevMin,
          elevMaxM: s.elevMax,
          habitats: s.habitats,
          ecologicalImpact: s.ecologicalImpact,
          managementPlaybook: s.managementPlaybook,
        }))
      );
    });
  };

  renderInner();
}

/* ---------- Sub-Tab 3: Pollinators & Mountain Crops ---------- */

async function renderPollinatorsTab(host) {
  const data = await loadJson('./data/observatory/pollinators.json');
  let highlightId = 'bombus';

  const renderInner = () => {
    const leftNodes = data.guilds.map((g) => ({
      id: g.id,
      label: t(g.label, g.labelNe),
      sub: g.sub,
    }));
    const rightNodes = data.crops.map((c) => ({
      id: c.id,
      label: t(c.label, c.labelNe),
      sub: c.sub,
    }));

    const selectedGuild = data.guilds.find((g) => g.id === highlightId);
    const selectedCrop = data.crops.find((c) => c.id === highlightId);
    const activeLinks = highlightId
      ? data.links.filter((lk) => lk.from === highlightId || lk.to === highlightId)
      : data.links;

    host.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🐝 ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
            <p class="card-subtitle">${escapeHtml(t('Interactive Pollinator ↔ Mountain Crop network backed by Scientific Reports (2024), Nature (2026) & ICIMOD.', 'नेपालका परागसेचक र पर्वतीय बालीको अन्तरसम्बन्ध सञ्जाल तथा आर्थिक–पोषण मूल्याङ्कन।'))}</p>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="btn-poll-json">⬇ JSON</button>
            <button type="button" class="btn btn-sm" id="btn-poll-csv">⬇ CSV</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card amber">
            <div class="kpi-label">${escapeHtml(t('National Pollination Value', 'राष्ट्रिय परागसेचन मूल्य'))}</div>
            <div class="kpi-value">US $477M/yr</div>
            <div class="kpi-note">${escapeHtml(t('9% of farm revenue · Devkota et al. (2024)', 'कृषि आम्दानीको ९% · Devkota et al. (2024)'))}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">${escapeHtml(t('Micronutrient Share', 'सूक्ष्म पोषक योगदान'))}</div>
            <div class="kpi-value">40% Vit-A · 14% Vit-C</div>
            <div class="kpi-note">${escapeHtml(t('Plant-based national supply', 'राष्ट्रिय वनस्पतिजन्य आपूर्ति'))}</div>
          </div>
          <div class="kpi-card crimson">
            <div class="kpi-label">${escapeHtml(t('Jumla Smallholder Income', 'जुम्ला कृषक आम्दानी'))}</div>
            <div class="kpi-value">44%</div>
            <div class="kpi-note">Timberlake et al. (2026, Nature)</div>
          </div>
          <div class="kpi-card teal">
            <div class="kpi-label">${escapeHtml(t('Karnali Crop Dependence', 'कर्णाली बाली निर्भरता'))}</div>
            <div class="kpi-value">Up to 70%</div>
            <div class="kpi-note">&gt;20% Vit-A, Folate &amp; Vit-E in Jumla</div>
          </div>
        </div>

        <div class="callout science">
          <strong>📚 ${escapeHtml(t('Landmark Citations:', 'प्रमुख वैज्ञानिक सन्दर्भहरू:'))}</strong>
          <ul style="margin:0.35rem 0 0;padding-left:1.15rem">
            ${data.meta.citations
              .map(
                (c) =>
                  `<li><strong>${escapeHtml(c.authors)} (${c.year}, <em>${escapeHtml(c.journal)}</em>)</strong> — DOI: <a href="https://doi.org/${encodeURIComponent(c.doi)}" target="_blank" rel="noopener">${escapeHtml(c.doi)}</a>: ${escapeHtml(c.highlight)}</li>`
              )
              .join('')}
          </ul>
        </div>

        <div class="flex-between mt-2 mb-1">
          <h3>🕸 ${escapeHtml(t('Click Any Pollinator Guild or Crop to Inspect Yield & Income Links', 'परागसेचक वा बालीमा क्लिक गरी उत्पादन र आम्दानी सम्बन्ध हेर्नुहोस्'))}</h3>
          <button type="button" class="btn btn-sm" id="btn-reset-bipartite">${escapeHtml(t('Show All Links', 'सबै सम्बन्ध देखाउनुहोस्'))}</button>
        </div>

        <div class="split-60-40">
          <div id="bipartite-canvas">
            ${renderBipartiteNetwork({ leftNodes, rightNodes, links: data.links, highlightId })}
            <div class="flex-row text-xs text-muted mt-1">
              <span class="legend-item"><span class="legend-swatch" style="background:var(--pine)"></span>${escapeHtml(t('Primary Pollinator Link', 'मुख्य परागसेचक'))}</span>
              <span class="legend-item"><span class="legend-swatch" style="background:var(--amber)"></span>${escapeHtml(t('Secondary / Supplemental Link', 'सहायक परागसेचक'))}</span>
            </div>
          </div>
          <div class="card" style="background:var(--surface-elevated)">
            ${
              selectedGuild
                ? `
                  <span class="badge badge-green mb-1">${escapeHtml(t('Selected Pollinator Guild', 'छानिएको परागसेचक समूह'))}</span>
                  <h3>${escapeHtml(t(selectedGuild.label, selectedGuild.labelNe))}</h3>
                  <div class="text-xs font-mono text-muted mb-1">${escapeHtml(selectedGuild.sub)}</div>
                  <p class="text-xs">${escapeHtml(selectedGuild.notes)}</p>
                `
                : selectedCrop
                ? `
                  <span class="badge badge-amber mb-1">${escapeHtml(t('Selected Nepal Crop', 'छानिएको नेपाली बाली'))}</span>
                  <h3>${escapeHtml(t(selectedCrop.label, selectedCrop.labelNe))}</h3>
                  <div class="text-xs text-muted mb-1"><strong>${escapeHtml(t('Dependence:', 'निर्भरता:'))}</strong> ${escapeHtml(selectedCrop.dependence)}</div>
                  <p class="text-xs">${escapeHtml(selectedCrop.economicNote)}</p>
                `
                : `
                  <span class="badge badge-teal mb-1">${escapeHtml(t('Full Network Overview', 'पूर्ण सञ्जाल सारांश'))}</span>
                  <h3>${escapeHtml(t('17 Verified Guild ↔ Crop Links', '१७ प्रमाणित परागसेचन सम्बन्ध'))}</h3>
                  <p class="text-xs text-muted">${escapeHtml(t('Click any box on the left (pollinators) or right (crops) to highlight specific yield boosts and economic dependencies.', 'बायाँ परागसेचक वा दायाँ बालीमा क्लिक गरी विस्तृत उत्पादन प्रभाव हेर्नुहोस्।'))}</p>
                `
            }
            <hr style="border:none;border-top:1px solid var(--border);margin:0.75rem 0" />
            <div class="text-xs" style="display:flex;flex-direction:column;gap:0.45rem;max-height:240px;overflow-y:auto">
              ${activeLinks
                .map((lk) => {
                  const g = data.guilds.find((x) => x.id === lk.from);
                  const c = data.crops.find((x) => x.id === lk.to);
                  return `
                    <div style="padding:0.45rem 0.6rem;border-radius:6px;background:var(--surface);border:1px solid var(--border)">
                      <div class="flex-between">
                        <strong>${escapeHtml(g?.label || lk.from)} → ${escapeHtml(c?.label || lk.to)}</strong>
                        <span class="badge ${lk.strength === 'primary' ? 'badge-green' : 'badge-amber'}">${escapeHtml(lk.strength)}</span>
                      </div>
                      <div class="text-muted mt-1">${escapeHtml(lk.impact)}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="card mt-2">
        <h3 class="mb-1">🛡 ${escapeHtml(t('Safe-Spray Pesticide Calendar & Pollinator Protection Guide', 'सुरक्षित विषादी प्रयोग तालिका र मौरी संरक्षण मार्गदर्शन'))}</h3>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtml(t('Crop', 'बाली'))}</th>
                <th>${escapeHtml(t('Critical Bloom Window', 'फूल फुल्ने समय'))}</th>
                <th>${escapeHtml(t('No-Spray Rule', 'विषादी निषेध नियम'))}</th>
                <th>${escapeHtml(t('Pollinator-Friendly IPM Practice', 'परागसेचक-मैत्री व्यवस्थापन'))}</th>
              </tr>
            </thead>
            <tbody>
              ${data.safeSprayCalendar
                .map(
                  (row) => `
                  <tr>
                    <td><strong>${escapeHtml(row.crop)}</strong></td>
                    <td class="font-mono text-xs">${escapeHtml(row.bloomWindow)}</td>
                    <td style="color:var(--crimson)">${escapeHtml(row.dangerRule)}</td>
                    <td>${escapeHtml(row.safePractice)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    host.querySelectorAll('[data-bipartite]').forEach((el) => {
      el.addEventListener('click', () => {
        const clicked = el.dataset.bipartite;
        highlightId = highlightId === clicked ? null : clicked;
        renderInner();
      });
    });

    host.querySelector('#btn-reset-bipartite').addEventListener('click', () => {
      highlightId = null;
      renderInner();
    });

    host.querySelector('#btn-poll-json').addEventListener('click', () => downloadJSON('nepal_pollinators_economics.json', data));
    host.querySelector('#btn-poll-csv').addEventListener('click', () => {
      downloadCSV(
        'nepal_pollinator_crop_links.csv',
        data.links.map((lk) => ({
          pollinatorGuild: lk.from,
          crop: lk.to,
          strength: lk.strength,
          impact: lk.impact,
        }))
      );
    });
  };

  renderInner();
}

/* ---------- Sub-Tab 4: Springsheds & Pokhari Calculator ---------- */

async function renderSpringshedsTab(host) {
  const data = await loadJson('./data/observatory/springsheds.json');
  let activeStep = 1;
  const calc = {
    areaM2: data.pokhariCalculator.defaultAreaM2,
    depthM: data.pokhariCalculator.defaultDepthM,
    cycles: data.pokhariCalculator.defaultFillCycles,
    efficiencyPct: Math.round(data.pokhariCalculator.infiltrationEfficiency * 100),
  };

  const issueUrl = generateGitHubIssueUrl('springshed-log.yml', '[Mul Registry] Spring Status Report: ');

  host.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">💧 ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
          <p class="card-subtitle">${escapeHtml(data.meta.nationalSurvey.source)} (${data.meta.nationalSurvey.municipalitiesSurveyed} ${escapeHtml(t('municipalities', 'पालिका'))})</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-spring-json">⬇ JSON</button>
          <button type="button" class="btn btn-sm" id="btn-spring-csv">⬇ CSV</button>
          <a class="btn btn-sm btn-primary" href="${escapeHtml(issueUrl)}" target="_blank" rel="noopener">
            ＋ ${escapeHtml(t('Log a Spring (Mul)', 'पानीको मूल दर्ता'))}
          </a>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card coral">
          <div class="kpi-label">${escapeHtml(t('Drying Springs', 'सुक्दै गएका मूल'))}</div>
          <div class="kpi-value">${data.meta.nationalSurvey.dryingSpringsPct}%</div>
          <div class="kpi-note">${escapeHtml(t('of 300 surveyed Palikas', '३०० पालिकामध्ये'))}</div>
        </div>
        <div class="kpi-card crimson">
          <div class="kpi-label">${escapeHtml(t('Drinking Water Impact', 'खानेपानीमा असर'))}</div>
          <div class="kpi-value">${data.meta.nationalSurvey.drinkingWaterImpactPct}%</div>
          <div class="kpi-note">${escapeHtml(t('Report direct household shortage', 'प्रत्यक्ष खानेपानी संकट'))}</div>
        </div>
        <div class="kpi-card amber">
          <div class="kpi-label">${escapeHtml(t('Medium–Severe Scarcity', 'मध्यम–गम्भीर अभाव'))}</div>
          <div class="kpi-value">${data.meta.nationalSurvey.waterScarcityPct}%</div>
          <div class="kpi-note">${escapeHtml(t('Mid-hill lean season stress', 'सुक्खा याममा जलसंकट'))}</div>
        </div>
        <div class="kpi-card indigo">
          <div class="kpi-label">${escapeHtml(t('Kavre Citizen Inventory', 'काभ्रे नागरिक सर्वेक्षण'))}</div>
          <div class="kpi-value">~5,700</div>
          <div class="kpi-note">27% dried · 58% declining (7 Palikas)</div>
        </div>
      </div>

      <div class="grid-2 mt-2">
        <div class="card" style="background:var(--surface-elevated)">
          <h3 class="mb-1">📊 ${escapeHtml(t('Reported Drivers of Spring Drying (ICIMOD / NWCF)', 'मूल सुक्नुका प्रमुख कारणहरू (ICIMOD / NWCF)'))}</h3>
          ${renderBarChart({
            items: data.meta.nationalSurvey.drivers.map((d) => ({
              label: t(d.label, d.labelNe),
              value: d.pct,
              displayValue: `${d.pct}%`,
              color: d.color,
            })),
            maxVal: 60,
          })}
        </div>

        <div class="card" style="background:var(--surface-elevated)">
          <h3 class="mb-1">🗺 ${escapeHtml(t('Kavrepalanchok 5,700-Spring Breakdown (7 Municipalities)', 'काभ्रेपलाञ्चोक ५,७०० मूलको अवस्था (७ पालिका)'))}</h3>
          <p class="text-xs text-muted">${escapeHtml(data.meta.kavreInventory.summary)}</p>
          ${renderBarChart({
            items: [
              { label: t('Declining Discharge', 'बहाव घट्दै गएका'), value: data.meta.kavreInventory.decliningDischargePct, displayValue: '58%', color: '#b86f09' },
              { label: t('Completely Dried Up', 'पूर्ण रूपमा सुकेका'), value: data.meta.kavreInventory.completelyDriedPct, displayValue: '27%', color: '#c94432' },
              { label: t('Stable / Unchanged', 'स्थिर रहेका'), value: data.meta.kavreInventory.stablePct, displayValue: '15%', color: '#1b5e43' },
            ],
            maxVal: 100,
          })}
          <div class="text-xs text-muted mt-2">
            <strong>${escapeHtml(t('Reference:', 'सन्दर्भ:'))}</strong> ${escapeHtml(data.meta.citation)}
          </div>
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-header">
        <div>
          <h3 class="card-title">🧭 ${escapeHtml(t('ICIMOD 6-Step Springshed Revival Protocol (Interactive Stepper)', 'ICIMOD ६-चरण मूल पुनर्जीवन प्रोटोकल'))}</h3>
          <p class="card-subtitle">${escapeHtml(t('Click each step from spring mapping to Pokhari recharge ponds and discharge impact verification.', 'नक्साङ्कनदेखि पोखरी निर्माण र प्रभाव मूल्याङ्कनसम्म प्रत्येक चरणमा क्लिक गर्नुहोस्।'))}</p>
        </div>
      </div>
      <div class="chip-row mb-2" id="protocol-stepper-btns">
        ${data.protocolSteps
          .map(
            (st) =>
              `<button type="button" class="chip${st.step === activeStep ? ' active' : ''}" data-step-num="${st.step}">Step ${st.step}: ${escapeHtml(t(st.title.split('(')[0].trim(), st.titleNe))}</button>`
          )
          .join('')}
      </div>
      <div id="protocol-step-detail"></div>
    </div>

    <div class="split-60-40 mt-2">
      <div class="card">
        <h3 class="mb-1">📍 ${escapeHtml(t('6 Nepal Springshed Revival Pilot Districts', 'नेपालका ६ प्रमुख मूल संरक्षण पाइलट जिल्लाहरू'))}</h3>
        <div id="springshed-pilot-map"></div>
      </div>

      <div class="card" style="border-top:3px solid var(--monsoon)">
        <h3 class="mb-1">🧮 ${escapeHtml(t('Pokhari Recharge Pond Estimator', 'पोखरी (रिचार्ज तलैया) अनुमानक'))}</h3>
        <p class="text-xs text-muted">${escapeHtml(t('Estimate annual monsoon groundwater percolation and dry-season household water buffer from an earthen ridge-top Pokhari.', 'पहाडी डाँडामा बनाइएको माटोको पोखरीबाट वार्षिक भूमिगत जल रिचार्ज र सुक्खा याममा लाभान्वित परिवार अनुमान गर्नुहोस्।'))}</p>

        <div class="filter-bar" style="flex-direction:column;align-items:stretch;gap:0.75rem">
          <div class="field">
            <label for="pokhari-area">${escapeHtml(t('Pond Surface Area (m²)', 'पोखरीको क्षेत्रफल (वर्ग मि.)'))}: <strong id="lbl-pokhari-area" class="font-mono">${calc.areaM2} m²</strong></label>
            <input type="range" id="pokhari-area" min="25" max="600" step="5" value="${calc.areaM2}" />
          </div>
          <div class="field">
            <label for="pokhari-depth">${escapeHtml(t('Effective Depth (m)', 'औसत गहिराइ (मि.)'))}: <strong id="lbl-pokhari-depth" class="font-mono">${calc.depthM.toFixed(1)} m</strong></label>
            <input type="range" id="pokhari-depth" min="0.5" max="2.5" step="0.1" value="${calc.depthM}" />
          </div>
          <div class="field">
            <label for="pokhari-cycles">${escapeHtml(t('Monsoon Fill–Drain Cycles / Year', 'मनसुनी भरिने चक्र / वर्ष'))}: <strong id="lbl-pokhari-cycles" class="font-mono">${calc.cycles}×</strong></label>
            <input type="range" id="pokhari-cycles" min="4" max="25" step="1" value="${calc.cycles}" />
          </div>
          <div class="field">
            <label for="pokhari-eff">${escapeHtml(t('Percolation Efficiency (%)', 'जमिनमा सोसिने दर (%)'))}: <strong id="lbl-pokhari-eff" class="font-mono">${calc.efficiencyPct}%</strong></label>
            <input type="range" id="pokhari-eff" min="40" max="85" step="5" value="${calc.efficiencyPct}" />
          </div>
        </div>

        <div id="pokhari-results" class="kpi-grid" style="grid-template-columns:1fr 1fr"></div>
        <div class="callout warn text-xs" style="margin-top:0.5rem">
          <strong>${escapeHtml(t('Hydrogeology Caveat:', 'भू-जलविज्ञान नोट:'))}</strong>
          ${escapeHtml(data.pokhariCalculator.engineeringNote)}
        </div>
      </div>
    </div>
  `;

  const renderStepDetail = () => {
    const st = data.protocolSteps.find((s) => s.step === activeStep) || data.protocolSteps[0];
    host.querySelector('#protocol-step-detail').innerHTML = `
      <div class="callout science">
        <div class="flex-between mb-1">
          <strong>Step ${st.step} of 6 · ${escapeHtml(t(st.title, st.titleNe))}</strong>
          <div class="flex-row">
            <button type="button" class="btn btn-sm" id="step-prev" ${st.step <= 1 ? 'disabled' : ''}>← Prev</button>
            <button type="button" class="btn btn-sm btn-primary" id="step-next" ${st.step >= 6 ? 'disabled' : ''}>Next →</button>
          </div>
        </div>
        <p class="text-sm" style="margin:0.35rem 0"><strong>${escapeHtml(t('Field Method:', 'फिल्ड विधि:'))}</strong> ${escapeHtml(st.fieldMethod)}</p>
        <p class="text-xs text-muted" style="margin:0"><strong>${escapeHtml(t('Deliverable Output:', 'प्रमुख नतिजा:'))}</strong> ${escapeHtml(st.output)}</p>
      </div>
    `;
    host.querySelectorAll('[data-step-num]').forEach((b) => b.classList.toggle('active', Number(b.dataset.stepNum) === activeStep));
    host.querySelector('#step-prev')?.addEventListener('click', () => {
      if (activeStep > 1) {
        activeStep--;
        renderStepDetail();
      }
    });
    host.querySelector('#step-next')?.addEventListener('click', () => {
      if (activeStep < 6) {
        activeStep++;
        renderStepDetail();
      }
    });
  };

  host.querySelectorAll('[data-step-num]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeStep = Number(btn.dataset.stepNum);
      renderStepDetail();
    });
  });

  const updatePokhari = () => {
    const singleFillL = calc.areaM2 * calc.depthM * 1000;
    const annualRechargeL = Math.round(singleFillL * calc.cycles * (calc.efficiencyPct / 100));
    const drySeasonBudgetPerHH = data.pokhariCalculator.drySeasonDays * data.pokhariCalculator.litersPerHouseholdPerDay; // 18,000 L
    const householdsSupported = Math.max(1, Math.round(annualRechargeL / drySeasonBudgetPerHH));

    host.querySelector('#lbl-pokhari-area').textContent = `${calc.areaM2} m²`;
    host.querySelector('#lbl-pokhari-depth').textContent = `${calc.depthM.toFixed(1)} m`;
    host.querySelector('#lbl-pokhari-cycles').textContent = `${calc.cycles}×`;
    host.querySelector('#lbl-pokhari-eff').textContent = `${calc.efficiencyPct}%`;

    host.querySelector('#pokhari-results').innerHTML = `
      <div class="kpi-card teal">
        <div class="kpi-label">${escapeHtml(t('Annual Groundwater Recharge', 'वार्षिक भूमिगत रिचार्ज'))}</div>
        <div class="kpi-value">${formatNumber(annualRechargeL)} L</div>
        <div class="kpi-note">${formatNumber(annualRechargeL / 1000, 1)} m³ / yr (1 fill: ${formatNumber(singleFillL)} L)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtml(t('Dry-Season Buffer', 'सुक्खा याम लाभान्वित'))}</div>
        <div class="kpi-value">~${formatNumber(householdsSupported)} HH</div>
        <div class="kpi-note">${escapeHtml(t('150 L/day × 120 lean days', '१५० लि/दिन × १२० सुक्खा दिन'))}</div>
      </div>
    `;
  };

  host.querySelector('#pokhari-area').addEventListener('input', (e) => {
    calc.areaM2 = Number(e.target.value);
    updatePokhari();
  });
  host.querySelector('#pokhari-depth').addEventListener('input', (e) => {
    calc.depthM = Number(e.target.value);
    updatePokhari();
  });
  host.querySelector('#pokhari-cycles').addEventListener('input', (e) => {
    calc.cycles = Number(e.target.value);
    updatePokhari();
  });
  host.querySelector('#pokhari-eff').addEventListener('input', (e) => {
    calc.efficiencyPct = Number(e.target.value);
    updatePokhari();
  });

  host.querySelector('#btn-spring-json').addEventListener('click', () => downloadJSON('nepal_springsheds_icimod.json', data));
  host.querySelector('#btn-spring-csv').addEventListener('click', () => {
    downloadCSV('nepal_springshed_pilots.csv', data.pilotClusters);
  });

  renderStepDetail();
  updatePokhari();

  const pilotNames = new Set(data.pilotClusters.map((p) => p.district.toLowerCase()));
  await createNepalMap(host.querySelector('#springshed-pilot-map'), {
    colorByDistrict: (p) => (pilotNames.has(p.name.toLowerCase()) ? '#49b6d6' : PROVINCE_COLORS[p.province] || '#dce3df'),
    points: data.pilotClusters.map((c) => ({
      lat: c.lat,
      lon: c.lon,
      label: c.district,
      color: '#394989',
      radius: 6,
      showLabel: true,
      tooltipHtml: `<strong>💧 ${escapeHtml(c.district)} (${escapeHtml(c.site)})</strong><br>${formatNumber(c.elevM)} m · ~${formatNumber(c.sourcesMapped)} springs<br><span style="color:var(--ink-muted)">${escapeHtml(c.summary)}</span>`,
    })),
    legend: [
      { color: '#49b6d6', label: t('Pilot District', 'पाइलट जिल्ला') },
      { color: '#394989', label: t('Springshed Revival Cluster', 'मूल पुनर्जीवन केन्द्र') },
    ],
  });
}

/* ---------- Sub-Tab 5: 7-Language Ethnobiology Rosetta Stone ---------- */

async function renderRosettaTab(host) {
  const data = await loadJson('./data/observatory/ethnobiology_rosetta.json');
  let query = '';
  let category = 'All';

  const categories = ['All', ...new Set(data.entries.map((e) => e.category))];
  const issueUrl = generateGitHubIssueUrl('ethnobiology-name.yml', '[Rosetta Stone] Suggest Local Name / Dialect: ');

  host.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🗣️ ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
          <p class="card-subtitle">${escapeHtml(t('20 verified weather, wildlife, bird, butterfly, flora & crop concepts across Nepali, Tharu, Maithili, Newari, Tamang, Gurung & Sherpa.', 'नेपाली, थारू, मैथिली, नेपालभाषा, तामाङ, गुरुङ र शेर्पा भाषामा २० मौसमी र जैविक नामहरूको खुला शब्दकोश।'))}</p>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-sm" id="btn-rosetta-json">⬇ Rosetta JSON</button>
          <button type="button" class="btn btn-sm" id="btn-rosetta-csv">⬇ Rosetta CSV</button>
          <a class="btn btn-sm btn-primary" href="${escapeHtml(issueUrl)}" target="_blank" rel="noopener">
            ＋ ${escapeHtml(t('Suggest Local Name', 'स्थानीय नाम थप्नुहोस्'))}
          </a>
        </div>
      </div>

      <div class="callout science text-xs">
        <strong>${escapeHtml(t('Linguistic & Taxonomic Honesty Note:', 'भाषिक तथा वैज्ञानिक नोट:'))}</strong>
        ${escapeHtml(data.meta.editorialNote)}
      </div>

      <div class="filter-bar">
        <div class="field" style="flex:1.6 1 260px">
          <label for="rosetta-search">${escapeHtml(t('Instant Search (All 7 Languages, English, Latin or Devanagari)', 'तत्काल खोजी (सबै ७ भाषा, अंग्रेजी वा देवनागरीमा टाइप गर्नुहोस्)'))}</label>
          <input type="text" id="rosetta-search" placeholder="${escapeHtml(t('Try: Lali Gurans, धुँ, Khawa, Putali, Marshi, Timur, Tiger…', 'उदाहरण: लालीगुराँस, धुँ, खवा, पुतली, मार्सी, टिमुर…'))}" />
        </div>
        <div class="field" style="flex:2 1 320px">
          <label>${escapeHtml(t('Category Filter', 'वर्ग छनोट'))}</label>
          <div class="chip-row" id="rosetta-cats">
            ${categories
              .map((cat) => `<button type="button" class="chip${cat === category ? ' active' : ''}" data-rcat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`)
              .join('')}
          </div>
        </div>
      </div>

      <div class="text-xs text-muted mb-1" id="rosetta-count"></div>
      <div class="data-table-wrap" id="rosetta-table-wrap"></div>
    </div>
  `;

  const getFiltered = () => {
    const q = query.trim().toLowerCase();
    return data.entries.filter((row) => {
      if (category !== 'All' && row.category !== category) return false;
      if (!q) return true;
      const hay = [
        row.en,
        row.latin,
        row.category,
        row.nepali,
        row.tharu,
        row.maithili,
        row.newari,
        row.tamang,
        row.gurung,
        row.sherpa,
        row.notes,
      ]
        .join(' ')
        .toLowerCase();
      // Fuzzy token matching (every word token must match somewhere)
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
  };

  const renderTable = () => {
    const filtered = getFiltered();
    host.querySelector('#rosetta-count').textContent = t(
      `Showing ${filtered.length} of ${data.entries.length} multilingual entries`,
      `कुल ${data.entries.length} मध्ये ${filtered.length} प्रविष्टि देखाइँदै`
    );

    if (!filtered.length) {
      host.querySelector('#rosetta-table-wrap').innerHTML = `<div class="empty-state">${escapeHtml(t('No matching terms found. Try another spelling or clear filters.', 'कुनै मिल्दो शब्द फेला परेन।'))}</div>`;
      return;
    }

    host.querySelector('#rosetta-table-wrap').innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>English / Taxon</th>
            <th>Nepali (नेपाली)</th>
            <th>Tharu (थारू)</th>
            <th>Maithili (मैथिली)</th>
            <th>Newari (नेपालभाषा)</th>
            <th>Tamang (तामाङ)</th>
            <th>Gurung (गुरुङ)</th>
            <th>Sherpa (शेर्पा)</th>
            <th>Links &amp; Notes</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map(
              (r) => `
              <tr>
                <td>
                  <strong>${escapeHtml(r.en)}</strong>
                  <div class="text-xs text-muted" style="font-style:italic">${escapeHtml(r.latin)}</div>
                  <span class="badge badge-muted mt-1">${escapeHtml(r.category)}</span>
                </td>
                <td><strong>${escapeHtml(r.nepali)}</strong></td>
                <td>${escapeHtml(r.tharu)}</td>
                <td>${escapeHtml(r.maithili)}</td>
                <td>${escapeHtml(r.newari)}</td>
                <td>${escapeHtml(r.tamang)}</td>
                <td>${escapeHtml(r.gurung)}</td>
                <td>${escapeHtml(r.sherpa)}</td>
                <td style="min-width:190px">
                  <div class="flex-row mb-1">
                    ${r.gbifKey ? `<a class="badge badge-green" href="https://www.gbif.org/species/${encodeURIComponent(r.gbifKey)}" target="_blank" rel="noopener">GBIF ${escapeHtml(r.gbifKey)}</a>` : ''}
                    ${r.wikidataQid ? `<a class="badge badge-teal" href="https://www.wikidata.org/wiki/${encodeURIComponent(r.wikidataQid)}" target="_blank" rel="noopener">${escapeHtml(r.wikidataQid)}</a>` : ''}
                  </div>
                  <div class="text-xs text-muted">${escapeHtml(r.notes)}</div>
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;
  };

  host.querySelector('#rosetta-search').addEventListener('input', (e) => {
    query = e.target.value;
    renderTable();
  });

  host.querySelectorAll('[data-rcat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      category = btn.dataset.rcat;
      host.querySelectorAll('[data-rcat]').forEach((b) => b.classList.toggle('active', b.dataset.rcat === category));
      renderTable();
    });
  });

  host.querySelector('#btn-rosetta-json').addEventListener('click', () => downloadJSON('nepal_ethnobiology_rosetta_7lang.json', data));
  host.querySelector('#btn-rosetta-csv').addEventListener('click', () => {
    const cols = ['id', 'en', 'latin', 'category', 'gbifKey', 'wikidataQid', 'nepali', 'tharu', 'maithili', 'newari', 'tamang', 'gurung', 'sherpa', 'notes'];
    downloadCSV('nepal_ethnobiology_rosetta_7lang.csv', getFiltered(), cols);
  });

  renderTable();
}

/* ---------- Sub-Tab 6: Open Soundscape Map & Offline Synth ---------- */

async function renderSoundscapesTab(host) {
  const data = await loadJson('./data/observatory/soundscapes.json');
  let activeCategory = 'All';
  let playingPinId = null;

  const categories = ['All', ...new Set(data.pins.map((p) => p.category))];

  host.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🔊 ${escapeHtml(t(data.meta.title, data.meta.titleNe))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Explore 8 Himalayan & Terai ecological soundscapes from 82 m Koshi Tappu to 4,850 m Yala Glacier — with offline Web Audio acoustic previews and Xeno-canto v3 links.', '८२ मिटर कोशी टप्पुदेखि ४,८५० मिटर याला हिमनदीसम्मका ८ पारिस्थितिक ध्वनिहरू — अफलाइन ध्वनि सिम्युलेटर र Xeno-canto खुला अभिलेखसहित।'))}</p>
        </div>
        <div class="flex-row">
          <span class="badge badge-indigo">${escapeHtml(data.meta.licenseStandard)}</span>
          <button type="button" class="btn btn-sm" id="btn-sound-json">⬇ JSON</button>
          <button type="button" class="btn btn-sm" id="btn-sound-csv">⬇ CSV</button>
          <button type="button" class="btn btn-sm btn-crimson" id="btn-sound-stop" disabled>⏹ ${escapeHtml(t('Stop Audio', 'ध्वनि रोक्नुहोस्'))}</button>
        </div>
      </div>

      <div class="callout warn text-xs">
        <strong>🎛 ${escapeHtml(t('Offline Synthesizer Disclosure:', 'अफलाइन ध्वनि प्रविधि नोट:'))}</strong>
        ${escapeHtml(data.meta.synthDisclaimer)}
      </div>

      <div class="split-60-40 mt-2">
        <div id="soundscape-nepal-map"></div>
        <div class="card" style="background:var(--surface-elevated);display:flex;flex-direction:column;justify-content:space-between">
          <div>
            <div class="flex-between mb-1">
              <span class="badge badge-teal" id="synth-status-badge">${escapeHtml(t('Idle · Click Play on any Pin', 'तयार · कुनै ध्वनि छान्नुहोस्'))}</span>
              <span class="font-mono text-xs text-muted" id="synth-freq-label">—</span>
            </div>
            <h3 id="synth-active-title">${escapeHtml(t('Live Acoustic Frequency Analyzer', 'प्रत्यक्ष ध्वनि आवृत्ति विश्लेषक'))}</h3>
            <p class="text-xs text-muted" id="synth-active-desc">${escapeHtml(t('Click any colored soundscape pin on the Nepal map or press Play on a card below to hear its offline synthetic acoustic profile and inspect live FFT frequency bars.', 'नेपालको नक्सामा रहेको कुनै बिन्दु वा तलको कार्डमा Play थिची ध्वनि र आवृत्ति ग्राफ हेर्नुहोस्।'))}</p>
          </div>
          <div style="margin:0.85rem 0;padding:0.75rem;border-radius:8px;background:var(--bg-subtle);border:1px solid var(--border)">
            <svg id="synth-spectrum-svg" viewBox="0 0 320 96" role="img" aria-label="Live audio spectrum bars" style="width:100%;height:96px;display:block">
              ${Array.from({ length: 24 }, (_, i) => {
                const x = 6 + i * 13;
                return `<rect class="spec-bar" data-bidx="${i}" x="${x}" y="84" width="9" height="8" rx="2" fill="var(--monsoon)" opacity="0.45"></rect>`;
              }).join('')}
            </svg>
          </div>
          <div class="text-xs text-muted">
            <strong>${escapeHtml(t('CC Attribution Guide:', 'लाइसन्स तथा श्रेय मार्गदर्शन:'))}</strong> ${escapeHtml(data.meta.attributionGuide)}
          </div>
        </div>
      </div>

      <div class="chip-row mt-2 mb-2" id="sound-cat-filters">
        ${categories
          .map((cat) => `<button type="button" class="chip${cat === activeCategory ? ' active' : ''}" data-scat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`)
          .join('')}
      </div>

      <div class="grid-2" id="sound-cards-grid"></div>
    </div>
  `;

  const stopBtn = host.querySelector('#btn-sound-stop');
  const statusBadge = host.querySelector('#synth-status-badge');
  const activeTitleEl = host.querySelector('#synth-active-title');
  const activeDescEl = host.querySelector('#synth-active-desc');
  const freqLabelEl = host.querySelector('#synth-freq-label');
  const bars = [...host.querySelectorAll('.spec-bar')];

  const resetSpectrum = () => {
    bars.forEach((b) => {
      b.setAttribute('y', '84');
      b.setAttribute('height', '8');
      b.setAttribute('opacity', '0.45');
    });
  };

  const stopAll = () => {
    stopActiveAudio();
    playingPinId = null;
    stopBtn.disabled = true;
    statusBadge.textContent = t('Stopped · Offline Synth Ready', 'रोकियो · अफलाइन ध्वनि तयार');
    statusBadge.className = 'badge badge-muted';
    resetSpectrum();
    renderCards();
  };

  const playPin = (pin) => {
    if (playingPinId === pin.id) {
      stopAll();
      return;
    }
    const ok = startSoundscapePreview(pin.mode, (bins) => {
      for (let i = 0; i < bars.length; i++) {
        const v = bins[i % bins.length] || 0;
        const h = Math.max(6, Math.round((v / 255) * 84));
        bars[i].setAttribute('y', String(92 - h));
        bars[i].setAttribute('height', String(h));
        bars[i].setAttribute('fill', pin.color || 'var(--monsoon)');
        bars[i].setAttribute('opacity', '0.9');
      }
    });
    if (!ok) return;
    playingPinId = pin.id;
    stopBtn.disabled = false;
    statusBadge.textContent = t(`Playing Synth Preview (${pin.mode})`, `बजिरहेको छ (${pin.mode})`);
    statusBadge.className = 'badge badge-green';
    activeTitleEl.textContent = t(pin.title, pin.titleNe);
    activeDescEl.textContent = `${pin.location} (${formatNumber(pin.elevM)} m) — ${pin.description}`;
    freqLabelEl.textContent = pin.freqBandHz;
    renderCards();
  };

  const renderCards = () => {
    const visible = activeCategory === 'All' ? data.pins : data.pins.filter((p) => p.category === activeCategory);
    host.querySelector('#sound-cards-grid').innerHTML = visible
      .map((pin) => {
        const isPlaying = playingPinId === pin.id;
        return `
          <div class="card" style="border-left:4px solid ${pin.color}">
            <div class="flex-between mb-1">
              <span class="badge badge-muted">${escapeHtml(pin.category)} · ${escapeHtml(pin.season)}</span>
              <span class="font-mono text-xs text-muted">${formatNumber(pin.elevM)} m</span>
            </div>
            <h3>${escapeHtml(t(pin.title, pin.titleNe))}</h3>
            <div class="text-xs text-muted mb-1">📍 ${escapeHtml(pin.location)} · <span class="font-mono">${escapeHtml(pin.freqBandHz)}</span></div>
            <p class="text-xs">${escapeHtml(pin.description)}</p>
            <div class="flex-between mt-2">
              <button type="button" class="btn btn-sm ${isPlaying ? 'btn-crimson' : 'btn-primary'}" data-play-pin="${escapeHtml(pin.id)}">
                ${isPlaying ? `⏹ ${escapeHtml(t('Stop Preview', 'रोक्नुहोस्'))}` : `▶ ${escapeHtml(t('Play Acoustic Preview', 'ध्वनि सुन्नुहोस्'))}`}
              </button>
              <a class="btn btn-sm" href="${escapeHtml(pin.xenoCantoUrl)}" target="_blank" rel="noopener">
                🔗 Xeno-canto v3 ↗
              </a>
            </div>
          </div>
        `;
      })
      .join('');

    host.querySelectorAll('[data-play-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pin = data.pins.find((p) => p.id === btn.dataset.playPin);
        if (pin) playPin(pin);
      });
    });
  };

  stopBtn.addEventListener('click', stopAll);

  host.querySelectorAll('[data-scat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.scat;
      host.querySelectorAll('[data-scat]').forEach((b) => b.classList.toggle('active', b.dataset.scat === activeCategory));
      renderCards();
    });
  });

  host.querySelector('#btn-sound-json').addEventListener('click', () => downloadJSON('nepal_open_soundscapes.json', data));
  host.querySelector('#btn-sound-csv').addEventListener('click', () => {
    downloadCSV('nepal_open_soundscapes.csv', data.pins);
  });

  renderCards();

  await createNepalMap(host.querySelector('#soundscape-nepal-map'), {
    colorByDistrict: (p) => PROVINCE_COLORS[p.province] || '#dce3df',
    points: data.pins.map((pin) => ({
      lat: pin.lat,
      lon: pin.lon,
      label: pin.location.split(',')[0],
      color: pin.color,
      radius: 6.2,
      showLabel: true,
      tooltipHtml: `<strong>🔊 ${escapeHtml(t(pin.title, pin.titleNe))}</strong><br>${formatNumber(pin.elevM)} m · ${escapeHtml(pin.season)}<br><span style="color:var(--ink-muted)">Click to play offline acoustic preview</span>`,
      onClick: () => playPin(pin),
    })),
    legend: [
      { color: '#1b5e43', label: 'Avian' },
      { color: '#0f6e8c', label: 'Monsoon' },
      { color: '#b86f09', label: 'Amphibian & Insect' },
      { color: '#394989', label: 'Glacial / Wind' },
      { color: '#c98520', label: 'Pollinator' },
    ],
  });
}

/* ---------- Main Hub Entrypoint ---------- */

export async function renderObservatoryHub(container, ctx) {
  // Always stop any lingering synthesizer playback when re-rendering or switching tabs
  stopActiveAudio();

  const validIds = new Set(SUBTABS.map((s) => s.id));
  const activeTab = validIds.has(ctx?.subTab) ? ctx.subTab : 'phenology';

  container.innerHTML = `
    <div class="flex-between mb-1">
      <div>
        <h1>🔬 ${escapeHtml(t('Cross-Disciplinary Nepal Observatory', 'विशेष क्रस-डिसिप्लिनरी नेपाल वेधशाला'))}</h1>
        <p class="text-sm text-muted">${escapeHtml(t('Six open-science laboratories linking Himalayan climate change, invasive weeds, pollinators, drying springsheds, indigenous languages & bioacoustics.', 'हिमाली ऋतुचक्र, मिचाहा वनस्पति, परागसेचक, सुक्दै गएका पानीका मूल, ७-भाषा शब्दकोश र ध्वनि नक्सा समेट्ने ६ खुला प्रयोगशालाहरू।'))}</p>
      </div>
    </div>

    <nav class="subnav" aria-label="${escapeHtml(t('Cross-disciplinary observatory modules', 'विशेष वेधशाला मोड्युलहरू'))}">
      ${SUBTABS.map(
        (tab) => `
        <button type="button" class="subnav-btn${tab.id === activeTab ? ' active' : ''}" data-obs-tab="${tab.id}">
          <span aria-hidden="true">${tab.icon}</span> ${escapeHtml(t(tab.en, tab.ne))}
        </button>
      `
      ).join('')}
    </nav>

    <div id="obs-tab-host">
      <div class="card"><p class="text-muted">${escapeHtml(t('Loading observatory module…', 'मोड्युल लोड हुँदैछ…'))}</p></div>
    </div>
  `;

  container.querySelectorAll('[data-obs-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopActiveAudio();
      const targetTab = btn.dataset.obsTab;
      if (ctx && typeof ctx.navigate === 'function') {
        ctx.navigate('observatory', targetTab);
      }
    });
  });

  // Stop audio automatically if the user navigates away via hash change
  const onHashLeave = () => {
    if (!window.location.hash.startsWith('#observatory/soundscapes')) {
      stopActiveAudio();
    }
  };
  window.addEventListener('hashchange', onHashLeave, { once: true });

  const host = container.querySelector('#obs-tab-host');
  if (activeTab === 'phenology') {
    await renderPhenologyTab(host, ctx);
  } else if (activeTab === 'invasives') {
    await renderInvasivesTab(host, ctx);
  } else if (activeTab === 'pollinators') {
    await renderPollinatorsTab(host, ctx);
  } else if (activeTab === 'springsheds') {
    await renderSpringshedsTab(host, ctx);
  } else if (activeTab === 'rosetta') {
    await renderRosettaTab(host, ctx);
  } else if (activeTab === 'soundscapes') {
    await renderSoundscapesTab(host, ctx);
  }
}
