'use strict';

/* NinjaTimetable – Arbeitszeiten je Tag, lokal gespeichert.
   Speicherformat (localStorage):
   { name: "…", days: { "2026-12-05": [ { from: "08:00", to: "12:30" }, { from: "13:00", to: null } ] } }
   to === null  -> Block läuft noch (eingestempelt).
   to <= from   -> Block geht über Mitternacht. */

const KEY = 'ninjatimetable.v2';
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- Speicher ---------- */

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d.days === 'object') return { name: typeof d.name === 'string' ? d.name : '', days: d.days };
  } catch { /* leer starten */ }
  return { name: '', days: {} };
}
let data = load();
function save() {
  for (const k of Object.keys(data.days)) if (!data.days[k].length) delete data.days[k];
  localStorage.setItem(KEY, JSON.stringify(data));
}

/* ---------- Datum & Zeit ---------- */

const pad = n => String(n).padStart(2, '0');
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Datum aus Schlüssel immer lokal bauen (Safari parst "YYYY-MM-DD" sonst als UTC)
const dateOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
const todayKey = () => keyOf(new Date());
const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const nowHHMM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function isoWeek(d) {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return 1 + Math.round(((t - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

// Start- und Endminute eines Blocks (Ende kann > 1440 sein bei Mitternacht)
function span(dayKey, b) {
  const s = toMin(b.from);
  let e;
  if (b.to == null) {
    if (dayKey !== todayKey()) return null;
    const n = new Date();
    e = n.getHours() * 60 + n.getMinutes();
  } else {
    e = toMin(b.to);
  }
  if (e <= s && b.to != null) e += 1440;
  return e > s ? [s, e] : null;
}
const blockMin = (k, b) => { const sp = span(k, b); return sp ? sp[1] - sp[0] : 0; };
const dayMin = k => (data.days[k] || []).reduce((a, b) => a + blockMin(k, b), 0);
const fmt = min => `${Math.floor(min / 60)}:${pad(Math.round(min % 60))} h`;

const fmtLong = d => d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = d => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

/* ---------- Navigation ---------- */

let view = 'day';
function show(v) {
  view = v;
  $$('.tabbar button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
  $$('.view').forEach(s => { s.hidden = s.id !== 'view-' + v; });
  window.scrollTo(0, 0);
  render();
}
$$('.tabbar button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.view === 'day' && view === 'day') currentDay = todayKey(); // erneut tippen = zurück zu heute
  show(b.dataset.view);
}));

/* ---------- Tagesansicht ---------- */

let currentDay = todayKey();

$$('[data-day]').forEach(b => b.addEventListener('click', () => {
  currentDay = keyOf(addDays(dateOf(currentDay), Number(b.dataset.day)));
  renderDay();
}));
$('#day-today').addEventListener('click', () => { currentDay = todayKey(); renderDay(); });

function renderDay() {
  const k = currentDay, d = dateOf(k), isToday = k === todayKey();
  $('#day-title').textContent = isToday ? 'Heute' : fmtLong(d);
  $('.view#view-day .title').setAttribute('title', fmtLong(d));
  $('#day-today').hidden = isToday;
  if (isToday) $('#day-title').textContent = 'Heute, ' + d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  $('#day-total').textContent = fmt(dayMin(k));

  const blocks = data.days[k] || [];
  $('#day-blocks').innerHTML = blocks.length
    ? blocks.map((b, i) => `
      <div class="block${b.to == null ? ' open' : ''}">
        <span class="range">${b.from} – ${b.to ?? '…'}</span>
        <span class="dur">${fmt(blockMin(k, b))}</span>
        <button class="del" data-i="${i}" aria-label="Zeit löschen">✕</button>
      </div>`).join('')
    : '<p class="empty">Noch keine Zeiten erfasst.</p>';

  const open = blocks.some(b => b.to == null);
  const nowBtn = $('#now-btn');
  nowBtn.hidden = !isToday;
  nowBtn.textContent = open ? 'Jetzt ausstempeln' : 'Jetzt einstempeln';
}

$('#day-blocks').addEventListener('click', ev => {
  const btn = ev.target.closest('.del');
  if (!btn) return;
  const list = data.days[currentDay];
  const b = list[Number(btn.dataset.i)];
  if (!confirm(`${b.from} – ${b.to ?? '…'} löschen?`)) return;
  list.splice(Number(btn.dataset.i), 1);
  save();
  render();
});

const addForm = $('#add-form');
addForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const from = addForm.from.value, to = addForm.to.value;
  if (!from || !to || from === to) return;
  (data.days[currentDay] ||= []).push({ from, to });
  data.days[currentDay].sort((a, b) => a.from.localeCompare(b.from));
  save();
  addForm.reset();
  render();
});

$('#now-btn').addEventListener('click', () => {
  const k = todayKey();
  const list = (data.days[k] ||= []);
  const open = list.find(b => b.to == null);
  if (open) {
    open.to = nowHHMM();
    if (open.to === open.from) list.splice(list.indexOf(open), 1); // < 1 Minute: verwerfen
  } else {
    list.push({ from: nowHHMM(), to: null });
    list.sort((a, b) => a.from.localeCompare(b.from));
  }
  save();
  render();
});

/* ---------- Wochenansicht ---------- */

let weekStart = monday(new Date());
$$('[data-week]').forEach(b => b.addEventListener('click', () => {
  weekStart = addDays(weekStart, 7 * Number(b.dataset.week));
  renderWeek();
}));

function renderWeek() {
  $('#week-title').textContent = `KW ${isoWeek(weekStart)}`;
  $('#week-range').textContent = `${fmtShort(weekStart)} – ${fmtShort(addDays(weekStart, 6))}`;
  let total = 0;
  $('#week-days').innerHTML = WEEKDAYS.map((name, i) => {
    const d = addDays(weekStart, i), k = keyOf(d), m = dayMin(k);
    total += m;
    const spans = (data.days[k] || []).map(b => `${b.from}–${b.to ?? '…'}`).join(', ');
    return `<button class="wday${k === todayKey() ? ' today' : ''}" data-key="${k}">
      <span class="name">${name}<small>${fmtShort(d)}</small></span>
      <span class="spans">${spans || '–'}</span>
      <span class="dur">${m ? fmt(m) : ''}</span>
    </button>`;
  }).join('');
  $('#week-total').textContent = fmt(total);
}
$('#week-days').addEventListener('click', ev => {
  const b = ev.target.closest('.wday');
  if (!b) return;
  currentDay = b.dataset.key;
  show('day');
});

/* ---------- Dashboard ---------- */

let peakRange = 'week';
$$('[data-peak]').forEach(b => b.addEventListener('click', () => {
  peakRange = b.dataset.peak;
  $$('[data-peak]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderDash();
}));

const weekKeys = start => WEEKDAYS.map((_, i) => keyOf(addDays(start, i)));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtDate = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

function renderDash() {
  $('#dash-name').textContent = data.name ? `Hallo, ${data.name}` : '';
  if (document.activeElement !== nameInput) nameInput.value = data.name;
  const thisWeek = weekKeys(monday(new Date()));
  const weekMins = thisWeek.map(dayMin);
  const weekMin = weekMins.reduce((a, m) => a + m, 0);
  const worked = weekMins.filter(Boolean).length;
  $('#dash-week').textContent = fmt(weekMin);
  $('#dash-week-sub').textContent = `KW ${isoWeek(new Date())} · ${plural(worked, 'Arbeitstag', 'Arbeitstage')}` +
    (worked ? ` · Ø ${fmt(weekMin / worked)} pro Tag` : '');

  const allKeys = Object.keys(data.days).filter(k => dayMin(k) > 0);
  renderPeakDays(thisWeek, weekMins, allKeys);
  renderPeakHours(peakRange === 'week' ? thisWeek : allKeys);
}

// Peak-Tage: diese Woche = Stunden je Tag; gesamt = Ø je Wochentag + die stärksten Tage
function renderPeakDays(thisWeek, weekMins, allKeys) {
  const top = $('#top-days');
  let values, summary;
  if (peakRange === 'week') {
    values = weekMins;
    const i = values.indexOf(Math.max(...values));
    summary = values[i] ? `Stärkster Tag: ${fmtDate(dateOf(thisWeek[i]))} mit ${fmt(values[i])}` : 'Diese Woche noch keine Zeiten.';
    top.hidden = true;
  } else {
    const sum = Array(7).fill(0), count = Array(7).fill(0);
    for (const k of allKeys) { const wd = (dateOf(k).getDay() + 6) % 7; sum[wd] += dayMin(k); count[wd]++; }
    values = sum.map((s, i) => count[i] ? s / count[i] : 0);
    const best = [...allKeys].sort((a, b) => dayMin(b) - dayMin(a)).slice(0, 5);
    summary = allKeys.length ? `Ø Arbeitszeit je Wochentag · ${plural(allKeys.length, 'Arbeitstag', 'Arbeitstage')}` : 'Noch keine Daten.';
    top.innerHTML = best.map(k => `<li><span>${fmtDate(dateOf(k))}</span><b>${fmt(dayMin(k))}</b></li>`).join('');
    top.hidden = !best.length;
  }
  $('#days-summary').textContent = summary;
  renderBars($('#days-chart'), values, {
    label: i => WEEKDAYS[i],
    tip: i => peakRange === 'week' ? `${fmtDate(dateOf(thisWeek[i]))} · ${fmt(values[i])}` : `${WEEKDAYS[i]} · Ø ${fmt(values[i])}`,
    aria: 'Arbeitsstunden je Wochentag',
  });
}

// Peak-Uhrzeiten: Minuten je Stunde des Tages (0–23)
function renderPeakHours(keys) {
  const hours = Array(24).fill(0);
  for (const k of keys) for (const b of data.days[k] || []) {
    const sp = span(k, b);
    if (sp) for (let m = sp[0]; m < sp[1]; m++) hours[Math.floor(m / 60) % 24]++;
  }
  const h = hours.indexOf(Math.max(...hours));
  $('#hours-summary').textContent = hours[h] ? `Am meisten gearbeitet zwischen ${h}:00 und ${h + 1}:00 Uhr` : 'Noch keine Daten.';
  renderBars($('#hours-chart'), hours, {
    label: i => (i % 3 ? '' : String(i)),
    tip: i => `${i}:00–${i + 1}:00 Uhr · ${fmt(hours[i])}`,
    aria: 'Arbeitsstunden je Uhrzeit',
  });
}

// Balkendiagramm (eine Reihe, Werte in Minuten). Höchster Balken wird hervorgehoben und beschriftet.
function renderBars(el, values, { label, tip, aria }) {
  const W = 360, H = 170, L = 26, R = 4, T = 16, B = 18;
  const ih = H - T - B, band = (W - L - R) / values.length, bw = Math.min(28, band * 0.7);
  const peak = Math.max(...values), peakI = values.indexOf(peak);
  const maxH = Math.max(1, peak / 60);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => maxH / s <= 4) ?? 1000;
  const yMax = Math.ceil(maxH / step) * step;
  const y = min => T + ih - (min / 60 / yMax) * ih;
  const cx = i => L + band * i + band / 2;

  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${aria}">`;
  for (let v = 0; v <= yMax + 1e-9; v += step) {
    const yy = y(v * 60);
    s += `<line class="${v ? 'gridline' : 'baseline'}" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/>` +
         `<text x="${L - 4}" y="${yy + 3}" text-anchor="end">${v.toLocaleString('de-DE')}</text>`;
  }
  values.forEach((m, i) => {
    s += `<g data-i="${i}"><rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${ih}"/>`;
    if (m) {
      const x = cx(i) - bw / 2, top = y(m), r = Math.min(3, y(0) - top, bw / 2);
      s += `<path class="bar${i === peakI ? ' peak' : ''}" d="M${x},${y(0)}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${y(0)}Z"/>`;
    }
    s += `</g><text x="${cx(i)}" y="${H - 5}" text-anchor="middle">${label(i)}</text>`;
  });
  if (peak) s += `<text class="peak-label" x="${cx(peakI)}" y="${y(peak) - 4}" text-anchor="middle">${fmt(peak).replace(' h', '')}</text>`;
  el.innerHTML = s + '</svg>';

  const tt = $('#tooltip');
  const show = (ev, i) => {
    tt.textContent = tip(i);
    tt.hidden = false;
    const r = tt.getBoundingClientRect();
    tt.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2))}px`;
    tt.style.top = `${Math.max(8, ev.clientY - r.height - 16)}px`;
  };
  $$('g[data-i]', el).forEach(g => {
    const i = Number(g.dataset.i);
    g.addEventListener('pointerdown', ev => show(ev, i));
    g.addEventListener('pointermove', ev => show(ev, i));
    g.addEventListener('pointerleave', () => { tt.hidden = true; });
  });
}
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.chart')) $('#tooltip').hidden = true; });

/* ---------- Profil ---------- */

const nameInput = $('#user-name');
nameInput.addEventListener('change', () => {
  data.name = nameInput.value.trim();
  save();
  render();
});
nameInput.addEventListener('keydown', ev => { if (ev.key === 'Enter') nameInput.blur(); });

/* ---------- Backup ---------- */

$('#export').addEventListener('click', () => {
  // iPhone: Teilen-Menü (in Dateien sichern, AirDrop …); sonst normaler Download
  shareOrDownload(new File([JSON.stringify(data, null, 2)], `ninjatimetable-${todayKey()}.json`, { type: 'application/json' }));
});

$('#import').addEventListener('change', async ev => {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d.days !== 'object') throw new Error('Keine gültige Backup-Datei');
    if (!confirm('Backup laden? Die aktuellen Daten werden ersetzt.')) return;
    data = { name: typeof d.name === 'string' ? d.name : '', days: d.days };
    save();
    render();
  } catch (e) {
    alert(`Laden fehlgeschlagen: ${e.message}`);
  }
});

/* ---------- Excel-Export (.xlsx, ohne Bibliothek) ---------- */

const xd = $('#xlsx-dialog'), xf = $('#xlsx-form');
let xmode = 'month';

function isoWeekMonday(year, w) {
  const jan4 = new Date(year, 0, 4);
  return addDays(monday(jan4), (w - 1) * 7);
}
function xRange() {
  if (xmode === 'month') {
    if (!xf.month.value) return null;
    const [y, m] = xf.month.value.split('-').map(Number);
    const a = new Date(y, m - 1, 1), b = new Date(y, m, 1);
    return { a, b, label: a.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), file: xf.month.value };
  }
  const y = Number(xf.year.value), f = Number(xf.kwFrom.value), t = Number(xf.kwTo.value);
  if (!y || !f || !t || f < 1 || t > 53 || t < f) return null;
  const a = isoWeekMonday(y, f), b = addDays(isoWeekMonday(y, t), 7);
  const label = f === t ? `KW ${f}/${y}` : `KW ${f}–${t}/${y}`;
  return { a, b, label, file: `${y}-KW${pad(f)}${f === t ? '' : '-' + pad(t)}` };
}
function xInfo() {
  const r = xRange();
  $('#x-info').textContent = r ? `${fmtShort(r.a)}.${r.a.getFullYear()} – ${fmtShort(addDays(r.b, -1))}.${addDays(r.b, -1).getFullYear()}` : 'Bitte Zeitraum angeben.';
}
function setXmode(m) {
  xmode = m;
  $$('[data-xmode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.xmode === m)));
  $('#x-month').hidden = m !== 'month';
  $('#x-weeks').hidden = m !== 'weeks';
  xInfo();
}
$$('[data-xmode]').forEach(b => b.addEventListener('click', () => setXmode(b.dataset.xmode)));
xf.addEventListener('input', xInfo);

$('#xlsx-open').addEventListener('click', () => {
  const n = new Date(), kw = isoWeek(n);
  xf.month.value = `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
  xf.year.value = n.getFullYear();
  xf.kwFrom.value = xf.kwTo.value = kw;
  xd.returnValue = '';
  setXmode(xmode);
  xd.showModal();
});

