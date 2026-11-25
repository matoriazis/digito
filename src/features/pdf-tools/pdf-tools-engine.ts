import { PDFDocument } from "pdf-lib";
import { pdfjsLib } from "../../core/pdf/pdfjs-init";

export type CompressionLevel = "light" | "balanced" | "strong";

export interface CompressPdfOptions {
  level: CompressionLevel;
  stripMetadata?: boolean;
}

export interface CompressPdfResult {
  outputBytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  pageCount: number;
  methodUsed: "object_streams" | "raster_jpeg";
}

export interface MergePdfInput {
  name: string;
  bytes: Uint8Array;
}

export interface MergePdfResult {
  outputBytes: Uint8Array;
  totalPages: number;
  sourceCount: number;
}

const MAX_TOTAL_PAGES = 200;

/**
 * Lossless structural optimization using PDF 1.5 compressed object streams.
 */
async function optimizePdfStructure(
  pdfBytes: Uint8Array,
  stripMetadata: boolean
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const newDoc = await PDFDocument.create();
  const pageIndices = srcDoc.getPageIndices();
  const copiedPages = await newDoc.copyPages(srcDoc, pageIndices);
  for (const page of copiedPages) {
    newDoc.addPage(page);
  }

  if (stripMetadata) {
    newDoc.setTitle("");
    newDoc.setAuthor("");
    newDoc.setSubject("");
    newDoc.setKeywords([]);
    newDoc.setProducer("Digito");
    newDoc.setCreator("Digito");
  }

  const out = await newDoc.save({ useObjectStreams: true });
  return { bytes: out, pageCount: copiedPages.length };
}

/**
 * Raster-based JPEG recompression for browser environments (renders each PDF page
 * at controlled DPI and JPEG quality, then rebuilds a clean PDF).
 */
async function compressPdfViaCanvas(
  pdfBytes: Uint8Array,
  scale: number,
  jpegQuality: number,
  stripMetadata: boolean
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  if (numPages > MAX_TOTAL_PAGES) {
    throw new Error(`PDF exceeds maximum supported limit of ${MAX_TOTAL_PAGES} pages.`);
  }

  const outDoc = await PDFDocument.create();
  if (stripMetadata) {
    outDoc.setTitle("");
    outDoc.setAuthor("");
    outDoc.setSubject("");
    outDoc.setKeywords([]);
    outDoc.setProducer("Digito");
    outDoc.setCreator("Digito");
  }

  for (let i = 1; i <= numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const renderViewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(renderViewport.width));
    canvas.height = Math.max(1, Math.round(renderViewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable.");
    }

    // White background so transparent areas don't turn black in JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to encode page image."))),
        "image/jpeg",
        jpegQuality
      );
    });
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const embeddedImg = await outDoc.embedJpg(jpegBytes);

    const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embeddedImg, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
  }

  const out = await outDoc.save({ useObjectStreams: true });
  return { bytes: out, pageCount: numPages };
}

/**
 * Minimize / compress a PDF document locally.
 * - "light": Lossless structure optimization (keeps vector text sharp).
 * - "balanced": Re-encodes pages at ~1.25x scale & 72% JPEG quality (auto-falls back if lossless is smaller).
 * - "strong": Re-encodes pages at 1.0x scale & 52% JPEG quality for smallest upload size.
 */
export async function compressPdfDocument(
  pdfBytes: Uint8Array,
  options: CompressPdfOptions
): Promise<CompressPdfResult> {
  const originalSize = pdfBytes.byteLength;
  const stripMetadata = options.stripMetadata !== false;

  // Always compute lossless structure optimization first
  const structural = await optimizePdfStructure(pdfBytes, stripMetadata);
  let bestBytes = structural.bytes;
  let methodUsed: "object_streams" | "raster_jpeg" = "object_streams";
  const pageCount = structural.pageCount;

  // If balanced/strong and running in browser with DOM canvas, try raster JPEG compression
  if (options.level !== "light" && typeof document !== "undefined") {
    const scale = options.level === "strong" ? 1.0 : 1.25;
    const quality = options.level === "strong" ? 0.52 : 0.72;
    try {
      const raster = await compressPdfViaCanvas(pdfBytes, scale, quality, stripMetadata);
      if (raster.bytes.byteLength < bestBytes.byteLength) {
        bestBytes = raster.bytes;
        methodUsed = "raster_jpeg";
      }
    } catch {
      // Fallback to structural optimization if raster fails
    }
  }

  // Never return a file larger than the original if optimization didn't shrink it
  if (bestBytes.byteLength > originalSize && options.level === "light") {
    bestBytes = pdfBytes.slice();
  }

  const compressedSize = bestBytes.byteLength;
  const savedBytes = Math.max(0, originalSize - compressedSize);
  const savedPercent = originalSize > 0 ? Math.round((savedBytes / originalSize) * 100) : 0;

  return {
    outputBytes: bestBytes,
    originalSize,
    compressedSize,
    savedBytes,
    savedPercent,
    pageCount,
    methodUsed,
  };
}

/**
 * Merge multiple PDF documents into a single PDF in the provided order.
 */
export async function mergePdfDocuments(
  inputs: MergePdfInput[],
  stripMetadata = true
): Promise<MergePdfResult> {
  if (!inputs || inputs.length < 2) {
    throw new Error("Please select at least 2 PDF files to merge.");
  }

  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (const input of inputs) {
    const srcDoc = await PDFDocument.load(input.bytes, { ignoreEncryption: false });
    const count = srcDoc.getPageCount();
    if (totalPages + count > MAX_TOTAL_PAGES) {
      throw new Error(`Combined PDF exceeds maximum limit of ${MAX_TOTAL_PAGES} pages.`);
    }

    const copied = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copied) {
      mergedDoc.addPage(page);
    }
    totalPages += count;
  }

  if (stripMetadata) {
    mergedDoc.setTitle("");
    mergedDoc.setAuthor("");
    mergedDoc.setSubject("");
    mergedDoc.setKeywords([]);
    mergedDoc.setProducer("Digito");
    mergedDoc.setCreator("Digito");
  }

  const outputBytes = await mergedDoc.save({ useObjectStreams: true });
  return {
    outputBytes,
    totalPages,
    sourceCount: inputs.length,
  };
}
