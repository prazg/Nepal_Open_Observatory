/**
 * Prakriti Nepal · Application Shell & Hash Router
 */

import {
  state,
  updateState,
  onStateChange,
  t,
  adToBs,
  formatBsDate,
  AUDIENCE_LENSES,
  escapeHtml,
} from './core/nepalCore.js';

import { renderOverviewHub } from './modules/transect.js';
import { renderAgricultureHub } from './modules/agriculture.js';
import { renderMonsoonHub } from './modules/monsoon.js';
import { renderBiodiversityHub } from './modules/biodiversity.js';
import { renderObservatoryHub } from './modules/observatory.js';
import { renderCatalogHub } from './modules/catalog.js';

const HUBS = [
  { id: 'overview', icon: '⛰', en: 'Overview & Transect', ne: 'सारांश र उचाइ खण्ड', render: renderOverviewHub },
  { id: 'agriculture', icon: '🌾', en: 'Agriculture & Markets', ne: 'कृषि र बजार', render: renderAgricultureHub },
  { id: 'monsoon', icon: '🌧', en: 'Monsoon & Hazards', ne: 'मनसुन र विपद्', render: renderMonsoonHub },
  { id: 'biodiversity', icon: '🦋', en: 'Butterflies, Birds & Wildlife', ne: 'जैविक विविधता', render: renderBiodiversityHub },
  { id: 'observatory', icon: '🔬', en: 'Cross-Disciplinary Observatory', ne: 'विशेष अन्वेषण', render: renderObservatoryHub },
  { id: 'catalog', icon: '📦', en: 'Open Data, APIs & Pipelines', ne: 'खुला डाटा र एपीआई', render: renderCatalogHub },
];

const mainEl = document.getElementById('app-main');
const navEl = document.getElementById('hub-nav');
const lensSelect = document.getElementById('lens-select');
const langBtn = document.getElementById('lang-toggle');
const themeBtn = document.getElementById('theme-toggle');
const bsText = document.getElementById('bs-date-text');
const brandNameEl = document.getElementById('brand-name');
const brandTaglineEl = document.getElementById('brand-tagline');
const lensLabelEl = document.getElementById('lens-label');

const bsToday = adToBs(new Date());
let currentSubTab = null;

function parseHash() {
  const raw = (window.location.hash || '#overview').replace(/^#/, '');
  const [hubId, subTab] = raw.split('/');
  const valid = HUBS.find((h) => h.id === hubId);
  return {
    hubId: valid ? valid.id : 'overview',
    subTab: subTab || null,
  };
}

export function navigate(hubId, subTab = null) {
  const nextHash = subTab ? `#${hubId}/${subTab}` : `#${hubId}`;
  if (window.location.hash !== nextHash) {
    window.location.hash = nextHash;
  } else {
    currentSubTab = subTab;
    renderCurrentHub();
  }
}

function renderChrome() {
  document.documentElement.setAttribute('data-theme', state.theme);
  brandNameEl.textContent = t('Prakriti Nepal', 'प्रकृति नेपाल');
  brandTaglineEl.textContent = t(
    '60 m – 8,848.86 m · Open Agriculture, Monsoon, Biodiversity & Himalayan Commons',
    '६० मि – ८,८४८.८६ मि · कृषि, मनसुन, जैविक विविधता र हिमाली खुला वेधशाला'
  );
  lensLabelEl.textContent = t('Lens:', 'दृष्टिकोण:');
  bsText.textContent = formatBsDate(bsToday, state.lang);
  langBtn.textContent = state.lang === 'en' ? 'नेपाली' : 'English';
  themeBtn.textContent = state.theme === 'light' ? '☾ Dark' : '☀ Light';

  lensSelect.innerHTML = AUDIENCE_LENSES.map(
    (l) => `<option value="${l.id}" ${state.lens === l.id ? 'selected' : ''}>${escapeHtml(t(l.en, l.ne))}</option>`
  ).join('');

  navEl.innerHTML = HUBS.map(
    (h) => `
      <button type="button" class="hub-tab${state.activeHub === h.id ? ' active' : ''}" data-hub="${h.id}">
        <span aria-hidden="true">${h.icon}</span>
        <span>${escapeHtml(t(h.en, h.ne))}</span>
      </button>
    `
  ).join('');

  navEl.querySelectorAll('.hub-tab').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.hub));
  });
}

let renderToken = 0;

async function renderCurrentHub() {
  const myToken = ++renderToken;
  const hub = HUBS.find((h) => h.id === state.activeHub) || HUBS[0];
  renderChrome();
  mainEl.innerHTML = `<div class="card"><p class="text-muted">${escapeHtml(t(`Loading ${hub.en}…`, `${hub.ne} लोड हुँदैछ…`))}</p></div>`;

  try {
    await hub.render(mainEl, {
      navigate,
      subTab: currentSubTab,
      state,
      bsToday,
    });
    if (myToken !== renderToken) return;
  } catch (err) {
    console.error('Hub render error:', err);
    if (myToken !== renderToken) return;
    mainEl.innerHTML = `
      <div class="callout danger">
        <strong>${escapeHtml(t('Module load issue', 'मोड्युल लोड समस्या'))}:</strong>
        ${escapeHtml(err.message || String(err))}
      </div>
    `;
  }
}

function handleRoute() {
  const { hubId, subTab } = parseHash();
  currentSubTab = subTab;
  state.activeHub = hubId;
  renderCurrentHub();
}

// Wire controls
document.getElementById('brand-home').addEventListener('click', () => navigate('overview'));
document.getElementById('brand-home').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') navigate('overview');
});
lensSelect.addEventListener('change', (e) => updateState({ lens: e.target.value }));
langBtn.addEventListener('click', () => updateState({ lang: state.lang === 'en' ? 'ne' : 'en' }));
themeBtn.addEventListener('click', () => updateState({ theme: state.theme === 'light' ? 'dark' : 'light' }));

onStateChange(() => {
  renderCurrentHub();
});

window.addEventListener('hashchange', handleRoute);

// Register PWA Service Worker (gracefully ignored on file://)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Initial boot
document.documentElement.setAttribute('data-theme', state.theme);
handleRoute();
