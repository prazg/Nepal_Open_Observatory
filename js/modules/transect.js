/**
 * Prakriti Nepal · Flagship Overview Hub & 60 m – 8,848.86 m Vertical Transect Warming Simulator
 *
 * Renders:
 *  1. Dynamic Audience-Lens Hero Banner (All / Researcher / Student / Farmer / Naturalist / Policymaker)
 *  2. 10-Card National KPI Ribbon (verified baseline indicators)
 *  3. Interactive 60 m – 8,848.86 m Himalayan Vertical Transect & Warming Simulator (Transect A vs B)
 *  4. Unified All-Nepal Multi-Layer Observatory Map (Transect + Climate Stations + IBAs + Highways + Seed Banks + Springsheds)
 *  5. Quick-Navigation Cards across all 5 Observatory Pillars
 */

import {
  loadJson,
  t,
  escapeHtml,
  formatNumber,
  downloadJSON,
  downloadCSV,
  PROVINCE_COLORS,
} from '../core/nepalCore.js';
import { mountTodayPanel } from './livewatch.js';
import { createNepalMap } from '../core/mapEngine.js';

const LENS_CONFIG = {
  all: {
    eyebrowEn: 'Prakriti Nepal · Flagship Himalayan Open Observatory',
    eyebrowNe: 'प्रकृति नेपाल · हिमाली खुला विज्ञान वेधशाला',
    titleEn: 'From 60 m Terai Floodplains to 8,848.86 m Sagarmatha — One Open Observatory for Nepal',
    titleNe: '६० मिटर केचनादेखि ८,८४८.८६ मिटर सगरमाथासम्म — नेपालको एकीकृत खुला वेधशाला',
    descEn:
      'Explore Nepal’s living vertical gradient across 77 districts, 753 local levels, and 22 protected areas: climate & monsoon thresholds, Bikram Sambat agriculture, 695+ butterflies, 892 birds, pollinators, drying springsheds, and 7-language ethnobiology.',
    descNe:
      '७७ जिल्ला, ७५३ स्थानीय तह र २२ संरक्षित क्षेत्र समेट्ने खुला डाटा मञ्च: कृषि पात्रो, मनसुन र पहिरो सीमा, ६९५+ पुतली, ८९२ चरा, परागसेचक, सुक्दै गएका पानीका मूल र ७ भाषाको जैविक-सांस्कृतिक शब्दकोश।',
    actions: [
      { hub: 'observatory', sub: 'phenology', labelEn: '🌸 Ritu Watch Phenology', labelNe: '🌸 ऋतु वाच', cls: 'btn-primary' },
      { hub: 'agriculture', sub: null, labelEn: '🌾 Agriculture & BS Calendar', labelNe: '🌾 कृषि र बजार', cls: 'btn-monsoon' },
      { hub: 'monsoon', sub: null, labelEn: '🌧 Monsoon & Landslides', labelNe: '🌧 मनसुन र विपद्', cls: 'btn-crimson' },
      { hub: 'biodiversity', sub: null, labelEn: '🦋 Biodiversity Atlas', labelNe: '🦋 जैविक विविधता', cls: 'btn' },
    ],
  },
  researcher: {
    eyebrowEn: 'Researcher Lens · Peer-Reviewed DOIs, GBIF Keys & Open Schemas',
    eyebrowNe: 'अनुसन्धानकर्ता दृष्टिकोण · सन्दर्भ DOI, GBIF र खुला डाटा',
    titleEn: 'Reproducible Himalayan Datasets, Taxon Keys & Zero-Auth Open APIs',
    titleNe: 'पुनरुत्पादन योग्य हिमाली डाटासेट, ट्याक्सन की र खुला एपीआई',
    descEn:
      'Grounded in verified citations — Devkota et al. (2024, Sci. Rep.), Timberlake et al. (2026, Nature), Shrestha et al. (2012, PLoS ONE), Dahal & Hasegawa (2008), and TU/ICIMOD inventories — with 1-click JSON/CSV downloads and CC-BY-4.0 metadata.',
    descNe:
      'प्रमाणित वैज्ञानिक अध्ययन (Devkota 2024, Timberlake 2026 Nature, Shrestha 2012, ICIMOD/TU) मा आधारित खुला JSON/CSV डाउनलोड र GBIF/Wikidata सन्दर्भहरू।',
    actions: [
      { hub: 'catalog', sub: 'datasets', labelEn: '📦 Open Data & APIs', labelNe: '📦 खुला डाटा र एपीआई', cls: 'btn-primary' },
      { hub: 'observatory', sub: 'pollinators', labelEn: '🐝 Pollinator Valuations', labelNe: '🐝 परागसेचन मूल्याङ्कन', cls: 'btn-monsoon' },
      { hub: 'observatory', sub: 'rosetta', labelEn: '🗣️ 7-Lang GBIF Rosetta', labelNe: '🗣️ ७-भाषा शब्दकोश', cls: 'btn' },
    ],
  },
  student: {
    eyebrowEn: 'Student & Educator Lens · Interactive Mountain Ecology Lab',
    eyebrowNe: 'विद्यार्थी तथा शिक्षक दृष्टिकोण · पर्वतीय पारिस्थितिकी प्रयोगशाला',
    titleEn: 'Simulate How +1 °C to +4 °C Warming Shifts Nepal’s 7 Elevation Belts',
    titleNe: '+१ °से देखि +४ °से तापक्रम वृद्धिले नेपालका ७ उचाइ पेटी कसरी सार्छ?',
    descEn:
      'Slide from Kechana Kalan (60 m) to Everest (8,848.86 m), test the 0.6 °C / 100 m lapse rate (~167 m upslope shift per +1 °C), listen to offline Himalayan soundscapes, and learn local names in 7 Nepal languages.',
    descNe:
      'केचना (६० मि) देखि सगरमाथा (८,८४८.८६ मि) सम्मको उचाइ सिम्युलेटर चलाउनुहोस्, ०.६ °से/१०० मि तापक्रम दर बुझ्नुहोस् र ७ भाषामा स्थानीय नामहरू सिक्नुहोस्।',
    actions: [
      { hub: 'observatory', sub: 'soundscapes', labelEn: '🔊 Nepal Soundscape Lab', labelNe: '🔊 नेपाल साउन्डस्केप', cls: 'btn-primary' },
      { hub: 'observatory', sub: 'phenology', labelEn: '🌸 Ritu Watch Shifts', labelNe: '🌸 ऋतु वाच', cls: 'btn-monsoon' },
      { hub: 'observatory', sub: 'rosetta', labelEn: '🗣️ 7-Language Glossary', labelNe: '🗣️ ७-भाषा शब्दकोश', cls: 'btn' },
    ],
  },
  farmer: {
    eyebrowEn: 'Farmer & Extension Lens · Elevation-Smart BS Agrometeorology',
    eyebrowNe: 'किसान तथा कृषि प्राविधिक दृष्टिकोण · उचाइअनुसार कृषि पात्रो',
    titleEn: 'Protecting Nepal’s 4.13M Farm Households: Crops, Pollinators & Springs',
    titleNe: 'नेपालका ४१.३ लाख किसान परिवारका लागि बाली, परागसेचक र मूल संरक्षण',
    descEn:
      'Track Asar 15 monsoon onset, citrus greening vector (Diaphorina citri) moving past 1,400 m, $477M/yr pollination networks, safe-spray blossom rules, Banmara weed control, and Pokhari recharge ponds.',
    descNe:
      'असार १५ रोपाइँ, १,४०० मि माथि उक्लिँदै गरेको सुन्तला रोग सार्ने कीरा, सुरक्षित विषादी तालिका, बनमारा व्यवस्थापन र पोखरी रिचार्ज गणना हेर्नुहोस्।',
    actions: [
      { hub: 'agriculture', sub: null, labelEn: '🌾 Crop Calendar & Prices', labelNe: '🌾 कृषि पात्रो र बजार', cls: 'btn-primary' },
      { hub: 'observatory', sub: 'pollinators', labelEn: '🐝 Safe-Spray & Pollinators', labelNe: '🐝 परागसेचक र सुरक्षित स्प्रे', cls: 'btn-monsoon' },
      { hub: 'observatory', sub: 'invasives', labelEn: '🌿 Banmara Playbooks', labelNe: '🌿 बनमारा नियन्त्रण', cls: 'btn-crimson' },
      { hub: 'observatory', sub: 'springsheds', labelEn: '💧 Pokhari Calculator', labelNe: '💧 पोखरी क्याल्कुलेटर', cls: 'btn' },
    ],
  },
  naturalist: {
    eyebrowEn: 'Naturalist & Birder Lens · 695+ Butterflies · 892 Birds · 9 IBAs',
    eyebrowNe: 'प्रकृतिप्रेमी तथा पक्षीविद् दृष्टिकोण · ६९५+ पुतली · ८९२ चरा',
    titleEn: 'Track Nepal’s Flagship Species Across Elevation & Season',
    titleNe: 'उचाइ र ऋतुअनुसार नेपालका प्रमुख चरा, पुतली र वन्यजन्तु अन्वेषण गर्नुहोस्',
    descEn:
      'From Bengal Floricans and Chitwan Rhinos (150 m) to Spiny Babblers, Kaiser-i-Hind butterflies (1,800–3,000 m), Danphe, and Parnassius Apollos (>4,000 m) — complete with Ritu Watch phenology and acoustic profiles.',
    descNe:
      'चितवनका गैंडा र खरमयूरदेखि काँडे भ्याकुर, कैसर-ए-हिन्द पुतली, डाँफे र हिमाली अपोलो पुतलीसम्म — ऋतु वाच र साउन्डस्केपसहित।',
    actions: [
      { hub: 'biodiversity', sub: null, labelEn: '🦋 Butterflies & Birds', labelNe: '🦋 पुतली र चरा एटलस', cls: 'btn-primary' },
      { hub: 'observatory', sub: 'soundscapes', labelEn: '🔊 Soundscape Map', labelNe: '🔊 साउन्डस्केप नक्सा', cls: 'btn-monsoon' },
      { hub: 'observatory', sub: 'phenology', labelEn: '🌸 Log Phenology Sighting', labelNe: '🌸 ऋतु अवलोकन दर्ता', cls: 'btn' },
    ],
  },
  policymaker: {
    eyebrowEn: 'Policymaker & DRR Lens · Evidence for 753 Palikas & Watersheds',
    eyebrowNe: 'नीति निर्माता तथा विपद् दृष्टिकोण · ७५३ स्थानीय तहका लागि प्रमाण',
    titleEn: 'Climate Risk, Drying Springsheds, Invasive Threats & Conservation Gains',
    titleNe: 'जलवायु जोखिम, सुक्दै गएका मूल, मिचाहा प्रजाति र संरक्षण उपलब्धि',
    descEn:
      'Synthesizes national conservation milestones (429 Tigers in 2026; 752 Rhinos in 2021) alongside urgent vulnerabilities: 74% municipalities reporting drying springs, 44% Chitwan rhino habitat Mikania infestation, and highway landslide chokepoints.',
    descNe:
      'राष्ट्रिय संरक्षण उपलब्धि (४२९ बाघ २०२६; ७५२ गैंडा २०२१) सँगै ७४% पालिकामा मूल सुक्ने समस्या, ४४% चितवनमा लहरे बनमारा र राजमार्ग पहिरो जोखिम।',
    actions: [
      { hub: 'observatory', sub: 'springsheds', labelEn: '💧 6-Step Springshed Protocol', labelNe: '💧 मूल पुनर्जीवन प्रोटोकल', cls: 'btn-primary' },
      { hub: 'monsoon', sub: null, labelEn: '🌧 Landslide Thresholds', labelNe: '🌧 मनसुन र पहिरो', cls: 'btn-crimson' },
      { hub: 'observatory', sub: 'invasives', labelEn: '🌿 National IAPS Strategy', labelNe: '🌿 मिचाहा प्रजाति नीति', cls: 'btn-monsoon' },
    ],
  },
};

