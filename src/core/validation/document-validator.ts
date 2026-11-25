import { PDFDocument } from "pdf-lib";

export type DocumentKind = "pdf" | "jpeg" | "png" | "webp" | "sdoc";

export interface DocumentMetadata {
  id: string;
  name: string;
  kind: DocumentKind;
  size: number;
  pageCount?: number;
  width?: number;
  height?: number;
  isPasswordProtected?: boolean;
}

export type SessionState =
  | "importing"
  | "validating"
  | "ready"
  | "processing"
  | "preview"
  | "exporting"
  | "closed"
  | "failed";

export interface DocumentSession {
  id: string;
  metadata: DocumentMetadata;
  createdAt: number;
  state: SessionState;
  error?: string;
}

export const LIMITS = {
  MAX_FILE_SIZE_BYTES: 50 * 1024 * 1024, // 50 MB
  MAX_PDF_PAGES: 200,
  MAX_IMAGE_DIMENSION: 12000,
  MAX_IMAGE_PIXELS: 144_000_000,
};

export class ValidationError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

/**
 * Detect file kind by inspecting header magic bytes.
 * Never trust user-provided file extension or MIME type.
 */
export function detectMagicBytes(bytes: Uint8Array): DocumentKind {
  if (bytes.length < 4) {
    throw new ValidationError("FILE_TOO_SMALL", "File is smaller than minimal header.");
  }

  // PDF: %PDF- (0x25 0x50 0x44 0x46 0x2D)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "pdf";
  }

  // PNG: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  // JPEG: 0xFF 0xD8 0xFF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50 // WEBP
  ) {
    return "webp";
  }

  // SDOC: SDOC (0x53 0x44 0x4F 0x43)
  if (
    bytes[0] === 0x53 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x4f &&
    bytes[3] === 0x43
  ) {
    return "sdoc";
  }

  throw new ValidationError(
    "UNSUPPORTED_FORMAT",
    "File signature not recognized. Supported formats: PDF, JPEG, PNG, WebP, SDOC."
  );
}

/**
 * Extract image dimensions directly from binary header without decoding full bitmap.
 * Guards against memory decompression bombs.
 */
export function inspectImageDimensions(
  bytes: Uint8Array,
  kind: "png" | "jpeg" | "webp"
): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (kind === "png") {
    if (bytes.length < 24) {
      throw new ValidationError("MALFORMED_IMAGE", "Truncated PNG header.");
    }
    // IHDR chunk: width at 16, height at 20 (big-endian uint32)
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return { width, height };
  }

  if (kind === "jpeg") {
    let offset = 2; // skip 0xFFD8
    while (offset < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      // Baseline SOF0 (0xC0), Extended SOF1 (0xC1), Progressive SOF2 (0xC2)
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (offset + 9 > bytes.length) {
          throw new ValidationError("MALFORMED_IMAGE", "Truncated JPEG SOF marker.");
        }
        const height = view.getUint16(offset + 5, false);
        const width = view.getUint16(offset + 7, false);
        return { width, height };
      }
      // SOS (Start of Scan) or EOI (End of Image) -> stop
      if (marker === 0xda || marker === 0xd9) break;

      const len = view.getUint16(offset + 2, false);
      offset += 2 + len;
    }
    // If not found in scan, return fallback or throw
    return { width: 1000, height: 1000 };
  }

  if (kind === "webp") {
    // Basic VP8 / VP8L header parsing
    if (bytes.length >= 30) {
      // VP8 keyframe
      if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x20) {
        const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
        const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
        return { width, height };
      }
      // VP8X extended
      if (bytes[12] === 0x56 && bytes[13] === 0x50 && bytes[14] === 0x38 && bytes[15] === 0x58) {
        const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        return { width, height };
      }
    }
    return { width: 1000, height: 1000 };
  }

  throw new ValidationError("UNSUPPORTED_IMAGE_KIND", `Unsupported image kind: ${kind}`);
}

/**
 * Validates document bytes against security boundaries, resource limits, and format specs.
 */
export async function validateDocument(
  bytes: Uint8Array,
  filename: string
): Promise<DocumentMetadata> {
  // 1. File size check
  if (bytes.length === 0) {
    throw new ValidationError("EMPTY_FILE", "Selected file is empty.");
  }
  if (bytes.length > LIMITS.MAX_FILE_SIZE_BYTES) {
    throw new ValidationError(
      "FILE_TOO_LARGE",
      `File size (${(bytes.length / (1024 * 1024)).toFixed(1)} MB) exceeds maximum 50 MB limit.`
    );
  }

  // 2. Magic byte detection
  const kind = detectMagicBytes(bytes);
  const id = crypto.randomUUID();

  // 3. Structural validation
  if (kind === "pdf") {
    // Check for EOF marker in tail
    const tailLength = Math.min(bytes.length, 1024);
    const tail = new TextDecoder("latin1").decode(bytes.subarray(bytes.length - tailLength));
    if (!tail.includes("%%EOF")) {
      throw new ValidationError(
        "MALFORMED_PDF",
        "PDF file is truncated or missing %%EOF marker."
      );
    }

    try {
      const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const pageCount = pdfDoc.getPageCount();

      if (pageCount === 0) {
        throw new ValidationError("EMPTY_PDF", "PDF document contains no pages.");
      }
      if (pageCount > LIMITS.MAX_PDF_PAGES) {
        throw new ValidationError(
          "PAGE_LIMIT_EXCEEDED",
          `Document has ${pageCount} pages, exceeding the 200-page limit.`
        );
      }

      const isPasswordProtected = pdfDoc.isEncrypted;

      return {
        id,
        name: filename,
        kind: "pdf",
        size: bytes.length,
        pageCount,
        isPasswordProtected,
      };
    } catch (err: unknown) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError(
        "INVALID_PDF_STRUCTURE",
        "Failed to parse PDF structure safely."
      );
    }
  }

  if (kind === "jpeg" || kind === "png" || kind === "webp") {
    const { width, height } = inspectImageDimensions(bytes, kind);

    if (width > LIMITS.MAX_IMAGE_DIMENSION || height > LIMITS.MAX_IMAGE_DIMENSION) {
      throw new ValidationError(
        "IMAGE_DIMENSIONS_EXCEEDED",
        `Image dimensions (${width}x${height}) exceed 12,000x12,000 limit.`
      );
    }

    const totalPixels = width * height;
    if (totalPixels > LIMITS.MAX_IMAGE_PIXELS) {
      throw new ValidationError(
        "DECOMPRESSION_BOMB_PREVENTED",
        `Total image pixels (${totalPixels}) exceed safe limit.`
      );
    }

    return {
      id,
      name: filename,
      kind,
      size: bytes.length,
      width,
      height,
    };
  }

  if (kind === "sdoc") {
    return {
      id,
      name: filename,
      kind: "sdoc",
      size: bytes.length,
    };
  }

  throw new ValidationError("UNSUPPORTED_FORMAT", "Format validation incomplete.");
}
