'use strict';

/* ================================================================
   NinjaTimetable – simple Zeiterfassung, alles lokal im Browser.
   Datenmodell (localStorage):
     entries:  [{ id, project, note, start, end }]  (ms-Timestamps, end=null = läuft)
     projects: { [name]: slot }                     (feste Farbslots 0..7, danach "Andere")
   ================================================================ */

const STORE_KEY = 'ninjatimetable.v1';
const SLOTS = 8;
const DAY = 86400000;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- Persistenz ---------- */

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (raw && Array.isArray(raw.entries)) return { entries: raw.entries, projects: raw.projects || {} };
  } catch { /* kaputte Daten -> leer starten */ }
  return { entries: [], projects: {} };
}
let state = load();
const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state));

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function ensureProject(name) {
  if (!(name in state.projects)) state.projects[name] = Object.keys(state.projects).length;
}
const slotOf = name => state.projects[name] ?? SLOTS;
const colorOf = name => slotOf(name) < SLOTS ? `var(--series-${slotOf(name) + 1})` : 'var(--other)';
const running = () => state.entries.find(e => e.end == null);

/* ---------- Zeit-Helfer ---------- */

const pad = n => String(n).padStart(2, '0');
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
function startOfWeek(t) {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Montag
  return d.getTime();
}
const toDateInput = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const toTimeInput = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromInputs = (date, time) => new Date(`${date}T${time}`).getTime();

function fmtDur(ms, withSeconds = false) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return withSeconds ? `${h}:${pad(m)}:${pad(s % 60)}` : `${h}:${pad(m)}`;
}
const fmtHours = ms => (ms / 3600000).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' h';
const fmtDay = t => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtDate = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

const endOf = e => e.end ?? Date.now();
const overlap = (e, a, b) => Math.max(0, Math.min(endOf(e), b) - Math.max(e.start, a));

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- Tabs ---------- */

$$('.tabs button').forEach(btn => btn.addEventListener('click', () => {
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
  $$('.tab').forEach(s => { s.hidden = s.id !== 'tab-' + btn.dataset.tab; });
  render();
}));

/* ---------- Timer ---------- */

$('#timer-form').addEventListener('submit', ev => {
  ev.preventDefault();
  const r = running();
  if (r) {
    r.end = Date.now();
  } else {
    const project = $('#t-project').value.trim();
    if (!project) return;
    ensureProject(project);
    state.entries.push({ id: uid(), project, note: $('#t-note').value.trim(), start: Date.now(), end: null });
  }
  save();
  render();
});

function renderTimer() {
  const r = running();
  const btn = $('#t-toggle');
  btn.textContent = r ? 'Stop' : 'Start';
  btn.classList.toggle('stop', !!r);
  $('#t-project').disabled = $('#t-note').disabled = !!r;
  $('#t-running').hidden = !r;
  if (r) {
    $('#t-project').value = r.project;
    $('#t-note').value = r.note;
    $('#t-running-label').innerHTML =
      `<span class="swatch" style="background:${colorOf(r.project)}"></span> ${esc(r.project)}` +
      ` <span class="muted">seit ${toTimeInput(r.start)}</span>`;
    $('#t-elapsed').textContent = fmtDur(Date.now() - r.start, true);
    document.title = `${fmtDur(Date.now() - r.start)} · ${r.project} – NinjaTimetable`;
  } else {
    document.title = 'NinjaTimetable';
  }
}

/* ---------- Nachtragen ---------- */

const manual = $('#manual-form');
manual.date.value = toDateInput(Date.now());
manual.addEventListener('submit', ev => {
  ev.preventDefault();
  const project = manual.project.value.trim();
  let start = fromInputs(manual.date.value, manual.from.value);
  let end = fromInputs(manual.date.value, manual.to.value);
  if (end <= start) end = addDays(end, 1); // über Mitternacht
  ensureProject(project);
  state.entries.push({ id: uid(), project, note: manual.note.value.trim(), start, end });
  save();
  manual.note.value = manual.from.value = manual.to.value = '';
  render();
});

