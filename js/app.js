// NinjaTimetable – Oberfläche: Ansichten, Eingaben, Dialoge. Logik liegt in model/xlsx/sync.

import {
  DATE_KEY, HHMM, MINUTE, WEEKDAYS, addDays, dateFmt, dateOf, fmtDuration as fmt, hhmmOf, isoWeek, isoYear,
  keyOf, monday, pad, weekKeys, weekLabel, weekdayIndex,
} from './dates.js';
import {
  blockMinutes, blockRange, canonical, cleanName, dayMinutes, findBlock, findOpen, isStale, markChanges,
  minutesByHour, openMinutes, overlaps, sanitize, sortBlocks, weekdayAverages,
} from './model.js';
import { buildWorkbook, buildXlsx } from './xlsx.js';
import { createKeyStore, createSync, SyncError } from './sync.js';

const STORAGE_KEY = 'ninjatimetable.v2';
const RETURN_TO_TODAY_MS = 30 * MINUTE;
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const sum = arr => arr.reduce((a, b) => a + b, 0);
const todayKey = () => keyOf(new Date());
const nowHHMM = () => hhmmOf(new Date());
const isStandalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

const el = {
  dayTitle: $('#day-title'), dayPick: $('#day-pick'), dayToday: $('#day-today'), dayTotal: $('#day-total'),
  dayBlocks: $('#day-blocks'), addForm: $('#add-form'), clockBtn: $('#clock-btn'), clockLabel: $('#clock-label'),
  clockIcon: $('#clock-icon'), timePanel: $('#time-panel'), dayLive: $('#day-live'), dayLiveText: $('#day-live-text'),
  weekTitle: $('#week-title'), weekRange: $('#week-range'), weekDays: $('#week-days'), weekTotal: $('#week-total'),
  greeting: $('#dash-greeting'), dashWeek: $('#dash-week'), dashWeekSub: $('#dash-week-sub'),
  daysSummary: $('#days-summary'), daysChart: $('#days-chart'), topDays: $('#top-days'),
  hoursSummary: $('#hours-summary'), hoursChart: $('#hours-chart'),
  userName: $('#user-name'), tooltip: $('#tooltip'),
  blockDialog: $('#block-dialog'), blockForm: $('#block-form'), blockTitle: $('#block-title'), blockHint: $('#block-hint'),
  syncForm: $('#sync-form'), syncConnected: $('#sync-connected'), syncRepo: $('#sync-repo'), syncStatus: $('#sync-status'),
  exportDialog: $('#export-dialog'), exportForm: $('#export-form'), exportInfo: $('#export-info'),
};

/* ================= Zustand & Speicher ================= */

function load() {
  try { return sanitize(JSON.parse(localStorage.getItem(STORAGE_KEY))); }
  catch { return sanitize(null); }
}

let data = load();
let saved = structuredClone(data);     // zuletzt gespeicherter Stand – Grundlage der Änderungserkennung

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    saved = structuredClone(data);
    return true;
  } catch {
    alert('Speichern fehlgeschlagen – der Speicher des Browsers ist voll oder gesperrt. Bitte ein Backup speichern.');
    return false;
  }
}

// Speichert nur, wenn sich wirklich etwas geändert hat, und stößt dann die Synchronisierung an.
function commit() {
  if (!markChanges(data, saved) || !persist()) return;
  sync.schedule();
  pulse();
}

// Kurzer Cyan-Impuls am Zeitpanel als Rückmeldung „gespeichert“
function pulse() {
  el.timePanel.classList.remove('pulse');
  void el.timePanel.offsetWidth;                      // Animation neu starten
  el.timePanel.classList.add('pulse');
}

const dialogsOpen = () => el.blockDialog.open || el.exportDialog.open;

/* ================= Navigation ================= */

let view = 'day';
let currentDay = todayKey();
let weekStart = monday(new Date());

