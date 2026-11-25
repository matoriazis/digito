import { describe, it, expect } from "vitest";
import {
  createDetachedCmsSignature,
  verifyDetachedCmsSignature,
} from "../../src/core/pades/cms";
import * as x509 from "@peculiar/x509";

describe("PAdES CMS SignedData Creation and Verification", () => {
  it("creates and verifies a detached CMS signature with a non-extractable key", async () => {
    // Generate keypair with non-extractable private key
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // non-extractable!
      ["sign", "verify"]
    );

    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "0102",
      name: "CN=Alice PAdES Signer",
      notBefore: new Date(Date.now() - 60000),
      notAfter: new Date(Date.now() + 86400000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });

    const testDocumentBytes = new TextEncoder().encode(
      "SecureDocs ByteRange Document Content To Sign"
    );

    // 1. Create CMS SignedData
    const cmsSignature = await createDetachedCmsSignature(
      testDocumentBytes,
      keyPair.privateKey,
      cert.rawData
    );
    expect(cmsSignature.length).toBeGreaterThan(100);

    // 2. Verify CMS signature against identical bytes
    const verifyResult = await verifyDetachedCmsSignature(testDocumentBytes, cmsSignature);
    expect(verifyResult.isValid).toBe(true);
    expect(verifyResult.signerCertificate?.subject).toBe("CN=Alice PAdES Signer");
    expect(verifyResult.signingTime).toBeDefined();

    // 3. Verify that tampered document bytes fail verification
    const tamperedBytes = new TextEncoder().encode(
      "TAMPERED ByteRange Document Content To Sign"
    );
    const tamperedResult = await verifyDetachedCmsSignature(tamperedBytes, cmsSignature);
    expect(tamperedResult.isValid).toBe(false);
  });
});