/* ---------- Eintragsliste ---------- */

let listWeek = startOfWeek(Date.now());
$$('[data-nav]').forEach(b => b.addEventListener('click', () => {
  listWeek = addDays(listWeek, 7 * Number(b.dataset.nav));
  renderList();
}));

function renderList() {
  const a = listWeek, b = addDays(a, 7);
  $('#list-period').textContent = `${fmtDate(a)} – ${fmtDate(addDays(b, -1))}`;
  const items = state.entries.filter(e => e.start < b && endOf(e) > a).sort((x, y) => y.start - x.start);
  if (!items.length) {
    $('#entries').innerHTML = '<p class="empty">Keine Einträge in dieser Woche.</p>';
    return;
  }
  const byDay = new Map();
  for (const e of items) {
    const d = startOfDay(e.start);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(e);
  }
  $('#entries').innerHTML = [...byDay].map(([d, list]) => {
    const total = list.reduce((s, e) => s + endOf(e) - e.start, 0);
    return `<div class="day">
      <div class="day-head"><span>${fmtDay(d)}</span><span class="mono">${fmtDur(total)}</span></div>
      ${list.map(e => `
        <div class="entry" data-id="${e.id}" tabindex="0">
          <span class="swatch" style="background:${colorOf(e.project)}"></span>
          <span class="what">${esc(e.project)}${e.note ? `<small>${esc(e.note)}</small>` : ''}</span>
          <span class="when mono">${toTimeInput(e.start)} – ${e.end ? toTimeInput(e.end) : 'läuft'}</span>
          <span class="dur mono">${fmtDur(endOf(e) - e.start)}</span>
        </div>`).join('')}
    </div>`;
  }).join('');
}

$('#entries').addEventListener('click', ev => {
  const el = ev.target.closest('.entry');
  if (el) openEdit(el.dataset.id);
});
$('#entries').addEventListener('keydown', ev => {
  const el = ev.target.closest('.entry');
  if (el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openEdit(el.dataset.id); }
});

/* ---------- Bearbeiten ---------- */

const dlg = $('#edit-dialog');
const ef = $('#edit-form');
let editId = null;

function openEdit(id) {
  const e = state.entries.find(x => x.id === id);
  if (!e) return;
  editId = id;
  ef.project.value = e.project;
  ef.note.value = e.note || '';
  ef.date.value = toDateInput(e.start);
  ef.from.value = toTimeInput(e.start);
  ef.to.value = e.end ? toTimeInput(e.end) : '';
  ef.to.required = e.end != null;
  dlg.returnValue = '';
  dlg.showModal();
}

dlg.addEventListener('close', () => {
  const e = state.entries.find(x => x.id === editId);
  if (!e) return;
  if (dlg.returnValue === 'delete') {
    if (confirm('Eintrag wirklich löschen?')) state.entries = state.entries.filter(x => x !== e);
  } else if (dlg.returnValue === 'save') {
    e.project = ef.project.value.trim();
    e.note = ef.note.value.trim();
    ensureProject(e.project);
    e.start = fromInputs(ef.date.value, ef.from.value);
    if (ef.to.value) {
      e.end = fromInputs(ef.date.value, ef.to.value);
      if (e.end <= e.start) e.end = addDays(e.end, 1);
    }
  }
  editId = null;
  save();
  render();
});

/* ---------- Auswertung ---------- */

let range = 'week';
let rAnchor = Date.now();