function show(next) {
  if (next === 'week' && view !== 'week') weekStart = monday(dateOf(currentDay));
  view = next;
  for (const b of $$('.tabbar button')) {
    if (b.dataset.view === next) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  for (const s of $$('.view')) s.hidden = s.id !== `view-${next}`;
  window.scrollTo(0, 0);
  render();
}

for (const b of $$('.tabbar button')) {
  b.addEventListener('click', () => {
    if (b.dataset.view === 'day') currentDay = todayKey();     // „Heute“ heißt immer heute
    show(b.dataset.view);
  });
}

/* ================= Tag ================= */

const dayShort = key => WEEKDAYS[weekdayIndex(dateOf(key))];
const blockLabel = b => `${b.from} – ${b.to ?? 'läuft'}`;

for (const b of $$('[data-day-step]')) {
  b.addEventListener('click', () => {
    currentDay = keyOf(addDays(dateOf(currentDay), Number(b.dataset.dayStep)));
    renderDay();
  });
}
el.dayToday.addEventListener('click', () => { currentDay = todayKey(); renderDay(); });
el.dayPick.addEventListener('change', () => {
  if (DATE_KEY.test(el.dayPick.value)) { currentDay = el.dayPick.value; renderDay(); }
});

function renderDay() {
  const key = currentDay, isToday = key === todayKey(), d = dateOf(key);
  el.dayTitle.textContent = isToday ? `Heute, ${dateFmt.today.format(d)}` : dateFmt.long.format(d);
  el.dayPick.value = key;
  el.dayToday.hidden = isToday;
  el.dayTotal.textContent = fmt(dayMinutes(data, key));

  const blocks = data.days[key] ?? [];
  el.dayBlocks.innerHTML = blocks.length
    ? blocks.map((b, i) => `
      <button class="block${b.to === null ? ' open' : ''}" data-index="${i}" aria-label="Zeit ${esc(blockLabel(b))} bearbeiten">
        <span class="range">${esc(b.from)} – ${b.to === null ? 'läuft' : esc(b.to)}${b.to !== null && b.to <= b.from ? '<small>+1 Tag</small>' : ''}</span>
        <span class="dur">${isStale(key, b) ? 'vergessen?' : fmt(blockMinutes(key, b))}</span>
        <span class="chev" aria-hidden="true">›</span>
      </button>`).join('')
    : `<div class="empty"><svg class="empty-clock" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="15"/><path d="M24 14v10l6 4"/></svg><p>Noch keine Zeiten erfasst.</p></div>`;

  // Formular vorbelegen: Von = Ende des letzten Blocks, Bis = jetzt (nur heute)
  const { from, to } = el.addForm;
  if (!from.value && !to.value) {
    const last = blocks.at(-1);
    from.value = last?.to ?? '';
    to.value = isToday && last?.to && last.to < nowHHMM() ? nowHHMM() : '';
  }

  const open = findOpen(data);
  const since = open && `${open.key === todayKey() ? '' : `${dayShort(open.key)} `}${open.block.from}`;
  el.clockBtn.hidden = !isToday && !open;
  el.clockBtn.classList.toggle('active', Boolean(open));
  el.clockIcon.setAttribute('href', open ? '#i-stop' : '#i-play');
  el.clockLabel.textContent = open ? `Ausstempeln (seit ${since})` : 'Jetzt einstempeln';
  el.timePanel.classList.toggle('running', Boolean(open && open.key === key));
  el.dayLive.hidden = !(open && open.key === key);
  el.dayLiveText.textContent = open ? `Läuft seit ${open.block.from}` : '';
}

el.dayBlocks.addEventListener('click', ev => {
  const btn = ev.target.closest('.block');
  if (btn) openBlockDialog(currentDay, data.days[currentDay][Number(btn.dataset.index)]);
});

// Gemeinsame Rückfragen für Neu und Bearbeiten. Liefert false, wenn der Nutzer abbricht.
function confirmBlock(key, block, ignore = null) {
  if (block.to !== null && block.to < block.from && !confirm(`Endet ${block.to} am Folgetag (über Mitternacht)?`)) return false;
  const range = blockRange(key, block);
  return !range || !overlaps(data, key, range[0], range[1], ignore)
    || confirm('Diese Zeit überschneidet sich mit einem anderen Eintrag. Trotzdem speichern?');
}

function addBlock(key, block) {
  (data.days[key] ??= []).push(block);
  sortBlocks(data.days[key]);
}

function removeBlock(key, block) {
  const list = data.days[key];
  list.splice(list.indexOf(block), 1);
}

el.addForm.addEventListener('submit', ev => {
  ev.preventDefault();
  const { from, to } = el.addForm;
  if (!HHMM.test(from.value) || !HHMM.test(to.value)) return alert('Bitte Von und Bis angeben.');
  if (from.value === to.value) return alert('Von und Bis sind gleich.');
  const block = { from: from.value, to: to.value };
  if (!confirmBlock(currentDay, block)) return;
  addBlock(currentDay, block);
  commit();
  el.addForm.reset();
  render();
});

el.clockBtn.addEventListener('click', () => {
  const open = findOpen(data);
  if (!open) {
    addBlock(todayKey(), { from: nowHHMM(), to: null });
  } else {
    const minutes = openMinutes(open.key, open.block);
    if (isStale(open.key, open.block)) {
      // Vergessen auszustempeln: nachfragen statt still viele Stunden zu buchen
      return openBlockDialog(open.key, open.block, `Seit ${dayShort(open.key)} ${open.block.from} eingestempelt – wann hast du aufgehört?`);
    }
    if (minutes < 0) return openBlockDialog(open.key, open.block, 'Der Beginn liegt in der Zukunft – bitte korrigieren.');
    if (minutes < 1) removeBlock(open.key, open.block);          // unter einer Minute: verwerfen
    else open.block.to = nowHHMM();
  }
  commit();
  render();
});

/* ================= Block bearbeiten ================= */

// Der bearbeitete Block wird über Tag + ursprüngliche Werte gefunden, nicht über die Objekt-Referenz:
// Eine Synchronisierung kann den Datenstand ersetzen, während der Dialog offen ist.
let editing = null;   // { key, from, to }
const bf = el.blockForm;

function openBlockDialog(key, block, hint = '') {
  editing = { key, from: block.from, to: block.to };
  const stale = isStale(key, block);
  el.blockTitle.textContent = `${dayShort(key)}, ${dateFmt.date.format(dateOf(key))}`;
  el.blockHint.textContent = hint || (stale ? 'Läuft verdächtig lange – bitte das Ende eintragen.'
    : block.to === null ? 'Läuft gerade – „Bis“ leer lassen, damit die Zeit weiterläuft.' : '');
  bf.from.value = block.from;
  bf.to.value = block.to ?? '';
  bf.to.required = block.to !== null || stale;
  el.blockDialog.showModal();
}

function editedBlock() {
  const block = editing && findBlock(data, editing.key, editing);
  if (!block) {
    el.blockDialog.close();
    alert('Dieser Eintrag wurde inzwischen auf einem anderen Gerät geändert.');
    render();
  }
  return block;
}

bf.addEventListener('submit', ev => {
  const block = editedBlock();
  if (!block) return ev.preventDefault();
  const { key } = editing;
  const next = { from: bf.from.value, to: bf.to.value || null };
  if (next.to === null && block.to !== null) next.to = block.to;      // abgeschlossene Blöcke bleiben abgeschlossen
  const invalid = !HHMM.test(next.from) || (next.to !== null && !HHMM.test(next.to)) || next.from === next.to;
  if (invalid) { ev.preventDefault(); return alert('Bitte gültige Zeiten angeben.'); }
  if (next.to === null && isStale(key, next)) { ev.preventDefault(); return alert('Bitte angeben, wann du aufgehört hast.'); }
  if (!confirmBlock(key, next, block)) return ev.preventDefault();
  Object.assign(block, next);
  sortBlocks(data.days[key]);
  commit();
  render();
});

$('#block-delete').addEventListener('click', () => {
  const block = editedBlock();
  if (!block || !confirm(`${blockLabel(block)} löschen?`)) return;
  removeBlock(editing.key, block);
  el.blockDialog.close();
  commit();
  render();
});
$('#block-cancel').addEventListener('click', () => el.blockDialog.close());

/* ================= Woche ================= */

for (const b of $$('[data-week-step]')) {
  b.addEventListener('click', () => {
    weekStart = addDays(weekStart, 7 * Number(b.dataset.weekStep));
    renderWeek();
  });
}

function renderWeek() {
  el.weekTitle.textContent = weekLabel(weekStart);
  el.weekRange.textContent = `${dateFmt.short.format(weekStart)} – ${dateFmt.short.format(addDays(weekStart, 6))}`;
  const keys = weekKeys(weekStart), mins = keys.map(k => dayMinutes(data, k));
  el.weekDays.innerHTML = keys.map((key, i) => {
    const blocks = data.days[key] ?? [];
    const spans = blocks.map(b => `${b.from}–${b.to ?? 'läuft'}`).join(', ');
    const classes = ['wday', key === todayKey() && 'today', i >= 5 && 'weekend'].filter(Boolean).join(' ');
    return `<button class="${classes}" data-key="${key}" aria-label="${WEEKDAYS[i]} ${dateFmt.short.format(dateOf(key))}: ${esc(spans) || 'keine Zeiten'}">
      <span class="name">${WEEKDAYS[i]}<small>${dateFmt.short.format(dateOf(key))}</small></span>
      ${dayTrack(key, blocks)}
      <span class="dur">${mins[i] ? fmt(mins[i]) : '–'}</span>
    </button>`;
  }).join('');
  el.weekTotal.textContent = fmt(sum(mins));
}

// 24-Stunden-Leiste eines Tages: jedes Intervall an seiner Uhrzeit (über Mitternacht bis 24 Uhr gekappt)
function dayTrack(key, blocks) {
  const toMin = hhmm => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  const rects = blocks.map(b => {
    const start = toMin(b.from);
    const end = b.to === null ? (key === todayKey() ? Math.max(start + 1, toMin(nowHHMM())) : start + 1)
      : b.to <= b.from ? 1440 : toMin(b.to);
    return `<rect class="${b.to === null ? 'iv open' : 'iv'}" x="${(start / 1440) * 240}" y="2" width="${Math.max(1.5, ((end - start) / 1440) * 240)}" height="8" rx="2"/>`;
  }).join('');
  return `<svg class="track" viewBox="0 0 240 12" preserveAspectRatio="none" aria-hidden="true"><rect class="rail" x="0" y="5" width="240" height="2"/>${rects}</svg>`;
}

el.weekDays.addEventListener('click', ev => {
  const b = ev.target.closest('.wday');
  if (!b) return;
  currentDay = b.dataset.key;
  show('day');
});

/* ================= Dashboard ================= */

let scope = 'week';
for (const b of $$('[data-scope]')) {
  b.addEventListener('click', () => {
    scope = b.dataset.scope;
    for (const x of $$('[data-scope]')) x.setAttribute('aria-pressed', String(x === b));
    renderDash();
  });
}

const renderGreeting = () => { el.greeting.textContent = data.name ? `Hallo, ${data.name}` : ''; };

function renderDash() {
  renderGreeting();
  const thisWeek = weekKeys(monday(new Date()));
  const weekMins = thisWeek.map(k => dayMinutes(data, k));
  const weekTotal = sum(weekMins), worked = weekMins.filter(Boolean).length;
  el.dashWeek.textContent = fmt(weekTotal);
  el.dashWeekSub.textContent = `${weekLabel(new Date())} · ${plural(worked, 'Arbeitstag', 'Arbeitstage')}` +
    (worked ? ` · Ø ${fmt(weekTotal / worked)} pro Tag` : '');

  const minsByDay = new Map(Object.keys(data.days).map(k => [k, dayMinutes(data, k)]).filter(([, m]) => m > 0));
  renderPeakDays(thisWeek, weekMins, minsByDay);
  renderPeakHours(scope === 'week' ? thisWeek : [...minsByDay.keys()]);
}

// Peak-Tage: diese Woche = Stunden je Tag; gesamt = Ø je Wochentag + die fünf stärksten Tage
function renderPeakDays(thisWeek, weekMins, minsByDay) {
  if (scope === 'week') {
    const i = weekMins.indexOf(Math.max(...weekMins));
    el.daysSummary.textContent = weekMins[i]
      ? `Stärkster Tag: ${dateFmt.full.format(dateOf(thisWeek[i]))} mit ${fmt(weekMins[i])}` : 'Diese Woche noch keine Zeiten.';
    el.topDays.hidden = true;
    return renderBars(el.daysChart, weekMins, {
      label: j => WEEKDAYS[j], aria: 'Arbeitsstunden je Wochentag dieser Woche',
      tip: j => `${dateFmt.full.format(dateOf(thisWeek[j]))} · ${fmt(weekMins[j])}`,
    });
  }
  const { averages, counts } = weekdayAverages(minsByDay);
  el.daysSummary.textContent = minsByDay.size
    ? `Ø je Wochentag · ${plural(minsByDay.size, 'Arbeitstag', 'Arbeitstage')} erfasst` : 'Noch keine Daten.';
  const best = [...minsByDay].sort((a, b) => b[1] - a[1]).slice(0, 5);
  el.topDays.innerHTML = best.map(([k, m]) => `<li><span>${dateFmt.full.format(dateOf(k))}</span><b>${fmt(m)}</b></li>`).join('');
  el.topDays.hidden = !best.length;
  renderBars(el.daysChart, averages, {
    label: j => WEEKDAYS[j], aria: 'Durchschnittliche Arbeitsstunden je Wochentag',
    tip: j => `${WEEKDAYS[j]} · Ø ${fmt(averages[j])} (${plural(counts[j], 'Tag', 'Tage')})`,
  });
}

// Peak-Uhrzeiten: gearbeitete Minuten je Stunde des Tages
function renderPeakHours(keys) {
  const hours = minutesByHour(data, keys);
  const h = hours.indexOf(Math.max(...hours));
  el.hoursSummary.textContent = hours[h] ? `Am meisten gearbeitet zwischen ${h}:00 und ${h + 1}:00 Uhr` : 'Noch keine Daten.';
  renderBars(el.hoursChart, hours, {
    label: i => (i % 3 ? '' : String(i)), aria: 'Arbeitsstunden je Uhrzeit',
    tip: i => `${i}:00–${i + 1}:00 Uhr · ${fmt(hours[i])}`,
  });
}

// Balkendiagramm einer Reihe (Werte in Minuten); der höchste Balken wird hervorgehoben und beschriftet.
function renderBars(container, values, { label, tip, aria }) {
  if (!values.some(Boolean)) {
    container.innerHTML = '<p class="chart-empty">Noch keine Daten für dieses Diagramm.</p>';
    return;
  }
  const W = 360, HEIGHT = 170, LEFT = 26, RIGHT = 4, TOP = 16, BOTTOM = 18;
  const plotH = HEIGHT - TOP - BOTTOM, band = (W - LEFT - RIGHT) / values.length, bw = Math.min(28, band * 0.7);
  const peak = Math.max(...values), peakIndex = values.indexOf(peak);
  const maxHours = Math.max(1, peak / 60);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(s => maxHours / s <= 4) ?? 1000;
  const yMax = Math.ceil(maxHours / step) * step;
  const y = min => TOP + plotH - (min / 60 / yMax) * plotH;
  const cx = i => LEFT + band * i + band / 2;

  let svg = `<svg viewBox="0 0 ${W} ${HEIGHT}" role="img" aria-label="${esc(aria)}">`;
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
    svg += `</g><text x="${cx(i)}" y="${HEIGHT - 5}" text-anchor="middle">${esc(label(i))}</text>`;
  });
  if (peak) svg += `<text class="peak-label" x="${cx(peakIndex)}" y="${y(peak) - 4}" text-anchor="middle">${fmt(peak)}</text>`;
  container.innerHTML = `${svg}</svg>`;

  const showTip = (ev, i) => {
    el.tooltip.textContent = tip(i);
    el.tooltip.hidden = false;
    const r = el.tooltip.getBoundingClientRect();
    el.tooltip.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2))}px`;
    el.tooltip.style.top = `${Math.max(8, ev.clientY - r.height - 16)}px`;
  };
  for (const g of $$('g[data-index]', container)) {
    const i = Number(g.dataset.index);
    g.addEventListener('pointerdown', ev => showTip(ev, i));
    g.addEventListener('pointermove', ev => showTip(ev, i));
    g.addEventListener('pointerleave', hideTip);
  }
}

function hideTip() { el.tooltip.hidden = true; }
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.chart')) hideTip(); });
document.addEventListener('pointercancel', hideTip);
addEventListener('scroll', hideTip, { passive: true });

/* ================= Einstellungen: Profil & Backup ================= */

function renderSettings() {
  if (document.activeElement !== el.userName) el.userName.value = data.name;
}

let nameTimer = 0;
function saveName() {
  clearTimeout(nameTimer);
  const name = cleanName(el.userName.value);
  if (name === data.name) return;
  data.name = name;
  commit();
  renderGreeting();
}
el.userName.addEventListener('input', () => { clearTimeout(nameTimer); nameTimer = setTimeout(saveName, 400); });
el.userName.addEventListener('change', saveName);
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
    if (raw?.days === null || typeof raw?.days !== 'object' || Array.isArray(raw.days)) throw new Error('Keine gültige Backup-Datei');
    const next = sanitize(raw);
    if (!confirm(`Backup mit ${plural(Object.keys(next.days).length, 'Tag', 'Tagen')} laden? Die aktuellen Daten werden ersetzt – bei aktiver Synchronisierung auf allen Geräten.`)) return;
    data = next;
    commit();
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
  for (const b of $$('[data-export-mode]')) b.setAttribute('aria-pressed', String(b.dataset.exportMode === mode));
  $('#export-month').hidden = mode !== 'month';
  $('#export-weeks').hidden = mode !== 'weeks';
  updateExportInfo();
}

for (const b of $$('[data-export-mode]')) b.addEventListener('click', () => setExportMode(b.dataset.exportMode));
for (const field of [ef.month, ef.fromWeek, ef.toWeek]) field.addEventListener('change', updateExportInfo);
$('#export-cancel').addEventListener('click', () => el.exportDialog.close());

$('#export-open').addEventListener('click', () => {
  // Anfang des Monats: meist will man den Vormonat abrechnen
  const now = new Date(), m = new Date(now.getFullYear(), now.getMonth() - (now.getDate() <= 7 ? 1 : 0), 1);
  ef.month.value = `${m.getFullYear()}-${pad(m.getMonth() + 1)}`;
  fillWeekOptions();
  saveName();                                       // evtl. noch nicht gespeicherte Eingabe übernehmen
  ef.employee.value = data.name;
  setExportMode(exportMode);
  el.exportDialog.showModal();
});

ef.addEventListener('submit', ev => {
  const range = exportRange();
  if (!range || range.error) { ev.preventDefault(); updateExportInfo(); return; }
  const name = cleanName(ef.employee.value);
  if (!name) { ev.preventDefault(); ef.employee.focus(); return; }
  if (name !== data.name) {                         // Name aus dem Export ins Profil übernehmen
    data.name = name;
    commit();
  }
  const bytes = buildXlsx(buildWorkbook(data, range));
  shareOrDownload(new File([bytes], `Arbeitszeit-${range.file}.xlsx`, { type: XLSX_TYPE }));
});

/* ================= Synchronisierung ================= */

const sync = createSync({
  fetch: (...args) => fetch(...args),
  storage: localStorage,
  keyStore: createKeyStore(),
  getData: () => data,
  applyRemote(next) {
    // Lokale, noch nicht gespeicherte Änderungen gibt es nicht: commit() speichert sofort.
    data = next;
    if (persist() && !dialogsOpen()) render();
  },
  onStatus(text, { error, connected, repo }) {
    setSyncStatus(text, error ? 'error' : /…$/.test(text) ? 'busy' : connected ? 'ok' : 'idle');
    el.syncForm.hidden = connected;
    el.syncConnected.hidden = !connected;
    el.syncRepo.textContent = repo;
    if (!connected && repo && !el.syncForm.repo.value) el.syncForm.repo.value = repo;
  },
});

// Statuskapsel: Punkt + Text; Zustand steuert die Farbe (ok/busy/error/idle)
function setSyncStatus(text, state) {
  el.syncStatus.textContent = text;
  el.syncStatus.dataset.state = state;
  el.syncStatus.hidden = !text;
}

el.syncForm.addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = el.syncForm, button = f.querySelector('button[type="submit"]');
  button.disabled = true;
  setSyncStatus('Verbinde …', 'busy');
  try {
    await sync.connect(f.repo.value.trim(), f.token.value.trim(), f.password.value);
    f.reset();
  } catch (e) {
    setSyncStatus(e instanceof SyncError ? e.message : `Verbindung fehlgeschlagen: ${e.message}`, 'error');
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
let lastToday = todayKey(), hiddenSince = 0;
function refresh() {
  const today = todayKey();
  const away = hiddenSince && Date.now() - hiddenSince > RETURN_TO_TODAY_MS;
  hiddenSince = 0;
  if (dialogsOpen()) return;
  if (today !== lastToday || away) {
    lastToday = today;
    currentDay = today;
    return show('day');
  }
  render();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenSince = Date.now();
    saveName();
  } else {
    refresh();
    sync.run();
  }
});
addEventListener('pageshow', refresh);                                 // Safari: Rückkehr aus dem bfcache
setInterval(() => { if (!document.hidden && findOpen(data)) refresh(); }, 30_000);
addEventListener('storage', e => {
  if (e.key !== STORAGE_KEY) return;
  const next = load();
  if (canonical(next) === canonical(data)) return;
  data = next;
  saved = structuredClone(data);
  if (!dialogsOpen()) render();
});

$('#standalone-hint').hidden = isStandalone;

// Safari darf Website-Daten nach längerer Nichtnutzung löschen – um dauerhaften Speicher bitten
navigator.storage?.persist?.().catch(() => {});

render();
window.ninjaStarted = true;            // für js/boot.js: Start erfolgreich
sync.init();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
