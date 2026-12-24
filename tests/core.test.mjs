// Run with: node --test tests/core.test.mjs   (Node 20 or later, no packages needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// nepalCore.js reads saved settings when it loads.
globalThis.localStorage = { getItem: () => null, setItem: () => {} };

const { adToBs, bsToAd, todayInNepal, BS_MONTH_DAYS, formatAge, state, INAT_NEPAL_PLACE_ID } = await import('../js/core/nepalCore.js');
const hazard = await import('../js/core/hazardLogic.js');
const price = await import('../js/core/priceLogic.js');

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const NOW = Date.parse('2026-12-24T18:40:00Z');

test('calendar agrees with published dates, both ways', () => {
  for (const { ad, bs, event } of fixture('bs_calendar_anchors.json').anchors) {
    const got = adToBs(ad);
    assert.deepEqual([got.year, got.month, got.day], bs, `${ad} (${event})`);
    assert.equal(bsToAd(...bs), ad, `${bs.join('-')} (${event})`);
  }
});

test('every BS day converts to AD and back', () => {
  for (const [year, months] of Object.entries(BS_MONTH_DAYS)) {
    months.forEach((length, m) => {
      for (let day = 1; day <= length; day++) {
        const back = adToBs(bsToAd(Number(year), m + 1, day));
        assert.deepEqual([back.year, back.month, back.day], [Number(year), m + 1, day]);
      }
    });
  }
});

test('the date changes at midnight in Nepal, not in UTC', () => {
  assert.equal(adToBs(new Date('2026-12-24T18:14:00Z')).day, 9);
  assert.equal(adToBs(new Date('2026-12-24T18:15:00Z')).day, 10);
  assert.equal(todayInNepal(Date.parse('2026-12-24T18:15:00Z')), '2026-12-25');
});

test('dates that do not exist are refused', () => {
  assert.equal(bsToAd(2083, 9, 31), null);
  assert.equal(bsToAd(2083, 13, 1), null);
  assert.equal(bsToAd(2060, 1, 1), null);
});

test('iNaturalist asks for Nepal, not India', () => {
  assert.equal(INAT_NEPAL_PLACE_ID, 7335);
});

test('old river readings are never shown as current', () => {
  const { listed, reporting, stations } = hazard.readRiverStations(fixture('bipad_river_stations.json'), NOW);
  assert.equal(listed, 4);
  assert.equal(reporting, 2);
  assert.ok(!stations.some((s) => s.title.includes('2020')));
});

test('river state compares a gauge with its own levels', () => {
  const gauge = (water_level, warning_level = 5, danger_level = 6) => ({ water_level, warning_level, danger_level });
  assert.equal(hazard.riverState(gauge(4.99)), 'below');
  assert.equal(hazard.riverState(gauge(5)), 'warning');
  assert.equal(hazard.riverState(gauge(6)), 'danger');
  assert.equal(hazard.riverState(gauge(9, null, null)), 'unrated');
  assert.equal(hazard.riverState(gauge(9, 0, 0)), 'unrated');
  assert.equal(hazard.riverState(gauge(7, null, 6)), 'danger');
  assert.equal(hazard.metresToWarning(gauge(3)), 2);
  assert.equal(hazard.metresToWarning(gauge(3, null, null)), null);
});

test('impossible rain totals reject the gauge', () => {
  const rain = hazard.readRainStations(fixture('bipad_rain_stations.json'), NOW);
  assert.deepEqual(rain.rejected_implausible, ['Broken gauge']);
  assert.deepEqual(rain.stations.map((s) => s.title), ['Wet gauge', 'Dry gauge']);
});

test('landslide threshold matches Dahal and Hasegawa (2008)', () => {
  assert.ok(Math.abs(hazard.landslideThresholdMm(24) - 144.04) < 0.01);
  assert.ok(Math.abs(hazard.landslideThresholdMm(1) - 73.9) < 1e-9);
  // A short burst can pass the threshold while the 24 h total does not.
  const burst = hazard.landslideShare({ rain_mm: { 1: 80, 3: 85, 24: 90 } });
  assert.equal(burst.hours, 1);
  assert.ok(burst.share > 1);
  assert.equal(hazard.landslideShare({ rain_mm: {} }), null);
});

const HISTORY = {
  dates: ['2024-12-20', '2025-12-20', '2026-12-10', '2026-12-16', '2026-12-17', '2026-12-24'],
  commodities: { tomato: { avg: [40, 60, 50, 55, null, 66] }, gone: { avg: [10, null, null, null, null, null] } },
};

test('weekly price change uses the last listed day at least a week back', () => {
  const change = price.priceChange(HISTORY, 'tomato', 7);
  assert.equal(change.fromDate, '2026-12-16');
  assert.ok(Math.abs(change.pct - 20) < 1e-9);
  assert.equal(price.priceChange(HISTORY, 'gone', 7), null);
});

test('usual monthly price weighs each year once and can leave this year out', () => {
  const poush = price.monthlyPrices(HISTORY, ['tomato'])[8];
  assert.equal(poush.years, 3);
  assert.equal(poush.low, 40);
  assert.equal(poush.high, 60.5); // Poush 2083 is the mean of 55 and 66
  assert.equal(price.monthlyPrices(HISTORY, ['tomato'], 2083)[8].median, 50);
  assert.equal(price.monthlyPrices(HISTORY, ['tomato'])[0], null);
});

test('ages read naturally in both languages', () => {
  assert.equal(formatAge('2026-12-24T18:28:00Z', NOW), '12 min ago');
  assert.equal(formatAge('2026-12-21T18:40:00Z', NOW), '3 days ago');
  state.lang = 'ne';
  assert.equal(formatAge('2026-12-24T13:40:00Z', NOW), '५ घण्टा अघि');
  state.lang = 'en';
});
