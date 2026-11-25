import * as x509 from "@peculiar/x509";
import { argon2id } from "hash-wasm";
import { formatFingerprint } from "./key-service";

const DIGITO_MAGIC = "DIGITO_IMG_SIG_V1:";
const DIGITO_END = ":DIGITO_IMG_END";

export interface ImageSignOptions {
  signerName: string;
  privateKey: CryptoKey;
  certificateDer: ArrayBuffer;
  reason?: string;
  textMetadata?: string;
  secureText?: string;
  secureTextPassword?: string;
}

export interface ImageSignResult {
  signedBytes: Uint8Array;
  signedAt: string;
  fingerprint: string;
  hasSecurePassword: boolean;
}

interface DigitoImageEnvelope {
  version: 1;
  issuer: "Digito";
  signerName: string;
  signedAt: string;
  reason?: string;
  textMetadata?: string;
  certificateDerB64: string;
  certificateFingerprint: string;
  imageSha256Hex: string;
  signatureB64: string;
  secureBlock?: {
    saltB64: string;
    ivB64: string;
    ciphertextB64: string;
    kdf: {
      iterations: number;
      memorySize: number;
      parallelism: number;
    };
  };
}

export interface ImageVerificationResult {
  isFromDigito: boolean;
  imageIntegrity: "valid" | "tampered" | "unsigned";
  signatureValid: boolean;
  signerName?: string;
  signedAt?: string;
  reason?: string;
  textMetadata?: string;
  certificateSubject?: string;
  certificateIssuer?: string;
  certificateFingerprint?: string;
  certificateValidPeriod?: boolean;
  hasSecurePassword: boolean;
  warnings: string[];
}

export interface SecurePasswordVerifyResult {
  verified: boolean;
  certificateMatched: boolean;
  secureText?: string;
  error?: string;
}

// ==========================================
// Helpers: Base64, Hex, CRC-32
// ==========================================
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ==========================================
// Format-aware Payload Embedding & Extraction
// ==========================================
function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

/**
 * Embeds the signed JSON payload cleanly into PNG (tEXt chunk before IEND),
 * JPEG (COM segment before EOI), or trailing marker for WebP/other images.
 */
function embedPayloadInImage(imageBytes: Uint8Array, payloadJson: string): Uint8Array {
  const payloadBytes = new TextEncoder().encode(DIGITO_MAGIC + payloadJson + DIGITO_END);

  if (isPng(imageBytes)) {
    // Find IEND chunk (last 12 bytes of a standard PNG)
    let iendPos = -1;
    for (let i = imageBytes.length - 12; i >= 8; i--) {
      if (
        imageBytes[i + 4] === 0x49 && // 'I'
        imageBytes[i + 5] === 0x45 && // 'E'
        imageBytes[i + 6] === 0x4e && // 'N'
        imageBytes[i + 7] === 0x44 // 'D'
      ) {
        iendPos = i;
        break;
      }
    }
    if (iendPos > 0) {
      const keyword = new TextEncoder().encode("DigitoSig\0");
      const chunkData = concatBytes(keyword, payloadBytes);
      const chunkType = new TextEncoder().encode("tEXt");
      const lenBuf = new Uint8Array(4);
      new DataView(lenBuf.buffer).setUint32(0, chunkData.length, false);
      const crcInput = concatBytes(chunkType, chunkData);
      const crcBuf = new Uint8Array(4);
      new DataView(crcBuf.buffer).setUint32(0, computeCrc32(crcInput), false);
      const chunk = concatBytes(lenBuf, chunkType, chunkData, crcBuf);

      return concatBytes(imageBytes.subarray(0, iendPos), chunk, imageBytes.subarray(iendPos));
    }
  }

  if (isJpeg(imageBytes) && payloadBytes.length < 65000) {
    // Insert COM segment (0xFF 0xFE) right before EOI (0xFF 0xD9)
    let eoiPos = -1;
    for (let i = imageBytes.length - 2; i >= 2; i--) {
      if (imageBytes[i] === 0xff && imageBytes[i + 1] === 0xd9) {
        eoiPos = i;
        break;
      }
    }
    if (eoiPos > 0) {
      const segLen = payloadBytes.length + 2;
      const header = new Uint8Array([0xff, 0xfe, (segLen >> 8) & 0xff, segLen & 0xff]);
      return concatBytes(imageBytes.subarray(0, eoiPos), header, payloadBytes, imageBytes.subarray(eoiPos));
    }
  }

  // Fallback / WebP trailer
  return concatBytes(imageBytes, payloadBytes);
}

/**
 * Extracts the embedded Digito payload AND reconstructs the exact original image bytes
 * prior to embedding, so SHA-256 & ECDSA signature can be verified bit-for-bit.
 */
