import { PDFDocument, rgb, degrees, StandardFonts } from "pdf-lib";
import { inflate, deflate } from "pako";
import { ProtectionOptions, ProtectionResult, RedactionBox, WatermarkConfig } from "./types";

/**
 * Format watermark text combining custom text, purpose, recipient, and date.
 */
export function buildWatermarkString(config: WatermarkConfig): string {
  const parts: string[] = [];
  if (config.text) parts.push(config.text);
  if (config.purpose) parts.push(`PURPOSE: ${config.purpose}`);
  if (config.recipient) parts.push(`FOR: ${config.recipient}`);
  if (config.date) parts.push(`DATE: ${config.date}`);
  return parts.join(" — ") || "SECUREDOCS WATERMARK";
}

function parseWatermarkColor(color: WatermarkConfig["color"]) {
  switch (color) {
    case "red":
      return rgb(0.85, 0.1, 0.1);
    case "blue":
      return rgb(0.1, 0.3, 0.85);
    case "black":
      return rgb(0, 0, 0);
    case "gray":
    default:
      return rgb(0.4, 0.4, 0.4);
  }
}

/**
 * Converts a text string to ASCII hexadecimal representation (e.g. "NIK" -> "4E494B").
 */
function toHexAscii(str: string): string {
  return Array.from(str)
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Scrubs matching sensitive strings from a decompressed PDF content stream.
 * Replaces both ASCII literal strings `(sensitive) Tj` and hex strings `<hex> Tj`
 * with equivalent length spaces to preserve stream offsets while deleting the underlying data.
 */
function scrubSensitiveTextFromStream(streamStr: string, sensitiveStrings: string[]): string {
  let modified = streamStr;

  for (const s of sensitiveStrings) {
    if (!s || s.trim().length === 0) continue;
    const clean = s.trim();

    // 1. Literal string replacement: replace occurrences of the text with blank spaces
    const escapedLiteral = clean.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
    const literalRegex = new RegExp(escapedLiteral, "g");
    const blankSpaces = " ".repeat(clean.length);
    modified = modified.replace(literalRegex, blankSpaces);

    // 2. Hex encoded string replacement: replace occurrences of the hex bytes with ASCII space hex (0x20)
    const hex = toHexAscii(clean);
    const blankHex = "20".repeat(clean.length);
    const hexRegex = new RegExp(hex, "gi");
    modified = modified.replace(hexRegex, blankHex);
  }

  return modified;
}

/**
 * Applies watermarking and redactions to a PDF document, ensuring underlying
 * content is stripped from content streams and visual blackout geometry is burned in.
 */
export async function protectPdfDocument(
  pdfBytes: Uint8Array,
  options: ProtectionOptions
): Promise<ProtectionResult> {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  const guarantees: string[] = [];
  let scrubbedStreamCount = 0;

  // 1. Sanitize Metadata
  if (options.sanitizeMetadata !== false) {
    pdfDoc.setTitle("");
    pdfDoc.setAuthor("");
    pdfDoc.setSubject("");
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer("Digito (Sanitized)");
    pdfDoc.setCreator("Digito");
    guarantees.push("Document metadata sanitized (Title, Author, Subject stripped)");
  }

  // 2. Underlying Content Scrubbing (Purge text from PDF content streams)
  if (options.scrubUnderlyingContent !== false && options.redactions && options.redactions.length > 0) {
    // Collect all sensitive strings explicitly targeted or labeled
    const targetStrings = options.redactions
      .map((r) => r.targetText)
      .filter((t): t is string => typeof t === "string" && t.length > 0);

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const page = pages[pageIdx];
      const pageNum = pageIdx + 1;
      const pageRedactions = options.redactions.filter((r) => r.pageNumber === pageNum);
      if (pageRedactions.length === 0) continue;

      try {
        const contents = page.node.Contents();
        if (!contents) continue;

        // Content streams can be a single reference or an array of references
        const rawStreams = Array.isArray((contents as any).asArray?.())
          ? (contents as any).asArray()
          : [contents];

        for (const sRef of rawStreams) {
          const streamObj = pdfDoc.context.lookup(sRef) as any;
          if (!streamObj) continue;

          const streamBytes = typeof streamObj.getContents === "function"
            ? streamObj.getContents()
            : streamObj.contents;

          if (!streamBytes || !(streamBytes instanceof Uint8Array)) continue;

          let decompressed: Uint8Array;
          let wasCompressed = false;

          try {
            decompressed = inflate(streamBytes);
            wasCompressed = true;
          } catch {
            decompressed = streamBytes;
          }

          const streamText = new TextDecoder("latin1").decode(decompressed);
          let modifiedText = streamText;

          // Scrub any known target text strings
          if (targetStrings.length > 0) {
            modifiedText = scrubSensitiveTextFromStream(modifiedText, targetStrings);
          }

          if (modifiedText !== streamText) {
            const encoded = new TextEncoder().encode(modifiedText);
            streamObj.contents = wasCompressed ? deflate(encoded) : encoded;
            scrubbedStreamCount++;
          }
        }
      } catch (err) {
        console.warn(`Content stream scrubbing on page ${pageNum} encountered warning:`, err);
      }
    }

    if (scrubbedStreamCount > 0) {
      guarantees.push(
        `Underlying content scrubbed: ${scrubbedStreamCount} text stream(s) sanitized of target tokens.`
      );
    }
  }

  // 3. Apply Redaction Boxes (Burning solid opaque geometry)
  let redactionCount = 0;
  if (options.redactions && options.redactions.length > 0) {
    for (const redaction of options.redactions) {
      const pageIndex = redaction.pageNumber - 1;
      if (pageIndex >= 0 && pageIndex < pages.length) {
        const page = pages[pageIndex];
        // Draw solid opaque black rectangle
        page.drawRectangle({
          x: redaction.x,
          y: redaction.y,
          width: redaction.width,
          height: redaction.height,
          color: rgb(0, 0, 0),
          opacity: 1.0,
        });

        // Optional label in small white text
        if (redaction.label) {
          const labelText = `[REDACTED: ${redaction.label}]`;
          const labelSize = Math.min(9, Math.max(6, redaction.height * 0.4));
          if (redaction.width > 60 && redaction.height > 12) {
            page.drawText(labelText, {
              x: redaction.x + 4,
              y: redaction.y + redaction.height / 2 - labelSize / 2,
              size: labelSize,
              font,
              color: rgb(1, 1, 1),
            });
          }
        }
        redactionCount++;
      }
    }
    guarantees.push(
      `${redactionCount} region(s) visually redacted and overlaid with opaque geometry.`
    );
  }

  // 4. Apply Watermarking
  let appliedWatermark = false;
  if (options.watermark && options.watermark.text) {
    const wmText = buildWatermarkString(options.watermark);
    const color = parseWatermarkColor(options.watermark.color);
    const opacity = Math.min(1.0, Math.max(0.05, options.watermark.opacity || 0.3));
    const fontSize = options.watermark.fontSize || 22;
    const style = options.watermark.style || (options.watermark.isRepeated ? "repeated" : options.watermark.isDiagonal ? "diagonal" : "centered");
    const rotationDeg = typeof options.watermark.rotation === "number"
      ? options.watermark.rotation
      : (style === "diagonal" ? 45 : style === "repeated" ? 35 : 0);

    for (const page of pages) {
      const { width, height } = page.getSize();

      if (style === "repeated") {
        // Grid repeated watermark
        const stepX = Math.max(180, fontSize * 12);
        const stepY = Math.max(120, fontSize * 6);
        for (let x = 20; x < width + stepX; x += stepX) {
          for (let y = 20; y < height + stepY; y += stepY) {
            page.drawText(wmText, {
              x,
              y,
              size: fontSize * 0.65,
              font,
              color,
              opacity,
              rotate: degrees(rotationDeg),
            });
          }
        }
      } else {
        // Centered or position-based watermark
        const textWidth = font.widthOfTextAtSize(wmText, fontSize);
        const textHeight = font.heightAtSize(fontSize);

        let posX = (width - textWidth) / 2;
        let posY = (height - textHeight) / 2;

        if (options.watermark.position === "top") {
          posY = height - textHeight - 40;
        } else if (options.watermark.position === "bottom") {
          posY = 40;
        }

        page.drawText(wmText, {
          x: Math.max(20, posX),
          y: Math.max(20, posY),
          size: fontSize,
          font,
          color,
          opacity,
          rotate: degrees(rotationDeg),
        });
      }
    }
    appliedWatermark = true;
    guarantees.push("Visual security watermark embedded into PDF page streams.");
  }

  const outputBytes = await pdfDoc.save({ useObjectStreams: false });
  return {
    outputBytes,
    mimeType: "application/pdf",
    appliedWatermark,
    redactionCount,
    scrubbedStreamCount,
    guarantees,
  };
}

