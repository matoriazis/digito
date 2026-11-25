# SecureDocs — Architecture and Runtime Boundaries

## 1. System Overview

SecureDocs is a local-first document security toolkit packaged as a Chrome Extension (Manifest V3). Its core purpose is to enable users to protect sensitive identity documents (e.g., KTP, passports, driver licenses), apply and verify cryptographic PDF signatures, and encrypt files with password-derived keys, entirely on the user's machine.

```
+-----------------------------------------------------------------------------------+
| Chrome Extension Sandbox (Origin: chrome-extension://<id>)                        |
|                                                                                   |
|  +---------------------+   +-----------------------+   +-----------------------+  |
|  | Popup Entrypoint    |   | Options Entrypoint    |   | Studio Entrypoint     |  |
|  | - Quick actions     |   | - Key Management      |   | - Document Session    |  |
|  | - Studio launcher   |   | - Cert Management     |   | - Visual Watermarking |  |
|  | - Privacy status    |   | - Trust Anchors       |   | - Rect/Mask Redaction |  |
|  +---------------------+   | - Settings & Export   |   | - PAdES PDF Signing   |  |
|                            +-----------------------+   | - Tamper/Overlay Insp |  |
|                                                        | - AES-GCM Encrypt/Dec |  |
|                                                        +-----------------------+  |
|                                                                    |              |
|  +-------------------------------------------------------------+  |              |
|  | Web Workers & Core Engines                                  |  |              |
|  | - Document Validator (Magic bytes, resource bounds)         |<-+              |
|  | - PDF Redaction & Watermark Engine                          |                 |
|  | - PAdES Digital Signing Engine                              |                 |
|  | - Tamper Analysis & Anti-Overlay Engine (Strict fail-closed)|                 |
|  | - File Encryption Engine (.sdoc format: Argon2id + AES-GCM) |                 |
|  +-------------------------------------------------------------+                 |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  | Local Storage Subsystem                                                     |  |
|  | - IndexedDB / Dexie: `identities` (CryptoKey), `certificates`, `settings`    |  |
|  | - STRICT RULE: Never persist document bytes, decrypted data, or passwords   |  |
|  +-----------------------------------------------------------------------------+  |
|                                                                                   |
|  +-----------------------------------------------------------------------------+  |
|  | Background Service Worker                                                   |  |
|  | - Extension lifecycle and downloads trigger                                 |  |
|  | - Ephemeral, no persistent processing state                                 |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 2. Runtime Boundaries & Responsibilities

### 2.1 Studio (`src/entrypoints/studio/`)
The **Document Studio** is the primary workspace where document ingestion, processing, preview, and export occur.
- **Session Lifecycle**: Holds the ephemeral `DocumentSession` in memory for the duration of the tab.
- **Worker Coordination**: Spawns and messages processing engines.
- **Preview & Canvas**: Renders rasterized previews of original and sanitized documents.
- **Trust Presentation**: Exposes verification details, signature status, and tamper findings.
- **Cleanup**: Explicitly frees object URLs, resets typed arrays, and closes sessions when the user navigates away or resets.

### 2.2 Popup (`src/entrypoints/popup/`)
The **Popup** is a lightweight launcher that opens when the user clicks the extension toolbar icon.
- Provides immediate navigation buttons ("Open Document Studio", "Verify PDF", "Encrypt File", "Manage Keys").
- Displays active identity count and local privacy status.
- **Constraint**: Performs **no heavy document parsing or key operations** to ensure immediate UI responsiveness.

### 2.3 Options (`src/entrypoints/options/`)
The **Options Page** manages user identity keys and application preferences:
- Generation and deletion of device-bound signing identities (`CryptoKey`).
- Public key export (SPKI/PEM and SHA-256 fingerprint).
- Password-encrypted portable key backup creation and restoration.
- X.509 certificate import, inspection, and trust anchor management.
- Privacy & Security settings (strict mode toggle, default watermarks).

### 2.4 Background Service Worker (`src/entrypoints/background/`)
Chrome Manifest V3 terminates background service workers when idle.
- SecureDocs does **not** rely on the background service worker to maintain session state or execute long-running tasks.
- Only handles download coordination via `chrome.downloads` and extension installation events.

### 2.5 Web Workers & Processing Engines (`src/core/` and `src/workers/`)
- Ingest and validate file buffers.
- Compute SHA-256 hashes, CMS `SignedData`, and AES-256-GCM ciphertexts.
- Run Argon2id password hashing via WebAssembly.
- Structural analysis of PDF revisions, ByteRanges, and annotation objects.

---

## 3. Directory Structure

```text
securedocs/
├── public/
│   ├── icons/
│   │   ├── icon-16.png
│   │   ├── icon-48.png
│   │   └── icon-128.png
│   └── manifest.json
├── src/
│   ├── entrypoints/
│   │   ├── popup/
│   │   ├── options/
│   │   ├── studio/
│   │   └── background/
│   ├── features/
│   │   ├── document-manager/
│   │   ├── identity-protection/
│   │   ├── digital-signing/
│   │   ├── signature-verification/
│   │   ├── tamper-analysis/
│   │   ├── encryption/
│   │   ├── key-management/
│   │   └── security-center/
│   ├── core/
│   │   ├── crypto/
│   │   ├── document/
│   │   ├── pades/
│   │   ├── storage/
│   │   ├── validation/
│   │   ├── security/
│   │   └── errors/
│   ├── shared/
│   │   ├── components/
│   │   ├── types/
│   │   └── utils/
│   └── styles/
├── tests/
│   ├── unit/
│   ├── fixtures/
│   └── e2e/
├── docs/
├── vite.config.ts
├── tsconfig.json
└── package.json
```
