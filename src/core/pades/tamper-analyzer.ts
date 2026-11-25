import { PDFDocument } from "pdf-lib";
import { inflate } from "pako";
import { verifyPdfSignatures } from "./verifier";
import { TamperAnalysisResult, TamperDecision, TamperFinding } from "./types";

/**
 * Keywords indicating visual signature appearances, stamps, seals, or approvals.
 */
const VISUAL_SIGNATURE_KEYWORDS = [
  "digitally signed",
  "signed by",
  "digital signature",
  "paraf",
  "tanda tangan",
  "materai",
  "official seal",
  "approved by",
];

/**
 * Extract and decompress text from PDF page streams, decoding any hex-encoded text.
 */
async function extractTextFromPdfPageStreams(pdfBytes: Uint8Array): Promise<string> {
  let combined = "";
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();

    for (const page of pages) {
      const contents = typeof (page.node as any).Contents === "function"
        ? (page.node as any).Contents()
        : page.node.normalizedEntries().Contents;
      if (!contents) continue;

      const refs = typeof contents.asArray === "function" ? contents.asArray() : [contents];
      for (const ref of refs) {
        const streamObj = pdfDoc.context.lookup(ref) as any;
        const rawBytes = streamObj
          ? typeof streamObj.getContents === "function"
            ? streamObj.getContents()
            : streamObj.contents
          : null;

        if (rawBytes) {
          let streamText = "";
          try {
            const inflated = inflate(rawBytes);
            streamText = new TextDecoder("latin1").decode(inflated);
          } catch {
            streamText = new TextDecoder("latin1").decode(rawBytes);
          }

          // Decode hex strings <446967...> within the stream
          const decoded = streamText.replace(/<([0-9a-fA-F]+)>/g, (_match, hex) => {
            let str = "";
            for (let i = 0; i < hex.length; i += 2) {
              const code = parseInt(hex.substring(i, i + 2), 16);
              if (!isNaN(code)) str += String.fromCharCode(code);
            }
            return str;
          });

          combined += " " + decoded;
        }
      }
    }
  } catch {
    // If AST parsing fails, fallback to raw text
  }
  return combined;
}

/**
 * Structural Anti-Overlay and Tamper Analysis Engine.
 * Fails closed in strict mode: canBeMarkedVerified cannot be overridden if tampering is detected.
 */
