import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { dateOf } from '../js/dates.js';
import {
  blockMinutes, blockRange, canonical, cleanName, dayMinutes, emptyData, findBlock, findOpen, isStale,
  markChanges, merge, minutesByHour, overlaps, sanitize, weekdayAverages,
} from '../js/model.js';

const at = (key, hhmm) => dateOf(key, hhmm).getTime();
const withDays = (days, extra = {}) => sanitize({ days, ...extra });

describe('sanitize', () => {
  test('verwirft ungültige und gefährliche Eingaben', () => {
    const d = sanitize({
      name: 'Anna\u0000\u001F <b>',
      days: {
        '2026-12-01': [{ from: '<img src=x onerror=alert(1)>', to: '10:00' }, { from: '08:00', to: '12:00' }, null, 'x'],
        '2026-12-02': [{ from: '25:00', to: '26:00' }, { from: '09:00', to: '09:00' }],
        'kein-datum': [{ from: '08:00', to: '09:00' }],
        '2026-12-03': 'kein Array',
      },
      meta: { name: -5, days: { '2026-12-01': 123, 'x': 5, '2026-12-02': 'abc' } },
    });
    assert.deepEqual(d.days, { '2026-12-01': [{ from: '08:00', to: '12:00' }] });
    assert.equal(d.name, 'Anna <b>');
    assert.deepEqual(d.meta, { name: 0, days: { '2026-12-01': 123 } });
  });

  test('übersteht null, Arrays und fehlende Felder', () => {
    for (const raw of [null, undefined, 42, 'x', [], { days: null }, { days: [] }, { meta: null }]) {
      assert.deepEqual(sanitize(raw), emptyData());
    }
  });

  test('sortiert Blöcke und kürzt den Namen', () => {
    const d = sanitize({ name: 'x'.repeat(200), days: { '2026-12-01': [{ from: '13:00', to: '17:00' }, { from: '08:00', to: '12:00' }] } });
    assert.deepEqual(d.days['2026-12-01'].map(b => b.from), ['08:00', '13:00']);
    assert.equal(d.name.length, 80);
    assert.equal(cleanName(42), '');
  });
});

describe('Dauer und laufende Blöcke', () => {
  test('normaler Block und Block über Mitternacht', () => {
    assert.equal(blockMinutes('2026-12-01', { from: '08:00', to: '12:30' }), 270);
    assert.equal(blockMinutes('2026-12-01', { from: '23:30', to: '01:00' }), 90);
  });

  test('Zeitumstellung wird berücksichtigt', () => {
    assert.equal(blockMinutes('2026-03-28', { from: '22:00', to: '06:00' }), 7 * 60);   // Frühjahr: eine Stunde fehlt
    assert.equal(blockMinutes('2026-10-24', { from: '22:00', to: '06:00' }), 9 * 60);   // Herbst: eine Stunde mehr
  });

  test('laufender Block zählt bis jetzt, vergessener gar nicht', () => {
    const b = { from: '08:00', to: null };
    assert.equal(blockMinutes('2026-12-01', b, at('2026-12-01', '10:00')), 120);
    assert.equal(blockMinutes('2026-12-01', b, at('2026-12-01', '07:00')), 0);         // beginnt in der Zukunft
    assert.equal(isStale('2026-12-01', b, at('2026-12-01', '19:59')), false);
    assert.equal(isStale('2026-12-01', b, at('2026-12-01', '20:00')), true);
    assert.equal(blockRange('2026-12-01', b, at('2026-12-02', '07:00')), null);
    assert.equal(isStale('2026-12-01', { from: '08:00', to: '09:00' }, at('2026-12-05', '00:00')), false);
    assert.equal(blockMinutes('2026-12-01', b, at('2026-12-01', '19:59')), 719);   // Grenze: knapp unter 12 h zählt
    assert.equal(blockMinutes('2026-12-01', b, at('2026-12-01', '20:00')), 0);     // ab 12 h nicht mehr
  });

  test('Tagessumme und offener Block über Mitternacht', () => {
    const d = withDays({ '2026-12-01': [{ from: '08:00', to: '12:00' }, { from: '23:00', to: null }] });
    assert.equal(dayMinutes(d, '2026-12-01', at('2026-12-02', '01:00')), 240 + 120);
    assert.deepEqual(findOpen(d), { key: '2026-12-01', block: d.days['2026-12-01'][1] });
    assert.equal(dayMinutes(d, '2026-12-09'), 0);
  });
});

describe('Überschneidungen', () => {
  const d = withDays({ '2026-12-01': [{ from: '22:00', to: '02:00' }], '2026-12-02': [{ from: '08:00', to: '12:00' }] });
  const range = (key, from, to) => blockRange(key, { from, to });

  test('erkennt Überschneidung mit dem Vortag über Mitternacht', () => {
    assert.equal(overlaps(d, '2026-12-02', ...range('2026-12-02', '01:00', '03:00')), true);
    assert.equal(overlaps(d, '2026-12-02', ...range('2026-12-02', '02:00', '03:00')), false);  // grenzt nur an
  });

  test('ignoriert den bearbeiteten Block selbst', () => {
    const own = d.days['2026-12-02'][0];
    assert.equal(overlaps(d, '2026-12-02', ...range('2026-12-02', '09:00', '13:00')), true);
    assert.equal(overlaps(d, '2026-12-02', ...range('2026-12-02', '09:00', '13:00'), own), false);
  });

  test('findet Blöcke über ihre Werte', () => {
    assert.equal(findBlock(d, '2026-12-02', { from: '08:00', to: '12:00' }), d.days['2026-12-02'][0]);
    assert.equal(findBlock(d, '2026-12-02', { from: '08:00', to: '13:00' }), null);
    assert.equal(findBlock(d, '2030-01-01', { from: '08:00', to: '12:00' }), null);
  });
});

