/**
 * Prakriti Nepal · Rules for reading the Kalimati price history
 *
 * Pure functions over data/agriculture/kalimati_history.json, which holds one average
 * price per commodity per market day: { dates: [...], commodities: { name: { avg } } }.
 */

import { adToBs } from './nepalCore.js';

const DAY_MS = 86400000;

/** The newest price for a commodity: { date, price, index }, or null if never listed. */
export function latestPrice(history, name) {
  const values = history.commodities[name]?.avg || [];
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i] !== null) return { date: history.dates[i], price: values[i], index: i };
  }
  return null;
}

/**
 * Change from the last listed price at least `days` earlier. The market skips some days, so
 * the comparison may reach further back, but never past `days + slack`.
 */
export function priceChange(history, name, days, slack = 4) {
  const now = latestPrice(history, name);
  if (!now) return null;
  const values = history.commodities[name].avg;
  const newest = Date.parse(now.date);
  for (let i = now.index - 1; i >= 0; i--) {
    const age = (newest - Date.parse(history.dates[i])) / DAY_MS;
    if (age > days + slack) return null;
    if (age >= days && values[i] !== null) {
      return { from: values[i], fromDate: history.dates[i], pct: ((now.price - values[i]) / values[i]) * 100 };
    }
  }
  return null;
}

function median(sorted) {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Measured price by Bikram Sambat month. Days are averaged within each month of each year
 * first, so a month with many samples does not outweigh the same month in another year.
 * Returns 12 entries (or null where never sampled): { median, low, high, years }.
 * Pass `exceptYear` to ask what was usual before this year.
 */
export function monthlyPrices(history, names, exceptYear = null) {
  const byMonthYear = Array.from({ length: 12 }, () => new Map());
  history.dates.forEach((date, i) => {
    const day = names.map((n) => history.commodities[n]?.avg[i]).filter((v) => v !== null && v !== undefined);
    if (!day.length) return;
    const bs = adToBs(date);
    if (bs.year === exceptYear) return;
    const years = byMonthYear[bs.month - 1];
    if (!years.has(bs.year)) years.set(bs.year, []);
    years.get(bs.year).push(day.reduce((a, b) => a + b, 0) / day.length);
  });
  return byMonthYear.map((years) => {
    if (!years.size) return null;
    const means = [...years.values()].map((v) => v.reduce((a, b) => a + b, 0) / v.length).sort((a, b) => a - b);
    return { median: median(means), low: means[0], high: means[means.length - 1], years: means.length };
  });
}

/** Cheapest and dearest months from monthlyPrices(): { low: {month, price}, high: {...} }. */
export function seasonalExtremes(monthly) {
  const known = monthly.map((m, i) => m && { month: i, price: m.median }).filter(Boolean);
  if (!known.length) return null;
  const sorted = [...known].sort((a, b) => a.price - b.price);
  return { low: sorted[0], high: sorted[sorted.length - 1] };
}
