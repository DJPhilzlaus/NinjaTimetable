// GitHub-Synchronisierung: data/zeiten.json im angegebenen Repo, Ende-zu-Ende verschlüsselt.
// Der Schlüssel wird aus dem Passwort abgeleitet und nicht exportierbar gespeichert;
// Passwort und Klartext verlassen das Gerät nie. Ohne DOM – alle Abhängigkeiten werden übergeben.

import { b64, decrypt, deriveKey, encrypt, newSalt, PBKDF2_ITERATIONS } from './crypto.js';
import { canonical, merge, sanitize } from './model.js';

export const SYNC_PATH = 'data/zeiten.json';
export const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
const DELAY_MS = 3000;
const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

export class SyncError extends Error {}

/**
 * @param {object} deps
 * @param {Function} deps.fetch           fetch-kompatibel
 * @param {Storage}  deps.storage         für { repo, token, salt, iterations }
 * @param {object}   deps.keyStore        { get, set, clear } für den CryptoKey
 * @param {Function} deps.getData         aktueller lokaler Stand
 * @param {Function} deps.applyRemote     übernimmt einen zusammengeführten Stand lokal
 * @param {Function} deps.onStatus        (text, { error, connected }) für die Anzeige
 */
export function createSync({ fetch, storage, keyStore, getData, applyRemote, onStatus, configKey = 'ninjatimetable.sync' }) {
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
export function createKeyStore(idb = globalThis.indexedDB) {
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
