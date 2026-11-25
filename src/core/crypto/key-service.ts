import * as x509 from "@peculiar/x509";
import { db, StoredIdentity } from "../storage/db";
import { importPortableKeyBackup } from "./key-backup";

export interface IdentitySummary {
  id: string;
  name: string;
  type: "personal" | "certificate";
  algorithm: string;
  fingerprint: string;
  createdAt: number;
  lastUsedAt?: number;
  certificateSubject?: string;
}

/**
 * Format raw SHA-256 digest into standard colon-separated hex fingerprint
 * Example: "A1:B2:C3:...:F0"
 */
export function formatFingerprint(rawDigest: ArrayBuffer): string {
  const bytes = new Uint8Array(rawDigest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join(":");
}

/**
 * Convert SPKI ArrayBuffer to standard PEM format
 */
export function spkiToPem(spki: ArrayBuffer): string {
  const base64 = btoa(String.fromCharCode(...new Uint8Array(spki)));
  const lines = base64.match(/.{1,64}/g) || [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

/**
 * Compute canonical SHA-256 fingerprint for a public key SPKI
 */
export async function computePublicKeyFingerprint(spki: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", spki);
  return formatFingerprint(digest);
}

/**
 * Generate a new ECDSA P-256 signing identity.
 * Supports either portable backup-ready keys (extractable: true)
 * or strictly device-bound non-extractable keys (extractable: false).
 */
export async function createPersonalIdentity(
  name: string,
  options?: { extractable?: boolean }
): Promise<StoredIdentity> {
  if (!name || name.trim().length === 0) {
    throw new Error("Identity name is required.");
  }

  const extractable = options?.extractable ?? false;

  // 1. Generate ECDSA P-256 keypair
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    extractable,
    ["sign", "verify"]
  );

  // 2. Export public key to SPKI
  const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  const fingerprint = await computePublicKeyFingerprint(spki);

  // 3. Generate self-signed certificate wrapper for PAdES compatibility
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: Date.now().toString(16),
    name: `CN=${name.trim()} (Digito Self-Managed)`,
    notBefore: new Date(Date.now() - 3600000), // 1 hour ago
    notAfter: new Date(Date.now() + 365 * 24 * 3600000), // 1 year
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
    keys: {
      publicKey: keyPair.publicKey,
      privateKey: keyPair.privateKey,
    },
  });

  const identityId = crypto.randomUUID();
  const identityRecord: StoredIdentity = {
    id: identityId,
    name: name.trim(),
    type: "personal",
    algorithm: "ECDSA-P256-SHA256",
    publicKeyFingerprint: fingerprint,
    createdAt: Date.now(),
    publicKey: keyPair.publicKey,
    privateKey: keyPair.privateKey,
    publicKeySpki: spki,
  };

  // 4. Store certificate in certificates store
  await db.certificates.put({
    id: identityId,
    der: cert.rawData,
    subjectSummary: cert.subject,
    issuerSummary: cert.issuer,
    fingerprint,
    notBefore: cert.notBefore.getTime(),
    notAfter: cert.notAfter.getTime(),
    importedAt: Date.now(),
  });

  // 5. Store identity in IndexedDB with structured cloned CryptoKey
  await db.identities.put(identityRecord);

  return identityRecord;
}

/**
 * Restore a complete signing identity (keypair + X.509 certificate) from an encrypted .skey backup.
 */
export async function restoreIdentityFromBackup(
  backupBytes: Uint8Array,
  passphrase: string
): Promise<StoredIdentity> {
  const restored = await importPortableKeyBackup(backupBytes, passphrase);
  const fingerprint = await computePublicKeyFingerprint(restored.publicKeySpki);

  let certRawData: ArrayBuffer;
  let subjectSummary: string;
  let issuerSummary: string;
  let notBefore: number;
  let notAfter: number;

  if (restored.certificateDer) {
    const parsedCert = new x509.X509Certificate(restored.certificateDer as unknown as BufferSource);
    certRawData = parsedCert.rawData;
    subjectSummary = parsedCert.subject;
    issuerSummary = parsedCert.issuer;
    notBefore = parsedCert.notBefore.getTime();
    notAfter = parsedCert.notAfter.getTime();
  } else {
    const generatedCert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: Date.now().toString(16),
      name: `CN=${restored.header.identityName.trim()} (Digito Self-Managed)`,
      notBefore: new Date(Date.now() - 3600000),
      notAfter: new Date(Date.now() + 365 * 24 * 3600000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: {
        publicKey: restored.publicKey,
        privateKey: restored.privateKey,
      },
    });
    certRawData = generatedCert.rawData;
    subjectSummary = generatedCert.subject;
    issuerSummary = generatedCert.issuer;
    notBefore = generatedCert.notBefore.getTime();
    notAfter = generatedCert.notAfter.getTime();
  }

  const identityId = crypto.randomUUID();
  const identityRecord: StoredIdentity = {
    id: identityId,
    name: restored.header.identityName,
    type: "personal",
    algorithm: "ECDSA-P256-SHA256",
    publicKeyFingerprint: fingerprint,
    createdAt: Date.now(),
    publicKey: restored.publicKey,
    privateKey: restored.privateKey,
    publicKeySpki: restored.publicKeySpki,
  };

  await db.certificates.put({
    id: identityId,
    der: certRawData,
    subjectSummary,
    issuerSummary,
    fingerprint,
    notBefore,
    notAfter,
    importedAt: Date.now(),
  });

  await db.identities.put(identityRecord);

  return identityRecord;
}

/**
 * List all saved identities
 */
export async function listIdentities(): Promise<StoredIdentity[]> {
  return await db.identities.orderBy("createdAt").reverse().toArray();
}

/**
 * Delete identity and its associated certificate record
 */
export async function deleteIdentity(id: string): Promise<void> {
  await db.identities.delete(id);
  await db.certificates.delete(id);
}

/**
 * Test that device-bound key cannot be extracted.
 * Throws when browser refuses export.
 */
export async function testDeviceBoundKeyNonExtractable(privateKey: CryptoKey): Promise<boolean> {
  if (privateKey.extractable === false) {
    try {
      await crypto.subtle.exportKey("pkcs8", privateKey);
      return false; // Should not reach here
    } catch {
      return true; // Correctly rejected
    }
  }
  return false;
}
