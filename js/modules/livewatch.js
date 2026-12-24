/**
 * Prakriti Nepal · Nepal Open Observatory
 * Live Watch: river gauges, rain gauges, fires and incidents, now.
 *
 *  - renderLiveWatchTab(panel)      the #monsoon/live tab
 *  - mountTodayPanel(host, ctx)     the "Nepal today" card on the overview
 *
 * Each source is shown first from the copy saved by the daily sync, so the page works
 * offline, then river and rain gauges are refreshed from BIPAD in the browser. Every panel
 * says which of the two it is showing and how old the readings are.
 */

import {
  t,
  state,
  escapeHtml,
  formatNumber,
  formatAge,
  formatNptTime,
  formatBsDate,
  adToBs,
  toDevanagariDigits,
  downloadCSV,
  loadSnapshot,
  fetchRiverStations,
  fetchRainStations,
} from '../core/nepalCore.js';
import { createNepalMap } from '../core/mapEngine.js';
import {
  isRecent,
  readRiverStations,
  readRainStations,
  riverState,
  metresToWarning,
  landslideShare,
} from '../core/hazardLogic.js';
import { latestPrice, priceChange } from '../core/priceLogic.js';

const HAZARDS_PATH = './data/monsoon/live_hazards_snapshot.json';
const WEATHER_PATH = './data/monsoon/live_weather_snapshot.json';
const PRICES_PATH = './data/agriculture/kalimati_history.json';

const COLORS = {
  danger: '#b8323e',
  warning: '#d97706',
  below: '#0f6e8c',
  unrated: '#8a979f',
  fire: '#e2541b',
  incident: '#6d4aa8',
};

const RIVER_RANK = { danger: 0, warning: 1, below: 2, unrated: 3 };

/** What this visit has learned, kept so switching tabs does not fetch again. */
const board = {
  rivers: null,
  rain: null,
  fires: null,
  incidents: null,
  source: {}, // section -> { live: bool, at: iso }
  busy: false,
  liveError: null,
};

const view = {
  layers: { rivers: true, rain: true, fires: true, incidents: false },
  riverSearch: '',
  showAllRivers: false,
};

/* ---------- Loading ---------- */

function useSnapshot(snapshot) {
  const sections = snapshot.metadata.sections || {};
  const fetchedAt = (name) => sections[name]?.fetched_utc || null;
  const savedCopy = (name) => ({ live: false, at: fetchedAt(name) });

  if (!board.source.rivers?.live) {
    board.rivers = snapshot.bipad_river_stations;
    board.source.rivers = savedCopy('bipad_river_stations');
  }
  if (!board.source.rain?.live) {
    board.rain = snapshot.bipad_rain_stations;
    board.source.rain = savedCopy('bipad_rain_stations');
  }
  board.fires = snapshot.firms_active_fires_24h;
  board.source.fires = savedCopy('firms_active_fires_24h');
  board.incidents = snapshot.bipad_recent_incidents;
  board.source.incidents = savedCopy('bipad_recent_incidents');
}

async function refreshGauges() {
  board.busy = true;
  board.liveError = null;
  const [rivers, rain] = await Promise.allSettled([fetchRiverStations(), fetchRainStations()]);
  const at = new Date().toISOString();
  if (rivers.status === 'fulfilled') {
    board.rivers = readRiverStations(rivers.value);
    board.source.rivers = { live: true, at };
  }
  if (rain.status === 'fulfilled') {
    board.rain = readRainStations(rain.value);
    board.source.rain = { live: true, at };
  }
  const failed = [rivers, rain].find((r) => r.status === 'rejected');
  board.liveError = failed ? failed.reason?.message || 'network error' : null;
  board.busy = false;
}

/** About 40 KB. Skipped when offline, or when the reader has asked to save data. */
function shouldAutoRefresh() {
  const link = navigator.connection;
  const slow = link && (link.saveData || /(^|-)2g$/.test(link.effectiveType || ''));
  const fresh = board.source.rivers?.live && Date.now() - Date.parse(board.source.rivers.at) < 5 * 60000;
  return navigator.onLine !== false && !slow && !fresh;
}

/* ---------- Reading the board ---------- */

function ratedRivers() {
  return (board.rivers?.stations || [])
    .map((s) => ({ ...s, state: riverState(s), margin: metresToWarning(s) }))
    .sort(
      (a, b) =>
        RIVER_RANK[a.state] - RIVER_RANK[b.state] ||
        (a.margin ?? Infinity) - (b.margin ?? Infinity) ||
        String(a.title).localeCompare(String(b.title))
    );
}

