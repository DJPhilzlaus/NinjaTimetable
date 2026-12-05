'use strict';

/* NinjaTimetable – Arbeitszeiten je Tag, nur lokal gespeichert.
 *
 * Speicherformat (localStorage):
 *   { name: string, days: { "JJJJ-MM-TT": [ { from: "HH:MM", to: "HH:MM" | null } ] } }
 *   to === null  → Block läuft noch (eingestempelt).
 *   to <= from   → Block endet am Folgetag (über Mitternacht).
 * Ein Block zählt immer zu dem Tag, an dem er beginnt. */

const STORAGE_KEY = 'ninjatimetable.v2';
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MINUTE = 60_000;
const STALE_OPEN_MIN = 12 * 60;         // länger offene Blöcke gelten als „vergessen auszustempeln“
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const isStandalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ================= DOM ================= */

const el = {
  dayTitle: $('#day-title'), dayPick: $('#day-pick'), dayToday: $('#day-today'), dayTotal: $('#day-total'),
  dayBlocks: $('#day-blocks'), addForm: $('#add-form'), clockBtn: $('#clock-btn'),
  weekTitle: $('#week-title'), weekRange: $('#week-range'), weekDays: $('#week-days'), weekTotal: $('#week-total'),
  greeting: $('#dash-greeting'), dashWeek: $('#dash-week'), dashWeekSub: $('#dash-week-sub'),
  daysSummary: $('#days-summary'), daysChart: $('#days-chart'), topDays: $('#top-days'),
  hoursSummary: $('#hours-summary'), hoursChart: $('#hours-chart'),
  userName: $('#user-name'), tooltip: $('#tooltip'),
  blockDialog: $('#block-dialog'), blockForm: $('#block-form'),
  syncForm: $('#sync-form'), syncConnected: $('#sync-connected'), syncRepo: $('#sync-repo'), syncStatus: $('#sync-status'),
  exportDialog: $('#export-dialog'), exportForm: $('#export-form'), exportInfo: $('#export-info'),
};

/* ================= Hilfsfunktionen ================= */

const pad = n => String(n).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sum = arr => arr.reduce((a, b) => a + b, 0);

