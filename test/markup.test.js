// Statische Integrationstests: HTML, CSS, Skripte und Service Worker passen zueinander.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('index.html');
const app = read('js/app.js');
const css = read('style.css');
const sw = read('sw.js');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));

test('jede vom Skript angesprochene ID existiert im HTML', () => {
  const used = [...app.matchAll(/\$\('#([\w-]+)'\)/g)].map(m => m[1]);
  assert.ok(used.length > 20);
  for (const id of used) assert.ok(ids.has(id), `#${id} fehlt in index.html`);
});

test('IDs sind eindeutig', () => {
  const all = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(all.length, new Set(all).size);
});

test('Formularfelder, die das Skript nutzt, existieren', () => {
  const fields = { 'add-form': ['from', 'to'], 'block-form': ['from', 'to'], 'sync-form': ['repo', 'token', 'password'],
    'export-form': ['month', 'fromWeek', 'toWeek', 'employee'] };
  for (const [form, names] of Object.entries(fields)) {
    const block = html.slice(html.indexOf(`id="${form}"`), html.indexOf('</form>', html.indexOf(`id="${form}"`)));
    for (const name of names) assert.match(block, new RegExp(`name="${name}"`), `${form}.${name}`);
  }
});

test('CSP-tauglich: keine Inline-Skripte, -Styles oder -Handler', () => {
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'Inline-Skript');
  assert.doesNotMatch(html, /\sstyle="/, 'Inline-Style');
  assert.doesNotMatch(html, /\son\w+="/, 'Inline-Handler');
  assert.doesNotMatch(app, /style="/, 'Inline-Style in erzeugtem HTML');
});

test('jede CSS-Klasse wird verwendet', () => {
  const classes = new Set([...css.matchAll(/\.([a-z][\w-]*)/g)].map(m => m[1]));
  for (const c of classes) assert.ok(html.includes(c) || app.includes(c), `.${c} wird nirgends benutzt`);
});

test('Service Worker cached nur vorhandene Dateien und alle Module', () => {
  const assets = JSON.parse(sw.match(/const ASSETS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  for (const a of assets.filter(a => a !== './')) assert.ok(existsSync(new URL(`../${a}`, import.meta.url)), a);
  for (const m of ['js/boot.js', 'js/app.bundle.js']) assert.ok(assets.includes(m), m);
});

test('privat: nicht indexierbar, kein Referrer', () => {
  assert.match(html, /name="robots" content="noindex/);
  assert.match(html, /name="referrer" content="no-referrer"/);
});

test('js/app.bundle.js ist aktuell (sonst: node tools/build.mjs)', async () => {
  const { bundle } = await import('../tools/build.mjs');
  const lf = s => s.replace(/\r\n/g, '\n');      // Git unter Windows checkt evtl. mit CRLF aus
  assert.equal(lf(read('js/app.bundle.js')), lf(bundle()), 'Bundle veraltet – „node tools/build.mjs“ ausführen');
  assert.match(html, /<script src="js\/app\.bundle\.js"><\/script>/);
  assert.doesNotMatch(html, /type="module"/, 'Module funktionieren nicht per Doppelklick (file://)');
});