function rankedRain() {
  return (board.rain?.stations || [])
    .map((s) => ({ ...s, landslide: landslideShare(s) }))
    .sort(
      (a, b) => (b.landslide?.share || 0) - (a.landslide?.share || 0) || (b.rain_mm['24'] || 0) - (a.rain_mm['24'] || 0)
    );
}

/** Saved gauges go stale while the page sits in a cache, so count only the recent ones. */
function currentOnly(stations) {
  return stations.filter((s) => isRecent(s.measured_on));
}

const RIVER_LABELS = {
  danger: () => t('Above danger', 'खतराको तहमाथि'),
  warning: () => t('Above warning', 'सतर्कता तहमाथि'),
  below: () => t('Below warning', 'सतर्कता तहभन्दा तल'),
  unrated: () => t('No DHM level set', 'DHM तह तोकिएको छैन'),
};

const RIVER_BADGES = { danger: 'badge-crimson', warning: 'badge-amber', below: 'badge-teal', unrated: 'badge-muted' };

function trendLabel(trend) {
  if (trend === 'RISING') return `↑ ${t('Rising', 'बढ्दै')}`;
  if (trend === 'FALLING') return `↓ ${t('Falling', 'घट्दै')}`;
  if (trend === 'STEADY') return `→ ${t('Steady', 'स्थिर')}`;
  return '—';
}

function marginLabel(river) {
  if (river.margin === null) return '—';
  const metres = formatNumber(Math.abs(river.margin), 2);
  return river.margin > 0
    ? t(`${metres} m below`, `${metres} मि तल`)
    : t(`${metres} m above`, `${metres} मि माथि`);
}

function sourceLine(section) {
  const source = board.source[section];
  if (!source?.at) return t('No data saved yet', 'अझै डाटा सुरक्षित छैन');
  return source.live
    ? t(`Live, fetched ${formatNptTime(source.at)} Nepal time`, `प्रत्यक्ष, नेपाली समय ${formatNptTime(source.at)} मा`)
    : t(`Saved copy, ${formatAge(source.at)}`, `सुरक्षित प्रति, ${formatAge(source.at)}`);
}

function sourceBadge(section) {
  const live = board.source[section]?.live;
  return `<span class="badge ${live ? 'badge-green' : 'badge-muted'}">${escapeHtml(sourceLine(section))}</span>`;
}

/* ---------- Live Watch tab ---------- */

export async function renderLiveWatchTab(panel) {
  panel.innerHTML = `<div class="card"><p class="text-muted">${escapeHtml(t('Loading gauges…', 'मापन केन्द्र लोड हुँदैछ…'))}</p></div>`;
  let snapshotError = null;
  try {
    useSnapshot(await loadSnapshot(HAZARDS_PATH));
  } catch (err) {
    snapshotError = err;
  }
  if (snapshotError && !board.rivers) await refreshGauges();
  if (!panel.isConnected) return;
  await paint(panel);
  if (shouldAutoRefresh()) runRefresh(panel);
}

async function runRefresh(panel) {
  if (board.busy) return;
  const button = panel.querySelector('#lw-refresh');
  if (button) {
    button.disabled = true;
    button.textContent = t('Refreshing…', 'ताजा गर्दैछ…');
  }
  await refreshGauges();
  if (panel.isConnected && panel.querySelector('#lw-root')) await paint(panel);
}

function headline(rivers, rain) {
  const danger = rivers.filter((r) => r.state === 'danger').length;
  const warning = rivers.filter((r) => r.state === 'warning').length;
  const overLandslide = rain.filter((r) => (r.landslide?.share || 0) >= 1).length;
  if (!rivers.length && !rain.length) {
    return {
      cls: 'warn',
      text: t(
        'No current gauge readings are available. Saved readings are more than 24 hours old.',
        'हालको मापन उपलब्ध छैन। सुरक्षित मापन २४ घण्टाभन्दा पुरानो छ।'
      ),
    };
  }
  if (danger || warning || overLandslide) {
    const parts = [];
    if (danger) parts.push(t(`${danger} river gauge(s) above danger level`, `${toDevanagariDigits(danger)} नदी खतराको तहमाथि`));
    if (warning) parts.push(t(`${warning} above warning level`, `${toDevanagariDigits(warning)} सतर्कता तहमाथि`));
    if (overLandslide) {
      parts.push(
        t(
          `${overLandslide} rain gauge(s) past the landslide threshold`,
          `${toDevanagariDigits(overLandslide)} वर्षा केन्द्र पहिरो सीमामाथि`
        )
      );
    }
    return { cls: 'danger', text: `${parts.join(' · ')}.` };
  }
  const rated = rivers.filter((r) => r.state === 'below').length;
  return {
    cls: 'science',
    text: t(
      `None of the ${rated} reporting river gauges with a DHM warning level is above it, and no rain gauge is past the landslide threshold.`,
      `DHM सतर्कता तह तोकिएका ${toDevanagariDigits(rated)} मध्ये कुनै नदी सतर्कता तहमाथि छैन, र कुनै वर्षा केन्द्र पहिरो सीमामाथि छैन।`
    ),
  };
}

