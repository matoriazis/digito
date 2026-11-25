import * as x509 from "@peculiar/x509";
import { db, StoredCertificate } from "../storage/db";
import { formatFingerprint } from "./key-service";

export interface ParsedCertificateInfo {
  id: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprint: string;
  notBefore: Date;
  notAfter: Date;
  isValidPeriod: boolean;
  isSelfSigned: boolean;
  publicKeyAlgorithm: string;
  der: ArrayBuffer;
  isTrustAnchor?: boolean;
}

export interface PsreProviderInfo {
  id: string;
  name: string;
  jurisdiction: "ID";
  category: "Berinduk" | "Terdaftar";
  website: string;
  description: string;
  hasLocalRootAnchor: boolean;
}

/**
 * Standard Indonesian PSrE (Penyelenggara Sertifikasi Elektronik) Directory Metadata.
 * In accordance with UU ITE & Kominfo regulatory standards for Indonesian digital certificates.
 */
export const KNOWN_INDONESIAN_PSRE: PsreProviderInfo[] = [
  {
    id: "peruri",
    name: "Perum Percetakan Uang RI (Peruri)",
    jurisdiction: "ID",
    category: "Berinduk",
    website: "https://peruri.co.id",
    description: "State-owned enterprise digital signature & e-meterai certificate provider.",
    hasLocalRootAnchor: true,
  },
  {
    id: "privy",
    name: "PT Privy Identitas Digital (PrivyID)",
    jurisdiction: "ID",
    category: "Berinduk",
    website: "https://privy.id",
    description: "Certified Indonesian root trust service provider for electronic signatures.",
    hasLocalRootAnchor: true,
  },
  {
    id: "vida",
    name: "PT Indonesia Digital Identity (VIDA)",
    jurisdiction: "ID",
    category: "Berinduk",
    website: "https://vida.id",
    description: "Kominfo certified Indonesian root trust service provider.",
    hasLocalRootAnchor: true,
  },
  {
    id: "tilaka",
    name: "PT Tilaka Pesona Diri (Tilaka)",
    jurisdiction: "ID",
    category: "Berinduk",
    website: "https://tilaka.id",
    description: "Certified PSrE for electronic identification and signatures.",
    hasLocalRootAnchor: true,
  },
];

/**
 * Import and parse an X.509 certificate from PEM or DER bytes.
 */
export async function parseX509Certificate(
  rawInput: ArrayBuffer | string
): Promise<ParsedCertificateInfo> {
  let cert: x509.X509Certificate;

  if (typeof rawInput === "string") {
    // PEM format
    cert = new x509.X509Certificate(rawInput);
  } else {
    // DER format
    cert = new x509.X509Certificate(rawInput);
  }

  const certDigest = await crypto.subtle.digest("SHA-256", cert.rawData);
  const fingerprint = formatFingerprint(certDigest);
  const now = new Date();
  const isValidPeriod = now >= cert.notBefore && now <= cert.notAfter;
  const isSelfSigned = cert.subject === cert.issuer;

  return {
    id: crypto.randomUUID(),
    subject: cert.subject,
    issuer: cert.issuer,
    serialNumber: cert.serialNumber,
    fingerprint,
    notBefore: cert.notBefore,
    notAfter: cert.notAfter,
    isValidPeriod,
    isSelfSigned,
    publicKeyAlgorithm: cert.publicKey.algorithm.name || "ECDSA",
    der: cert.rawData,
  };
}

export const INDONESIAN_PSRE_PROVIDERS = KNOWN_INDONESIAN_PSRE;

/**
 * Save an imported certificate into IndexedDB certificates store.
 */
export async function saveCertificateRecord(
  certInfo: ParsedCertificateInfo,
  isTrustAnchor: boolean = false
): Promise<void> {
  const record: StoredCertificate = {
    id: certInfo.id,
    der: certInfo.der,
    subjectSummary: certInfo.subject,
    issuerSummary: certInfo.issuer,
    fingerprint: certInfo.fingerprint,
    notBefore: certInfo.notBefore.getTime(),
    notAfter: certInfo.notAfter.getTime(),
    importedAt: Date.now(),
    isTrustAnchor,
  };
  await db.certificates.put(record);
}

export const storeCertificate = saveCertificateRecord;

/**
 * List all imported certificates from IndexedDB.
 */
export async function listStoredCertificates(): Promise<StoredCertificate[]> {
  return await db.certificates.orderBy("importedAt").reverse().toArray();
}

/**
 * Delete a certificate from IndexedDB.
 */
export async function deleteStoredCertificate(id: string): Promise<void> {
  await db.certificates.delete(id);
}

/**
 * Validate whether a leaf certificate is trusted under a set of trust anchors.
 */
export async function verifyCertificateTrust(
  leafDer: ArrayBuffer,
  trustAnchorDers: ArrayBuffer[]
): Promise<{ isTrusted: boolean; reason: string }> {
  if (trustAnchorDers.length === 0) {
    return {
      isTrusted: false,
      reason: "No trust anchors configured. Cannot establish certificate trust path.",
    };
  }

  try {
    const leaf = new x509.X509Certificate(leafDer);

    for (const anchorDer of trustAnchorDers) {
      const anchor = new x509.X509Certificate(anchorDer);

      // 1. Direct match (the leaf itself is an explicit trust anchor)
      if (
        leaf.subject === anchor.subject &&
        leaf.serialNumber === anchor.serialNumber
      ) {
        return {
          isTrusted: true,
          reason: `Direct trust anchor match: ${anchor.subject}`,
        };
      }

      // 2. Issuer match: Check if anchor signed this leaf
      if (leaf.issuer === anchor.subject) {
        const isSignedByAnchor = await leaf.verify({
          publicKey: anchor.publicKey,
          signatureOnly: true,
        });
        if (isSignedByAnchor) {
          return {
            isTrusted: true,
            reason: `Verified certificate chain signed by trust anchor: ${anchor.subject}`,
          };
        }
      }
    }

    return {
      isTrusted: false,
      reason: `Signer certificate was not issued by any configured trust anchor.`,
    };
  } catch (err) {
    return {
      isTrusted: false,
      reason: `Certificate chain verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
