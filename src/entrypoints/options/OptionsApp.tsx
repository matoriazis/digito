import React, { useState, useEffect } from "react";
import {
  Shield,
  Key,
  Download,
  Upload,
  Trash2,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  Award,
  ExternalLink,
} from "lucide-react";
import { db, StoredIdentity, StoredCertificate } from "../../core/storage/db";
import {
  createPersonalIdentity,
  restoreIdentityFromBackup,
  deleteIdentity,
  spkiToPem,
} from "../../core/crypto/key-service";
import { exportPortableKeyBackup } from "../../core/crypto/key-backup";
import {
  parseX509Certificate,
  storeCertificate,
  listStoredCertificates,
  deleteStoredCertificate,
  INDONESIAN_PSRE_PROVIDERS,
} from "../../core/crypto/certificates";
import { useI18n, LanguageToggle } from "../../shared/i18n/useI18n";
import { DigitoLogo } from "../../shared/components/DigitoLogo";
import { MattoworksBadge } from "../../shared/components/MattoworksBadge";
import { FeedbackModal } from "../../shared/components/FeedbackModal";

export const OptionsApp: React.FC = () => {
  const { locale, setLocale, t } = useI18n();
  const [identities, setIdentities] = useState<StoredIdentity[]>([]);
  const [certificates, setCertificates] = useState<StoredCertificate[]>([]);
  const [newKeyName, setNewKeyName] = useState("");
  const [allowBackupKey, setAllowBackupKey] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Backup & Restore state
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [restorePassphrase, setRestorePassphrase] = useState("");

  useEffect(() => {
    refreshAll();
  }, []);

  async function refreshAll() {
    try {
      const ids = await db.identities.toArray();
      setIdentities(ids);
      const certs = await listStoredCertificates();
      setCertificates(certs);
    } catch {
      // Storage unavailable
    }
  }

  async function handleCreateKey() {
    if (!newKeyName.trim()) return;
    setErrorMsg(null);
    try {
      await createPersonalIdentity(newKeyName.trim(), { extractable: allowBackupKey });
      setNewKeyName("");
      setStatusMsg(
        allowBackupKey
          ? "Created backup-ready ECDSA P-256 signing profile."
          : "Created device-locked ECDSA P-256 signing profile."
      );
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDeleteKey(id: string) {
    if (confirm("Are you sure you want to delete this signing identity?")) {
      await deleteIdentity(id);
      setStatusMsg("Identity deleted.");
      await refreshAll();
    }
  }

  async function handleExportPem(identity: StoredIdentity) {
    if (!identity.publicKeySpki) return;
    const pem = spkiToPem(identity.publicKeySpki);
    const blob = new Blob([pem], { type: "application/x-pem-file" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${identity.name.replace(/\s+/g, "_")}-public.pem`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportBackup(identity: StoredIdentity) {
    if (!backupPassphrase || backupPassphrase.length < 8) {
      setErrorMsg("Backup passphrase must be at least 8 characters.");
      return;
    }
    if (!identity.privateKey) {
      setErrorMsg("Private key reference is not available for export.");
      return;
    }
    if (!identity.privateKey.extractable) {
      setErrorMsg(
        "Device-bound identity cannot be exported. Non-extractable keys are locked to this device profile."
      );
      return;
    }

    try {
      const certRec = await db.certificates.get(identity.id);
      const backupBytes = await exportPortableKeyBackup(
        identity.privateKey,
        {
          name: identity.name,
          fingerprint: identity.publicKeyFingerprint,
          certificateDer: certRec?.der,
        },
        backupPassphrase
      );
      const blob = new Blob([backupBytes as unknown as BlobPart], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${identity.name.replace(/\s+/g, "_")}.skey`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupPassphrase("");
      setStatusMsg("Encrypted key backup exported successfully.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleImportBackupFile(file: File) {
    if (!restorePassphrase) {
      setErrorMsg("Enter passphrase to decrypt the backup.");
      return;
    }
    setErrorMsg(null);
    try {
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const restored = await restoreIdentityFromBackup(bytes, restorePassphrase);

      setRestorePassphrase("");
      setStatusMsg(`Profile "${restored.name}" restored and ready to sign.`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Backup restoration failed.");
    }
  }

  async function handleImportCertFile(file: File) {
    try {
      const arrayBuf = await file.arrayBuffer();
      const certInfo = await parseX509Certificate(arrayBuf);
      await storeCertificate(certInfo, true); // save as trust anchor
      setStatusMsg(`Imported certificate: ${certInfo.subject}`);
      await refreshAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import certificate.");
    }
  }

  return (
    <div style={{ maxWidth: 960, width: "100%", margin: "0 auto", padding: "clamp(1rem, 3vw, 2rem) clamp(0.75rem, 3vw, 1.5rem)" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <DigitoLogo size={38} />
          <div>
            <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700 }}>
              {t("options.title")}
            </h1>
            <span style={{ fontSize: "0.875rem", color: "#64748b" }}>
              {t("options.subtitle")}
            </span>
          </div>
        </div>
        <LanguageToggle locale={locale} setLocale={setLocale} />
      </div>

      {statusMsg && <div className="alert alert-info" style={{ marginBottom: 16 }}>{statusMsg}</div>}
      {errorMsg && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{errorMsg}</div>}

      {/* 1. Signing Identities */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px 0" }}>Local Signing Identities</h2>
        <p style={{ fontSize: "0.8125rem", color: "#64748b", margin: "0 0 16px 0" }}>
          Private keys are generated with W3C Web Crypto (`extractable: false`) and stored in IndexedDB structured cloning. They cannot be exported via scripts.
        </p>

        <div className="form-inline-row" style={{ marginBottom: 10 }}>
          <input
            className="input"
            placeholder="New Identity Name (e.g. Work Signature Key)"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
          />
          <button onClick={handleCreateKey} className="btn btn-primary" style={{ whiteSpace: "nowrap" }}>
            <Key size={14} />
            Generate Keypair
          </button>
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: "0.75rem",
            marginBottom: 20,
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={allowBackupKey}
            onChange={(e) => setAllowBackupKey(e.target.checked)}
            style={{ accentColor: "var(--color-accent)" }}
          />
          <span>{t("keys.allowBackupLabel")}</span>
        </label>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {identities.map((id) => (
            <div
              key={id.id}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                border: "1px solid var(--color-border)",
                backgroundColor: "rgba(255, 255, 255, 0.52)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                <div>
                  <strong>{id.name}</strong>
                  <span
                    className={`badge ${id.privateKey?.extractable ? "badge-success" : "badge-neutral"}`}
                    style={{ marginLeft: 8 }}
                  >
                    {id.privateKey?.extractable ? t("badge.backupReady") : t("badge.nonExtractable")}
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {id.privateKey?.extractable && (
                    <button
                      onClick={() => handleExportBackup(id)}
                      className="btn btn-secondary"
                      style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                    >
                      <Lock size={12} /> Export .skey
                    </button>
                  )}
                  <button
                    onClick={() => handleExportPem(id)}
                    className="btn btn-secondary"
                    style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                  >
                    <Download size={12} /> Export Public Key (PEM)
                  </button>
                  <button
                    onClick={() => handleDeleteKey(id.id)}
                    className="btn btn-danger"
                    style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", wordBreak: "break-all" }}>
                <strong>Fingerprint (SHA-256):</strong> {id.publicKeyFingerprint}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Portable Key Backup & Restore */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px 0" }}>Portable Encrypted Backup (.skey)</h2>
        <p style={{ fontSize: "0.8125rem", color: "#64748b", margin: "0 0 16px 0" }}>
          Explicitly exportable keys can be backed up into an authenticated container encrypted with Argon2id and AES-256-GCM.
        </p>

        <div className="grid-2col-sm" style={{ gap: 20 }}>
          <div>
            <h3 style={{ fontSize: "0.875rem", margin: "0 0 8px 0" }}>Restore From Backup</h3>
            <input
              type="password"
              className="input"
              placeholder="Backup Passphrase"
              value={restorePassphrase}
              onChange={(e) => setRestorePassphrase(e.target.value)}
              style={{ marginBottom: 8 }}
            />
            <label className="btn btn-secondary" style={{ width: "100%", justifyContent: "center" }}>
              <Upload size={14} /> Select .skey Backup File
              <input
                type="file"
                style={{ display: "none" }}
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleImportBackupFile(e.target.files[0]);
                  }
                }}
              />
            </label>
          </div>

          <div>
            <h3 style={{ fontSize: "0.875rem", margin: "0 0 8px 0" }}>Export Passphrase Setup</h3>
            <input
              type="password"
              className="input"
              placeholder="Set Passphrase (Min 8 chars)"
              value={backupPassphrase}
              onChange={(e) => setBackupPassphrase(e.target.value)}
              style={{ marginBottom: 8 }}
            />
            <span style={{ fontSize: "0.75rem", color: "#64748b" }}>
              Passphrase is used to derive AES-256-GCM key with Argon2id. Never stored.
            </span>
          </div>
        </div>
      </div>

      {/* 3. Indonesian PSrE Certified Trust Providers */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <Award size={20} color="#16a34a" />
          <h2 style={{ fontSize: "1.125rem", margin: 0 }}>Indonesian PSrE Trust Service Directory</h2>
        </div>
        <p style={{ fontSize: "0.8125rem", color: "#64748b", margin: "0 0 16px 0" }}>
          Kominfo-licensed Trust Service Providers (Penyelenggara Sertifikasi Elektronik / PSrE) in Indonesia for legally verified electronic signatures.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
          {INDONESIAN_PSRE_PROVIDERS.map((psre: any) => (
            <div
              key={psre.id}
              style={{
                padding: "12px",
                borderRadius: 6,
                border: "1px solid var(--color-border)",
                backgroundColor: "rgba(255, 255, 255, 0.58)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
                <strong style={{ fontSize: "0.875rem" }}>{psre.name}</strong>
                <span className="badge badge-success" style={{ fontSize: "0.625rem" }}>
                  {psre.status}
                </span>
              </div>
              <div style={{ fontSize: "0.75rem", color: "#64748b", marginBottom: 8 }}>
                {psre.authority}
              </div>
              <a
                href={psre.portalUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  fontSize: "0.75rem",
                  color: "#2563eb",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  textDecoration: "none",
                }}
              >
                Visit Portal <ExternalLink size={10} />
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Trust Anchors & X.509 Certificates */}
      <div className="card">
        <h2 style={{ fontSize: "1.125rem", margin: "0 0 12px 0" }}>Root Trust Anchors</h2>
        <p style={{ fontSize: "0.8125rem", color: "#64748b", margin: "0 0 16px 0" }}>
          Import root CA or PSrE certificates to validate external PDF digital signatures.
        </p>

        <label className="btn btn-secondary" style={{ display: "inline-flex", marginBottom: 16 }}>
          <Upload size={14} /> Import Root Certificate (DER/CRT/PEM)
          <input
            type="file"
            style={{ display: "none" }}
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleImportCertFile(e.target.files[0]);
              }
            }}
          />
        </label>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {certificates.map((c) => (
            <div
              key={c.id}
              style={{
                padding: "10px 14px",
                borderRadius: 6,
                border: "1px solid var(--color-border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <strong style={{ fontSize: "0.875rem" }}>{c.subjectSummary}</strong>
                <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                  Expires: {new Date(c.notAfter).toLocaleDateString()} — Fingerprint: {c.fingerprint.slice(0, 23)}...
                </div>
              </div>
              <button
                onClick={async () => {
                  await deleteStoredCertificate(c.id);
                  await refreshAll();
                }}
                className="btn btn-danger"
                style={{ fontSize: "0.75rem", padding: "4px 8px" }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div
        style={{
          marginTop: 24,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <MattoworksBadge
          logoHeight={14}
          showAppPrefix
          fontSize="0.75rem"
          onFeedbackClick={() => setFeedbackOpen(true)}
        />
      </div>

      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
};
