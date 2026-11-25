import { argon2id } from "hash-wasm";

export interface KeyBackupHeader {
  magic: "SKEY";
  version: 1;
  identityName: string;
  fingerprint: string;
  salt: Uint8Array;
  nonce: Uint8Array;
  kdf: {
    iterations: number;
    memorySize: number; // in KiB
    parallelism: number;
  };
}

/**
 * Encrypt an exportable private key into an authenticated portable backup container (.skey).
 * Throws immediately if privateKey.extractable is false.
 */
export async function exportPortableKeyBackup(
  privateKey: CryptoKey,
  metadata: { name: string; fingerprint: string },
  passphrase: string
): Promise<Uint8Array> {
  if (!privateKey.extractable) {
    throw new Error("Cannot export device-bound identity: private key is non-extractable.");
  }
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Passphrase must be at least 8 characters.");
  }

  // 1. Export private key as PKCS#8 DER bytes
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", privateKey);

  // 2. Setup KDF parameters and CSPRNG salt & nonce
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);

  const kdfParams = {
    iterations: 3,
    memorySize: 64 * 1024, // 64 MB
    parallelism: 1,
  };

  // 3. Derive 256-bit AES-GCM key via Argon2id
  const rawKey = await argon2id({
    password: passphrase,
    salt,
    parallelism: kdfParams.parallelism,
    iterations: kdfParams.iterations,
    memorySize: kdfParams.memorySize,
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

  const headerJson = JSON.stringify({
    magic: "SKEY",
    version: 1,
    name: metadata.name,
    fingerprint: metadata.fingerprint,
    salt: Array.from(salt),
    nonce: Array.from(nonce),
    kdf: kdfParams,
  });
  const headerBytes = new TextEncoder().encode(headerJson);
  const headerLenBuf = new Uint8Array(2);
  new DataView(headerLenBuf.buffer).setUint16(0, headerBytes.length, false);

  const aad = new Uint8Array(4 + 2 + headerBytes.length);
  aad.set(new Uint8Array([0x53, 0x4b, 0x45, 0x59]), 0); // "SKEY"
  aad.set(headerLenBuf, 4);
  aad.set(headerBytes, 6);

  // 5. Encrypt PKCS#8 with AES-256-GCM
  const ciphertextWithTag = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as unknown as BufferSource, additionalData: aad as unknown as BufferSource },
    aesKey,
    pkcs8
  );

  // 6. Concatenate AAD + Ciphertext
  const output = new Uint8Array(aad.length + ciphertextWithTag.byteLength);
  output.set(aad, 0);
  output.set(new Uint8Array(ciphertextWithTag), aad.length);
  return output;
}

/**
 * Restore an encrypted portable key backup container (.skey).
 */
export async function importPortableKeyBackup(
  backupBytes: Uint8Array,
  passphrase: string
): Promise<{ privateKey: CryptoKey; header: KeyBackupHeader }> {
  if (backupBytes.length < 32) {
    throw new Error("Invalid backup: file too small.");
  }

  // Verify magic "SKEY"
  if (
    backupBytes[0] !== 0x53 ||
    backupBytes[1] !== 0x4b ||
    backupBytes[2] !== 0x45 ||
    backupBytes[3] !== 0x59
  ) {
    throw new Error("Invalid backup: magic bytes SKEY not found.");
  }

  const headerLen = new DataView(backupBytes.buffer, backupBytes.byteOffset).getUint16(4, false);
  if (backupBytes.length < 6 + headerLen) {
    throw new Error("Invalid backup: truncated header.");
  }

  const headerBytes = backupBytes.subarray(6, 6 + headerLen);
  const aad = backupBytes.subarray(0, 6 + headerLen);
  const ciphertextWithTag = backupBytes.subarray(6 + headerLen);

  const headerJson = new TextDecoder().decode(headerBytes);
  const parsed = JSON.parse(headerJson);

  if (parsed.magic !== "SKEY" || parsed.version !== 1) {
    throw new Error("Unsupported backup format or version.");
  }

  // Parameter bounds check against DoS
  if (
    parsed.kdf.iterations < 1 ||
    parsed.kdf.iterations > 10 ||
    parsed.kdf.memorySize < 1024 ||
    parsed.kdf.memorySize > 262144
  ) {
    throw new Error("Invalid KDF parameters in backup header.");
  }

  const salt = new Uint8Array(parsed.salt);
  const nonce = new Uint8Array(parsed.nonce);

  // Derive key via Argon2id
  const rawKey = await argon2id({
    password: passphrase,
    salt,
    parallelism: parsed.kdf.parallelism,
    iterations: parsed.kdf.iterations,
    memorySize: parsed.kdf.memorySize,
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

  let pkcs8: ArrayBuffer;
  try {
    pkcs8 = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: nonce as unknown as BufferSource,
        additionalData: aad as unknown as BufferSource,
      },
      aesKey,
      ciphertextWithTag as unknown as BufferSource
    );
  } catch {
    throw new Error("Decryption failed: incorrect password or tampered backup file.");
  }

  // Import PKCS#8 into CryptoKey (ECDSA P-256)
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8,
    { name: "ECDSA", namedCurve: "P-256" },
    true, // portable keys are exportable
    ["sign"]
  );

  return {
    privateKey,
    header: {
      magic: "SKEY",
      version: 1,
      identityName: parsed.name,
      fingerprint: parsed.fingerprint,
      salt,
      nonce,
      kdf: parsed.kdf,
    },
  };
}
