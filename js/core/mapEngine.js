/**
 * Prakriti Nepal · Interactive Nepal 77-District SVG Vector Map Engine
 *
 * Uses verified OCHA COD-AB Survey Department Nepal 77-district + outline GeoJSON
 * (data/geo/districts.json & data/geo/nepal_outline.json).
 *
 * Why SVG + HTML tooltips instead of WebGL symbol labels?
 *  1. Works 100% offline in <50ms (166 KB total geometry) on rural 2G/3G networks.
 *  2. Native OS/Browser HarfBuzz renders Nepali Devanagari script flawlessly
 *     (avoiding MapLibre GL JS WebGL text-shaping bugs).
 *  3. Supports interactive choropleths, pan/zoom, district selection, polylines
 *     (highways, corridors, elevation transects), and point markers.
 */

import { loadJson, escapeHtml, PROVINCE_COLORS, formatNumber, t } from './nepalCore.js';

const VIEW_W = 920;
const VIEW_H = 510;
const LON_MIN = 79.95;
const LON_MAX = 88.32;
const LAT_MIN = 26.25;
const LAT_MAX = 30.55;
const COS_MID = Math.cos((28.4 * Math.PI) / 180); // ~0.8796 aspect correction

export function projectPoint(lon, lat) {
  const spanLon = (LON_MAX - LON_MIN) * COS_MID;
  const spanLat = LAT_MAX - LAT_MIN;
  const padX = 24;
  const padY = 18;
  const scale = Math.min((VIEW_W - padX * 2) / spanLon, (VIEW_H - padY * 2) / spanLat);
  const usedW = spanLon * scale;
  const usedH = spanLat * scale;
  const offX = (VIEW_W - usedW) / 2;
  const offY = (VIEW_H - usedH) / 2;
  const x = offX + (lon - LON_MIN) * COS_MID * scale;
  const y = offY + (LAT_MAX - lat) * scale;
  return [x, y];
}

function ringToPath(ring) {
  let d = '';
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = projectPoint(ring[i][0], ring[i][1]);
    d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
  }
  return d + 'Z';
}

function geometryToPath(geom) {
  if (!geom) return '';
  if (geom.type === 'Polygon') {
    return geom.coordinates.map(ringToPath).join(' ');
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates.map((poly) => poly.map(ringToPath).join(' ')).join(' ');
  }
  return '';
}

function featureCentroid(geom) {
  let sumLon = 0;
  let sumLat = 0;
  let count = 0;
  const walk = (ring) => {
    for (const pt of ring) {
      sumLon += pt[0];
      sumLat += pt[1];
      count++;
    }
  };
  if (geom.type === 'Polygon') walk(geom.coordinates[0]);
  else if (geom.type === 'MultiPolygon') {
    let biggest = geom.coordinates[0][0];
    for (const poly of geom.coordinates) {
      if (poly[0].length > biggest.length) biggest = poly[0];
    }
    walk(biggest);
  }
  return count ? [sumLon / count, sumLat / count] : [84.1, 28.4];
}

let geoCache = null;