describe('Änderungserkennung', () => {
  test('stempelt nur geänderte Tage, auch gelöschte', () => {
    const before = withDays({ '2026-12-01': [{ from: '08:00', to: '12:00' }], '2026-12-02': [{ from: '08:00', to: '09:00' }] });
    const data = structuredClone(before);
    data.days['2026-12-01'].push({ from: '13:00', to: '14:00' });
    data.days['2026-12-02'] = [];
    assert.equal(markChanges(data, before, 1000), true);
    assert.deepEqual(data.meta.days, { '2026-12-01': 1000, '2026-12-02': 1000 });
    assert.equal('2026-12-02' in data.days, false);
  });

  test('ohne Änderung kein Zeitstempel', () => {
    const before = withDays({ '2026-12-01': [{ from: '08:00', to: '12:00' }] }, { name: 'A' });
    const data = structuredClone(before);
    assert.equal(markChanges(data, before, 1000), false);
    data.name = 'B';
    assert.equal(markChanges(data, before, 2000), true);
    assert.equal(data.meta.name, 2000);
  });
});

describe('Abgleich (merge)', () => {
  const day = (from, to) => [{ from, to }];

  test('jüngere Änderung gewinnt je Tag', () => {
    const local = withDays({ '2026-12-01': day('08:00', '12:00') }, { meta: { days: { '2026-12-01': 200 } } });
    const remote = withDays({ '2026-12-01': day('09:00', '12:00'), '2026-12-02': day('10:00', '11:00') },
      { meta: { days: { '2026-12-01': 100, '2026-12-02': 300 } } });
    const m = merge(local, remote);
    assert.deepEqual(m.days, { '2026-12-01': day('08:00', '12:00'), '2026-12-02': day('10:00', '11:00') });
    assert.deepEqual(m.meta.days, { '2026-12-01': 200, '2026-12-02': 300 });
  });

  test('gelöschter Tag kommt nicht zurück', () => {
    const local = withDays({}, { meta: { days: { '2026-12-01': 500 } } });
    const remote = withDays({ '2026-12-01': day('08:00', '12:00') }, { meta: { days: { '2026-12-01': 100 } } });
    assert.deepEqual(merge(local, remote).days, {});
    assert.deepEqual(merge(remote, local).days, {});
  });

  test('Altdaten ohne Zeitstempel gehen nicht verloren', () => {
    const local = withDays({ '2026-12-01': day('08:00', '12:00') });
    const remote = withDays({ '2026-12-02': day('08:00', '12:00') });
    assert.deepEqual(Object.keys(merge(local, remote).days).sort(), ['2026-12-01', '2026-12-02']);
  });

  test('Name: jüngerer gewinnt, leerer verdrängt keinen vorhandenen', () => {
    assert.equal(merge(withDays({}, { name: 'Alt', meta: { name: 1 } }), withDays({}, { name: 'Neu', meta: { name: 2 } })).name, 'Neu');
    assert.equal(merge(withDays({}, { name: '' }), withDays({}, { name: 'Anna' })).name, 'Anna');
    assert.equal(merge(withDays({}, { name: 'Anna' }), withDays({}, { name: '' })).name, 'Anna');
  });

  test('ist idempotent und unabhängig von der Reihenfolge der Schlüssel', () => {
    const a = withDays({ '2026-12-02': day('08:00', '09:00'), '2026-12-01': day('08:00', '09:00') }, { meta: { days: { '2026-12-01': 5 } } });
    const m = merge(a, a);
    assert.equal(canonical(m), canonical(a));
    assert.equal(canonical(merge(m, a)), canonical(m));
  });
});

describe('Auswertungen', () => {
  test('Minuten je Uhrzeit, auch über Mitternacht', () => {
    const d = withDays({ '2026-12-01': [{ from: '08:30', to: '10:00' }, { from: '23:30', to: '00:30' }] });
    const h = minutesByHour(d, ['2026-12-01']);
    assert.equal(h[8], 30);
    assert.equal(h[9], 60);
    assert.equal(h[23], 30);
    assert.equal(h[0], 30);
    assert.equal(h.reduce((a, b) => a + b), 150);
  });

  test('Durchschnitt je Wochentag', () => {
    const { averages, counts } = weekdayAverages(new Map([['2026-11-30', 480], ['2026-12-07', 360], ['2026-12-05', 120]]));
    assert.equal(averages[0], 420);      // Montag: (480 + 360) / 2
    assert.equal(counts[0], 2);
    assert.equal(averages[5], 120);      // Samstag
    assert.equal(averages[1], 0);
  });
});
