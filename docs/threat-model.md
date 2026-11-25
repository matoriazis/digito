# SecureDocs — Threat Model and Security Assessment

## 1. Scope & System Assets

### High-Value Assets:
1. **Document Plaintext**: Scans or PDFs of government IDs (KTP, Passports, SIM), financial statements, contracts.
2. **Private Signing Keys**: Asymmetric ECDSA P-256 private keys used to produce non-repudiable digital signatures.
3. **Encryption Keys & Passwords**: Symmetric AES-256 keys and plaintext passwords used to lock `.sdoc` containers.
4. **Integrity Guarantees**: Cryptographic verdicts on whether a signed document was altered or possesses an unbacked visual stamp.

### Trust Boundaries:
- **Untrusted External Web**: Websites, external web origins, remote APIs.
- **Untrusted User Input**: Uploaded PDFs, images, encrypted `.sdoc` files (potentially malformed, containing decompression bombs, or crafted to trigger memory exhaustion).
- **Trusted Local Runtime**: Extension origin (`chrome-extension://<extension_id>`), isolated from web pages. No content scripts injected into third-party sites.
- **Underlying Host OS & Browser Profile**: Subject to physical device security.

---

## 2. Threat Analysis Matrix (STRIDE)

| Threat | Description | Attack Vector | Mitigation in SecureDocs | Residual Risk |
|---|---|---|---|---|
| **Spoofing (Visual Signature)** | Attacker pastes a signature image or seal onto an unsigned PDF | User or verifier believes document is signed | Anti-overlay engine parses `/ByteRange` and CMS `/Contents`. Flags unsigned visual marks as `UNSIGNED_VISUAL_MARKS`. Fails closed. | Highly sophisticated raster manipulations cannot be cryptographically proven without an authoritative issuer. |
| **Tampering (Post-Signature)** | Attacker alters text or adds an annotation after signing | PDF incremental update adds new objects or overrides fields | Engine inspects all revisions (`%%EOF`), cross-reference tables, and ByteRanges. Detects changes beyond signed byte range. Verdict: `POST_SIGNATURE_MODIFICATION`. | Permitted form filling can be allowed only under explicit DocMDP policies. |
| **Information Disclosure (Doc Exfiltration)** | Malware or malicious script leaks document bytes to external server | XSS or unauthorized network fetch | Strict CSP (`default-src 'self'`). Zero remote endpoints. Manifest has NO host permissions (`<all_urls>` is prohibited). | Compromised browser binary or malicious extension with debugger permission. |
| **Information Disclosure (Key Extraction)** | Malicious code inside origin attempts to read private signing key | Invoking `crypto.subtle.exportKey` | Keys are generated with `extractable: false`. Browser prevents export of raw private key bytes even from same origin. | Memory scraping if host OS is root compromised. |
| **Denial of Service (Resource Bomb)** | Attacker sends a 10,000-page PDF or 50,000x50,000 px image decompression bomb | Browser tab crashes, memory exhaustion | Strict ingestion limits: max 50 MB file size, max 200 pages, max 12,000x12,000 px. Pre-checks before decoding. | User with underpowered hardware may still experience temporary lag during intensive Argon2id hashing. |
| **Elevation of Privilege (Extension Hijack)** | Malicious website communicates with extension | `externally_connectable` or content scripts | SecureDocs registers **NO content scripts** and does not enable `externally_connectable`. Extension pages run only inside isolated extension tabs. | Local malicious extension with native messaging. |
| **Repudiation (Fake Redaction)** | User blackouts sensitive NIK or text with a visual box, but raw text stream remains | Verifier copies text or inspects stream to extract redacted PII | PDF sanitization replaces affected pages with sanitized flattened raster layers or strips stream operands. Test harness verifies zero text extraction. | User failing to select the proper redaction boundary. |

---

## 3. Residual Risks & Security Disclaimers

1. **JavaScript Memory Immutability**: In JavaScript, strings and TypedArrays cannot be reliably zeroized in RAM due to Garbage Collection (V8 GC) and memory compaction. SecureDocs minimizes copies and releases references immediately, but cannot guarantee cryptographic memory zeroization.
2. **Device-Bound vs. Hardware-Backed**: Non-extractable Web Crypto keys stored in IndexedDB are protected from JavaScript export, but are stored in Chrome's encrypted profile database. They are not backed by a FIPS 140-2 Level 3 Hardware Security Module (HSM) or smartcard unless connected via WebAuthn/PKCS#11.
3. **Raster Identity Document Authenticity**: If an attacker imports a flattened JPEG that was already manipulated in Photoshop before importing into SecureDocs, client-side heuristics (EXIF, compression artifacts) can only provide best-effort warnings. Cryptographic authenticity cannot be retroactive.