function findBeltForElevation(belts, elevM) {
  const e = Number(elevM);
  return belts.find((b) => e >= b.elevMin && e <= b.elevMax) || (e < belts[0].elevMin ? belts[0] : belts[belts.length - 1]);
}

function estimateMeanTempC(elevM, warmingC = 0) {
  // Anchored to ~25.0 °C at 60 m Terai using standard 0.6 °C / 100 m lapse rate
  const base = 25.0 - ((Math.max(60, elevM) - 60) / 100) * 0.6;
  return { base, warmed: base + warmingC };
}

function renderTransectSvg(transect, belts, elevM, warmingC, shiftM) {
  const W = 820;
  const H = 365;
  const pad = { top: 26, right: 34, bottom: 42, left: 60 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const maxElev = 9000;

  const xPct = (pct) => pad.left + (pct / 100) * plotW;
  const yElev = (m) => pad.top + plotH - (Math.max(0, Math.min(maxElev, m)) / maxElev) * plotH;

  // Build shifted ecological elevation bands in background
  const bandRects = belts
    .map((b) => {
      const shiftedMin = b.elevMin === 60 ? 0 : Math.min(maxElev, b.elevMin + shiftM);
      const shiftedMax = b.id === 'nival' ? maxElev : Math.min(maxElev, b.elevMax + shiftM);
      if (shiftedMax <= shiftedMin) return '';
      const yTop = yElev(shiftedMax);
      const yBot = yElev(shiftedMin);
      const h = Math.max(1, yBot - yTop);
      return `
        <rect x="${pad.left}" y="${yTop.toFixed(1)}" width="${plotW}" height="${h.toFixed(1)}" fill="${b.color}" opacity="0.16" />
        ${h > 15 ? `<text x="${W - pad.right - 6}" y="${(yTop + h / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="${b.color}" opacity="0.9">${escapeHtml(t(b.name.split(' (')[0], b.nameNe))}</text>` : ''}
      `;
    })
    .join('');

  // Elevation grid lines
  const yTicks = [0, 1000, 2000, 3000, 4000, 5200, 7000, 8848.86];
  const gridSvg = yTicks
    .map((v) => {
      const y = yElev(v);
      const lbl = v === 8848.86 ? '8,849m' : `${v.toLocaleString('en-US')}m`;
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--border-strong)" stroke-opacity="0.45" stroke-dasharray="${v === 8848.86 ? '5,3' : '2,3'}" />
        <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="${v === 8848.86 ? '700' : '500'}" fill="var(--ink-muted)">${lbl}</text>
      `;
    })
    .join('');

  // Mountain terrain polygon from waypoints
  const wps = transect.waypoints || [];
  const profilePts = [];
  if (wps.length) {
    profilePts.push([pad.left, yElev(wps[0].elevM)]);
    wps.forEach((wp) => {
      profilePts.push([xPct(wp.distPct), yElev(wp.elevM)]);
    });
    profilePts.push([W - pad.right, yElev(wps[wps.length - 1].elevM)]);
  }
  const polyStr = [
    `${pad.left.toFixed(1)},${(pad.top + plotH).toFixed(1)}`,
    ...profilePts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`),
    `${(W - pad.right).toFixed(1)},${(pad.top + plotH).toFixed(1)}`,
  ].join(' ');
  const ridgeStr = profilePts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  // Treeline & Snowline markers (historic vs shifted)
  const histTreeline = 4000;
  const shiftTreeline = Math.min(8600, histTreeline + shiftM);
  const histSnowline = 5200;
  const shiftSnowline = Math.min(8800, histSnowline + shiftM);

  const linesOverlay = `
    <line x1="${pad.left}" y1="${yElev(histTreeline).toFixed(1)}" x2="${W - pad.right}" y2="${yElev(histTreeline).toFixed(1)}" stroke="#1b5e43" stroke-width="1.2" stroke-dasharray="4,4" opacity="0.55" />
    <line x1="${pad.left}" y1="${yElev(shiftTreeline).toFixed(1)}" x2="${W - pad.right}" y2="${yElev(shiftTreeline).toFixed(1)}" stroke="#1b5e43" stroke-width="2" stroke-dasharray="7,3" />
    <text x="${pad.left + 8}" y="${(yElev(shiftTreeline) - 4).toFixed(1)}" font-size="9.5" font-weight="750" fill="#1b5e43">${escapeHtml(t(`Treeline ~${shiftTreeline.toLocaleString('en-US')} m`, `वृक्षरेखा ~${shiftTreeline} मि`))}${shiftM > 0 ? ` (+${shiftM}m)` : ''}</text>

    <line x1="${pad.left}" y1="${yElev(histSnowline).toFixed(1)}" x2="${W - pad.right}" y2="${yElev(histSnowline).toFixed(1)}" stroke="#0f6e8c" stroke-width="1.2" stroke-dasharray="4,4" opacity="0.55" />
    <line x1="${pad.left}" y1="${yElev(shiftSnowline).toFixed(1)}" x2="${W - pad.right}" y2="${yElev(shiftSnowline).toFixed(1)}" stroke="#0f6e8c" stroke-width="2" stroke-dasharray="7,3" />
    <text x="${pad.left + 8}" y="${(yElev(shiftSnowline) - 4).toFixed(1)}" font-size="9.5" font-weight="750" fill="#0f6e8c">${escapeHtml(t(`Snowline ~${shiftSnowline.toLocaleString('en-US')} m`, `हिमरेखा ~${shiftSnowline} मि`))}${shiftM > 0 ? ` (+${shiftM}m)` : ''}</text>
  `;

  // Alpine squeeze callout band when warming > 0
  const squeezeBand =
    warmingC > 0
      ? `
      <rect x="${pad.left}" y="${yElev(shiftSnowline).toFixed(1)}" width="${plotW}" height="${Math.max(4, yElev(histSnowline) - yElev(shiftSnowline)).toFixed(1)}" fill="#c94432" opacity="0.22" />
      <text x="${(pad.left + plotW * 0.5).toFixed(1)}" y="${(yElev((histSnowline + shiftSnowline) / 2) + 3).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#b8323e">${escapeHtml(t(`Glacial / Yala Retreat Zone (+${shiftM} m snowline rise)`, `हिमनदी / याला पग्लने क्षेत्र (+${shiftM} मि)`))}</text>
    `
      : '';

  // Waypoint markers (clickable!)
  const wpSvg = wps
    .map((wp, idx) => {
      const cx = xPct(wp.distPct);
      const cy = yElev(wp.elevM);
      const labelAbove = wp.elevM < 7600;
      const ty = labelAbove ? cy - 11 : cy + 16;
      return `
        <g class="transect-wp" data-wp-elev="${wp.elevM}" style="cursor:pointer">
          <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(pad.top + plotH).toFixed(1)}" stroke="var(--ink-faint)" stroke-width="0.9" stroke-dasharray="2,3" opacity="0.55" />
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${transect.color}" stroke="#ffffff" stroke-width="1.8">
            <title>${escapeHtml(wp.name)} (${wp.elevM} m) · ~${wp.rainMm} mm/yr — Click to jump slider</title>
          </circle>
          <text x="${cx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === wps.length - 1 ? 'end' : 'middle'}" font-size="9.8" font-weight="750" fill="var(--ink)" paint-order="stroke" stroke="var(--surface)" stroke-width="3">${escapeHtml(t(wp.name, wp.nameNe))}</text>
          <text x="${cx.toFixed(1)}" y="${(pad.top + plotH + 15).toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === wps.length - 1 ? 'end' : 'middle'}" font-size="9" font-weight="600" fill="var(--ink-muted)">${wp.elevM}m</text>
          <text x="${cx.toFixed(1)}" y="${(pad.top + plotH + 27).toFixed(1)}" text-anchor="${idx === 0 ? 'start' : idx === wps.length - 1 ? 'end' : 'middle'}" font-size="8.5" fill="var(--monsoon)">${wp.rainMm}mm</text>
        </g>
      `;
    })
    .join('');

  // Active elevation cursor line
  const curY = yElev(elevM);
  const cursorSvg = `
    <line x1="${pad.left}" y1="${curY.toFixed(1)}" x2="${W - pad.right}" y2="${curY.toFixed(1)}" stroke="#b8323e" stroke-width="2.2" />
    <rect x="${(pad.left + plotW * 0.5 - 78).toFixed(1)}" y="${Math.max(pad.top + 2, curY - 21).toFixed(1)}" width="156" height="18" rx="9" fill="#b8323e" />
    <text x="${(pad.left + plotW * 0.5).toFixed(1)}" y="${Math.max(pad.top + 14, curY - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${escapeHtml(t(`Selected: ${elevM.toLocaleString('en-US')} m`, `छानिएको: ${elevM} मि`))}</text>
  `;

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(transect.name)} elevation and warming profile">
        <defs>
          <linearGradient id="himalMountainFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#e8f2f8" stop-opacity="0.92" />
            <stop offset="38%" stop-color="#5a768a" stop-opacity="0.62" />
            <stop offset="70%" stop-color="#2c6950" stop-opacity="0.52" />
            <stop offset="100%" stop-color="#b88435" stop-opacity="0.45" />
          </linearGradient>
        </defs>
        ${bandRects}
        ${gridSvg}
        ${squeezeBand}
        <polygon points="${polyStr}" fill="url(#himalMountainFill)" />
        <polyline points="${ridgeStr}" fill="none" stroke="${transect.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" />
        ${linesOverlay}
        ${wpSvg}
        ${cursorSvg}
        <text x="${pad.left + plotW / 2}" y="${H - 3}" text-anchor="middle" font-size="9.5" fill="var(--ink-faint)">${escapeHtml(t('South (Terai Lowlands)  ⟶  Mid-Hills  ⟶  High Himalaya  ⟶  North (Click any waypoint dot to inspect)', 'दक्षिण (तराई)  ⟶  मध्य पहाड  ⟶  उच्च हिमाल  ⟶  उत्तर (कुनै पनि बिन्दुमा क्लिक गर्नुहोस्)'))}</text>
      </svg>
    </div>
  `;
}

export async function renderOverviewHub(container, ctx) {
  const [transectData, springsData] = await Promise.all([
    loadJson('./data/observatory/transects.json'),
    loadJson('./data/observatory/springsheds.json'),
  ]);

  const lensId = ctx?.state?.lens || 'all';
  const lens = LENS_CONFIG[lensId] || LENS_CONFIG.all;

  // Interactive local state for simulator & multi-layer map
  const ui = {
    transectId: 'central',
    elevM: 1650,
    warmingC: 1.5,
    layers: {
      transect: true,
      climate: true,
      ibas: true,
      highways: false,
      seedBanks: false,
      springsheds: true,
    },
    selectedDistrict: null,
  };

  const kpis = [
    { val: '77 · 753 · 22', label: t('Districts · Palikas · PAs', 'जिल्ला · पालिका · संरक्षित क्षेत्र'), note: t('OCHA COD-AB / DNPWC', 'सर्वेक्षण विभाग / DNPWC'), cls: '' },
    { val: '4.13M', label: t('Farm Households', 'कृषक परिवार'), note: t('NSO National Ag Census', 'राष्ट्रिय कृषि गणना'), cls: 'amber' },
    { val: '112 d', label: t('Normal Monsoon', 'सामान्य मनसुन अवधि'), note: t('Jun 13 – Oct 2 (DHM)', 'जून १३ – अक्टोबर २'), cls: 'teal' },
    { val: '695+', label: t('Butterfly Species', 'पुतली प्रजाति'), note: t('60 m – 5,400 m gradient', '६० मि – ५,४०० मि'), cls: 'indigo' },
    { val: '892', label: t('Bird Species', 'चरा प्रजाति'), note: t('~9% of global avifauna', 'विश्वको ~९% पक्षी'), cls: '' },
    { val: '429', label: t('Royal Bengal Tigers', 'पाटे बाघ'), note: t('2026 National Survey', '२०२६ राष्ट्रिय सर्वेक्षण'), cls: 'crimson' },
    { val: '752', label: t('One-Horned Rhinos', 'एकसिङ्गे गैंडा'), note: t('2021 National Census', '२०२१ राष्ट्रिय गणना'), cls: 'amber' },
    { val: '$477M/yr', label: t('Pollination Value', 'परागसेचन मूल्य'), note: t('9% of farm revenue · Devkota 2024', 'कृषि आम्दानीको ९% · Devkota 2024'), cls: 'teal' },
    { val: '74%', label: t('Drying Springs', 'सुक्दै गएका मूल'), note: t('ICIMOD/NWCF 300 Palikas', '३०० पालिका सर्वेक्षण'), cls: 'coral' },
    { val: '>20×', label: t('Rain-Shadow Drop', 'वृष्टिछायाँ वर्षा गिरावट'), note: t('Lumle ~5,500 → Jomsom ~270mm', 'लुम्ले ५,५०० → जोमसोम २७० मि.मि.'), cls: 'indigo' },
  ];

  container.innerHTML = `
    <section class="hero-banner" aria-label="${escapeHtml(t('Observatory overview', 'वेधशाला सारांश'))}">
      <div class="hero-eyebrow">${escapeHtml(t(lens.eyebrowEn, lens.eyebrowNe))}</div>
      <h1>${escapeHtml(t(lens.titleEn, lens.titleNe))}</h1>
      <p>${escapeHtml(t(lens.descEn, lens.descNe))}</p>
      <div class="hero-actions">
        ${lens.actions
          .map(
            (a) =>
              `<button type="button" class="btn ${a.cls}" data-nav-hub="${a.hub}" data-nav-sub="${a.sub || ''}">${escapeHtml(t(a.labelEn, a.labelNe))}</button>`
          )
          .join('')}
      </div>
    </section>

    <section class="card mb-2" id="today-panel" hidden></section>

    <section class="kpi-grid kpi-grid-5" aria-label="${escapeHtml(t('National Observatory Key Indicators', 'राष्ट्रिय मुख्य सूचकहरू'))}">
      ${kpis
        .map(
          (k) => `
          <div class="kpi-card ${k.cls}">
            <div class="kpi-label">${escapeHtml(k.label)}</div>
            <div class="kpi-value">${escapeHtml(k.val)}</div>
            <div class="kpi-note">${escapeHtml(k.note)}</div>
          </div>
        `
        )
        .join('')}
    </section>

    <section class="card" id="transect-simulator-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">⛰ ${escapeHtml(t('60 m – 8,848.86 m Himalayan Vertical Transect & Warming Simulator', '६० मि – ८,८४८.८६ मि हिमाली उचाइ खण्ड र जलवायु तापक्रम सिम्युलेटर'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Interactive lapse-rate model (~0.6 °C / 100 m → ~167 m upslope isotherm shift per +1 °C warming)', 'उचाइगत तापक्रम सिम्युलेटर (~०.६ °से / १०० मि → प्रति +१ °से करिब १६७ मिटर माथि सर्ने अनुमान)'))}</p>
        </div>
        <div class="flex-row">
          <span class="badge badge-indigo">${escapeHtml(t('Exploratory Scenario Model', 'परिदृश्य सिम्युलेटर'))}</span>
          <button type="button" class="btn btn-sm" id="btn-export-transect-json">⬇ JSON</button>
          <button type="button" class="btn btn-sm" id="btn-export-belts-csv">⬇ Belts CSV</button>
        </div>
      </div>

      <div class="subnav" id="transect-switcher" style="margin-bottom:0.85rem">
        ${transectData.transects
          .map(
            (tr) => `
            <button type="button" class="subnav-btn${tr.id === ui.transectId ? ' active' : ''}" data-transect-id="${tr.id}">
              ${escapeHtml(t(tr.name, tr.nameNe))}
            </button>
          `
          )
          .join('')}
      </div>

      <p class="text-sm text-muted mb-2" id="transect-summary"></p>

      <div class="filter-bar">
        <div class="field" style="flex:1.4 1 240px">
          <label for="slider-elev">${escapeHtml(t('Elevation Cursor', 'उचाइ छनोट'))}: <strong id="val-elev" class="font-mono">1,650 m</strong></label>
          <input type="range" id="slider-elev" min="60" max="8848" step="25" value="${ui.elevM}" />
          <div class="chip-row mt-1">
            <button type="button" class="chip" data-jump-elev="60">60m Kechana</button>
            <button type="button" class="chip" data-jump-elev="150">150m Chitwan</button>
            <button type="button" class="chip" data-jump-elev="827">827m Pokhara</button>
            <button type="button" class="chip" data-jump-elev="1642">1,642m Lumle</button>
            <button type="button" class="chip" data-jump-elev="2713">2,713m Jomsom</button>
            <button type="button" class="chip" data-jump-elev="3800">3,800m Annapurna</button>
            <button type="button" class="chip" data-jump-elev="4800">4,800m Alpine</button>
            <button type="button" class="chip" data-jump-elev="8848">8,848m Everest</button>
          </div>
        </div>
        <div class="field" style="flex:1 1 220px">
          <label for="slider-warming">${escapeHtml(t('Warming Scenario', 'तापक्रम वृद्धि परिदृश्य'))}: <strong id="val-warming" class="font-mono" style="color:var(--crimson)">+1.5 °C</strong> · <span id="val-shift" class="badge badge-crimson">+251 m upslope</span></label>
          <input type="range" id="slider-warming" min="0" max="4" step="0.5" value="${ui.warmingC}" />
          <div class="chip-row mt-1">
            <button type="button" class="chip" data-jump-warm="0">+0.0°C Baseline</button>
            <button type="button" class="chip" data-jump-warm="1.5">+1.5°C Paris</button>
            <button type="button" class="chip" data-jump-warm="2.0">+2.0°C HKH Risk</button>
            <button type="button" class="chip" data-jump-warm="3.5">+3.5°C Extreme</button>
          </div>
        </div>
      </div>

      <div class="transect-stage" id="transect-svg-stage"></div>

      <div id="transect-telemetry" class="mt-2"></div>

      <div class="callout science mt-2">
        <strong>${escapeHtml(t('Scientific Note:', 'वैज्ञानिक नोट:'))}</strong>
        ${escapeHtml(transectData.meta.modelDisclaimer)}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">🗺 ${escapeHtml(t('All-Nepal Multi-Layer Observatory Map', 'नेपाल बहु-तह खुला वेधशाला नक्सा'))}</h2>
          <p class="card-subtitle">${escapeHtml(t('Overlay elevation transects, DHM climate stations, Priority IBAs, highway corridors, seed banks & springshed pilots simultaneously.', 'उचाइ खण्ड, मौसम केन्द्र, प्रमुख चरा क्षेत्र (IBA), राजमार्ग, बीउ बैंक र मूल संरक्षण पाइलट एकैसाथ हेर्नुहोस्।'))}</p>
        </div>
      </div>

      <div class="filter-bar" id="map-layer-toggles" style="align-items:center">
        <label class="chip active"><input type="checkbox" data-layer="transect" checked /> ${escapeHtml(t('Active Transect', 'सक्रिय उचाइ खण्ड'))}</label>
        <label class="chip active"><input type="checkbox" data-layer="climate" checked /> ${escapeHtml(t('Climate Stations (9)', 'मौसम केन्द्र (९)'))}</label>
        <label class="chip active"><input type="checkbox" data-layer="ibas" checked /> ${escapeHtml(t('Priority IBAs (9)', 'प्रमुख IBA (९)'))}</label>
        <label class="chip"><input type="checkbox" data-layer="highways" /> ${escapeHtml(t('Highway Corridors (4)', 'राजमार्ग कोरिडोर (४)'))}</label>
        <label class="chip"><input type="checkbox" data-layer="seedBanks" /> ${escapeHtml(t('Community Seed Banks (6)', 'सामुदायिक बीउ बैंक (६)'))}</label>
        <label class="chip active"><input type="checkbox" data-layer="springsheds" checked /> ${escapeHtml(t('Springshed Pilots (6)', 'मूल संरक्षण पाइलट (६)'))}</label>
      </div>

      <div class="split-60-40">
        <div id="overview-nepal-map"></div>
        <div class="card" style="background:var(--surface-elevated)">
          <h3 class="mb-1">📍 ${escapeHtml(t('Interactive Map Inspector', 'नक्सा विवरण'))}</h3>
          <div id="overview-map-inspector">
            <p class="text-sm text-muted">${escapeHtml(t('Hover over any marker, corridor, or district for instant telemetry. Click any of Nepal’s 77 districts to inspect its province and COD-PS baseline population, or toggle overlay checkboxes above.', 'विवरण हेर्न कुनै पनि बिन्दु वा जिल्लामा माउस लैजानुहोस्। ७७ जिल्लामध्ये कुनैमा क्लिक गरेर प्रदेश र जनसंख्या विवरण हेर्नुहोस्।'))}</p>
          </div>
          <hr style="border:none;border-top:1px solid var(--border);margin:0.85rem 0" />
          <h4 class="text-sm mb-1">${escapeHtml(t('Featured Transect Waypoints', 'प्रमुख उचाइ बिन्दुहरू'))}</h4>
          <div id="overview-wp-list" class="text-xs"></div>
        </div>
      </div>
    </section>

    <section class="mt-2">
      <h2 class="mb-1">🧭 ${escapeHtml(t('Explore All 5 Observatory Pillars', 'वेधशालाका सबै ५ मुख्य स्तम्भ अन्वेषण गर्नुहोस्'))}</h2>
      <div class="grid-3">
        <div class="card">
          <div class="flex-between mb-1"><span class="badge badge-amber">Pillar 1</span><span class="text-xs text-muted">4.13M Farm HH</span></div>
          <h3>🌾 ${escapeHtml(t('Agriculture & Markets', 'कृषि र बजार'))}</h3>
          <p class="text-sm">${escapeHtml(t('Elevation-aware Bikram Sambat crop calendars, NARC climate-resilient varieties, Kalimati seasonal trends, and pest/IPM alerts.', 'उचाइअनुसार विक्रम संवत् कृषि पात्रो, NARC बीउ जात, कालिमाटी मूल्य प्रवृत्ति र रोग-कीरा व्यवस्थापन।'))}</p>
          <button type="button" class="btn btn-sm btn-primary" data-nav-hub="agriculture">${escapeHtml(t('Open Agriculture Hub →', 'कृषि हब खोल्नुहोस् →'))}</button>
        </div>

        <div class="card">
          <div class="flex-between mb-1"><span class="badge badge-teal">Pillar 2</span><span class="text-xs text-muted">112-Day Monsoon</span></div>
          <h3>🌧 ${escapeHtml(t('Monsoon & Hazards', 'मनसुन र विपद्'))}</h3>
          <p class="text-sm">${escapeHtml(t('Live Open-Meteo 7-day forecast, AQI & river flood discharge, Dahal & Hasegawa (2008) landslide threshold simulator, and Lumle vs. Jomsom extremes.', 'प्रत्यक्ष मौसम, AQI र बाढी पूर्वानुमान, पहिरो वर्षा सीमा सिम्युलेटर र लुम्ले–जोमसोम वर्षा तुलना।'))}</p>
          <button type="button" class="btn btn-sm btn-monsoon" data-nav-hub="monsoon">${escapeHtml(t('Open Monsoon Hub →', 'मनसुन हब खोल्नुहोस् →'))}</button>
        </div>

        <div class="card">
          <div class="flex-between mb-1"><span class="badge badge-green">Pillar 3</span><span class="text-xs text-muted">695+ 🦋 · 892 🐦</span></div>
          <h3>🦋 ${escapeHtml(t('Butterflies, Birds & Wildlife', 'जैविक विविधता एटलस'))}</h3>
          <p class="text-sm">${escapeHtml(t('National species checklists, live GBIF & iNaturalist Nepal occurrences, 9 Priority IBAs, Tiger (429) & Rhino (752) baselines, and BioBlitz submission.', 'पुतली र चरा सूची, प्रत्यक्ष GBIF/iNaturalist अवलोकन, ९ प्रमुख IBA र बाघ–गैंडा संरक्षण डाटा।'))}</p>
          <button type="button" class="btn btn-sm btn-primary" data-nav-hub="biodiversity">${escapeHtml(t('Open Biodiversity Hub →', 'जैविक विविधता खोल्नुहोस् →'))}</button>
        </div>
      </div>

      <div class="split-60-40 mt-2">
        <div class="card">
          <div class="flex-between mb-1"><span class="badge badge-crimson">Pillar 4 · Cross-Disciplinary</span><span class="text-xs text-muted">6 Interactive Modules</span></div>
          <h3>🔬 ${escapeHtml(t('Cross-Disciplinary Observatory Hub', 'विशेष क्रस-डिसिप्लिनरी वेधशाला'))}</h3>
          <p class="text-sm">${escapeHtml(t('Dive into Ritu Watch phenology, Banmara invasive species, $477M/yr pollinators, drying springsheds & Pokhari calculator, 7-language Ethnobiology Rosetta Stone, and Nepal’s Open Soundscape Map.', 'ऋतु वाच, बनमारा नियन्त्रण, परागसेचक सञ्जाल, मूल संरक्षण र पोखरी क्याल्कुलेटर, ७-भाषा शब्दकोश र नेपाल साउन्डस्केप नक्सा।'))}</p>
          <div class="chip-row mt-1">
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="phenology">🌸 Ritu Watch</button>
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="invasives">🌿 Banmara IAPS</button>
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="pollinators">🐝 Pollinators</button>
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="springsheds">💧 Springsheds</button>
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="rosetta">🗣️ 7-Lang Rosetta</button>
            <button type="button" class="chip active" data-nav-hub="observatory" data-nav-sub="soundscapes">🔊 Soundscapes</button>
          </div>
        </div>

        <div class="card">
          <div class="flex-between mb-1"><span class="badge badge-indigo">Pillar 5</span><span class="text-xs text-muted">MIT · CC-BY-4.0</span></div>
          <h3>📦 ${escapeHtml(t('Open Data, APIs & Pipelines', 'खुला डाटा र एपीआई'))}</h3>
          <p class="text-sm">${escapeHtml(t('Download every curated JSON/CSV dataset, inspect CORS-verified live endpoints, cite BibTeX/CFF, and contribute community records via GitHub Issues.', 'सबै खुला डाटासेट डाउनलोड गर्नुहोस्, प्रत्यक्ष एपीआई हेर्नुहोस् र सामुदायिक डाटा योगदान गर्नुहोस्।'))}</p>
          <button type="button" class="btn btn-sm" data-nav-hub="catalog">${escapeHtml(t('Open Data Catalog →', 'डाटा क्याटलग →'))}</button>
        </div>
      </div>
    </section>
  `;

  // Filled in when its files arrive, so a slow network does not hold up the page.
  mountTodayPanel(container.querySelector('#today-panel'), ctx).catch((err) => console.warn('Today panel:', err));

  // Wire navigation buttons
  container.querySelectorAll('[data-nav-hub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hub = btn.dataset.navHub;
      const sub = btn.dataset.navSub || null;
      if (ctx && typeof ctx.navigate === 'function') ctx.navigate(hub, sub);
    });
  });

  // Wire export buttons
  container.querySelector('#btn-export-transect-json').addEventListener('click', () => {
    downloadJSON('nepal_himalayan_transects.json', transectData);
  });
  container.querySelector('#btn-export-belts-csv').addEventListener('click', () => {
    const rows = transectData.belts.map((b) => ({
      id: b.id,
      name: b.name,
      nameNe: b.nameNe,
      elevMinM: b.elevMin,
      elevMaxM: b.elevMax,
      meanTempC: b.meanTempC,
      rainfallBandMm: b.rainfallBandMm,
      stapleCrops: b.stapleCrops.join('; '),
      butterflies: b.butterflies.join('; '),
      birds: b.birds.join('; '),
      mammals: b.mammals.join('; '),
      hazards: b.hazards.join('; '),
      warmingAlert: b.warmingAlert,
    }));
    downloadCSV('nepal_elevation_belts.csv', rows);
  });

  // Mount unified multi-layer map
  const mapEl = container.querySelector('#overview-nepal-map');
  const inspectorEl = container.querySelector('#overview-map-inspector');
  const wpListEl = container.querySelector('#overview-wp-list');

  let mapApi = null;

  function buildMapOverlays() {
    const activeTr = transectData.transects.find((tr) => tr.id === ui.transectId) || transectData.transects[0];
    const points = [];
    const lines = [];
    const legend = [];

    if (ui.layers.transect) {
      lines.push({
        coords: activeTr.coords,
        label: activeTr.name,
        color: activeTr.color,
        width: 3.4,
        dashed: false,
        tooltipHtml: `<strong>${escapeHtml(t(activeTr.name, activeTr.nameNe))}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(t('Peak:', 'शिखर:'))} ${formatNumber(activeTr.maxPeakM)} m</span>`,
      });
      activeTr.waypoints.forEach((wp) => {
        points.push({
          lat: wp.lat,
          lon: wp.lon,
          label: wp.name,
          color: activeTr.color,
          radius: 5.5,
          showLabel: true,
          tooltipHtml: `<strong>⛰ ${escapeHtml(t(wp.name, wp.nameNe))}</strong><br>${formatNumber(wp.elevM)} m · ~${formatNumber(wp.rainMm)} mm/yr<br><span style="color:var(--ink-muted)">${escapeHtml(wp.note)}</span>`,
          onClick: () => {
            ui.elevM = Math.min(8848, Math.max(60, wp.elevM));
            container.querySelector('#slider-elev').value = ui.elevM;
            updateSimulator();
          },
        });
      });
      legend.push({ color: activeTr.color, label: t('Active Transect', 'सक्रिय उचाइ खण्ड') });
    }

    if (ui.layers.climate) {
      transectData.mapLayers.climateStations.forEach((st) => {
        points.push({
          lat: st.lat,
          lon: st.lon,
          label: st.name,
          color: '#0f6e8c',
          radius: 4.8,
          tooltipHtml: `<strong>🌦 ${escapeHtml(st.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(st.detail)}</span>`,
        });
      });
      legend.push({ color: '#0f6e8c', label: t('Climate Stations', 'मौसम केन्द्र') });
    }

    if (ui.layers.ibas) {
      transectData.mapLayers.priorityIBAs.forEach((iba) => {
        points.push({
          lat: iba.lat,
          lon: iba.lon,
          label: iba.name,
          color: '#1b5e43',
          radius: 5.2,
          tooltipHtml: `<strong>🐦 ${escapeHtml(iba.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(iba.detail)}</span>`,
        });
      });
      legend.push({ color: '#1b5e43', label: t('Priority IBAs', 'प्रमुख IBA') });
    }

    if (ui.layers.highways) {
      transectData.mapLayers.highwayCorridors.forEach((hw) => {
        lines.push({
          coords: hw.coords,
          label: hw.name,
          color: hw.color,
          width: 2.5,
          dashed: true,
          tooltipHtml: `<strong>🛣 ${escapeHtml(hw.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(hw.detail)}</span>`,
        });
      });
      legend.push({ color: '#c94432', label: t('Highway Corridors', 'राजमार्ग कोरिडोर') });
    }

    if (ui.layers.seedBanks) {
      transectData.mapLayers.seedBanks.forEach((sb) => {
        points.push({
          lat: sb.lat,
          lon: sb.lon,
          label: sb.name,
          color: '#b86f09',
          radius: 5,
          tooltipHtml: `<strong>🌾 ${escapeHtml(sb.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(sb.detail)}</span>`,
        });
      });
      legend.push({ color: '#b86f09', label: t('Seed Banks', 'सामुदायिक बीउ बैंक') });
    }

    if (ui.layers.springsheds) {
      springsData.pilotClusters.forEach((sp) => {
        points.push({
          lat: sp.lat,
          lon: sp.lon,
          label: sp.district,
          color: '#394989',
          radius: 5.2,
          tooltipHtml: `<strong>💧 ${escapeHtml(sp.district)} (${escapeHtml(sp.site)})</strong><br>${formatNumber(sp.elevM)} m · ~${formatNumber(sp.sourcesMapped)} springs<br><span style="color:var(--ink-muted)">${escapeHtml(sp.summary)}</span>`,
          onClick: () => {
            inspectorEl.innerHTML = `
              <div class="badge badge-indigo mb-1">${escapeHtml(t('Springshed Pilot', 'मूल संरक्षण पाइलट'))}</div>
              <div><strong>${escapeHtml(sp.district)} — ${escapeHtml(sp.site)}</strong></div>
              <p class="text-xs text-muted mt-1">${escapeHtml(sp.summary)}</p>
              <button type="button" class="btn btn-sm btn-primary" id="inspect-goto-springs">${escapeHtml(t('Open Springshed Revival →', 'मूल संरक्षण खोल्नुहोस् →'))}</button>
            `;
            inspectorEl.querySelector('#inspect-goto-springs')?.addEventListener('click', () => {
              ctx.navigate('observatory', 'springsheds');
            });
          },
        });
      });
      legend.push({ color: '#394989', label: t('Springshed Pilots', 'मूल संरक्षण पाइलट') });
    }

    return { points, lines, legend };
  }

  function updateSimulator() {
    const activeTr = transectData.transects.find((tr) => tr.id === ui.transectId) || transectData.transects[0];
    const shiftM = Math.round(ui.warmingC * transectData.meta.upslopeShiftMPerDegC);
    const currentBelt = findBeltForElevation(transectData.belts, ui.elevM);
    const analogElev = Math.max(60, ui.elevM - shiftM);
    const analogBelt = findBeltForElevation(transectData.belts, analogElev);
    const temps = estimateMeanTempC(ui.elevM, ui.warmingC);

    container.querySelector('#transect-summary').textContent = t(activeTr.summary, activeTr.summaryNe);
    container.querySelector('#val-elev').textContent = `${formatNumber(ui.elevM)} m`;
    container.querySelector('#val-warming').textContent = `+${ui.warmingC.toFixed(1)} °C`;
    container.querySelector('#val-shift').textContent =
      shiftM > 0
        ? t(`+${formatNumber(shiftM)} m upslope`, `+${formatNumber(shiftM)} मि माथि`)
        : t('Baseline (0 m shift)', 'आधारभूत (० मि)');

    const stage = container.querySelector('#transect-svg-stage');
    stage.innerHTML = renderTransectSvg(activeTr, transectData.belts, ui.elevM, ui.warmingC, shiftM);

    // Clickable waypoint dots inside SVG
    stage.querySelectorAll('.transect-wp').forEach((g) => {
      g.addEventListener('click', () => {
        ui.elevM = Math.min(8848, Math.max(60, Number(g.dataset.wpElev) || 1650));
        container.querySelector('#slider-elev').value = ui.elevM;
        updateSimulator();
      });
    });

    // Dynamic targeted warming alerts based on elevation & warming
    const dynamicAlerts = [];
    if (ui.elevM >= 1200 && ui.elevM <= 2100 && ui.warmingC >= 1.0) {
      dynamicAlerts.push(
        t(
          'Citrus Greening vector (Diaphorina citri) pushes past 1,400 m into core Suntala mandarin zones; warmer winters bring Lali Gurans into bloom earlier.',
          'सिट्रस ग्रिनिङ सार्ने कीरा (Diaphorina citri) १,४०० मिटरमाथि सुन्तला क्षेत्रमा प्रवेश; लालीगुराँस र काफल १५–३० दिन छिटो फुल्दै।'
        )
      );
    }
    if (ui.elevM >= 400 && ui.elevM <= 2900 && ui.warmingC >= 0.5) {
      dynamicAlerts.push(
        t(
          `Invasive creep: Mikania micrantha (to ~${1200 + shiftM} m) and Ageratina adenophora (to ~${2600 + shiftM} m) expand into disturbed forest edges.`,
          `मिचाहा प्रजाति विस्तार: लहरे बनमारा (~${1200 + shiftM} मि) र कालो बनमारा (~${2600 + shiftM} मि) सम्म उक्लिने जोखिम।`
        )
      );
    }
    if (ui.elevM >= 3800 && ui.warmingC >= 1.0) {
      dynamicAlerts.push(
        t(
          `Mountaintop Extinction Squeeze: Parnassius Apollo butterflies, Snow Leopard alpine meadows & benchmark Yala Glacier (Langtang) shrink sharply as the snowline climbs ~${shiftM} m.`,
          `उच्च हिमाली संकट: अपोलो पुतली, हिउँ चितुवाको अल्पाइन पाटन र याला हिमनदी हिमरेखा ~${shiftM} मि माथि सर्दा खुम्चिँदै।`
        )
      );
    }

    const beltShifted = ui.warmingC > 0 && analogBelt.id !== currentBelt.id;

    container.querySelector('#transect-telemetry').innerHTML = `
      <div class="callout ${ui.warmingC >= 2.0 ? 'danger' : ui.warmingC > 0 ? 'warn' : 'science'}">
        <strong>${escapeHtml(t('Active Ecological Belt:', 'हालको पारिस्थितिक क्षेत्र:'))}</strong>
        <span class="badge" style="background:${currentBelt.color};color:#fff;margin-left:0.3rem">${escapeHtml(t(currentBelt.name, currentBelt.nameNe))} (${currentBelt.elevMin}–${currentBelt.elevMax} m)</span>
        ${
          ui.warmingC > 0
            ? `<br/><strong>${escapeHtml(t(`Under +${ui.warmingC.toFixed(1)} °C Warming:`, `+${ui.warmingC.toFixed(1)} °से तापक्रम वृद्धिमा:`))}</strong>
               ${escapeHtml(
                 t(
                   `Isotherms climb ~${shiftM} m upslope — thermal conditions at ${ui.elevM.toLocaleString('en-US')} m shift toward today's ${analogElev.toLocaleString('en-US')} m climate (${analogBelt.name}).`,
                   `तापक्रम रेखा ~${shiftM} मि माथि सर्छ — ${ui.elevM} मि उचाइको मौसम आजको ${analogElev} मि (${analogBelt.nameNe}) जस्तै बन्छ।`
                 )
               )}
               ${beltShifted ? `<span class="badge badge-crimson" style="margin-left:0.35rem">${escapeHtml(t('Belt Crossover!', 'पेटी रूपान्तरण!'))}</span>` : ''}`
            : ''
        }
      </div>

      <div class="grid-4 mt-1">
        <div class="card" style="padding:0.9rem;border-top:3px solid ${currentBelt.color}">
          <div class="kpi-label">${escapeHtml(t('Climate & Rainfall', 'तापक्रम र वर्षा'))}</div>
          <div class="mt-1 text-sm">
            <strong>${escapeHtml(t('Est. Mean Temp:', 'अनुमानित औसत तापक्रम:'))}</strong><br/>
            <span class="font-mono">${temps.base.toFixed(1)} °C</span>
            ${ui.warmingC > 0 ? ` → <strong class="font-mono" style="color:var(--crimson)">${temps.warmed.toFixed(1)} °C</strong>` : ''}
          </div>
          <div class="mt-1 text-xs text-muted">
            <strong>${escapeHtml(t('Rainfall Band:', 'वर्षा दायरा:'))}</strong><br/>${escapeHtml(currentBelt.rainfallBandMm)}
          </div>
        </div>

        <div class="card" style="padding:0.9rem;border-top:3px solid var(--amber)">
          <div class="kpi-label">${escapeHtml(t('Staple Crops & Livelihoods', 'प्रमुख बाली र जीविकोपार्जन'))}</div>
          <ul style="margin:0.45rem 0 0;padding-left:1.1rem;font-size:0.8rem;color:var(--ink-muted)">
            ${currentBelt.stapleCrops.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
          </ul>
        </div>

        <div class="card" style="padding:0.9rem;border-top:3px solid var(--pine)">
          <div class="kpi-label">${escapeHtml(t('Flagship Fauna', 'प्रमुख जैविक विविधता'))}</div>
          <div class="text-xs mt-1"><strong>🦋 ${escapeHtml(t('Butterflies:', 'पुतली:'))}</strong> <span class="text-muted">${escapeHtml(currentBelt.butterflies.slice(0, 3).join(' · '))}</span></div>
          <div class="text-xs mt-1"><strong>🐦 ${escapeHtml(t('Birds:', 'चरा:'))}</strong> <span class="text-muted">${escapeHtml(currentBelt.birds.slice(0, 3).join(' · '))}</span></div>
          <div class="text-xs mt-1"><strong>🐾 ${escapeHtml(t('Mammals:', 'स्तनधारी:'))}</strong> <span class="text-muted">${escapeHtml(currentBelt.mammals.slice(0, 3).join(' · '))}</span></div>
        </div>

        <div class="card" style="padding:0.9rem;border-top:3px solid var(--coral)">
          <div class="kpi-label">${escapeHtml(t('Hazards & Warming Alert', 'जोखिम र जलवायु चेतावनी'))}</div>
          <p class="text-xs mt-1" style="color:var(--ink)">${escapeHtml(currentBelt.warmingAlert)}</p>
          ${dynamicAlerts.map((al) => `<p class="text-xs" style="color:var(--crimson);font-weight:600;margin-top:0.35rem">⚠ ${escapeHtml(al)}</p>`).join('')}
          <div class="text-xs text-muted mt-1"><strong>${escapeHtml(t('Key Hazards:', 'प्रमुख जोखिम:'))}</strong> ${escapeHtml(currentBelt.hazards.join(' · '))}</div>
        </div>
      </div>
    `;

    // Sync transect waypoint list & map overlay
    wpListEl.innerHTML = activeTr.waypoints
      .map(
        (wp) =>
          `<div class="flex-between" style="padding:0.28rem 0;border-bottom:1px solid var(--border)">
            <span><strong>${escapeHtml(t(wp.name, wp.nameNe))}</strong></span>
            <span class="font-mono text-muted">${formatNumber(wp.elevM)} m · ${formatNumber(wp.rainMm)} mm</span>
          </div>`
      )
      .join('');

    if (mapApi) {
      mapApi.update(buildMapOverlays());
    }
  }

  // Wire transect switcher
  container.querySelectorAll('[data-transect-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.transectId = btn.dataset.transectId;
      container.querySelectorAll('[data-transect-id]').forEach((b) => b.classList.toggle('active', b.dataset.transectId === ui.transectId));
      updateSimulator();
    });
  });

  // Wire elevation & warming sliders + chips
  const elevSlider = container.querySelector('#slider-elev');
  const warmSlider = container.querySelector('#slider-warming');
  elevSlider.addEventListener('input', () => {
    ui.elevM = Number(elevSlider.value);
    updateSimulator();
  });
  warmSlider.addEventListener('input', () => {
    ui.warmingC = Number(warmSlider.value);
    updateSimulator();
  });

  container.querySelectorAll('[data-jump-elev]').forEach((c) => {
    c.addEventListener('click', () => {
      ui.elevM = Number(c.dataset.jumpElev);
      elevSlider.value = ui.elevM;
      updateSimulator();
    });
  });
  container.querySelectorAll('[data-jump-warm]').forEach((c) => {
    c.addEventListener('click', () => {
      ui.warmingC = Number(c.dataset.jumpWarm);
      warmSlider.value = ui.warmingC;
      updateSimulator();
    });
  });

  // Wire multi-layer map checkboxes
  container.querySelectorAll('#map-layer-toggles input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      ui.layers[cb.dataset.layer] = cb.checked;
      cb.closest('.chip')?.classList.toggle('active', cb.checked);
      if (mapApi) mapApi.update(buildMapOverlays());
    });
  });

  // Initial simulator paint + map mount
  updateSimulator();

  const initialOverlays = buildMapOverlays();
  mapApi = await createNepalMap(mapEl, {
    colorByDistrict: (p) => PROVINCE_COLORS[p.province] || '#dce3df',
    points: initialOverlays.points,
    lines: initialOverlays.lines,
    legend: initialOverlays.legend,
    onDistrictClick: (props, centroid) => {
      ui.selectedDistrict = props.name;
      inspectorEl.innerHTML = `
        <div class="badge badge-green mb-1">${escapeHtml(props.province)} Province</div>
        <div style="font-size:1.05rem"><strong>${escapeHtml(props.name)} District</strong></div>
        <div class="text-xs text-muted mt-1">
          P-Code: <code class="font-mono">${escapeHtml(props.pcode || '—')}</code><br/>
          ${props.pop ? `${escapeHtml(t('COD-PS Population:', 'जनसंख्या (COD-PS):'))} <strong>${formatNumber(props.pop)}</strong><br/>` : ''}
          ${escapeHtml(t('Centroid:', 'केन्द्रबिन्दु:'))} <span class="font-mono">${centroid[1].toFixed(3)}°N, ${centroid[0].toFixed(3)}°E</span>
        </div>
        <div class="flex-row mt-2">
          <button type="button" class="btn btn-sm btn-primary" id="dist-goto-monsoon">${escapeHtml(t('Monsoon Watch →', 'मनसुन हेर्नुहोस् →'))}</button>
          <button type="button" class="btn btn-sm" id="dist-goto-agri">${escapeHtml(t('Agri Calendar →', 'कृषि पात्रो →'))}</button>
        </div>
      `;
      inspectorEl.querySelector('#dist-goto-monsoon')?.addEventListener('click', () => ctx.navigate('monsoon'));
      inspectorEl.querySelector('#dist-goto-agri')?.addEventListener('click', () => ctx.navigate('agriculture'));
    },
  });
}
