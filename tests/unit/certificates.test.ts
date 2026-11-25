import { describe, it, expect } from "vitest";
import * as x509 from "@peculiar/x509";
import {
  parseX509Certificate,
  verifyCertificateTrust,
  KNOWN_INDONESIAN_PSRE,
} from "../../src/core/crypto/certificates";

describe("Certificate Management & Trust Verification", () => {
  it("provides directory of Indonesian PSrE trust providers", () => {
    expect(KNOWN_INDONESIAN_PSRE.length).toBeGreaterThanOrEqual(4);
    const names = KNOWN_INDONESIAN_PSRE.map((p) => p.name);
    expect(names.some((n) => n.includes("Peruri"))).toBe(true);
    expect(names.some((n) => n.includes("Privy"))).toBe(true);
  });

  it("parses X.509 certificate and extracts metadata", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "A1B2C3",
      name: "CN=Indonesian Digital Certificate, O=PT SecureDocs, C=ID",
      notBefore: new Date(Date.now() - 3600000),
      notAfter: new Date(Date.now() + 86400000 * 30),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });

    const parsed = await parseX509Certificate(cert.rawData);
    expect(parsed.subject).toContain("Indonesian Digital Certificate");
    expect(parsed.issuer).toContain("Indonesian Digital Certificate");
    expect(parsed.isSelfSigned).toBe(true);
    expect(parsed.isValidPeriod).toBe(true);
    expect(parsed.fingerprint).toBeDefined();
    expect(parsed.fingerprint.split(":").length).toBe(32);
  });

  it("verifies trust when leaf certificate is signed by configured trust anchor", async () => {
    // 1. Create Root CA / Trust Anchor
    const caKeys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const caCert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "01",
      name: "CN=SecureDocs Root Trust Anchor, O=Root CA, C=ID",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 365 * 24 * 3600000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: caKeys,
    });

    // 2. Create Leaf certificate signed by Root CA
    const leafKeys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const leafCert = await x509.X509CertificateGenerator.create({
      serialNumber: "02",
      subject: "CN=Bob Signer, O=PT Fintech, C=ID",
      issuer: caCert.subject,
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 30 * 24 * 3600000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      publicKey: leafKeys.publicKey,
      signingKey: caKeys.privateKey,
    });

    // 3. Verify trust against configured anchor
    const trustResult = await verifyCertificateTrust(leafCert.rawData, [caCert.rawData]);
    expect(trustResult.isTrusted).toBe(true);
    expect(trustResult.reason).toContain("Verified certificate chain signed by trust anchor");

    // 4. Verify trust fails when no anchors are provided
    const noAnchorResult = await verifyCertificateTrust(leafCert.rawData, []);
    expect(noAnchorResult.isTrusted).toBe(false);

    // 5. Verify trust fails when unrelated anchor is provided
    const otherKeys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const unrelatedCa = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "99",
      name: "CN=Unrelated Other CA",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 86400000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: otherKeys,
    });
    const untrustedResult = await verifyCertificateTrust(leafCert.rawData, [unrelatedCa.rawData]);
    expect(untrustedResult.isTrusted).toBe(false);
  });
});