$$('[data-range]').forEach(b => b.addEventListener('click', () => {
  range = b.dataset.range;
  rAnchor = Date.now();
  $$('[data-range]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderReport();
}));
$$('[data-rnav]').forEach(b => b.addEventListener('click', () => {
  const n = Number(b.dataset.rnav), d = new Date(rAnchor);
  if (range === 'week') d.setDate(d.getDate() + 7 * n);
  if (range === 'month') { d.setDate(1); d.setMonth(d.getMonth() + n); }
  if (range === 'year') d.setFullYear(d.getFullYear() + n);
  rAnchor = d.getTime();
  renderReport();
}));

function period() {
  const d = new Date(rAnchor);
  if (range === 'week') {
    const a = startOfWeek(rAnchor);
    const buckets = [...Array(7)].map((_, i) => addDays(a, i));
    const kw = isoWeek(a);
    return { a, b: addDays(a, 7), buckets, label: `KW ${kw} · ${fmtDate(a)}`, fmt: t => fmtDay(t).slice(0, 2), long: fmtDay };
  }
  if (range === 'month') {
    const a = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    const b = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
    const buckets = [];
    for (let t = a; t < b; t = addDays(t, 1)) buckets.push(t);
    return { a, b, buckets, label: new Date(a).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }),
      fmt: t => String(new Date(t).getDate()), long: fmtDay };
  }
  const a = new Date(d.getFullYear(), 0, 1).getTime();
  const b = new Date(d.getFullYear() + 1, 0, 1).getTime();
  const buckets = [...Array(12)].map((_, i) => new Date(d.getFullYear(), i, 1).getTime());
  return { a, b, buckets, label: String(d.getFullYear()),
    fmt: t => new Date(t).toLocaleDateString('de-DE', { month: 'short' }).replace('.', ''),
    long: t => new Date(t).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) };
}

function isoWeek(t) {
  const d = new Date(t + 3 * DAY); // Donnerstag der Woche
  const jan4 = new Date(d.getFullYear(), 0, 4).getTime();
  return 1 + Math.round((startOfWeek(d.getTime()) - startOfWeek(jan4)) / (7 * DAY));
}

// Projekte jenseits der 8 Farbslots werden zu "Andere" zusammengefasst.
const OTHER = '\u0000other';
const groupKey = p => slotOf(p) < SLOTS ? p : OTHER;
const groupLabel = k => k === OTHER ? 'Andere' : k;
const groupColor = k => k === OTHER ? 'var(--other)' : colorOf(k);
const groupOrder = (x, y) => (x === OTHER ? SLOTS : slotOf(x)) - (y === OTHER ? SLOTS : slotOf(y));

function renderReport() {
  const p = period();
  $('#report-period').textContent = p.label;
  const items = state.entries.filter(e => e.start < p.b && endOf(e) > p.a);

  // Summen pro Bucket & Projekt (Einträge über Mitternacht/Monatsgrenze werden anteilig verteilt)
  const bucketEnds = p.buckets.map((t, i) => p.buckets[i + 1] ?? p.b);
  const matrix = p.buckets.map(() => new Map());
  const byProject = new Map();
  const daysWorked = new Set();
  let total = 0;
  for (const e of items) {
    p.buckets.forEach((t, i) => {
      const ms = overlap(e, t, bucketEnds[i]);
      if (!ms) return;
      const k = groupKey(e.project);
      matrix[i].set(k, (matrix[i].get(k) || 0) + ms);
    });
    const ms = overlap(e, p.a, p.b);
    total += ms;
    byProject.set(e.project, (byProject.get(e.project) || 0) + ms);
    for (let d = startOfDay(Math.max(e.start, p.a)); d < Math.min(endOf(e), p.b); d = addDays(d, 1)) daysWorked.add(d);
  }

  const top = [...byProject].sort((x, y) => y[1] - x[1])[0];
  $('#tiles').innerHTML = [
    ['Gesamt', fmtHours(total)],
    ['Ø pro Arbeitstag', daysWorked.size ? fmtHours(total / daysWorked.size) : '–'],
    ['Arbeitstage', String(daysWorked.size)],
    ['Top-Projekt', top ? esc(top[0]) : '–'],
  ].map(([l, v]) => `<div class="tile"><div class="label">${l}</div><div class="value">${v}</div></div>`).join('');

  $('#timeline-title').textContent = range === 'year' ? 'Stunden pro Monat' : 'Stunden pro Tag';
  const keys = [...new Set(items.map(e => groupKey(e.project)))].sort(groupOrder);
  renderTimeline(p, matrix, keys);
  $('#timeline-legend').innerHTML = keys.length > 1
    ? keys.map(k => `<span><span class="swatch" style="background:${groupColor(k)}"></span>${esc(groupLabel(k))}</span>`).join('')
    : '';

  const rows = [...byProject].sort((x, y) => y[1] - x[1]);
  const max = rows[0]?.[1] || 1;
  $('#by-project').innerHTML = rows.length
    ? `<thead><tr><th>Projekt</th><th class="num">Stunden</th><th class="num">Anteil</th><th class="barcell"></th></tr></thead>
       <tbody>${rows.map(([name, ms]) => `<tr>
         <td><span class="swatch" style="background:${colorOf(name)}"></span> ${esc(name)}</td>
         <td class="num">${fmtDur(ms)}</td>
         <td class="num">${Math.round(ms / total * 100)} %</td>
         <td class="barcell"><div class="bar" style="width:${(ms / max * 100).toFixed(1)}%;background:${colorOf(name)}"></div></td>
       </tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="empty">Keine Daten in diesem Zeitraum.</td></tr></tbody>';
}

