# SecureDocs — Privacy & Data Lifecycle Specification

## 1. Zero-Knowledge Local Architecture

SecureDocs is built on an absolute local-processing model. The extension contains **no telemetry, no remote crash reporters, no analytics, no cloud document parsers, and no synchronization servers**.

```
+-------------------------------------------------------------+
| Chrome Browser Session (Local Sandboxed Extension Process)  |
|                                                             |
|   +-------------------+          +--------------------+     |
|   | Original Document | -------> | Ephemeral Memory   |     |
|   | (User Selected)   |          | (ArrayBuffer)      |     |
|   +-------------------+          +--------------------+     |
|                                            |                |
|                                            v                |
|                                  [ Processing Engine ]      |
|                                            |                |
|                                            v                |
|   +-------------------+          +--------------------+     |
|   | Local Download    | <------- | Processed Result   |     |
|   | (Sanitized/Signed)|          | (Ephemeral Buffer) |     |
|   +-------------------+          +--------------------+     |
|                                            |                |
|                                            v                |
|                                  [ Session Cleanup ]        |
|                                  - Free Object URLs         |
|                                  - Reset ArrayBuffers       |
|                                  - Unreference Session      |
+-------------------------------------------------------------+
       |
       X  NO NETWORK TRANSMISSION (CSP: default-src 'self')
       X  NO CLOUD STORAGE
       X  NO EXTERNAL LOGS
```

---

## 2. Data Categories and Persistence Rules

| Data Category | Processed In Memory? | Persisted to IndexedDB? | Network Transmission? |
|---|---|---|---|
| **Original Document Bytes** | Yes (Ephemeral `ArrayBuffer`) | **NEVER** | **NEVER** |
| **Sanitized / Redacted Output** | Yes (Ephemeral `ArrayBuffer`) | **NEVER** (Exported via browser download only) | **NEVER** |
| **Decrypted Document Bytes** | Yes (Ephemeral `ArrayBuffer`) | **NEVER** | **NEVER** |
| **User Passwords** | Yes (TypedArray in KDF call) | **NEVER** | **NEVER** |
| **Device-Bound Private Keys** | Yes (`CryptoKey`, non-extractable)| **Yes** (IndexedDB structured cloning) | **NEVER** |
| **Exportable / Portable Keys** | Only during explicit export | Only after Argon2id password encryption | **NEVER** |
| **Public Certificates / Anchors**| Yes | Yes (IndexedDB `certificates` store) | **NEVER** |
| **Job History** | Metadata only (Type, timestamp, status) | Optional (Zero document content/names) | **NEVER** |
| **Structured Logs** | Console only (Sanitized, no PII) | **NEVER** | **NEVER** |

---

## 3. Session Cleanup Protocol

When a user closes Document Studio, cancels an ongoing job, or imports a new document:
1. Active `URL.createObjectURL` references are immediately revoked with `URL.revokeObjectURL()`.
2. Ephemeral `Uint8Array` views are zero-filled where possible before unreferencing.
3. React component states referencing the session are cleared.
4. Active Web Workers are messaged to terminate or reset their internal buffers.

---

## 4. Limitations of Browser Memory Sanitization

JavaScript runtimes (V8 in Google Chrome) employ automatic garbage collection and string deduplication.
- When an ArrayBuffer or string is garbage collected, the runtime does not guarantee immediate physical overwrite of underlying RAM pages.
- SecureDocs minimizes intermediate string copies and TypedArray allocations, but users should note that an attacker with root OS access or physical RAM dumping tools could theoretically recover discarded memory pages before they are reallocated by the OS.