async function paint(panel) {
  const rivers = currentOnly(ratedRivers());
  const rain = currentOnly(rankedRain());
  const fires = board.fires || { total: 0, detections: [], by_district: {} };
  const incidents = board.incidents || [];
  const summary = headline(rivers, rain);
  const wettest = [...rain].sort((a, b) => (b.rain_mm['24'] || 0) - (a.rain_mm['24'] || 0))[0];
  const closest = rain[0]?.landslide;
  const alerts = rivers.filter((r) => r.state === 'danger' || r.state === 'warning').length;
  const topFire = Object.entries(fires.by_district || {})[0];
  const oldestIncident = incidents.at(-1)?.incident_on?.slice(0, 10);

  panel.innerHTML = `
    <div id="lw-root">
      <div class="callout ${summary.cls}" role="status">
        <strong>${escapeHtml(summary.text)}</strong>
        <div class="text-xs mt-1">
          ${escapeHtml(
            t(
              'This is not an official warning. Many rivers have no gauge, and a gauge can fail in a flood. For official flood and weather information call DHM on 1155. To report a disaster or ask for rescue call 1234.',
              'यो आधिकारिक चेतावनी होइन। धेरै नदीमा मापन केन्द्र छैन, र बाढीमा केन्द्र बिग्रन सक्छ। आधिकारिक बाढी र मौसम जानकारीका लागि DHM ११५५ मा, र विपद्को खबर वा उद्धारका लागि १२३४ मा फोन गर्नुहोस्।'
            )
          )}
        </div>
      </div>

      <div class="flex-between mb-2">
        <div class="flex-row text-xs">
          <strong>${escapeHtml(t('River and rain gauges', 'नदी र वर्षा केन्द्र'))}</strong> ${sourceBadge('rivers')}
          <strong>${escapeHtml(t('Fires and incidents', 'आगलागी र घटना'))}</strong> ${sourceBadge('fires')}
        </div>
        <button type="button" class="btn btn-sm btn-monsoon" id="lw-refresh">${escapeHtml(t('Refresh gauges', 'मापन ताजा गर्नुहोस्'))}</button>
      </div>
      ${
        board.liveError
          ? `<div class="callout warn">${escapeHtml(t('BIPAD did not answer, so some readings are from the saved copy.', 'BIPAD ले जवाफ दिएन, त्यसैले केही मापन सुरक्षित प्रतिका हुन्।'))} <span class="font-mono text-xs">${escapeHtml(board.liveError)}</span></div>`
          : ''
      }

      <div class="kpi-grid">
        <div class="kpi-card ${alerts ? 'crimson' : 'teal'}">
          <div class="kpi-label">${escapeHtml(t('Rivers above warning', 'सतर्कता तहमाथिका नदी'))}</div>
          <div class="kpi-value">${formatNumber(alerts)}</div>
          <div class="kpi-note">${escapeHtml(t(`${rivers.length} of ${board.rivers?.listed ?? 0} gauges reporting`, `${toDevanagariDigits(board.rivers?.listed ?? 0)} मध्ये ${toDevanagariDigits(rivers.length)} केन्द्र सक्रिय`))}</div>
        </div>
        <div class="kpi-card indigo">
          <div class="kpi-label">${escapeHtml(t('Most rain, 24 h', 'सबैभन्दा बढी वर्षा, २४ घण्टा'))}</div>
          <div class="kpi-value">${wettest ? `${formatNumber(wettest.rain_mm['24'] || 0, 1)} ${escapeHtml(t('mm', 'मिमि'))}` : '—'}</div>
          <div class="kpi-note">${escapeHtml(wettest && wettest.rain_mm['24'] > 0 ? wettest.title : t('No rain at any reporting gauge', 'कुनै सक्रिय केन्द्रमा वर्षा छैन'))}</div>
        </div>
        <div class="kpi-card ${closest && closest.share >= 1 ? 'crimson' : 'coral'}">
          <div class="kpi-label">${escapeHtml(t('Nearest to landslide threshold', 'पहिरो सीमाको सबैभन्दा नजिक'))}</div>
          <div class="kpi-value">${closest ? `${formatNumber(closest.share * 100)}%` : '—'}</div>
          <div class="kpi-note">${escapeHtml(closest && closest.mm > 0 ? t(`${rain[0].title}: ${formatNumber(closest.mm, 1)} mm in ${closest.hours} h`, `${rain[0].title}: ${formatNumber(closest.hours)} घण्टामा ${formatNumber(closest.mm, 1)} मिमि`) : t('Dahal & Hasegawa (2008) curve', 'दाहाल र हासेगावा (२००८)'))}</div>
        </div>
        <div class="kpi-card amber">
          <div class="kpi-label">${escapeHtml(t('Heat detections, 24 h', 'ताप संकेत, २४ घण्टा'))}</div>
          <div class="kpi-value">${formatNumber(fires.total)}</div>
          <div class="kpi-note">${escapeHtml(topFire ? t(`Most in ${topFire[0]} (${topFire[1]})`, `सबैभन्दा बढी ${topFire[0]} (${toDevanagariDigits(topFire[1])})`) : 'NASA FIRMS VIIRS')}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(t('Latest incidents', 'पछिल्ला घटना'))}</div>
          <div class="kpi-value">${formatNumber(incidents.length)}</div>
          <div class="kpi-note">${escapeHtml(oldestIncident ? t(`BIPAD, since ${oldestIncident}`, `BIPAD, ${toDevanagariDigits(oldestIncident)} देखि`) : 'BIPAD')}</div>
        </div>
      </div>

      <div class="split-60-40">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${escapeHtml(t('Where it is happening', 'कहाँ के हुँदैछ'))}</h2>
            <div class="chip-row" id="lw-layers">
              ${[
                ['rivers', t('Rivers', 'नदी'), COLORS.below],
                ['rain', t('Rain', 'वर्षा'), '#394989'],
                ['fires', t('Fires', 'आगलागी'), COLORS.fire],
                ['incidents', t('Incidents', 'घटना'), COLORS.incident],
              ]
                .map(
                  ([id, label, color]) =>
                    `<button type="button" class="chip${view.layers[id] ? ' active' : ''}" aria-pressed="${view.layers[id]}" data-layer="${id}"><span class="legend-swatch" style="display:inline-block;vertical-align:-1px;margin-right:5px;background:${color}"></span>${escapeHtml(label)}</button>`
                )
                .join('')}
            </div>
          </div>
          <div id="lw-map"></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${escapeHtml(t('Rain against the landslide threshold', 'पहिरो सीमाको तुलनामा वर्षा'))}</h2>
            <button type="button" class="btn btn-sm" id="lw-rain-csv">⬇ CSV</button>
          </div>
          ${rainListHtml(rain)}
        </div>
      </div>

      <div class="card mt-2">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('River gauges, closest to warning level first', 'नदी मापन केन्द्र, सतर्कता तहको नजिकदेखि'))}</h2>
            <p class="card-subtitle">${escapeHtml(t('DHM gauges through the BIPAD portal. Levels are heights on each gauge, so compare a river with its own warning level, not with another river.', 'BIPAD मार्फत DHM मापन केन्द्र। हरेक केन्द्रको तह आफ्नै नापमा हुन्छ, त्यसैले नदीलाई आफ्नै सतर्कता तहसँग मात्र तुलना गर्नुहोस्।'))}</p>
          </div>
          <div class="flex-row">
            <input type="search" id="lw-river-search" class="search-input" value="${escapeHtml(view.riverSearch)}" placeholder="${escapeHtml(t('Search river or basin', 'नदी वा बेसिन खोज्नुहोस्'))}" aria-label="${escapeHtml(t('Search river or basin', 'नदी वा बेसिन खोज्नुहोस्'))}" />
            <button type="button" class="btn btn-sm" id="lw-river-csv">⬇ CSV</button>
          </div>
        </div>
        <div id="lw-rivers"></div>
      </div>

      <div class="card mt-2">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(t('Latest incidents reported to BIPAD', 'BIPAD मा दर्ता पछिल्ला घटना'))}</h2>
            <p class="card-subtitle">${escapeHtml(sourceLine('incidents'))}</p>
          </div>
          <a class="btn btn-sm" href="https://bipadportal.gov.np/incidents/" target="_blank" rel="noopener">BIPAD ↗</a>
        </div>
        ${incidentListHtml(incidents)}
      </div>

      <p class="text-xs text-muted mt-2">
        ${escapeHtml(
          t(
            'How to read this: gauges that have not reported for 24 hours are left out, and rain totals that no storm could produce are rejected as faults. The landslide threshold is I = 73.90 × D^-0.79 (Dahal & Hasegawa, 2008), compared with each gauge’s 1, 3, 6, 12 and 24 hour totals. Heat detections include brick kilns and burning crop stubble as well as forest fires.',
            'कसरी पढ्ने: २४ घण्टादेखि मापन नपठाएका केन्द्र हटाइएका छन्, र असम्भव वर्षा मान त्रुटि मानेर हटाइएको छ। पहिरो सीमा I = ७३.९० × D^-०.७९ (दाहाल र हासेगावा, २००८) हो, जसलाई हरेक केन्द्रको १, ३, ६, १२ र २४ घण्टाको वर्षासँग तुलना गरिएको छ। ताप संकेतमा डढेलोसँगै इँटाभट्टा र पराल जलाएको पनि पर्छ।'
          )
        )}
      </p>
    </div>
  `;

  paintRiverTable(panel, rivers);
  panel.querySelector('#lw-refresh').addEventListener('click', () => runRefresh(panel));
  panel.querySelector('#lw-river-search').addEventListener('input', (e) => {
    view.riverSearch = e.target.value;
    paintRiverTable(panel, rivers);
  });
  panel.querySelector('#lw-river-csv').addEventListener('click', () =>
    downloadCSV(
      'nepal_river_gauges_now.csv',
      rivers.map((r) => ({
        station: r.title,
        basin: r.basin,
        lat: r.lat,
        lon: r.lon,
        water_level_m: r.water_level,
        warning_level_m: r.warning_level,
        danger_level_m: r.danger_level,
        status: r.state,
        trend: r.trend,
        measured_on: r.measured_on,
      }))
    )
  );
  panel.querySelector('#lw-rain-csv').addEventListener('click', () =>
    downloadCSV(
      'nepal_rain_gauges_now.csv',
      rain.map((r) => ({
        station: r.title,
        basin: r.basin,
        lat: r.lat,
        lon: r.lon,
        rain_1h_mm: r.rain_mm['1'],
        rain_3h_mm: r.rain_mm['3'],
        rain_6h_mm: r.rain_mm['6'],
        rain_12h_mm: r.rain_mm['12'],
        rain_24h_mm: r.rain_mm['24'],
        landslide_threshold_share: r.landslide?.share.toFixed(3),
        measured_on: r.measured_on,
      }))
    )
  );

  const layerData = { rivers, rain, fires: fires.detections || [], incidents };
  const map = await createNepalMap(panel.querySelector('#lw-map'), {
    colorByDistrict: () => 'var(--bg-subtle)',
    points: mapPoints(layerData),
    showProvinceLabels: true,
    legend: mapLegend(),
  });
  panel.querySelectorAll('#lw-layers .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.layer;
      view.layers[id] = !view.layers[id];
      chip.classList.toggle('active', view.layers[id]);
      chip.setAttribute('aria-pressed', String(view.layers[id]));
      map.update({ points: mapPoints(layerData), legend: mapLegend() });
    });
  });
}

