import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildWatermarkString,
  protectPdfDocument,
} from "../../src/features/identity-protection/identity-engine";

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
});
