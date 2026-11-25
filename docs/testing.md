# SecureDocs — Testing Strategy and Verification Matrix

## 1. Testing Architecture

SecureDocs maintains an automated multi-layer test suite:

```
tests/
├── unit/
│   ├── validation.test.ts          # Magic byte detection, resource limits, malicious inputs
│   ├── watermark.test.ts           # Diagonal, repeated, opacity, purpose labels
│   ├── redaction.test.ts           # PDF text removal, canvas pixel baking, recovery tests
│   ├── pades-signing.test.ts       # ByteRange calculation, CMS SignedData, incremental update
│   ├── verification.test.ts        # ByteRange integrity, digest verification, certificate status
│   ├── tamper-analysis.test.ts     # Anti-overlay detection, unsigned stamps, post-sig modifications
│   ├── encryption.test.ts          # .sdoc format, Argon2id, AES-256-GCM, tampered header/cipher
│   └── key-management.test.ts      # Non-extractable CryptoKey, fingerprinting, portable backup
├── fixtures/                       # Test PDFs, images, valid/tampered .sdoc files
└── e2e/                            # End-to-end integration flows
```

---

## 2. Test Suites & Pass Criteria

### 2.1 Cryptographic Verification Matrix
- **SHA-256**: NIST test vectors verified.
- **ECDSA P-256**: Signing and verifying detached signatures.
- **Argon2id**: RFC 9106 test vectors verified against `hash-wasm`.
- **AES-256-GCM**: Encryption round-trip, wrong-password rejection, AAD tampering rejection, 1-bit ciphertext modification rejection.

### 2.2 PAdES & PDF Signing Tests
- Sign empty and multi-page PDFs using WebCrypto ECDSA P-256.
- Confirm ByteRange begins at 0, isolates `/Contents`, and ends at EOF.
- Validate that the signed PDF opens in independent viewers without syntax corruption.
- Modify 1 byte in the signed range; confirm verification engine flags `modified` / `signature_invalid`.

### 2.3 Redaction Sanitization Tests
- Place known sensitive text (`NIK 3201234567890001`) on a test PDF.
- Execute rectangular redaction over the region.
- Attempt text extraction via `pdfjs-dist` `getTextContent()`; assert string is completely absent from all stream operands.
- Inspect canvas pixel values in redacted bounding box; assert original colors are overwritten.

### 2.4 Anti-Overlay & Tamper Detection Tests
- Test 1: Unsigned PDF with a visual signature image. Expected: `UNSIGNED_VISUAL_MARKS`.
- Test 2: Signed PDF with text appended in an incremental update after signing. Expected: `POST_SIGNATURE_MODIFICATION`.
- Test 3: Signed PDF with a visual stamp placed in later revision. Expected: `SUSPICIOUS_OVERLAY`.
- Test 4: Corrupted ByteRange offsets. Expected: `INDETERMINATE` / `SIGNATURE_INVALID`.
- Test 5: Strict mode assertion: `canBeMarkedVerified === false` for all above.

---

## 3. Running Test Commands

```bash
# Run all unit and integration tests
npm run test

# Run tests with coverage
npm run test:coverage

# Run TypeScript typecheck
npm run typecheck

# Run linter
npm run lint
```
