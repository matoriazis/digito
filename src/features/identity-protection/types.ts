export interface RedactionBox {
  id: string;
  pageNumber: number; // 1-based
  x: number;
  y: number;
  width: number;
  height: number;
  label?: "NIK" | "DOB" | "ADDRESS" | "CUSTOM";
}

export interface WatermarkConfig {
  text: string;
  recipient?: string;
  purpose?: string;
  date?: string;
  isDiagonal: boolean;
  isRepeated: boolean;
  opacity: number; // 0.1 to 1.0
  fontSize: number;
  color: "gray" | "red" | "blue" | "black";
}

export interface ProtectionOptions {
  watermark?: WatermarkConfig;
  redactions?: RedactionBox[];
  sanitizeMetadata?: boolean;
}

export interface ProtectionResult {
  outputBytes: Uint8Array;
  mimeType: string;
  appliedWatermark: boolean;
  redactionCount: number;
  guarantees: string[];
}
