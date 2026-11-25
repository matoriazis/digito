import React, { useState, useEffect } from "react";
import {
  Shield,
  FileCheck,
  Lock,
  Unlock,
  Key,
  Info,
  Download,
  AlertTriangle,
  CheckCircle,
  XCircle,
  FileText,
  Eye,
  RefreshCw,
  Plus,
  Trash2,
} from "lucide-react";
import { validateDocument, DocumentMetadata } from "../../core/validation/document-validator";
import { protectPdfDocument, protectImageDocument } from "../../features/identity-protection/identity-engine";
import { ProtectionOptions, RedactionBox, WatermarkConfig } from "../../features/identity-protection/types";
import { signPdfDocument } from "../../core/pades/signer";
import { verifyPdfSignatures } from "../../core/pades/verifier";
import { analyzePdfTampering } from "../../core/pades/tamper-analyzer";
import { SignatureVerificationResult, TamperAnalysisResult } from "../../core/pades/types";
import { encryptFileToSdoc, decryptSdocFile } from "../../core/crypto/sdoc";
import {
  createPersonalIdentity,
  listIdentities,
  deleteIdentity,
  spkiToPem,
} from "../../core/crypto/key-service";
import { exportPortableKeyBackup, importPortableKeyBackup } from "../../core/crypto/key-backup";
import { INDONESIAN_PSRE_PROVIDERS } from "../../core/crypto/certificates";
import { db, StoredIdentity } from "../../core/storage/db";
import { downloadFile } from "../../shared/utils/download";

type StudioTab = "protect" | "sign" | "verify" | "encrypt" | "identities" | "security";

