import * as x509 from "@peculiar/x509";
import { db, StoredIdentity } from "../storage/db";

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
 * Generate a new device-bound ECDSA P-256 identity.
 * Private key is strictly non-extractable (extractable: false).
 */
export async function createPersonalIdentity(name: string): Promise<StoredIdentity> {
  if (!name || name.trim().length === 0) {
    throw new Error("Identity name is required.");
  }

  // 1. Generate ECDSA P-256 keypair with non-extractable private key
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false, // extractable: false for device-bound identity
    ["sign", "verify"]
  );

  // 2. Export public key to SPKI
  const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  const fingerprint = await computePublicKeyFingerprint(spki);

  // 3. Generate self-signed certificate wrapper for PAdES compatibility
  // Note: For self-signed personal identity, we generate the certificate
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: Date.now().toString(16),
    name: `CN=${name.trim()} (SecureDocs Self-Managed)`,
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
