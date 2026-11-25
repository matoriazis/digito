import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { validateDocument } from "../../src/core/validation/document-validator";
import { protectPdfDocument } from "../../src/features/identity-protection/identity-engine";
import { signPdfDocument } from "../../src/core/pades/signer";
import { verifyPdfSignatures } from "../../src/core/pades/verifier";
import { analyzePdfTampering } from "../../src/core/pades/tamper-analyzer";
import { encryptFileToSdoc, decryptSdocFile } from "../../src/core/crypto/sdoc";
import * as x509 from "@peculiar/x509";

describe("E2E Document Security Lifecycle Workflow", () => {
  it("executes full end-to-end workflow: import -> protect -> sign -> verify -> encrypt -> decrypt", async () => {
    // 1. Create a simulated government identity document (KTP scan PDF)
    const originalDoc = await PDFDocument.create();
    originalDoc.setTitle("KTP - Kartu Tanda Penduduk");
    originalDoc.setAuthor("John Doe");
    const page = originalDoc.addPage([600, 400]);
    page.drawText("PROVINSI DKI JAKARTA", { x: 50, y: 360 });
    page.drawText("NIK            : 3171012345670001", { x: 50, y: 320 });
    page.drawText("Nama           : JOHN DOE", { x: 50, y: 290 });
    page.drawText("Tempat/Tgl Lahir: JAKARTA, 01-01-1990", { x: 50, y: 260 });
    page.drawText("Alamat         : JL. MERDEKA NO. 1", { x: 50, y: 230 });
    const originalBytes = await originalDoc.save();

    // 2. Validate input document
    const metadata = await validateDocument(originalBytes, "ktp-sample.pdf");
    expect(metadata.kind).toBe("pdf");
    expect(metadata.pageCount).toBe(1);

    // 3. Apply Identity Protection (watermark with purpose label and mask NIK/DOB)
    const protectionResult = await protectPdfDocument(originalBytes, {
      watermark: {
        text: "ONLY FOR VERIFICATION",
        purpose: "KYC Onboarding",
        recipient: "PT FinTech Nusantara",
        date: "2026-11-25",
        isDiagonal: true,
        isRepeated: false,
        opacity: 0.35,
        fontSize: 18,
        color: "blue",
      },
      redactions: [
        {
          id: "r-nik",
          pageNumber: 1,
          x: 130,
          y: 315,
          width: 180,
          height: 20,
          label: "NIK",
        },
      ],
      sanitizeMetadata: true,
    });

    expect(protectionResult.appliedWatermark).toBe(true);
    expect(protectionResult.redactionCount).toBe(1);

    // Verify metadata sanitization on protected output
    const reloadedProtected = await PDFDocument.load(protectionResult.outputBytes);
    expect(reloadedProtected.getTitle()).toBe("");
    expect(reloadedProtected.getAuthor()).toBe("");

    // 4. Generate local signing identity
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // non-extractable device-bound
      ["sign", "verify"]
    );
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "01",
      name: "CN=John Doe (Verified Identity)",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 365 * 24 * 3600000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });

    // 5. Digitally sign the protected PDF with PAdES ByteRange and CMS
    const signResult = await signPdfDocument(protectionResult.outputBytes, {
      signerName: "John Doe",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
      reason: "Identity Attestation for KYC",
      location: "Jakarta, Indonesia",
      visualSignature: {
        pageNumber: 1,
        x: 350,
        y: 50,
        width: 220,
        height: 60,
      },
    });

    expect(signResult.signedBytes.length).toBeGreaterThan(protectionResult.outputBytes.length);

    // 6. Verify digital signatures independently
    const verificationResults = await verifyPdfSignatures(signResult.signedBytes);
    expect(verificationResults.length).toBe(1);
    expect(verificationResults[0].documentIntegrity).toBe("valid");
    expect(verificationResults[0].signerName).toContain("John Doe");

    // 7. Execute Section 9A Tamper & Anti-Overlay Analysis
    const tamperAnalysis = await analyzePdfTampering(signResult.signedBytes);
    expect(tamperAnalysis.decision).toBe("pass_with_warnings"); // self-signed warning
    expect(tamperAnalysis.canBeMarkedVerified).toBe(true);
    expect(tamperAnalysis.validSignatureCount).toBe(1);
    expect(tamperAnalysis.laterRevisionCount).toBe(0);

    // 8. Encrypt signed document into .sdoc container with Argon2id + AES-256-GCM
    const masterPassword = "MyStrongEncryptionPassword123!";
    const sdocBytes = await encryptFileToSdoc(signResult.signedBytes, masterPassword, {
      filename: "ktp-final-signed.pdf",
      mimeType: "application/pdf",
    });

    expect(sdocBytes[0]).toBe(0x53); // 'S'
    expect(sdocBytes[1]).toBe(0x44); // 'D'
    expect(sdocBytes[2]).toBe(0x4f); // 'O'
    expect(sdocBytes[3]).toBe(0x43); // 'C'

    // 9. Decrypt and verify round-trip authenticity
    const decryptedResult = await decryptSdocFile(sdocBytes, masterPassword);
    expect(decryptedResult.metadata.filename).toBe("ktp-final-signed.pdf");
    expect(decryptedResult.plaintext).toEqual(signResult.signedBytes);

    // Verify decrypted bytes still verify as valid PAdES signatures
    const postDecryptVerifications = await verifyPdfSignatures(decryptedResult.plaintext);
    expect(postDecryptVerifications[0].documentIntegrity).toBe("valid");
  });
});