export const StudioApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>("protect");

  // Load hash if present in URL
  useEffect(() => {
    const hash = window.location.hash.replace("#", "") as StudioTab;
    if (["protect", "sign", "verify", "encrypt", "identities", "security"].includes(hash)) {
      setActiveTab(hash);
    }
  }, []);

  // Identities state
  const [identities, setIdentities] = useState<StoredIdentity[]>([]);
  const refreshIdentities = async () => {
    try {
      const list = await listIdentities();
      setIdentities(list);
    } catch {
      setIdentities([]);
    }
  };

  useEffect(() => {
    refreshIdentities();
  }, []);

  // ==========================================
  // TAB 1: PROTECT IDENTITY DOCUMENT
  // ==========================================
  const [protectFile, setProtectFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [protectLoading, setProtectLoading] = useState(false);
  const [protectResult, setProtectResult] = useState<{ bytes: Uint8Array; mimeType: string } | null>(null);
  const [protectError, setProtectError] = useState<string | null>(null);

  const [wmConfig, setWmConfig] = useState<WatermarkConfig>({
    text: "ONLY FOR ACCOUNT VERIFICATION",
    purpose: "KYC Verification",
    recipient: "PT Fintech",
    date: new Date().toISOString().slice(0, 10),
    isDiagonal: true,
    isRepeated: false,
    opacity: 0.35,
    fontSize: 22,
    color: "red",
  });

  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [sanitizeMeta, setSanitizeMeta] = useState(true);

  const handleProtectFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProtectLoading(true);
    setProtectError(null);
    setProtectResult(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      setProtectFile({ bytes, meta });
    } catch (err) {
      setProtectError(err instanceof Error ? err.message : String(err));
      setProtectFile(null);
    } finally {
      setProtectLoading(false);
    }
  };

  const handleApplyProtection = async () => {
    if (!protectFile) return;
    setProtectLoading(true);
    setProtectError(null);

    try {
      const opts: ProtectionOptions = {
        watermark: wmConfig,
        redactions,
        sanitizeMetadata: sanitizeMeta,
      };

      if (protectFile.meta.kind === "pdf") {
        const res = await protectPdfDocument(protectFile.bytes, opts);
        setProtectResult({ bytes: res.outputBytes, mimeType: "application/pdf" });
      } else if (["png", "jpeg", "webp"].includes(protectFile.meta.kind)) {
        const mime = `image/${protectFile.meta.kind}` as "image/png" | "image/jpeg" | "image/webp";
        const res = await protectImageDocument(protectFile.bytes, mime, opts);
        setProtectResult({ bytes: res.outputBytes, mimeType: mime });
      }
    } catch (err) {
      setProtectError(err instanceof Error ? err.message : String(err));
    } finally {
      setProtectLoading(false);
    }
  };

  const addRedactionPreset = (preset: "NIK" | "DOB" | "ADDRESS") => {
    const newBox: RedactionBox = {
      id: crypto.randomUUID(),
      pageNumber: 1,
      x: 50,
      y: 100 + redactions.length * 40,
      width: 250,
      height: 25,
      label: preset,
    };
    setRedactions([...redactions, newBox]);
  };

  // ==========================================
  // TAB 2: PAdES DIGITAL SIGNING
  // ==========================================
  const [signFile, setSignFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [signSelectedIdentityId, setSignSelectedIdentityId] = useState<string>("");
  const [signReason, setSignReason] = useState<string>("Document Authenticated & Signed");
  const [signLoading, setSignLoading] = useState(false);
  const [signPreInspection, setSignPreInspection] = useState<TamperAnalysisResult | null>(null);
  const [signResult, setSignResult] = useState<{ bytes: Uint8Array; signedAt: string } | null>(null);
  const [signError, setSignError] = useState<string | null>(null);

  const handleSignFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSignLoading(true);
    setSignError(null);
    setSignResult(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (meta.kind !== "pdf") {
        throw new Error("Digital signing requires a PDF document.");
      }
      setSignFile({ bytes, meta });

      // Run pre-signing structural inspection
      const preCheck = await analyzePdfTampering(bytes);
      setSignPreInspection(preCheck);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
      setSignFile(null);
      setSignPreInspection(null);
    } finally {
      setSignLoading(false);
    }
  };

  const handleExecuteSigning = async () => {
    if (!signFile) return;
    const identity = identities.find((i) => i.id === signSelectedIdentityId) || identities[0];
    if (!identity || !identity.privateKey) {
      setSignError("Please select or generate a signing identity first.");
      return;
    }

    setSignLoading(true);
    setSignError(null);

    try {
      // Fetch cert DER from certificates store
      const certRec = await db.certificates.get(identity.id);
      if (!certRec) {
        throw new Error("Certificate record not found for selected identity.");
      }

      const res = await signPdfDocument(signFile.bytes, {
        signerName: identity.name,
        privateKey: identity.privateKey,
        certificateDer: certRec.der,
        reason: signReason,
        visualSignature: {
          pageNumber: 1,
          x: 50,
          y: 80,
          width: 220,
          height: 65,
        },
      });

      setSignResult({ bytes: res.signedBytes, signedAt: res.signedAt });
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    } finally {
      setSignLoading(false);
    }
  };

  // ==========================================
  // TAB 3: VERIFY SIGNATURE & ANTI-OVERLAY
  // ==========================================
  const [verifyFile, setVerifyFile] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResults, setVerifyResults] = useState<SignatureVerificationResult[] | null>(null);
  const [tamperResult, setTamperResult] = useState<TamperAnalysisResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const handleVerifyFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVerifyLoading(true);
    setVerifyError(null);
    setVerifyResults(null);
    setTamperResult(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (meta.kind !== "pdf") {
        throw new Error("Signature verification requires a PDF document.");
      }
      setVerifyFile({ bytes, name: file.name });

      // Run both cryptographic signature verification and structural anti-overlay analysis
      const sigs = await verifyPdfSignatures(bytes);
      const tamper = await analyzePdfTampering(bytes);

      setVerifyResults(sigs);
      setTamperResult(tamper);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : String(err));
      setVerifyFile(null);
    } finally {
      setVerifyLoading(false);
    }
  };

  // ==========================================
  // TAB 4: ENCRYPTION & DECRYPTION (.sdoc)
  // ==========================================
  const [encMode, setEncMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [encFile, setEncFile] = useState<{ bytes: Uint8Array; name: string; mimeType: string } | null>(null);
  const [encPassword, setEncPassword] = useState("");
  const [encPasswordConfirm, setEncPasswordConfirm] = useState("");
  const [encLoading, setEncLoading] = useState(false);
  const [encResultBytes, setEncResultBytes] = useState<Uint8Array | null>(null);
  const [decResult, setDecResult] = useState<{ bytes: Uint8Array; filename: string; mimeType: string } | null>(null);
  const [encError, setEncError] = useState<string | null>(null);

  const handleEncFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEncLoading(true);
    setEncError(null);
    setEncResultBytes(null);
    setDecResult(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      setEncFile({ bytes, name: file.name, mimeType: file.type || "application/octet-stream" });
    } catch (err) {
      setEncError(err instanceof Error ? err.message : String(err));
    } finally {
      setEncLoading(false);
    }
  };

  const handleExecuteEncryption = async () => {
    if (!encFile) return;
    if (encPassword.length < 8) {
      setEncError("Password must be at least 8 characters long.");
      return;
    }
    if (encPassword !== encPasswordConfirm) {
      setEncError("Passwords do not match.");
      return;
    }

    setEncLoading(true);
    setEncError(null);
    try {
      const sdoc = await encryptFileToSdoc(encFile.bytes, encPassword, {
        filename: encFile.name,
        mimeType: encFile.mimeType,
      });
      setEncResultBytes(sdoc);
    } catch (err) {
      setEncError(err instanceof Error ? err.message : String(err));
    } finally {
      setEncLoading(false);
    }
  };

  const handleExecuteDecryption = async () => {
    if (!encFile) return;
    setEncLoading(true);
    setEncError(null);

    try {
      const dec = await decryptSdocFile(encFile.bytes, encPassword);
      setDecResult({
        bytes: dec.plaintext,
        filename: dec.metadata.filename,
        mimeType: dec.metadata.mimeType,
      });
    } catch (err) {
      setEncError(err instanceof Error ? err.message : String(err));
    } finally {
      setEncLoading(false);
    }
  };

  // ==========================================
  // TAB 5: IDENTITIES & KEYS
  // ==========================================
  const [newKeyName, setNewKeyName] = useState("");
  const [keyLoading, setKeyLoading] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [activeModal, setActiveModal] = useState<"create" | "backup" | "restore" | null>(null);
  const [selectedIdentityForBackup, setSelectedIdentityForBackup] = useState<StoredIdentity | null>(null);

  const handleCreateIdentity = async () => {
    if (!newKeyName.trim()) return;
    setKeyLoading(true);
    setKeyError(null);
    try {
      await createPersonalIdentity(newKeyName);
      setNewKeyName("");
      setActiveModal(null);
      await refreshIdentities();
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : String(err));
    } finally {
      setKeyLoading(false);
    }
  };

  const handleDeleteIdentity = async (id: string) => {
    if (confirm("Are you sure you want to delete this signing identity?")) {
      await deleteIdentity(id);
      await refreshIdentities();
    }
  };

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", padding: "24px 16px" }}>
      {/* Top Header */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 24,
          borderBottom: "1px solid var(--color-border)",
          paddingBottom: 16,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Shield size={32} color="var(--color-primary)" />
          <div>
            <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700, color: "var(--color-primary)" }}>
              SecureDocs Studio
            </h1>
            <span style={{ fontSize: "0.875rem", color: "var(--color-text-muted)" }}>
              Local-first document security, verification & encryption toolkit
            </span>
          </div>
        </div>

        <div className="badge badge-success" style={{ padding: "6px 12px", fontSize: "0.8125rem" }}>
          <Shield size={14} /> Zero Cloud Upload Active
        </div>
      </header>

      {/* Module Navigation */}
      <nav style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
        <button
          className={`btn ${activeTab === "protect" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("protect")}
        >
          <FileText size={16} /> Protect Document
        </button>
        <button
          className={`btn ${activeTab === "sign" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("sign")}
        >
          <FileCheck size={16} /> Sign PDF (PAdES)
        </button>
        <button
          className={`btn ${activeTab === "verify" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("verify")}
        >
          <Eye size={16} /> Verify Signature
        </button>
        <button
          className={`btn ${activeTab === "encrypt" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("encrypt")}
        >
          <Lock size={16} /> Encrypt (.sdoc)
        </button>
        <button
          className={`btn ${activeTab === "identities" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("identities")}
        >
          <Key size={16} /> Signing Keys
        </button>
        <button
          className={`btn ${activeTab === "security" ? "btn-primary" : "btn-secondary"}`}
          onClick={() => setActiveTab("security")}
        >
          <Info size={16} /> Security Center
        </button>
      </nav>

      {/* ========================================================= */}
      {/* MODULE 1: PROTECT DOCUMENT                                */}
      {/* ========================================================= */}
      {activeTab === "protect" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          {/* Controls Column */}
          <div className="card">
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
              1. Document Watermarking & Masking
            </h2>

            {/* File Upload Box */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: 6 }}>
                Select Document (PDF, PNG, JPG, WebP)
              </label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={handleProtectFileSelect}
                className="input"
              />
              {protectFile && (
                <div style={{ marginTop: 8, fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                  Loaded: <strong>{protectFile.meta.name}</strong> ({(protectFile.meta.size / 1024).toFixed(1)} KB)
                  {protectFile.meta.pageCount && ` — ${protectFile.meta.pageCount} page(s)`}
                </div>
              )}
            </div>

            {/* Watermark Configuration */}
            <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 16, marginBottom: 16 }}>
              <h3 style={{ fontSize: "0.9375rem", margin: "0 0 12px 0" }}>Watermark Settings</h3>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Watermark Text</label>
                <input
                  type="text"
                  value={wmConfig.text}
                  onChange={(e) => setWmConfig({ ...wmConfig, text: e.target.value })}
                  className="input"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Recipient Label</label>
                  <input
                    type="text"
                    value={wmConfig.recipient || ""}
                    onChange={(e) => setWmConfig({ ...wmConfig, recipient: e.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Purpose Label</label>
                  <input
                    type="text"
                    value={wmConfig.purpose || ""}
                    onChange={(e) => setWmConfig({ ...wmConfig, purpose: e.target.value })}
                    className="input"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Style</label>
                  <select
                    value={wmConfig.isRepeated ? "repeated" : "single"}
                    onChange={(e) => setWmConfig({ ...wmConfig, isRepeated: e.target.value === "repeated" })}
                    className="select"
                  >
                    <option value="single">Single Diagonal Stamp</option>
                    <option value="repeated">Repeated Diagonal Grid</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Color</label>
                  <select
                    value={wmConfig.color}
                    onChange={(e) => setWmConfig({ ...wmConfig, color: e.target.value as any })}
                    className="select"
                  >
                    <option value="red">Red</option>
                    <option value="blue">Blue</option>
                    <option value="gray">Gray</option>
                    <option value="black">Black</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>
                  Opacity: {Math.round(wmConfig.opacity * 100)}%
                </label>
                <input
                  type="range"
                  min="0.1"
                  max="0.8"
                  step="0.05"
                  value={wmConfig.opacity}
                  onChange={(e) => setWmConfig({ ...wmConfig, opacity: parseFloat(e.target.value) })}
                  style={{ width: "100%" }}
                />
              </div>
            </div>

            {/* Redactions Presets */}
            <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <h3 style={{ fontSize: "0.9375rem", margin: 0 }}>Redactions & Masking</h3>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {redactions.length} box(es)
                </span>
              </div>

              <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: "0.75rem" }}
                  onClick={() => addRedactionPreset("NIK")}
                >
                  + Mask NIK Box
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: "0.75rem" }}
                  onClick={() => addRedactionPreset("DOB")}
                >
                  + Mask DOB Box
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: "0.75rem" }}
                  onClick={() => addRedactionPreset("ADDRESS")}
                >
                  + Mask Address
                </button>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8125rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={sanitizeMeta}
                  onChange={(e) => setSanitizeMeta(e.target.checked)}
                />
                Sanitize Document Metadata (Strip Title, Author, Creator)
              </label>
            </div>

            {protectError && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{protectError}</div>}

            <button
              className="btn btn-primary"
              style={{ width: "100%", padding: "10px" }}
              disabled={!protectFile || protectLoading}
              onClick={handleApplyProtection}
            >
              {protectLoading ? "Processing Locally..." : "Apply Protection & Sanitize"}
            </button>
          </div>

          {/* Result Column */}
          <div className="card">
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
              2. Protected Output
            </h2>

            {protectResult ? (
              <div>
                <div className="alert alert-success" style={{ marginBottom: 16 }}>
                  <CheckCircle size={20} />
                  <div>
                    <strong>Document Protected Successfully!</strong>
                    <div style={{ fontSize: "0.8125rem", marginTop: 4 }}>
                      Visual watermark embedded, metadata sanitized, and redacted areas overlaid.
                    </div>
                  </div>
                </div>

                <button
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", justifyContent: "center" }}
                  onClick={() =>
                    downloadFile(
                      protectResult.bytes,
                      `protected_${protectFile?.meta.name || "document"}`,
                      protectResult.mimeType
                    )
                  }
                >
                  <Download size={18} /> Download Protected Document
                </button>
              </div>
            ) : (
              <div
                style={{
                  height: 300,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "column",
                  color: "var(--color-text-subtle)",
                  border: "2px dashed var(--color-border)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <FileText size={40} style={{ marginBottom: 8, opacity: 0.5 }} />
                <span>Upload a file and apply protection to preview and download output</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODULE 2: SIGN PDF (PAdES)                                */}
      {/* ========================================================= */}
      {activeTab === "sign" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          <div className="card">
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
              Sign PDF Document (PAdES Baseline)
            </h2>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: 6 }}>
                Select PDF File
              </label>
              <input type="file" accept=".pdf" onChange={handleSignFileSelect} className="input" />
              {signFile && (
                <div style={{ marginTop: 8, fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                  Loaded: <strong>{signFile.meta.name}</strong> ({signFile.meta.pageCount} pages)
                </div>
              )}
            </div>

            {/* Pre-signing Inspection Warning */}
            {signPreInspection && (
              <div
                className={`alert ${
                  signPreInspection.decision === "unsigned_visual_marks"
                    ? "alert-warning"
                    : signPreInspection.signatureCount > 0
                    ? "alert-info"
                    : "alert-success"
                }`}
                style={{ marginBottom: 16 }}
              >
                <AlertTriangle size={18} />
                <div style={{ fontSize: "0.8125rem" }}>
                  <strong>Pre-Signing Inspection:</strong>
                  {signPreInspection.decision === "unsigned_visual_marks" ? (
                    <div>Warning: Document contains unsigned visual signature appearances.</div>
                  ) : signPreInspection.signatureCount > 0 ? (
                    <div>Document contains {signPreInspection.signatureCount} existing cryptographic signature(s).</div>
                  ) : (
                    <div>Clean unsigned PDF document ready for signing.</div>
                  )}
                </div>
              </div>
            )}

            {/* Select Signing Key */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: 6 }}>
                Signing Identity
              </label>
              {identities.length > 0 ? (
                <select
                  value={signSelectedIdentityId}
                  onChange={(e) => setSignSelectedIdentityId(e.target.value)}
                  className="select"
                >
                  {identities.map((id) => (
                    <option key={id.id} value={id.id}>
                      {id.name} ({id.type === "personal" ? "Device-Bound Self-Managed" : "Certificate"})
                    </option>
                  ))}
                </select>
              ) : (
                <div style={{ fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
                  No signing identities found. Please go to the <strong>Signing Keys</strong> tab to generate one.
                </div>
              )}
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>Signing Reason</label>
              <input
                type="text"
                value={signReason}
                onChange={(e) => setSignReason(e.target.value)}
                className="input"
              />
            </div>

            {/* Legal Limitation Notice */}
            <div className="alert alert-info" style={{ marginBottom: 16, fontSize: "0.8125rem" }}>
              <Info size={16} />
              <div>
                <strong>Cryptographic Notice:</strong>
                <div>
                  This creates an RFC 5652 CMS detached digital signature with isolated PDF ByteRange. Self-managed
                  keys prove possession, but do not provide government legal recognition unless issued by an accredited
                  CA/PSrE.
                </div>
              </div>
            </div>

            {signError && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{signError}</div>}

            <button
              className="btn btn-primary"
              style={{ width: "100%", padding: "10px" }}
              disabled={!signFile || identities.length === 0 || signLoading}
              onClick={handleExecuteSigning}
            >
              {signLoading ? "Signing Cryptographically..." : "Confirm & Sign PDF"}
            </button>
          </div>

          {/* Signed Output Card */}
          <div className="card">
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
              Signed PDF Output
            </h2>

            {signResult ? (
              <div>
                <div className="alert alert-success" style={{ marginBottom: 16 }}>
                  <CheckCircle size={20} />
                  <div>
                    <strong>PDF Digitally Signed!</strong>
                    <div style={{ fontSize: "0.8125rem", marginTop: 4 }}>
                      Signed at {signResult.signedAt} with isolated PDF ByteRange and detached CMS SignedData.
                    </div>
                  </div>
                </div>

                <button
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", justifyContent: "center" }}
                  onClick={() =>
                    downloadFile(signResult.bytes, `signed_${signFile?.meta.name || "document.pdf"}`, "application/pdf")
                  }
                >
                  <Download size={18} /> Download Signed PDF
                </button>
              </div>
            ) : (
              <div
                style={{
                  height: 300,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "column",
                  color: "var(--color-text-subtle)",
                  border: "2px dashed var(--color-border)",
                  borderRadius: "var(--radius-md)",
                }}
              >
                <FileCheck size={40} style={{ marginBottom: 8, opacity: 0.5 }} />
                <span>Sign a PDF document to download the cryptographically verified output</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODULE 3: VERIFY SIGNATURE & ANTI-OVERLAY (Section 9A)     */}
      {/* ========================================================= */}
      {activeTab === "verify" && (
        <div>
          <div className="card" style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
              Verify PDF Digital Signature & Anti-Overlay Analysis
            </h2>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: "0 0 16px 0" }}>
              Performs independent structural ByteRange analysis, cryptographic CMS verification, and detects
              unbacked visual signature marks, fake stamps, and post-signature revisions.
            </p>

            <input type="file" accept=".pdf" onChange={handleVerifyFileSelect} className="input" />
            {verifyLoading && <div style={{ marginTop: 12, fontSize: "0.875rem" }}>Verifying PDF structure...</div>}
            {verifyError && <div className="alert alert-danger" style={{ marginTop: 16 }}>{verifyError}</div>}
          </div>

          {/* Verification Results Panel */}
          {tamperResult && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
              {/* Decision & Cryptographic Signatures */}
              <div className="card">
                <h3 style={{ fontSize: "1rem", margin: "0 0 16px 0", display: "flex", alignItems: "center", gap: 8 }}>
                  <span>Overall Verification Verdict:</span>
                  <span
                    className={`badge ${
                      tamperResult.canBeMarkedVerified ? "badge-success" : "badge-danger"
                    }`}
                    style={{ fontSize: "0.875rem" }}
                  >
                    {tamperResult.decision.toUpperCase()}
                  </span>
                </h3>

                {/* Strict Lock Indicator */}
                <div
                  className={`alert ${tamperResult.canBeMarkedVerified ? "alert-success" : "alert-danger"}`}
                  style={{ marginBottom: 16 }}
                >
                  {tamperResult.canBeMarkedVerified ? <CheckCircle size={20} /> : <XCircle size={20} />}
                  <div style={{ fontSize: "0.8125rem" }}>
                    <strong>
                      {tamperResult.canBeMarkedVerified
                        ? "Document Integrity Verified"
                        : "Verification Failed Closed (Strict Security Mode)"}
                    </strong>
                    <div>
                      {tamperResult.canBeMarkedVerified
                        ? "All cryptographic signatures cover the full document revision with no unauthorized overlays."
                        : "Document cannot be certified as verified. Detected structural anomalies or unbacked visual marks."}
                    </div>
                  </div>
                </div>

                {/* Signature List */}
                <h4 style={{ fontSize: "0.875rem", margin: "16px 0 8px 0" }}>
                  Signatures Detected ({verifyResults?.length || 0})
                </h4>

                {verifyResults && verifyResults.length > 0 ? (
                  verifyResults.map((sig, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: 12,
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        marginBottom: 12,
                        fontSize: "0.8125rem",
                      }}
                    >
                      <div style={{ fontWeight: 600, color: "var(--color-primary)" }}>{sig.signerName}</div>
                      <div>Algorithm: {sig.signatureAlgorithm}</div>
                      <div>Signed At: {sig.signedAt || "Unknown date"}</div>
                      <div>Integrity: <span className="badge badge-neutral">{sig.documentIntegrity}</span></div>
                      <div>Identity Trust: <span className="badge badge-neutral">{sig.signerIdentity}</span></div>
                      {sig.fingerprint && (
                        <div style={{ fontFamily: "monospace", fontSize: "0.75rem", marginTop: 4 }}>
                          Fingerprint: {sig.fingerprint}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: "0.8125rem", color: "var(--color-text-subtle)" }}>
                    No cryptographic digital signatures found.
                  </div>
                )}
              </div>

              {/* Anti-Overlay & Structural Findings (Section 9A) */}
              <div className="card">
                <h3 style={{ fontSize: "1rem", margin: "0 0 16px 0" }}>
                  Tamper & Overlay Findings ({tamperResult.findings.length})
                </h3>

                {tamperResult.findings.length > 0 ? (
                  tamperResult.findings.map((f, i) => (
                    <div
                      key={i}
                      style={{
                        padding: 12,
                        borderRadius: "var(--radius-md)",
                        marginBottom: 12,
                        backgroundColor: f.severity === "critical" || f.severity === "high" ? "#fef2f2" : "#f8fafc",
                        border: `1px solid ${f.severity === "critical" || f.severity === "high" ? "#fecaca" : "#e2e8f0"}`,
                        fontSize: "0.8125rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <strong>{f.code}</strong>
                        <span className={`badge ${f.severity === "critical" || f.severity === "high" ? "badge-danger" : "badge-neutral"}`}>
                          {f.severity}
                        </span>
                      </div>
                      <p style={{ margin: "0 0 6px 0" }}>{f.description}</p>
                      {f.evidence.map((ev, ei) => (
                        <div key={ei} style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                          • {ev}
                        </div>
                      ))}
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: "0.8125rem", color: "var(--color-success-text)" }}>
                    No suspicious overlays or structural anomalies detected.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODULE 4: ENCRYPT & DECRYPT (.sdoc)                       */}
      {/* ========================================================= */}
      {activeTab === "encrypt" && (
        <div style={{ maxWidth: 640, margin: "0 auto" }}>
          <div className="card">
            <div style={{ display: "flex", gap: 12, marginBottom: 20, borderBottom: "1px solid var(--color-border)", paddingBottom: 12 }}>
              <button
                className={`btn ${encMode === "encrypt" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setEncMode("encrypt")}
              >
                <Lock size={16} /> Encrypt File to .sdoc
              </button>
              <button
                className={`btn ${encMode === "decrypt" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setEncMode("decrypt")}
              >
                <Unlock size={16} /> Decrypt .sdoc File
              </button>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.875rem", fontWeight: 600, marginBottom: 6 }}>
                {encMode === "encrypt" ? "Select File to Encrypt" : "Select Encrypted .sdoc File"}
              </label>
              <input
                type="file"
                accept={encMode === "encrypt" ? "*" : ".sdoc"}
                onChange={handleEncFileSelect}
                className="input"
              />
              {encFile && (
                <div style={{ marginTop: 8, fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                  Loaded: <strong>{encFile.name}</strong> ({(encFile.bytes.length / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>
                Master Password (min 8 characters)
              </label>
              <input
                type="password"
                value={encPassword}
                onChange={(e) => setEncPassword(e.target.value)}
                className="input"
              />
            </div>

            {encMode === "encrypt" && (
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: "0.8125rem", marginBottom: 4 }}>
                  Confirm Password
                </label>
                <input
                  type="password"
                  value={encPasswordConfirm}
                  onChange={(e) => setEncPasswordConfirm(e.target.value)}
                  className="input"
                />
              </div>
            )}

            <div className="alert alert-info" style={{ marginBottom: 16, fontSize: "0.8125rem" }}>
              <Info size={16} />
              <div>
                <strong>Argon2id + AES-256-GCM Container:</strong>
                <div>
                  Keys are derived using memory-hard Argon2id (64 MB RAM, 3 iterations) and encrypted with AES-256-GCM.
                  All container headers are authenticated as AAD. If you lose the password, data cannot be recovered.
                </div>
              </div>
            </div>

            {encError && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{encError}</div>}

            {encMode === "encrypt" ? (
              <button
                className="btn btn-primary"
                style={{ width: "100%", padding: "10px" }}
                disabled={!encFile || encLoading}
                onClick={handleExecuteEncryption}
              >
                {encLoading ? "Deriving Key & Encrypting..." : "Encrypt & Generate .sdoc"}
              </button>
            ) : (
              <button
                className="btn btn-primary"
                style={{ width: "100%", padding: "10px" }}
                disabled={!encFile || encLoading}
                onClick={handleExecuteDecryption}
              >
                {encLoading ? "Deriving Key & Decrypting..." : "Decrypt & Unlock File"}
              </button>
            )}

            {/* Encrypt Download */}
            {encResultBytes && (
              <div style={{ marginTop: 20 }}>
                <button
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", justifyContent: "center" }}
                  onClick={() => downloadFile(encResultBytes, `${encFile?.name || "file"}.sdoc`, "application/octet-stream")}
                >
                  <Download size={18} /> Download Encrypted .sdoc File
                </button>
              </div>
            )}

            {/* Decrypt Download */}
            {decResult && (
              <div style={{ marginTop: 20 }}>
                <button
                  className="btn btn-primary"
                  style={{ width: "100%", padding: "12px", justifyContent: "center" }}
                  onClick={() => downloadFile(decResult.bytes, decResult.filename, decResult.mimeType)}
                >
                  <Download size={18} /> Download Decrypted Original ({decResult.filename})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODULE 5: SIGNING IDENTITIES & KEYS                       */}
      {/* ========================================================= */}
      {activeTab === "identities" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
            <h2 style={{ fontSize: "1.125rem", margin: 0, color: "var(--color-primary)" }}>
              Local Signing Identities
            </h2>
            <button className="btn btn-primary" onClick={() => setActiveModal("create")}>
              <Plus size={16} /> New Signing Identity
            </button>
          </div>

          <div style={{ display: "grid", gap: 16 }}>
            {identities.map((id) => (
              <div key={id.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h3 style={{ margin: "0 0 4px 0", fontSize: "1rem", color: "var(--color-primary)" }}>{id.name}</h3>
                  <div style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                    Type: <span className="badge badge-neutral">{id.type === "personal" ? "Device-Bound Non-Extractable" : "Certificate"}</span>
                  </div>
                  <div style={{ fontSize: "0.75rem", fontFamily: "monospace", marginTop: 4 }}>
                    Fingerprint: {id.publicKeyFingerprint}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  {id.publicKeySpki && (
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: "0.75rem" }}
                      onClick={() => {
                        const pem = spkiToPem(id.publicKeySpki!);
                        downloadFile(new TextEncoder().encode(pem), `${id.name.replace(/\s+/g, "_")}_public.pem`, "text/plain");
                      }}
                    >
                      Export SPKI PEM
                    </button>
                  )}
                  <button
                    className="btn btn-danger"
                    style={{ fontSize: "0.75rem", padding: "6px" }}
                    onClick={() => handleDeleteIdentity(id.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Create Modal */}
          {activeModal === "create" && (
            <div className="modal-overlay">
              <div className="modal-box">
                <h3 style={{ margin: "0 0 12px 0" }}>Create Device-Bound Signing Identity</h3>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
                  Generates an ECDSA P-256 keypair with non-extractable private key stored directly in IndexedDB.
                </p>
                <input
                  type="text"
                  placeholder="Signer Full Name (e.g. Alice Doe)"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className="input"
                  style={{ marginBottom: 16 }}
                />
                {keyError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{keyError}</div>}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button className="btn btn-secondary" onClick={() => setActiveModal(null)}>Cancel</button>
                  <button className="btn btn-primary" disabled={keyLoading} onClick={handleCreateIdentity}>
                    {keyLoading ? "Generating..." : "Generate Keypair"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODULE 6: SECURITY & PRIVACY CENTER                       */}
      {/* ========================================================= */}
      {activeTab === "security" && (
        <div className="card">
          <h2 style={{ fontSize: "1.125rem", margin: "0 0 16px 0", color: "var(--color-primary)" }}>
            Privacy, Cryptographic Standards & Indonesian Trust Services
          </h2>

          <div className="alert alert-success" style={{ marginBottom: 20 }}>
            <CheckCircle size={20} />
            <div>
              <strong>100% Client-Side Ingestion Architecture:</strong>
              <div style={{ fontSize: "0.8125rem", marginTop: 4 }}>
                SecureDocs strictly adheres to zero-upload architecture. Manifest permissions are restricted to storage
                and downloads. No analytics, tracking beacons, or document synchronization APIs exist.
              </div>
            </div>
          </div>

          <h3 style={{ fontSize: "1rem", margin: "16px 0 8px 0" }}>Operational Safety Limits</h3>
          <ul style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", lineHeight: 1.8 }}>
            <li><strong>Maximum File Size:</strong> 50 MB</li>
            <li><strong>Maximum PDF Page Count:</strong> 200 pages</li>
            <li><strong>Maximum Image Dimensions:</strong> 12,000 x 12,000 px (Decompression bomb protection)</li>
            <li><strong>Argon2id Maximum Memory:</strong> 256 MB bounds check before derivation</li>
          </ul>

          <h3 style={{ fontSize: "1rem", margin: "24px 0 8px 0" }}>
            Indonesian Accredited Trust Service Providers (PSrE)
          </h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>
            For government and legally binding contracts under Indonesian Law (UU ITE), signatures must be backed by an
            Indonesian PSrE (Penyelenggara Sertifikasi Elektronik) accredited by Kominfo:
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {INDONESIAN_PSRE_PROVIDERS.map((p: any) => (
              <div key={p.id} style={{ padding: 12, border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)" }}>
                <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{p.name}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>{p.description || p.authority}</div>
                <div style={{ fontSize: "0.75rem", marginTop: 4 }}>
                  <span className="badge badge-neutral">{p.category || p.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
