import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildWatermarkString,
  buildWatermarkLines,
  wrapWatermarkLines,
  protectPdfDocument,
} from "../../src/features/identity-protection/identity-engine";
import { detectSensitiveInformationFromPdf } from "../../src/features/identity-protection/text-detector";
import { pdfjsLib } from "../../src/core/pdf/pdfjs-init";

describe("Identity Protection Engine (Watermark & Redaction)", () => {
  it("formats watermark string with purpose, recipient, and date", () => {
    const text = buildWatermarkString({
      text: "ONLY FOR VERIFICATION",
      purpose: "Bank KYC",
      recipient: "PT FinTech Indonesia",
      date: "2026-11-18",
      isDiagonal: true,
      isRepeated: false,
      opacity: 0.3,
      fontSize: 24,
      color: "red",
    });
    expect(text).toBe(
      "ONLY FOR VERIFICATION — PURPOSE: Bank KYC — FOR: PT FinTech Indonesia — DATE: 2026-11-18"
    );
  });

  it("splits and wraps long watermark text into balanced lines inside document margins", () => {
    const lines = buildWatermarkLines({
      text: "NIB Registration",
      purpose: "NIB Registration",
      recipient: "PT Fintech Nusantara",
      date: "2026-11-27",
      isDiagonal: false,
      isRepeated: false,
      opacity: 0.35,
      fontSize: 22,
      color: "red",
    });
    expect(lines.length).toBe(2);
    expect(lines[0]).toBe("NIB Registration");
    expect(lines[1]).toContain("PURPOSE: NIB Registration");
    expect(lines[1]).toContain("FOR: PT Fintech Nusantara");

    const wrapped = wrapWatermarkLines(lines, 30);
    expect(wrapped.every((l) => l.length <= 35)).toBe(true);
  });

  it("safely embeds long watermarks with position=bottom inside page boundaries", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]); // A4
    const bytes = await doc.save();

    const result = await protectPdfDocument(bytes, {
      watermark: {
        text: "NIB Registration",
        purpose: "NIB Registration",
        recipient: "PT Fintech Nusantara Investment Bank",
        date: "2026-11-27",
        position: "bottom",
        isDiagonal: false,
        isRepeated: false,
        opacity: 0.35,
        fontSize: 22,
        color: "red",
      },
    });

    expect(result.appliedWatermark).toBe(true);
    expect(result.outputBytes.length).toBeGreaterThan(0);
  });

  it("applies watermark and sanitizes metadata on PDF document", async () => {
    // Create source PDF with sensitive title and author
    const initialDoc = await PDFDocument.create();
    initialDoc.setTitle("Confidential Passport Scan");
    initialDoc.setAuthor("John Doe");
    const page = initialDoc.addPage([500, 700]);
    page.drawText("Passport Number: A12345678", { x: 50, y: 650 });
    const initialBytes = await initialDoc.save();

    // Protect document
    const result = await protectPdfDocument(initialBytes, {
      watermark: {
        text: "ONLY FOR VISA APPLICATION",
        recipient: "Embassy",
        isDiagonal: true,
        isRepeated: false,
        opacity: 0.4,
        fontSize: 20,
        color: "blue",
      },
      redactions: [
        {
          id: "r1",
          pageNumber: 1,
          x: 45,
          y: 640,
          width: 250,
          height: 30,
          label: "NIK",
        },
      ],
      sanitizeMetadata: true,
    });

    expect(result.appliedWatermark).toBe(true);
    expect(result.redactionCount).toBe(1);
    expect(result.outputBytes.byteLength).toBeGreaterThan(0);

    // Reopen output document to verify metadata sanitization
    const sanitizedDoc = await PDFDocument.load(result.outputBytes);
    expect(sanitizedDoc.getTitle()).toBe("");
    expect(sanitizedDoc.getAuthor()).toBe("");
    expect(sanitizedDoc.getSubject()).toBe("");
  });

  it("applies repeated grid watermark across multiple pages", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    doc.addPage([400, 600]);
    const bytes = await doc.save();

    const result = await protectPdfDocument(bytes, {
      watermark: {
        text: "CONFIDENTIAL",
        isDiagonal: true,
        isRepeated: true,
        opacity: 0.25,
        fontSize: 16,
        color: "gray",
      },
      sanitizeMetadata: true,
    });

    expect(result.appliedWatermark).toBe(true);
    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPageCount()).toBe(2);
  });

  it("auto-detects sensitive information (NIK, DOB) and purges underlying text stream content", async () => {
    // 1. Create a PDF containing an Indonesian NIK
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 400]);
    page.drawText("NIK: 3171012345670001", { x: 50, y: 300, size: 12 });
    page.drawText("Tgl Lahir: 15-08-1992", { x: 50, y: 250, size: 12 });
    const originalBytes = await doc.save();

    // 2. Run auto-detection
    const detected = await detectSensitiveInformationFromPdf(originalBytes);
    expect(detected.length).toBeGreaterThanOrEqual(1);
    const nikItem = detected.find((d) => d.type === "NIK");
    expect(nikItem).toBeDefined();
    expect(nikItem?.value).toBe("3171012345670001");

    // 3. Apply redaction with underlying content stream scrubbing
    const result = await protectPdfDocument(originalBytes, {
      redactions: [
        {
          id: "r-nik",
          pageNumber: 1,
          x: nikItem!.box.x,
          y: nikItem!.box.y,
          width: nikItem!.box.width,
          height: nikItem!.box.height,
          label: "NIK",
          targetText: nikItem!.value,
        },
      ],
      scrubUnderlyingContent: true,
      sanitizeMetadata: true,
    });

    expect(result.redactionCount).toBe(1);
    expect(result.scrubbedStreamCount).toBeGreaterThan(0);

    // 4. Verify with PDF.js that the NIK is no longer in the text content
    const reloadedPdf = await pdfjsLib.getDocument({ data: result.outputBytes }).promise;
    const p1 = await reloadedPdf.getPage(1);
    const textContent = await p1.getTextContent();
    const extractedStrings = textContent.items.map((i: any) => i.str || "");
    const fullExtractedText = extractedStrings.join(" ");

    expect(fullExtractedText).not.toContain("3171012345670001");
  });
});