function rainListHtml(rain) {
  const wet = rain.filter((r) => (r.landslide?.mm || 0) > 0).slice(0, 8);
  if (!wet.length) {
    return `<div class="empty-state">${escapeHtml(
      rain.length
        ? t(`${rain.length} rain gauges are reporting and none has recorded rain in the last 24 hours.`, `${toDevanagariDigits(rain.length)} वर्षा केन्द्र सक्रिय छन् र पछिल्लो २४ घण्टामा कसैमा वर्षा भएको छैन।`)
        : t('No current rain readings.', 'हालको वर्षा मापन छैन।')
    )}</div>`;
  }
  return `
    <ul class="meter-list">
      ${wet
        .map((r) => {
          const { share, hours, mm } = r.landslide;
          const color = share >= 1 ? COLORS.danger : share >= 0.5 ? COLORS.warning : COLORS.below;
          return `
            <li>
              <div class="flex-between text-sm">
                <strong>${escapeHtml(r.title)}</strong>
                <span class="font-mono">${share < 0.01 ? `&lt;${formatNumber(1)}` : formatNumber(share * 100)}%</span>
              </div>
              <div class="meter-bar"><div class="meter-fill" style="width:${Math.min(100, Math.max(1, share * 100)).toFixed(1)}%;background:${color}"></div></div>
              <div class="text-xs text-muted">${escapeHtml(t(`${formatNumber(mm, 1)} mm in ${hours} h, ${formatAge(r.measured_on)}`, `${formatNumber(hours)} घण्टामा ${formatNumber(mm, 1)} मिमि, ${formatAge(r.measured_on)}`))}</div>
            </li>
          `;
        })
        .join('')}
    </ul>
    <p class="text-xs text-muted" style="margin:0.6rem 0 0">${escapeHtml(t('100% means the rain has reached the level at which landslides become likely across the Nepal Himalaya. Slopes already soaked can fail below it.', '१००% भन्नाले नेपाल हिमालयमा पहिरो जान सक्ने तहमा वर्षा पुगेको जनाउँछ। पहिले नै भिजेको भिरालो त्योभन्दा कममा पनि खस्न सक्छ।'))}</p>
  `;
}

