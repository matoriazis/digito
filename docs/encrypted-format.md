# SecureDocs — Encrypted File Format Specification (`.sdoc`)

## 1. Specification Overview

The `.sdoc` file format is an authenticated, encrypted binary container for local documents. It protects document confidentiality and authenticity at rest using AES-256-GCM and Argon2id.

- **File Extension**: `.sdoc`
- **MIME Type**: `application/vnd.securedocs.container`
- **Magic Bytes**: `SDOC` (ASCII bytes `0x53 0x44 0x4F 0x43`)
- **Endianness**: Big-endian (network byte order) for all numeric fields.

---

## 2. Binary Layout

```
+-------------------------------------------------------------------------+
| Byte Offset | Field               | Length (Bytes) | Description        |
|-------------+---------------------+----------------+--------------------|
| 0 .. 3      | Magic Bytes         | 4              | ASCII "SDOC"       |
| 4 .. 5      | Format Version      | 2              | uint16 (Value: 1)  |
| 6 .. 7      | Header Length (H)   | 2              | uint16 (Total AAD) |
| 8           | KDF Identifier      | 1              | 0x01 = Argon2id    |
| 9 .. 12     | KDF Time Cost (t)   | 4              | uint32 (e.g. 3)    |
| 13 .. 16    | KDF Memory Cost (m) | 4              | uint32 (in KiB)    |
| 17          | KDF Parallelism (p) | 1              | uint8 (e.g. 1)     |
| 18 .. 33    | Salt                | 16             | CSPRNG Salt        |
| 34          | Cipher Identifier   | 1              | 0x01 = AES-256-GCM |
| 35 .. 46    | IV / Nonce          | 12             | 96-bit CSPRNG IV   |
| 47 .. 54    | Plaintext / Payload | 8              | uint64 length      |
|             | Original Size       |                |                    |
| 55 .. H-1   | Metadata JSON       | Variable       | UTF-8 string (JSON |
|             | (Optional AAD)      |                | filename, mime)    |
|-------------+---------------------+----------------+--------------------|
| H .. EOF    | Ciphertext + Tag    | Variable       | AES-256-GCM payload|
|             |                     |                | (Ciphertext + 16B  |
|             |                     |                | authentication tag)|
+-------------------------------------------------------------------------+
```

---

## 3. Cryptographic Binding & Authentication

1. **Associated Data (AAD)**:
   - The entire header from byte 0 to byte `H - 1` (inclusive) constitutes the **Additional Authenticated Data (AAD)** fed into `crypto.subtle.encrypt` and `crypto.subtle.decrypt`.
   - Any modification to magic bytes, version, KDF parameters, salt, IV, or metadata JSON causes the GCM tag verification to fail immediately.
2. **KDF Parameter Enforcement (DoS Prevention)**:
   - Before executing Argon2id, parser checks bounds:
     - `Version == 1`
     - `1 <= t <= 10`
     - `8192 <= m <= 262144` (8 MB to 256 MB)
     - `1 <= p <= 4`
   - Files exceeding these bounds are rejected immediately to protect against CPU/memory exhaustion attacks.
3. **Nonce Uniqueness**:
   - A fresh 12-byte nonce is drawn via `crypto.getRandomValues()` for every encryption operation.

---

## 4. Error Handling & Side-Channel Mitigation

- Decryption failures return a constant generic error: `ENCRYPTION_AUTHENTICATION_FAILED`.
- The system never reveals whether the password was close, whether the tag failed, or whether the padding failed.
- In-memory buffers are unreferenced upon failure.