function extractPayloadFromImage(
  signedBytes: Uint8Array
): { cleanImageBytes: Uint8Array; envelope: DigitoImageEnvelope } | null {
  const magicBytes = new TextEncoder().encode(DIGITO_MAGIC);
  const endBytes = new TextEncoder().encode(DIGITO_END);

  // Locate magic marker
  let magicPos = -1;
  outer: for (let i = signedBytes.length - magicBytes.length; i >= 0; i--) {
    for (let j = 0; j < magicBytes.length; j++) {
      if (signedBytes[i + j] !== magicBytes[j]) continue outer;
    }
    magicPos = i;
    break;
  }
  if (magicPos < 0) return null;

  // Locate end marker after magic
  let endPos = -1;
  outerEnd: for (let i = magicPos + magicBytes.length; i <= signedBytes.length - endBytes.length; i++) {
    for (let j = 0; j < endBytes.length; j++) {
      if (signedBytes[i + j] !== endBytes[j]) continue outerEnd;
    }
    endPos = i;
    break;
  }
  if (endPos < 0) return null;

  const jsonBytes = signedBytes.subarray(magicPos + magicBytes.length, endPos);
  const jsonStr = new TextDecoder().decode(jsonBytes);
  let envelope: DigitoImageEnvelope;
  try {
    envelope = JSON.parse(jsonStr) as DigitoImageEnvelope;
  } catch {
    return null;
  }

  const payloadEnd = endPos + endBytes.length;
  let cleanImageBytes: Uint8Array;

  if (isPng(signedBytes)) {
    // Reconstruct PNG without the DigitoSig tEXt chunk:
    // chunk layout: [4B len][4B "tEXt"]["DigitoSig\0" (10B)][payload][4B crc]
    const chunkStart = magicPos - 18; // 4 + 4 + 10
    const chunkEnd = payloadEnd + 4; // + 4B crc
    if (chunkStart >= 8 && chunkEnd <= signedBytes.length) {
      cleanImageBytes = concatBytes(
        signedBytes.subarray(0, chunkStart),
        signedBytes.subarray(chunkEnd)
      );
    } else {
      cleanImageBytes = concatBytes(
        signedBytes.subarray(0, magicPos),
        signedBytes.subarray(payloadEnd)
      );
    }
  } else if (isJpeg(signedBytes) && magicPos >= 4 && signedBytes[magicPos - 4] === 0xff && signedBytes[magicPos - 3] === 0xfe) {
    // Reconstruct JPEG without the COM segment header (4B) + payload
    const segStart = magicPos - 4;
    cleanImageBytes = concatBytes(
      signedBytes.subarray(0, segStart),
      signedBytes.subarray(payloadEnd)
    );
  } else {
    // Trailer mode
    cleanImageBytes = concatBytes(
      signedBytes.subarray(0, magicPos),
      signedBytes.subarray(payloadEnd)
    );
  }

  return { cleanImageBytes, envelope };
}

function buildCanonicalSignPayload(fields: {
  issuer: string;
  signerName: string;
  signedAt: string;
  reason?: string;
  textMetadata?: string;
  certificateFingerprint: string;
  imageSha256Hex: string;
  hasSecureBlock: boolean;
}): Uint8Array {
  const canonical = JSON.stringify({
    issuer: fields.issuer,
    signerName: fields.signerName,
    signedAt: fields.signedAt,
    reason: fields.reason || "",
    textMetadata: fields.textMetadata || "",
    certificateFingerprint: fields.certificateFingerprint,
    imageSha256Hex: fields.imageSha256Hex,
    hasSecureBlock: fields.hasSecureBlock,
  });
  return new TextEncoder().encode(canonical);
}

/**
 * Cryptographically signs an image (PNG, JPEG, WebP) with the user's ECDSA P-256 key,
 * embeds the X.509 certificate and text metadata, and optionally encrypts a
 * secure-text + certificate binding block with Argon2id + AES-256-GCM.
 */
