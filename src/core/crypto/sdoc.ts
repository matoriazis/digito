import { argon2id } from "hash-wasm";

export interface SdocMetadata {
  filename: string;
  mimeType: string;
  createdAt: number;
}

export interface SdocHeader {
  magic: "SDOC";
  version: number;
  headerLength: number;
  kdfId: number;
  timeCost: number;
  memoryCostKiB: number;
  parallelism: number;
  salt: Uint8Array;
  cipherId: number;
  nonce: Uint8Array;
  originalSize: number;
  metadata: SdocMetadata;
}

export const SDOC_CONSTANTS = {
  MAGIC: new Uint8Array([0x53, 0x44, 0x4f, 0x43]), // "SDOC"
  CURRENT_VERSION: 1,
  KDF_ARGON2ID: 1,
  CIPHER_AES_256_GCM: 1,
  SALT_LENGTH: 16,
  NONCE_LENGTH: 12,
  TAG_LENGTH: 16,
  MIN_TIME_COST: 1,
  MAX_TIME_COST: 10,
  MIN_MEMORY_KIB: 8192, // 8 MB
  MAX_MEMORY_KIB: 262144, // 256 MB
  DEFAULT_TIME_COST: 3,
  DEFAULT_MEMORY_KIB: 65536, // 64 MB
  DEFAULT_PARALLELISM: 1,
};

export class EncryptionError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "EncryptionError";
  }
}

/**
 * Encrypt a plaintext file buffer into an authenticated .sdoc container.
 */
export async function encryptFileToSdoc(
  plaintext: Uint8Array,
  passphrase: string,
  metadata: { filename: string; mimeType: string },
  customKdf?: { timeCost?: number; memoryCostKiB?: number; parallelism?: number }
): Promise<Uint8Array> {
  if (!passphrase || passphrase.length < 8) {
    throw new EncryptionError(
      "WEAK_PASSPHRASE",
      "Passphrase must be at least 8 characters long."
    );
  }

  const timeCost = customKdf?.timeCost ?? SDOC_CONSTANTS.DEFAULT_TIME_COST;
  const memoryCostKiB = customKdf?.memoryCostKiB ?? SDOC_CONSTANTS.DEFAULT_MEMORY_KIB;
  const parallelism = customKdf?.parallelism ?? SDOC_CONSTANTS.DEFAULT_PARALLELISM;

  // 1. Generate unique random salt and nonce
  const salt = new Uint8Array(SDOC_CONSTANTS.SALT_LENGTH);
  crypto.getRandomValues(salt);
  const nonce = new Uint8Array(SDOC_CONSTANTS.NONCE_LENGTH);
  crypto.getRandomValues(nonce);

  // 2. Derive 256-bit AES key via Argon2id
  const rawKey = await argon2id({
    password: passphrase,
    salt,
    parallelism,
    iterations: timeCost,
    memorySize: memoryCostKiB,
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

  // 3. Serialize Metadata JSON
  const metaObj: SdocMetadata = {
    filename: metadata.filename,
    mimeType: metadata.mimeType,
    createdAt: Date.now(),
  };
  const metaBytes = new TextEncoder().encode(JSON.stringify(metaObj));
  if (metaBytes.length > 65535) {
    throw new EncryptionError("METADATA_TOO_LARGE", "Metadata exceeds 64 KB limit.");
  }

  // 4. Calculate fixed header fields:
  // Magic (4) + Version (2) + HeaderLength (2) + KDF_ID (1) + t (4) + m (4) + p (1)
  // + Salt (16) + Cipher_ID (1) + Nonce (12) + OriginalSize (8) + MetaLength (2) + MetaBytes
  const fixedPrefixLen = 4 + 2 + 2 + 1 + 4 + 4 + 1 + 16 + 1 + 12 + 8 + 2;
  const totalHeaderLength = fixedPrefixLen + metaBytes.length;
  if (totalHeaderLength > 65535) {
    throw new EncryptionError("HEADER_TOO_LARGE", "Header size exceeds 64 KB limit.");
  }

  const header = new Uint8Array(totalHeaderLength);
  const view = new DataView(header.buffer);

  // Write Magic
  header.set(SDOC_CONSTANTS.MAGIC, 0);
  // Version (uint16)
  view.setUint16(4, SDOC_CONSTANTS.CURRENT_VERSION, false);
  // Total Header Length (uint16)
  view.setUint16(6, totalHeaderLength, false);
  // KDF ID (uint8)
  header[8] = SDOC_CONSTANTS.KDF_ARGON2ID;
  // Time cost t (uint32)
  view.setUint32(9, timeCost, false);
  // Memory cost m (uint32)
  view.setUint32(13, memoryCostKiB, false);
  // Parallelism p (uint8)
  header[17] = parallelism;
  // Salt (16 bytes)
  header.set(salt, 18);
  // Cipher ID (uint8)
  header[34] = SDOC_CONSTANTS.CIPHER_AES_256_GCM;
  // Nonce (12 bytes)
  header.set(nonce, 35);
  // Original size (uint64 as two uint32)
  const hi = Math.floor(plaintext.byteLength / 0x100000000);
  const lo = plaintext.byteLength >>> 0;
  view.setUint32(47, hi, false);
  view.setUint32(51, lo, false);
  // Meta length (uint16)
  view.setUint16(55, metaBytes.length, false);
  // Meta bytes
  header.set(metaBytes, 57);

  // 5. Encrypt plaintext with AES-256-GCM using entire header as AAD
  const ciphertextWithTag = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce as unknown as BufferSource,
      additionalData: header as unknown as BufferSource,
      tagLength: 128,
    },
    aesKey,
    plaintext as unknown as BufferSource
  );

  // 6. Concatenate Header (AAD) + Ciphertext + Tag
  const sdocContainer = new Uint8Array(header.length + ciphertextWithTag.byteLength);
  sdocContainer.set(header, 0);
  sdocContainer.set(new Uint8Array(ciphertextWithTag), header.length);

  return sdocContainer;
}