function paintRiverTable(panel, rivers) {
  const query = view.riverSearch.trim().toLowerCase();
  const matches = query
    ? rivers.filter((r) => `${r.title} ${r.basin || ''}`.toLowerCase().includes(query))
    : rivers;
  const shown = query || view.showAllRivers ? matches : matches.slice(0, 12);
  const host = panel.querySelector('#lw-rivers');
  if (!matches.length) {
    host.innerHTML = `<div class="empty-state">${escapeHtml(query ? t('No reporting gauge matches that search.', 'खोजसँग मिल्ने सक्रिय केन्द्र छैन।') : t('No current river readings.', 'हालको नदी मापन छैन।'))}</div>`;
    return;
  }
  host.innerHTML = `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>${escapeHtml(t('Gauge', 'मापन केन्द्र'))}</th>
            <th class="num">${escapeHtml(t('From warning', 'सतर्कताबाट'))}</th>
            <th>${escapeHtml(t('Status', 'अवस्था'))}</th>
            <th>${escapeHtml(t('Trend', 'प्रवृत्ति'))}</th>
            <th class="num">${escapeHtml(t('Level (m)', 'तह (मि)'))}</th>
            <th class="num">${escapeHtml(t('Warning / danger', 'सतर्कता / खतरा'))}</th>
            <th>${escapeHtml(t('Measured', 'मापन समय'))}</th>
          </tr>
        </thead>
        <tbody>
          ${shown
            .map(
              (r) => `
              <tr>
                <td><strong>${escapeHtml(r.title)}</strong><div class="text-xs text-muted">${escapeHtml(r.basin || '')}</div></td>
                <td class="num">${escapeHtml(marginLabel(r))}</td>
                <td><span class="badge ${RIVER_BADGES[r.state]}">${escapeHtml(RIVER_LABELS[r.state]())}</span></td>
                <td style="white-space:nowrap">${escapeHtml(trendLabel(r.trend))}</td>
                <td class="num">${formatNumber(r.water_level, 2)}</td>
                <td class="num">${r.warning_level > 0 ? formatNumber(r.warning_level, 1) : '—'} / ${r.danger_level > 0 ? formatNumber(r.danger_level, 1) : '—'}</td>
                <td style="white-space:nowrap">${escapeHtml(formatAge(r.measured_on))}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>
    ${
      matches.length > shown.length
        ? `<button type="button" class="btn btn-sm mt-1" id="lw-all-rivers">${escapeHtml(t(`Show all ${matches.length} gauges`, `सबै ${toDevanagariDigits(matches.length)} केन्द्र देखाउनुहोस्`))}</button>`
        : ''
    }
  `;
  host.querySelector('#lw-all-rivers')?.addEventListener('click', () => {
    view.showAllRivers = true;
    paintRiverTable(panel, rivers);
  });
}

function incidentListHtml(incidents) {
  if (!incidents.length) return `<div class="empty-state">${escapeHtml(t('No incidents saved.', 'घटना सुरक्षित छैन।'))}</div>`;
  return `
    <ul class="incident-list">
      ${incidents
        .slice(0, 12)
        .map(
          (i) => `
          <li>
            <span class="font-mono text-xs text-muted">${escapeHtml(state.lang === 'ne' ? toDevanagariDigits((i.incident_on || '').slice(0, 10)) : (i.incident_on || '').slice(0, 10))}</span>
            <span>${escapeHtml(t(i.title, i.title_ne) || '')}</span>
            ${i.hazard_en ? `<span class="badge badge-muted">${escapeHtml(t(i.hazard_en, i.hazard_ne))}</span>` : ''}
          </li>`
        )
        .join('')}
    </ul>
  `;
}

function mapLegend() {
  const items = [];
  if (view.layers.rivers) {
    items.push({ color: COLORS.danger, label: RIVER_LABELS.danger() });
    items.push({ color: COLORS.warning, label: RIVER_LABELS.warning() });
    items.push({ color: COLORS.below, label: RIVER_LABELS.below() });
    items.push({ color: COLORS.unrated, label: RIVER_LABELS.unrated() });
  }
  if (view.layers.rain) items.push({ color: '#394989', label: t('Rain in 24 h (larger = more)', '२४ घण्टाको वर्षा (ठूलो = बढी)') });
  if (view.layers.fires) items.push({ color: COLORS.fire, label: t('Heat detection', 'ताप संकेत') });
  if (view.layers.incidents) items.push({ color: COLORS.incident, label: t('Incident', 'घटना') });
  return items;
}

function mapPoints({ rivers, rain, fires, incidents }) {
  const points = [];
  if (view.layers.rain) {
    for (const r of rain) {
      const mm = r.rain_mm['24'] || 0;
      if (mm <= 0) continue;
      points.push({
        lat: r.lat,
        lon: r.lon,
        color: '#394989',
        radius: Math.min(16, 3 + Math.sqrt(mm)),
        opacity: 0.6,
        label: r.title,
        tooltipHtml: `<strong>${escapeHtml(r.title)}</strong><br>${formatNumber(mm, 1)} mm / 24 h<br><span class="text-muted">${escapeHtml(t(`${formatNumber((r.landslide?.share || 0) * 100)}% of landslide threshold`, `पहिरो सीमाको ${formatNumber((r.landslide?.share || 0) * 100)}%`))}</span>`,
      });
    }
  }
  if (view.layers.fires) {
    for (const f of fires) {
      points.push({
        lat: f.lat,
        lon: f.lon,
        color: COLORS.fire,
        radius: Math.min(9, 3 + Math.sqrt(f.frp || 0) / 2),
        label: t('Heat detection', 'ताप संकेत'),
        tooltipHtml: `<strong>${escapeHtml(t('Heat detection', 'ताप संकेत'))}</strong><br>${escapeHtml(f.district || '')}<br><span class="text-muted">${escapeHtml(f.satellite)} · ${escapeHtml(f.acq_date)} ${escapeHtml(f.acq_time)} UTC · ${formatNumber(f.frp || 0, 1)} MW</span>`,
      });
    }
  }
  if (view.layers.incidents) {
    for (const i of incidents) {
      if (i.lat === undefined) continue;
      points.push({
        lat: i.lat,
        lon: i.lon,
        color: COLORS.incident,
        radius: 5,
        label: i.title,
        tooltipHtml: `<strong>${escapeHtml(t(i.title, i.title_ne))}</strong><br><span class="text-muted">${escapeHtml((i.incident_on || '').slice(0, 10))}</span>`,
      });
    }
  }
  if (view.layers.rivers) {
    // Most serious last, so it is drawn on top.
    for (const r of [...rivers].reverse()) {
      points.push({
        lat: r.lat,
        lon: r.lon,
        color: COLORS[r.state],
        radius: r.state === 'danger' ? 8 : r.state === 'warning' ? 7 : 4,
        label: r.title,
        tooltipHtml: `<strong>${escapeHtml(r.title)}</strong><br>${formatNumber(r.water_level, 2)} m · ${escapeHtml(marginLabel(r))} ${r.margin === null ? '' : escapeHtml(t('warning', 'सतर्कता तह'))}<br><span class="text-muted">${escapeHtml(trendLabel(r.trend))} · ${escapeHtml(formatAge(r.measured_on))}</span>`,
      });
    }
  }
  return points;
}

/* ---------- "Nepal today" on the overview ---------- */

const TODAY_PRICES = [
  ['गोलभेडा ठूलो(नेपाली)', 'Tomato', 'गोलभेडा'],
  ['आलु रातो(लाम्चो)', 'Potato', 'आलु'],
  ['प्याज सुकेको (भारतीय)', 'Onion', 'प्याज'],
  ['काउली स्थानिय', 'Cauliflower', 'काउली'],
];

const STATIONS_NE = {
  kathmandu: 'काठमाडौँ',
  pokhara: 'पोखरा',
  biratnagar: 'विराटनगर',
  nepalgunj: 'नेपालगन्ज',
  dhangadhi: 'धनगढी',
  jumla: 'जुम्ला',
  jomsom: 'जोमसोम',
  namche: 'नाम्चे बजार',
};

function todayTile({ href, label, value, note, tone = '' }) {
  return `
    <a class="today-tile ${tone}" href="${href}">
      <span class="kpi-label">${escapeHtml(label)}</span>
      <span class="kpi-value">${value}</span>
      <span class="kpi-note">${escapeHtml(note)}</span>
    </a>
  `;
}

export async function mountTodayPanel(host, ctx = {}) {
  const [hazards, weather, prices] = await Promise.allSettled([
    loadSnapshot(HAZARDS_PATH),
    loadSnapshot(WEATHER_PATH),
    loadSnapshot(PRICES_PATH),
  ]);
  if (!host.isConnected) return;
  const tiles = [];

  if (hazards.status === 'fulfilled') {
    useSnapshot(hazards.value);
    const rivers = currentOnly(ratedRivers());
    const high = rivers.filter((r) => r.state === 'danger' || r.state === 'warning');
    tiles.push(
      todayTile({
        href: '#monsoon/live',
        label: t('Rivers above warning', 'सतर्कता तहमाथिका नदी'),
        value: rivers.length ? formatNumber(high.length) : '—',
        note: rivers.length
          ? high[0]?.title || t(`${rivers.length} gauges reporting`, `${toDevanagariDigits(rivers.length)} केन्द्र सक्रिय`)
          : t('Open for current readings', 'हालको मापन हेर्नुहोस्'),
        tone: high.length ? 'alert' : '',
      }),
      todayTile({
        href: '#monsoon/live',
        label: t('Heat detections, 24 h', 'ताप संकेत, २४ घण्टा'),
        value: formatNumber(board.fires?.total ?? 0),
        note: `NASA FIRMS, ${formatAge(board.source.fires.at)}`,
      })
    );
  }

  if (weather.status === 'fulfilled') {
    const today = weather.value.stations.filter((s) => s.daily_forecast?.precipitation_sum);
    const wettest = today
      .map((s) => ({ id: s.id, name: s.name, mm: s.daily_forecast.precipitation_sum.reduce((a, b) => a + (b || 0), 0) }))
      .sort((a, b) => b.mm - a.mm)[0];
    const ktm = weather.value.stations.find((s) => s.id === 'kathmandu');
    if (wettest) {
      tiles.push(
        todayTile({
          href: '#monsoon/monsoon',
          label: t('Most rain forecast, 7 days', 'सबैभन्दा बढी वर्षा पूर्वानुमान, ७ दिन'),
          value: `${formatNumber(wettest.mm)} ${escapeHtml(t('mm', 'मिमि'))}`,
          note: t(`${wettest.name}, of 8 stations`, `${STATIONS_NE[wettest.id] || wettest.name}, ८ केन्द्रमध्ये`),
        })
      );
    }
    if (ktm?.air_quality?.us_aqi != null) {
      tiles.push(
        todayTile({
          href: '#monsoon/fire',
          label: t('Kathmandu air (US AQI)', 'काठमाडौँको हावा (US AQI)'),
          value: formatNumber(ktm.air_quality.us_aqi),
          note: t(`Modelled, ${formatAge(ktm.air_quality_fetched_utc)}`, `मोडल अनुमान, ${formatAge(ktm.air_quality_fetched_utc)}`),
          tone: ktm.air_quality.us_aqi > 150 ? 'alert' : '',
        })
      );
    }
  }

  let marketDate = null;
  if (prices.status === 'fulfilled') {
    for (const [name, en, ne] of TODAY_PRICES) {
      const now = latestPrice(prices.value, name);
      if (!now) continue;
      marketDate = now.date;
      const week = priceChange(prices.value, name, 7);
      tiles.push(
        todayTile({
          href: '#agriculture/markets',
          label: `${t(en, ne)}, ${t('NPR/kg', 'रू/केजी')}`,
          value: formatNumber(now.price),
          note: !week
            ? t('Kalimati', 'कालीमाटी')
            : Math.round(week.pct) === 0
              ? t('Same as a week ago', 'एक हप्ताअघि जति नै')
              : `${week.pct > 0 ? '▲' : '▼'} ${formatNumber(Math.abs(week.pct))}% ${t('in a week', 'एक हप्तामा')}`,
        })
      );
    }
  }

  if (!tiles.length) {
    host.remove();
    return;
  }
  host.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">${escapeHtml(t('Nepal today', 'आजको नेपाल'))}</h2>
        <p class="card-subtitle">${escapeHtml(formatBsDate(ctx.bsToday || adToBs(new Date())))}${marketDate ? ` · ${escapeHtml(t(`Kalimati prices of ${formatBsDate(adToBs(marketDate))}`, `कालीमाटी मूल्य ${formatBsDate(adToBs(marketDate))}`))}` : ''}</p>
      </div>
      <a class="btn btn-sm btn-monsoon" href="#monsoon/live">${escapeHtml(t('Open Live Watch', 'लाइभ वाच खोल्नुहोस्'))}</a>
    </div>
    <div class="today-grid">${tiles.join('')}</div>
  `;
  host.hidden = false;
}
