# SecureDocs — Cryptographic Design Specification

## 1. Cryptographic Policy & Standards

All cryptographic operations adhere to audited, NIST/RFC-standardized algorithms. Custom cryptographic primitives and unauthenticated modes (e.g. ECB, CBC without HMAC, unauthenticated stream ciphers) are strictly forbidden.

### Algorithm Matrix:

| Purpose | Algorithm | Parameters / Standards | Implementation Source |
|---|---|---|---|
| **Document Digest** | SHA-256 | FIPS 180-4, 256-bit output | W3C Web Cryptography API (`crypto.subtle.digest`) |
| **Personal Keypair** | ECDSA | Curve P-256 (secp256r1) with SHA-256 | W3C Web Cryptography API (`crypto.subtle.generateKey`) |
| **PDF CMS Signatures** | RFC 5652 / PAdES B-B | SignedAttributes, SHA-256, ECDSA / RSA | `pkijs` + Web Crypto API |
| **File Encryption** | AES-256-GCM | NIST SP 800-38D, 256-bit key, 96-bit unique IV, 128-bit tag | W3C Web Cryptography API (`crypto.subtle.encrypt`) |
| **Password KDF** | Argon2id | RFC 9106, Memory-hard, Time cost: 3, Memory: 64MB, Parallelism: 1 | Audited WebAssembly (`hash-wasm`) |
| **Portable Backup Wrapping** | AES-256-GCM | 256-bit derived key from Argon2id, Header as AAD | W3C Web Cryptography API |
| **Cryptographic Randomness** | CSPRNG | Unbiased uniform random bytes | `crypto.getRandomValues()` |

---

## 2. Key Categories & Separation

To eliminate cross-protocol attacks and key-reuse vulnerabilities, SecureDocs enforces complete separation across five distinct key types:

```
[Master Password]
       |
       v (Argon2id KDF: 64MB RAM, 3 iterations)
[Key-Encryption-Key (KEK)]
       |
       +---> Wraps/Encrypts Portable Backup File (.sdoc / .skey)
       |
[Document Encryption Key (DEK)] ---> AES-256-GCM (Unique 96-bit Nonce per document)
       |
[Device-Bound Signing Key] ------> ECDSA P-256 (extractable: false, IndexedDB)
       |
[Public Verification Key] -------> SPKI DER / Raw / X.509 Certificate
```

1. **Signing Private Key (`CryptoKey`)**:
   - Usage: `["sign"]`
   - Curve: NIST P-256.
   - Extractability: `false` for device-bound keys; `true` ONLY during an explicit, user-initiated portable backup export.
   - Persistence: Structured clone in IndexedDB `identities` store.
2. **Document Encryption Key**:
   - Ephemeral AES-256-GCM key derived directly per operation via Argon2id.
   - Usage: `["encrypt", "decrypt"]`.
   - Never stored in IndexedDB or localStorage.
3. **Password-Derived Key**:
   - 256-bit binary output produced from Argon2id(password, salt, t=3, m=64MB, p=1).
4. **Public Verification Key**:
   - Exported as SubjectPublicKeyInfo (SPKI) or PEM for fingerprinting.
   - SHA-256 fingerprint displayed in UI as a 64-character hex string or colon-delimited format (`XX:XX:...`).

---

## 3. PAdES Digital Signing Workflow (ETSI EN 319 142 / RFC 5652)

PDF signing adheres to the incremental update model:

```
+-------------------------------------------------------+
| Original PDF Bytes (Revision 1)                       |
+-------------------------------------------------------+
| Incremental Revision: Signature Field & Annot         |
| /ByteRange [ 0, OffsetA, OffsetB, LengthB ]           |
| /Contents < 0000000000... (Allocated 16KB Hex Buffer) > |
+-------------------------------------------------------+
| Incremental xref table & trailer                      |
| startxref pointing to incremental xref                |
| %%EOF                                                 |
+-------------------------------------------------------+
```

1. **ByteRange Computation**:
   - Range 1: Byte `0` to `OffsetA` (the `<` byte opening the `/Contents` hex string).
   - Range 2: Byte `OffsetB` (the `>` byte closing `/Contents`) to the very end of the file (`OffsetB + LengthB`).
2. **Digest Computation**:
   - `Digest = SHA-256( Bytes[0 .. OffsetA] || Bytes[OffsetB .. OffsetB + LengthB] )`.
3. **CMS SignedData Construction**:
   - `EncapsulatedContentInfo`: contentType = `1.2.840.113549.1.7.1` (`id-data`), detached.
   - `SignedAttributes`:
     - `1.2.840.113549.1.9.3` (`contentType`): `id-data`
     - `1.2.840.113549.1.9.4` (`messageDigest`): The 32-byte SHA-256 `Digest` of the ByteRange.
     - `1.2.840.113549.1.9.5` (`signingTime`): ISO 8601 UTC time.
     - `1.2.840.113549.1.9.16.2.47` (`signingCertificateV2`): SHA-256 hash of the signing certificate.
   - Digital signature generated over the DER-encoded `SignedAttributes` using the signer's private key (`crypto.subtle.sign`).
4. **Embedding**:
   - The resulting CMS `SignedData` is DER-encoded, hex-formatted, and padded with `0` up to the allocated placeholder size.
   - Placed exactly between `<` and `>` without altering any file offsets or ByteRange coordinates.
5. **Post-Signing Verification**:
   - The file is immediately re-parsed and validated prior to presenting a download button to the user.

---

## 4. Anti-Tamper & Anti-Overlay Analysis Policy

Section 9A mandates that SecureDocs **fail closed** when verifying documents with ambiguous, unsigned, or post-signature modifications:

```
                       [ Input PDF Document ]
                                  |
                                  v
                      [ Structural PDF Parser ]
                                  |
         +------------------------+------------------------+
         |                                                 |
         v                                                 v
[ Revision & ByteRange Check ]               [ Visual Mark & Overlay Scan ]
- Multiple %%EOF detected?                   - Text containing "signature"?
- ByteRange covers whole revision?           - Image XObjects in margin/sign areas?
- Changes after signature revision?          - Annotations (/Stamp, /Widget, /FreeText)?
         |                                                 |
         +------------------------+------------------------+
                                  |
                                  v
                   [ Tamper Policy Evaluator ]
                                  |
   +------------------------------+------------------------------+
   | PASS                         | FAIL-CLOSED OUTCOMES         |
   | - Cryptographic CMS valid    | - UNSIGNED_VISUAL_MARKS      |
   | - ByteRange exact match      | - POST_SIGNATURE_MODIFICATION|
   | - No subsequent revisions    | - SUSPICIOUS_OVERLAY         |
   | - Signer trust evaluated     | - SIGNATURE_INVALID          |
   |                              | - INDETERMINATE              |
   +------------------------------+------------------------------+
                                  |
                                  v
                    canBeMarkedVerified = false
                    UI override blocked!
```
