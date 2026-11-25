import { describe, it, expect } from "vitest";
import {
  encryptFileToSdoc,
  decryptSdocFile,
  EncryptionError,
  SDOC_CONSTANTS,
} from "../../src/core/crypto/sdoc";

describe("SDOC File Encryption Engine (Argon2id + AES-256-GCM)", () => {
  const samplePlaintext = new TextEncoder().encode("Top-Secret Identity Document Plaintext Content 2026");
  const sampleMetadata = { filename: "ktp-scan.pdf", mimeType: "application/pdf" };
  const strongPassword = "SuperSecurePassword123!";

  it("encrypts and decrypts round-trip with correct password", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192, // Use 8 MB for fast unit test execution
      timeCost: 1,
    });

    // Check magic bytes 'SDOC'
    expect(sdocBytes[0]).toBe(0x53);
    expect(sdocBytes[1]).toBe(0x44);
    expect(sdocBytes[2]).toBe(0x4f);
    expect(sdocBytes[3]).toBe(0x43);

    // Decrypt
    const result = await decryptSdocFile(sdocBytes, strongPassword);
    expect(result.metadata.filename).toBe("ktp-scan.pdf");
    expect(result.metadata.mimeType).toBe("application/pdf");
    expect(new TextDecoder().decode(result.plaintext)).toBe(
      "Top-Secret Identity Document Plaintext Content 2026"
    );
  });

  it("fails closed with constant error on wrong password", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192,
      timeCost: 1,
    });

    await expect(decryptSdocFile(sdocBytes, "WrongPassword!")).rejects.toThrow(
      "Authentication failed: incorrect password or container has been tampered with."
    );
  });

  it("rejects container when header AAD is tampered with", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192,
      timeCost: 1,
    });

    const tampered = new Uint8Array(sdocBytes);
    // Tamper with a byte inside the header AAD region (e.g. at offset 20)
    tampered[20] = tampered[20] ^ 0xff;

    await expect(decryptSdocFile(tampered, strongPassword)).rejects.toThrow(
      "Authentication failed: incorrect password or container has been tampered with."
    );
  });

  it("rejects container when ciphertext is tampered with", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192,
      timeCost: 1,
    });

    const tampered = new Uint8Array(sdocBytes);
    // Tamper with the last byte (part of authentication tag)
    tampered[tampered.length - 1] = tampered[tampered.length - 1] ^ 0xff;

    await expect(decryptSdocFile(tampered, strongPassword)).rejects.toThrow(
      "Authentication failed: incorrect password or container has been tampered with."
    );
  });

  it("rejects container when truncated", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192,
      timeCost: 1,
    });

    // Truncate file
    const truncated = sdocBytes.subarray(0, 30);
    await expect(decryptSdocFile(truncated, strongPassword)).rejects.toThrow(
      EncryptionError
    );
  });

  it("rejects oversized KDF parameters before executing Argon2id (DoS defense)", async () => {
    const sdocBytes = await encryptFileToSdoc(samplePlaintext, strongPassword, sampleMetadata, {
      memoryCostKiB: 8192,
      timeCost: 1,
    });

    const malicious = new Uint8Array(sdocBytes);
    const view = new DataView(malicious.buffer);
    // Overwrite memory cost in header to 1 GB (1,048,576 KiB)
    view.setUint32(13, 1048576, false);

    await expect(decryptSdocFile(malicious, strongPassword)).rejects.toThrow(
      "Container specifies KDF parameters outside acceptable security bounds."
    );
  });

  it("enforces minimum 8-character password requirement", async () => {
    await expect(
      encryptFileToSdoc(samplePlaintext, "short", sampleMetadata)
    ).rejects.toThrow("Passphrase must be at least 8 characters long.");
  });
});
