// Automatisch erzeugt aus js/*.js mit „node tools/build.mjs“ – nicht von Hand bearbeiten.
(() => {
'use strict';
const modules = {};

// ---- js/dates.js ----
modules.dates = (() => {
// Datum, Uhrzeit, ISO-Kalenderwochen und Formatierung. Rein funktional, ohne DOM.

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MINUTE = 60_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = n => String(n).padStart(2, '0');

const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Immer lokal bauen – Safari liest "JJJJ-MM-TT" sonst als UTC.
function dateOf(key, hhmm = '00:00', dayOffset = 0) {
  const [y, m, d] = key.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d + dayOffset, h, mi);
}

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const weekdayIndex = d => (d.getDay() + 6) % 7;                    // Mo = 0 … So = 6
const monday = d => addDays(d, -weekdayIndex(d));
const weekKeys = start => WEEKDAYS.map((_, i) => keyOf(addDays(start, i)));
const hhmmOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// ISO-8601: Woche und Jahr richten sich nach dem Donnerstag der Woche
const thursday = d => addDays(d, 3 - weekdayIndex(d));
const isoYear = d => thursday(d).getFullYear();
function isoWeek(d) {
  const th = thursday(d);
  return 1 + Math.round((th - monday(new Date(th.getFullYear(), 0, 4))) / (7 * 864e5));
}
const weekLabel = d => `KW ${isoWeek(d)}/${isoYear(d)}`;

// Dauer in Minuten → "7:05 h" (erst runden, dann teilen – sonst entsteht "1:60")
function fmtDuration(min) {
  const m = Math.round(min);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)} h`;
}

const dateFmt = {
  long: new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }),
  today: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }),
  short: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' }),
  full: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
  date: new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
  month: new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }),
};
return { WEEKDAYS, MINUTE, DATE_KEY, HHMM, pad, keyOf, dateOf, addDays, weekdayIndex, monday, weekKeys, hhmmOf, isoYear, isoWeek, weekLabel, fmtDuration, dateFmt };
})();

// ---- js/model.js ----
modules.model = (() => {
// Datenmodell, Berechnungen und Abgleich. Rein funktional, ohne DOM; `now` ist für Tests injizierbar.
//
// Format: { name, days: { "JJJJ-MM-TT": [ { from: "HH:MM", to: "HH:MM" | null } ] },
//           meta: { name: Zeitstempel, days: { "JJJJ-MM-TT": Zeitstempel } } }
//   to === null → Block läuft (eingestempelt) · to <= from → endet am Folgetag.
//   Ein Block zählt zu dem Tag, an dem er beginnt.
//   meta hält den Änderungszeitpunkt je Tag; er bleibt auch für gelöschte Tage stehen,
//   damit ein gelöschter Tag beim Abgleich nicht von einem anderen Gerät zurückkommt.

const { DATE_KEY, HHMM, MINUTE, addDays, dateOf, keyOf, weekdayIndex } = modules.dates;
const STALE_OPEN_MIN = 12 * 60;   // länger offene Blöcke gelten als „vergessen auszustempeln“
const NAME_MAX = 80;

const sum = arr => arr.reduce((a, b) => a + b, 0);
const stamp = v => (Number.isFinite(v) && v > 0 ? v : 0);
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

const sortBlocks = list => list.sort((a, b) => a.from.localeCompare(b.from));
const cleanName = s => (typeof s === 'string' ? s.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, NAME_MAX) : '');
const isValidBlock = b => isPlainObject(b) && HHMM.test(b.from) && (b.to === null || HHMM.test(b.to)) && b.from !== b.to;

// Prüft fremde oder alte Daten streng – Ungültiges wird verworfen. Ergebnis ist immer vollständig.
function sanitize(raw) {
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

const emptyData = () => sanitize(null);

// Markiert geänderte Tage und den Namen gegenüber `before` mit `now`. Liefert true, wenn sich etwas geändert hat.
function markChanges(data, before, now = Date.now()) {
  for (const k of Object.keys(data.days)) if (!data.days[k].length) delete data.days[k];
  let changed = false;
  for (const k of new Set([...Object.keys(data.days), ...Object.keys(before.days)])) {
    if (JSON.stringify(data.days[k]) !== JSON.stringify(before.days[k])) { data.meta.days[k] = now; changed = true; }
  }
  if (data.name !== before.name) { data.meta.name = now; changed = true; }
  return changed;
}

/* ---------- Blöcke & Summen ---------- */

const openMinutes = (key, b, now = Date.now()) => (now - dateOf(key, b.from)) / MINUTE;
const isStale = (key, b, now = Date.now()) => b.to === null && openMinutes(key, b, now) >= STALE_OPEN_MIN;

// Start und Ende als echte Zeitpunkte – so stimmt die Dauer auch über die Zeitumstellung.
function blockRange(key, b, now = Date.now()) {
  const start = dateOf(key, b.from);
  if (b.to === null) {
    const open = openMinutes(key, b, now);
    return open > 0 && open < STALE_OPEN_MIN ? [start, new Date(now)] : null;
  }
  return [start, dateOf(key, b.to, b.to <= b.from ? 1 : 0)];
}

const blockMinutes = (key, b, now) => { const r = blockRange(key, b, now); return r ? (r[1] - r[0]) / MINUTE : 0; };
const dayMinutes = (data, key, now) => sum((data.days[key] ?? []).map(b => blockMinutes(key, b, now)));

function findOpen(data) {
  for (const [key, blocks] of Object.entries(data.days)) {
    const block = blocks.find(b => b.to === null);
    if (block) return { key, block };
  }
  return null;
}

// Überschneidet [start, end) einen anderen Block – auch einen vom Vortag über Mitternacht?
function overlaps(data, key, start, end, ignore = null, now = Date.now()) {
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

const findBlock = (data, key, { from, to }) => (data.days[key] ?? []).find(b => b.from === from && b.to === to) ?? null;

/* ---------- Auswertungen ---------- */

// Gearbeitete Minuten je Stunde des Tages (0–23)
function minutesByHour(data, keys, now = Date.now()) {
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
function weekdayAverages(minutesByDay) {
  const total = Array(7).fill(0), count = Array(7).fill(0);
  for (const [k, m] of minutesByDay) { const wd = weekdayIndex(dateOf(k)); total[wd] += m; count[wd]++; }
  return { averages: total.map((t, i) => (count[i] ? t / count[i] : 0)), counts: count };
}

/* ---------- Abgleich zwischen Geräten ---------- */

// Je Tag (und für den Namen) gewinnt die jüngere Änderung. Bei Gleichstand gewinnt die Seite,
// die den Tag überhaupt hat – so geht bei Altdaten ohne Zeitstempel nichts verloren.
function merge(local, remote) {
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
const canonical = d => JSON.stringify({
  name: d.name,
  days: Object.fromEntries(Object.entries(d.days).sort()),
  meta: { name: d.meta.name, days: Object.fromEntries(Object.entries(d.meta.days).sort()) },
});
return { STALE_OPEN_MIN, NAME_MAX, sortBlocks, cleanName, isValidBlock, sanitize, emptyData, markChanges, openMinutes, isStale, blockRange, blockMinutes, dayMinutes, findOpen, overlaps, findBlock, minutesByHour, weekdayAverages, merge, canonical };
})();

// ---- js/xlsx.js ----
modules.xlsx = (() => {
// Excel-Export: Arbeitsmappe aus den Daten aufbauen und als .xlsx (OOXML in ZIP) erzeugen.
// Ohne Bibliothek; rein funktional, damit testbar.

const { WEEKDAYS, addDays, isoWeek, keyOf, weekLabel, weekdayIndex } = modules.dates;
const { blockMinutes, dayMinutes } = modules.model;
// Zellen-Stile = Index in cellXfs (siehe STYLES)
const XS = { bold: 1, hours: 2, hoursBold: 3, date: 4, time: 5 };
const STYLES = [[0, 0], [0, 1], [2, 0], [2, 1], [14, 0], [20, 0]];   // [numFmtId, fontId]: Standard, fett, 0,00, 0,00 fett, Datum, h:mm

const excelDate = d => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5;
const excelTime = hhmm => { const [h, m] = hhmm.split(':').map(Number); return (h * 60 + m) / 1440; };
const hours = min => Math.round(min / 60 * 1e4) / 1e4;

/**
 * Baut die Blätter „Übersicht“ und „Zeiten“ für den Zeitraum [start, end).
 * Zellen: Text | Zahl | { v, s } | { f: Formel, s }.
 */
function buildWorkbook(data, { start, end, label }, now = Date.now()) {
  const header = cols => cols.map(v => ({ v, s: XS.bold }));
  const times = [header(['Datum', 'Tag', 'KW', 'Von', 'Bis', 'Stunden'])];
  const days = [header(['Datum', 'Tag', 'KW', 'Stunden'])];
  const weeks = new Map();

  for (let d = new Date(start); d < end; d = addDays(d, 1)) {
    const key = keyOf(d), weekday = WEEKDAYS[weekdayIndex(d)], kw = isoWeek(d), min = dayMinutes(data, key, now);
    for (const b of data.days[key] ?? []) {
      times.push([{ v: excelDate(d), s: XS.date }, weekday, kw, { v: excelTime(b.from), s: XS.time },
        b.to === null ? 'läuft' : { v: excelTime(b.to), s: XS.time }, { v: hours(blockMinutes(key, b, now)), s: XS.hours }]);
    }
    days.push([{ v: excelDate(d), s: XS.date }, weekday, kw, { v: hours(min), s: XS.hours }]);
    const wk = weekLabel(d), w = weeks.get(wk) ?? { min: 0, days: 0 };
    weeks.set(wk, { min: w.min + min, days: w.days + 1 });
  }

  // Kopf auf beiden Blättern: Zeitraum und Name der mitarbeitenden Person
  const intro = [[{ v: `Arbeitszeit ${label}`, s: XS.bold }], [{ v: 'Name Mitarbeitende Person', s: XS.bold }, data.name], []];
  const firstRow = intro.length + 2;                       // erste Datenzeile (1-basiert) nach Kopf und Spaltenüberschrift
  const sumOf = (col, rows) => `SUM(${col}${firstRow}:${col}${intro.length + rows.length})`;

  return [
    {
      name: 'Übersicht', widths: [26, 6, 6, 10],
      rows: [...intro, ...days, [],
        ...[...weeks].map(([wk, w]) => [`Summe ${wk}${w.days < 7 ? ' (anteilig)' : ''}`, '', '', { v: hours(w.min), s: XS.hours }]),
        [{ v: 'Gesamt', s: XS.bold }, '', '', { f: sumOf('D', days), s: XS.hoursBold }]],
    },
    {
      name: 'Zeiten', widths: [26, 6, 6, 8, 8, 10],
      rows: [...intro, ...times, [], [{ v: 'Gesamt', s: XS.bold }, '', '', '', '', { f: sumOf('F', times), s: XS.hoursBold }]],
    },
  ];
}

const xmlEscape = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = 'http://schemas.openxmlformats.org';
const columnName = i => String.fromCharCode(65 + i);       // A–Z genügt hier

function cellXml(c, ref) {
  const { v, s, f } = c !== null && typeof c === 'object' ? c : { v: c };
  const style = s ? ` s="${s}"` : '';
  if (f) return `<c r="${ref}"${style}><f>${xmlEscape(f)}</f></c>`;
  if (v === '' || v === undefined || v === null) return '';
  return typeof v === 'number'
    ? `<c r="${ref}"${style}><v>${v}</v></c>`
    : `<c r="${ref}"${style} t="inlineStr"><is><t>${xmlEscape(v)}</t></is></c>`;
}

const sheetXml = ({ rows, widths }) => `${XML_HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main">` +
  `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>` +
  rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cellXml(c, columnName(i) + (r + 1))).join('')}</row>`).join('') +
  '</sheetData></worksheet>';

const rel = (id, type, target) => `<Relationship Id="${id}" Type="${NS}/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

// Erzeugt die .xlsx-Datei als Bytes
function buildXlsx(sheets) {
  const files = {
    '[Content_Types].xml': `${XML_HEAD}<Types xmlns="${NS}/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      `<Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/>` +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/>`).join('') + '</Types>',
    '_rels/.rels': `${XML_HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${rel('rId1', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `${XML_HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>` +
      sheets.map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>',
    'xl/_rels/workbook.xml.rels': `${XML_HEAD}<Relationships xmlns="${NS}/package/2006/relationships">` +
      sheets.map((_, i) => rel(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') +
      rel(`rId${sheets.length + 1}`, 'styles', 'styles.xml') + '</Relationships>',
    'xl/styles.xml': `${XML_HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main">` +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${STYLES.length}">` +
      STYLES.map(([num, font]) =>
        `<xf numFmtId="${num}" fontId="${font}" fillId="0" borderId="0" xfId="0"${num ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}/>`).join('') +
      '</cellXfs></styleSheet>',
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  return zipStore(files);
}

/* ---------- Minimaler ZIP-Writer (Methode „stored“, unkomprimiert) ---------- */

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = bytes => {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};

function zipStore(files) {
  const enc = new TextEncoder(), DOS_DATE = 0x0021;   // 01.01.1980
  const parts = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = enc.encode(name), body = enc.encode(text), crc = crc32(body);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(12, DOS_DATE, true); local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true); local.setUint32(22, body.length, true); local.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, body);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true); dir.setUint16(8, 0x0800, true);
    dir.setUint16(14, DOS_DATE, true); dir.setUint32(16, crc, true);
    dir.setUint32(20, body.length, true); dir.setUint32(24, body.length, true); dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const count = central.length / 2, size = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  parts.push(...central, new Uint8Array(end.buffer));

  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}
return { XS, excelDate, excelTime, buildWorkbook, buildXlsx, crc32, zipStore };
})();

// ---- js/crypto.js ----
modules.crypto = (() => {
// Ende-zu-Ende-Verschlüsselung für die Synchronisierung: PBKDF2-SHA-256 → AES-256-GCM (WebCrypto).

const PBKDF2_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;          // ältere/fremde Dateien mit schwächeren Parametern ablehnen

const b64 = {
  encode(bytes) {
    const arr = new Uint8Array(bytes);
    let s = '';
    for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
    return btoa(s);
  },
  decode: str => Uint8Array.from(atob(String(str).replace(/\s/g, '')), c => c.charCodeAt(0)),
};

const newSalt = () => crypto.getRandomValues(new Uint8Array(16));

async function deriveKey(password, salt, iterations = PBKDF2_ITERATIONS) {
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS) throw new Error('Unsichere Schlüsselparameter');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Verpackung: { v, kdf: { name, hash, iterations, salt }, iv, ct } – alles Base64, kein Klartext.
async function encrypt(key, salt, iterations, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64.encode(salt) }, iv: b64.encode(iv), ct: b64.encode(ct) };
}

// Wirft bei falschem Schlüssel oder manipulierten Daten (GCM prüft die Integrität).
async function decrypt(key, envelope) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.decode(envelope.iv) }, key, b64.decode(envelope.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
return { PBKDF2_ITERATIONS, b64, newSalt, deriveKey, encrypt, decrypt };
})();

// ---- js/sync.js ----
modules.sync = (() => {
// GitHub-Synchronisierung: data/zeiten.json im angegebenen Repo, Ende-zu-Ende verschlüsselt.
// Der Schlüssel wird aus dem Passwort abgeleitet und nicht exportierbar gespeichert;
// Passwort und Klartext verlassen das Gerät nie. Ohne DOM – alle Abhängigkeiten werden übergeben.

const { b64, decrypt, deriveKey, encrypt, newSalt, PBKDF2_ITERATIONS } = modules.crypto;
const { canonical, merge, sanitize } = modules.model;
const SYNC_PATH = 'data/zeiten.json';
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const DELAY_MS = 3000;
const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

class SyncError extends Error {}

/**
 * @param {object} deps
 * @param {Function} deps.fetch           fetch-kompatibel
 * @param {Storage}  deps.storage         für { repo, token, salt, iterations }
 * @param {object}   deps.keyStore        { get, set, clear } für den CryptoKey
 * @param {Function} deps.getData         aktueller lokaler Stand
 * @param {Function} deps.applyRemote     übernimmt einen zusammengeführten Stand lokal
 * @param {Function} deps.onStatus        (text, { error, connected }) für die Anzeige
 */
function createSync({ fetch, storage, keyStore, getData, applyRemote, onStatus, configKey = 'ninjatimetable.sync' }) {
  let config = null, key = null, timer = 0, running = null, again = false;

  const ready = () => Boolean(config && key);
  const report = (text, error = false) => onStatus(text, { error, connected: ready(), repo: config?.repo ?? '' });

  async function api(method, body) {
    const url = `https://api.github.com/repos/${config.repo}/contents/${SYNC_PATH}`;
    let res;
    try {
      res = await fetch(method === 'GET' ? `${url}?t=${Date.now()}` : url, {
        method, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${config.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
        body: body && JSON.stringify(body),
      });
    } catch (e) {
      throw new SyncError(e.name === 'TimeoutError' ? 'GitHub antwortet nicht – später erneut versuchen.' : 'Offline – wird später synchronisiert.');
    }
    if (res.status === 401) throw new SyncError('Token ungültig oder abgelaufen.');
    if (res.status === 403 || res.status === 429) {
      throw new SyncError(res.headers.get('x-ratelimit-remaining') === '0' || res.status === 429
        ? 'Zu viele Anfragen an GitHub – bitte etwas warten.'
        : 'Token hat keine Schreibrechte (Contents: Read and write).');
    }
    if (method === 'GET' && res.status === 404) return null;
    if (res.status === 404) throw new SyncError('Repo nicht gefunden – Name prüfen oder Token-Zugriff erweitern.');
    if (res.status === 409 || res.status === 422) return { conflict: true };
    if (!res.ok) throw new SyncError(`GitHub antwortet mit Fehler ${res.status}.`);
    return res.json();
  }

  async function readRemote() {
    const file = await api('GET');
    if (!file) return { sha: undefined, envelope: null };
    try {
      return { sha: file.sha, envelope: JSON.parse(new TextDecoder().decode(b64.decode(file.content))) };
    } catch {
      throw new SyncError(`${SYNC_PATH} ist beschädigt.`);
    }
  }

  async function openRemote(envelope) {
    if (envelope.kdf?.salt !== config.salt) throw new SyncError('Die Daten wurden mit einem anderen Passwort verschlüsselt – bitte neu verbinden.');
    try { return sanitize(await decrypt(key, envelope)); }
    catch { throw new SyncError('Entschlüsseln fehlgeschlagen – bitte neu verbinden.'); }
  }

  // Holen → zusammenführen → lokal übernehmen → bei Bedarf hochladen. Läuft nie parallel.
  async function cycle() {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { sha, envelope } = await readRemote();
      const remote = envelope ? await openRemote(envelope) : null;
      const local = getData();
      const merged = remote ? merge(local, remote) : local;
      if (canonical(merged) !== canonical(local)) applyRemote(merged);
      if (remote && canonical(merged) === canonical(remote)) return;
      const content = b64.encode(new TextEncoder().encode(JSON.stringify(
        await encrypt(key, b64.decode(config.salt), config.iterations, merged))));
      const res = await api('PUT', { message: 'NinjaTimetable: Zeiten aktualisiert', content, sha });
      if (!res.conflict) return;                    // sonst war ein anderes Gerät schneller → neu holen
    }
    throw new SyncError('GitHub-Datei ändert sich laufend – später erneut versuchen.');
  }

  async function run() {
    if (!ready()) return;
    if (running) { again = true; return running; }
    clearTimeout(timer);
    report('Synchronisiere …');
    running = cycle()
      .then(() => report(`Synchronisiert · ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`))
      .catch(e => report(e instanceof SyncError ? e.message : `Fehler: ${e.message}`, true))
      .finally(() => {
        running = null;
        if (again) { again = false; run(); }
      });
    return running;
  }

  return {
    get connected() { return ready(); },
    get repo() { return config?.repo ?? ''; },

    async init() {
      try { config = JSON.parse(storage.getItem(configKey)); } catch { config = null; }
      if (config && !(REPO_PATTERN.test(config.repo) && config.token && config.salt)) config = null;
      if (config) config.iterations ??= PBKDF2_ITERATIONS;   // Konfigurationen vor Einführung des Felds
      if (config) key = await keyStore.get().catch(() => null);
      if (ready()) return run();
      report(config ? 'Bitte Passwort erneut eingeben.' : 'Nicht verbunden – Daten liegen nur auf diesem Gerät.', Boolean(config));
    },

    schedule() {
      if (!ready()) return;
      clearTimeout(timer);
      timer = setTimeout(run, DELAY_MS);
      report('Änderung wird hochgeladen …');
    },

    run,

    async connect(repo, token, password) {
      if (!REPO_PATTERN.test(repo)) throw new SyncError('Repo bitte als „besitzer/name“ angeben.');
      if (password.length < 8) throw new SyncError('Passwort bitte mit mindestens 8 Zeichen.');
      const previous = config;
      config = { repo, token, salt: '', iterations: PBKDF2_ITERATIONS };
      try {
        const { envelope } = await readRemote();
        const salt = envelope ? b64.decode(envelope.kdf?.salt ?? '') : newSalt();
        const iterations = envelope ? envelope.kdf?.iterations : PBKDF2_ITERATIONS;
        const candidate = await deriveKey(password, salt, iterations).catch(() => { throw new SyncError('Die Datei auf GitHub hat ungültige Parameter.'); });
        if (envelope) await decrypt(candidate, envelope).catch(() => { throw new SyncError('Passwort falsch.'); });
        config = { repo, token, salt: b64.encode(salt), iterations };
        key = candidate;
      } catch (e) {
        config = previous;
        throw e;
      }
      storage.setItem(configKey, JSON.stringify(config));
      await keyStore.set(key).catch(() => {});      // ohne IndexedDB: Passwort nach Neustart erneut nötig
      return run();
    },

    async disconnect() {
      clearTimeout(timer);
      config = key = null;
      storage.removeItem(configKey);
      await keyStore.clear().catch(() => {});
      report('Nicht verbunden – Daten liegen nur auf diesem Gerät.');
    },
  };
}

// IndexedDB-Speicher für den CryptoKey: dort lässt er sich benutzen, aber nicht auslesen.
function createKeyStore(idb = globalThis.indexedDB) {
  const open = () => new Promise((resolve, reject) => {
    const req = idb.open('ninjatimetable', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const req = fn(db.transaction('keys', mode).objectStore('keys'));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    get: () => run('readonly', s => s.get('sync')),
    set: k => run('readwrite', s => s.put(k, 'sync')),
    clear: () => run('readwrite', s => s.delete('sync')),
  };
}
return { SYNC_PATH, REPO_PATTERN, SyncError, createSync, createKeyStore };
})();

// ---- js/app.js ----
modules.app = (() => {
// NinjaTimetable – Oberfläche: Ansichten, Eingaben, Dialoge. Logik liegt in model/xlsx/sync.

const { DATE_KEY, HHMM, MINUTE, WEEKDAYS, addDays, dateFmt, dateOf, fmtDuration: fmt, hhmmOf, isoWeek, isoYear, keyOf, monday, pad, weekKeys, weekLabel, weekdayIndex } = modules.dates;
const { blockMinutes, blockRange, canonical, cleanName, dayMinutes, findBlock, findOpen, isStale, markChanges, minutesByHour, openMinutes, overlaps, sanitize, sortBlocks, weekdayAverages } = modules.model;
const { buildWorkbook, buildXlsx } = modules.xlsx;
const { createKeyStore, createSync, SyncError } = modules.sync;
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
return {  };
})();
})();