// Dauer in Minuten → "7:05 h" (erst runden, dann teilen – sonst entsteht "1:60")
function fmt(min) {
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${pad(m % 60)} h`;
}

const dateFmt = {
  long: new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }),
  today: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }),
  short: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' }),
  full: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
  date: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
  month: new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }),
};

/* ================= Datum ================= */

const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Immer lokal bauen – Safari liest "JJJJ-MM-TT" sonst als UTC.
const dateOf = (key, hhmm = '00:00', dayOffset = 0) => {
  const [y, m, d] = key.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d + dayOffset, h, mi);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const weekdayIndex = d => (d.getDay() + 6) % 7;                 // Mo = 0 … So = 6
const monday = d => addDays(d, -weekdayIndex(d));
const todayKey = () => keyOf(new Date());
const nowHHMM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// ISO-8601: Woche und Jahr richten sich nach dem Donnerstag der Woche
const thursday = d => addDays(d, 3 - weekdayIndex(d));
const isoYear = d => thursday(d).getFullYear();
function isoWeek(d) {
  const th = thursday(d);
  return 1 + Math.round((th - monday(new Date(th.getFullYear(), 0, 4))) / (7 * 864e5));
}
const isoWeekMonday = (year, week) => addDays(monday(new Date(year, 0, 4)), (week - 1) * 7);
const weeksInYear = year => isoWeek(new Date(year, 11, 28));
const weekLabel = d => `KW ${isoWeek(d)}/${isoYear(d)}`;

/* ================= Daten ================= */

// Prüft fremde/alte Daten streng – ungültige Einträge werden verworfen.
function sanitize(raw) {
  const days = {};
  const src = raw && typeof raw.days === 'object' && raw.days && !Array.isArray(raw.days) ? raw.days : {};
  for (const [key, blocks] of Object.entries(src)) {
    if (!DATE_KEY.test(key) || !Array.isArray(blocks)) continue;
    const clean = blocks
      .filter(b => b && HHMM.test(b.from) && (b.to === null || HHMM.test(b.to)) && b.from !== b.to)
      .map(b => ({ from: b.from, to: b.to }));
    if (clean.length) days[key] = sortBlocks(clean);
  }
  const name = typeof raw?.name === 'string' ? raw.name.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 80) : '';
  // meta: Änderungszeitpunkt je Tag und für den Namen – Grundlage für den Abgleich zwischen Geräten.
  // Ein Zeitstempel ohne Tag (gelöscht) bleibt stehen, damit der Tag nicht von einem anderen Gerät zurückkommt.
  const stamp = v => (Number.isFinite(v) && v > 0 ? v : 0);
  const metaDays = {};
  for (const [key, t] of Object.entries(raw?.meta?.days ?? {})) if (DATE_KEY.test(key) && stamp(t)) metaDays[key] = t;
  return { name, days, meta: { name: stamp(raw?.meta?.name), days: metaDays } };
}

function load() {
  try { return sanitize(JSON.parse(localStorage.getItem(STORAGE_KEY))); }
  catch { return sanitize(null); }
}

let data = load();
let saved = structuredClone(data);              // zuletzt gespeicherter Stand, um Änderungen zu erkennen

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  saved = structuredClone(data);
}

// Speichert und markiert jeden geänderten Tag (und den Namen) mit dem aktuellen Zeitpunkt.
function save() {
  for (const k of Object.keys(data.days)) if (!data.days[k].length) delete data.days[k];
  const now = Date.now();
  for (const k of new Set([...Object.keys(data.days), ...Object.keys(saved.days)])) {
    if (JSON.stringify(data.days[k]) !== JSON.stringify(saved.days[k])) data.meta.days[k] = now;
  }
  if (data.name !== saved.name) data.meta.name = now;
  persist();
  sync.schedule();
}

function sortBlocks(list) { return list.sort((a, b) => a.from.localeCompare(b.from)); }
function addBlock(key, block) {
  (data.days[key] ||= []).push(block);
  sortBlocks(data.days[key]);
}

// Start/Ende eines Blocks als echte Zeitpunkte (Sommerzeit wird so korrekt gerechnet)
// Offene Blöcke zählen live mit – außer sie laufen verdächtig lange (vergessen auszustempeln).
const openMinutes = (key, b) => (Date.now() - dateOf(key, b.from)) / MINUTE;
const isStale = (key, b) => b.to === null && openMinutes(key, b) >= STALE_OPEN_MIN;

function blockRange(key, b) {
  const start = dateOf(key, b.from);
  if (b.to === null) return openMinutes(key, b) > 0 && !isStale(key, b) ? [start, new Date()] : null;
  const end = dateOf(key, b.to, b.to <= b.from ? 1 : 0);
  return [start, end];
}
const blockMin = (key, b) => { const r = blockRange(key, b); return r ? (r[1] - r[0]) / MINUTE : 0; };
const dayMin = key => sum((data.days[key] || []).map(b => blockMin(key, b)));

function findOpen() {
  for (const [key, blocks] of Object.entries(data.days)) {
    const block = blocks.find(b => b.to === null);
    if (block) return { key, block };
  }
  return null;
}

// Überschneidet [start, end] einen anderen Block (auch vom Vortag über Mitternacht)?
function overlaps(key, start, end, ignore = null) {
  const d = dateOf(key);
  return [-1, 0, 1].some(off => {
    const k = keyOf(addDays(d, off));
    return (data.days[k] || []).some(b => {
      if (b === ignore) return false;
      const r = blockRange(k, b);
      return r && r[0] < end && start < r[1];
    });
  });
}

/* ================= Navigation ================= */

let view = 'day';
let currentDay = todayKey();
let weekStart = monday(new Date());

function show(next) {
  if (next === 'week' && view !== 'week') weekStart = monday(dateOf(currentDay));
  view = next;
  $$('.tabbar button').forEach(b => {
    if (b.dataset.view === next) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $$('.view').forEach(s => { s.hidden = s.id !== `view-${next}`; });
  window.scrollTo(0, 0);
  render();
}

$$('.tabbar button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.view === 'day') currentDay = todayKey();      // „Heute“ heißt immer heute
  show(b.dataset.view);
}));

/* ================= Tag ================= */

$$('[data-day-step]').forEach(b => b.addEventListener('click', () => {
  currentDay = keyOf(addDays(dateOf(currentDay), Number(b.dataset.dayStep)));
  renderDay();
}));
el.dayToday.addEventListener('click', () => { currentDay = todayKey(); renderDay(); });
el.dayPick.addEventListener('change', () => {
  if (DATE_KEY.test(el.dayPick.value)) { currentDay = el.dayPick.value; renderDay(); }
});

const dayShort = key => WEEKDAYS[weekdayIndex(dateOf(key))];

function renderDay() {
  const key = currentDay, isToday = key === todayKey(), d = dateOf(key);
  el.dayTitle.textContent = isToday ? `Heute, ${dateFmt.today.format(d)}` : dateFmt.long.format(d);
  el.dayPick.value = key;
  el.dayToday.hidden = isToday;
  el.dayTotal.textContent = fmt(dayMin(key));

  const blocks = data.days[key] || [];
  el.dayBlocks.innerHTML = blocks.length
    ? blocks.map((b, i) => `
      <button class="block${b.to === null ? ' open' : ''}" data-index="${i}" aria-label="Zeit ${esc(b.from)} bearbeiten">
        <span class="range">${esc(b.from)} – ${b.to === null ? 'läuft' : esc(b.to)}${b.to !== null && b.to <= b.from ? '<small>+1 Tag</small>' : ''}</span>
        <span class="dur">${isStale(key, b) ? 'vergessen?' : fmt(blockMin(key, b))}</span>
        <span class="chev" aria-hidden="true">›</span>
      </button>`).join('')
    : '<p class="empty">Noch keine Zeiten erfasst.</p>';

  // Formular vorbelegen: Von = Ende des letzten Blocks, Bis = jetzt (nur heute)
  const { from, to } = el.addForm;
  if (!from.value && !to.value) {
    const last = blocks.at(-1);
    from.value = last?.to ?? '';
    to.value = isToday && last?.to && last.to < nowHHMM() ? nowHHMM() : '';
  }

  const open = findOpen();
  el.clockBtn.hidden = !isToday && !open;
  el.clockBtn.textContent = open
    ? `Ausstempeln (seit ${open.key === todayKey() ? '' : `${dayShort(open.key)} `}${open.block.from})`
    : 'Jetzt einstempeln';
}

el.dayBlocks.addEventListener('click', ev => {
  const btn = ev.target.closest('.block');
  if (btn) openBlockDialog(currentDay, data.days[currentDay][Number(btn.dataset.index)]);
});

// Gemeinsame Prüfung für Neu und Bearbeiten. Liefert false, wenn der Nutzer abbricht.
function confirmBlock(key, block, ignore = null) {
  if (block.to !== null && block.to < block.from && !confirm(`Endet ${block.to} am Folgetag (über Mitternacht)?`)) return false;
  const range = blockRange(key, block);
  return !range || !overlaps(key, range[0], range[1], ignore)
    || confirm('Diese Zeit überschneidet sich mit einem anderen Eintrag. Trotzdem speichern?');
}

el.addForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const { from, to } = el.addForm;
  if (!HHMM.test(from.value) || !HHMM.test(to.value)) return alert('Bitte Von und Bis angeben.');
  if (from.value === to.value) return alert('Von und Bis sind gleich.');
  const block = { from: from.value, to: to.value };
  if (!confirmBlock(currentDay, block)) return;
  addBlock(currentDay, block);
  save();
  el.addForm.reset();
  render();
});

el.clockBtn.addEventListener('click', () => {
  const open = findOpen();
  if (!open) {
    addBlock(todayKey(), { from: nowHHMM(), to: null });
  } else if (isStale(open.key, open.block)) {
    // Vergessen auszustempeln: nachfragen statt still 20 Stunden zu buchen
    return openBlockDialog(open.key, open.block, `Seit ${dayShort(open.key)} ${open.block.from} eingestempelt – wann hast du aufgehört?`);
  } else if (openMinutes(open.key, open.block) < 1) {
    const list = data.days[open.key];
    list.splice(list.indexOf(open.block), 1);           // unter einer Minute: verwerfen
  } else {
    open.block.to = nowHHMM();
  }
  save();
  render();
});

/* ================= Block bearbeiten ================= */

let editing = null; // { key, block }
const bf = el.blockForm;

function openBlockDialog(key, block, hint = '') {
  editing = { key, block };
  $('#block-title').textContent = `${dayShort(key)}, ${dateFmt.date.format(dateOf(key))}`;
  const stale = isStale(key, block);
  $('#block-hint').textContent = hint || (stale ? 'Läuft verdächtig lange – bitte das Ende eintragen.' : block.to === null ? 'Läuft gerade – „Bis“ leer lassen, damit die Zeit weiterläuft.' : '');
  bf.from.value = block.from;
  bf.to.value = block.to ?? '';
  bf.to.required = block.to !== null || stale;
  el.blockDialog.showModal();
}

bf.addEventListener('submit', ev => {
  const { key, block } = editing;
  const next = { from: bf.from.value, to: bf.to.value || null };
  if (!HHMM.test(next.from) || (next.to !== null && !HHMM.test(next.to)) || next.from === next.to) {
    ev.preventDefault();
    return alert('Bitte gültige Zeiten angeben.');
  }
  if (next.to === null && block.to !== null) next.to = block.to;     // abgeschlossene Blöcke bleiben abgeschlossen
  if (next.to === null && isStale(key, block)) { ev.preventDefault(); return alert('Bitte angeben, wann du aufgehört hast.'); }
  if (!confirmBlock(key, next, block)) return ev.preventDefault();
  Object.assign(block, next);
  sortBlocks(data.days[key]);
  save();
  render();
});

$('#block-delete').addEventListener('click', () => {
  const { key, block } = editing;
  if (!confirm(`${block.from} – ${block.to ?? 'läuft'} löschen?`)) return;
  const list = data.days[key];
  list.splice(list.indexOf(block), 1);
  el.blockDialog.close();
  save();
  render();
});
$('#block-cancel').addEventListener('click', () => el.blockDialog.close());

/* ================= Woche ================= */

$$('[data-week-step]').forEach(b => b.addEventListener('click', () => {
  weekStart = addDays(weekStart, 7 * Number(b.dataset.weekStep));
  renderWeek();
}));

const weekKeys = start => WEEKDAYS.map((_, i) => keyOf(addDays(start, i)));

function renderWeek() {
  el.weekTitle.textContent = weekLabel(weekStart);
  el.weekRange.textContent = `${dateFmt.short.format(weekStart)} – ${dateFmt.short.format(addDays(weekStart, 6))}`;
  const keys = weekKeys(weekStart), mins = keys.map(dayMin);
  el.weekDays.innerHTML = keys.map((key, i) => {
    const spans = (data.days[key] || []).map(b => `${b.from}–${b.to ?? 'läuft'}`).join(', ');
    return `<button class="wday${key === todayKey() ? ' today' : ''}" data-key="${key}">
      <span class="name">${WEEKDAYS[i]}<small>${dateFmt.short.format(dateOf(key))}</small></span>
      <span class="spans">${esc(spans) || '–'}</span>
      <span class="dur">${mins[i] ? fmt(mins[i]) : ''}</span>
    </button>`;
  }).join('');
  el.weekTotal.textContent = fmt(sum(mins));
}

el.weekDays.addEventListener('click', ev => {
  const b = ev.target.closest('.wday');
  if (!b) return;
  currentDay = b.dataset.key;
  show('day');
});

/* ================= Dashboard ================= */

let scope = 'week';
$$('[data-scope]').forEach(b => b.addEventListener('click', () => {
  scope = b.dataset.scope;
  $$('[data-scope]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderDash();
}));

function renderDash() {
  el.greeting.textContent = data.name ? `Hallo, ${data.name}` : '';

  const weekKeysNow = weekKeys(monday(new Date()));
  const weekMins = weekKeysNow.map(dayMin);
  const weekTotal = sum(weekMins), worked = weekMins.filter(Boolean).length;
  el.dashWeek.textContent = fmt(weekTotal);
  el.dashWeekSub.textContent = `${weekLabel(new Date())} · ${plural(worked, 'Arbeitstag', 'Arbeitstage')}` +
    (worked ? ` · Ø ${fmt(weekTotal / worked)} pro Tag` : '');

  const minsByDay = new Map(Object.keys(data.days).map(k => [k, dayMin(k)]).filter(([, m]) => m > 0));
  renderPeakDays(weekKeysNow, weekMins, minsByDay);
  renderPeakHours(scope === 'week' ? weekKeysNow : [...minsByDay.keys()]);
}

// Peak-Tage: diese Woche = Stunden je Tag; gesamt = Ø je Wochentag + die fünf stärksten Tage
function renderPeakDays(weekKeysNow, weekMins, minsByDay) {
  let values, summary, counts = [];
  if (scope === 'week') {
    values = weekMins;
    const i = values.indexOf(Math.max(...values));
    summary = values[i] ? `Stärkster Tag: ${dateFmt.full.format(dateOf(weekKeysNow[i]))} mit ${fmt(values[i])}` : 'Diese Woche noch keine Zeiten.';
    el.topDays.hidden = true;
  } else {
    const total = Array(7).fill(0), count = Array(7).fill(0);
    for (const [k, m] of minsByDay) { const wd = weekdayIndex(dateOf(k)); total[wd] += m; count[wd]++; }
    values = total.map((t, i) => (count[i] ? t / count[i] : 0));
    counts = count;
    summary = minsByDay.size ? `Ø je Wochentag · ${plural(minsByDay.size, 'Arbeitstag', 'Arbeitstage')} erfasst` : 'Noch keine Daten.';
    const best = [...minsByDay].sort((a, b) => b[1] - a[1]).slice(0, 5);
    el.topDays.innerHTML = best.map(([k, m]) => `<li><span>${dateFmt.full.format(dateOf(k))}</span><b>${fmt(m)}</b></li>`).join('');
    el.topDays.hidden = !best.length;
  }
  el.daysSummary.textContent = summary;
  renderBars(el.daysChart, values, {
    label: i => WEEKDAYS[i],
    tip: i => (scope === 'week' ? `${dateFmt.full.format(dateOf(weekKeysNow[i]))} · ${fmt(values[i])}` : `${WEEKDAYS[i]} · Ø ${fmt(values[i])} (${plural(counts[i], 'Tag', 'Tage')})`),
    aria: 'Arbeitsstunden je Wochentag',
  });
}

// Peak-Uhrzeiten: gearbeitete Minuten je Stunde des Tages (0–23)
function renderPeakHours(keys) {
  const hours = Array(24).fill(0);
  for (const k of keys) for (const b of data.days[k] || []) {
    const r = blockRange(k, b);
    if (!r) continue;
    for (let t = r[0]; t < r[1];) {
      const next = new Date(t); next.setHours(t.getHours() + 1, 0, 0, 0);
      const end = next < r[1] ? next : r[1];
      hours[t.getHours()] += (end - t) / MINUTE;
      t = end;
    }
  }
  const h = hours.indexOf(Math.max(...hours));
  el.hoursSummary.textContent = hours[h] ? `Am meisten gearbeitet zwischen ${h}:00 und ${h + 1}:00 Uhr` : 'Noch keine Daten.';
  renderBars(el.hoursChart, hours, {
    label: i => (i % 3 ? '' : String(i)),
    tip: i => `${i}:00–${i + 1}:00 Uhr · ${fmt(hours[i])}`,
    aria: 'Arbeitsstunden je Uhrzeit',
  });
}

// Balkendiagramm einer Reihe (Werte in Minuten); der höchste Balken wird hervorgehoben und beschriftet.
function renderBars(container, values, { label, tip, aria }) {
  const W = 360, HEIGHT = 170, LEFT = 26, RIGHT = 4, TOP = 16, BOTTOM = 18;
  const plotH = HEIGHT - TOP - BOTTOM, band = (W - LEFT - RIGHT) / values.length, bw = Math.min(28, band * 0.7);
  const peak = Math.max(...values), peakIndex = values.indexOf(peak);
  const maxHours = Math.max(1, peak / 60);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => maxHours / s <= 4) ?? 1000;
  const yMax = Math.ceil(maxHours / step) * step;
  const y = min => TOP + plotH - (min / 60 / yMax) * plotH;
  const cx = i => LEFT + band * i + band / 2;

  let svg = `<svg viewBox="0 0 ${W} ${HEIGHT}" role="img" aria-label="${aria}">`;
  for (let v = 0; v <= yMax + 1e-9; v += step) {
    const yy = y(v * 60);
    svg += `<line class="${v ? 'gridline' : 'baseline'}" x1="${LEFT}" x2="${W - RIGHT}" y1="${yy}" y2="${yy}"/>` +
           `<text x="${LEFT - 4}" y="${yy + 3}" text-anchor="end">${v.toLocaleString('de-DE')}</text>`;
  }
  values.forEach((m, i) => {
    svg += `<g data-index="${i}"><title>${esc(tip(i))}</title><rect class="hit" x="${LEFT + band * i}" y="${TOP}" width="${band}" height="${plotH}"/>`;
    if (m) {
      const x = cx(i) - bw / 2, top = y(m), r = Math.min(3, y(0) - top, bw / 2);
      svg += `<path class="bar${i === peakIndex ? ' peak' : ''}" d="M${x},${y(0)}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${y(0)}Z"/>`;
    }
    svg += `</g><text x="${cx(i)}" y="${HEIGHT - 5}" text-anchor="middle">${label(i)}</text>`;
  });
  if (peak) svg += `<text class="peak-label" x="${cx(peakIndex)}" y="${y(peak) - 4}" text-anchor="middle">${fmt(peak).replace(' h', '')}</text>`;
  container.innerHTML = `${svg}</svg>`;

  const showTip = (ev, i) => {
    const tt = el.tooltip;
    tt.textContent = tip(i);
    tt.hidden = false;
    const r = tt.getBoundingClientRect();
    tt.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2))}px`;
    tt.style.top = `${Math.max(8, ev.clientY - r.height - 16)}px`;
  };
  $$('g[data-index]', container).forEach(g => {
    const i = Number(g.dataset.index);
    g.addEventListener('pointerdown', ev => showTip(ev, i));
    g.addEventListener('pointermove', ev => showTip(ev, i));
    g.addEventListener('pointerleave', hideTip);
  });
}
const hideTip = () => { el.tooltip.hidden = true; };
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.chart')) hideTip(); });
document.addEventListener('pointercancel', hideTip);
addEventListener('scroll', hideTip, { passive: true });

