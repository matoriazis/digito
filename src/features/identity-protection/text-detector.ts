import { pdfjsLib } from "../../core/pdf/pdfjs-init";
import { RedactionBox } from "./types";

export interface DetectedSensitiveItem {
  id: string;
  type: "NIK" | "DOB" | "EMAIL" | "PHONE" | "NPWP" | "CUSTOM";
  label: string;
  value: string;
  pageNumber: number;
  box: RedactionBox;
}

// Regex patterns for sensitive data
const PATTERNS = {
  // Indonesian NIK: 16 digits
  NIK: /\b\d{16}\b/g,
  // Indonesian NPWP: 15 or 16 digits, or formatted 00.000.000.0-000.000
  NPWP: /\b\d{2}\.\d{3}\.\d{3}\.\d{1}-\d{3}\.\d{3}\b|\b\d{15,16}\b/g,
  // Date of birth: DD-MM-YYYY, DD/MM/YYYY, or YYYY-MM-DD
  DOB: /\b\d{2}[-/.]\d{2}[-/.]\d{4}\b|\b\d{4}[-/.]\d{2}[-/.]\d{2}\b/g,
  // Email address
  EMAIL: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  // Phone numbers (Indonesian and standard international)
  PHONE: /(?:\+62|62|0)8[1-9][0-9]{7,10}\b|\b\+?[0-9]{10,14}\b/g,
};

/**
 * Automatically scan a PDF document for sensitive information patterns
 * and return candidate redaction boxes with page coordinates.
 */
export async function detectSensitiveInformationFromPdf(
  pdfBytes: Uint8Array
): Promise<DetectedSensitiveItem[]> {
  const detected: DetectedSensitiveItem[] = [];

  try {
    const loadingTask = pdfjsLib.getDocument({
      data: pdfBytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
    });
    const pdfDoc = await loadingTask.promise;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      for (const item of textContent.items) {
        if (!("str" in item) || !item.str.trim()) continue;

        const text = item.str;
        const transform = item.transform; // [scaleX, skewY, skewX, scaleY, tx, ty]
        const x = Math.max(0, Math.round(transform[4]));
        const y = Math.max(0, Math.round(transform[5]));
        const width = Math.max(30, Math.round(item.width || 80));
        const height = Math.max(12, Math.round(item.height || 14));

        // Check NIK
        PATTERNS.NIK.lastIndex = 0;
        let match = PATTERNS.NIK.exec(text);
        if (match) {
          detected.push({
            id: `nik-${pageNum}-${detected.length}`,
            type: "NIK",
            label: "NIK (Indonesian National ID)",
            value: match[0],
            pageNumber: pageNum,
            box: {
              id: crypto.randomUUID(),
              pageNumber: pageNum,
              x: Math.max(0, x - 2),
              y: Math.max(0, y - 2),
              width: width + 4,
              height: height + 4,
              label: "NIK",
            },
          });
          continue;
        }

        // Check NPWP
        PATTERNS.NPWP.lastIndex = 0;
        match = PATTERNS.NPWP.exec(text);
        if (match) {
          detected.push({
            id: `npwp-${pageNum}-${detected.length}`,
            type: "NPWP",
            label: "NPWP (Tax ID)",
            value: match[0],
            pageNumber: pageNum,
            box: {
              id: crypto.randomUUID(),
              pageNumber: pageNum,
              x: Math.max(0, x - 2),
              y: Math.max(0, y - 2),
              width: width + 4,
              height: height + 4,
              label: "NPWP",
            },
          });
          continue;
        }

        // Check DOB / Dates
        PATTERNS.DOB.lastIndex = 0;
        match = PATTERNS.DOB.exec(text);
        if (match) {
          detected.push({
            id: `dob-${pageNum}-${detected.length}`,
            type: "DOB",
            label: "Date / Date of Birth",
            value: match[0],
            pageNumber: pageNum,
            box: {
              id: crypto.randomUUID(),
              pageNumber: pageNum,
              x: Math.max(0, x - 2),
              y: Math.max(0, y - 2),
              width: width + 4,
              height: height + 4,
              label: "DOB",
            },
          });
          continue;
        }

        // Check Email
        PATTERNS.EMAIL.lastIndex = 0;
        match = PATTERNS.EMAIL.exec(text);
        if (match) {
          detected.push({
            id: `email-${pageNum}-${detected.length}`,
            type: "EMAIL",
            label: "Email Address",
            value: match[0],
            pageNumber: pageNum,
            box: {
              id: crypto.randomUUID(),
              pageNumber: pageNum,
              x: Math.max(0, x - 2),
              y: Math.max(0, y - 2),
              width: width + 4,
              height: height + 4,
              label: "EMAIL",
            },
          });
          continue;
        }

        // Check Phone
        PATTERNS.PHONE.lastIndex = 0;
        match = PATTERNS.PHONE.exec(text);
        if (match) {
          detected.push({
            id: `phone-${pageNum}-${detected.length}`,
            type: "PHONE",
            label: "Phone Number",
            value: match[0],
            pageNumber: pageNum,
            box: {
              id: crypto.randomUUID(),
              pageNumber: pageNum,
              x: Math.max(0, x - 2),
              y: Math.max(0, y - 2),
              width: width + 4,
              height: height + 4,
              label: "PHONE",
            },
          });
          continue;
        }
      }
    }
  } catch (err) {
    console.warn("PDF sensitive text detection encountered an issue:", err);
  }

  return detected;
}
