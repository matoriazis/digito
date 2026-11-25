# SecureDocs — Supported Formats and Operational Limits

## 1. Supported Document & Container Formats

| Format | Magic Bytes | Identity Protection | PDF Signing | Signature Verification | File Encryption |
|---|---|---|---|---|---|
| **PDF** | `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`) | Yes (Watermark & Redact) | Yes (PAdES / CMS) | Yes (ISO 32000-1 / PAdES) | Yes |
| **JPEG** | `0xFF 0xD8 0xFF` | Yes (Watermark & Redact) | No | No | Yes |
| **PNG** | `0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A` | Yes (Watermark & Redact) | No | No | Yes |
| **WebP** | `RIFF....WEBP` | Yes (Watermark & Redact) | No | No | Yes |
| **SDOC** | `SDOC` (`0x53 0x44 0x4F 0x43`) | No | No | No | Yes (Container format) |

*Note: Microsoft Office documents (.docx, .xlsx, .pptx) and legacy .doc files are explicitly unsupported in the initial release to eliminate the attack surface of complex office macro/XML parsers.*

---

## 2. Resource & Operational Limits

To protect user systems against denial of service, memory exhaustion, and image decompression bombs, the document pipeline enforces strict caps:

| Parameter | Limit | Failure Response |
|---|---|---|
| **Maximum File Size** | 50 MB | File rejected during initial size check |
| **Maximum PDF Page Count** | 200 pages | Rejection during structural validation |
| **Maximum Image Dimensions** | 12,000 x 12,000 pixels | Image rejected before canvas rasterization |
| **Maximum Total Image Pixels**| 144,000,000 pixels | Protected against zip/decompression bombs |
| **Argon2id Max Memory** | 256 MB (262,144 KiB) | KDF parameters outside bounds rejected |
| **Concurrent Jobs** | 1 active job per tab | Parallel processing blocked to avoid contention |
