import * as pdfjsLib from "pdfjs-dist";

// Configure worker safely for browser/extension context
if (typeof window !== "undefined") {
  try {
    // In Vite, pdfjs worker can be referenced via URL or disabled for main-thread execution
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  } catch {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "";
  }
}

export { pdfjsLib };