xf.addEventListener('submit', ev => {
  if (ev.submitter?.value !== 'ok') return;
  const r = xRange();
  if (!r) { ev.preventDefault(); xInfo(); return; }
  exportXlsx(r);
});

function exportXlsx(r) {
  const H = 1, NUM = 2, BOLDNUM = 3; // Style-Indizes
  const detail = [[['Datum', H], ['Tag', H], ['KW', H], ['Von', H], ['Bis', H], ['Stunden', H]]];
  const days = [[['Datum', H], ['Tag', H], ['KW', H], ['Stunden', H]]];
  const weeks = new Map();
  let total = 0;
  for (let d = new Date(r.a); d < r.b; d = addDays(d, 1)) {
    const k = keyOf(d), kw = isoWeek(d), wd = WEEKDAYS[(d.getDay() + 6) % 7];
    const date = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const m = dayMin(k);
    for (const b of data.days[k] || []) {
      detail.push([date, wd, kw, b.from, b.to ?? '', [blockMin(k, b) / 60, NUM]]);
    }
    days.push([date, wd, kw, [m / 60, NUM]]);
    weeks.set(kw, (weeks.get(kw) || 0) + m);
    total += m;
  }
  days.push([]);
  for (const [kw, m] of weeks) days.push([`Summe KW ${kw}`, '', '', [m / 60, NUM]]);
  days.push([['Gesamt', H], '', '', [total / 60, BOLDNUM]]);
  detail.push([], [['Gesamt', H], '', '', '', '', [total / 60, BOLDNUM]]);

  const blob = buildXlsx([
    { name: 'Übersicht', rows: [[[`Arbeitszeit ${r.label}`, H]], ...(data.name ? [[`Name: ${data.name}`]] : []), [], ...days], cols: [16, 6, 6, 10] },
    { name: 'Zeiten', rows: detail, cols: [12, 6, 6, 8, 8, 10] },
  ]);
  shareOrDownload(new File([blob], `Arbeitszeit-${r.file}.xlsx`,
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

async function shareOrDownload(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Zelle: Wert oder [Wert, Style]. Zahlen -> Zahl, alles andere -> Text.
function buildXlsx(sheets) {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const col = i => String.fromCharCode(65 + i);
  const sheetXml = ({ rows, cols }) =>
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>` +
    rows.map((row, ri) => `<row r="${ri + 1}">` + row.map((c, ci) => {
      const [v, st] = Array.isArray(c) ? c : [c, 0];
      const ref = col(ci) + (ri + 1), s = st ? ` s="${st}"` : '';
      if (v === '' || v == null) return '';
      return typeof v === 'number'
        ? `<c r="${ref}"${s}><v>${Math.round(v * 100) / 100}</v></c>`
        : `<c r="${ref}"${s} t="inlineStr"><is><t>${x(v)}</t></is></c>`;
    }).join('') + '</row>').join('') +
    '</sheetData></worksheet>';

  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="2" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs>' +
      '</styleSheet>',
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  return zipStore(files);
}

// Minimaler ZIP-Writer (unkomprimiert) – reicht für .xlsx
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = buf => { let c = 0xFFFFFFFF; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nm = enc.encode(name), body = enc.encode(text), crc = crc32(body);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint32(14, crc, true); local.setUint32(18, body.length, true); local.setUint32(22, body.length, true);
    local.setUint16(26, nm.length, true);
    parts.push(local, nm, body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, body.length, true);
    c.setUint16(28, nm.length, true); c.setUint32(42, offset, true);
    central.push(c, nm);
    offset += 30 + nm.length + body.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, central.length / 2, true); end.setUint16(10, central.length / 2, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end]);
}

/* ---------- Render ---------- */

function render() {
  if (view === 'day') renderDay();
  if (view === 'week') renderWeek();
  if (view === 'dash') renderDash();
}

// Wenn die App aus dem Hintergrund zurückkommt: neu zeichnen, ggf. auf den neuen Tag springen
let lastToday = todayKey();
function refresh() {
  if (todayKey() !== lastToday) {
    if (currentDay === lastToday) currentDay = todayKey();
    weekStart = monday(new Date());
    lastToday = todayKey();
  }
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
addEventListener('pageshow', refresh); // Safari bfcache
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
addEventListener('storage', e => { if (e.key === KEY) { data = load(); render(); } });

// Safari darf Speicher von Webseiten nach 7 Tagen Nichtnutzung löschen – um dauerhaften Speicher bitten
navigator.storage?.persist?.().catch(() => {});

render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
