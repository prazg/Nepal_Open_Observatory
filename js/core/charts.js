/**
 * Prakriti Nepal · Zero-Dependency Responsive SVG Chart Library
 *
 * Crisp vector charts with native OS Devanagari support and zero CDN dependencies:
 *  - renderLineChart: multi-series trends + horizontal reference thresholds
 *  - renderTimeSeriesChart: one value over real time, with uneven gaps shown as uneven
 *  - renderBarChart: horizontal / vertical comparative bars
 *  - renderElevationRangeChart: 60m–5,500m Nepal altitudinal band visualizer
 *  - renderCalendarHeatmap: 12-month Bikram Sambat / Gregorian matrix
 *  - renderLandslideIDChart: Dahal & Hasegawa (2008) I = 73.90 * D^-0.79 log-log threshold
 *  - renderBipartiteNetwork: interactive Pollinator <-> Mountain Crop network
 */

import { escapeHtml } from './nepalCore.js';

/** A round step (1, 2, 2.5 or 5 times a power of ten) giving about `count` gridlines up to `max`. */
function niceStep(max, count) {
  const rough = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough);
}

export function renderLineChart({
  labels = [],
  series = [],
  referenceLines = [],
  width = 680, // pass the container's width to keep labels readable on a phone
  height = 250,
  yLabel = '',
  unit = '',
  band = null, // { low: [], high: [], color, label } drawn behind the lines
} = {}) {
  const W = width;
  const H = height;
  const pad = { top: 20, right: 24, bottom: 38, left: 54 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const allVals = [
    ...series.flatMap((s) => s.values.filter((v) => Number.isFinite(v))),
    ...referenceLines.map((r) => r.value),
    ...(band ? band.high.filter((v) => Number.isFinite(v)) : []),
  ];
  const minY = 0;
  const yStep = niceStep(Math.max(10, ...allVals) * 1.05, 4);
  const maxY = Math.ceil((Math.max(10, ...allVals) * 1.05) / yStep) * yStep;

  const xPos = (i) =>
    labels.length > 1 ? pad.left + (i / (labels.length - 1)) * plotW : pad.left + plotW / 2;
  const yPos = (v) => pad.top + plotH - ((v - minY) / (maxY - minY)) * plotH;

  // Grid & Y ticks
  let gridSvg = '';
  for (let val = 0; val <= maxY + yStep / 2; val += yStep) {
    const y = yPos(val);
    gridSvg += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-dasharray="3,3" />`;
    gridSvg += `<text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--ink-faint)">${Math.round(val)}${unit}</text>`;
  }

  // X ticks
  const step = Math.max(1, Math.ceil(labels.length / 12));
  let xSvg = '';
  labels.forEach((lbl, i) => {
    if (i % step === 0 || i === labels.length - 1) {
      xSvg += `<text x="${xPos(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="var(--ink-muted)">${escapeHtml(lbl)}</text>`;
    }
  });

  // Reference lines
  const refSvg = referenceLines
    .map((r) => {
      const y = yPos(r.value);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="${r.color || '#c94432'}" stroke-width="1.6" stroke-dasharray="6,4" />
        <text x="${W - pad.right - 4}" y="${(y - 5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="${r.color || '#c94432'}">${escapeHtml(r.label)}</text>
      `;
    })
    .join('');

  let bandSvg = '';
  if (band) {
    const known = band.high.map((v, i) => i).filter((i) => Number.isFinite(band.high[i]) && Number.isFinite(band.low[i]));
    const upper = known.map((i) => `${xPos(i).toFixed(1)},${yPos(band.high[i]).toFixed(1)}`);
    const lower = known.map((i) => `${xPos(i).toFixed(1)},${yPos(band.low[i]).toFixed(1)}`).reverse();
    if (known.length > 1) bandSvg = `<polygon points="${[...upper, ...lower].join(' ')}" fill="${band.color}" opacity="0.14" />`;
  }

  // Series paths
  const seriesSvg = series
    .map((s) => {
      const pts = s.values
        .map((v, i) => (Number.isFinite(v) ? `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}` : null))
        .filter(Boolean);
      if (!pts.length) return '';
      const areaPts = s.fill
        ? `${pad.left},${pad.top + plotH} ${pts.join(' ')} ${xPos(s.values.length - 1).toFixed(1)},${pad.top + plotH}`
        : '';
      const dots = s.values
        .map((v, i) =>
          Number.isFinite(v)
            ? `<circle cx="${xPos(i).toFixed(1)}" cy="${yPos(v).toFixed(1)}" r="3.4" fill="${s.color || 'var(--pine)'}"><title>${escapeHtml(s.name)} (${escapeHtml(labels[i])}): ${v}${unit}</title></circle>`
            : ''
        )
        .join('');
      return `
        ${areaPts ? `<polygon points="${areaPts}" fill="${s.color || 'var(--pine)'}" opacity="0.12" />` : ''}
        <polyline points="${pts.join(' ')}" fill="none" stroke="${s.color || 'var(--pine)'}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
        ${dots}
      `;
    })
    .join('');

  const legend = series
    .map(
      (s) =>
        `<span class="legend-item"><span class="legend-swatch" style="background:${s.color || 'var(--pine)'}"></span>${escapeHtml(s.name)}</span>`
    )
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(yLabel || 'Line chart')}">
        ${gridSvg}
        ${bandSvg}
        ${refSvg}
        ${seriesSvg}
        ${xSvg}
        ${yLabel ? `<text x="12" y="${pad.top + plotH / 2}" transform="rotate(-90 12 ${pad.top + plotH / 2})" text-anchor="middle" font-size="10.5" fill="var(--ink-faint)">${escapeHtml(yLabel)}</text>` : ''}
      </svg>
      ${series.length > 1 ? `<div class="flex-row text-xs text-muted mt-1">${legend}</div>` : ''}
    </div>
  `;
}

/**
 * One value over time on a true time axis, so uneven gaps between dates look uneven.
 *  - points: [{ date: 'YYYY-MM-DD', value }], oldest first; gaps over `maxGapDays` break the line
 *  - ticks:  [{ date, label }]
 */
export function renderTimeSeriesChart({
  points = [],
  ticks = [],
  color = 'var(--pine)',
  width = 500,
  height = 260,
  label = '',
  unit = '',
  maxGapDays = 35,
} = {}) {
  if (points.length < 2) return '<div class="empty-state">—</div>';
  const W = width;
  const pad = { top: 14, right: 12, bottom: 28, left: 38 };
  const plotW = W - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const time = (d) => Date.parse(d);
  const t0 = time(points[0].date);
  const t1 = time(points[points.length - 1].date);
  const top = Math.max(...points.map((p) => p.value)) * 1.08;
  const x = (d) => pad.left + ((time(d) - t0) / (t1 - t0)) * plotW;
  const y = (v) => pad.top + plotH - (v / top) * plotH;

  const step = niceStep(top, 4);
  let grid = '';
  for (let v = 0; v <= top; v += step) {
    grid += `<line x1="${pad.left}" x2="${W - pad.right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--border)" />
      <text x="${pad.left - 7}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--ink-muted)">${v}</text>`;
  }
  const tickSvg = ticks
    .filter((k) => time(k.date) >= t0 && time(k.date) <= t1)
    .map(
      (k) => `<line x1="${x(k.date).toFixed(1)}" x2="${x(k.date).toFixed(1)}" y1="${pad.top}" y2="${pad.top + plotH}" stroke="var(--border)" stroke-dasharray="2,3" />
      <text x="${(x(k.date) + 4).toFixed(1)}" y="${height - 10}" font-size="10.5" fill="var(--ink-muted)">${escapeHtml(k.label)}</text>`
    )
    .join('');

  let path = '';
  points.forEach((p, i) => {
    const gap = i > 0 && time(p.date) - time(points[i - 1].date) > maxGapDays * 86400000;
    path += `${i === 0 || gap ? 'M' : 'L'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`;
  });
  const last = points[points.length - 1];
  const hits = points
    .map(
      (p) =>
        `<circle cx="${x(p.date).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="5" fill="transparent"><title>${escapeHtml(p.title || p.date)}: ${p.value}${escapeHtml(unit)}</title></circle>`
    )
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${escapeHtml(label)}">
        ${grid}${tickSvg}
        <path d="${path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" />
        <circle cx="${x(last.date).toFixed(1)}" cy="${y(last.value).toFixed(1)}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="1.5" />
        ${hits}
      </svg>
    </div>
  `;
}

export function renderBarChart({ items = [], unit = '', maxVal = null } = {}) {
  if (!items.length) return '<div class="empty-state">No data available</div>';
  const max = maxVal || Math.max(1, ...items.map((d) => Number(d.value) || 0));
  return `
    <div style="display:flex;flex-direction:column;gap:0.55rem">
      ${items
        .map((d) => {
          const pct = Math.min(100, Math.max(2, ((Number(d.value) || 0) / max) * 100));
          return `
            <div>
              <div class="flex-between text-xs mb-1">
                <strong>${escapeHtml(d.label)}${d.sublabel ? ` <span class="text-muted" style="font-weight:400">(${escapeHtml(d.sublabel)})</span>` : ''}</strong>
                <span class="font-mono" style="font-weight:700">${escapeHtml(d.displayValue ?? `${d.value}${unit}`)}</span>
              </div>
              <div class="meter-bar" style="height:10px">
                <div class="meter-fill" style="width:${pct.toFixed(1)}%;background:${d.color || 'var(--pine)'}"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderElevationRangeChart({
  items = [],
  minElev = 0,
  maxElev = 5500,
  highlightElev = null,
  shiftMeters = 0,
} = {}) {
  const W = 720;
  const rowH = 26;
  const pad = { top: 28, right: 20, bottom: 32, left: 175 };
  const H = pad.top + pad.bottom + Math.max(1, items.length) * rowH;
  const plotW = W - pad.left - pad.right;
  const xOf = (m) => pad.left + (Math.max(minElev, Math.min(maxElev, m)) - minElev) / (maxElev - minElev) * plotW;

  const zones = [
    { name: 'Terai', a: 0, b: 500, fill: 'rgba(184,111,9,0.09)' },
    { name: 'Siwalik', a: 500, b: 1200, fill: 'rgba(27,94,67,0.08)' },
    { name: 'Mid-Hills', a: 1200, b: 2500, fill: 'rgba(15,110,140,0.08)' },
    { name: 'High Mtn', a: 2500, b: 4000, fill: 'rgba(57,73,137,0.09)' },
    { name: 'Alpine', a: 4000, b: 5500, fill: 'rgba(184,50,62,0.08)' },
  ];

  const zoneSvg = zones
    .map((z) => {
      const x1 = xOf(z.a);
      const x2 = xOf(z.b);
      return `
        <rect x="${x1.toFixed(1)}" y="${pad.top}" width="${(x2 - x1).toFixed(1)}" height="${H - pad.top - pad.bottom}" fill="${z.fill}" />
        <text x="${((x1 + x2) / 2).toFixed(1)}" y="${pad.top - 8}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-faint)">${z.name}</text>
      `;
    })
    .join('');

  const ticks = [0, 500, 1000, 2000, 3000, 4000, 5000].filter((v) => v >= minElev && v <= maxElev);
  const tickSvg = ticks
    .map((v) => {
      const x = xOf(v);
      return `
        <line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border)" stroke-dasharray="2,3" />
        <text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${v}m</text>
      `;
    })
    .join('');

  const rowsSvg = items
    .map((it, i) => {
      const y = pad.top + i * rowH + 6;
      const a = Number(it.elevMin) + shiftMeters;
      const b = Number(it.elevMax) + shiftMeters;
      const x1 = xOf(a);
      const x2 = Math.max(x1 + 6, xOf(b));
      return `
        <text x="${pad.left - 8}" y="${y + 11}" text-anchor="end" font-size="11" font-weight="600" fill="var(--ink)">${escapeHtml(it.label)}</text>
        <rect x="${x1.toFixed(1)}" y="${y}" width="${(x2 - x1).toFixed(1)}" height="14" rx="4" fill="${it.color || 'var(--pine)'}" opacity="0.88">
          <title>${escapeHtml(it.label)}: ${Math.round(a)}–${Math.round(b)} m</title>
        </rect>
        <text x="${Math.min(W - 4, x2 + 4).toFixed(1)}" y="${y + 10.5}" font-size="9.5" fill="var(--ink-faint)">${Math.round(a)}–${Math.round(b)}m</text>
      `;
    })
    .join('');

  const hiSvg =
    highlightElev !== null && highlightElev !== undefined
      ? `<line x1="${xOf(highlightElev).toFixed(1)}" y1="${pad.top}" x2="${xOf(highlightElev).toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--crimson)" stroke-width="2" />`
      : '';

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nepal altitudinal distribution chart">
        ${zoneSvg}${tickSvg}${rowsSvg}${hiSvg}
      </svg>
    </div>
  `;
}

export function renderCalendarHeatmap({ rows = [], cols = [], activeColIndex = -1 } = {}) {
  const colorMap = {
    0: 'transparent',
    1: 'rgba(27, 94, 67, 0.25)',
    2: 'rgba(184, 111, 9, 0.52)',
    3: 'rgba(184, 50, 62, 0.82)',
    sow: 'rgba(15, 110, 140, 0.72)',
    grow: 'rgba(27, 94, 67, 0.45)',
    harvest: 'rgba(184, 111, 9, 0.82)',
    peak: 'rgba(184, 50, 62, 0.85)',
    bloom: 'rgba(184, 50, 62, 0.78)',
    fruit: 'rgba(184, 111, 9, 0.78)',
    shifted: 'rgba(57, 73, 137, 0.65)',
  };

  return `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th style="min-width:155px">Item</th>
            ${cols
              .map(
                (c, i) =>
                  `<th style="text-align:center;padding:0.45rem 0.3rem;${i === activeColIndex ? 'background:var(--pine-soft);color:var(--pine)' : ''}">${escapeHtml(c)}</th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
              <tr>
                <td><strong>${escapeHtml(r.label)}</strong>${r.sub ? `<div class="text-xs text-muted">${escapeHtml(r.sub)}</div>` : ''}</td>
                ${r.cells
                  .map((cell) => {
                    const val = typeof cell === 'object' ? cell.level : cell;
                    const txt = typeof cell === 'object' ? cell.text || '' : '';
                    const tip = typeof cell === 'object' ? cell.title || '' : '';
                    const bg = colorMap[val] || (val ? 'var(--pine-soft)' : 'transparent');
                    const fg = val === 3 || val === 'peak' || val === 'sow' || val === 'harvest' || val === 'bloom' || val === 'fruit' ? '#ffffff' : 'var(--ink)';
                    return `<td title="${escapeHtml(tip)}" style="text-align:center;padding:0.35rem 0.25rem;background:${bg};color:${fg};font-size:0.72rem;font-weight:700;border-left:1px solid var(--border)">${escapeHtml(txt)}</td>`;
                  })
                  .join('')}
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Dahal & Hasegawa (2008) Nepal Himalaya Landslide Rainfall Intensity-Duration Threshold
 * I = 73.90 * D^(-0.79), where I = mm/h and D = hours.
 */
export function renderLandslideIDChart({ events = [], userPoint = null } = {}) {
  const W = 640;
  const H = 290;
  const pad = { top: 22, right: 26, bottom: 44, left: 58 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  // Log10 axes: D in [1, 240] hours; I in [0.5, 100] mm/h
  const minLogD = Math.log10(1);
  const maxLogD = Math.log10(240);
  const minLogI = Math.log10(0.5);
  const maxLogI = Math.log10(120);

  const xOf = (d) => pad.left + ((Math.log10(Math.max(1, Math.min(240, d))) - minLogD) / (maxLogD - minLogD)) * plotW;
  const yOf = (i) => pad.top + plotH - ((Math.log10(Math.max(0.5, Math.min(120, i))) - minLogI) / (maxLogI - minLogI)) * plotH;

  // Threshold curve points
  const curvePts = [];
  for (const d of [1, 2, 3, 6, 12, 24, 48, 72, 120, 168, 240]) {
    const iVal = 73.9 * Math.pow(d, -0.79);
    curvePts.push([xOf(d), yOf(iVal)]);
  }
  const lineStr = curvePts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const exceedPoly = `${pad.left},${pad.top} ${W - pad.right},${pad.top} ${curvePts.slice().reverse().map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}`;

  const dTicks = [1, 3, 6, 12, 24, 48, 72, 120, 240];
  const iTicks = [1, 2, 5, 10, 20, 50, 100];

  const gridD = dTicks
    .map(
      (d) => `
      <line x1="${xOf(d).toFixed(1)}" y1="${pad.top}" x2="${xOf(d).toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border)" stroke-dasharray="2,3" />
      <text x="${xOf(d).toFixed(1)}" y="${H - 22}" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${d}h</text>`
    )
    .join('');

  const gridI = iTicks
    .map(
      (iv) => `
      <line x1="${pad.left}" y1="${yOf(iv).toFixed(1)}" x2="${W - pad.right}" y2="${yOf(iv).toFixed(1)}" stroke="var(--border)" stroke-dasharray="2,3" />
      <text x="${pad.left - 8}" y="${(yOf(iv) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${iv}</text>`
    )
    .join('');

  const eventDots = events
    .map((ev) => {
      const intensity = ev.rainMm / ev.durationHours;
      const x = xOf(ev.durationHours);
      const y = yOf(intensity);
      return `
        <g>
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#b8323e" stroke="#ffffff" stroke-width="1.5">
            <title>${escapeHtml(ev.name)}: ${ev.rainMm} mm / ${ev.durationHours}h (${intensity.toFixed(1)} mm/h)</title>
          </circle>
          <text x="${(x + 7).toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="9.5" font-weight="700" fill="var(--ink)" paint-order="stroke" stroke="var(--surface)" stroke-width="2.5">${escapeHtml(ev.shortLabel || ev.name)}</text>
        </g>
      `;
    })
    .join('');

  let userSvg = '';
  if (userPoint && userPoint.durationHours > 0 && userPoint.rainMm > 0) {
    const uI = userPoint.rainMm / userPoint.durationHours;
    const threshI = 73.9 * Math.pow(userPoint.durationHours, -0.79);
    const exceeded = uI >= threshI;
    const ux = xOf(userPoint.durationHours);
    const uy = yOf(uI);
    const anchor = ux > pad.left + plotW * 0.45 ? 'end' : 'start';
    const labelX = anchor === 'end' ? ux - 11 : ux + 11;
    userSvg = `
      <circle cx="${ux.toFixed(1)}" cy="${uy.toFixed(1)}" r="7.5" fill="${exceeded ? '#c94432' : '#1b5e43'}" stroke="#fff" stroke-width="2.2" />
      <text x="${labelX.toFixed(1)}" y="${(uy + 3.5).toFixed(1)}" text-anchor="${anchor}" font-size="10.5" font-weight="800" fill="${exceeded ? '#c94432' : '#1b5e43'}" paint-order="stroke" stroke="var(--surface)" stroke-width="3">${escapeHtml(userPoint.label || 'Test Storm')}</text>
    `;
  }

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Dahal and Hasegawa 2008 Nepal Landslide Rainfall Threshold Chart">
        <polygon points="${exceedPoly}" fill="rgba(201, 68, 50, 0.13)" />
        ${gridD}${gridI}
        <polyline points="${lineStr}" fill="none" stroke="#c94432" stroke-width="2.6" />
        <text x="${xOf(1.3).toFixed(1)}" y="${(H - pad.bottom - 12).toFixed(1)}" font-size="10.2" font-weight="800" fill="#c94432" paint-order="stroke" stroke="var(--surface)" stroke-width="3">I = 73.90 · D^(-0.79) (Dahal &amp; Hasegawa 2008)</text>
        <text x="${W - pad.right - 6}" y="${pad.top + 16}" text-anchor="end" font-size="10" font-weight="700" fill="#c94432">HIGH LANDSLIDE EXCEEDANCE ZONE</text>
        ${eventDots}
        ${userSvg}
        <text x="${pad.left + plotW / 2}" y="${H - 5}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-muted)">Rainfall Duration D (hours, log scale)</text>
        <text x="14" y="${pad.top + plotH / 2}" transform="rotate(-90 14 ${pad.top + plotH / 2})" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-muted)">Mean Intensity I (mm/hr, log)</text>
      </svg>
    </div>
  `;
}

export function renderBipartiteNetwork({ leftNodes = [], rightNodes = [], links = [], highlightId = null } = {}) {
  const W = 700;
  const maxRows = Math.max(leftNodes.length, rightNodes.length, 1);
  const H = Math.max(240, maxRows * 52 + 30);
  const leftX = 185;
  const rightX = 515;

  const leftPos = new Map();
  leftNodes.forEach((n, i) => {
    leftPos.set(n.id, { ...n, x: leftX, y: 36 + i * ((H - 64) / Math.max(1, leftNodes.length - 1 || 1)) });
  });
  const rightPos = new Map();
  rightNodes.forEach((n, i) => {
    rightPos.set(n.id, { ...n, x: rightX, y: 36 + i * ((H - 64) / Math.max(1, rightNodes.length - 1 || 1)) });
  });

  const linksSvg = links
    .map((lk) => {
      const a = leftPos.get(lk.from);
      const b = rightPos.get(lk.to);
      if (!a || !b) return '';
      const active = !highlightId || highlightId === lk.from || highlightId === lk.to;
      const strokeW = lk.strength === 'primary' ? 3.5 : 1.8;
      return `
        <path d="M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}"
          fill="none"
          stroke="${lk.strength === 'primary' ? 'var(--pine)' : 'var(--amber)'}"
          stroke-width="${strokeW}"
          opacity="${active ? 0.82 : 0.14}">
          <title>${escapeHtml(a.label)} → ${escapeHtml(b.label)}: ${escapeHtml(lk.impact || '')}</title>
        </path>
      `;
    })
    .join('');

  const leftSvg = [...leftPos.values()]
    .map((n) => {
      const isHi = highlightId === n.id;
      return `
        <g data-bipartite="${escapeHtml(n.id)}" style="cursor:pointer">
          <rect x="8" y="${(n.y - 17).toFixed(1)}" width="${leftX - 14}" height="34" rx="7"
            fill="${isHi ? 'var(--pine)' : 'var(--surface)'}" stroke="${isHi ? 'var(--pine)' : 'var(--border-strong)'}" stroke-width="1.4" />
          <text x="18" y="${(n.y - 2).toFixed(1)}" font-size="11" font-weight="750" fill="${isHi ? '#fff' : 'var(--ink)'}">${escapeHtml(n.label)}</text>
          <text x="18" y="${(n.y + 11).toFixed(1)}" font-size="9.2" fill="${isHi ? 'rgba(255,255,255,0.85)' : 'var(--ink-faint)'}">${escapeHtml(n.sub || '')}</text>
        </g>
      `;
    })
    .join('');

  const rightSvg = [...rightPos.values()]
    .map((n) => {
      const isHi = highlightId === n.id;
      return `
        <g data-bipartite="${escapeHtml(n.id)}" style="cursor:pointer">
          <rect x="${rightX + 6}" y="${(n.y - 17).toFixed(1)}" width="${W - rightX - 14}" height="34" rx="7"
            fill="${isHi ? 'var(--amber)' : 'var(--surface)'}" stroke="${isHi ? 'var(--amber)' : 'var(--border-strong)'}" stroke-width="1.4" />
          <text x="${rightX + 16}" y="${(n.y - 2).toFixed(1)}" font-size="11" font-weight="750" fill="${isHi ? '#fff' : 'var(--ink)'}">${escapeHtml(n.label)}</text>
          <text x="${rightX + 16}" y="${(n.y + 11).toFixed(1)}" font-size="9.2" fill="${isHi ? 'rgba(255,255,255,0.88)' : 'var(--ink-faint)'}">${escapeHtml(n.sub || '')}</text>
        </g>
      `;
    })
    .join('');

  return `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Nepal Pollinator and Mountain Crop Interaction Network">
        ${linksSvg}${leftSvg}${rightSvg}
      </svg>
    </div>
  `;
}