export async function analyzePdfTampering(
  pdfBytes: Uint8Array
): Promise<TamperAnalysisResult> {
  const findings: TamperFinding[] = [];
  const limitations: string[] = [
    "Raster image analysis inside PDF pages is heuristic; client-side inspection cannot guarantee authenticity of scanned identity cards.",
    "Offline certificate validation does not verify real-time revocation status via OCSP/CRL.",
  ];

  const latin1 = new TextDecoder("latin1").decode(pdfBytes);

  // 1. Revision Analysis: count %%EOF occurrences
  const eofMatches = latin1.match(/%%EOF/g) || [];
  const revisionCount = eofMatches.length;

  // 2. Cryptographic signature inspection
  const sigResults = await verifyPdfSignatures(pdfBytes);
  const signatureCount = sigResults.length;
  const validSignatureCount = sigResults.filter((s) => s.documentIntegrity === "valid").length;
  const invalidSignatureCount = sigResults.filter(
    (s) => s.documentIntegrity === "invalid" || s.documentIntegrity === "modified"
  ).length;

  if (invalidSignatureCount > 0) {
    findings.push({
      code: "CRYPTOGRAPHIC_SIGNATURE_TAMPERED",
      severity: "critical",
      description:
        "One or more digital signatures failed cryptographic verification. The signed byte content was altered.",
      evidence: sigResults.flatMap((s) => s.errors),
    });
  }

  // 3. Post-Signature Revision Check
  let laterRevisionCount = 0;
  for (let i = 0; i < sigResults.length; i++) {
    const sig = sigResults[i];
    if (sig.byteRange) {
      const signedEnd = sig.byteRange[2] + sig.byteRange[3];
      if (signedEnd < pdfBytes.length) {
        laterRevisionCount++;
        const appendedBytes = pdfBytes.length - signedEnd;
        const appendedContent = latin1.substring(signedEnd);

        const hasAppendedAnnots = /\/Annots/i.test(appendedContent);
        const hasAppendedObjects = /\d+\s+\d+\s+obj/i.test(appendedContent);

        findings.push({
          code: "POST_SIGNATURE_MODIFICATION",
          severity: "high",
          revision: i + 1,
          description: `Document was modified after Signature ${i + 1} was applied (${appendedBytes} bytes appended in later revision).`,
          evidence: [
            `Appended content contains new PDF objects: ${hasAppendedObjects}`,
            `Appended content contains annotation changes: ${hasAppendedAnnots}`,
            `Bytes outside signed ByteRange: ${appendedBytes}`,
          ],
        });
      }
    }
  }

  // 4. Visual-Only Signature & Stamp Detection
  // Check both uncompressed text and decompressed page streams
  let unsignedVisualMarkCount = 0;
  const extractedStreamText = await extractTextFromPdfPageStreams(pdfBytes);
  const fullSearchText = (latin1 + " " + extractedStreamText).toLowerCase();

  for (const keyword of VISUAL_SIGNATURE_KEYWORDS) {
    if (fullSearchText.includes(keyword)) {
      if (signatureCount === 0) {
        unsignedVisualMarkCount++;
        findings.push({
          code: "UNSIGNED_VISUAL_SIGNATURE_MARK",
          severity: "high",
          description: `Visual signature mark detected ("${keyword}"), but document contains ZERO cryptographic digital signatures.`,
          evidence: [
            `Matched pattern: "${keyword}"`,
            "No /ByteRange or CMS signature dictionary exists in document.",
          ],
        });
        break;
      }
    }
  }

  // Check for visual stamp annotations (/Subtype /Stamp)
  const stampMatches = latin1.match(/\/Subtype\s*\/Stamp/g) || [];
  if (stampMatches.length > 0 && signatureCount === 0) {
    unsignedVisualMarkCount += stampMatches.length;
    findings.push({
      code: "UNSIGNED_VISUAL_STAMP",
      severity: "high",
      description: `Document contains ${stampMatches.length} visual stamp annotation(s) with no cryptographic backing.`,
      evidence: [`Detected /Subtype /Stamp without digital signature`],
    });
  }

  // 5. Evaluate Final Decision
  let decision: TamperDecision = "pass";

  if (invalidSignatureCount > 0) {
    decision = "signature_invalid";
  } else if (unsignedVisualMarkCount > 0 && signatureCount === 0) {
    decision = "unsigned_visual_marks";
  } else if (laterRevisionCount > 0) {
    decision = "post_signature_modification";
  } else if (signatureCount === 0) {
    decision = "indeterminate";
    findings.push({
      code: "NO_SIGNATURES_PRESENT",
      severity: "info",
      description: "The document is an ordinary unsigned PDF.",
      evidence: ["Zero signature fields found."],
    });
  } else {
    const hasWarnings = sigResults.some((s) => s.warnings.length > 0);
    decision = hasWarnings ? "pass_with_warnings" : "pass";
  }

  // Strict Fail-Closed Rule (Section 9A.5 & Section 9A.8):
  const canBeMarkedVerified =
    (decision === "pass" || decision === "pass_with_warnings") &&
    validSignatureCount > 0 &&
    invalidSignatureCount === 0 &&
    laterRevisionCount === 0 &&
    unsignedVisualMarkCount === 0;

  return {
    decision,
    canBeMarkedVerified,
    signatureCount,
    validSignatureCount,
    unsignedVisualMarkCount,
    laterRevisionCount,
    findings,
    limitations,
  };
}
