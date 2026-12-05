// Ende-zu-Ende-Verschlüsselung für die Synchronisierung: PBKDF2-SHA-256 → AES-256-GCM (WebCrypto).

export const PBKDF2_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;          // ältere/fremde Dateien mit schwächeren Parametern ablehnen

export const b64 = {
  encode(bytes) {
    const arr = new Uint8Array(bytes);
    let s = '';
    for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
    return btoa(s);
  },
  decode: str => Uint8Array.from(atob(String(str).replace(/\s/g, '')), c => c.charCodeAt(0)),
};

export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));

export async function deriveKey(password, salt, iterations = PBKDF2_ITERATIONS) {
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS) throw new Error('Unsichere Schlüsselparameter');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Verpackung: { v, kdf: { name, hash, iterations, salt }, iv, ct } – alles Base64, kein Klartext.
export async function encrypt(key, salt, iterations, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64.encode(salt) }, iv: b64.encode(iv), ct: b64.encode(ct) };
}

// Wirft bei falschem Schlüssel oder manipulierten Daten (GCM prüft die Integrität).
export async function decrypt(key, envelope) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.decode(envelope.iv) }, key, b64.decode(envelope.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