export async function signImageDocument(
  imageBytes: Uint8Array,
  options: ImageSignOptions
): Promise<ImageSignResult> {
  // Strip any previous Digito signature if re-signing
  const existing = extractPayloadFromImage(imageBytes);
  const baseImageBytes = existing ? existing.cleanImageBytes : imageBytes;

  const signedAt = new Date().toISOString();
  const certBytes = new Uint8Array(options.certificateDer);
  const certDigest = await crypto.subtle.digest("SHA-256", certBytes as unknown as BufferSource);
  const certificateFingerprint = formatFingerprint(certDigest);

  const imgDigest = await crypto.subtle.digest("SHA-256", baseImageBytes as unknown as BufferSource);
  const imageSha256Hex = bytesToHex(new Uint8Array(imgDigest));

  let secureBlock: DigitoImageEnvelope["secureBlock"];
  if (options.secureTextPassword && options.secureTextPassword.trim().length > 0) {
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    crypto.getRandomValues(salt);
    crypto.getRandomValues(iv);

    const kdf = { iterations: 3, memorySize: 32 * 1024, parallelism: 1 };
    const rawKey = await argon2id({
      password: options.secureTextPassword,
      salt,
      iterations: kdf.iterations,
      memorySize: kdf.memorySize,
      parallelism: kdf.parallelism,
      hashLength: 32,
      outputType: "binary",
    });

    const aesKey = await crypto.subtle.importKey(
      "raw",
      rawKey as unknown as BufferSource,
      { name: "AES-GCM" },
      false,
      ["encrypt"]
    );

    const aad = new TextEncoder().encode(`${imageSha256Hex}|${certificateFingerprint}|Digito`);
    const secretPayload = new TextEncoder().encode(
      JSON.stringify({
        issuer: "Digito",
        certificateFingerprint,
        signerName: options.signerName,
        secureText: options.secureText || options.textMetadata || options.reason || "Verified Digito Certificate",
      })
    );

    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource },
      aesKey,
      secretPayload as unknown as BufferSource
    );

    secureBlock = {
      saltB64: bytesToBase64(salt),
      ivB64: bytesToBase64(iv),
      ciphertextB64: bytesToBase64(new Uint8Array(ciphertext)),
      kdf,
    };
  }

  const signPayload = buildCanonicalSignPayload({
    issuer: "Digito",
    signerName: options.signerName,
    signedAt,
    reason: options.reason,
    textMetadata: options.textMetadata,
    certificateFingerprint,
    imageSha256Hex,
    hasSecureBlock: !!secureBlock,
  });

  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    options.privateKey,
    signPayload as unknown as BufferSource
  );

  const envelope: DigitoImageEnvelope = {
    version: 1,
    issuer: "Digito",
    signerName: options.signerName,
    signedAt,
    reason: options.reason,
    textMetadata: options.textMetadata,
    certificateDerB64: bytesToBase64(certBytes),
    certificateFingerprint,
    imageSha256Hex,
    signatureB64: bytesToBase64(new Uint8Array(sigBuf)),
    secureBlock,
  };

  const signedBytes = embedPayloadInImage(baseImageBytes, JSON.stringify(envelope));
  return {
    signedBytes,
    signedAt,
    fingerprint: certificateFingerprint,
    hasSecurePassword: !!secureBlock,
  };
}

/**
 * Verifies a Digito-signed image: checks issuer ("Digito"), recomputes the exact
 * image SHA-256 hash, validates the embedded X.509 certificate, and verifies
 * the ECDSA P-256 signature.
 */
export async function verifySignedImage(
  signedBytes: Uint8Array
): Promise<ImageVerificationResult> {
  const extracted = extractPayloadFromImage(signedBytes);
  if (!extracted) {
    return {
      isFromDigito: false,
      imageIntegrity: "unsigned",
      signatureValid: false,
      hasSecurePassword: false,
      warnings: ["No Digito digital signature found in this image."],
    };
  }

  const { cleanImageBytes, envelope } = extracted;
  const warnings: string[] = [];

  if (envelope.issuer !== "Digito" || envelope.version !== 1) {
    return {
      isFromDigito: false,
      imageIntegrity: "tampered",
      signatureValid: false,
      hasSecurePassword: false,
      warnings: ["Signature envelope is not a valid Digito v1 signature."],
    };
  }

  // 1. Verify image hash matches clean image bytes
  const recomputedDigest = await crypto.subtle.digest(
    "SHA-256",
    cleanImageBytes as unknown as BufferSource
  );
  const recomputedHex = bytesToHex(new Uint8Array(recomputedDigest));
  const hashMatches = recomputedHex === envelope.imageSha256Hex;

  if (!hashMatches) {
    warnings.push("Image pixels or bytes were modified after signing.");
  }

  // 2. Parse X.509 certificate & verify its fingerprint
  let certSubject = "";
  let certIssuer = "";
  let certValidPeriod = false;
  let signatureValid = false;

  try {
    const certBytes = base64ToBytes(envelope.certificateDerB64);
    const certDigest = await crypto.subtle.digest("SHA-256", certBytes as unknown as BufferSource);
    const certFp = formatFingerprint(certDigest);
    if (certFp !== envelope.certificateFingerprint) {
      warnings.push("Embedded certificate fingerprint does not match signed metadata.");
    } else {
      const cert = new x509.X509Certificate(certBytes as unknown as BufferSource);
      certSubject = cert.subject;
      certIssuer = cert.issuer;
      const now = Date.now();
      certValidPeriod = now >= cert.notBefore.getTime() && now <= cert.notAfter.getTime();
      if (!certValidPeriod) {
        warnings.push("Signing certificate is outside its validity period.");
      }

      const pubKey = await cert.publicKey.export(
        { name: "ECDSA", namedCurve: "P-256" },
        ["verify"]
      );

      const signPayload = buildCanonicalSignPayload({
        issuer: envelope.issuer,
        signerName: envelope.signerName,
        signedAt: envelope.signedAt,
        reason: envelope.reason,
        textMetadata: envelope.textMetadata,
        certificateFingerprint: envelope.certificateFingerprint,
        imageSha256Hex: recomputedHex,
        hasSecureBlock: !!envelope.secureBlock,
      });

      const sigBytes = base64ToBytes(envelope.signatureB64);
      signatureValid = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pubKey,
        sigBytes as unknown as BufferSource,
        signPayload as unknown as BufferSource
      );

      if (!signatureValid) {
        warnings.push("Cryptographic ECDSA signature verification failed.");
      }
    }
  } catch (err) {
    warnings.push(`Certificate verification error: ${err instanceof Error ? err.message : String(err)}`);
  }

  const intact = hashMatches && signatureValid;

  return {
    isFromDigito: true,
    imageIntegrity: intact ? "valid" : "tampered",
    signatureValid,
    signerName: envelope.signerName,
    signedAt: envelope.signedAt,
    reason: envelope.reason,
    textMetadata: envelope.textMetadata,
    certificateSubject: certSubject,
    certificateIssuer: certIssuer,
    certificateFingerprint: envelope.certificateFingerprint,
    certificateValidPeriod: certValidPeriod,
    hasSecurePassword: !!envelope.secureBlock,
    warnings,
  };
}

