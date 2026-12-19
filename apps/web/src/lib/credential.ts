/**
 * Encrypted credential handling.
 *
 * SECURITY MODEL:
 * - Plaintext credentials live ONLY in component memory while in use.
 * - The only persisted form is the AES-GCM encrypted blob the user imports
 *   or exports as a file. We never write plaintext to localStorage.
 * - On explicit user opt-in we keep the ENCRYPTED blob in sessionStorage
 *   (survives navigation within the tab, cleared when the tab closes) so a
 *   page refresh doesn't force re-import. Session storage still holds the
 *   encryption password never — it must be re-entered per session.
 */
import { stringToBytes, bytesToString } from "viem";

const SS_KEY = "veillaunch:enc-credential";

export interface Credential {
  scheme: "veillaunch-credential";
  version: 1;
  /** Poseidon2 commitment of the participant secret — matches on-chain leaf. */
  commitment: `0x${string}`;
  /** Participant secret field element (hex-encoded). */
  secret: `0x${string}`;
  /** Merkle proof of the commitment inside the campaign whitelist tree. */
  merkleProof: `0x${string}`[];
  campaignId: string;
  issuedAt: number;
}

function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  return subtle
    .importKey("raw", stringToBytes(password) as unknown as BufferSource, "PBKDF2", false, [
      "deriveKey",
    ])
    .then((base) =>
      subtle.deriveKey(
        { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: 310_000, hash: "SHA-256" },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      )
    );
}

export async function encryptCredential(
  cred: Credential,
  password: string
): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as BufferSource },
    key,
    stringToBytes(JSON.stringify(cred)) as unknown as BufferSource
  );
  return JSON.stringify({
    scheme: "veillaunch-encrypted-credential",
    version: 1,
    kdf: "PBKDF2-SHA256-310000",
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(new Uint8Array(ciphertext)),
  });
}

export async function decryptCredential(
  blob: string,
  password: string
): Promise<Credential> {
  const parsed = JSON.parse(blob);
  if (parsed?.scheme !== "veillaunch-encrypted-credential") {
    throw new Error("Not a VeilLaunch encrypted credential file");
  }
  const salt = fromB64(parsed.salt);
  const iv = fromB64(parsed.iv);
  const key = await deriveKey(password, salt);
  let plain: ArrayBuffer;
  try {
    plain = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource },
      key,
      fromB64(parsed.ciphertext) as unknown as BufferSource
    );
  } catch {
    throw new Error("Decryption failed — wrong password or corrupted file");
  }
  const cred = JSON.parse(bytesToString(new Uint8Array(plain))) as Credential;
  if (cred?.scheme !== "veillaunch-credential") {
    throw new Error("Decrypted payload is not a VeilLaunch credential");
  }
  return cred;
}

export function readCredentialFile(file: File): Promise<string> {
  return file.text();
}

export function downloadCredentialFile(cred: Credential, password: string, filename?: string) {
  encryptCredential(cred, password).then((blob) => {
    const url = URL.createObjectURL(new Blob([blob], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename ?? `veillaunch-credential-${cred.campaignId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

/** Opt-in session persistence of the ENCRYPTED blob only. */
export function storeSessionBlob(blob: string) {
  try {
    sessionStorage.setItem(SS_KEY, blob);
  } catch {
    /* storage unavailable — non-fatal */
  }
}

export function loadSessionBlob(): string | null {
  try {
    return sessionStorage.getItem(SS_KEY);
  } catch {
    return null;
  }
}

export function clearSessionBlob() {
  try {
    sessionStorage.removeItem(SS_KEY);
  } catch {
    /* ignore */
  }
}

function toB64(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