function niceStep(maxH) {
  for (const s of [0.5, 1, 2, 4, 5, 10, 20, 25, 50, 100]) if (maxH / s <= 5) return s;
  return Math.ceil(maxH / 5 / 100) * 100;
}

function topRounded(x, y, w, h, r) {
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function renderTimeline(p, matrix, keys) {
  const W = 800, H = 240, L = 34, R = 6, T = 8, B = 22;
  const iw = W - L - R, ih = H - T - B;
  const totals = matrix.map(m => [...m.values()].reduce((s, v) => s + v, 0) / 3600000);
  const maxH = Math.max(1, ...totals);
  const step = niceStep(maxH);
  const yMax = Math.ceil(maxH / step) * step;
  const y = h => T + ih - (h / yMax) * ih;
  const band = iw / p.buckets.length;
  const bw = Math.min(28, band * 0.7);
  const every = p.buckets.length > 14 ? Math.ceil(p.buckets.length / 16) : 1;

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gestapelte Balken: Stunden je Zeitabschnitt und Projekt">`;
  for (let v = 0; v <= yMax + 1e-9; v += step) {
    svg += v === 0
      ? `<line class="baseline" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`
      : `<line class="gridline" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
    svg += `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v.toLocaleString('de-DE')}</text>`;
  }
  p.buckets.forEach((t, i) => {
    const cx = L + band * i + band / 2;
    svg += `<g class="col" data-i="${i}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ih}"/>`;
    let acc = 0;
    const segs = keys.filter(k => matrix[i].get(k));
    segs.forEach((k, j) => {
      const h = matrix[i].get(k) / 3600000;
      const y0 = y(acc + h), hh = y(acc) - y(acc + h);
      acc += h;
      const isTop = j === segs.length - 1;
      svg += isTop
        ? `<path class="seg-rect" d="${topRounded(cx - bw / 2, y0, bw, hh, 4)}" fill="${groupColor(k)}"/>`
        : `<rect class="seg-rect" x="${cx - bw / 2}" y="${y0}" width="${bw}" height="${hh}" fill="${groupColor(k)}"/>`;
    });
    svg += `</g>`;
    if (i % every === 0) svg += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${esc(p.fmt(t))}</text>`;
  });
  svg += `</svg>`;
  const el = $('#timeline');
  el.innerHTML = svg;

  const tip = $('#tooltip');
  const show = (ev, i) => {
    const m = matrix[i];
    const rows = keys.filter(k => m.get(k)).map(k =>
      `<div class="tt-row"><span class="swatch" style="background:${groupColor(k)}"></span>${esc(groupLabel(k))}<b>${fmtDur(m.get(k))}</b></div>`).join('');
    tip.innerHTML = `<div class="tt-title">${esc(p.long(p.buckets[i]))} · ${fmtDur(totals[i] * 3600000)} h</div>${rows || '<span class="muted">Keine Einträge</span>'}`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14, yy = ev.clientY + 14;
    if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
    if (yy + r.height > innerHeight - 8) yy = ev.clientY - r.height - 14;
    tip.style.left = x + 'px';
    tip.style.top = yy + 'px';
  };
  $$('.col', el).forEach(g => {
    const i = Number(g.dataset.i);
    g.addEventListener('pointermove', ev => show(ev, i));
    g.addEventListener('pointerdown', ev => show(ev, i));
    g.addEventListener('pointerleave', () => { tip.hidden = true; });
  });
}