/**
 * Unlocks and verifies the certificate & hidden secure-text inside a Digito-signed image
 * using the user's secure-text password. Fails closed if password is wrong or image/certificate was altered.
 */
export async function verifyImageSecurePassword(
  signedBytes: Uint8Array,
  password: string
): Promise<SecurePasswordVerifyResult> {
  if (!password || password.trim().length === 0) {
    return { verified: false, certificateMatched: false, error: "Please enter the secure-text password." };
  }

  const extracted = extractPayloadFromImage(signedBytes);
  const sb = extracted?.envelope.secureBlock;
  if (!extracted || !sb) {
    return {
      verified: false,
      certificateMatched: false,
      error: "This image does not contain a password-protected secure text.",
    };
  }

  const { cleanImageBytes, envelope } = extracted;

  // Enforce safe KDF bounds before deriving
  if (sb.kdf.memorySize > 128 * 1024 || sb.kdf.iterations > 10 || sb.kdf.parallelism > 4) {
    return { verified: false, certificateMatched: false, error: "Invalid KDF parameters in image header." };
  }

  try {
    const imgDigest = await crypto.subtle.digest("SHA-256", cleanImageBytes as unknown as BufferSource);
    const recomputedHex = bytesToHex(new Uint8Array(imgDigest));

    const salt = base64ToBytes(sb.saltB64);
    const iv = base64ToBytes(sb.ivB64);
    const ciphertext = base64ToBytes(sb.ciphertextB64);

    const rawKey = await argon2id({
      password,
      salt,
      iterations: sb.kdf.iterations,
      memorySize: sb.kdf.memorySize,
      parallelism: sb.kdf.parallelism,
      hashLength: 32,
      outputType: "binary",
    });

    const aesKey = await crypto.subtle.importKey(
      "raw",
      rawKey as unknown as BufferSource,
      { name: "AES-GCM" },
      false,
      ["decrypt"]
    );

    const aad = new TextEncoder().encode(`${recomputedHex}|${envelope.certificateFingerprint}|Digito`);
    const decryptedBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource, additionalData: aad as unknown as BufferSource },
      aesKey,
      ciphertext as unknown as BufferSource
    );

    const decoded = JSON.parse(new TextDecoder().decode(decryptedBuf)) as {
      issuer: string;
      certificateFingerprint: string;
      signerName: string;
      secureText: string;
    };

    const certMatched =
      decoded.issuer === "Digito" &&
      decoded.certificateFingerprint === envelope.certificateFingerprint;

    return {
      verified: certMatched,
      certificateMatched: certMatched,
      secureText: decoded.secureText,
      error: certMatched ? undefined : "Certificate mismatch detected.",
    };
  } catch {
    return {
      verified: false,
      certificateMatched: false,
      error: "Wrong secure-text password or image has been tampered with.",
    };
  }
}
