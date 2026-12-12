<div align="center">

<img src="public/icons/icon-128.png" alt="Digito logo" width="112" />

# Digito: A Secure Document Tools

**Protect, sign, verify, and encrypt sensitive documents—without ever leaving your device.**

Watermark ID cards, redact personal data permanently, sign PDFs with PAdES cryptography,<br />
detect tampered stamps, and lock files locally inside Chrome. Zero cloud uploads.

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4493F8?style=flat-square&logo=googlechrome&logoColor=white)](public/manifest.json)
[![Version](https://img.shields.io/badge/version-1.0.3-0f172a?style=flat-square)](package.json)
[![Offline First](https://img.shields.io/badge/processing-100%25%20offline-16a34a?style=flat-square)](#security-architecture)
[![MIT license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](LICENSE)

<sub>**English &amp; Bahasa Indonesia UI built in** (`EN` / `ID` toggle)</sub>

<br />

<a href="#get-started"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-4493F8?style=for-the-badge" height="38"></a>
<a href="https://mattoworks.com/digito/privacy"><img alt="Privacy Policy" src="https://img.shields.io/badge/Privacy%20Policy-0f172a?style=for-the-badge" height="38"></a>
<a href="mailto:contact@mattoworks.com"><img alt="Contact Mattoworks" src="https://img.shields.io/badge/Contact%20Us-2563eb?style=for-the-badge" height="38"></a>

<br /><br />

<img src="docs/store-assets/promo-marquee-1400x560.jpg" alt="Digito overview: Protect & Redact, PAdES Digital Sign, Verify & Anti-Tamper, and PDF Tools" width="960" />

<sub>Digito's local-only security workspace: zero external API calls, single <code>storage</code> permission, and verifiable cryptography in the browser.</sub>

</div>

## What Digito does

Need to send a scan of your ID card, sign a PDF contract, verify whether a signed file was altered, or lock sensitive records before sharing—without trusting an unknown web converter?

**Digito** runs the entire document security pipeline inside your browser's sandboxed memory. Original PDFs, images, passwords, and private signing keys never touch a remote server. Every export is processed locally using Web Crypto API, WebAssembly (`hash-wasm`), `pdf-lib`, and PDF.js, with minimal extension permissions (`storage` only).

<a id="get-started"></a>

## Get started

### Option 1: Load Unpacked from Source

With **Node.js >= 20** and **npm >= 10** installed:

```bash
git clone <repository-url>
cd sedocs
npm install
npm run build
```

Then load the compiled `dist/` folder in Google Chrome:

1. Open `chrome://extensions/` in Chrome.
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and select the `dist/` directory.
4. Pin **Digito** from the Chrome toolbar to launch the quick popup or full **Digito Workspace**.

### Option 2: Build a Release Archive

To verify the full test suite and generate a store-ready archive (`digito-extension-v1.0.3.zip`):

```bash
npm run typecheck
npm test
npm run package
```

## Showcases

Each tool operates strictly client-side and fails closed when cryptographic verification or structural integrity checks detect anomalies.

### Protect & Redact: Purpose-bound watermarks with permanent pixel flattening

<img src="docs/store-assets/screenshot-1-protect-1280x800.jpg" alt="Digito Protect tab showing diagonal verification watermark, permanent NIK and date-of-birth redaction boxes, and one-step sign checklist" width="840" />

Auto-detects sensitive patterns (16-digit NIK, dates of birth, addresses) in PDFs, strips matching underlying text streams, flattens opaque redaction boxes, scrubs document metadata, and wraps multi-line watermarks safely within 82% of page bounds. Supports **Protect & Sign at Once** in a single step.

### PAdES Digital Signing: RFC 5652 signatures with custom placement & resize

<img src="docs/store-assets/screenshot-2-sign-1280x800.jpg" alt="Digito Sign tab displaying ECDSA P-256 profile selection, PAdES reason input, and visual signature stamp" width="840" />

Signs PDFs using Web Crypto **ECDSA P-256** and **SHA-256** with proper `/ByteRange` isolation and detached CMS `SignedData`. Click anywhere on the PDF preview to place the signature block, drag to reposition, drag the bottom-right corner to resize (with enforced readable minimums), attach a custom PNG/JPG/WebP signature image, or **Re-sign** without re-uploading.

> Digito also signs PNG, JPG, and WebP images with embedded ECDSA metadata and optional password-locked hidden text.

### Verify & Anti-Tamper: Independent ByteRange and overlay audit

<img src="docs/store-assets/screenshot-3-verify-1280x800.jpg" alt="Digito Verify tab showing valid SHA-256 ByteRange integrity, clean incremental revision audit, and decrypted secure-text note" width="840" />

Performs an independent cryptographic and structural audit of signed PDFs and Digito-signed images. Flags unsigned visual stamps (`UNSIGNED_VISUAL_MARKS`) and post-signature incremental edits (`POST_SIGNATURE_MODIFICATION`), locking verification status strictly fail-closed whenever tampering is detected.

### Encrypt & Key Management: Authenticated `.sdoc` containers and `.skey` backups

<img src="docs/store-assets/screenshot-5-encrypt-1280x800.jpg" alt="Digito Encrypt and Key Management workspace showing AES-256-GCM parameters, local ECDSA profile card, and encrypted .skey backup controls" width="840" />

Wraps files into authenticated `.sdoc` containers using **AES-256-GCM** and memory-hard **Argon2id** key derivation with full header Associated Data (AAD). Generates local X.509 certificates and ECDSA keys stored in sandboxed `IndexedDB` (`SecureDocsDB`), with optional password-encrypted portable `.skey` backups.

### PDF Tools & Upcoming Converter: Everyday PDF utilities offline

<img src="docs/store-assets/screenshot-4-converter-1280x800.jpg" alt="Digito PDF Tools panel highlighting Compress, Merge, Split, Rotate, Images to PDF, and the upcoming bidirectional Converter" width="840" />

Compress, merge, split, rotate, and convert images into PDFs locally—plus an upcoming **Converter** for bidirectional Word, Excel, and PowerPoint ⇄ PDF conversions inside your browser.

<a id="security-architecture"></a>

## Security & Privacy Architecture

Digito is designed around verifiable client-side constraints:

| Component | Implementation | Location |
| :--- | :--- | :--- |
| **Extension Permissions** | Single minimal permission (`storage` only; exports use `Blob` URLs) | [manifest.json](public/manifest.json) |
| **Identity Protection** | Stream text scrubbing, opaque redaction, auto-wrapped watermarks | [identity-engine.ts](src/features/identity-protection/identity-engine.ts) |
| **PDF Digital Signing** | RFC 5652 / PAdES B-B detached CMS `SignedData`, ECDSA P-256 + SHA-256 | [signer.ts](src/core/pades/signer.ts) |
| **Tamper Analysis** | `/ByteRange` verification, incremental revision & anti-overlay checks | [tamper-analyzer.ts](src/core/pades/tamper-analyzer.ts) |
| **File Encryption** | Authenticated `.sdoc` container (`AES-256-GCM` + `Argon2id` KDF + AAD) | [sdoc.ts](src/core/crypto/sdoc.ts) |
| **Key Storage & Backup** | Sandboxed `IndexedDB` (`SecureDocsDB`) & encrypted `.skey` recovery | [key-service.ts](src/core/crypto/key-service.ts) |
| **Signed Images** | Embedded ECDSA signatures + password-locked hidden notes | [image-signing.ts](src/core/crypto/image-signing.ts) |

Full privacy documentation is published at **[mattoworks.com/digito/privacy](https://mattoworks.com/digito/privacy)**.

## Development & Testing

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run lint` | Lint source files with ESLint |
| `npm test` | Run unit & end-to-end tests (`vitest run`) |
| `npm run build` | Type-check and bundle extension into `dist/` |
| `npm run package` | Build and create `digito-extension-v1.0.3.zip` |

## Documentation & Support

- **[Privacy Policy](https://mattoworks.com/digito/privacy):** Data handling, single-purpose disclosure, and permission model.
- **Built-in Help & Feedback:** Accessible directly from the extension header (`?` guide modal and Feedback modal).
- **Email Support & Security Disclosures:** [contact@mattoworks.com](mailto:contact@mattoworks.com)

## Contributing

Contributions, bug reports, and format requests are welcome!
Open an issue or submit a pull request with your changes. Please ensure `npm run typecheck`, `npm run lint`, and `npm test` pass cleanly, and preserve the **zero-telemetry / offline-first** architecture (no external network requests).

## Legal Notice

Self-signed local X.509 certificates generated inside Digito provide cryptographic integrity, tamper evidence, and authorship binding for everyday verification. For legally regulated Indonesian electronic signatures requiring a government-accredited root CA (*Penyelenggara Sertifikasi Elektronik* / PSrE), consult an accredited provider listed within the extension's **Profiles** view.

## License

[MIT](LICENSE) — Copyright © 2026 [Mattoworks](https://mattoworks.com).

<br />

<div align="center">
  <sub>Powered by</sub><br />
  <a href="https://mattoworks.com">
    <img src="public/icons/mattoworks-logo.png" alt="Mattoworks" height="18" />
  </a>
</div>
