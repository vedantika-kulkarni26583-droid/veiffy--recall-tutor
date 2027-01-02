import type { ChatSession, ChatTurn, TutorState } from "../types/memory.ts";

export interface VaultPlaintext {
  tutorState: TutorState;
  turns: ChatTurn[];
  tokenBudgetChars: number;
  sessions?: ChatSession[];
}

export interface EncryptedVaultEnvelope {
  version: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export const VAULT_STORAGE_KEY = "recall_tutor_vault_v1";
export const PBKDF2_ITERATIONS = 210_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.crypto !== "undefined" &&
    typeof window.crypto.subtle !== "undefined"
  );
}

function decodeBase64(value: string): Uint8Array | null {
  try {
    // Reject non-canonical base64 instead of letting atob accept malformed input.
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
      return null;
    }
    return new Uint8Array(atob(value).split("").map((char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

function isBase64OfLength(value: string, expectedBytes: number): boolean {
  return decodeBase64(value)?.length === expectedBytes;
}

function isValidCiphertext(value: string): boolean {
  const decoded = decodeBase64(value);
  // AES-GCM appends a 128-bit authentication tag.
  return decoded !== null && decoded.length >= 16;
}

export function isEncryptedVaultEnvelope(
  value: unknown,
): value is EncryptedVaultEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.version === 1 &&
    obj.kdf === "PBKDF2-SHA256" &&
    typeof obj.iterations === "number" &&
    Number.isSafeInteger(obj.iterations) &&
    obj.iterations >= 100_000 &&
    obj.iterations <= 2_000_000 &&
    typeof obj.salt === "string" &&
    isBase64OfLength(obj.salt, 16) &&
    typeof obj.iv === "string" &&
    isBase64OfLength(obj.iv, 12) &&
    typeof obj.ciphertext === "string" &&
    isValidCiphertext(obj.ciphertext)
  );
}

export function loadVaultEnvelope(): EncryptedVaultEnvelope | null {
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isEncryptedVaultEnvelope(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function deriveVaultKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256,
    },
    false, // Non-extractable key kept only in JS memory
    ["encrypt", "decrypt"],
  );
}

export async function encryptWithVaultKey(
  key: CryptoKey,
  saltB64: string,
  iterations: number,
  data: VaultPlaintext,
): Promise<EncryptedVaultEnvelope> {
  const encoder = new TextEncoder();
  const iv = new Uint8Array(new ArrayBuffer(12));
  window.crypto.getRandomValues(iv);

  const plaintextBytes = encoder.encode(JSON.stringify(data));
  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintextBytes,
  );

  return {
    version: 1,
    kdf: "PBKDF2-SHA256",
    iterations,
    salt: saltB64,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };
}

export async function createVaultKeyAndEnvelope(
  passphrase: string,
  data: VaultPlaintext,
): Promise<{
  key: CryptoKey;
  saltB64: string;
  iterations: number;
  envelope: EncryptedVaultEnvelope;
}> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  window.crypto.getRandomValues(salt);
  const saltB64 = bytesToBase64(salt);
  const iterations = PBKDF2_ITERATIONS;

  const key = await deriveVaultKey(passphrase, salt, iterations);
  const envelope = await encryptWithVaultKey(key, saltB64, iterations, data);

  return { key, saltB64, iterations, envelope };
}

export async function decryptVaultEnvelope(
  envelope: EncryptedVaultEnvelope,
  passphrase: string,
): Promise<{ key: CryptoKey; data: VaultPlaintext }> {
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const key = await deriveVaultKey(passphrase, salt, envelope.iterations);

  const plaintextBuffer = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );

  const decoder = new TextDecoder();
  const parsed = JSON.parse(decoder.decode(plaintextBuffer)) as VaultPlaintext;
  return { key, data: parsed };
}
