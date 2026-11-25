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
  Copy,
  Check,
  Sliders,
  Sparkles,
  UploadCloud,
  X,
  ExternalLink,
  HelpCircle,
  Minimize2,
  Layers,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { validateDocument, DocumentMetadata } from "../../core/validation/document-validator";
import { protectPdfDocument, protectImageDocument } from "../../features/identity-protection/identity-engine";
import { ProtectionOptions, RedactionBox, WatermarkConfig } from "../../features/identity-protection/types";
import {
  detectSensitiveInformationFromPdf,
  DetectedSensitiveItem,
} from "../../features/identity-protection/text-detector";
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
import { DocumentViewer } from "../../shared/components/DocumentViewer";
import { HowToModal } from "../../shared/components/HowToModal";
import { DigitoLogo } from "../../shared/components/DigitoLogo";
import { useI18n, LanguageToggle } from "../../shared/i18n/useI18n";
import {
  compressPdfDocument,
  mergePdfDocuments,
  CompressionLevel,
  CompressPdfResult,
  MergePdfResult,
} from "../../features/pdf-tools/pdf-tools-engine";

type StudioTab = "protect" | "sign" | "verify" | "compress" | "merge" | "encrypt" | "identities" | "security";

export const StudioApp: React.FC = () => {
  const { locale, setLocale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<StudioTab>("protect");
  const [howToOpen, setHowToOpen] = useState(false);

  // Load hash if present in URL
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash === "howto") {
      setHowToOpen(true);
    } else if (["protect", "sign", "verify", "compress", "merge", "encrypt", "identities", "security"].includes(hash)) {
      setActiveTab(hash as StudioTab);
    }
  }, []);

  const switchTab = (tab: StudioTab) => {
    setActiveTab(tab);
    window.location.hash = tab;
  };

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

  // Clipboard copy state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const handleCopy = (text: string, keyId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(keyId);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // ==========================================
  // TAB 1: PROTECT IDENTITY DOCUMENT
  // ==========================================
  const [protectFile, setProtectFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [protectLoading, setProtectLoading] = useState(false);
  const [protectResult, setProtectResult] = useState<{ bytes: Uint8Array; mimeType: string } | null>(null);
  const [protectError, setProtectError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"protected" | "original">("protected");

  // Watermark Settings
  const [wmStylePreset, setWmStylePreset] = useState<"diagonal" | "centered" | "repeated">("diagonal");
  const [wmConfig, setWmConfig] = useState<WatermarkConfig>({
    text: "ONLY FOR ACCOUNT VERIFICATION",
    purpose: "KYC Verification",
    recipient: "PT Fintech",
    date: new Date().toISOString().slice(0, 10),
    isDiagonal: true,
    isRepeated: false,
    rotation: -35,
    opacity: 0.35,
    fontSize: 22,
    color: "red",
  });

  // Sync style preset with config
  const handleStylePresetChange = (preset: "diagonal" | "centered" | "repeated") => {
    setWmStylePreset(preset);
    if (preset === "diagonal") {
      setWmConfig({ ...wmConfig, style: "diagonal", isDiagonal: true, isRepeated: false, rotation: -35 });
    } else if (preset === "centered") {
      setWmConfig({ ...wmConfig, style: "centered", isDiagonal: false, isRepeated: false, rotation: 0 });
    } else if (preset === "repeated") {
      setWmConfig({ ...wmConfig, style: "repeated", isDiagonal: true, isRepeated: true, rotation: -25 });
    }
  };

  // Redaction Settings & Detection
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [sanitizeMeta, setSanitizeMeta] = useState(true);
  const [scrubStreams, setScrubStreams] = useState(true);
  const [detectedItems, setDetectedItems] = useState<DetectedSensitiveItem[]>([]);
  const [detectingSensitive, setDetectingSensitive] = useState(false);

  // Drag and drop state
  const [isDragOver, setIsDragOver] = useState(false);

  const processProtectFileInput = async (file: File) => {
    setProtectLoading(true);
    setProtectError(null);
    setProtectResult(null);
    setDetectedItems([]);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      setProtectFile({ bytes, meta });

      // Automatically trigger sensitive data scan on PDF
      if (meta.kind === "pdf") {
        setDetectingSensitive(true);
        detectSensitiveInformationFromPdf(bytes)
          .then((items) => setDetectedItems(items))
          .finally(() => setDetectingSensitive(false));
      }
    } catch (err) {
      setProtectError(err instanceof Error ? err.message : String(err));
      setProtectFile(null);
    } finally {
      setProtectLoading(false);
    }
  };

  const handleProtectFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processProtectFileInput(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processProtectFileInput(file);
  };

  const clearProtectFile = () => {
    setProtectFile(null);
    setProtectResult(null);
    setProtectError(null);
    setDetectedItems([]);
    setRedactions([]);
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
        scrubUnderlyingContent: scrubStreams,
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

  // Add individual detected item to redactions
  const addDetectedToRedactions = (item: DetectedSensitiveItem) => {
    const exists = redactions.some(
      (r) => r.pageNumber === item.box.pageNumber && r.x === item.box.x && r.y === item.box.y
    );
    if (!exists) {
      setRedactions([...redactions, { ...item.box, targetText: item.value }]);
    }
    setDetectedItems(detectedItems.filter((i) => i.id !== item.id));
  };

  // Redact all detected sensitive items
  const redactAllDetected = () => {
    const newBoxes = detectedItems.map((item) => ({ ...item.box, targetText: item.value }));
    setRedactions([...redactions, ...newBoxes]);
    setDetectedItems([]);
  };

  // Add manual custom redaction
  const addCustomRedaction = () => {
    const newBox: RedactionBox = {
      id: crypto.randomUUID(),
      pageNumber: 1,
      x: 50,
      y: 120 + redactions.length * 30,
      width: 220,
      height: 24,
      label: "CUSTOM",
    };
    setRedactions([...redactions, newBox]);
  };

  const removeRedaction = (id: string) => {
    setRedactions(redactions.filter((r) => r.id !== id));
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

  const processSignFileInput = async (file: File) => {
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

      // Pre-signing structural inspection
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

  const processVerifyFileInput = async (file: File) => {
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
  // TAB 4: ENCRYPT / DECRYPT (.sdoc)
  // ==========================================
  const [encryptMode, setEncryptMode] = useState<"encrypt" | "decrypt">("encrypt");
  const [encFile, setEncFile] = useState<{ bytes: Uint8Array; name: string; size: number } | null>(null);
  const [encPass, setEncPass] = useState("");
  const [encPassConfirm, setEncPassConfirm] = useState("");
  const [encLoading, setEncLoading] = useState(false);
  const [encError, setEncError] = useState<string | null>(null);
  const [encSuccessBytes, setEncSuccessBytes] = useState<{ bytes: Uint8Array; name: string } | null>(null);

  const handleRunEncryptDecrypt = async () => {
    if (!encFile || !encPass) return;
    setEncLoading(true);
    setEncError(null);
    setEncSuccessBytes(null);

    try {
      if (encryptMode === "encrypt") {
        if (encPass !== encPassConfirm) {
          throw new Error("Passwords do not match.");
        }
        if (encPass.length < 8) {
          throw new Error("Password should be at least 8 characters.");
        }
        const sdocBytes = await encryptFileToSdoc(encFile.bytes, encPass, {
          filename: encFile.name,
          mimeType: "application/octet-stream",
        });
        setEncSuccessBytes({ bytes: sdocBytes, name: `${encFile.name}.sdoc` });
      } else {
        const decrypted = await decryptSdocFile(encFile.bytes, encPass);
        setEncSuccessBytes({
          bytes: decrypted.plaintext,
          name: decrypted.metadata.filename || "decrypted_file",
        });
      }
    } catch (err) {
      setEncError(err instanceof Error ? err.message : String(err));
    } finally {
      setEncLoading(false);
    }
  };

  // ==========================================
  // TAB 5: IDENTITIES & BACKUP
  // ==========================================
  const [newIdentityName, setNewIdentityName] = useState("");
  const [newIdentityOrg, setNewIdentityOrg] = useState("");
  const [creatingId, setCreatingId] = useState(false);
  const [backupPass, setBackupPass] = useState("");
  const [backupIdentityId, setBackupIdentityId] = useState("");
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ text: string; isError: boolean } | null>(null);

  const handleCreateIdentity = async () => {
    if (!newIdentityName.trim()) return;
    setCreatingId(true);
    try {
      await createPersonalIdentity(newIdentityName.trim());
      setNewIdentityName("");
      setNewIdentityOrg("");
      await refreshIdentities();
    } catch (err) {
      alert(`Failed to create identity: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreatingId(false);
    }
  };

  const handleExportBackup = async () => {
    if (!backupIdentityId || !backupPass) return;
    setBackupLoading(true);
    setBackupMsg(null);
    try {
      const identity = identities.find((i) => i.id === backupIdentityId);
      if (!identity || !identity.privateKey) {
        throw new Error("Identity or private key not found.");
      }
      if (!identity.privateKey.extractable) {
        throw new Error("Device-bound keys are non-extractable and cannot be exported as .skey.");
      }
      const bytes = await exportPortableKeyBackup(
        identity.privateKey,
        { name: identity.name, fingerprint: identity.publicKeyFingerprint },
        backupPass
      );
      downloadFile(bytes, `identity_backup_${backupIdentityId.slice(0, 8)}.skey`, "application/octet-stream");
      setBackupMsg({ text: "Portable key backup (.skey) downloaded successfully.", isError: false });
    } catch (err) {
      setBackupMsg({ text: `Backup failed: ${err instanceof Error ? err.message : String(err)}`, isError: true });
    } finally {
      setBackupLoading(false);
    }
  };

  // ==========================================
  // TAB: MINIMIZE / COMPRESS PDF
  // ==========================================
  const [compressFile, setCompressFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [compressLevel, setCompressLevel] = useState<CompressionLevel>("balanced");
  const [compressStripMeta, setCompressStripMeta] = useState(true);
  const [compressLoading, setCompressLoading] = useState(false);
  const [compressResult, setCompressResult] = useState<CompressPdfResult | null>(null);
  const [compressError, setCompressError] = useState<string | null>(null);

  const processCompressFileInput = async (file: File) => {
    setCompressLoading(true);
    setCompressError(null);
    setCompressResult(null);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (meta.kind !== "pdf") {
        throw new Error("Please select a PDF file.");
      }
      setCompressFile({ bytes, meta });
    } catch (err) {
      setCompressError(err instanceof Error ? err.message : String(err));
      setCompressFile(null);
    } finally {
      setCompressLoading(false);
    }
  };

  const handleRunCompress = async () => {
    if (!compressFile) return;
    setCompressLoading(true);
    setCompressError(null);
    try {
      const res = await compressPdfDocument(compressFile.bytes, {
        level: compressLevel,
        stripMetadata: compressStripMeta,
      });
      setCompressResult(res);
    } catch (err) {
      setCompressError(err instanceof Error ? err.message : String(err));
    } finally {
      setCompressLoading(false);
    }
  };

  // ==========================================
  // TAB: MERGE PDF
  // ==========================================
  const [mergeFiles, setMergeFiles] = useState<Array<{ id: string; bytes: Uint8Array; meta: DocumentMetadata }>>([]);
  const [mergePreviewIdx, setMergePreviewIdx] = useState<number>(0);
  const [mergeStripMeta, setMergeStripMeta] = useState(true);
  const [mergeLoading, setMergeLoading] = useState(false);
  const [mergeResult, setMergeResult] = useState<MergePdfResult | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);

  const handleAddMergeFiles = async (fileList: FileList | File[]) => {
    setMergeError(null);
    setMergeResult(null);
    const added: Array<{ id: string; bytes: Uint8Array; meta: DocumentMetadata }> = [];

    for (const file of Array.from(fileList)) {
      try {
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const meta = await validateDocument(bytes, file.name);
        if (meta.kind !== "pdf") {
          throw new Error(`"${file.name}" is not a valid PDF file.`);
        }
        added.push({ id: crypto.randomUUID(), bytes, meta });
      } catch (err) {
        setMergeError(err instanceof Error ? err.message : String(err));
      }
    }

    if (added.length > 0) {
      setMergeFiles((prev) => [...prev, ...added]);
    }
  };

  const moveMergeFile = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= mergeFiles.length) return;
    const copy = [...mergeFiles];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setMergeFiles(copy);
    setMergeResult(null);
    setMergePreviewIdx(target);
  };

  const removeMergeFile = (id: string) => {
    setMergeFiles((prev) => prev.filter((f) => f.id !== id));
    setMergeResult(null);
    setMergePreviewIdx(0);
  };

  const handleRunMerge = async () => {
    if (mergeFiles.length < 2) return;
    setMergeLoading(true);
    setMergeError(null);
    try {
      const res = await mergePdfDocuments(
        mergeFiles.map((f) => ({ name: f.meta.name, bytes: f.bytes })),
        mergeStripMeta
      );
      setMergeResult(res);
    } catch (err) {
      setMergeError(err instanceof Error ? err.message : String(err));
    } finally {
      setMergeLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "var(--color-background)", display: "flex", flexDirection: "column" }}>
      {/* Compact Header */}
      <header className="app-header">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <DigitoLogo size={34} />
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.9375rem", lineHeight: 1.2, color: "var(--color-primary)" }}>
              {t("app.title")}
            </div>
            <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", fontWeight: 500 }}>
              {t("app.subtitle")}
            </div>
          </div>
        </div>

        {/* Center / Right Badges and Status */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.75rem",
              fontWeight: 600,
              color: "var(--color-text-muted)",
              backgroundColor: "var(--color-neutral-bg)",
              border: "1px solid var(--color-border)",
              padding: "4px 10px",
              borderRadius: "9999px",
            }}
          >
            <Shield size={12} />
            {t("badge.zeroUploads")}
          </div>

          {identities.length > 0 && (
            <div
              style={{
                fontSize: "0.75rem",
                color: "var(--color-text-muted)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                cursor: "pointer",
              }}
              onClick={() => switchTab("identities")}
              title={t("header.keyTooltip")}
            >
              <Key size={13} />
              <span>{t("header.keyPrefix")} <strong>{identities[0].publicKeyFingerprint.slice(0, 8)}...</strong></span>
            </div>
          )}

          <LanguageToggle locale={locale} setLocale={setLocale} />

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 28, padding: "0 10px", fontSize: "0.75rem", gap: 5 }}
            onClick={() => setHowToOpen(true)}
            title={t("howto.btnTooltip")}
          >
            <HelpCircle size={14} />
            <span>{t("howto.btnLabel")}</span>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="workspace-container">
        {/* Navigation Bar */}
        <nav className="nav-bar">
          <button
            type="button"
            className={`nav-item ${activeTab === "protect" ? "active" : ""}`}
            onClick={() => switchTab("protect")}
          >
            <FileText size={16} /> {t("nav.protect")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "sign" ? "active" : ""}`}
            onClick={() => switchTab("sign")}
          >
            <FileCheck size={16} /> {t("nav.sign")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "verify" ? "active" : ""}`}
            onClick={() => switchTab("verify")}
          >
            <Eye size={16} /> {t("nav.verify")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "compress" ? "active" : ""}`}
            onClick={() => switchTab("compress")}
          >
            <Minimize2 size={16} /> {t("nav.compress")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "merge" ? "active" : ""}`}
            onClick={() => switchTab("merge")}
          >
            <Layers size={16} /> {t("nav.merge")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "encrypt" ? "active" : ""}`}
            onClick={() => switchTab("encrypt")}
          >
            <Lock size={16} /> {t("nav.encrypt")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "identities" ? "active" : ""}`}
            onClick={() => switchTab("identities")}
          >
            <Key size={16} /> {t("nav.keys")}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === "security" ? "active" : ""}`}
            onClick={() => switchTab("security")}
          >
            <Shield size={16} /> {t("nav.security")}
          </button>
        </nav>

        {/* ========================================================= */}
        {/* TAB 1: PROTECT DOCUMENT WORKSPACE                         */}
        {/* ========================================================= */}
        {activeTab === "protect" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: "var(--space-4)", alignItems: "start" }}>
            {/* Left Column: Protection Settings */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {/* Document Ingestion & Drag Drop Card */}
              <div className="card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: 0, color: "var(--color-primary)" }}>
                    {t("protect.ingestionTitle")}
                  </h2>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>PDF, PNG, JPG, WebP</span>
                </div>

                {!protectFile ? (
                  <div
                    className={`dropzone ${isDragOver ? "active" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => document.getElementById("protect-file-input")?.click()}
                  >
                    <input
                      id="protect-file-input"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={handleProtectFileSelect}
                      style={{ display: "none" }}
                    />
                    <UploadCloud size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                    <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text-main)" }}>
                      {t("protect.dropTitle")}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                      {t("protect.dropSub")}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      backgroundColor: "var(--color-neutral-bg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <FileText size={24} style={{ color: "var(--color-accent)" }} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--color-text-main)" }}>
                          {protectFile.meta.name}
                        </div>
                        <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                          {(protectFile.meta.size / 1024).toFixed(1)} KB • {protectFile.meta.kind.toUpperCase()}
                          {protectFile.meta.pageCount && ` • ${t("protect.pages", { count: protectFile.meta.pageCount })}`}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn-icon"
                      onClick={clearProtectFile}
                      title={t("protect.removeDocTooltip")}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Watermark Configuration (Collapsible) */}
              <details className="collapsible-card" open>
                <summary>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Sliders size={16} style={{ color: "var(--color-accent)" }} />
                    <span>{t("protect.wmTitle")}</span>
                  </div>
                  <span className="badge badge-neutral">{t("badge.active")}</span>
                </summary>

                <div className="collapsible-content">
                  {/* Style Presets */}
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
                      {t("protect.wmPresetLabel")}
                    </label>
                    <div className="segmented-control" style={{ width: "100%", display: "flex" }}>
                      <button
                        type="button"
                        className={`segmented-item ${wmStylePreset === "diagonal" ? "active" : ""}`}
                        style={{ flex: 1 }}
                        onClick={() => handleStylePresetChange("diagonal")}
                      >
                        {t("protect.wmPresetDiagonal")}
                      </button>
                      <button
                        type="button"
                        className={`segmented-item ${wmStylePreset === "centered" ? "active" : ""}`}
                        style={{ flex: 1 }}
                        onClick={() => handleStylePresetChange("centered")}
                      >
                        {t("protect.wmPresetCentered")}
                      </button>
                      <button
                        type="button"
                        className={`segmented-item ${wmStylePreset === "repeated" ? "active" : ""}`}
                        style={{ flex: 1 }}
                        onClick={() => handleStylePresetChange("repeated")}
                      >
                        {t("protect.wmPresetRepeated")}
                      </button>
                    </div>
                  </div>

                  {/* Watermark Text */}
                  <div style={{ marginBottom: 10 }}>
                    <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                      {t("protect.wmMainText")}
                    </label>
                    <input
                      type="text"
                      className="input"
                      value={wmConfig.text}
                      onChange={(e) => setWmConfig({ ...wmConfig, text: e.target.value })}
                      placeholder={t("protect.wmMainTextPlaceholder")}
                    />
                  </div>

                  {/* Recipient & Purpose */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmRecipient")}
                      </label>
                      <input
                        type="text"
                        className="input"
                        value={wmConfig.recipient || ""}
                        onChange={(e) => setWmConfig({ ...wmConfig, recipient: e.target.value })}
                        placeholder={t("protect.wmRecipientPlaceholder")}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmPurpose")}
                      </label>
                      <input
                        type="text"
                        className="input"
                        value={wmConfig.purpose || ""}
                        onChange={(e) => setWmConfig({ ...wmConfig, purpose: e.target.value })}
                        placeholder={t("protect.wmPurposePlaceholder")}
                      />
                    </div>
                  </div>

                  {/* Color, Opacity & Font Size */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmColor")}
                      </label>
                      <select
                        className="select"
                        value={wmConfig.color}
                        onChange={(e) => setWmConfig({ ...wmConfig, color: e.target.value as any })}
                      >
                        <option value="red">{t("protect.wmColorRed")}</option>
                        <option value="blue">{t("protect.wmColorBlue")}</option>
                        <option value="gray">{t("protect.wmColorGray")}</option>
                        <option value="black">{t("protect.wmColorBlack")}</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmOpacity", { pct: Math.round(wmConfig.opacity * 100) })}
                      </label>
                      <input
                        type="range"
                        min="0.1"
                        max="0.8"
                        step="0.05"
                        value={wmConfig.opacity}
                        onChange={(e) => setWmConfig({ ...wmConfig, opacity: parseFloat(e.target.value) })}
                        style={{ width: "100%", marginTop: 8 }}
                      />
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmFontSize", { size: wmConfig.fontSize || 22 })}
                      </label>
                      <input
                        type="range"
                        min="14"
                        max="48"
                        step="2"
                        value={wmConfig.fontSize || 22}
                        onChange={(e) => setWmConfig({ ...wmConfig, fontSize: parseInt(e.target.value, 10) })}
                        style={{ width: "100%", marginTop: 8 }}
                      />
                    </div>
                  </div>

                  {/* Position / Rotation row */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmPosition")}
                      </label>
                      <select
                        className="select"
                        value={wmConfig.position || "center"}
                        onChange={(e) => setWmConfig({ ...wmConfig, position: e.target.value as any })}
                      >
                        <option value="center">{t("protect.wmPosCenter")}</option>
                        <option value="top">{t("protect.wmPosTop")}</option>
                        <option value="bottom">{t("protect.wmPosBottom")}</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("protect.wmRotation", { deg: wmConfig.rotation ?? -35 })}
                      </label>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: 0, height: 32, fontSize: "0.75rem" }}
                          onClick={() => setWmConfig({ ...wmConfig, rotation: -45 })}
                        >
                          -45°
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: 0, height: 32, fontSize: "0.75rem" }}
                          onClick={() => setWmConfig({ ...wmConfig, rotation: 0 })}
                        >
                          0°
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: 0, height: 32, fontSize: "0.75rem" }}
                          onClick={() => setWmConfig({ ...wmConfig, rotation: 45 })}
                        >
                          +45°
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </details>

              {/* Redaction & Sensitive Data Management (Collapsible) */}
              <details className="collapsible-card" open>
                <summary>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Shield size={16} style={{ color: "var(--color-accent)" }} />
                    <span>{t("protect.redactionTitle")}</span>
                  </div>
                  {redactions.length > 0 && (
                    <span className="badge badge-success">{t("badge.configured", { count: redactions.length })}</span>
                  )}
                </summary>

                <div className="collapsible-content">
                  {/* Auto-detected sensitive information section */}
                  {protectFile && protectFile.meta.kind === "pdf" && (
                    <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: "1px solid var(--color-border)" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                        <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-primary)", display: "flex", alignItems: "center", gap: 6 }}>
                          <Sparkles size={14} style={{ color: "var(--color-accent)" }} />
                          {t("protect.autoDetectTitle")}
                        </span>

                        {detectedItems.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-accent"
                            style={{ height: 26, fontSize: "0.75rem", padding: "0 8px" }}
                            onClick={redactAllDetected}
                          >
                            {t("protect.redactAll", { count: detectedItems.length })}
                          </button>
                        )}
                      </div>

                      {detectingSensitive ? (
                        <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)", fontStyle: "italic" }}>
                          {t("protect.scanning")}
                        </div>
                      ) : detectedItems.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          {detectedItems.map((item) => (
                            <div
                              key={item.id}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                padding: "6px 10px",
                                backgroundColor: "var(--color-neutral-bg)",
                                borderRadius: "var(--radius-sm)",
                                fontSize: "0.75rem",
                              }}
                            >
                              <div>
                                <span className="badge badge-warning" style={{ marginRight: 6, fontSize: "0.625rem" }}>
                                  {item.type}
                                </span>
                                <span style={{ fontFamily: "monospace", fontWeight: 600 }}>{item.value}</span>
                                <span style={{ color: "var(--color-text-subtle)", marginLeft: 6 }}>
                                  {t("protect.pageParen", { page: item.pageNumber })}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ height: 22, padding: "0 6px", fontSize: "0.6875rem" }}
                                onClick={() => addDetectedToRedactions(item)}
                              >
                                {t("protect.addBtn")}
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>
                          {t("protect.noDetected")}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Manual Redactions List */}
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-primary)" }}>
                        {t("protect.configuredRegions", { count: redactions.length })}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 26, fontSize: "0.75rem", padding: "0 8px" }}
                        onClick={addCustomRedaction}
                      >
                        <Plus size={13} /> {t("protect.addRedaction")}
                      </button>
                    </div>

                    {redactions.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 180, overflowY: "auto" }}>
                        {redactions.map((r) => (
                          <div
                            key={r.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "6px 8px",
                              border: "1px solid var(--color-border)",
                              borderRadius: "var(--radius-sm)",
                              backgroundColor: "#ffffff",
                              fontSize: "0.75rem",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                                {r.label || "BOX"}
                              </span>
                              <span style={{ color: "var(--color-text-subtle)", fontSize: "0.6875rem" }}>
                                P.{r.pageNumber} ({Math.round(r.x)}, {Math.round(r.y)}) {Math.round(r.width)}×{Math.round(r.height)}pt
                              </span>
                            </div>
                            <button
                              type="button"
                              className="btn-icon"
                              style={{ width: 22, height: 22, color: "#dc2626" }}
                              onClick={() => removeRedaction(r.id)}
                              title={t("protect.deleteRedactionTooltip")}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)", fontStyle: "italic" }}>
                        {t("protect.noRegions")}
                      </div>
                    )}
                  </div>

                  {/* Content Scrubbing & Guarantees */}
                  <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                    <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: "0.75rem", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={scrubStreams}
                        onChange={(e) => setScrubStreams(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <strong>{t("protect.scrubTitle")}</strong> {t("protect.scrubSub")}
                        <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", marginTop: 2 }}>
                          {t("protect.scrubDesc")}
                        </div>
                      </div>
                    </label>

                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.75rem", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={sanitizeMeta}
                        onChange={(e) => setSanitizeMeta(e.target.checked)}
                      />
                      <span>{t("protect.sanitizeMeta")}</span>
                    </label>
                  </div>
                </div>
              </details>

              {/* Action Error / Processing Alert */}
              {protectError && (
                <div className="alert alert-danger">
                  <AlertTriangle size={16} />
                  <span>{protectError}</span>
                </div>
              )}

              {/* Apply Action Button */}
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 42, fontSize: "0.875rem" }}
                disabled={!protectFile || protectLoading}
                onClick={handleApplyProtection}
              >
                {protectLoading ? (
                  <>
                    <RefreshCw size={16} className="spin" />
                    <span>{t("protect.processing")}</span>
                  </>
                ) : (
                  <>
                    <Shield size={16} />
                    <span>{t("protect.applyBtn")}</span>
                  </>
                )}
              </button>

              {/* Success / Download Card */}
              {protectResult && (
                <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
                    <CheckCircle size={20} style={{ color: "var(--color-success-text)", flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                        {t("protect.successTitle")}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 2 }}>
                        {t("protect.successDesc")}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-accent"
                      style={{ flex: 1 }}
                      onClick={() =>
                        downloadFile(
                          protectResult.bytes,
                          `protected_${protectFile?.meta.name || "document"}`,
                          protectResult.mimeType
                        )
                      }
                    >
                      <Download size={15} /> {t("protect.downloadBtn")}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: "0.75rem" }}
                      onClick={() =>
                        handleCopy(
                          `Digito Protection Receipt\nFile: ${protectFile?.meta.name}\nRedactions: ${redactions.length}\nTimestamp: ${new Date().toISOString()}\nLocal Sandbox: Verified`,
                          "receipt"
                        )
                      }
                    >
                      {copiedKey === "receipt" ? <Check size={14} /> : <Copy size={14} />}
                      {copiedKey === "receipt" ? t("protect.copied") : t("protect.copyDetails")}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Real-time Document Preview */}
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary)" }}>
                  {t("protect.livePreviewTitle")}
                </span>

                {protectFile && (
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={`segmented-item ${previewMode === "original" ? "active" : ""}`}
                      onClick={() => setPreviewMode("original")}
                    >
                      {t("protect.modeOriginal")}
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${previewMode === "protected" ? "active" : ""}`}
                      onClick={() => setPreviewMode("protected")}
                    >
                      {t("protect.modeProtected")}
                    </button>
                  </div>
                )}
              </div>

              {/* Document Viewer Component */}
              <DocumentViewer
                bytes={
                  previewMode === "original"
                    ? protectFile?.bytes ?? null
                    : protectResult
                    ? protectResult.bytes
                    : protectFile?.bytes ?? null
                }
                mimeType={
                  previewMode === "original"
                    ? protectFile
                      ? protectFile.meta.kind === "pdf"
                        ? "application/pdf"
                        : `image/${protectFile.meta.kind}`
                      : "application/pdf"
                    : protectResult
                    ? protectResult.mimeType
                    : protectFile
                    ? protectFile.meta.kind === "pdf"
                      ? "application/pdf"
                      : `image/${protectFile.meta.kind}`
                    : "application/pdf"
                }
                filename={protectFile?.meta.name}
                watermarkConfig={protectResult && previewMode === "protected" ? null : wmConfig}
                redactions={protectResult && previewMode === "protected" ? [] : redactions}
                showProtectedOverlay={previewMode === "protected"}
                height="640px"
              />
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 2: SIGN PDF (PAdES BASELINE)                          */}
        {/* ========================================================= */}
        {activeTab === "sign" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: "var(--space-4)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("sign.title")}
                </h2>

                {!signFile ? (
                  <div
                    className="dropzone"
                    onClick={() => document.getElementById("sign-file-input")?.click()}
                  >
                    <input
                      id="sign-file-input"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processSignFileInput(f);
                      }}
                      style={{ display: "none" }}
                    />
                    <FileCheck size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                    <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("sign.dropTitle")}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                      {t("sign.dropSub")}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      backgroundColor: "var(--color-neutral-bg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{signFile.meta.name}</div>
                      <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                        {(signFile.meta.size / 1024).toFixed(1)} KB • {t("protect.pages", { count: signFile.meta.pageCount || 1 })}
                      </div>
                    </div>
                    <button type="button" className="btn-icon" onClick={() => setSignFile(null)}>
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Pre-signing Inspection Alert */}
              {signPreInspection && (
                <div
                  className={`alert ${
                    signPreInspection.decision === "unsigned_visual_marks"
                      ? "alert-warning"
                      : signPreInspection.signatureCount > 0
                      ? "alert-info"
                      : "alert-success"
                  }`}
                >
                  <AlertTriangle size={18} />
                  <div style={{ fontSize: "0.8125rem" }}>
                    <strong>{t("sign.preInspection")}</strong>{" "}
                    {signPreInspection.findings[0]?.description || t("sign.preInspectionOk")}
                  </div>
                </div>
              )}

              {/* Signing Settings */}
              <div className="card">
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                    {t("sign.selectIdentity")}
                  </label>
                  {identities.length > 0 ? (
                    <select
                      className="select"
                      value={signSelectedIdentityId}
                      onChange={(e) => setSignSelectedIdentityId(e.target.value)}
                    >
                      {identities.map((id) => (
                        <option key={id.id} value={id.id}>
                          {id.name} ({id.publicKeyFingerprint.slice(0, 12)}...)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={{ fontSize: "0.75rem", color: "var(--color-danger-text)" }}>
                      {t("sign.noKeyError")}
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                    {t("sign.reasonLabel")}
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={signReason}
                    onChange={(e) => setSignReason(e.target.value)}
                  />
                </div>

                {signError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{signError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", height: 40 }}
                  disabled={!signFile || identities.length === 0 || signLoading}
                  onClick={handleExecuteSigning}
                >
                  {signLoading ? t("sign.signing") : t("sign.signBtn")}
                </button>
              </div>

              {/* Signing Result */}
              {signResult && (
                <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                    <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                      {t("sign.successTitle")}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                    {t("sign.signedAt", { time: signResult.signedAt })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    style={{ width: "100%" }}
                    onClick={() =>
                      downloadFile(signResult.bytes, `signed_${signFile?.meta.name || "document.pdf"}`, "application/pdf")
                    }
                  >
                    <Download size={15} /> {t("sign.downloadBtn")}
                  </button>
                </div>
              )}
            </div>

            {/* Preview of PDF to Sign */}
            <DocumentViewer
              bytes={signResult ? signResult.bytes : signFile ? signFile.bytes : null}
              mimeType="application/pdf"
              filename={signFile?.meta.name}
              showProtectedOverlay={false}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 3: VERIFY SIGNATURES & TAMPER ANALYSIS               */}
        {/* ========================================================= */}
        {activeTab === "verify" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: "var(--space-4)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("verify.title")}
                </h2>

                {!verifyFile ? (
                  <div
                    className="dropzone"
                    onClick={() => document.getElementById("verify-file-input")?.click()}
                  >
                    <input
                      id="verify-file-input"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processVerifyFileInput(f);
                      }}
                      style={{ display: "none" }}
                    />
                    <Eye size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                    <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("verify.dropTitle")}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                      {t("verify.dropSub")}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      backgroundColor: "var(--color-neutral-bg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{verifyFile.name}</span>
                    <button type="button" className="btn-icon" onClick={() => setVerifyFile(null)}>
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {verifyError && <div className="alert alert-danger">{verifyError}</div>}

              {/* Verification Breakdown */}
              {tamperResult && (
                <div className="card">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-primary)" }}>
                      {t("verify.auditTitle")}
                    </span>
                    <span
                      className={`badge ${
                        tamperResult.canBeMarkedVerified ? "badge-success" : "badge-danger"
                      }`}
                    >
                      {tamperResult.decision.toUpperCase()}
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.8125rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>{t("verify.cryptoSigs")}</span>
                      <strong>
                        {t("verify.cryptoSigsVal", {
                          total: tamperResult.signatureCount,
                          valid: tamperResult.validSignatureCount,
                        })}
                      </strong>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>{t("verify.laterRevisions")}</span>
                      <strong>{t("verify.laterRevisionsVal", { count: tamperResult.laterRevisionCount })}</strong>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>{t("verify.verdictLabel")}</span>
                      <strong style={{ color: tamperResult.canBeMarkedVerified ? "#16a34a" : "#dc2626" }}>
                        {tamperResult.canBeMarkedVerified ? t("verify.verdictPass") : t("verify.verdictBlocked")}
                      </strong>
                    </div>
                  </div>

                  {tamperResult.findings.length > 0 && (
                    <div style={{ marginTop: 12, borderTop: "1px solid var(--color-border)", paddingTop: 8 }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 4 }}>{t("verify.notesTitle")}</div>
                      {tamperResult.findings.map((f, idx) => (
                        <div key={idx} style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                          • {f.description}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Document Preview for Verification */}
            <DocumentViewer
              bytes={verifyFile ? verifyFile.bytes : null}
              mimeType="application/pdf"
              filename={verifyFile?.name}
              showProtectedOverlay={false}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: MINIMIZE / COMPRESS PDF                              */}
        {/* ========================================================= */}
        {activeTab === "compress" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: "var(--space-4)", alignItems: "start" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("compress.title")}
                </h2>

                {!compressFile ? (
                  <div
                    className="dropzone"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) processCompressFileInput(f);
                    }}
                    onClick={() => document.getElementById("compress-file-input")?.click()}
                  >
                    <input
                      id="compress-file-input"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processCompressFileInput(f);
                      }}
                      style={{ display: "none" }}
                    />
                    <Minimize2 size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                    <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("compress.dropTitle")}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                      {t("compress.dropSub")}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 14px",
                      backgroundColor: "var(--color-neutral-bg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{compressFile.meta.name}</div>
                      <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                        {(compressFile.meta.size / 1024).toFixed(1)} KB • {t("protect.pages", { count: compressFile.meta.pageCount || 1 })}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => {
                        setCompressFile(null);
                        setCompressResult(null);
                        setCompressError(null);
                      }}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>

              {/* Compression Level Selector */}
              <div className="card">
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, marginBottom: 8, color: "var(--color-primary)" }}>
                  {t("compress.levelLabel")}
                </label>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                  {(
                    [
                      { id: "light", label: t("compress.levelLight"), desc: t("compress.levelLightDesc") },
                      { id: "balanced", label: t("compress.levelBalanced"), desc: t("compress.levelBalancedDesc") },
                      { id: "strong", label: t("compress.levelStrong"), desc: t("compress.levelStrongDesc") },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                        padding: "10px 12px",
                        borderRadius: "var(--radius-md)",
                        border: `1px solid ${compressLevel === opt.id ? "var(--color-accent)" : "var(--color-border)"}`,
                        backgroundColor: compressLevel === opt.id ? "#eff6ff" : "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="radio"
                        name="compress-level"
                        checked={compressLevel === opt.id}
                        onChange={() => {
                          setCompressLevel(opt.id);
                          setCompressResult(null);
                        }}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--color-text-main)" }}>
                          {opt.label}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>

                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.75rem", cursor: "pointer", marginBottom: 16 }}>
                  <input
                    type="checkbox"
                    checked={compressStripMeta}
                    onChange={(e) => setCompressStripMeta(e.target.checked)}
                  />
                  <span>{t("compress.stripMeta")}</span>
                </label>

                {compressError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{compressError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", height: 40 }}
                  disabled={!compressFile || compressLoading}
                  onClick={handleRunCompress}
                >
                  {compressLoading ? t("compress.processing") : t("compress.applyBtn")}
                </button>
              </div>

              {/* Compress Result */}
              {compressResult && (
                <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                      <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                        {t("compress.successTitle")}
                      </span>
                    </div>
                    <span className="badge badge-success">
                      {compressResult.savedPercent > 0
                        ? t("compress.savedBadge", { pct: compressResult.savedPercent })
                        : t("compress.alreadyOptimal")}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-main)", marginBottom: 12 }}>
                    {t("compress.sizeSummary", {
                      before: (compressResult.originalSize / 1024).toFixed(1),
                      after: (compressResult.compressedSize / 1024).toFixed(1),
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    style={{ width: "100%" }}
                    onClick={() =>
                      downloadFile(
                        compressResult.outputBytes,
                        `minimized_${compressFile?.meta.name || "document.pdf"}`,
                        "application/pdf"
                      )
                    }
                  >
                    <Download size={15} /> {t("compress.downloadBtn")}
                  </button>
                </div>
              )}
            </div>

            {/* Preview */}
            <DocumentViewer
              bytes={compressResult ? compressResult.outputBytes : compressFile ? compressFile.bytes : null}
              mimeType="application/pdf"
              filename={compressFile?.meta.name}
              showProtectedOverlay={false}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: MERGE PDF                                            */}
        {/* ========================================================= */}
        {activeTab === "merge" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: "var(--space-4)", alignItems: "start" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("merge.title")}
                </h2>

                <div
                  className="dropzone"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) handleAddMergeFiles(e.dataTransfer.files);
                  }}
                  onClick={() => document.getElementById("merge-file-input")?.click()}
                >
                  <input
                    id="merge-file-input"
                    type="file"
                    accept=".pdf"
                    multiple
                    onChange={(e) => {
                      if (e.target.files?.length) handleAddMergeFiles(e.target.files);
                      e.target.value = "";
                    }}
                    style={{ display: "none" }}
                  />
                  <Layers size={30} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("merge.dropTitle")}</div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                    {t("merge.dropSub")}
                  </div>
                </div>
              </div>

              {/* Ordered File List */}
              <div className="card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-primary)" }}>
                    {t("merge.fileListTitle", {
                      count: mergeFiles.length,
                      pages: mergeFiles.reduce((sum, f) => sum + (f.meta.pageCount || 1), 0),
                    })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 26, fontSize: "0.75rem", padding: "0 8px" }}
                    onClick={() => document.getElementById("merge-file-input")?.click()}
                  >
                    {t("merge.addMore")}
                  </button>
                </div>

                {mergeFiles.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14, maxHeight: 240, overflowY: "auto" }}>
                    {mergeFiles.map((f, idx) => (
                      <div
                        key={f.id}
                        onClick={() => setMergePreviewIdx(idx)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "8px 10px",
                          borderRadius: "var(--radius-sm)",
                          border: `1px solid ${!mergeResult && mergePreviewIdx === idx ? "var(--color-accent)" : "var(--color-border)"}`,
                          backgroundColor: !mergeResult && mergePreviewIdx === idx ? "#eff6ff" : "#ffffff",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <span
                            style={{
                              width: 20,
                              height: 20,
                              borderRadius: "50%",
                              backgroundColor: "var(--color-primary)",
                              color: "#ffffff",
                              fontSize: "0.6875rem",
                              fontWeight: 700,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            {idx + 1}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: "0.75rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {f.meta.name}
                            </div>
                            <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)" }}>
                              {(f.meta.size / 1024).toFixed(1)} KB • {t("protect.pages", { count: f.meta.pageCount || 1 })}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 2 }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn-icon"
                            disabled={idx === 0}
                            onClick={() => moveMergeFile(idx, -1)}
                            title={t("merge.moveUp")}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            disabled={idx === mergeFiles.length - 1}
                            onClick={() => moveMergeFile(idx, 1)}
                            title={t("merge.moveDown")}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ color: "#dc2626" }}
                            onClick={() => removeMergeFile(f.id)}
                            title={t("merge.remove")}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)", fontStyle: "italic", marginBottom: 14 }}>
                    {t("merge.emptyHint")}
                  </div>
                )}

                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.75rem", cursor: "pointer", marginBottom: 14 }}>
                  <input
                    type="checkbox"
                    checked={mergeStripMeta}
                    onChange={(e) => setMergeStripMeta(e.target.checked)}
                  />
                  <span>{t("merge.stripMeta")}</span>
                </label>

                {mergeError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{mergeError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", height: 40 }}
                  disabled={mergeFiles.length < 2 || mergeLoading}
                  onClick={handleRunMerge}
                >
                  {mergeLoading ? t("merge.processing") : t("merge.applyBtn", { count: mergeFiles.length })}
                </button>
              </div>

              {/* Merge Result */}
              {mergeResult && (
                <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                    <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                      {t("merge.successTitle")}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                    {t("merge.successDesc", {
                      files: mergeResult.sourceCount,
                      pages: mergeResult.totalPages,
                      size: (mergeResult.outputBytes.byteLength / 1024).toFixed(1),
                    })}
                  </div>
                  <button
                    type="button"
                    className="btn btn-accent"
                    style={{ width: "100%" }}
                    onClick={() => downloadFile(mergeResult.outputBytes, "merged_document.pdf", "application/pdf")}
                  >
                    <Download size={15} /> {t("merge.downloadBtn")}
                  </button>
                </div>
              )}
            </div>

            {/* Preview */}
            <DocumentViewer
              bytes={
                mergeResult
                  ? mergeResult.outputBytes
                  : mergeFiles[mergePreviewIdx]?.bytes ?? mergeFiles[0]?.bytes ?? null
              }
              mimeType="application/pdf"
              filename={
                mergeResult
                  ? "merged_document.pdf"
                  : mergeFiles[mergePreviewIdx]?.meta.name ?? mergeFiles[0]?.meta.name
              }
              showProtectedOverlay={false}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 4: ENCRYPT / DECRYPT (.sdoc)                          */}
        {/* ========================================================= */}
        {activeTab === "encrypt" && (
          <div style={{ maxWidth: 640, margin: "0 auto" }}>
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: 0, color: "var(--color-primary)" }}>
                  {t("encrypt.title")}
                </h2>
                <div className="segmented-control">
                  <button
                    type="button"
                    className={`segmented-item ${encryptMode === "encrypt" ? "active" : ""}`}
                    onClick={() => {
                      setEncryptMode("encrypt");
                      setEncSuccessBytes(null);
                    }}
                  >
                    {t("encrypt.modeEncrypt")}
                  </button>
                  <button
                    type="button"
                    className={`segmented-item ${encryptMode === "decrypt" ? "active" : ""}`}
                    onClick={() => {
                      setEncryptMode("decrypt");
                      setEncSuccessBytes(null);
                    }}
                  >
                    {t("encrypt.modeDecrypt")}
                  </button>
                </div>
              </div>

              {!encFile ? (
                <div
                  className="dropzone"
                  style={{ marginBottom: 16 }}
                  onClick={() => document.getElementById("enc-file-input")?.click()}
                >
                  <input
                    id="enc-file-input"
                    type="file"
                    accept={encryptMode === "decrypt" ? ".sdoc" : "*"}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const ab = await f.arrayBuffer();
                        setEncFile({ bytes: new Uint8Array(ab), name: f.name, size: f.size });
                      }
                    }}
                    style={{ display: "none" }}
                  />
                  {encryptMode === "encrypt" ? <Lock size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} /> : <Unlock size={32} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />}
                  <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>
                    {encryptMode === "encrypt" ? t("encrypt.dropEncrypt") : t("encrypt.dropDecrypt")}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                    {t("encrypt.dropSub")}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-md)",
                    padding: "10px 14px",
                    backgroundColor: "var(--color-neutral-bg)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{encFile.name}</div>
                    <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                      {(encFile.size / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <button type="button" className="btn-icon" onClick={() => setEncFile(null)}>
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Password Inputs */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                    {t("encrypt.passLabel")}
                  </label>
                  <input
                    type="password"
                    className="input"
                    value={encPass}
                    onChange={(e) => setEncPass(e.target.value)}
                    placeholder={t("encrypt.passPlaceholder")}
                  />
                </div>

                {encryptMode === "encrypt" && (
                  <div>
                    <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                      {t("encrypt.passConfirmLabel")}
                    </label>
                    <input
                      type="password"
                      className="input"
                      value={encPassConfirm}
                      onChange={(e) => setEncPassConfirm(e.target.value)}
                      placeholder={t("encrypt.passConfirmPlaceholder")}
                    />
                  </div>
                )}
              </div>

              {encError && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{encError}</div>}

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 42 }}
                disabled={!encFile || !encPass || encLoading}
                onClick={handleRunEncryptDecrypt}
              >
                {encLoading
                  ? t("encrypt.processing")
                  : encryptMode === "encrypt"
                  ? t("encrypt.encryptBtn")
                  : t("encrypt.decryptBtn")}
              </button>

              {encSuccessBytes && (
                <div style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className="btn btn-accent"
                    style={{ width: "100%", height: 42 }}
                    onClick={() =>
                      downloadFile(
                        encSuccessBytes.bytes,
                        encSuccessBytes.name,
                        "application/octet-stream"
                      )
                    }
                  >
                    <Download size={16} /> {t("encrypt.downloadBtn", { name: encSuccessBytes.name })}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 5: KEYS & PSrE TRUST DIRECTORY                        */}
        {/* ========================================================= */}
        {activeTab === "identities" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-4)" }}>
            {/* Identity List & Generation */}
            <div className="card">
              <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                {t("keys.title")}
              </h2>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                {identities.map((id) => (
                  <div
                    key={id.id}
                    style={{
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-md)",
                      padding: "10px 12px",
                      backgroundColor: "#ffffff",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <strong>{id.name}</strong>
                      <span className="badge badge-success">{t("badge.nonExtractable")}</span>
                    </div>
                    <div style={{ fontSize: "0.6875rem", fontFamily: "monospace", color: "var(--color-text-muted)", marginTop: 4 }}>
                      SHA-256: {id.publicKeyFingerprint}
                    </div>
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 26, fontSize: "0.6875rem" }}
                        onClick={() => handleCopy(id.publicKeyFingerprint, `fp-${id.id}`)}
                      >
                        {copiedKey === `fp-${id.id}` ? <Check size={12} /> : <Copy size={12} />} {t("keys.copyFp")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 26, fontSize: "0.6875rem", color: "#dc2626" }}
                        onClick={async () => {
                          if (confirm(t("keys.deleteConfirm", { name: id.name }))) {
                            await deleteIdentity(id.id);
                            await refreshIdentities();
                          }
                        }}
                      >
                        <Trash2 size={12} /> {t("keys.delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Generate New Key Form */}
              <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
                <div style={{ fontWeight: 600, fontSize: "0.8125rem", marginBottom: 8 }}>
                  {t("keys.generateTitle")}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    className="input"
                    value={newIdentityName}
                    onChange={(e) => setNewIdentityName(e.target.value)}
                    placeholder={t("keys.namePlaceholder")}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!newIdentityName.trim() || creatingId}
                    onClick={handleCreateIdentity}
                  >
                    {creatingId ? t("keys.generating") : t("keys.generateBtn")}
                  </button>
                </div>
              </div>
            </div>

            {/* Portable Backup & Indonesian PSrE Directory */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {/* Portable Backup */}
              <div className="card">
                <h3 style={{ fontSize: "0.875rem", fontWeight: 700, margin: "0 0 8px 0" }}>
                  {t("keys.backupTitle")}
                </h3>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                  {t("keys.backupDesc")}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <select
                    className="select"
                    value={backupIdentityId}
                    onChange={(e) => setBackupIdentityId(e.target.value)}
                  >
                    <option value="">{t("keys.backupSelectPlaceholder")}</option>
                    {identities.map((id) => (
                      <option key={id.id} value={id.id}>
                        {id.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="password"
                    className="input"
                    value={backupPass}
                    onChange={(e) => setBackupPass(e.target.value)}
                    placeholder={t("keys.backupPassPlaceholder")}
                  />

                  {backupMsg && (
                    <div className={`alert ${backupMsg.isError ? "alert-danger" : "alert-success"}`}>
                      {backupMsg.text}
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!backupIdentityId || !backupPass || backupLoading}
                    onClick={handleExportBackup}
                  >
                    {backupLoading ? t("keys.exporting") : t("keys.exportBtn")}
                  </button>
                </div>
              </div>

              {/* Indonesian PSrE Directory */}
              <div className="card">
                <h3 style={{ fontSize: "0.875rem", fontWeight: 700, margin: "0 0 8px 0" }}>
                  {t("keys.psreTitle")}
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {INDONESIAN_PSRE_PROVIDERS.slice(0, 4).map((p) => (
                    <div
                      key={p.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 8px",
                        backgroundColor: "var(--color-neutral-bg)",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "0.75rem",
                      }}
                    >
                      <div>
                        <strong>{p.name}</strong>
                        <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)" }}>{p.description}</div>
                      </div>
                      <span className="badge badge-success">{t("badge.accreditedPsre")}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 6: SECURITY CENTER                                    */}
        {/* ========================================================= */}
        {activeTab === "security" && (
          <div style={{ maxWidth: 800, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="card">
              <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: "0 0 8px 0", color: "var(--color-primary)" }}>
                {t("security.title")}
              </h2>
              <div style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", lineHeight: 1.6 }}>
                {t("security.desc")}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="card">
                <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <Shield size={16} style={{ color: "#16a34a" }} />
                  {t("security.zeroNetTitle")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {t("security.zeroNetDesc")}
                </div>
              </div>

              <div className="card">
                <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <Key size={16} style={{ color: "var(--color-accent)" }} />
                  {t("security.keysTitle")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {t("security.keysDesc")}
                </div>
              </div>

              <div className="card">
                <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle size={16} style={{ color: "#16a34a" }} />
                  {t("security.failClosedTitle")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {t("security.failClosedDesc")}
                </div>
              </div>

              <div className="card">
                <div style={{ fontWeight: 600, fontSize: "0.875rem", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                  <Lock size={16} style={{ color: "var(--color-accent)" }} />
                  {t("security.sdocTitle")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {t("security.sdocDesc")}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
      <HowToModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
};
