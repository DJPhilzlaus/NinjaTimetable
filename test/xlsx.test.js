import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dateOf } from '../js/dates.js';
import { sanitize } from '../js/model.js';
import { buildWorkbook, buildXlsx, crc32, excelDate, excelTime, XS } from '../js/xlsx.js';

// Unabhängiger ZIP-Leser: prüft Signaturen, Offsets und CRC jeder Datei.
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50, 'End of Central Directory');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(p, true), 0x02014b50, 'Central Directory Header');
    const crc = view.getUint32(p + 16, true), size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true), offset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    assert.equal(view.getUint32(offset, true), 0x04034b50, `Local Header ${name}`);
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    const body = bytes.subarray(start, start + size);
    assert.equal(crc32(body), crc, `CRC ${name}`);
    files[name] = new TextDecoder().decode(body);
    p += 46 + nameLen;
  }
  return files;
}

const data = sanitize({
  name: 'Anna & Ben <Test>',
  days: {
    '2026-11-30': [{ from: '08:00', to: '12:00' }, { from: '12:30', to: '17:00' }],
    '2026-12-01': [{ from: '22:00', to: '02:00' }],
    '2026-12-02': [{ from: '09:00', to: null }],
  },
});
const range = { start: dateOf('2026-11-30'), end: dateOf('2026-12-07'), label: 'KW 49/2026' };
const now = dateOf('2026-12-02', '11:00').getTime();

describe('Arbeitsmappe', () => {
  const [overview, times] = buildWorkbook(data, range, now);

  test('Name Mitarbeitende Person auf beiden Blättern', () => {
    for (const sheet of [overview, times]) {
      assert.deepEqual(sheet.rows[1], [{ v: 'Name Mitarbeitende Person', s: XS.bold }, 'Anna & Ben <Test>']);
    }
  });

  test('Zeiten: eine Zeile je Block, Formel über genau die Datenzeilen', () => {
    const dataRows = times.rows.slice(4, 4 + 4);
    assert.equal(dataRows.length, 4);
    assert.equal(dataRows[0][5].v, 4);
    assert.equal(dataRows[2][5].v, 4);                        // über Mitternacht
    assert.equal(dataRows[3][4], 'läuft');
    assert.equal(dataRows[3][5].v, 2);                        // läuft seit 09:00, jetzt 11:00
    assert.deepEqual(times.rows.at(-1)[5], { f: 'SUM(F5:F8)', s: XS.hoursBold });
  });

  test('Übersicht: alle Tage, Wochensumme und Gesamtformel', () => {
    assert.equal(overview.rows.slice(4, 11).length, 7);
    assert.deepEqual(overview.rows.at(-1)[3], { f: 'SUM(D5:D11)', s: XS.hoursBold });
    const week = overview.rows.at(-2);
    assert.equal(week[0], 'Summe KW 49/2026');
    assert.equal(week[3].v, 8.5 + 4 + 2);
  });

  test('angeschnittene Wochen werden als anteilig markiert', () => {
    const [o] = buildWorkbook(data, { start: dateOf('2026-12-01'), end: dateOf('2027-01-01'), label: 'Dezember 2026' }, now);
    const labels = o.rows.map(r => r[0]).filter(v => typeof v === 'string' && v.startsWith('Summe'));
    assert.equal(labels[0], 'Summe KW 49/2026 (anteilig)');
    assert.equal(labels.at(-1), 'Summe KW 53/2026 (anteilig)');
  });
});

describe('.xlsx-Datei', () => {
  const files = readZip(buildXlsx(buildWorkbook(data, range, now)));

  test('enthält alle OOXML-Teile mit gültigen Prüfsummen', () => {
    assert.deepEqual(Object.keys(files).sort(), [
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml',
      'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]);
  });

  test('Text wird für XML maskiert, Formeln bleiben erhalten', () => {
    const sheet = files['xl/worksheets/sheet1.xml'];
    assert.match(sheet, /<t>Anna &amp; Ben &lt;Test&gt;<\/t>/);
    assert.doesNotMatch(sheet, /<Test>/);
    assert.match(sheet, /<f>SUM\(D5:D11\)<\/f>/);
    assert.match(files['xl/workbook.xml'], /name="Übersicht"/);
  });

  test('Steuerzeichen werden entfernt', () => {
    const f = readZip(buildXlsx([{ name: 'X', widths: [10], rows: [['a\u0001b\u0008c']] }]));
    assert.match(f['xl/worksheets/sheet1.xml'], /<t>abc<\/t>/);
  });
});

test('CRC-32 und Excel-Zahlenformate', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  assert.equal(excelDate(dateOf('2026-12-05')), 46361);
  assert.equal(excelDate(dateOf('1900-03-01')), 61);
  assert.equal(excelTime('12:00'), 0.5);
  assert.equal(excelTime('06:00'), 0.25);
});
