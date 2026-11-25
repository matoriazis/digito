# SecureDocs — Release Security Checklist

Before publishing or distributing any build of the SecureDocs Chrome Extension, verify and check each requirement:

## 1. Manifest V3 & Extension Permissions
- [ ] `manifest_version` is set to `3`.
- [ ] `permissions` contains **only** `["storage", "downloads"]`.
- [ ] No `activeTab`, `tabs`, `scripting`, `webRequest`, or `<all_urls>` permissions.
- [ ] No content scripts registered.
- [ ] No `externally_connectable` declarations.
- [ ] Content Security Policy (`content_security_policy.extension_pages`) is strictly `default-src 'self'; script-src 'self'; object-src 'none';`.

## 2. Supply Chain & Code Integrity
- [ ] All third-party libraries bundled locally into `dist/`.
- [ ] Zero CDN scripts, remote fonts, or external analytics tags.
- [ ] `npm run audit` passes with zero production vulnerabilities.
- [ ] TypeScript compilation (`npm run typecheck`) passes with 0 errors under `strict: true`.
- [ ] All unit and cryptographic tests (`npm run test`) pass.

## 3. Cryptographic & Privacy Verification
- [ ] Private signing keys marked `extractable: false` for device-bound identities.
- [ ] Keys stored via IndexedDB structured cloning, never raw strings or JSON.
- [ ] Nonce/IV generated fresh via `crypto.getRandomValues()` for every AES-256-GCM operation.
- [ ] Argon2id memory and time cost within strict parameter bounds.
- [ ] No passwords, private keys, or document bytes logged to console.
- [ ] Session buffers revoked and cleared upon completion.

## 4. Tamper & PAdES Assurance
- [ ] PDF digital signatures construct valid ByteRange and CMS SignedData.
- [ ] Visual signature marks without cryptographic backing fail closed (`UNSIGNED_VISUAL_MARKS`).
- [ ] Modifications made after a signature trigger `POST_SIGNATURE_MODIFICATION`.
- [ ] UI cannot override failed verification decisions (`canBeMarkedVerified === false`).
