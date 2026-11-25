import { PDFDocument, degrees } from "pdf-lib";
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

export interface SplitPdfResult {
  outputBytes: Uint8Array;
  extractedPages: number[];
  totalPages: number;
}

export interface RotatePdfResult {
  outputBytes: Uint8Array;
  pageCount: number;
  rotatedCount: number;
}

export interface ImageToPdfInput {
  name: string;
  bytes: Uint8Array;
  kind: "png" | "jpeg" | "webp";
}

export interface ImagesToPdfResult {
  outputBytes: Uint8Array;
  pageCount: number;
}

/**
 * Parse a human-friendly 1-based page range string such as "1-3, 5, 7-8"
 * into sorted, deduplicated 0-based page indices.
 */
export function parsePageRange(rangeText: string, maxPages: number): number[] {
  const cleaned = rangeText.trim();
  if (!cleaned) {
    throw new Error("Please enter page numbers (e.g. 1-3, 5).");
  }

  const indices = new Set<number>();
  const parts = cleaned.split(",");

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.includes("-")) {
      const [startStr, endStr] = part.split("-").map((s) => s.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > maxPages) {
        throw new Error(`Invalid page range "${part}". Valid pages are 1 to ${maxPages}.`);
      }
      for (let p = start; p <= end; p++) {
        indices.add(p - 1);
      }
    } else {
      const p = Number(part);
      if (!Number.isInteger(p) || p < 1 || p > maxPages) {
        throw new Error(`Invalid page number "${part}". Valid pages are 1 to ${maxPages}.`);
      }
      indices.add(p - 1);
    }
  }

  if (indices.size === 0) {
    throw new Error("No valid pages selected.");
  }

  return Array.from(indices).sort((a, b) => a - b);
}

/**
 * Extract selected pages (e.g. "1-3, 5") from a PDF into a new PDF document.
 */
export async function splitPdfDocument(
  pdfBytes: Uint8Array,
  rangeText: string,
  stripMetadata = true
): Promise<SplitPdfResult> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const maxPages = srcDoc.getPageCount();
  const pageIndices = parsePageRange(rangeText, maxPages);

  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(srcDoc, pageIndices);
  for (const page of copied) {
    outDoc.addPage(page);
  }

  if (stripMetadata) {
    outDoc.setTitle("");
    outDoc.setAuthor("");
    outDoc.setSubject("");
    outDoc.setKeywords([]);
    outDoc.setProducer("Digito");
    outDoc.setCreator("Digito");
  }

  const outputBytes = await outDoc.save({ useObjectStreams: true });
  return {
    outputBytes,
    extractedPages: pageIndices.map((i) => i + 1),
    totalPages: copied.length,
  };
}

/**
 * Rotate all or selected pages of a PDF by 90, 180, or 270 degrees clockwise.
 */
export async function rotatePdfPages(
  pdfBytes: Uint8Array,
  angle: 90 | 180 | 270,
  rangeText?: string,
  stripMetadata = true
): Promise<RotatePdfResult> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const pages = pdfDoc.getPages();
  const maxPages = pages.length;

  const targetIndices =
    rangeText && rangeText.trim().length > 0
      ? parsePageRange(rangeText, maxPages)
      : pages.map((_, idx) => idx);

  for (const idx of targetIndices) {
    const page = pages[idx];
    const current = page.getRotation().angle;
    page.setRotation(degrees((current + angle) % 360));
  }

  if (stripMetadata) {
    pdfDoc.setTitle("");
    pdfDoc.setAuthor("");
    pdfDoc.setSubject("");
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer("Digito");
    pdfDoc.setCreator("Digito");
  }

  const outputBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    outputBytes,
    pageCount: maxPages,
    rotatedCount: targetIndices.length,
  };
}

/**
 * Convert WebP bytes to PNG via canvas in browser so pdf-lib can embed it.
 */
async function convertWebpToPng(webpBytes: Uint8Array): Promise<Uint8Array> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    throw new Error("WebP to PDF conversion requires a browser environment.");
  }
  const blob = new Blob([webpBytes as unknown as BlobPart], { type: "image/webp" });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(bitmap, 0, 0);
  const pngBlob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed."))), "image/png")
  );
  return new Uint8Array(await pngBlob.arrayBuffer());
}

/**
 * Convert one or more images (JPG, PNG, WebP) into a single clean PDF document.
 * Each image is placed cleanly on its own page sized to fit A4 or original aspect ratio.
 */
export async function imagesToPdf(
  images: ImageToPdfInput[],
  pageSizeMode: "fit" | "a4" = "a4",
  stripMetadata = true
): Promise<ImagesToPdfResult> {
  if (!images || images.length === 0) {
    throw new Error("Please select at least 1 image.");
  }
  if (images.length > MAX_TOTAL_PAGES) {
    throw new Error(`Maximum ${MAX_TOTAL_PAGES} images supported at once.`);
  }

  const pdfDoc = await PDFDocument.create();

  for (const img of images) {
    let embedded;
    if (img.kind === "jpeg") {
      embedded = await pdfDoc.embedJpg(img.bytes);
    } else if (img.kind === "png") {
      embedded = await pdfDoc.embedPng(img.bytes);
    } else {
      const pngBytes = await convertWebpToPng(img.bytes);
      embedded = await pdfDoc.embedPng(pngBytes);
    }

    const { width: imgW, height: imgH } = embedded.scale(1);

    if (pageSizeMode === "fit") {
      const page = pdfDoc.addPage([imgW, imgH]);
      page.drawImage(embedded, { x: 0, y: 0, width: imgW, height: imgH });
    } else {
      // A4 portrait or landscape based on image orientation, with 24pt margin
      const isLandscape = imgW > imgH;
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const margin = 24;
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      const scale = Math.min(maxW / imgW, maxH / imgH, 1);
      const drawW = imgW * scale;
      const drawH = imgH * scale;

      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  if (stripMetadata) {
    pdfDoc.setTitle("");
    pdfDoc.setAuthor("");
    pdfDoc.setSubject("");
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer("Digito");
    pdfDoc.setCreator("Digito");
  }

  const outputBytes = await pdfDoc.save({ useObjectStreams: true });
  return {
    outputBytes,
    pageCount: images.length,
  };
}
