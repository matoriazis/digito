import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import * as x509 from "@peculiar/x509";
import { signPdfDocument } from "../../src/core/pades/signer";
import { verifyPdfSignatures } from "../../src/core/pades/verifier";
import { analyzePdfTampering } from "../../src/core/pades/tamper-analyzer";

describe("PAdES Digital Signing & Verification Engine", () => {
  async function createTestIdentity() {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false, // non-extractable device-bound key
      ["sign", "verify"]
    );
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "01A2B3",
      name: "CN=Alice Signer (SecureDocs Identity)",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 365 * 24 * 3600000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });
    return { keyPair, cert };
  }

  it("signs a PDF document and successfully verifies its cryptographic signature", async () => {
    const { keyPair, cert } = await createTestIdentity();

    // 1. Create source PDF
    const initialDoc = await PDFDocument.create();
    const page = initialDoc.addPage([500, 400]);
    page.drawText("Original Contract Content - Strictly Confidential", { x: 50, y: 350 });
    const sourcePdfBytes = await initialDoc.save();

    // 2. Sign PDF
    const signResult = await signPdfDocument(sourcePdfBytes, {
      signerName: "Alice Signer",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
      reason: "Approved & Verified",
      location: "Jakarta, ID",
      visualSignature: {
        pageNumber: 1,
        x: 50,
        y: 100,
        width: 200,
        height: 70,
      },
    });

    expect(signResult.signedBytes.length).toBeGreaterThan(sourcePdfBytes.length);
    expect(signResult.byteRange.length).toBe(4);
    expect(signResult.byteRange[0]).toBe(0);

    // 3. Verify signed PDF independently
    const verificationResults = await verifyPdfSignatures(signResult.signedBytes);
    expect(verificationResults.length).toBe(1);

    const sig = verificationResults[0];
    expect(sig.documentIntegrity).toBe("valid");
    expect(sig.signerIdentity).toBe("self_signed");
    expect(sig.certificateStatus).toBe("valid");
    expect(sig.signerName).toContain("Alice Signer");
    expect(sig.signatureAlgorithm).toBe("SHA-256");
    expect(sig.errors.length).toBe(0);
  });

  it("detects single-byte tampering in signed content and fails closed", async () => {
    const { keyPair, cert } = await createTestIdentity();

    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    page.drawText("Payment Amount: $100", { x: 50, y: 300 });
    const initialBytes = await doc.save();

    const signResult = await signPdfDocument(initialBytes, {
      signerName: "Alice Signer",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
    });

    // Tamper with a byte in the signed range
    const tamperedPdf = new Uint8Array(signResult.signedBytes.length);
    tamperedPdf.set(signResult.signedBytes);
    // Modify byte at offset 50 (part of range 1)
    tamperedPdf[50] = tamperedPdf[50] ^ 0xff;

    // Verify tampered PDF
    const verification = await verifyPdfSignatures(tamperedPdf);
    expect(verification.length).toBe(1);
    expect(verification[0].documentIntegrity).toBe("modified");
    expect(verification[0].errors.length).toBeGreaterThan(0);

    // Tamper analysis must report signature_invalid and canBeMarkedVerified === false
    const tamperAnalysis = await analyzePdfTampering(tamperedPdf);
    expect(tamperAnalysis.decision).toBe("signature_invalid");
    expect(tamperAnalysis.canBeMarkedVerified).toBe(false);
  });

  it("detects unsigned visual signature marks and fails closed (Section 9A)", async () => {
    // Create an unsigned PDF containing a visual signature claim
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    page.drawText("Digitally Signed by John Doe (Pasted Appearance)", { x: 50, y: 200 });
    const fakeSignaturePdf = await doc.save();

    const analysis = await analyzePdfTampering(fakeSignaturePdf);
    expect(analysis.signatureCount).toBe(0);
    expect(analysis.unsignedVisualMarkCount).toBeGreaterThan(0);
    expect(analysis.decision).toBe("unsigned_visual_marks");
    expect(analysis.canBeMarkedVerified).toBe(false); // Strict fail-closed!
  });

  it("detects post-signature incremental modifications (Section 9A)", async () => {
    const { keyPair, cert } = await createTestIdentity();

    const doc = await PDFDocument.create();
    const page = doc.addPage([500, 400]);
    page.drawText("Original Document Page 1", { x: 50, y: 300 });
    const initialBytes = await doc.save();

    // Sign first revision
    const signResult = await signPdfDocument(initialBytes, {
      signerName: "Alice Signer",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
    });

    // Append post-signature content after %%EOF (simulating incremental update tampering)
    const postSignatureAppended = new TextEncoder().encode(
      "\n%% Incremental Modification Added After Signature\n99 0 obj\n<< /Type /Annot /Subtype /Text /Contents (Injected Text) >>\nendobj\nstartxref\n9999\n%%EOF\n"
    );
    const combinedBytes = new Uint8Array(signResult.signedBytes.length + postSignatureAppended.length);
    combinedBytes.set(signResult.signedBytes, 0);
    combinedBytes.set(postSignatureAppended, signResult.signedBytes.length);

    const analysis = await analyzePdfTampering(combinedBytes);
    expect(analysis.laterRevisionCount).toBeGreaterThan(0);
    expect(analysis.decision).toBe("post_signature_modification");
    expect(analysis.canBeMarkedVerified).toBe(false); // Strict fail-closed!
  });

  it("signs a multi-page PDF with custom signature placement on page 2 and verifies cleanly", async () => {
    const { keyPair, cert } = await createTestIdentity();

    const doc = await PDFDocument.create();
    const p1 = doc.addPage([595, 842]);
    p1.drawText("Contract Page 1", { x: 50, y: 780 });
    const p2 = doc.addPage([595, 842]);
    p2.drawText("Contract Page 2 - Sign Here", { x: 50, y: 780 });
    const sourceBytes = await doc.save();

    const signResult = await signPdfDocument(sourceBytes, {
      signerName: "Alice Signer",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
      reason: "Custom Placement Test",
      visualSignature: {
        pageNumber: 2,
        x: 320,
        y: 120,
        width: 220,
        height: 68,
      },
    });

    const verification = await verifyPdfSignatures(signResult.signedBytes);
    expect(verification.length).toBe(1);
    expect(verification[0].documentIntegrity).toBe("valid");
    expect(verification[0].errors.length).toBe(0);
  });

  it("enforces minimum visual signature dimensions and supports enlarged resized blocks", async () => {
    const { keyPair, cert } = await createTestIdentity();

    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const sourceBytes = await doc.save();

    // Too-small request should be clamped safely inside signer without failing
    const smallRes = await signPdfDocument(sourceBytes, {
      signerName: "Alice Signer with a Long Name",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
      reason: "Minimum size enforcement check",
      visualSignature: {
        pageNumber: 1,
        x: 40,
        y: 60,
        width: 50,
        height: 20,
      },
    });
    const smallVerify = await verifyPdfSignatures(smallRes.signedBytes);
    expect(smallVerify[0].documentIntegrity).toBe("valid");

    // Enlarged resized signature block
    const largeRes = await signPdfDocument(sourceBytes, {
      signerName: "Alice Signer",
      privateKey: keyPair.privateKey,
      certificateDer: cert.rawData,
      reason: "Enlarged signature block",
      visualSignature: {
        pageNumber: 1,
        x: 80,
        y: 200,
        width: 360,
        height: 120,
      },
    });
    const largeVerify = await verifyPdfSignatures(largeRes.signedBytes);
    expect(largeVerify[0].documentIntegrity).toBe("valid");
  });
});
