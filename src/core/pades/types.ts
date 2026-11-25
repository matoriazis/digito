export type IntegrityStatus = "valid" | "modified" | "invalid" | "unknown";

export type SignerTrustStatus = "trusted" | "self_signed" | "untrusted" | "unknown";

export type CertificateStatus =
  | "valid"
  | "expired"
  | "revoked"
  | "untrusted"
  | "not_checked"
  | "not_applicable";

export type TimestampStatus = "trusted" | "untrusted" | "missing" | "not_checked";

export interface SignatureVerificationResult {
  documentIntegrity: IntegrityStatus;
  signerIdentity: SignerTrustStatus;
  certificateStatus: CertificateStatus;
  timestampStatus: TimestampStatus;
  signatureAlgorithm: string;
  signedAt?: string;
  signerName?: string;
  fingerprint?: string;
  byteRange?: number[];
  revisionCount?: number;
  warnings: string[];
  errors: string[];
}

export type TamperDecision =
  | "pass"
  | "pass_with_warnings"
  | "unsigned_visual_marks"
  | "post_signature_modification"
  | "signature_invalid"
  | "suspicious_overlay"
  | "indeterminate";

export interface TamperFinding {
  code: string;
  severity: "info" | "warning" | "high" | "critical";
  page?: number;
  revision?: number;
  objectReference?: string;
  description: string;
  evidence: string[];
}

export interface TamperAnalysisResult {
  decision: TamperDecision;
  canBeMarkedVerified: boolean;
  signatureCount: number;
  validSignatureCount: number;
  unsignedVisualMarkCount: number;
  laterRevisionCount: number;
  findings: TamperFinding[];
  limitations: string[];
}

export interface PdfSignOptions {
  signerName: string;
  privateKey: CryptoKey;
  certificateDer: ArrayBuffer;
  reason?: string;
  location?: string;
  contactInfo?: string;
  visualSignature?: {
    pageNumber: number;
    x: number;
    y: number;
    width: number;
    height: number;
    showSignerInfo?: boolean;
    customImage?: {
      bytes: Uint8Array;
      kind: "png" | "jpeg" | "webp";
    };
  };
}

export interface PdfSignResult {
  signedBytes: Uint8Array;
  byteRange: number[];
  fingerprint: string;
  signedAt: string;
}
