import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  compressPdfDocument,
  mergePdfDocuments,
  splitPdfDocument,
  rotatePdfPages,
  imagesToPdf,
} from "../../src/features/pdf-tools/pdf-tools-engine";

describe("PDF Tools Engine (Minimize & Merge)", () => {
  it("merges multiple PDF documents in order and preserves all pages", async () => {
    const doc1 = await PDFDocument.create();
    doc1.addPage([400, 500]).drawText("Document One - Page 1", { x: 40, y: 450 });
    doc1.addPage([400, 500]).drawText("Document One - Page 2", { x: 40, y: 450 });
    const bytes1 = await doc1.save();

    const doc2 = await PDFDocument.create();
    doc2.addPage([400, 500]).drawText("Document Two - Page 1", { x: 40, y: 450 });
    const bytes2 = await doc2.save();

    const result = await mergePdfDocuments([
      { name: "first.pdf", bytes: bytes1 },
      { name: "second.pdf", bytes: bytes2 },
    ]);

    expect(result.sourceCount).toBe(2);
    expect(result.totalPages).toBe(3);

    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPageCount()).toBe(3);
    expect(reloaded.getTitle()).toBe("");
  });

  it("rejects merging fewer than 2 PDF files", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 400]);
    const bytes = await doc.save();

    await expect(mergePdfDocuments([{ name: "only-one.pdf", bytes }])).rejects.toThrow(
      /at least 2 PDF/i
    );
  });

  it("minimizes a PDF document with metadata stripping and returns valid PDF", async () => {
    const doc = await PDFDocument.create();
    doc.setTitle("Large Bloated Title Metadata ".repeat(20));
    doc.setAuthor("Sensitive Author Name");
    doc.addPage([500, 700]).drawText("Hello Digito Compression", { x: 50, y: 600 });
    // Save uncompressed object streams initially
    const rawBytes = await doc.save({ useObjectStreams: false });

    const result = await compressPdfDocument(rawBytes, {
      level: "light",
      stripMetadata: true,
    });

    expect(result.pageCount).toBe(1);
    expect(result.compressedSize).toBeLessThanOrEqual(result.originalSize);

    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPageCount()).toBe(1);
    expect(reloaded.getTitle()).toBe("");
    expect(reloaded.getAuthor()).toBe("");
  });

  it("extracts specific page ranges with splitPdfDocument", async () => {
    const doc = await PDFDocument.create();
    for (let i = 1; i <= 5; i++) {
      doc.addPage([400, 500]).drawText(`Page ${i}`, { x: 40, y: 450 });
    }
    const bytes = await doc.save();

    const result = await splitPdfDocument(bytes, "1-2, 5");
    expect(result.extractedPages).toEqual([1, 2, 5]);
    expect(result.totalPages).toBe(3);

    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPageCount()).toBe(3);
  });

  it("rotates selected PDF pages by 90 degrees", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 500]);
    doc.addPage([400, 500]);
    const bytes = await doc.save();

    const result = await rotatePdfPages(bytes, 90, "2");
    expect(result.rotatedCount).toBe(1);

    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPage(0).getRotation().angle).toBe(0);
    expect(reloaded.getPage(1).getRotation().angle).toBe(90);
  });

  it("converts PNG images into a clean multi-page PDF", async () => {
    // Minimal valid 1x1 transparent PNG
    const tinyPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
      0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);

    const result = await imagesToPdf(
      [
        { name: "scan1.png", bytes: tinyPng, kind: "png" },
        { name: "scan2.png", bytes: tinyPng, kind: "png" },
      ],
      "a4"
    );
    expect(result.pageCount).toBe(2);

    const reloaded = await PDFDocument.load(result.outputBytes);
    expect(reloaded.getPageCount()).toBe(2);
  });
});
