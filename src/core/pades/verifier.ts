import { verifyDetachedCmsSignature } from "./cms";
import { SignatureVerificationResult } from "./types";
import { formatFingerprint } from "../crypto/key-service";

/**
 * Parses and verifies all digital signatures contained within a PDF document.
 */
export async function verifyPdfSignatures(
  pdfBytes: Uint8Array
): Promise<SignatureVerificationResult[]> {
  const results: SignatureVerificationResult[] = [];
  const latin1 = new TextDecoder("latin1").decode(pdfBytes);

  // Search for /ByteRange markers in the PDF
  const byteRangeRegex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  let match: RegExpExecArray | null;

  while ((match = byteRangeRegex.exec(latin1)) !== null) {
    const warnings: string[] = [];
    const errors: string[] = [];

    const r0 = parseInt(match[1], 10);
    const r1 = parseInt(match[2], 10);
    const r2 = parseInt(match[3], 10);
    const r3 = parseInt(match[4], 10);
    const byteRange = [r0, r1, r2, r3];

    // 1. Validate ByteRange geometry
    if (r0 !== 0) {
      errors.push("Invalid ByteRange: First range does not start at byte 0.");
    }
    if (r1 <= 0 || r2 <= r1 || r3 <= 0) {
      errors.push("Invalid ByteRange: Overlapping or negative offsets detected.");
    }
    if (r2 + r3 > pdfBytes.length) {
      errors.push(
        `Invalid ByteRange: Range extends past end of file (expected <= ${pdfBytes.length}, got ${r2 + r3}).`
      );
    }

    // Check if there are bytes appended after this signature's ByteRange
    const isLatestRevision = r2 + r3 === pdfBytes.length;
    if (!isLatestRevision) {
      warnings.push(
        `Document has incremental updates after this signature (${pdfBytes.length - (r2 + r3)} bytes added).`
      );
    }

    // 2. Locate <...> hex string between r1 and r2
    // By PDF ByteRange definition, [r0, r1, r2, r3] specifies that the bytes from r1 to r2
    // correspond exactly to the <HEX_STRING> Contents placeholder.
    const contentsRegion = latin1.substring(r1, r2);
    const trimmed = contentsRegion.trim();
    if (!trimmed.startsWith("<") || !trimmed.endsWith(">")) {
      errors.push("Failed to parse /Contents hex string within ByteRange boundary.");
      results.push({
        documentIntegrity: "invalid",
        signerIdentity: "unknown",
        certificateStatus: "not_applicable",
        timestampStatus: "not_checked",
        signatureAlgorithm: "unknown",
        byteRange,
        warnings,
        errors,
      });
      continue;
    }

    // 3. Decode hex CMS signature
    const rawHex = trimmed.slice(1, -1).replace(/\s+/g, "");
    // Strip trailing zero padding
    const unpaddedHex = rawHex.replace(/0+$/, "");
    // Ensure even number of hex digits
    const cleanHex = unpaddedHex.length % 2 === 0 ? unpaddedHex : unpaddedHex + "0";

    const cmsDer = new Uint8Array(cleanHex.length / 2);
    for (let i = 0; i < cleanHex.length; i += 2) {
      cmsDer[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
    }

    // 4. Extract signed byte ranges
    const range1 = pdfBytes.subarray(r0, r0 + r1);
    const range2 = pdfBytes.subarray(r2, r2 + r3);
    const signedData = new Uint8Array(range1.length + range2.length);
    signedData.set(range1, 0);
    signedData.set(range2, range1.length);

    // 5. Cryptographically verify CMS SignedData
    const cmsResult = await verifyDetachedCmsSignature(signedData, cmsDer);

    if (!cmsResult.isValid) {
      errors.push("Cryptographic CMS signature verification failed. Document has been modified or corrupted.");
      results.push({
        documentIntegrity: "modified",
        signerIdentity: "unknown",
        certificateStatus: "not_applicable",
        timestampStatus: "not_checked",
        signatureAlgorithm: "unknown",
        byteRange,
        warnings,
        errors,
      });
      continue;
    }

    // 6. Inspect Signer Certificate & Trust Status
    let signerIdentity: "trusted" | "self_signed" | "untrusted" = "untrusted";
    let certificateStatus: "valid" | "expired" | "not_checked" = "not_checked";
    let signerName = "Unknown Signer";
    let fingerprint: string | undefined;

    if (cmsResult.signerCertificate) {
      const cert = cmsResult.signerCertificate;
      signerName = cert.subject;

      // Calculate fingerprint
      const certDigest = await crypto.subtle.digest("SHA-256", cert.rawData);
      fingerprint = formatFingerprint(certDigest);

      // Check self-signed
      if (cert.subject === cert.issuer) {
        signerIdentity = "self_signed";
        warnings.push("Signer certificate is self-managed (self-signed). Identity not verified by third-party CA.");
      }

      // Check validity period
      const now = new Date();
      if (now < cert.notBefore || now > cert.notAfter) {
        certificateStatus = "expired";
        warnings.push("Signer certificate has expired or is not yet valid.");
      } else {
        certificateStatus = "valid";
      }
    }

    results.push({
      documentIntegrity: "valid",
      signerIdentity,
      certificateStatus,
      timestampStatus: "not_checked",
      signatureAlgorithm: cmsResult.digestAlgorithm || "ECDSA-P256-SHA256",
      signedAt: cmsResult.signingTime ? cmsResult.signingTime.toISOString() : undefined,
      signerName,
      fingerprint,
      byteRange,
      warnings,
      errors,
    });
  }

  return results;
}
