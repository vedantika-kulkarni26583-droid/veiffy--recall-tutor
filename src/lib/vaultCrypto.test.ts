import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  createVaultKeyAndEnvelope,
  decryptVaultEnvelope,
  isEncryptedVaultEnvelope,
  type VaultPlaintext,
} from "./vaultCrypto.ts";

const originalWindow = globalThis.window;

before(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { crypto: webcrypto },
  });
});

after(() => {
  if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
  else Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
});

const sample: VaultPlaintext = {
  tutorState: {
    schema_version: "1.0",
    user_id: "test_student",
    source_model: "test",
    exported_at: "2026-01-01T00:00:00.000Z",
    memories: [],
    audit_log: [],
  },
  turns: [],
  tokenBudgetChars: 600,
  sessions: [],
};

describe("encrypted vault", () => {
  it("encrypts and decrypts a vault without changing its data", async () => {
    const created = await createVaultKeyAndEnvelope("correct horse battery staple", sample);
    assert.equal(isEncryptedVaultEnvelope(created.envelope), true);
    const restored = await decryptVaultEnvelope(created.envelope, "correct horse battery staple");
    assert.deepEqual(restored.data, sample);
  });

  it("rejects an incorrect passphrase", async () => {
    const created = await createVaultKeyAndEnvelope("right-passphrase", sample);
    await assert.rejects(() => decryptVaultEnvelope(created.envelope, "wrong-passphrase"));
  });

  it("rejects malformed envelope fields and unreasonable KDF work factors", () => {
    const valid = {
      version: 1,
      kdf: "PBKDF2-SHA256",
      iterations: 210_000,
      salt: "AAAAAAAAAAAAAAAAAAAAAA==",
      iv: "AAAAAAAAAAAAAAAA",
      ciphertext: "AAAAAAAAAAAAAAAAAAAAAA==",
    };
    assert.equal(isEncryptedVaultEnvelope(valid), true);
    assert.equal(isEncryptedVaultEnvelope({ ...valid, iterations: 1 }), false);
    assert.equal(isEncryptedVaultEnvelope({ ...valid, iterations: 9_999_999_999 }), false);
    assert.equal(isEncryptedVaultEnvelope({ ...valid, iv: "bad" }), false);
    assert.equal(isEncryptedVaultEnvelope({ ...valid, salt: "bad" }), false);
    assert.equal(isEncryptedVaultEnvelope({ ...valid, ciphertext: "bad" }), false);
  });
});
