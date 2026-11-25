# Library Evaluation and Architectural Decision Record

## 1. Executive Summary

SecureDocs is a client-side Chrome Extension operating under Manifest V3 (MV3). All document processing, watermarking, redaction, digital signing, signature verification, and encryption must happen strictly locally without exfiltrating document bytes or private keys to external servers.

This document records the evaluation of core libraries across:
1. PDF digital signing and PAdES/CMS interoperability
2. PDF manipulation and incremental updating
3. Cryptographic primitives and Web Crypto integration
4. Password-based key derivation (KDF)
5. Local persistence and IndexedDB structured cloning
6. Image and canvas processing

---

## 2. Evaluation Criteria

For each candidate library, the following mandatory criteria are evaluated:
- **Browser & MV3 compatibility**: Runs within extension pages (popup, options, studio) and Web Workers without Node.js native bindings (`fs`, `crypto`, native addons) or blocked CSP techniques (`eval`, `new Function`).
- **PAdES / CMS correctness**: Capable of creating and parsing RFC 5652 CMS `SignedData`, handling detached signatures, correct PDF `/ByteRange` hashing, embedding in `/Contents`, and validating cryptographic digests.
- **Incremental update support**: Capable of appending signature dictionaries and revisions according to ISO 32000-1 / ISO 32000-2 without corrupting existing byte offsets or earlier signatures.
- **Key compatibility**: Supports ECDSA P-256 (SHA-256) and RSA (SHA-256) via Web Crypto `CryptoKey` or standard DER/SPKI formats.
- **Supply chain and security**: Active maintenance, permissive license (MIT/Apache 2.0/BSD), low vulnerability surface, zero tracking/telemetry.

---

## 3. Detailed Component Evaluations

### 3.1 PDF Manipulation & Incremental Updates

#### Candidate A: `pdf-lib` (Selected for PDF Assembly & Sanitization)
- **Version**: 1.17.1
- **License**: MIT
- **Capabilities**:
  - Full client-side PDF parser and builder in pure JavaScript/TypeScript.
  - Generates valid PDF syntax: catalog, pages, annotations, form fields, AcroForm, stream objects.
  - Provides low-level AST manipulation (`PDFDocument`, `PDFDict`, `PDFName`, `PDFArray`, `PDFHexString`, `PDFStream`).
  - Supports incremental dictionary allocation and byte-offset calculation.
  - Can embed fonts, rasterized images, vector paths, and manipulate annotations.
- **Limitations**:
  - Does not include out-of-the-box PAdES CMS signing or signature verification logic.
  - Incremental save (`save({ useObjectStreams: false })`) can rewrite xrefs unless carefully controlled.
- **Architectural Decision**: Use `pdf-lib` for PDF structural operations, drawing visual watermarks, form field creation, page rasterization/sanitization, and low-level object creation. Pair with a dedicated CMS/ByteRange signing engine.

#### Candidate B: `pdfjs-dist` (Selected for PDF Rendering & Text Extraction Inspection)
- **Version**: 4.10.x / 6.x
- **License**: Apache 2.0
- **Capabilities**:
  - Industry-standard PDF rendering engine developed by Mozilla.
  - Renders PDF pages to HTML5 Canvas in browser and Web Worker contexts.
  - Reliable text content extraction (`getTextContent()`), annotation reading, and structure parsing.
- **Architectural Decision**: Used for high-fidelity client-side rendering in Document Studio and independent verification of redacted text layers in the test harness.

---

### 3.2 PDF Digital Signing & CMS Engine

#### Candidate A: `pkijs` + `@peculiar/x509` (Selected Primary CMS/PAdES Engine)
- **Version**: `pkijs` 4.0.1, `@peculiar/x509` 3.1.0, `@peculiar/asn1-cms` 3.0.0
- **License**: MIT
- **Capabilities**:
  - Built specifically for Web Crypto API in browser and worker environments.
  - Full RFC 5652 CMS `SignedData` construction, parsing, and cryptographic verification.
  - Supports detached signatures (`attachedWithData: false`).
  - Correct encoding of signed attributes: `id-contentType`, `id-messageDigest`, `id-signingTime`, and PAdES `id-aa-signingCertificateV2`.
  - Native support for Web Crypto `CryptoKey` (ECDSA P-256 / RSA) for direct signing without extracting non-extractable private keys!
  - `@peculiar/x509` provides standards-compliant X.509 certificate generation, DER/PEM decoding, extension parsing, and chain validation.
