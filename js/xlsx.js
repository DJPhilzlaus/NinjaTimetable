// Excel-Export: Arbeitsmappe aus den Daten aufbauen und als .xlsx (OOXML in ZIP) erzeugen.
// Ohne Bibliothek; rein funktional, damit testbar.

import { WEEKDAYS, addDays, isoWeek, keyOf, weekLabel, weekdayIndex } from './dates.js';
import { blockMinutes, dayMinutes } from './model.js';

// Zellen-Stile = Index in cellXfs (siehe STYLES)
export const XS = { bold: 1, hours: 2, hoursBold: 3, date: 4, time: 5 };
const STYLES = [[0, 0], [0, 1], [2, 0], [2, 1], [14, 0], [20, 0]];   // [numFmtId, fontId]: Standard, fett, 0,00, 0,00 fett, Datum, h:mm

export const excelDate = d => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5;
export const excelTime = hhmm => { const [h, m] = hhmm.split(':').map(Number); return (h * 60 + m) / 1440; };
const hours = min => Math.round(min / 60 * 1e4) / 1e4;

/**
 * Baut die Blätter „Übersicht“ und „Zeiten“ für den Zeitraum [start, end).
 * Zellen: Text | Zahl | { v, s } | { f: Formel, s }.
 */
export function buildWorkbook(data, { start, end, label }, now = Date.now()) {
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
export function buildXlsx(sheets) {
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
export const crc32 = bytes => {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};

export function zipStore(files) {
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
