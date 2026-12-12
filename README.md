# Digito — A Secure Document Tools

**Privacy-first, 100% offline-first Chrome Extension (Manifest V3) for identity-document protection, PAdES digital signing, tamper verification, local file encryption, and PDF utilities.**

> **Zero-Transmission Architecture:** Every operation runs locally inside your browser using Web Crypto API, WebAssembly (`hash-wasm`), PDF.js, and `pdf-lib`. Original documents, passwords, and cryptographic private keys never leave your device.

---

## Key Features

### 1. Identity Document Protection (`Protect`)
- **Purpose-Bound Watermarking:** Diagonal, centered, or repeated grid watermarks with custom text, recipient, purpose, date, opacity, color, font size, and automatic multi-line wrapping scaled safely inside page bounds.
- **Sensitive Data Detection & Masking:** Automatic detection of sensitive fields (e.g., 16-digit NIK, dates, addresses) plus custom redaction boxes.
- **Irreversible Redaction & Scrubbing:** Eliminates underlying PDF text-stream data and flattens redactions into opaque geometry; strips document metadata (`Author`, `Title`, etc.).
- **One-Step Protect & Sign:** Optional *"Sign this document at once"* workflow to protect and cryptographically sign in one action.

### 2. Digital Signing (`Sign`)
- **PAdES B-B Compliant PDF Signing:** RFC 5652 detached CMS `SignedData` using Web Crypto ECDSA (`P-256`) and `SHA-256` with proper `/ByteRange` isolation.
- **Interactive Signature Placement & Resizing:** Optional click-to-place, drag-to-move, and corner-resize visual signature block on multi-page PDF previews (with enforced minimum readable dimensions and default fallback).
- **Custom Signature Image & Re-sign:** Supports Default Digito Stamp or custom PNG/JPG/WebP signature images, plus a **Re-sign This Document** flow.
- **Signed Images:** Digitally sign PNG, JPG, and WebP images with embedded ECDSA signatures, public metadata notes, and optional password-locked hidden secure text.

### 3. Independent Verification & Anti-Tamper Audit (`Verify`)
- **Cryptographic Verification:** Validates `/ByteRange` hashes, CMS signatures, and embedded X.509 certificates.
- **Anti-Overlay & Tamper Detection:** Inspects incremental PDF revisions and fails closed when post-signature edits (`POST_SIGNATURE_MODIFICATION`) or unbacked visual stamps (`UNSIGNED_VISUAL_MARKS`) are detected.
- **Image Verification & Secure-Text Unlock:** Verifies Digito-signed images and unlocks password-protected hidden notes.

### 4. Local File Encryption (`.sdoc`) & Key Management
- **Authenticated Encryption (`.sdoc`):** Encrypts files with **AES-256-GCM** and memory-hard **Argon2id** key derivation, authenticating the full container header as Associated Data (AAD).
- **Cryptographic Profiles (`IndexedDB`):** Generate ECDSA P-256 identities and self-signed X.509 certificates locally via `SecureDocsDB`.
- **Portable Key Backups (`.skey`):** Export and restore extractable private keys and certificates in Argon2id + AES-256-GCM encrypted `.skey` files.

### 5. Offline PDF Utilities (`PDF Tools`)
- **Compress PDF:** Lossless structural object-stream optimization and rasterized compression modes.
- **Merge, Split, Rotate & Images to PDF:** Reorder, combine, extract pages, rotate pages, and convert images into PDFs completely offline.
- **Upcoming:** Bidirectional local **Converter** (Word, Excel, PowerPoint ⇄ PDF).

---

## Privacy & Minimal Permissions

Digito requests only **one** extension permission in `public/manifest.json`:
- `storage` — Used strictly to store local cryptographic profiles, X.509 certificates, and UI language preferences (`EN` / `ID`) on your device.
- **Zero telemetry, zero analytics, and zero external network requests.** File downloads use local browser `Blob` URLs (`URL.createObjectURL`).

---

## Tech Stack

- **UI:** React 18, TypeScript, Vite, Lucide Icons
- **Cryptography:** Web Crypto API (ECDSA P-256, SHA-256, AES-256-GCM), `hash-wasm` (Argon2id), `@peculiar/x509`, `@peculiar/asn1-cms`, `pkijs`
- **PDF & Compression:** `pdf-lib`, `pdfjs-dist`, `pako`
- **Local Storage:** Dexie (`IndexedDB`) & `chrome.storage.local`
- **Testing:** Vitest (unit & end-to-end tests)

---

## Getting Started

### Prerequisites
- **Node.js** >= 20
- **npm** >= 10

### Installation & Scripts
```bash
# Install dependencies
npm install

# Run unit & E2E tests
npm test

# Type-check TypeScript
npm run typecheck

# Lint source code
npm run lint

# Build production extension into dist/
npm run build

# Build and create release archive (digito-extension-v1.0.3.zip)
npm run package
```

### Load Unpacked in Chrome
1. Run `npm run build`.
2. Open `chrome://extensions/` in Google Chrome.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the generated `dist/` folder.

---

## Contributing

Contributions, bug reports, and feature suggestions are welcome!
1. Fork the repository and create your branch (`git checkout -b feat/my-feature`).
2. Ensure `npm run typecheck`, `npm run lint`, and `npm test` pass cleanly.
3. Submit a Pull Request describing your changes and security considerations (remember: **no external network calls or telemetry**).

---

## Security & Contact

- **Privacy Policy:** https://mattoworks.com/digito/privacy
- **Feedback & Security Disclosures:** `contact@mattoworks.com`

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

Built by **Mattoworks** (`PT MATTOWORKS TEKNOLOGI NUSANTARA`).