- **Evaluation against PAdES Baseline**:
  - **PAdES B-B**: Supported. The CMS `SignedData` includes signer certificate, signing time, message digest, and signing certificate reference (`id-aa-signingCertificateV2`).
  - **Incremental ByteRange**: The signing pipeline calculates ByteRanges `[0, offset1, offset2, len2]`, SHA-256 hashes the signed byte ranges, signs the CMS structure with WebCrypto, and embeds the DER hex string into `/Contents`.
- **Architectural Decision**: Adopt `pkijs` and `@peculiar/x509` as the primary cryptographic signature generation and verification engine.

#### Candidate B: Custom / Home-grown CMS implementation
- **Evaluation**: Violates rule 5 ("Do not invent cryptographic protocols. Use maintained, reviewed implementations"). Rejected.

---

### 3.3 Cryptographic Primitives & Password KDF

#### Web Crypto API (`crypto.subtle`) (Selected for Symmetric & Asymmetric Crypto)
- **Standard**: W3C Web Cryptography API.
- **Algorithms**:
  - SHA-256 (`crypto.subtle.digest`)
  - ECDSA P-256 with SHA-256 (`crypto.subtle.sign`, `crypto.subtle.verify`, `crypto.subtle.generateKey`)
  - AES-256-GCM (`crypto.subtle.encrypt`, `crypto.subtle.decrypt`, `crypto.subtle.importKey`)
- **Key Storage**: Structured cloning of `CryptoKey` into IndexedDB (`extractable: false` for device-bound keys).
- **Security Assessment**: Native browser implementation implemented in C++/Rust inside Chrome's cryptographic sandbox (BoringSSL). Fast, memory-isolated, and constant-time where supported.

#### Candidate for Password KDF: `hash-wasm` (Selected for Argon2id)
- **Version**: 4.13.0
- **License**: MIT
- **Capabilities**:
  - Audited WebAssembly implementation of Argon2id (RFC 9106).
  - Pure WASM compiled from reference C implementation with zero runtime network requests or remote dependencies.
  - Bundled directly with extension assets (CSP compliant: `'wasm-unsafe-eval'` or precompiled streaming).
  - Explicit parameter bounds: memory cost (e.g. 64 MB), time cost (iterations = 3), parallelism (1).
- **Comparison with PBKDF2**:
  - PBKDF2 in WebCrypto is vulnerable to GPU/ASIC acceleration for password cracking.
  - Argon2id provides memory-hard protection against offline dictionary and brute-force attacks on `.sdoc` containers.
- **Architectural Decision**: Use `hash-wasm` Argon2id for password derivation, followed by AES-256-GCM in Web Crypto.

---

### 3.4 Local Storage & Persistence

#### `dexie` (Selected IndexedDB Wrapper)
- **Version**: 4.0.11
- **License**: Apache 2.0
- **Capabilities**:
  - Type-safe, promise-based wrapper over IndexedDB.
  - Fully supports structured cloning of non-extractable Web Crypto `CryptoKey` instances.
  - Strict schema versioning and transactional guarantees.
- **Data Stores**:
  - `identities`: Metadata + `CryptoKey` (signing key pair).
  - `certificates`: Imported DER certificates and trust metadata.
  - `settings`: Application configuration (strict mode, watermark defaults).
  - `jobs`: Ephemeral job records (status, timestamps; zero document bytes).
- **Prohibited**: Never store document bytes, decrypted text, passwords, or raw private key bits.

---

## 4. Summary of Technology Matrix

| Layer | Selected Library | Justification |
|---|---|---|
| PDF Manipulation | `pdf-lib` (1.17.1) | Clean client-side PDF construction and AST inspection |
| PDF Rendering & Text Test | `pdfjs-dist` | Mozilla's standard PDF engine; accurate preview & testing |
| CMS / PAdES Signing | `pkijs` (4.0.1) + `@peculiar/asn1-cms` | Web Crypto native, RFC 5652 compliant, PAdES B-B capable |
| Certificate Engine | `@peculiar/x509` (3.1.0) | RFC 5280 X.509 parsing, building, and validation |
| Cryptographic Primitives | W3C Web Crypto API | Browser-native, hardware/OS protected, non-extractable keys |
| Password KDF | `hash-wasm` Argon2id (4.13.0) | Audited WASM implementation of memory-hard RFC 9106 |
| Persistence | `dexie` (4.0.11) | Structured cloning support for IndexedDB `CryptoKey` |
| UI Framework | React 18 + TypeScript + Vite | Componentized UI, strict type safety, fast builds |
| Testing | Vitest | High-speed unit and integration test runner with Node WebCrypto |