export async function loadNepalGeo() {
  if (geoCache) return geoCache;
  const [districts, outline] = await Promise.all([
    loadJson('./data/geo/districts.json'),
    loadJson('./data/geo/nepal_outline.json'),
  ]);
  const indexed = districts.features.map((f) => {
    const [clon, clat] = featureCentroid(f.geometry);
    return {
      ...f,
      _path: geometryToPath(f.geometry),
      _centroid: [clon, clat],
    };
  });
  const outlinePaths = outline.features.map((f) => geometryToPath(f.geometry));
  geoCache = { districts: indexed, outlinePaths };
  return geoCache;
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The district polygon that contains a point, as its properties, or null if none does. */
export async function findDistrictAt(lat, lon) {
  const geo = await loadNepalGeo();
  const hit = geo.districts.find((f) => {
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polygons.some((poly) => pointInRing(lon, lat, poly[0]));
  });
  return hit ? hit.properties : null;
}

/**
 * Mount an interactive Nepal map into `container`.
 * Options:
 *  - colorByDistrict(props) -> CSS color string
 *  - districtTooltip(props) -> HTML string
 *  - onDistrictClick(props, centroid)
 *  - selectedDistrict: string | null
 *  - points: [{ lat, lon, label, color, radius, tooltipHtml, onClick }]
 *  - lines: [{ coords: [[lon,lat],...], label, color, width, dashed, tooltipHtml }]
 *  - legend: [{ color, label }]
 *  - showProvinceLabels: boolean
 */
export async function createNepalMap(container, options = {}) {
  const geo = await loadNepalGeo();
  let state = {
    zoom: 1,
    panX: 0,
    panY: 0,
    selectedDistrict: options.selectedDistrict || null,
    colorByDistrict: options.colorByDistrict || ((p) => PROVINCE_COLORS[p.province] || '#dce3df'),
    districtTooltip:
      options.districtTooltip ||
      ((p) =>
        `<strong>${escapeHtml(p.name)}</strong><br><span style="color:var(--ink-muted)">${escapeHtml(p.province)} Province · ${escapeHtml(p.pcode || '')}</span>${
          p.pop ? `<br>Pop (COD-PS): ${formatNumber(p.pop)}` : ''
        }`),
    onDistrictClick: options.onDistrictClick || null,
    points: options.points || [],
    lines: options.lines || [],
    legend: options.legend || [],
    showProvinceLabels: options.showProvinceLabels !== false,
  };

  container.innerHTML = `
    <div class="map-shell">
      <div class="map-controls" role="group" aria-label="${escapeHtml(t('Map zoom', 'नक्सा जुम'))}">
        <button type="button" data-zoom="in" title="${escapeHtml(t('Zoom in', 'ठूलो पार्नुहोस्'))}" aria-label="${escapeHtml(t('Zoom in', 'ठूलो पार्नुहोस्'))}">+</button>
        <button type="button" data-zoom="out" title="${escapeHtml(t('Zoom out', 'सानो पार्नुहोस्'))}" aria-label="${escapeHtml(t('Zoom out', 'सानो पार्नुहोस्'))}">−</button>
        <button type="button" data-zoom="reset" title="${escapeHtml(t('Reset view', 'सुरुको दृश्य'))}" aria-label="${escapeHtml(t('Reset view', 'सुरुको दृश्य'))}">↺</button>
      </div>
      <div class="map-tooltip" role="status"></div>
      <svg class="map-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="group" aria-label="${escapeHtml(t('Map of Nepal, 77 districts', 'नेपालको नक्सा, ७७ जिल्ला'))}">
        <g class="map-viewport"></g>
      </svg>
      <div class="map-legend"></div>
    </div>
  `;

  const shell = container.querySelector('.map-shell');
  const svg = container.querySelector('.map-svg');
  const viewport = container.querySelector('.map-viewport');
  const tooltip = container.querySelector('.map-tooltip');
  const legendEl = container.querySelector('.map-legend');
  let drag = null;
  let dragged = false;

  function applyTransform() {
    shell.classList.toggle('is-zoomed', state.zoom > 1);
    const cx = VIEW_W / 2;
    const cy = VIEW_H / 2;
    viewport.setAttribute(
      'transform',
      `translate(${(cx + state.panX).toFixed(1)}, ${(cy + state.panY).toFixed(1)}) scale(${state.zoom.toFixed(2)}) translate(${-cx}, ${-cy})`
    );
  }

  function showTooltip(e, html) {
    if (!html) return;
    tooltip.innerHTML = html;
    tooltip.style.display = 'block';
    const rect = shell.getBoundingClientRect();
    let left = e.clientX - rect.left + 14;
    let top = e.clientY - rect.top - 12;
    if (left + 250 > rect.width) left = Math.max(8, e.clientX - rect.left - 255);
    if (top + 110 > rect.height) top = Math.max(8, rect.height - 115);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    tooltip.style.display = 'none';
  }

  /** The nearest district whose centre lies in the direction of an arrow key. */
  function neighbour(index, key) {
    const [lon, lat] = geo.districts[index]._centroid;
    const [ax, ay] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[key];
    let best = null;
    geo.districts.forEach((f, i) => {
      const dx = (f._centroid[0] - lon) * COS_MID;
      const dy = f._centroid[1] - lat;
      const along = dx * ax + dy * ay;
      const across = Math.abs(dx * ay) + Math.abs(dy * ax);
      if (i === index || along <= 0 || across > along * 1.5) return;
      const cost = along + across * 2;
      if (!best || cost < best.cost) best = { i, cost };
    });
    return best ? best.i : index;
  }

  function render() {
    const hasSelection =
      state.selectedDistrict &&
      geo.districts.some((f) => f.properties.name.toLowerCase() === state.selectedDistrict.toLowerCase());
    const districtPaths = geo.districts
      .map((f, idx) => {
        const p = f.properties;
        const fill = state.colorByDistrict(p) || '#dce3df';
        const isSel = state.selectedDistrict && p.name.toLowerCase() === state.selectedDistrict.toLowerCase();
        // One tab stop for the whole map; arrow keys move between districts.
        const tabStop = isSel || (!hasSelection && idx === 0) ? 0 : -1;
        const keyboard = state.onDistrictClick ? ` tabindex="${tabStop}" role="button" aria-label="${escapeHtml(p.name)}"` : '';
        return `<path class="map-district${isSel ? ' selected' : ''}" data-didx="${idx}" d="${f._path}" style="fill:${fill}"${keyboard}></path>`;
      })
      .join('');

    const outlines = geo.outlinePaths
      .map((d) => `<path class="map-outline" d="${d}"></path>`)
      .join('');

    const linesSvg = (state.lines || [])
      .map((ln, idx) => {
        const pts = (ln.coords || [])
          .map(([lon, lat]) => projectPoint(lon, lat).map((v) => v.toFixed(1)).join(','))
          .join(' ');
        if (!pts) return '';
        const dash = ln.dashed ? ' stroke-dasharray="6,4"' : '';
        return `<polyline data-lidx="${idx}" points="${pts}" fill="none" stroke="${ln.color || '#b8323e'}" stroke-width="${ln.width || 2.8}" stroke-linecap="round" stroke-linejoin="round"${dash} style="cursor:pointer"></polyline>`;
      })
      .join('');

    const pointsSvg = (state.points || [])
      .map((pt, idx) => {
        const [x, y] = projectPoint(pt.lon, pt.lat);
        const r = pt.radius || 5.5;
        return `
          <g class="map-point" data-pidx="${idx}" style="cursor:pointer">
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${pt.color || '#b8323e'}" fill-opacity="${pt.opacity ?? 1}" stroke="#ffffff" stroke-width="${r < 5 ? 0.8 : 1.6}"></circle>
            ${
              pt.showLabel
                ? `<text x="${(x + r + 3).toFixed(1)}" y="${(y + 3.5).toFixed(1)}" font-size="10.5" font-weight="700" fill="var(--ink)" paint-order="stroke" stroke="var(--surface)" stroke-width="3">${escapeHtml(pt.label || '')}</text>`
                : ''
            }
          </g>
        `;
      })
      .join('');

    const provAnchors = [
      { name: 'Sudurpashchim', lon: 80.85, lat: 29.25 },
      { name: 'Karnali', lon: 82.15, lat: 29.35 },
      { name: 'Lumbini', lon: 82.95, lat: 27.85 },
      { name: 'Gandaki', lon: 84.05, lat: 28.45 },
      { name: 'Bagmati', lon: 85.45, lat: 27.72 },
      { name: 'Madhesh', lon: 85.75, lat: 26.82 },
      { name: 'Koshi', lon: 87.32, lat: 27.18 },
    ];
    const provLabels = state.showProvinceLabels
      ? provAnchors
          .map((pr) => {
            const [x, y] = projectPoint(pr.lon, pr.lat);
            return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-faint)" opacity="0.72" pointer-events="none" style="letter-spacing:0.06em;text-transform:uppercase">${pr.name}</text>`;
          })
          .join('')
      : '';

    viewport.innerHTML = `${districtPaths}${outlines}${provLabels}${linesSvg}${pointsSvg}`;
    applyTransform();

    if (state.legend && state.legend.length) {
      legendEl.style.display = 'flex';
      legendEl.innerHTML = state.legend
        .map(
          (item) =>
            `<span class="legend-item"><span class="legend-swatch" style="background:${item.color}"></span>${escapeHtml(item.label)}</span>`
        )
        .join('');
    } else {
      legendEl.style.display = 'none';
    }
  }

  // Event delegation on SVG
  viewport.addEventListener('pointermove', (e) => {
    const ptEl = e.target.closest('[data-pidx]');
    if (ptEl) {
      const pt = state.points[Number(ptEl.dataset.pidx)];
      if (pt) showTooltip(e, pt.tooltipHtml || `<strong>${escapeHtml(pt.label || '')}</strong>`);
      return;
    }
    const lnEl = e.target.closest('[data-lidx]');
    if (lnEl) {
      const ln = state.lines[Number(lnEl.dataset.lidx)];
      if (ln) showTooltip(e, ln.tooltipHtml || `<strong>${escapeHtml(ln.label || '')}</strong>`);
      return;
    }
    const dEl = e.target.closest('[data-didx]');
    if (dEl) {
      const feat = geo.districts[Number(dEl.dataset.didx)];
      if (feat) showTooltip(e, state.districtTooltip(feat.properties));
      return;
    }
    hideTooltip();
  });

  svg.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') hideTooltip(); // after a tap, the tooltip should stay readable
  });

  viewport.addEventListener('keydown', (e) => {
    const dEl = e.target.closest('[data-didx]');
    if (!dEl) return;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const next = viewport.querySelector(`[data-didx="${neighbour(Number(dEl.dataset.didx), e.key)}"]`);
      dEl.setAttribute('tabindex', '-1');
      next.setAttribute('tabindex', '0');
      next.focus();
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const index = dEl.dataset.didx;
    dEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    viewport.querySelector(`[data-didx="${index}"]`)?.focus();
  });

  viewport.addEventListener('click', (e) => {
    if (dragged) return;
    const ptEl = e.target.closest('[data-pidx]');
    if (ptEl) {
      const pt = state.points[Number(ptEl.dataset.pidx)];
      if (pt && typeof pt.onClick === 'function') pt.onClick(pt);
      return;
    }
    const dEl = e.target.closest('[data-didx]');
    if (dEl) {
      const feat = geo.districts[Number(dEl.dataset.didx)];
      if (feat) {
        state.selectedDistrict = feat.properties.name;
        render();
        if (typeof state.onDistrictClick === 'function') {
          state.onDistrictClick(feat.properties, feat._centroid);
        }
      }
    }
  });

  // Zoom and drag. Pointer events cover mouse, pen and touch, and pointer capture keeps the
  // listeners on this map, so nothing is left behind on `window` when the page changes.
  svg.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (state.zoom <= 1) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    if (!dragged) {
      dragged = true;
      svg.setPointerCapture(e.pointerId);
      hideTooltip();
    }
    const unitsPerPixel = VIEW_W / svg.getBoundingClientRect().width;
    const limitX = (VIEW_W / 2) * state.zoom;
    const limitY = (VIEW_H / 2) * state.zoom;
    state.panX = Math.max(-limitX, Math.min(limitX, state.panX + dx * unitsPerPixel));
    state.panY = Math.max(-limitY, Math.min(limitY, state.panY + dy * unitsPerPixel));
    drag.x = e.clientX;
    drag.y = e.clientY;
    applyTransform();
  });
  const endDrag = () => {
    drag = null;
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  container.querySelectorAll('.map-controls button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.zoom;
      if (act === 'in') state.zoom = Math.min(4.2, state.zoom * 1.35);
      else if (act === 'out') {
        state.zoom = Math.max(1, state.zoom / 1.35);
        if (state.zoom === 1) {
          state.panX = 0;
          state.panY = 0;
        }
      } else {
        state.zoom = 1;
        state.panX = 0;
        state.panY = 0;
      }
      applyTransform();
    });
  });

  render();

  return {
    update(patch = {}) {
      Object.assign(state, patch);
      render();
    },
    getDistricts() {
      return geo.districts;
    },
  };
}
