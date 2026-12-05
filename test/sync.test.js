import { test, describe, mock } from 'node:test';
import assert from 'node:assert/strict';
import { b64 } from '../js/crypto.js';
import { canonical, markChanges, sanitize } from '../js/model.js';
import { createSync, SYNC_PATH } from '../js/sync.js';

// Nachgebaute GitHub-Contents-API für eine Datei, mit sha-Prüfung wie das Original.
function fakeGitHub({ token = 'tok', failNextPut = 0 } = {}) {
  const repo = { file: null, version: 0, puts: 0, log: [] };
  const json = (status, body, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
  repo.fetch = async (url, { method, headers, body }) => {
    repo.log.push(method);
    if (repo.offline) throw new TypeError('Failed to fetch');
    if (headers.Authorization !== `Bearer ${token}`) return json(401, { message: 'Bad credentials' });
    if (!new URL(url).pathname.endsWith(`/contents/${SYNC_PATH}`)) return json(404, {});
    if (method === 'GET') return repo.file ? json(200, { sha: `sha${repo.version}`, content: repo.file }) : json(404, {});
    const { content, sha } = JSON.parse(body);
    if (failNextPut > 0) { failNextPut--; repo.version++; return json(409, { message: 'conflict' }); }
    if (repo.file && sha !== `sha${repo.version}`) return json(409, { message: 'sha mismatch' });
    if (!repo.file && sha) return json(422, {});
    repo.file = content;
    repo.version++;
    repo.puts++;
    return json(200, { content: { sha: `sha${repo.version}` } });
  };
  return repo;
}

// Ein „Gerät“: eigener Speicher, eigener Schlüsselspeicher, eigener Datenstand.
function device(github, initial = {}) {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  let savedKey = null;
  const dev = { data: sanitize(initial), statuses: [] };
  dev.sync = createSync({
    fetch: github.fetch, storage,
    keyStore: { get: async () => savedKey, set: async k => { savedKey = k; }, clear: async () => { savedKey = null; } },
    getData: () => dev.data,
    applyRemote: next => { dev.data = next; },
    onStatus: (text, state) => dev.statuses.push({ text, ...state }),
  });
  dev.last = () => dev.statuses.at(-1);
  dev.edit = fn => { const before = structuredClone(dev.data); fn(dev.data); markChanges(dev.data, before); };
  dev.restart = () => device.reopen(dev, github, storage, () => savedKey);
  return dev;
}
device.reopen = (dev, github, storage, getKey) => {
  const fresh = { data: dev.data, statuses: [] };
  fresh.sync = createSync({
    fetch: github.fetch, storage, keyStore: { get: async () => getKey(), set: async () => {}, clear: async () => {} },
    getData: () => fresh.data, applyRemote: next => { fresh.data = next; },
    onStatus: (text, state) => fresh.statuses.push({ text, ...state }),
  });
  fresh.last = () => fresh.statuses.at(-1);
  return fresh;
};

const PW = 'korrektes-pferd';
const day = (from, to) => [{ from, to }];

describe('Synchronisierung', { timeout: 60_000 }, () => {
  test('erstes Gerät legt die Datei verschlüsselt an', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { name: 'Anna', days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);

    assert.equal(laptop.last().connected, true);
    assert.match(laptop.last().text, /^Synchronisiert/);
    const envelope = JSON.parse(new TextDecoder().decode(b64.decode(gh.file)));
    assert.equal(envelope.v, 1);
    assert.doesNotMatch(JSON.stringify(envelope), /Anna|08:00/);
  });

  test('zweites Gerät erhält die Daten und führt eigene zusammen', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);
    const phone = device(gh, { days: { '2026-12-02': day('09:00', '10:00') } });
    await phone.sync.connect('me/NinjaTimetable', 'tok', PW);
    await laptop.sync.run();

    assert.deepEqual(Object.keys(phone.data.days).sort(), ['2026-12-01', '2026-12-02']);
    assert.equal(canonical(laptop.data), canonical(phone.data));
  });

  test('Änderungen und Löschungen kommen auf dem anderen Gerät an', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00'), '2026-12-02': day('08:00', '09:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);
    const phone = device(gh);
    await phone.sync.connect('me/NinjaTimetable', 'tok', PW);

    await new Promise(r => setTimeout(r, 5));          // spätere Zeitstempel als beim Anlegen
    phone.edit(d => { d.days['2026-12-01'][0].to = '13:00'; d.days['2026-12-02'] = []; });
    await phone.sync.run();
    await laptop.sync.run();

    assert.deepEqual(laptop.data.days, { '2026-12-01': day('08:00', '13:00') });
  });

  test('ohne Änderung wird nichts hochgeladen', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);
    const puts = gh.puts;
    await laptop.sync.run();
    assert.equal(gh.puts, puts);
  });

  test('Konflikt beim Hochladen wird durch erneutes Holen gelöst', async () => {
    const gh = fakeGitHub({ failNextPut: 1 });
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);
    assert.match(laptop.last().text, /^Synchronisiert/);
    assert.equal(gh.puts, 1);
  });

  test('dauerhafte Konflikte melden einen Fehler statt Erfolg', async () => {
    const gh = fakeGitHub({ failNextPut: 99 });
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/NinjaTimetable', 'tok', PW);
    assert.equal(laptop.last().error, true);
    assert.match(laptop.last().text, /ändert sich laufend/);
  });

  test('falsches Passwort, falscher Token, ungültige Eingaben', async () => {
    const gh = fakeGitHub();
    await device(gh, { days: { '2026-12-01': day('08:00', '12:00') } }).sync.connect('me/r', 'tok', PW);
    const other = device(gh);
    await assert.rejects(other.sync.connect('me/r', 'tok', 'falsches-passwort'), /Passwort falsch/);
    await assert.rejects(other.sync.connect('me/r', 'falsch', PW), /Token ungültig/);
    await assert.rejects(other.sync.connect('kein repo', 'tok', PW), /besitzer\/name/);
    await assert.rejects(other.sync.connect('me/r', 'tok', 'kurz'), /8 Zeichen/);
    assert.equal(other.sync.connected, false);

    // Ein verbundenes Gerät bleibt nach einem fehlgeschlagenen Neuverbinden mit der alten Konfiguration verbunden
    const ok = device(gh);
    await ok.sync.connect('me/r', 'tok', PW);
    await assert.rejects(ok.sync.connect('me/anderes', 'tok', 'falsches-passwort'));
    assert.equal(ok.sync.connected, true);
    assert.equal(ok.sync.repo, 'me/r');
  });

  test('offline: Fehlermeldung, danach Erholung', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/r', 'tok', PW);
    gh.offline = true;
    laptop.edit(d => { d.days['2026-12-03'] = day('08:00', '09:00'); });
    await laptop.sync.run();
    assert.equal(laptop.last().error, true);
    assert.match(laptop.last().text, /Offline/);
    gh.offline = false;
    await laptop.sync.run();
    assert.match(laptop.last().text, /^Synchronisiert/);
  });

  test('nach Neustart verbunden, nach Trennen nicht mehr', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/r', 'tok', PW);
    const reopened = laptop.restart();
    await reopened.sync.init();
    assert.equal(reopened.sync.connected, true);
    await laptop.sync.disconnect();
    assert.equal(laptop.sync.connected, false);
    assert.equal(laptop.sync.repo, '');
  });

  test('beschädigte Datei auf GitHub wird gemeldet', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/r', 'tok', PW);
    gh.file = b64.encode(new TextEncoder().encode('kein json'));
    await laptop.sync.run();
    assert.equal(laptop.last().error, true);
    assert.match(laptop.last().text, /beschädigt/);
  });

  test('Rate-Limit wird als solches gemeldet', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/r', 'tok', PW);
    const real = gh.fetch;
    gh.fetch = async () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    const limited = device(gh);
    await assert.rejects(limited.sync.connect('me/r', 'tok', PW), /Zu viele Anfragen/);
    gh.fetch = async () => new Response('{}', { status: 403 });
    await assert.rejects(device(gh).sync.connect('me/r', 'tok', PW), /Schreibrechte/);
    gh.fetch = real;
  });

  test('Änderungen werden gesammelt und verzögert hochgeladen', async () => {
    const gh = fakeGitHub();
    const laptop = device(gh, { days: { '2026-12-01': day('08:00', '12:00') } });
    await laptop.sync.connect('me/r', 'tok', PW);
    const puts = gh.puts;
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      laptop.edit(d => { d.days['2026-12-02'] = day('08:00', '09:00'); });
      laptop.sync.schedule();
      laptop.sync.schedule();                        // zweimal ändern → ein Upload
      assert.match(laptop.last().text, /wird hochgeladen/);
      mock.timers.tick(3000);
    } finally {
      mock.timers.reset();
    }
    await new Promise(r => setTimeout(r, 300));
    assert.equal(gh.puts, puts + 1);
  });
});