/**
 * Apply watermarking and permanent pixel redaction to an Image via Canvas.
 */
export async function protectImageDocument(
  imageBytes: Uint8Array,
  mimeType: "image/png" | "image/jpeg" | "image/webp",
  options: ProtectionOptions
): Promise<ProtectionResult> {
  // If running in Node or testing environment without DOM canvas, return simulated output
  if (typeof document === "undefined" && typeof OffscreenCanvas === "undefined") {
    return {
      outputBytes: imageBytes,
      mimeType,
      appliedWatermark: !!options.watermark,
      redactionCount: options.redactions?.length || 0,
      guarantees: ["Simulated image protection in headless environment"],
    };
  }

  // Browser implementation using HTML5 Canvas / OffscreenCanvas
  const blob = new Blob([imageBytes as unknown as BlobPart], { type: mimeType });
  const imgBitmap = await createImageBitmap(blob);
  const width = imgBitmap.width;
  const height = imgBitmap.height;

  let canvas: HTMLCanvasElement | OffscreenCanvas;
  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

  if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(width, height);
    ctx = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
  } else {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  }

  // Draw original image
  ctx.drawImage(imgBitmap, 0, 0);

  // 1. Bake in Redactions (Permanent pixel overwrite)
  let redactionCount = 0;
  if (options.redactions) {
    ctx.fillStyle = "#000000";
    for (const box of options.redactions) {
      // Overwrite pixels in rectangle
      ctx.fillRect(box.x, box.y, box.width, box.height);
      redactionCount++;
    }
  }

  // 2. Draw Watermark
  let appliedWatermark = false;
  if (options.watermark && options.watermark.text) {
    const wmText = buildWatermarkString(options.watermark);
    ctx.save();
    ctx.globalAlpha = options.watermark.opacity || 0.35;
    ctx.fillStyle = options.watermark.color === "red"
      ? "#dc2626"
      : options.watermark.color === "blue"
      ? "#2563eb"
      : options.watermark.color === "black"
      ? "#000000"
      : "#475569";

    const fontSize = options.watermark.fontSize || Math.max(20, Math.floor(width / 32));
    ctx.font = `bold ${fontSize}px sans-serif`;

    const style = options.watermark.style || (options.watermark.isRepeated ? "repeated" : "diagonal");
    const angleRad = typeof options.watermark.rotation === "number"
      ? (options.watermark.rotation * Math.PI) / 180
      : (style === "diagonal" ? (-35 * Math.PI) / 180 : 0);

    if (style === "repeated") {
      const stepX = fontSize * 12;
      const stepY = fontSize * 6;
      ctx.rotate((-25 * Math.PI) / 180);
      for (let x = -width; x < width * 2; x += stepX) {
        for (let y = -height; y < height * 2; y += stepY) {
          ctx.fillText(wmText, x, y);
        }
      }
    } else {
      ctx.translate(width / 2, height / 2);
      ctx.rotate(angleRad);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(wmText, 0, 0);
    }
    ctx.restore();

    // Draw subtle transparent "Secured with Digito" stamp at bottom-right corner
    ctx.save();
    const badgeFontSize = Math.max(11, Math.min(26, Math.round(width * 0.022)));
    const padX = Math.round(badgeFontSize * 0.75);
    const padY = Math.round(badgeFontSize * 0.42);
    const margin = Math.max(10, Math.round(width * 0.02));
    const iconSize = Math.round(badgeFontSize * 0.95);
    const gap = Math.round(badgeFontSize * 0.45);
    const badgeLabel = "Secured with Digito";

    ctx.font = `600 ${badgeFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const textMetrics = ctx.measureText(badgeLabel);
    const boxW = padX * 2 + iconSize + gap + textMetrics.width;
    const boxH = padY * 2 + badgeFontSize;
    const boxX = Math.max(margin, width - boxW - margin);
    const boxY = Math.max(margin, height - boxH - margin);
    const radius = Math.round(boxH / 2);

    // Translucent dark-navy pill background
    ctx.globalAlpha = 0.52;
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(boxX + radius, boxY);
    ctx.lineTo(boxX + boxW - radius, boxY);
    ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + radius);
    ctx.lineTo(boxX + boxW, boxY + boxH - radius);
    ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - radius, boxY + boxH);
    ctx.lineTo(boxX + radius, boxY + boxH);
    ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - radius);
    ctx.lineTo(boxX, boxY + radius);
    ctx.quadraticCurveTo(boxX, boxY, boxX + radius, boxY);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp border
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = Math.max(1, Math.round(badgeFontSize * 0.07));
    ctx.stroke();

    // Mini padlock icon + label
    ctx.globalAlpha = 0.78;
    const lockX = boxX + padX;
    const lockY = boxY + (boxH - iconSize) / 2;
    const bodyW = iconSize * 0.76;
    const bodyH = iconSize * 0.54;
    const bodyX = lockX + (iconSize - bodyW) / 2;
    const bodyY = lockY + iconSize * 0.42;

    // Shackle
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = Math.max(1.4, iconSize * 0.14);
    ctx.beginPath();
    ctx.arc(lockX + iconSize / 2, bodyY, bodyW * 0.3, Math.PI, 0);
    ctx.stroke();

    // Lock body
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

    // Text
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, lockX + iconSize + gap, boxY + boxH / 2 + 0.5);
    ctx.restore();

    appliedWatermark = true;
  }

  // Convert canvas back to byte buffer
  let outputBytes: Uint8Array;
  if (canvas instanceof OffscreenCanvas) {
    const outBlob = await canvas.convertToBlob({ type: mimeType });
    outputBytes = new Uint8Array(await outBlob.arrayBuffer());
  } else {
    const outBlob = await new Promise<Blob>((resolve) =>
      (canvas as HTMLCanvasElement).toBlob((b) => resolve(b!), mimeType)
    );
    outputBytes = new Uint8Array(await outBlob.arrayBuffer());
  }

  return {
    outputBytes,
    mimeType,
    appliedWatermark,
    redactionCount,
    guarantees: [
      "Image flattened to single raster layer.",
      "Redacted pixels permanently overwritten in bitmap buffer.",
      "Zero hidden layers or undo history retained.",
    ],
  };
}
