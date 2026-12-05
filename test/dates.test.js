import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dateOf, fmtDuration, isoWeek, isoYear, keyOf, monday, weekKeys, weekLabel } from '../js/dates.js';

test('ISO-Kalenderwochen an Jahresgrenzen', () => {
  const cases = [
    ['2026-12-31', 53, 2026], ['2027-01-01', 53, 2026], ['2027-01-03', 53, 2026], ['2027-01-04', 1, 2027],
    ['2025-12-29', 1, 2026], ['2024-12-30', 1, 2025], ['2020-12-31', 53, 2020], ['2021-01-04', 1, 2021],
    ['2026-03-30', 14, 2026],                                   // Woche direkt nach der Zeitumstellung
  ];
  for (const [key, week, year] of cases) {
    assert.equal(isoWeek(dateOf(key)), week, `${key} KW`);
    assert.equal(isoYear(dateOf(key)), year, `${key} Jahr`);
  }
  assert.equal(weekLabel(dateOf('2027-01-01')), 'KW 53/2026');
});

test('Dauer wird erst gerundet, dann zerlegt (kein „1:60 h“)', () => {
  assert.equal(fmtDuration(119.7), '02:00 h');
  assert.equal(fmtDuration(59.4), '00:59 h');
  assert.equal(fmtDuration(0), '00:00 h');
  assert.equal(fmtDuration(605), '10:05 h');
});

test('Datum aus Schlüssel ist lokal, nicht UTC', () => {
  const d = dateOf('2026-03-29', '01:30');
  assert.equal(d.getDate(), 29);
  assert.equal(d.getHours(), 1);
  assert.equal(keyOf(d), '2026-03-29');
  assert.equal(keyOf(dateOf('2026-12-31', '00:00', 1)), '2027-01-01');
});

test('Wochenstart Montag und Wochentage', () => {
  assert.equal(keyOf(monday(dateOf('2026-12-06'))), '2026-11-30');   // Sonntag → Montag davor
  assert.equal(keyOf(monday(dateOf('2026-11-30'))), '2026-11-30');
  assert.deepEqual(weekKeys(dateOf('2026-11-30')), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(keyOf(addDays(dateOf('2026-03-28'), 1)), '2026-03-29');  // über die Zeitumstellung
});
