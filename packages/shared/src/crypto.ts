/**
 * AES-256-GCM encryption helpers so credentials (secrets!) are never stored
 * plaintext. Key is derived from a password with scrypt; format:
 *   base64( magic "VEILv1" | salt(16) | iv(12) | ciphertext+tag )
 * Node webcrypto is used (available globally in Node 22 and browsers).
 */
const MAGIC = new TextEncoder().encode('VEILv1');

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 210_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptCredential(json: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      new TextEncoder().encode(json),
    ),
  );
  const out = new Uint8Array(MAGIC.length + salt.length + iv.length + ct.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + salt.length);
  out.set(ct, MAGIC.length + salt.length + iv.length);
  return Buffer.from(out).toString('base64');
}

export async function decryptCredential(blob: string, password: string): Promise<string> {
  const buf = new Uint8Array(Buffer.from(blob, 'base64'));
  if (!MAGIC.every((b, i) => buf[i] === b)) throw new Error('not a VEILv1 encrypted blob');
  const salt = buf.slice(MAGIC.length, MAGIC.length + 16);
  const iv = buf.slice(MAGIC.length + 16, MAGIC.length + 28);
  const ct = buf.slice(MAGIC.length + 28);
  const key = await deriveKey(password, salt);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource,
  );
  return new TextDecoder().decode(pt);
}
