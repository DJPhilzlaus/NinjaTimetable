import { test } from 'node:test';
import assert from 'node:assert/strict';
import { b64, decrypt, deriveKey, encrypt, newSalt, PBKDF2_ITERATIONS } from '../js/crypto.js';

test('verschlüsseln und entschlüsseln', async () => {
  const salt = newSalt();
  const key = await deriveKey('geheimes-passwort', salt);
  const payload = { name: 'Anna', days: { '2026-12-01': [{ from: '08:00', to: '12:00' }] } };
  const envelope = await encrypt(key, salt, PBKDF2_ITERATIONS, payload);

  assert.deepEqual(await decrypt(key, envelope), payload);
  assert.equal(envelope.kdf.iterations, PBKDF2_ITERATIONS);
  assert.doesNotMatch(JSON.stringify(envelope), /Anna|08:00/);                // kein Klartext
  const again = await encrypt(key, salt, PBKDF2_ITERATIONS, payload);
  assert.notEqual(again.iv, envelope.iv);                                     // frischer IV je Speichern
});

test('falsches Passwort und manipulierte Daten werden abgewiesen', async () => {
  const salt = newSalt();
  const envelope = await encrypt(await deriveKey('richtig-1234', salt), salt, PBKDF2_ITERATIONS, { a: 1 });
  await assert.rejects(decrypt(await deriveKey('falsch-1234', salt), envelope));

  const ct = b64.decode(envelope.ct);
  ct[0] ^= 1;
  await assert.rejects(decrypt(await deriveKey('richtig-1234', salt), { ...envelope, ct: b64.encode(ct) }));
});

test('schwache Schlüsselparameter werden abgelehnt', async () => {
  await assert.rejects(deriveKey('x', newSalt(), 1000));
  await assert.rejects(deriveKey('x', newSalt(), null));
});

test('Base64 auch für große Daten', () => {
  const big = new Uint8Array(200_000).map((_, i) => i % 256);
  assert.deepEqual(b64.decode(b64.encode(big)), big);
});
