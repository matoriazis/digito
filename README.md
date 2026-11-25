# SecureDocs

Privacy-first Chrome Extension for identity-document protection, PDF digital signing, signature verification, and local file encryption.

> **Primary constraint**: Client-side local processing. Original documents and private signing keys are never uploaded to any server or external cloud service.

---

## Features

- **Identity Document Protection**:
  - Purpose-bound text watermarking (diagonal, repeated, custom opacity, recipient labels).
  - Verifiable rectangular and pattern masking (NIK, address, date-of-birth, photo).
  - Irreversible redaction with verified text-layer elimination and pixel flattening.
- **PAdES Digital Signing**:
  - RFC 5652 / PAdES B-B compliant PDF signing with Web Crypto ECDSA P-256 and SHA-256.
  - Proper `/ByteRange` isolation and detached CMS `SignedData` construction.
  - Independent post-signing validation.
- **Signature Verification & Anti-Overlay Tamper Analysis**:
  - ByteRange and cryptographic digest verification.
  - Independent structural analysis of incremental PDF revisions.
  - Strict anti-overlay detection: flags visual signatures lacking cryptographic backing (`UNSIGNED_VISUAL_MARKS`).
  - Detects post-signature modifications (`POST_SIGNATURE_MODIFICATION`).
  - Fails closed in strict mode: `canBeMarkedVerified` is locked to `false` when tampering or unverified visual marks are detected.
- **Local File Encryption (`.sdoc`)**:
  - Authenticated symmetric container format combining AES-256-GCM and memory-hard Argon2id KDF.
  - Full header authenticated as Associated Data (AAD).
  - Strict parameter bounding against denial-of-service.
- **Local Key Management**:
  - Device-bound non-extractable keys in IndexedDB.
  - Optional password-encrypted portable backup.

---

## Development & Build

### Prerequisites
- Node.js >= 20
- npm >= 10

### Commands
```bash
# Install dependencies
npm install

# Run tests
npm run test

# Type-check TypeScript
npm run typecheck

# Lint source code
npm run lint

# Build extension package
npm run build
```

---

## Loading the Extension in Google Chrome

1. Run `npm run build` to compile the extension into the `dist/` directory.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top-right corner.
4. Click **Load unpacked** in the top-left corner.
5. Select the `dist/` directory inside this repository.
6. The SecureDocs icon will appear in your Chrome toolbar. Click it to open the popup or launch the full Document Studio!
