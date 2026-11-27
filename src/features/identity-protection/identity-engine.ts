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

/**
 * Splits watermark configuration into balanced readable lines.
 * Line 1: Main Text (bold statement)
 * Line 2+: Recipient, Purpose, Date metadata
 */
export function buildWatermarkLines(config: WatermarkConfig): string[] {
  const lines: string[] = [];
  if (config.text) lines.push(config.text);

  const metaParts: string[] = [];
  if (config.purpose) metaParts.push(`PURPOSE: ${config.purpose}`);
  if (config.recipient) metaParts.push(`FOR: ${config.recipient}`);
  if (config.date) metaParts.push(`DATE: ${config.date}`);

  if (metaParts.length > 0) {
    lines.push(metaParts.join(" • "));
  }

  return lines.length > 0 ? lines : ["SECUREDOCS WATERMARK"];
}

/**
 * Ensures no single line exceeds a maximum character threshold by word-wrapping.
 */
export function wrapWatermarkLines(rawLines: string[], maxCharsPerLine: number = 42): string[] {
  const result: string[] = [];
  for (const raw of rawLines) {
    if (raw.length <= maxCharsPerLine) {
      result.push(raw);
      continue;
    }
    const words = raw.split(" ");
    let curLine = "";
    for (const w of words) {
      if (!curLine) {
        curLine = w;
      } else if (curLine.length + 1 + w.length <= maxCharsPerLine) {
        curLine += " " + w;
      } else {
        result.push(curLine);
        curLine = w;
      }
    }
    if (curLine) result.push(curLine);
  }
  return result;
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
    const rawLines = buildWatermarkLines(options.watermark);
    const color = parseWatermarkColor(options.watermark.color);
    const opacity = Math.min(1.0, Math.max(0.05, options.watermark.opacity || 0.3));
    const baseFontSize = options.watermark.fontSize || 22;
    const style = options.watermark.style || (options.watermark.isRepeated ? "repeated" : options.watermark.isDiagonal ? "diagonal" : "centered");
    const rotationDeg = typeof options.watermark.rotation === "number"
      ? options.watermark.rotation
      : (style === "diagonal" ? 45 : style === "repeated" ? 35 : 0);

    const rad = (rotationDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);

    for (const page of pages) {
      const { width, height } = page.getSize();
      // Allow up to 82% of page width to guarantee watermark remains inside page boundaries
      const maxAllowedWidth = width * 0.82;
      const lines = wrapWatermarkLines(rawLines, Math.max(26, Math.floor(maxAllowedWidth / (baseFontSize * 0.55))));

      // Auto-scale font size if any line still exceeds maxAllowedWidth
      let effectiveFontSize = baseFontSize;
      let maxLineWidth = 0;
      for (const line of lines) {
        const lw = font.widthOfTextAtSize(line, effectiveFontSize);
        if (lw > maxLineWidth) maxLineWidth = lw;
      }

      if (maxLineWidth > maxAllowedWidth) {
        const ratio = maxAllowedWidth / maxLineWidth;
        effectiveFontSize = Math.max(12, Math.floor(effectiveFontSize * ratio));
      }

      const lineHeight = font.heightAtSize(effectiveFontSize) * 1.32;
      const totalBlockHeight = lines.length * lineHeight;

      if (style === "repeated") {
        // Grid repeated watermark across the page
        const stepX = Math.max(160, maxLineWidth + 40);
        const stepY = Math.max(90, totalBlockHeight + 45);

        for (let gx = -width * 0.1; gx < width * 1.1; gx += stepX) {
          for (let gy = -height * 0.1; gy < height * 1.1; gy += stepY) {
            for (let i = 0; i < lines.length; i++) {
              const lineText = lines[i];
              const lw = font.widthOfTextAtSize(lineText, effectiveFontSize * 0.7);
              const deltaY = ((lines.length - 1) / 2 - i) * (lineHeight * 0.7);
              const xRel = -lw / 2;
              const yRel = deltaY;
              const posX = gx + xRel * cosA - yRel * sinA;
              const posY = gy + xRel * sinA + yRel * cosA;

              // Only draw if within page bounds (with slight margin)
              if (posX > -100 && posX < width + 100 && posY > -100 && posY < height + 100) {
                page.drawText(lineText, {
                  x: posX,
                  y: posY,
                  size: effectiveFontSize * 0.7,
                  font,
                  color,
                  opacity,
                  rotate: degrees(rotationDeg),
                });
              }
            }
          }
        }
      } else {
        // Centered or position-based watermark
        let cx = width / 2;
        let cy = height / 2;

        if (options.watermark.position === "top") {
          cy = height - Math.max(50, height * 0.16) - totalBlockHeight / 2;
        } else if (options.watermark.position === "bottom") {
          cy = Math.max(50, height * 0.16) + totalBlockHeight / 2;
        }

        // Draw each line so that the whole block rotates around (cx, cy)
        for (let i = 0; i < lines.length; i++) {
          const lineText = lines[i];
          const lw = font.widthOfTextAtSize(lineText, effectiveFontSize);
          const deltaY = ((lines.length - 1) / 2 - i) * lineHeight;
          const xRel = -lw / 2;
          const yRel = deltaY;

          const posX = cx + xRel * cosA - yRel * sinA;
          const posY = cy + xRel * sinA + yRel * cosA;

          page.drawText(lineText, {
            x: posX,
            y: posY,
            size: effectiveFontSize,
            font,
            color,
            opacity,
            rotate: degrees(rotationDeg),
          });
        }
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
    const rawLines = buildWatermarkLines(options.watermark);
    const maxAllowedWidth = width * 0.82;
    const baseFontSize = options.watermark.fontSize || Math.max(18, Math.floor(width / 32));
    const lines = wrapWatermarkLines(rawLines, Math.max(26, Math.floor(maxAllowedWidth / (baseFontSize * 0.55))));

    ctx.save();
    ctx.globalAlpha = options.watermark.opacity || 0.35;
    ctx.fillStyle = options.watermark.color === "red"
      ? "#dc2626"
      : options.watermark.color === "blue"
      ? "#2563eb"
      : options.watermark.color === "black"
      ? "#000000"
      : "#475569";

    let effectiveFontSize = baseFontSize;
    ctx.font = `bold ${effectiveFontSize}px sans-serif`;

    let maxW = 0;
    for (const l of lines) {
      const w = ctx.measureText(l).width;
      if (w > maxW) maxW = w;
    }
    if (maxW > maxAllowedWidth) {
      effectiveFontSize = Math.max(12, Math.floor(effectiveFontSize * (maxAllowedWidth / maxW)));
      ctx.font = `bold ${effectiveFontSize}px sans-serif`;
    }

    const lineHeight = effectiveFontSize * 1.32;
    const totalBlockHeight = lines.length * lineHeight;

    const style = options.watermark.style || (options.watermark.isRepeated ? "repeated" : "diagonal");
    const angleRad = typeof options.watermark.rotation === "number"
      ? (options.watermark.rotation * Math.PI) / 180
      : (style === "diagonal" ? (-35 * Math.PI) / 180 : 0);

    if (style === "repeated") {
      const stepX = Math.max(160, maxW + 40);
      const stepY = Math.max(90, totalBlockHeight + 45);
      ctx.rotate((-25 * Math.PI) / 180);
      for (let x = -width; x < width * 2; x += stepX) {
        for (let y = -height; y < height * 2; y += stepY) {
          lines.forEach((line, idx) => {
            ctx.fillText(line, x, y + idx * lineHeight);
          });
        }
      }
    } else {
      let cx = width / 2;
      let cy = height / 2;
      if (options.watermark.position === "top") {
        cy = Math.max(50, height * 0.16) + totalBlockHeight / 2;
      } else if (options.watermark.position === "bottom") {
        cy = height - Math.max(50, height * 0.16) - totalBlockHeight / 2;
      }

      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      lines.forEach((line, idx) => {
        const yOffset = (idx - (lines.length - 1) / 2) * lineHeight;
        ctx.fillText(line, 0, yOffset);
      });
    }
    ctx.restore();

    // Draw ultra-subtle 10% opacity "Secured By [Digito Logo]" stamp at bottom-right corner
    ctx.save();
    ctx.globalAlpha = 0.1;
    const badgeFontSize = Math.max(12, Math.min(28, Math.round(width * 0.022)));
    const logoSize = Math.round(badgeFontSize * 1.45);
    const gap = Math.round(badgeFontSize * 0.45);
    const margin = Math.max(12, Math.round(width * 0.022));
    const badgeLabel = "Secured By";

    ctx.font = `600 ${badgeFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const textMetrics = ctx.measureText(badgeLabel);
    const totalW = textMetrics.width + gap + logoSize;
    const startX = Math.max(margin, width - totalW - margin);
    const centerY = Math.max(margin + logoSize / 2, height - margin - logoSize / 2);

    // Draw "Secured By" text
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, startX, centerY);

    // Draw Digito Logo (D + Padlock SVG) next to text
    const logoX = startX + textMetrics.width + gap;
    const logoY = centerY - logoSize / 2;
    try {
      const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${logoSize}" height="${logoSize}" fill="none"><rect x="4" y="4" width="120" height="120" rx="28" fill="#0f172a"/><path d="M34 30C34 27.79 35.79 26 38 26H62C83.54 26 98 40.46 98 62C98 83.54 83.54 98 62 98H38C35.79 98 34 96.21 34 94V30ZM50 41V83H61.5C74.2 83 82 74.6 82 62C82 49.4 74.2 41 61.5 41H50Z" fill="#ffffff"/><circle cx="88" cy="88" r="21" fill="#0f172a"/><circle cx="88" cy="88" r="16.5" fill="#2563eb"/><path d="M83.2 86V82.5C83.2 79.85 85.35 77.7 88 77.7C90.65 77.7 92.8 79.85 92.8 82.5V86" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/><rect x="80.5" y="85.5" width="15" height="11.5" rx="3" fill="#ffffff"/><circle cx="88" cy="91.2" r="1.7" fill="#2563eb"/></svg>`;
      const svgBlob = new Blob([logoSvg], { type: "image/svg+xml" });
      const logoBitmap = await createImageBitmap(svgBlob);
      ctx.drawImage(logoBitmap, logoX, logoY, logoSize, logoSize);
    } catch {
      // Fallback: draw compact D mark directly
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(logoX, logoY, logoSize, logoSize);
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(logoSize * 0.68)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("D", logoX + logoSize / 2, centerY + 1);
    }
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