/* ---------- Daten: Export / Import ---------- */

function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('#export-csv').addEventListener('click', () => {
  const q = s => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [['Datum', 'Start', 'Ende', 'Dauer (h)', 'Projekt', 'Notiz'].join(';')];
  for (const e of [...state.entries].sort((x, y) => x.start - y.start)) {
    lines.push([
      toDateInput(e.start), toTimeInput(e.start), e.end ? toTimeInput(e.end) : '',
      ((endOf(e) - e.start) / 3600000).toFixed(2).replace('.', ','),
      q(e.project), q(e.note || ''),
    ].join(';'));
  }
  download(`ninjatimetable-${toDateInput(Date.now())}.csv`, '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
});

$('#export-json').addEventListener('click', () => {
  download(`ninjatimetable-backup-${toDateInput(Date.now())}.json`, JSON.stringify(state, null, 2), 'application/json');
});

$('#import-json').addEventListener('change', async ev => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.entries)) throw new Error('Kein gültiges Backup');
    const byId = new Map(state.entries.map(e => [e.id, e]));
    for (const e of data.entries) {
      if (typeof e.start !== 'number' || !e.project) continue;
      byId.set(e.id || uid(), { id: e.id || uid(), project: String(e.project), note: String(e.note || ''), start: e.start, end: e.end ?? null });
    }
    state.entries = [...byId.values()];
    // nur ein laufender Eintrag erlaubt: alle bis auf den jüngsten stoppen
    const open = state.entries.filter(e => e.end == null).sort((x, y) => y.start - x.start);
    open.slice(1).forEach(e => { e.end = e.start; });
    Object.keys(data.projects || {}).sort((x, y) => data.projects[x] - data.projects[y]).forEach(ensureProject);
    state.entries.forEach(e => ensureProject(e.project));
    save();
    render();
    alert(`${data.entries.length} Einträge importiert.`);
  } catch (err) {
    alert('Import fehlgeschlagen: ' + err.message);
  }
  ev.target.value = '';
});

$('#wipe').addEventListener('click', () => {
  if (!confirm('Wirklich ALLE Einträge löschen? Das lässt sich nicht rückgängig machen.')) return;
  state = { entries: [], projects: {} };
  save();
  render();
});

/* ---------- Render-Loop ---------- */

function renderProjects() {
  const names = Object.keys(state.projects).sort((a, b) => a.localeCompare(b, 'de'));
  $('#project-list').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
}

function render() {
  renderTimer();
  renderProjects();
  if (!$('#tab-track').hidden) renderList();
  if (!$('#tab-report').hidden) renderReport();
}

let ticks = 0;
setInterval(() => {
  if (!running()) return;
  renderTimer();
  if (++ticks % 30 === 0 && !dlg.open) render(); // Listen/Charts alle 30 s auffrischen
}, 1000);

// Änderungen aus anderen Tabs übernehmen
addEventListener('storage', ev => { if (ev.key === STORE_KEY) { state = load(); render(); } });

render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
