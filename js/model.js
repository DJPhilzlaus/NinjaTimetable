// Datenmodell, Berechnungen und Abgleich. Rein funktional, ohne DOM; `now` ist für Tests injizierbar.
//
// Format: { name, days: { "JJJJ-MM-TT": [ { from: "HH:MM", to: "HH:MM" | null } ] },
//           meta: { name: Zeitstempel, days: { "JJJJ-MM-TT": Zeitstempel } } }
//   to === null → Block läuft (eingestempelt) · to <= from → endet am Folgetag.
//   Ein Block zählt zu dem Tag, an dem er beginnt.
//   meta hält den Änderungszeitpunkt je Tag; er bleibt auch für gelöschte Tage stehen,
//   damit ein gelöschter Tag beim Abgleich nicht von einem anderen Gerät zurückkommt.

import { DATE_KEY, HHMM, MINUTE, addDays, dateOf, keyOf, weekdayIndex } from './dates.js';

export const STALE_OPEN_MIN = 12 * 60;   // länger offene Blöcke gelten als „vergessen auszustempeln“
export const NAME_MAX = 80;

const sum = arr => arr.reduce((a, b) => a + b, 0);
const stamp = v => (Number.isFinite(v) && v > 0 ? v : 0);
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export const sortBlocks = list => list.sort((a, b) => a.from.localeCompare(b.from));
export const cleanName = s => (typeof s === 'string' ? s.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, NAME_MAX) : '');
export const isValidBlock = b => isPlainObject(b) && HHMM.test(b.from) && (b.to === null || HHMM.test(b.to)) && b.from !== b.to;

// Prüft fremde oder alte Daten streng – Ungültiges wird verworfen. Ergebnis ist immer vollständig.
export function sanitize(raw) {
  const days = {};
  for (const [key, blocks] of Object.entries(isPlainObject(raw?.days) ? raw.days : {})) {
    if (!DATE_KEY.test(key) || !Array.isArray(blocks)) continue;
    const clean = blocks.filter(isValidBlock).map(b => ({ from: b.from, to: b.to }));
    if (clean.length) days[key] = sortBlocks(clean);
  }
  const metaDays = {};
  for (const [key, t] of Object.entries(isPlainObject(raw?.meta?.days) ? raw.meta.days : {})) {
    if (DATE_KEY.test(key) && stamp(t)) metaDays[key] = t;
  }
  return { name: cleanName(raw?.name), days, meta: { name: stamp(raw?.meta?.name), days: metaDays } };
}

export const emptyData = () => sanitize(null);

// Markiert geänderte Tage und den Namen gegenüber `before` mit `now`. Liefert true, wenn sich etwas geändert hat.
export function markChanges(data, before, now = Date.now()) {
  for (const k of Object.keys(data.days)) if (!data.days[k].length) delete data.days[k];
  let changed = false;
  for (const k of new Set([...Object.keys(data.days), ...Object.keys(before.days)])) {
    if (JSON.stringify(data.days[k]) !== JSON.stringify(before.days[k])) { data.meta.days[k] = now; changed = true; }
  }
  if (data.name !== before.name) { data.meta.name = now; changed = true; }
  return changed;
}

/* ---------- Blöcke & Summen ---------- */

export const openMinutes = (key, b, now = Date.now()) => (now - dateOf(key, b.from)) / MINUTE;
export const isStale = (key, b, now = Date.now()) => b.to === null && openMinutes(key, b, now) >= STALE_OPEN_MIN;

// Start und Ende als echte Zeitpunkte – so stimmt die Dauer auch über die Zeitumstellung.
export function blockRange(key, b, now = Date.now()) {
  const start = dateOf(key, b.from);
  if (b.to === null) {
    const open = openMinutes(key, b, now);
    return open > 0 && open < STALE_OPEN_MIN ? [start, new Date(now)] : null;
  }
  return [start, dateOf(key, b.to, b.to <= b.from ? 1 : 0)];
}

export const blockMinutes = (key, b, now) => { const r = blockRange(key, b, now); return r ? (r[1] - r[0]) / MINUTE : 0; };
export const dayMinutes = (data, key, now) => sum((data.days[key] ?? []).map(b => blockMinutes(key, b, now)));

export function findOpen(data) {
  for (const [key, blocks] of Object.entries(data.days)) {
    const block = blocks.find(b => b.to === null);
    if (block) return { key, block };
  }
  return null;
}

// Überschneidet [start, end) einen anderen Block – auch einen vom Vortag über Mitternacht?
export function overlaps(data, key, start, end, ignore = null, now = Date.now()) {
  const day = dateOf(key);
  return [-1, 0, 1].some(offset => {
    const k = keyOf(addDays(day, offset));
    return (data.days[k] ?? []).some(b => {
      if (b === ignore) return false;
      const r = blockRange(k, b, now);
      return r && r[0] < end && start < r[1];
    });
  });
}

export const findBlock = (data, key, { from, to }) => (data.days[key] ?? []).find(b => b.from === from && b.to === to) ?? null;

/* ---------- Auswertungen ---------- */

// Gearbeitete Minuten je Stunde des Tages (0–23)
export function minutesByHour(data, keys, now = Date.now()) {
  const hours = Array(24).fill(0);
  for (const k of keys) for (const b of data.days[k] ?? []) {
    const r = blockRange(k, b, now);
    if (!r) continue;
    for (let t = r[0]; t < r[1];) {
      const next = new Date(t);
      next.setHours(t.getHours() + 1, 0, 0, 0);
      const end = next < r[1] ? next : r[1];
      hours[t.getHours()] += (end - t) / MINUTE;
      t = end;
    }
  }
  return hours;
}

// Durchschnitt je Wochentag über alle Tage mit Arbeitszeit
export function weekdayAverages(minutesByDay) {
  const total = Array(7).fill(0), count = Array(7).fill(0);
  for (const [k, m] of minutesByDay) { const wd = weekdayIndex(dateOf(k)); total[wd] += m; count[wd]++; }
  return { averages: total.map((t, i) => (count[i] ? t / count[i] : 0)), counts: count };
}

/* ---------- Abgleich zwischen Geräten ---------- */

// Je Tag (und für den Namen) gewinnt die jüngere Änderung. Bei Gleichstand gewinnt die Seite,
// die den Tag überhaupt hat – so geht bei Altdaten ohne Zeitstempel nichts verloren.
export function merge(local, remote) {
  const pick = (lt, rt, localHas) => (rt > lt || (rt === lt && !localHas) ? 'remote' : 'local');
  const out = emptyData();
  const nameSide = pick(local.meta.name, remote.meta.name, local.name !== '');
  out.name = nameSide === 'remote' ? remote.name : local.name;
  out.meta.name = Math.max(local.meta.name, remote.meta.name);

  const keys = new Set([local, remote].flatMap(d => [...Object.keys(d.days), ...Object.keys(d.meta.days)]));
  for (const k of keys) {
    const src = pick(local.meta.days[k] ?? 0, remote.meta.days[k] ?? 0, k in local.days) === 'remote' ? remote : local;
    if (src.days[k]) out.days[k] = structuredClone(src.days[k]);
    const t = Math.max(local.meta.days[k] ?? 0, remote.meta.days[k] ?? 0);
    if (t) out.meta.days[k] = t;
  }
  return out;
}

// Stabile Darstellung (sortierte Schlüssel), um zwei Stände zu vergleichen
export const canonical = d => JSON.stringify({
  name: d.name,
  days: Object.fromEntries(Object.entries(d.days).sort()),
  meta: { name: d.meta.name, days: Object.fromEntries(Object.entries(d.meta.days).sort()) },
});