/* ================= Profil & Backup ================= */

function renderSettings() {
  if (document.activeElement !== el.userName) el.userName.value = data.name;
}

let nameTimer;
function saveName() {
  clearTimeout(nameTimer);
  data.name = sanitize({ name: el.userName.value }).name;
  save();
  el.greeting.textContent = data.name ? `Hallo, ${data.name}` : '';
}
el.userName.addEventListener('input', () => { clearTimeout(nameTimer); nameTimer = setTimeout(saveName, 400); });
el.userName.addEventListener('change', saveName);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveName(); });
el.userName.addEventListener('keydown', ev => { if (ev.key === 'Enter') el.userName.blur(); });

$('#backup-save').addEventListener('click', () => {
  shareOrDownload(new File([JSON.stringify(data, null, 2)], `ninjatimetable-${todayKey()}.json`, { type: 'application/json' }));
});

$('#backup-load').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (!raw || typeof raw.days !== 'object' || raw.days === null || Array.isArray(raw.days)) throw new Error('Keine gültige Backup-Datei');
    const next = sanitize(raw);
    if (!confirm(`Backup mit ${plural(Object.keys(next.days).length, 'Tag', 'Tagen')} laden? Die aktuellen Daten werden ersetzt.`)) return;
    data = next;
    save();
    render();
  } catch (e) {
    alert(`Laden fehlgeschlagen: ${e.message}`);
  }
});

