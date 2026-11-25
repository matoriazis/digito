import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  compressPdfDocument,
  mergePdfDocuments,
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
});
