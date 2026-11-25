import Dexie, { type Table } from "dexie";

export interface StoredIdentity {
  id: string;
  name: string;
  type: "personal" | "certificate";
  algorithm: string;
  publicKeyFingerprint: string;
  createdAt: number;
  lastUsedAt?: number;
  certificateId?: string;
  publicKey?: CryptoKey;
  privateKey?: CryptoKey; // Structured cloned non-extractable CryptoKey
  publicKeySpki?: ArrayBuffer;
}

export interface StoredCertificate {
  id: string;
  der: ArrayBuffer;
  subjectSummary: string;
  issuerSummary: string;
  fingerprint: string;
  notBefore: number;
  notAfter: number;
  importedAt: number;
  isTrustAnchor?: boolean;
}

export interface StoredSetting {
  key: string;
  value: unknown;
}

export interface StoredJob {
  id: string;
  operation: "protect" | "sign" | "verify" | "encrypt" | "decrypt";
  status: "started" | "completed" | "cancelled" | "failed";
  createdAt: number;
  completedAt?: number;
  summary?: string; // High-level non-sensitive description
}

export class SecureDocsDatabase extends Dexie {
  identities!: Table<StoredIdentity, string>;
  certificates!: Table<StoredCertificate, string>;
  settings!: Table<StoredSetting, string>;
  recent_jobs!: Table<StoredJob, string>;

  constructor() {
    super("SecureDocsDB");
    this.version(1).stores({
      identities: "id, name, type, publicKeyFingerprint, createdAt",
      certificates: "id, fingerprint, subjectSummary, importedAt",
      settings: "key",
      recent_jobs: "id, operation, status, createdAt",
    });
  }
}

export const db = new SecureDocsDatabase();