// iPhone: Teilen-Menü (in Dateien sichern, AirDrop …); sonst normaler Download.
// In der Home-Bildschirm-App führt ein Download in eine Sackgasse – dort nur teilen.
async function shareOrDownload(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return; }
    catch (e) {
      if (e.name === 'AbortError') return;
      if (isStandalone) return alert(`Teilen fehlgeschlagen (${e.message}). Bitte noch einmal versuchen.`);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ================= Excel-Export ================= */

let exportMode = 'month';
const ef = el.exportForm;

function exportRange() {
  if (exportMode === 'month') {
    const [y, m] = (ef.month.value || '').split('-').map(Number);
    if (!y || !m) return null;
    const start = new Date(y, m - 1, 1);
    return { start, end: new Date(y, m, 1), label: dateFmt.month.format(start), file: ef.month.value };
  }
  if (!DATE_KEY.test(ef.fromWeek.value) || !DATE_KEY.test(ef.toWeek.value)) return null;
  const start = dateOf(ef.fromWeek.value), last = dateOf(ef.toWeek.value);
  if (last < start) return { error: '„Bis“ liegt vor „Von“.' };
  const same = +last === +start;
  const fileKw = d => `${isoYear(d)}-KW${pad(isoWeek(d))}`;
  return {
    start, end: addDays(last, 7),
    label: same ? weekLabel(start) : `${weekLabel(start)} – ${weekLabel(last)}`,
    file: same ? fileKw(start) : `${fileKw(start)}_${fileKw(last)}`,
  };
}

// Wochenliste: zwei Jahre zurück bis acht Wochen voraus, neueste oben
function fillWeekOptions() {
  const current = monday(new Date());
  const options = [];
  for (let i = 8; i >= -104; i--) {
    const mo = addDays(current, 7 * i);
    options.push(`<option value="${keyOf(mo)}">${weekLabel(mo)} · ${dateFmt.short.format(mo)}–${dateFmt.short.format(addDays(mo, 6))}</option>`);
  }
  ef.fromWeek.innerHTML = ef.toWeek.innerHTML = options.join('');
  ef.fromWeek.value = ef.toWeek.value = keyOf(current);
}

function updateExportInfo() {
  const r = exportRange();
  el.exportInfo.textContent = r?.error ?? (r
    ? `${dateFmt.date.format(r.start)} – ${dateFmt.date.format(addDays(r.end, -1))}`
    : 'Bitte einen Zeitraum wählen.');
}

function setExportMode(mode) {
  exportMode = mode;
  $$('[data-export-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.exportMode === mode)));
  $('#export-month').hidden = mode !== 'month';
  $('#export-weeks').hidden = mode !== 'weeks';
  updateExportInfo();
}

$$('[data-export-mode]').forEach(b => b.addEventListener('click', () => setExportMode(b.dataset.exportMode)));
ef.addEventListener('input', updateExportInfo);
$('#export-cancel').addEventListener('click', () => el.exportDialog.close());

$('#export-open').addEventListener('click', () => {
  // Anfang des Monats: meist will man den Vormonat abrechnen
  const now = new Date(), m = new Date(now.getFullYear(), now.getMonth() - (now.getDate() <= 7 ? 1 : 0), 1);
  ef.month.value = `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
  fillWeekOptions();
  saveName();                                   // evtl. noch nicht gespeicherte Eingabe übernehmen
  ef.employee.value = data.name;
  setExportMode(exportMode);
  el.exportDialog.showModal();
});

ef.addEventListener('submit', ev => {
  const range = exportRange();
  if (!range || range.error) { ev.preventDefault(); updateExportInfo(); return; }
  const name = sanitize({ name: ef.employee.value }).name;
  if (!name) { ev.preventDefault(); ef.employee.focus(); return; }
  if (name !== data.name) {                     // Name aus dem Export ins Profil übernehmen
    data.name = el.userName.value = name;
    save();
  }
  exportXlsx(range);
});

// Zellen-Stile (Index in cellXfs, siehe buildXlsx)
const XS = { bold: 1, hours: 2, hoursBold: 3, date: 4, time: 5 };
const excelDate = d => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5;
const excelTime = hhmm => { const [h, m] = hhmm.split(':').map(Number); return (h * 60 + m) / 1440; };
const hoursOf = min => Math.round(min / 60 * 1e4) / 1e4;

function exportXlsx({ start, end, label, file }) {
  const header = cols => cols.map(v => ({ v, s: XS.bold }));
  const zeiten = [header(['Datum', 'Tag', 'KW', 'Von', 'Bis', 'Stunden'])];
  const tage = [header(['Datum', 'Tag', 'KW', 'Stunden'])];
  const weeks = new Map();

  for (let d = new Date(start); d < end; d = addDays(d, 1)) {
    const key = keyOf(d), wd = WEEKDAYS[weekdayIndex(d)], kw = isoWeek(d), min = dayMin(key);
    for (const b of data.days[key] || []) {
      zeiten.push([{ v: excelDate(d), s: XS.date }, wd, kw, { v: excelTime(b.from), s: XS.time },
        b.to === null ? 'läuft' : { v: excelTime(b.to), s: XS.time }, { v: hoursOf(blockMin(key, b)), s: XS.hours }]);
    }
    tage.push([{ v: excelDate(d), s: XS.date }, wd, kw, { v: hoursOf(min), s: XS.hours }]);
    const wk = weekLabel(d), w = weeks.get(wk) || { min: 0, days: 0 };
    weeks.set(wk, { min: w.min + min, days: w.days + 1 });
  }
  // Kopf auf beiden Blättern: Zeitraum und Name der mitarbeitenden Person
  const intro = [
    [{ v: `Arbeitszeit ${label}`, s: XS.bold }],
    [{ v: 'Name Mitarbeitende Person', s: XS.bold }, data.name],
    [],
  ];
  // Excel-Zeilen der Datenzeilen (1-basiert): nach Kopf und Spaltenüberschrift
  const firstRow = intro.length + 2;
  const sumRange = (col, rows) => `SUM(${col}${firstRow}:${col}${intro.length + rows.length})`;

  const zeitenSheet = [...intro, ...zeiten, [],
    [{ v: 'Gesamt', s: XS.bold }, '', '', '', '', { f: sumRange('F', zeiten), s: XS.hoursBold }]];
  const uebersicht = [...intro, ...tage, [],
    ...[...weeks].map(([wk, w]) => [`Summe ${wk}${w.days < 7 ? ' (anteilig)' : ''}`, '', '', { v: hoursOf(w.min), s: XS.hours }]),
    [{ v: 'Gesamt', s: XS.bold }, '', '', { f: sumRange('D', tage), s: XS.hoursBold }]];

  const blob = buildXlsx([
    { name: 'Übersicht', rows: uebersicht, widths: [26, 6, 6, 10] },
    { name: 'Zeiten', rows: zeitenSheet, widths: [26, 6, 6, 8, 8, 10] },
  ]);
  shareOrDownload(new File([blob], `Arbeitszeit-${file}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

// Zelle: Text | Zahl | { v, s } | { f: Formel, s }. Leere Zellen werden ausgelassen.
function buildXlsx(sheets) {
  const xml = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = 'http://schemas.openxmlformats.org';
  const cell = (c, ref) => {
    const { v, s, f } = c !== null && typeof c === 'object' ? c : { v: c };
    const st = s ? ` s="${s}"` : '';
    if (f) return `<c r="${ref}"${st}><f>${f}</f></c>`;
    if (v === '' || v === undefined) return '';
    return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t>${xml(v)}</t></is></c>`;
  };
  const sheetXml = ({ rows, widths }) => `${head}<worksheet xmlns="${NS}/spreadsheetml/2006/main">` +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>` +
    rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cell(c, String.fromCharCode(65 + i) + (r + 1))).join('')}</row>`).join('') +
    '</sheetData></worksheet>';
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`;

  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="${NS}/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>',
    '_rels/.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>` +
      sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>',
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${NS}/package/2006/relationships">` +
      sheets.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') +
      rel(`rId${sheets.length + 1}`, 'styles', 'styles.xml') + '</Relationships>',
    // cellXfs: 0 Standard · 1 fett · 2 Stunden 0,00 · 3 Stunden fett · 4 Datum · 5 Uhrzeit h:mm
    'xl/styles.xml': `${head}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">' +
      [[0, 0], [0, 1], [2, 0], [2, 1], [14, 0], [20, 0]].map(([num, font]) =>
        `<xf numFmtId="${num}" fontId="${font}" fillId="0" borderId="0" xfId="0"${num ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}/>`).join('') +
      '</cellXfs></styleSheet>',
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  return zipStore(files);
}

// Minimaler ZIP-Writer (Methode „stored“, unkomprimiert) – genügt für .xlsx
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = bytes => { let c = 0xFFFFFFFF; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function zipStore(files) {
  const enc = new TextEncoder(), DOS_DATE = 0x0021; // 01.01.1980
  const local = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = enc.encode(name), body = enc.encode(text), crc = crc32(body);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(12, DOS_DATE, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, body.length, true); lh.setUint32(22, body.length, true); lh.setUint16(26, nameBytes.length, true);
    local.push(lh, nameBytes, body);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(14, DOS_DATE, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true); ch.setUint32(24, body.length, true); ch.setUint16(28, nameBytes.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const count = central.length / 2, size = sum(central.map(p => p.byteLength));
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end]);
}

/* ================= GitHub-Synchronisierung (Ende-zu-Ende verschlüsselt) =================
 * Die Daten liegen als data/zeiten.json im angegebenen Repo – verschlüsselt mit AES-256-GCM.
 * Der Schlüssel wird per PBKDF2 aus dem Passwort abgeleitet und nicht exportierbar in IndexedDB
 * gespeichert; Passwort und Klartext verlassen das Gerät nie. */

const SYNC_KEY = 'ninjatimetable.sync';         // { repo, token, salt } – im localStorage
const SYNC_PATH = 'data/zeiten.json';
const PBKDF2_ITERATIONS = 600_000;
const SYNC_DELAY_MS = 3000;

const b64 = {
  encode(bytes) {
    const arr = new Uint8Array(bytes);
    let s = '';
    for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
    return btoa(s);
  },
  decode: str => Uint8Array.from(atob(str.replace(/\s/g, '')), c => c.charCodeAt(0)),
};

// Kleiner IndexedDB-Speicher für den CryptoKey (lässt sich dort nicht auslesen, nur benutzen)
const keyStore = {
  open: () => new Promise((resolve, reject) => {
    const req = indexedDB.open('ninjatimetable', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }),
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction('keys', mode).objectStore('keys'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },
  get: () => keyStore.run('readonly', s => s.get('sync')),
  set: key => keyStore.run('readwrite', s => s.put(key, 'sync')),
  clear: () => keyStore.run('readwrite', s => s.delete('sync')),
};

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encrypt(key, salt, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, salt: b64.encode(salt) }, iv: b64.encode(iv), ct: b64.encode(ct) };
}

async function decrypt(key, envelope) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.decode(envelope.iv) }, key, b64.decode(envelope.ct));
  return sanitize(JSON.parse(new TextDecoder().decode(plain)));
}

// Abgleich zweier Stände: je Tag (und für den Namen) gewinnt die jüngere Änderung.
function merge(local, remote) {
  const out = { name: local.name, days: {}, meta: { name: local.meta.name, days: {} } };
  if (remote.meta.name > local.meta.name) { out.name = remote.name; out.meta.name = remote.meta.name; }
  const keys = new Set([local, remote].flatMap(d => [...Object.keys(d.days), ...Object.keys(d.meta.days)]));
  for (const k of keys) {
    const src = (remote.meta.days[k] ?? 0) > (local.meta.days[k] ?? 0) ? remote : local;
    if (src.days[k]) out.days[k] = structuredClone(src.days[k]);
    if (src.meta.days[k]) out.meta.days[k] = src.meta.days[k];
  }
  return out;
}

// Stabile Darstellung (sortierte Schlüssel) zum Vergleichen zweier Stände
const canonical = d => JSON.stringify({
  name: d.name,
  days: Object.fromEntries(Object.entries(d.days).sort()),
  meta: { name: d.meta.name, days: Object.fromEntries(Object.entries(d.meta.days).sort()) },
});

class SyncError extends Error {}

const sync = {
  config: null, key: null, timer: 0, running: null, again: false,

  async init() {
    try { this.config = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch { this.config = null; }
    if (this.config) this.key = await keyStore.get().catch(() => null);
    this.renderSettings();
    if (this.ready) this.run();
  },

  get ready() { return Boolean(this.config && this.key); },

  async api(method, body) {
    const { repo, token } = this.config;
    const url = `https://api.github.com/repos/${repo}/contents/${SYNC_PATH}`;
    const res = await fetch(method === 'GET' ? `${url}?t=${Date.now()}` : url, {
      method, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      body: body && JSON.stringify(body),
    });
    if (res.status === 401) throw new SyncError('Token ungültig oder abgelaufen.');
    if (res.status === 403) throw new SyncError('Token hat keine Schreibrechte (Contents: Read and write).');
    if (method === 'GET' && res.status === 404) return null;
    if (res.status === 404) throw new SyncError('Repo nicht gefunden – Name prüfen oder Token-Zugriff erweitern.');
    if (res.status === 409 || res.status === 422) return { conflict: true };
    if (!res.ok) throw new SyncError(`GitHub antwortet mit Fehler ${res.status}.`);
    return res.json();
  },

  async readRemote() {
    const file = await this.api('GET');
    if (!file) return { sha: undefined, envelope: null };
    return { sha: file.sha, envelope: JSON.parse(new TextDecoder().decode(b64.decode(file.content))) };
  },

  schedule() {
    if (!this.ready) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), SYNC_DELAY_MS);
    this.status('Änderung wird hochgeladen …');
  },

  // Holen → zusammenführen → ggf. lokal übernehmen → ggf. hochladen. Läuft nie doppelt.
  async run() {
    if (!this.ready) return;
    if (this.running) { this.again = true; return this.running; }
    clearTimeout(this.timer);
    this.running = (async () => {
      this.status('Synchronisiere …');
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const { sha, envelope } = await this.readRemote();
          let remote = null;
          if (envelope) {
            if (envelope.kdf?.salt !== this.config.salt) throw new SyncError('Die Daten wurden mit einem anderen Passwort verschlüsselt – bitte neu verbinden.');
            remote = await decrypt(this.key, envelope).catch(() => { throw new SyncError('Entschlüsseln fehlgeschlagen – bitte neu verbinden.'); });
          }
          const merged = remote ? merge(data, remote) : data;
          if (canonical(merged) !== canonical(data)) { data = merged; persist(); render(); }
          if (remote && canonical(merged) === canonical(remote)) break;
          const content = btoa(JSON.stringify(await encrypt(this.key, b64.decode(this.config.salt), merged)));
          const res = await this.api('PUT', { message: 'NinjaTimetable: Zeiten aktualisiert', content, sha });
          if (!res.conflict) break;                     // sonst: jemand war schneller → neu holen
        }
        this.status(`Synchronisiert · ${nowHHMM()} Uhr`);
      } catch (e) {
        this.status(e instanceof SyncError ? e.message : navigator.onLine ? `Fehler: ${e.message}` : 'Offline – wird später synchronisiert.', true);
      } finally {
        this.running = null;
        if (this.again) { this.again = false; this.run(); }
      }
    })();
    return this.running;
  },

  async connect(repo, token, password) {
    this.config = { repo, token, salt: '' };
    const { envelope } = await this.readRemote();
    const salt = envelope ? b64.decode(envelope.kdf.salt) : crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(password, salt);
    if (envelope) await decrypt(key, envelope).catch(() => { throw new SyncError('Passwort falsch.'); });
    this.config.salt = b64.encode(salt);
    this.key = key;
    localStorage.setItem(SYNC_KEY, JSON.stringify(this.config));
    await keyStore.set(key).catch(() => {});      // ohne IndexedDB: Passwort nach Neustart erneut nötig
    this.renderSettings();
    await this.run();
  },

  async disconnect() {
    clearTimeout(this.timer);
    this.config = this.key = null;
    localStorage.removeItem(SYNC_KEY);
    await keyStore.clear().catch(() => {});
    this.renderSettings();
  },

  status(text, isError = false) {
    el.syncStatus.textContent = text;
    el.syncStatus.classList.toggle('error', isError);
  },

  renderSettings() {
    const connected = this.ready;
    el.syncForm.hidden = connected;
    el.syncConnected.hidden = !connected;
    if (connected) el.syncRepo.textContent = this.config.repo;
    else if (this.config) this.status('Bitte Passwort erneut eingeben.', true);
    else this.status('Nicht verbunden – Daten liegen nur auf diesem Gerät.');
    if (this.config && !connected) el.syncForm.repo.value = this.config.repo;
  },
};