/**
 * Decrypt an authenticated .sdoc container file.
 * Returns decrypted plaintext and container metadata.
 */
export async function decryptSdocFile(
  sdocBytes: Uint8Array,
  passphrase: string
): Promise<{ plaintext: Uint8Array; metadata: SdocMetadata }> {
  // 1. Basic structural length check
  if (sdocBytes.length < 57 + SDOC_CONSTANTS.TAG_LENGTH) {
    throw new EncryptionError(
      "TRUNCATED_CONTAINER",
      "File is too small to be a valid SDOC container."
    );
  }

  // 2. Validate Magic Bytes
  if (
    sdocBytes[0] !== 0x53 ||
    sdocBytes[1] !== 0x44 ||
    sdocBytes[2] !== 0x4f ||
    sdocBytes[3] !== 0x43
  ) {
    throw new EncryptionError(
      "INVALID_MAGIC_BYTES",
      "File is not a valid SDOC container (magic bytes mismatch)."
    );
  }

  const view = new DataView(sdocBytes.buffer, sdocBytes.byteOffset, sdocBytes.byteLength);

  // 3. Format Version Check
  const version = view.getUint16(4, false);
  if (version !== SDOC_CONSTANTS.CURRENT_VERSION) {
    throw new EncryptionError(
      "UNSUPPORTED_VERSION",
      `Unsupported container version: ${version}. Expected version ${SDOC_CONSTANTS.CURRENT_VERSION}.`
    );
  }

  // 4. Header Length
  const headerLength = view.getUint16(6, false);
  if (headerLength < 57 || headerLength > sdocBytes.length - SDOC_CONSTANTS.TAG_LENGTH) {
    throw new EncryptionError("MALFORMED_HEADER", "Invalid header length field.");
  }

  const kdfId = sdocBytes[8];
  if (kdfId !== SDOC_CONSTANTS.KDF_ARGON2ID) {
    throw new EncryptionError("UNSUPPORTED_KDF", `Unsupported KDF identifier: ${kdfId}.`);
  }

  // 5. KDF Parameter Bounds Validation (Guards against DoS / memory exhaustion)
  const timeCost = view.getUint32(9, false);
  const memoryCostKiB = view.getUint32(13, false);
  const parallelism = sdocBytes[17];

  if (
    timeCost < SDOC_CONSTANTS.MIN_TIME_COST ||
    timeCost > SDOC_CONSTANTS.MAX_TIME_COST ||
    memoryCostKiB < SDOC_CONSTANTS.MIN_MEMORY_KIB ||
    memoryCostKiB > SDOC_CONSTANTS.MAX_MEMORY_KIB ||
    parallelism < 1 ||
    parallelism > 4
  ) {
    throw new EncryptionError(
      "INVALID_KDF_PARAMETERS",
      "Container specifies KDF parameters outside acceptable security bounds."
    );
  }

  const salt = sdocBytes.subarray(18, 18 + SDOC_CONSTANTS.SALT_LENGTH);

  // 6. Cipher ID Validation
  const cipherId = sdocBytes[34];
  if (cipherId !== SDOC_CONSTANTS.CIPHER_AES_256_GCM) {
    throw new EncryptionError(
      "UNSUPPORTED_CIPHER",
      `Unsupported cipher identifier: ${cipherId}. Expected AES-256-GCM.`
    );
  }

  const nonce = sdocBytes.subarray(35, 35 + SDOC_CONSTANTS.NONCE_LENGTH);

  // 7. Parse Metadata
  const metaLength = view.getUint16(55, false);
  if (57 + metaLength > headerLength) {
    throw new EncryptionError("MALFORMED_METADATA", "Corrupted metadata length in header.");
  }
  const metaBytes = sdocBytes.subarray(57, 57 + metaLength);
  let metadata: SdocMetadata;
  try {
    metadata = JSON.parse(new TextDecoder().decode(metaBytes));
  } catch {
    throw new EncryptionError("MALFORMED_METADATA", "Failed to parse container metadata JSON.");
  }

  // 8. Derive key via Argon2id
  const rawKey = await argon2id({
    password: passphrase,
    salt,
    parallelism,
    iterations: timeCost,
    memorySize: memoryCostKiB,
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

  // 9. Separate Header (AAD) and Ciphertext + Tag
  const aad = sdocBytes.subarray(0, headerLength);
  const ciphertextWithTag = sdocBytes.subarray(headerLength);

  // 10. Authenticate & Decrypt with AES-256-GCM
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: nonce as unknown as BufferSource,
        additionalData: aad as unknown as BufferSource,
        tagLength: 128,
      },
      aesKey,
      ciphertextWithTag as unknown as BufferSource
    );
  } catch {
    // Constant generic error message — do not reveal padding or tag specifics
    throw new EncryptionError(
      "ENCRYPTION_AUTHENTICATION_FAILED",
      "Authentication failed: incorrect password or container has been tampered with."
    );
  }

  return {
    plaintext: new Uint8Array(decrypted),
    metadata,
  };
}
