import { describe, it, expect } from "vitest";
import * as x509 from "@peculiar/x509";
import {
  signImageDocument,
  verifySignedImage,
  verifyImageSecurePassword,
} from "../../src/core/crypto/image-signing";

// Minimal valid 1x1 PNG
const SAMPLE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

async function createTestKeyAndCert() {
  const keys = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: "02",
    name: "CN=Azis Matori (Digito Self-Managed)",
    notBefore: new Date(Date.now() - 60_000),
    notAfter: new Date(Date.now() + 365 * 24 * 3600 * 1000),
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
    keys,
  });
  return { privateKey: keys.privateKey, certificateDer: cert.rawData };
}

describe("Digito Signed Image Engine (ECDSA + Secure-Text Password)", () => {
  it("signs a PNG image with metadata and secure-text password, verifies from Digito, and unlocks with password", async () => {
    const { privateKey, certificateDer } = await createTestKeyAndCert();

    const signRes = await signImageDocument(SAMPLE_PNG, {
      signerName: "Azis Matori",
      privateKey,
      certificateDer,
      reason: "KTP Verification",
      textMetadata: "For Bank ABC onboarding only",
      secureText: "Secret Verification Code: DIGITO-9988",
      secureTextPassword: "MySecretTextPassword!",
    });

    expect(signRes.hasSecurePassword).toBe(true);
    expect(signRes.signedBytes.length).toBeGreaterThan(SAMPLE_PNG.length);

    // 1. Public verification
    const verifyRes = await verifySignedImage(signRes.signedBytes);
    expect(verifyRes.isFromDigito).toBe(true);
    expect(verifyRes.imageIntegrity).toBe("valid");
    expect(verifyRes.signatureValid).toBe(true);
    expect(verifyRes.signerName).toBe("Azis Matori");
    expect(verifyRes.reason).toBe("KTP Verification");
    expect(verifyRes.textMetadata).toBe("For Bank ABC onboarding only");
    expect(verifyRes.hasSecurePassword).toBe(true);

    // 2. Verify certificate + unlock hidden text with correct password
    const unlockOk = await verifyImageSecurePassword(signRes.signedBytes, "MySecretTextPassword!");
    expect(unlockOk.verified).toBe(true);
    expect(unlockOk.certificateMatched).toBe(true);
    expect(unlockOk.secureText).toBe("Secret Verification Code: DIGITO-9988");

    // 3. Reject wrong password
    const unlockWrong = await verifyImageSecurePassword(signRes.signedBytes, "WrongPassword123");
    expect(unlockWrong.verified).toBe(false);
    expect(unlockWrong.certificateMatched).toBe(false);
  });

  it("detects single-byte image tampering and fails closed", async () => {
    const { privateKey, certificateDer } = await createTestKeyAndCert();
    const signRes = await signImageDocument(SAMPLE_PNG, {
      signerName: "Azis Matori",
      privateKey,
      certificateDer,
      textMetadata: "Original photo",
      secureText: "Hidden text",
      secureTextPassword: "StrongPassword123",
    });

    // Flip 1 byte inside the PNG IDAT pixel data
    const tampered = signRes.signedBytes.slice();
    tampered[42] ^= 0xff;

    const verifyRes = await verifySignedImage(tampered);
    expect(verifyRes.imageIntegrity).toBe("tampered");
    expect(verifyRes.signatureValid).toBe(false);

    // Even with the right password, AAD includes image hash so unlock fails closed!
    const unlockTampered = await verifyImageSecurePassword(tampered, "StrongPassword123");
    expect(unlockTampered.verified).toBe(false);
  });

  it("reports unsigned plain images clearly", async () => {
    const res = await verifySignedImage(SAMPLE_PNG);
    expect(res.isFromDigito).toBe(false);
    expect(res.imageIntegrity).toBe("unsigned");
    expect(res.signatureValid).toBe(false);
  });
});
