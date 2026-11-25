import "reflect-metadata";
import "reflect-metadata";
import { describe, it, expect } from "vitest";
import {
  computePublicKeyFingerprint,
  formatFingerprint,
  spkiToPem,
  testDeviceBoundKeyNonExtractable,
} from "../../src/core/crypto/key-service";
import {
  exportPortableKeyBackup,
  importPortableKeyBackup,
} from "../../src/core/crypto/key-backup";
import * as x509 from "@peculiar/x509";

describe("Key Service & Cryptographic Identity Tests", () => {
  it("formats fingerprint into colon-separated hex format", () => {
    const raw = new Uint8Array([0x12, 0x34, 0xab, 0xcd, 0xef]);
    const formatted = formatFingerprint(raw.buffer);
    expect(formatted).toBe("12:34:AB:CD:EF");
  });

  it("exports public key to valid PEM block", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
    const pem = spkiToPem(spki);
    expect(pem).toContain("-----BEGIN PUBLIC KEY-----");
    expect(pem).toContain("-----END PUBLIC KEY-----");
  });

  it("computes reproducible public key fingerprint", async () => {
    const data = new TextEncoder().encode("Test-SPKI-Bytes");
    const fp1 = await computePublicKeyFingerprint(data.buffer);
    const fp2 = await computePublicKeyFingerprint(data.buffer);
    expect(fp1).toBe(fp2);
    expect(fp1.split(":").length).toBe(32); // 32 bytes for SHA-256
  });

  it("enforces non-extractable private key rejection", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // non-extractable!
      ["sign", "verify"]
    );
    expect(keyPair.privateKey.extractable).toBe(false);
    const rejected = await testDeviceBoundKeyNonExtractable(keyPair.privateKey);
    expect(rejected).toBe(true);

    // Also assert exportPortableKeyBackup throws on non-extractable key
    await expect(
      exportPortableKeyBackup(
        keyPair.privateKey,
        { name: "DeviceKey", fingerprint: "AA:BB" },
        "SecurePassword123!"
      )
    ).rejects.toThrow("Cannot export device-bound identity");
  });

  it("exports and imports portable key backup with Argon2id and AES-GCM", async () => {
    // Generate exportable portable key
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true, // exportable
      ["sign", "verify"]
    );

    const backupBytes = await exportPortableKeyBackup(
      keyPair.privateKey,
      { name: "Portable Identity", fingerprint: "11:22:33:44" },
      "StrongPassphrase2026!"
    );
    expect(backupBytes.length).toBeGreaterThan(64);

    // Import with correct passphrase
    const restored = await importPortableKeyBackup(backupBytes, "StrongPassphrase2026!");
    expect(restored.header.identityName).toBe("Portable Identity");
    expect(restored.privateKey).toBeDefined();

    // Sign message with restored key and verify with original public key
    const testMsg = new TextEncoder().encode("Test Portable Signing");
    const sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      restored.privateKey,
      testMsg
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      keyPair.publicKey,
      sig,
      testMsg
    );
    expect(valid).toBe(true);

    // Reject incorrect passphrase
    await expect(
      importPortableKeyBackup(backupBytes, "WrongPassphrase!")
    ).rejects.toThrow("Decryption failed");
  });

  it("generates valid X.509 self-signed certificate with non-extractable key", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "010203",
      name: "CN=Alice Test (SecureDocs)",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 86400000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });
    expect(cert.subject).toBe("CN=Alice Test (SecureDocs)");
    expect(cert.signatureAlgorithm.name).toBe("ECDSA");
    expect(cert.rawData.byteLength).toBeGreaterThan(0);
  });
});
