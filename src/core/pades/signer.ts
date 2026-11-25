import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  StandardFonts,
} from "pdf-lib";
import { createDetachedCmsSignature } from "./cms";
import { PdfSignOptions, PdfSignResult } from "./types";
import { formatFingerprint } from "../crypto/key-service";

const SIGNATURE_RESERVED_BYTES = 8192; // 8 KB reserved for CMS SignedData
const HEX_LENGTH = SIGNATURE_RESERVED_BYTES * 2; // 16384 hex characters
const BYTE_RANGE_SEARCH_REGEX = /\/ByteRange\s*\[\s*0\s+1000000000\s+1000000000\s+1000000000\s*\]/;

function pad10(n: number): string {
  return String(n).padStart(10, "0");
}

export async function signPdfDocument(
  pdfBytes: Uint8Array,
  options: PdfSignOptions
): Promise<PdfSignResult> {
  // 1. Load source PDF
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const pages = pdfDoc.getPages();
  if (pages.length === 0) {
    throw new Error("Cannot sign an empty PDF document.");
  }

  const signDate = new Date();
  const dateIso = signDate.toISOString();

  // 2. Add visual signature appearance if requested
  const pageIdx = options.visualSignature
    ? Math.max(0, Math.min(pages.length - 1, options.visualSignature.pageNumber - 1))
    : 0;
  const targetPage = pages[pageIdx];

  if (options.visualSignature) {
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const { x, y, width, height } = options.visualSignature;
    targetPage.drawRectangle({
      x,
      y,
      width,
      height,
      borderColor: rgb(0.15, 0.25, 0.55),
      borderWidth: 1,
      color: rgb(0.97, 0.98, 1.0),
      opacity: 0.95,
    });

    const textX = x + 8;
    targetPage.drawText("Digitally Signed by:", {
      x: textX,
      y: y + height - 16,
      size: 8,
      font,
      color: rgb(0.3, 0.35, 0.4),
    });
    targetPage.drawText(options.signerName, {
      x: textX,
      y: y + height - 28,
      size: 10,
      font: fontBold,
      color: rgb(0.1, 0.2, 0.5),
    });
    targetPage.drawText(`Date: ${dateIso.slice(0, 19).replace("T", " ")} UTC`, {
      x: textX,
      y: y + height - 40,
      size: 7.5,
      font,
      color: rgb(0.3, 0.35, 0.4),
    });
    if (options.reason) {
      targetPage.drawText(`Reason: ${options.reason}`, {
        x: textX,
        y: y + height - 52,
        size: 7.5,
        font,
        color: rgb(0.3, 0.35, 0.4),
      });
    }
  }

  // 3. Allocate placeholder hex string
  const placeholderHex = "0".repeat(HEX_LENGTH);

  // 4. Construct PDF signature dictionary (/Type /Sig)
  const sigDict = pdfDoc.context.obj({
    Type: "Sig",
    Filter: "Adobe.PPKLite",
    SubFilter: "adbe.pkcs7.detached",
    ByteRange: [0, 1000000000, 1000000000, 1000000000],
    Contents: PDFHexString.of(placeholderHex),
    Reason: options.reason ? PDFString.of(options.reason) : undefined,
    Location: options.location ? PDFString.of(options.location) : undefined,
    ContactInfo: options.contactInfo ? PDFString.of(options.contactInfo) : undefined,
    Name: PDFString.of(options.signerName),
    M: PDFString.fromDate(signDate),
  });
  const sigDictRef = pdfDoc.context.register(sigDict);

  // 5. Construct signature field widget
  const widgetDict = pdfDoc.context.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    Rect: options.visualSignature
      ? [
          options.visualSignature.x,
          options.visualSignature.y,
          options.visualSignature.x + options.visualSignature.width,
          options.visualSignature.y + options.visualSignature.height,
        ]
      : [0, 0, 0, 0],
    V: sigDictRef,
    T: PDFString.of(`Signature_${Date.now()}`),
    F: 4,
    P: targetPage.ref,
  });
  const widgetRef = pdfDoc.context.register(widgetDict);

  // Link widget to target page annotations
  const existingAnnots = targetPage.node.get(PDFName.of("Annots"));
  if (existingAnnots) {
    try {
      const annotsArray = pdfDoc.context.lookup(existingAnnots);
      if (annotsArray && (annotsArray as any).push) {
        (annotsArray as any).push(widgetRef);
      }
    } catch {
      targetPage.node.set(PDFName.of("Annots"), pdfDoc.context.obj([widgetRef]));
    }
  } else {
    targetPage.node.set(PDFName.of("Annots"), pdfDoc.context.obj([widgetRef]));
  }

  // Register in Document Catalog /AcroForm (Mandatory for valid signature serialization)
  const acroForm = pdfDoc.context.obj({
    Fields: [widgetRef],
    SigFlags: 3,
  });
  pdfDoc.catalog.set(PDFName.of("AcroForm"), acroForm);

  // 6. Save PDF containing the reserved signature placeholder
  const rawSavedPdf = await pdfDoc.save({ useObjectStreams: false });

  // 7. Locate ByteRange and Contents markers in raw bytes
  const latin1 = new TextDecoder("latin1").decode(rawSavedPdf);
  const byteRangeMatch = BYTE_RANGE_SEARCH_REGEX.exec(latin1);
  if (!byteRangeMatch) {
    throw new Error("Failed to find ByteRange placeholder in serialized PDF.");
  }
  const byteRangeIndex = byteRangeMatch.index;
  const placeholderLength = byteRangeMatch[0].length;

  const contentsMatch = latin1.indexOf("/Contents <" + placeholderHex + ">");
  if (contentsMatch === -1) {
    throw new Error("Failed to locate signature Contents placeholder in serialized PDF.");
  }

  const contentsStartIndex = contentsMatch + "/Contents <".length - 1; // Index of '<'
  const contentsEndIndex = contentsStartIndex + 1 + placeholderHex.length + 1; // Index immediately after '>'
  const len2 = rawSavedPdf.length - contentsEndIndex;

  // Exact fixed-length ByteRange string (maintains byte offsets)
  const actualByteRangeStr = `/ByteRange [ 0 ${pad10(contentsStartIndex)} ${pad10(contentsEndIndex)} ${pad10(len2)} ]`;
  if (actualByteRangeStr.length !== placeholderLength) {
    throw new Error(
      `ByteRange string length mismatch (expected ${placeholderLength}, got ${actualByteRangeStr.length}).`
    );
  }

  // Clone bytes to create final signed PDF
  const finalPdf = new Uint8Array(rawSavedPdf.length);
  finalPdf.set(rawSavedPdf);

  // Overwrite ByteRange placeholder in-place
  const byteRangeBytes = new TextEncoder().encode(actualByteRangeStr);
  finalPdf.set(byteRangeBytes, byteRangeIndex);

  // 8. Extract exact ByteRange bytes to hash and sign
  const range1 = finalPdf.subarray(0, contentsStartIndex);
  const range2 = finalPdf.subarray(contentsEndIndex, contentsEndIndex + len2);
  const signedRangesBuffer = new Uint8Array(range1.length + range2.length);
  signedRangesBuffer.set(range1, 0);
  signedRangesBuffer.set(range2, range1.length);

  // 9. Generate detached CMS SignedData over signed ranges
  const cmsDer = await createDetachedCmsSignature(
    signedRangesBuffer,
    options.privateKey,
    options.certificateDer
  );

  // Convert CMS DER to hex string
  const cmsHex = Array.from(cmsDer)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");

  if (cmsHex.length > placeholderHex.length) {
    throw new Error(
      `Generated CMS signature length (${cmsHex.length}) exceeds reserved buffer (${placeholderHex.length}).`
    );
  }

  // Pad with zeroes to preserve exact file length
  const paddedHex = cmsHex.padEnd(placeholderHex.length, "0");
  const hexBytes = new TextEncoder().encode(paddedHex);

  // Overwrite placeholder between '<' and '>'
  finalPdf.set(hexBytes, contentsStartIndex + 1);

  // Calculate certificate fingerprint
  const certDigest = await crypto.subtle.digest("SHA-256", options.certificateDer);
  const fingerprint = formatFingerprint(certDigest);

  return {
    signedBytes: finalPdf,
    byteRange: [0, contentsStartIndex, contentsEndIndex, len2],
    fingerprint,
    signedAt: dateIso,
  };
}