el.syncForm.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = el.syncForm, repo = f.repo.value.trim(), token = f.token.value.trim(), password = f.password.value;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return sync.status('Repo bitte als „besitzer/name“ angeben.', true);
  if (password.length < 8) return sync.status('Passwort bitte mit mindestens 8 Zeichen.', true);
  const button = f.querySelector('button[type="submit"]');
  button.disabled = true;
  sync.status('Verbinde …');
  try {
    await sync.connect(repo, token, password);
    f.reset();
  } catch (e) {
    sync.config = null;
    sync.status(e instanceof SyncError ? e.message : `Verbindung fehlgeschlagen: ${e.message}`, true);
  } finally {
    button.disabled = false;
  }
});
$('#sync-now').addEventListener('click', () => sync.run());
$('#sync-disconnect').addEventListener('click', () => {
  if (confirm('Synchronisierung auf diesem Gerät beenden? Die Daten bleiben hier und auf GitHub erhalten.')) sync.disconnect();
});
addEventListener('online', () => sync.run());

/* ================= Render & Lebenszyklus ================= */

function render() {
  hideTip();
  if (view === 'day') renderDay();
  else if (view === 'week') renderWeek();
  else if (view === 'dash') renderDash();
  else renderSettings();
}

// Zurück aus dem Hintergrund: an einem neuen Tag oder nach längerer Pause wieder „Heute“ zeigen
const RETURN_TO_TODAY_MS = 30 * MINUTE;
let lastToday = todayKey(), hiddenSince = 0;
function refresh() {
  const today = todayKey();
  const away = hiddenSince && Date.now() - hiddenSince > RETURN_TO_TODAY_MS;
  hiddenSince = 0;
  if (today !== lastToday || away) {
    lastToday = today;
    if (!el.exportDialog.open && !el.blockDialog.open) { currentDay = today; return show('day'); }
  }
  if (!el.exportDialog.open && !el.blockDialog.open) render();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenSince = Date.now();
  else { refresh(); sync.run(); }
});
addEventListener('pageshow', refresh);                               // Safari: Rückkehr aus dem bfcache
setInterval(() => { if (!document.hidden && findOpen()) refresh(); }, 30_000);
addEventListener('storage', e => { if (e.key === STORAGE_KEY) { data = load(); saved = structuredClone(data); render(); } });

$('#standalone-hint').hidden = isStandalone;

// Safari darf Website-Daten nach längerer Nichtnutzung löschen – um dauerhaften Speicher bitten
navigator.storage?.persist?.().catch(() => {});

render();
sync.init();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
