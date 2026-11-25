export interface RedactionBox {
  id: string;
  pageNumber: number; // 1-based
  x: number;
  y: number;
  width: number;
  height: number;
  label?: "NIK" | "DOB" | "ADDRESS" | "NPWP" | "EMAIL" | "PHONE" | "CUSTOM" | string;
  targetText?: string; // Optional exact text string to scrub from underlying content streams
}

export interface WatermarkConfig {
  text: string;
  recipient?: string;
  purpose?: string;
  date?: string;
  style?: "diagonal" | "centered" | "repeated";
  position?: "center" | "top" | "bottom" | "tiled";
  isDiagonal: boolean;
  isRepeated: boolean;
  rotation?: number; // Custom rotation in degrees (-90 to +90)
  opacity: number; // 0.1 to 1.0
  fontSize: number;
  color: "gray" | "red" | "blue" | "black";
}

export interface ProtectionOptions {
  watermark?: WatermarkConfig;
  redactions?: RedactionBox[];
  sanitizeMetadata?: boolean;
  scrubUnderlyingContent?: boolean; // Truly scrubs underlying text from content streams
}

export interface ProtectionResult {
  outputBytes: Uint8Array;
  mimeType: string;
  appliedWatermark: boolean;
  redactionCount: number;
  scrubbedStreamCount?: number;
  guarantees: string[];
}
