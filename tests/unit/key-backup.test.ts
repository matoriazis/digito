import { describe, it, expect } from "vitest";
import {
  exportPortableKeyBackup,
  importPortableKeyBackup,
} from "../../src/core/crypto/key-backup";

describe("Key Backup & Recovery (Argon2id + AES-256-GCM)", () => {
  it("exports and imports an exportable private key with correct password", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true, // exportable
      ["sign", "verify"]
    );

    const metadata = {
      name: "Alice Portable",
      fingerprint: "AA:BB:CC:DD:EE",
    };

    const backupBytes = await exportPortableKeyBackup(
      keyPair.privateKey,
      metadata,
      "StrongPassphrase123!"
    );

    expect(backupBytes.byteLength).toBeGreaterThan(50);
    // Magic bytes SKEY
    expect(backupBytes[0]).toBe(0x53);
    expect(backupBytes[1]).toBe(0x4b);

    // Restore
    const restored = await importPortableKeyBackup(backupBytes, "StrongPassphrase123!");
    expect(restored.header.identityName).toBe("Alice Portable");
    expect(restored.header.fingerprint).toBe("AA:BB:CC:DD:EE");

    // Test signing with restored key
    const message = new TextEncoder().encode("Test-Message");
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      restored.privateKey,
      message
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      keyPair.publicKey,
      signature,
      message
    );
    expect(valid).toBe(true);
  });

  it("refuses to export device-bound (non-extractable) private key", async () => {
    const deviceBoundKeyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // non-extractable
      ["sign", "verify"]
    );

    await expect(
      exportPortableKeyBackup(
        deviceBoundKeyPair.privateKey,
        { name: "Device Bound", fingerprint: "00:11" },
        "Password123!"
      )
    ).rejects.toThrow("Cannot export device-bound identity: private key is non-extractable.");
  });

  it("rejects restoration when wrong password is provided", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );

    const backupBytes = await exportPortableKeyBackup(
      keyPair.privateKey,
      { name: "Bob", fingerprint: "11:22" },
      "CorrectPassword!"
    );

    await expect(importPortableKeyBackup(backupBytes, "WrongPassword!")).rejects.toThrow(
      "Decryption failed: incorrect password or tampered backup file."
    );
  });

  it("rejects restoration when ciphertext is tampered with", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );

    const backupBytes = await exportPortableKeyBackup(
      keyPair.privateKey,
      { name: "Charlie", fingerprint: "33:44" },
      "Password123!"
    );

    // Flip 1 byte in ciphertext tail
    backupBytes[backupBytes.length - 1] ^= 0x01;

    await expect(importPortableKeyBackup(backupBytes, "Password123!")).rejects.toThrow(
      "Decryption failed: incorrect password or tampered backup file."
    );
  });

  it("reconstructs matching publicKey, SPKI, and preserves embedded certificateDer", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const originalSpki = new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey));
    const dummyCertDer = new Uint8Array([0x30, 0x82, 0x01, 0x0a, 0xaa, 0xbb, 0xcc]).buffer;

    const backupBytes = await exportPortableKeyBackup(
      keyPair.privateKey,
      {
        name: "Diana Backup",
        fingerprint: "55:66:77",
        certificateDer: dummyCertDer,
      },
      "SafeBackupPass99!"
    );

    const restored = await importPortableKeyBackup(backupBytes, "SafeBackupPass99!");
    expect(new Uint8Array(restored.publicKeySpki)).toEqual(originalSpki);
    expect(restored.certificateDer).toBeDefined();
    expect(new Uint8Array(restored.certificateDer!)).toEqual(new Uint8Array(dummyCertDer));

    // Verify signature using reconstructed publicKey
    const payload = new TextEncoder().encode("PDF-ByteRange-Digest");
    const sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      restored.privateKey,
      payload
    );
    const verified = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      restored.publicKey,
      sig,
      payload
    );
    expect(verified).toBe(true);
  });
});
