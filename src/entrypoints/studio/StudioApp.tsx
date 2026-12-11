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
  LayoutGrid,
  MessageSquarePlus,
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
  signImageDocument,
  verifySignedImage,
  verifyImageSecurePassword,
  ImageVerificationResult,
  SecurePasswordVerifyResult,
} from "../../core/crypto/image-signing";
import {
  createPersonalIdentity,
  restoreIdentityFromBackup,
  listIdentities,
  deleteIdentity,
} from "../../core/crypto/key-service";
import { exportPortableKeyBackup } from "../../core/crypto/key-backup";
import { INDONESIAN_PSRE_PROVIDERS } from "../../core/crypto/certificates";
import { db, StoredIdentity } from "../../core/storage/db";
import { downloadFile } from "../../shared/utils/download";
import { DocumentViewer, SignaturePlacement } from "../../shared/components/DocumentViewer";
import { HowToModal } from "../../shared/components/HowToModal";
import { FeedbackModal } from "../../shared/components/FeedbackModal";
import { DigitoLogo } from "../../shared/components/DigitoLogo";
import { PsreLogo } from "../../shared/components/PsreLogo";
import { MattoworksBadge } from "../../shared/components/MattoworksBadge";
import { useI18n, LanguageToggle } from "../../shared/i18n/useI18n";
import { PdfToolsPanel, PdfToolSubTab } from "./PdfToolsPanel";

type StudioTab = "protect" | "sign" | "verify" | "pdftools" | "encrypt" | "identities" | "security";

export const StudioApp: React.FC = () => {
  const { locale, setLocale, t } = useI18n();
  const [activeTab, setActiveTab] = useState<StudioTab>("protect");
  const [pdfToolSubTab, setPdfToolSubTab] = useState<PdfToolSubTab>("compress");
  const [howToOpen, setHowToOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Load hash if present in URL
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash === "howto") {
      setHowToOpen(true);
    } else if (hash === "feedback") {
      setFeedbackOpen(true);
    } else if (["compress", "merge", "split", "rotate", "img2pdf", "converter"].includes(hash)) {
      setActiveTab("pdftools");
      setPdfToolSubTab(hash as PdfToolSubTab);
    } else if (["protect", "sign", "verify", "pdftools", "encrypt", "identities", "security"].includes(hash)) {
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
  const [protectResult, setProtectResult] = useState<{
    bytes: Uint8Array;
    mimeType: string;
    signed?: boolean;
    signerName?: string;
    signedAt?: string;
  } | null>(null);
  const [protectError, setProtectError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"protected" | "original">("protected");
  const [protectAlsoSign, setProtectAlsoSign] = useState(false);
  const [quickProfileName, setQuickProfileName] = useState("");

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
  const [protectSignPlacement, setProtectSignPlacement] = useState<SignaturePlacement | null>(null);

  const processProtectFileInput = async (file: File) => {
    setProtectLoading(true);
    setProtectError(null);
    setProtectResult(null);
    setDetectedItems([]);
    setProtectSignPlacement(null);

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
    setProtectSignPlacement(null);
  };

  const handleQuickCreateProfileForProtect = async () => {
    if (!quickProfileName.trim()) return;
    setCreatingId(true);
    setProtectError(null);
    try {
      const created = await createPersonalIdentity(quickProfileName.trim(), { extractable: true });
      setQuickProfileName("");
      await refreshIdentities();
      setSignSelectedIdentityId(created.id);
    } catch (err) {
      setProtectError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingId(false);
    }
  };

  const handleApplyProtection = async () => {
    if (!protectFile) return;
    setProtectLoading(true);
    setProtectError(null);

    try {
      let signIdentity: StoredIdentity | undefined;
      let signCertDer: ArrayBuffer | undefined;

      if (protectAlsoSign) {
        signIdentity = identities.find((i) => i.id === signSelectedIdentityId) || identities[0];
        if (!signIdentity || !signIdentity.privateKey) {
          throw new Error(t("sign.noKeyError"));
        }
        if (protectFile.meta.kind === "pdf" && signStyle === "custom" && !signCustomImg) {
          throw new Error(t("sign.customImgMissing"));
        }
        const certRec = await db.certificates.get(signIdentity.id);
        if (!certRec) {
          throw new Error("Certificate record not found for selected identity.");
        }
        signCertDer = certRec.der;
      }

      const opts: ProtectionOptions = {
        watermark: wmConfig,
        redactions,
        sanitizeMetadata: sanitizeMeta,
        scrubUnderlyingContent: scrubStreams,
      };

      let outputBytes: Uint8Array;
      let mimeType: string;

      if (protectFile.meta.kind === "pdf") {
        const res = await protectPdfDocument(protectFile.bytes, opts);
        outputBytes = res.outputBytes;
        mimeType = "application/pdf";

        if (protectAlsoSign && signIdentity?.privateKey && signCertDer) {
          const defaultSigWidth = signStyle === "custom" ? 275 : 220;
          const defaultSigHeight = 68;
          const minSigWidth = signStyle === "custom" ? 210 : 170;
          const placement = protectSignPlacement ?? {
            pageNumber: 1,
            x: 50,
            y: 80,
            width: defaultSigWidth,
            height: defaultSigHeight,
          };
          const signedRes = await signPdfDocument(outputBytes, {
            signerName: signIdentity.name,
            privateKey: signIdentity.privateKey,
            certificateDer: signCertDer,
            reason: signReason,
            visualSignature: {
              pageNumber: placement.pageNumber,
              x: placement.x,
              y: placement.y,
              width: Math.max(minSigWidth, placement.width),
              height: Math.max(56, placement.height),
              customImage:
                signStyle === "custom" && signCustomImg
                  ? { bytes: signCustomImg.bytes, kind: signCustomImg.kind }
                  : undefined,
            },
          });
          setProtectResult({
            bytes: signedRes.signedBytes,
            mimeType,
            signed: true,
            signerName: signIdentity.name,
            signedAt: signedRes.signedAt,
          });
        } else {
          setProtectResult({ bytes: outputBytes, mimeType, signed: false });
        }
      } else if (["png", "jpeg", "webp"].includes(protectFile.meta.kind)) {
        const mime = `image/${protectFile.meta.kind}` as "image/png" | "image/jpeg" | "image/webp";
        const res = await protectImageDocument(protectFile.bytes, mime, opts);
        outputBytes = res.outputBytes;
        mimeType = mime;

        if (protectAlsoSign && signIdentity?.privateKey && signCertDer) {
          const signedRes = await signImageDocument(outputBytes, {
            signerName: signIdentity.name,
            privateKey: signIdentity.privateKey,
            certificateDer: signCertDer,
            reason: signReason,
            textMetadata: signImgTextMeta.trim() || undefined,
            secureText: signImgSecureText.trim() || undefined,
            secureTextPassword: signImgSecurePass.trim() || undefined,
          });
          setProtectResult({
            bytes: signedRes.signedBytes,
            mimeType,
            signed: true,
            signerName: signIdentity.name,
            signedAt: signedRes.signedAt,
          });
        } else {
          setProtectResult({ bytes: outputBytes, mimeType, signed: false });
        }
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

  const [signStyle, setSignStyle] = useState<"default" | "custom">("default");
  const [signCustomImg, setSignCustomImg] = useState<{
    bytes: Uint8Array;
    kind: "png" | "jpeg" | "webp";
    name: string;
    previewUrl: string;
  } | null>(null);
  const [signImgTextMeta, setSignImgTextMeta] = useState("");
  const [signImgSecureText, setSignImgSecureText] = useState("");
  const [signImgSecurePass, setSignImgSecurePass] = useState("");
  const [signPlacement, setSignPlacement] = useState<SignaturePlacement | null>(null);

  const processSignFileInput = async (file: File) => {
    setSignLoading(true);
    setSignError(null);
    setSignResult(null);
    setSignPreInspection(null);
    setSignPlacement(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (!["pdf", "png", "jpeg", "webp"].includes(meta.kind)) {
        throw new Error("Digital signing supports PDF, PNG, JPG, and WebP files.");
      }
      setSignFile({ bytes, meta });

      // Pre-signing structural inspection for PDFs
      if (meta.kind === "pdf") {
        const preCheck = await analyzePdfTampering(bytes);
        setSignPreInspection(preCheck);
      }
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
      setSignFile(null);
      setSignPreInspection(null);
    } finally {
      setSignLoading(false);
    }
  };

  const handleSignCustomImgSelect = async (file: File) => {
    setSignError(null);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (!["png", "jpeg", "webp"].includes(meta.kind)) {
        throw new Error("Please select a PNG, JPG, or WebP signature image.");
      }
      if (signCustomImg?.previewUrl) URL.revokeObjectURL(signCustomImg.previewUrl);
      const previewUrl = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: `image/${meta.kind}` }));
      setSignCustomImg({
        bytes,
        kind: meta.kind as "png" | "jpeg" | "webp",
        name: file.name,
        previewUrl,
      });
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExecuteSigning = async () => {
    if (!signFile) return;
    const identity = identities.find((i) => i.id === signSelectedIdentityId) || identities[0];
    if (!identity || !identity.privateKey) {
      setSignError("Please select or generate a signing identity first.");
      return;
    }
    if (signFile.meta.kind === "pdf" && signStyle === "custom" && !signCustomImg) {
      setSignError(t("sign.customImgMissing"));
      return;
    }

    setSignLoading(true);
    setSignError(null);

    try {
      const certRec = await db.certificates.get(identity.id);
      if (!certRec) {
        throw new Error("Certificate record not found for selected identity.");
      }

      if (signFile.meta.kind === "pdf") {
        const defaultSigWidth = signStyle === "custom" ? 275 : 220;
        const defaultSigHeight = 68;
        const minSigWidth = signStyle === "custom" ? 210 : 170;
        const placement = signPlacement ?? {
          pageNumber: 1,
          x: 50,
          y: 80,
          width: defaultSigWidth,
          height: defaultSigHeight,
        };
        const res = await signPdfDocument(signFile.bytes, {
          signerName: identity.name,
          privateKey: identity.privateKey,
          certificateDer: certRec.der,
          reason: signReason,
          visualSignature: {
            pageNumber: placement.pageNumber,
            x: placement.x,
            y: placement.y,
            width: Math.max(minSigWidth, placement.width),
            height: Math.max(56, placement.height),
            customImage:
              signStyle === "custom" && signCustomImg
                ? { bytes: signCustomImg.bytes, kind: signCustomImg.kind }
                : undefined,
          },
        });
        setSignResult({ bytes: res.signedBytes, signedAt: res.signedAt });
      } else {
        const res = await signImageDocument(signFile.bytes, {
          signerName: identity.name,
          privateKey: identity.privateKey,
          certificateDer: certRec.der,
          reason: signReason,
          textMetadata: signImgTextMeta.trim() || undefined,
          secureText: signImgSecureText.trim() || undefined,
          secureTextPassword: signImgSecurePass.trim() || undefined,
        });
        setSignResult({ bytes: res.signedBytes, signedAt: res.signedAt });
      }
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    } finally {
      setSignLoading(false);
    }
  };

  // ==========================================
  // TAB 3: VERIFY SIGNATURE & ANTI-OVERLAY
  // ==========================================
  const [verifyFile, setVerifyFile] = useState<{ bytes: Uint8Array; name: string; kind: "pdf" | "png" | "jpeg" | "webp" } | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResults, setVerifyResults] = useState<SignatureVerificationResult[] | null>(null);
  const [tamperResult, setTamperResult] = useState<TamperAnalysisResult | null>(null);
  const [imgVerifyResult, setImgVerifyResult] = useState<ImageVerificationResult | null>(null);
  const [verifyImgPass, setVerifyImgPass] = useState("");
  const [verifyImgPassLoading, setVerifyImgPassLoading] = useState(false);
  const [verifyImgPassResult, setVerifyImgPassResult] = useState<SecurePasswordVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const processVerifyFileInput = async (file: File) => {
    setVerifyLoading(true);
    setVerifyError(null);
    setVerifyResults(null);
    setTamperResult(null);
    setImgVerifyResult(null);
    setVerifyImgPass("");
    setVerifyImgPassResult(null);

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (!["pdf", "png", "jpeg", "webp"].includes(meta.kind)) {
        throw new Error("Verification supports PDF, PNG, JPG, and WebP files.");
      }
      setVerifyFile({ bytes, name: file.name, kind: meta.kind as "pdf" | "png" | "jpeg" | "webp" });

      if (meta.kind === "pdf") {
        const sigs = await verifyPdfSignatures(bytes);
        const tamper = await analyzePdfTampering(bytes);
        setVerifyResults(sigs);
        setTamperResult(tamper);
      } else {
        const imgRes = await verifySignedImage(bytes);
        setImgVerifyResult(imgRes);
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : String(err));
      setVerifyFile(null);
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleVerifyImagePassword = async () => {
    if (!verifyFile || verifyFile.kind === "pdf" || !verifyImgPass) return;
    const passwordToCheck = verifyImgPass;
    setVerifyImgPass("");
    setVerifyImgPassLoading(true);
    setVerifyImgPassResult(null);
    try {
      const res = await verifyImageSecurePassword(verifyFile.bytes, passwordToCheck);
      setVerifyImgPassResult(res);
    } finally {
      setVerifyImgPassLoading(false);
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
  const [allowBackupKey, setAllowBackupKey] = useState(true);
  const [creatingId, setCreatingId] = useState(false);
  const [backupMode, setBackupMode] = useState<"export" | "restore">("export");
  const [backupPass, setBackupPass] = useState("");
  const [backupIdentityId, setBackupIdentityId] = useState("");
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMsg, setBackupMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [restoreFile, setRestoreFile] = useState<{ bytes: Uint8Array; name: string } | null>(null);
  const [restorePass, setRestorePass] = useState("");

  const selectedBackupIdentity = identities.find((i) => i.id === backupIdentityId) || null;
  const isSelectedBackupLocked = Boolean(
    selectedBackupIdentity && !selectedBackupIdentity.privateKey?.extractable
  );

  const handleCreateIdentity = async () => {
    if (!newIdentityName.trim()) return;
    setCreatingId(true);
    try {
      const created = await createPersonalIdentity(newIdentityName.trim(), {
        extractable: allowBackupKey,
      });
      setNewIdentityName("");
      await refreshIdentities();
      if (allowBackupKey) {
        setBackupIdentityId(created.id);
        setBackupMsg(null);
      }
    } catch (err) {
      alert(`Failed to create identity: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setCreatingId(false);
    }
  };

  const handleUpgradeToBackupReady = async (sourceName: string) => {
    setBackupLoading(true);
    setBackupMsg(null);
    try {
      const created = await createPersonalIdentity(sourceName, { extractable: true });
      await refreshIdentities();
      setBackupIdentityId(created.id);
    } catch (err) {
      setBackupMsg({
        text: err instanceof Error ? err.message : String(err),
        isError: true,
      });
    } finally {
      setBackupLoading(false);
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
        throw new Error(t("keys.backupDeviceLockedNote"));
      }
      const certRec = await db.certificates.get(identity.id);
      const bytes = await exportPortableKeyBackup(
        identity.privateKey,
        {
          name: identity.name,
          fingerprint: identity.publicKeyFingerprint,
          certificateDer: certRec?.der,
        },
        backupPass
      );
      const safeSlug = identity.name.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 24) || "profile";
      downloadFile(
        bytes,
        `${safeSlug}_${backupIdentityId.slice(0, 6)}.skey`,
        "application/octet-stream"
      );
      setBackupPass("");
      setBackupMsg({ text: t("keys.backupSuccess"), isError: false });
    } catch (err) {
      setBackupMsg({ text: `${err instanceof Error ? err.message : String(err)}`, isError: true });
    } finally {
      setBackupLoading(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreFile || !restorePass) return;
    setBackupLoading(true);
    setBackupMsg(null);
    try {
      const restored = await restoreIdentityFromBackup(restoreFile.bytes, restorePass);
      await refreshIdentities();
      setRestoreFile(null);
      setRestorePass("");
      setBackupMsg({
        text: t("keys.restoreSuccess", { name: restored.name }),
        isError: false,
      });
    } catch (err) {
      setBackupMsg({
        text: err instanceof Error ? err.message : String(err),
        isError: true,
      });
    } finally {
      setBackupLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "transparent", display: "flex", flexDirection: "column" }}>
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
        <div className="app-header-actions">
          <div
            className="hide-below-lg"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.75rem",
              fontWeight: 600,
              color: "var(--color-text-muted)",
              background: "rgba(255, 255, 255, 0.62)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              border: "1px solid rgba(255, 255, 255, 0.85)",
              boxShadow: "0 1px 4px rgba(15, 23, 42, 0.05), inset 0 1px 0 #ffffff",
              padding: "4px 11px",
              borderRadius: "9999px",
            }}
          >
            <Shield size={12} style={{ color: "var(--color-accent)" }} />
            {t("badge.zeroUploads")}
          </div>

          {identities.length > 0 && (
            <div
              className="hide-below-lg"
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
            style={{ height: 30, padding: "0 11px", fontSize: "0.75rem", gap: 5, borderRadius: 9999 }}
            onClick={() => setHowToOpen(true)}
            title={t("howto.btnTooltip")}
          >
            <HelpCircle size={14} />
            <span>{t("howto.btnLabel")}</span>
          </button>

          <button
            type="button"
            className={`btn ${activeTab === "security" ? "btn-accent" : "btn-secondary"}`}
            style={{ height: 30, padding: "0 11px", fontSize: "0.75rem", gap: 5, borderRadius: 9999 }}
            onClick={() => switchTab("security")}
          >
            <Shield size={14} />
            <span>{t("nav.security")}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 30, padding: "0 11px", fontSize: "0.75rem", gap: 5, borderRadius: 9999 }}
            onClick={() => setFeedbackOpen(true)}
            title={t("feedback.btnTooltip")}
          >
            <MessageSquarePlus size={14} />
            <span>{t("feedback.btnLabel")}</span>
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
            className={`nav-item nav-item-more ${activeTab === "pdftools" ? "active" : ""}`}
            style={{
              borderRadius: 13,
              border: activeTab === "pdftools" ? undefined : "1px solid rgba(255, 255, 255, 0.78)",
              background: activeTab === "pdftools" ? undefined : "rgba(255, 255, 255, 0.58)",
              boxShadow:
                activeTab === "pdftools"
                  ? undefined
                  : "0 1px 4px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
            }}
            onClick={() => switchTab("pdftools")}
          >
            <LayoutGrid size={16} /> {t("nav.pdfTools")}
          </button>
        </nav>

        {/* ========================================================= */}
        {/* TAB 1: PROTECT DOCUMENT WORKSPACE                         */}
        {/* ========================================================= */}
        {activeTab === "protect" && (
          <div className="studio-split-grid">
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
                  <div className="grid-2col-xs" style={{ marginBottom: 10 }}>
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
                  <div className="grid-3col-sm" style={{ marginBottom: 12 }}>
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
                  <div className="grid-2col-xs">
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
                              backgroundColor: "rgba(255, 255, 255, 0.56)",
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

              {/* Optional Checklist: Also Sign Document at Once */}
              <div className="card" style={{ padding: "14px 18px" }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <input
                      type="checkbox"
                      checked={protectAlsoSign}
                      onChange={(e) => {
                        setProtectAlsoSign(e.target.checked);
                        setProtectResult(null);
                      }}
                      style={{ marginTop: 3, width: 16, height: 16, accentColor: "var(--color-accent)" }}
                    />
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.8125rem", color: "var(--color-primary)" }}>
                        <FileCheck size={15} style={{ color: "var(--color-accent)" }} />
                        <span>{t("protect.alsoSignLabel")}</span>
                      </div>
                      <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", marginTop: 2 }}>
                        {t("protect.alsoSignDesc")}
                      </div>
                    </div>
                  </div>
                  {protectAlsoSign && (
                    <span className="badge badge-success" style={{ flexShrink: 0 }}>
                      {t("badge.active")}
                    </span>
                  )}
                </label>

                {protectAlsoSign && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: "1px solid var(--color-border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("sign.selectIdentity")}
                      </label>
                      {identities.length > 0 ? (
                        <select
                          className="select"
                          value={signSelectedIdentityId || identities[0]?.id || ""}
                          onChange={(e) => setSignSelectedIdentityId(e.target.value)}
                        >
                          {identities.map((id) => (
                            <option key={id.id} value={id.id}>
                              {id.name} ({id.publicKeyFingerprint.slice(0, 12)}...)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                            {t("protect.quickCreateLabel")}
                          </div>
                          <div className="form-inline-row">
                            <input
                              type="text"
                              className="input"
                              value={quickProfileName}
                              onChange={(e) => setQuickProfileName(e.target.value)}
                              placeholder={t("keys.namePlaceholder")}
                            />
                            <button
                              type="button"
                              className="btn btn-accent"
                              style={{ flexShrink: 0 }}
                              disabled={!quickProfileName.trim() || creatingId}
                              onClick={handleQuickCreateProfileForProtect}
                            >
                              {creatingId ? t("keys.generating") : t("keys.generateBtn")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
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

                    {!protectFile || protectFile.meta.kind === "pdf" ? (
                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
                          {t("sign.styleLabel")}
                        </label>
                        <div className="segmented-control" style={{ width: "100%", display: "flex", marginBottom: signStyle === "custom" ? 8 : 0 }}>
                          <button
                            type="button"
                            className={`segmented-item ${signStyle === "default" ? "active" : ""}`}
                            style={{ flex: 1 }}
                            onClick={() => setSignStyle("default")}
                          >
                            {t("sign.styleDefault")}
                          </button>
                          <button
                            type="button"
                            className={`segmented-item ${signStyle === "custom" ? "active" : ""}`}
                            style={{ flex: 1 }}
                            onClick={() => setSignStyle("custom")}
                          >
                            {t("sign.styleCustom")}
                          </button>
                        </div>

                        {signStyle === "custom" &&
                          (!signCustomImg ? (
                            <div
                              className="dropzone"
                              style={{ padding: "10px 12px" }}
                              onClick={() => document.getElementById("protect-sign-custom-img-input")?.click()}
                            >
                              <input
                                id="protect-sign-custom-img-input"
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleSignCustomImgSelect(f);
                                  e.target.value = "";
                                }}
                                style={{ display: "none" }}
                              />
                              <div style={{ fontWeight: 600, fontSize: "0.75rem", color: "var(--color-text-main)" }}>
                                {t("sign.customImgDrop")}
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                border: "1px solid var(--color-border)",
                                borderRadius: "var(--radius-md)",
                                padding: "6px 10px",
                                backgroundColor: "var(--color-neutral-bg)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                              }}
                            >
                              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                <img
                                  src={signCustomImg.previewUrl}
                                  alt="Signature preview"
                                  style={{
                                    height: 30,
                                    maxWidth: 84,
                                    objectFit: "contain",
                                    backgroundColor: "rgba(255, 255, 255, 0.6)",
                                    border: "1px solid var(--color-border)",
                                    borderRadius: 4,
                                    padding: 2,
                                  }}
                                />
                                <span style={{ fontSize: "0.75rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {signCustomImg.name}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() => {
                                  URL.revokeObjectURL(signCustomImg.previewUrl);
                                  setSignCustomImg(null);
                                }}
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ))}

                        {/* Optional Signature Placement (Protect + Sign PDF) */}
                        <div
                          style={{
                            marginTop: 10,
                            padding: "8px 10px",
                            borderRadius: "var(--radius-md)",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "rgba(255, 255, 255, 0.55)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-main)" }}>
                              {t("sign.placementLabel")}
                            </span>
                            {protectSignPlacement && (
                              <button
                                type="button"
                                onClick={() => setProtectSignPlacement(null)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  padding: 0,
                                  fontSize: "0.6875rem",
                                  fontWeight: 600,
                                  color: "var(--color-accent)",
                                  cursor: "pointer",
                                  fontFamily: "inherit",
                                }}
                              >
                                {t("sign.placementReset")}
                              </button>
                            )}
                          </div>
                          <div style={{ fontSize: "0.75rem", color: protectSignPlacement ? "var(--color-accent)" : "var(--color-text-muted)", fontWeight: protectSignPlacement ? 600 : 500, marginTop: 2 }}>
                            {protectSignPlacement
                              ? t("sign.placementCustom", {
                                  page: protectSignPlacement.pageNumber,
                                  x: protectSignPlacement.x,
                                  y: protectSignPlacement.y,
                                  w: protectSignPlacement.width,
                                  h: protectSignPlacement.height,
                                })
                              : t("sign.placementDefault")}
                          </div>
                          <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", marginTop: 3, lineHeight: 1.4 }}>
                            {t("sign.placementHint")}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <div>
                          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                            {t("sign.imgMetaLabel")}
                          </label>
                          <input
                            type="text"
                            className="input"
                            value={signImgTextMeta}
                            onChange={(e) => setSignImgTextMeta(e.target.value)}
                            placeholder={t("sign.imgMetaPlaceholder")}
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                            {t("sign.secureTextLabel")}
                          </label>
                          <input
                            type="text"
                            className="input"
                            value={signImgSecureText}
                            onChange={(e) => setSignImgSecureText(e.target.value)}
                            placeholder={t("sign.secureTextPlaceholder")}
                          />
                        </div>
                        <div>
                          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                            {t("sign.securePassLabel")}
                          </label>
                          <input
                            type="password"
                            className="input"
                            value={signImgSecurePass}
                            onChange={(e) => setSignImgSecurePass(e.target.value)}
                            placeholder={t("sign.securePassPlaceholder")}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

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
                className={`btn ${protectAlsoSign ? "btn-accent" : "btn-primary"}`}
                style={{ width: "100%", height: 42, fontSize: "0.875rem" }}
                disabled={!protectFile || protectLoading}
                onClick={handleApplyProtection}
              >
                {protectLoading ? (
                  <>
                    <RefreshCw size={16} className="spin" />
                    <span>{protectAlsoSign ? t("protect.processingAndSigning") : t("protect.processing")}</span>
                  </>
                ) : protectAlsoSign ? (
                  <>
                    <FileCheck size={16} />
                    <span>{t("protect.applyAndSignBtn")}</span>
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
                        {protectResult.signed ? t("protect.successSignedTitle") : t("protect.successTitle")}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 2 }}>
                        {protectResult.signed
                          ? t("protect.successSignedDesc", { signer: protectResult.signerName || "" })
                          : t("protect.successDesc")}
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
                          `${protectResult.signed ? "protected_signed_" : "protected_"}${protectFile?.meta.name || "document"}`,
                          protectResult.mimeType
                        )
                      }
                    >
                      <Download size={15} />{" "}
                      {protectResult.signed ? t("protect.downloadSignedBtn") : t("protect.downloadBtn")}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: "0.75rem" }}
                      onClick={() =>
                        handleCopy(
                          `Digito Protection Receipt\nFile: ${protectFile?.meta.name}\nRedactions: ${redactions.length}\nSigned: ${protectResult.signed ? `Yes (${protectResult.signerName})` : "No"}\nTimestamp: ${protectResult.signedAt || new Date().toISOString()}\nLocal Sandbox: Verified`,
                          "receipt"
                        )
                      }
                    >
                      {copiedKey === "receipt" ? <Check size={14} /> : <Copy size={14} />}
                      {copiedKey === "receipt" ? t("protect.copied") : t("protect.copyDetails")}
                    </button>
                  </div>

                  {protectResult.signed && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: "100%", marginTop: 8 }}
                      onClick={() => {
                        setProtectResult(null);
                        setProtectError(null);
                        setPreviewMode("protected");
                      }}
                    >
                      <RefreshCw size={14} /> {t("sign.resignBtn")}
                    </button>
                  )}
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
                signaturePlacement={protectSignPlacement}
                signaturePlacementEnabled={
                  protectAlsoSign &&
                  protectFile?.meta.kind === "pdf" &&
                  !(protectResult && previewMode === "protected")
                }
                signaturePreviewMeta={{
                  signerName:
                    (identities.find((i) => i.id === signSelectedIdentityId) || identities[0])?.name ||
                    "Signer",
                  reason: signReason,
                  width: signStyle === "custom" ? 275 : 220,
                  height: 68,
                  customImageUrl: signStyle === "custom" ? signCustomImg?.previewUrl : undefined,
                }}
                onSignaturePlacementChange={setProtectSignPlacement}
                height="640px"
              />
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 2: SIGN PDF (PAdES BASELINE)                          */}
        {/* ========================================================= */}
        {activeTab === "sign" && (
          <div className="studio-split-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("sign.title")}
                </h2>

                {!signFile ? (
                  <div
                    className="dropzone"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) processSignFileInput(f);
                    }}
                    onClick={() => document.getElementById("sign-file-input")?.click()}
                  >
                    <input
                      id="sign-file-input"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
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
                        {(signFile.meta.size / 1024).toFixed(1)} KB • {signFile.meta.kind.toUpperCase()}
                        {signFile.meta.pageCount ? ` • ${t("protect.pages", { count: signFile.meta.pageCount })}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => {
                        setSignFile(null);
                        setSignResult(null);
                        setSignPreInspection(null);
                        setSignPlacement(null);
                      }}
                    >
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

                <div style={{ marginBottom: 14 }}>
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

                {/* PDF Signature Appearance OR Image Metadata & Secure-Text Password */}
                {(!signFile || signFile.meta.kind === "pdf") ? (
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
                    {t("sign.styleLabel")}
                  </label>
                  <div className="segmented-control" style={{ width: "100%", display: "flex", marginBottom: signStyle === "custom" ? 10 : 0 }}>
                    <button
                      type="button"
                      className={`segmented-item ${signStyle === "default" ? "active" : ""}`}
                      style={{ flex: 1 }}
                      onClick={() => setSignStyle("default")}
                    >
                      {t("sign.styleDefault")}
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${signStyle === "custom" ? "active" : ""}`}
                      style={{ flex: 1 }}
                      onClick={() => setSignStyle("custom")}
                    >
                      {t("sign.styleCustom")}
                    </button>
                  </div>

                  {signStyle === "custom" && (
                    !signCustomImg ? (
                      <div
                        className="dropzone"
                        style={{ padding: "12px 14px" }}
                        onClick={() => document.getElementById("sign-custom-img-input")?.click()}
                      >
                        <input
                          id="sign-custom-img-input"
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSignCustomImgSelect(f);
                            e.target.value = "";
                          }}
                          style={{ display: "none" }}
                        />
                        <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--color-text-main)" }}>
                          {t("sign.customImgDrop")}
                        </div>
                        <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", marginTop: 2 }}>
                          {t("sign.customImgHint")}
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          border: "1px solid var(--color-border)",
                          borderRadius: "var(--radius-md)",
                          padding: "8px 12px",
                          backgroundColor: "var(--color-neutral-bg)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                          <img
                            src={signCustomImg.previewUrl}
                            alt="Signature preview"
                            style={{
                              height: 36,
                              maxWidth: 96,
                              objectFit: "contain",
                              backgroundColor: "rgba(255, 255, 255, 0.56)",
                              border: "1px solid var(--color-border)",
                              borderRadius: 4,
                              padding: 2,
                            }}
                          />
                          <div style={{ fontSize: "0.75rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {signCustomImg.name}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => {
                            URL.revokeObjectURL(signCustomImg.previewUrl);
                            setSignCustomImg(null);
                          }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    )
                  )}

                  {/* Optional Signature Placement (PDF) */}
                  <div
                    style={{
                      marginTop: 12,
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--color-border)",
                      backgroundColor: "rgba(255, 255, 255, 0.55)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-main)" }}>
                        {t("sign.placementLabel")}
                      </span>
                      {signPlacement && (
                        <button
                          type="button"
                          onClick={() => setSignPlacement(null)}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            fontSize: "0.6875rem",
                            fontWeight: 600,
                            color: "var(--color-accent)",
                            cursor: "pointer",
                            fontFamily: "inherit",
                          }}
                        >
                          {t("sign.placementReset")}
                        </button>
                      )}
                    </div>
                    <div
                      style={{
                        fontSize: "0.75rem",
                        color: signPlacement ? "var(--color-accent)" : "var(--color-text-muted)",
                        fontWeight: signPlacement ? 600 : 500,
                        marginTop: 3,
                      }}
                    >
                      {signPlacement
                        ? t("sign.placementCustom", {
                            page: signPlacement.pageNumber,
                            x: signPlacement.x,
                            y: signPlacement.y,
                            w: signPlacement.width,
                            h: signPlacement.height,
                          })
                        : t("sign.placementDefault")}
                    </div>
                    <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)", marginTop: 3, lineHeight: 1.4 }}>
                      {t("sign.placementHint")}
                    </div>
                  </div>
                </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("sign.imgMetaLabel")}
                      </label>
                      <input
                        type="text"
                        className="input"
                        value={signImgTextMeta}
                        onChange={(e) => setSignImgTextMeta(e.target.value)}
                        placeholder={t("sign.imgMetaPlaceholder")}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("sign.secureTextLabel")}
                      </label>
                      <input
                        type="text"
                        className="input"
                        value={signImgSecureText}
                        onChange={(e) => setSignImgSecureText(e.target.value)}
                        placeholder={t("sign.secureTextPlaceholder")}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                        {t("sign.securePassLabel")}
                      </label>
                      <input
                        type="password"
                        className="input"
                        value={signImgSecurePass}
                        onChange={(e) => setSignImgSecurePass(e.target.value)}
                        placeholder={t("sign.securePassPlaceholder")}
                      />
                    </div>
                  </div>
                )}

                {signError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{signError}</div>}

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: "100%", height: 40 }}
                  disabled={!signFile || identities.length === 0 || signLoading}
                  onClick={handleExecuteSigning}
                >
                  {signLoading
                    ? t("sign.signing")
                    : signFile && signFile.meta.kind !== "pdf"
                    ? t("sign.signImgBtn")
                    : t("sign.signBtn")}
                </button>
              </div>

              {/* Signing Result */}
              {signResult && (
                <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                    <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                      {signFile && signFile.meta.kind !== "pdf" ? t("sign.imgSuccessTitle") : t("sign.successTitle")}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                    {t("sign.signedAt", { time: signResult.signedAt })}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-accent"
                      style={{ width: "100%" }}
                      onClick={() =>
                        downloadFile(
                          signResult.bytes,
                          `signed_${signFile?.meta.name || "document.pdf"}`,
                          signFile && signFile.meta.kind !== "pdf"
                            ? `image/${signFile.meta.kind}`
                            : "application/pdf"
                        )
                      }
                    >
                      <Download size={15} />{" "}
                      {signFile && signFile.meta.kind !== "pdf" ? t("sign.downloadImgBtn") : t("sign.downloadBtn")}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ width: "100%" }}
                      onClick={() => {
                        setSignResult(null);
                        setSignError(null);
                      }}
                    >
                      <RefreshCw size={14} /> {t("sign.resignBtn")}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Preview of PDF or Image to Sign */}
            <DocumentViewer
              bytes={signResult ? signResult.bytes : signFile ? signFile.bytes : null}
              mimeType={
                signFile
                  ? signFile.meta.kind === "pdf"
                    ? "application/pdf"
                    : `image/${signFile.meta.kind}`
                  : "application/pdf"
              }
              filename={signFile?.meta.name}
              showProtectedOverlay={false}
              signaturePlacement={signPlacement}
              signaturePlacementEnabled={signFile?.meta.kind === "pdf" && !signResult}
              signaturePreviewMeta={{
                signerName:
                  (identities.find((i) => i.id === signSelectedIdentityId) || identities[0])?.name ||
                  "Signer",
                reason: signReason,
                width: signStyle === "custom" ? 275 : 220,
                height: 68,
                customImageUrl: signStyle === "custom" ? signCustomImg?.previewUrl : undefined,
              }}
              onSignaturePlacementChange={setSignPlacement}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 3: VERIFY SIGNATURES & TAMPER ANALYSIS               */}
        {/* ========================================================= */}
        {activeTab === "verify" && (
          <div className="studio-split-grid">
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div className="card">
                <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                  {t("verify.title")}
                </h2>

                {!verifyFile ? (
                  <div
                    className="dropzone"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) processVerifyFileInput(f);
                    }}
                    onClick={() => document.getElementById("verify-file-input")?.click()}
                  >
                    <input
                      id="verify-file-input"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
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
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => {
                        setVerifyFile(null);
                        setTamperResult(null);
                        setImgVerifyResult(null);
                        setVerifyImgPass("");
                        setVerifyImgPassResult(null);
                      }}
                    >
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

              {/* Image Verification Breakdown */}
              {imgVerifyResult && (
                <div className="card">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-primary)" }}>
                      {t("verify.imgAuditTitle")}
                    </span>
                    <span
                      className={`badge ${
                        imgVerifyResult.isFromDigito && imgVerifyResult.imageIntegrity === "valid"
                          ? "badge-success"
                          : "badge-danger"
                      }`}
                    >
                      {imgVerifyResult.isFromDigito && imgVerifyResult.imageIntegrity === "valid"
                        ? t("verify.imgFromDigitoYes")
                        : imgVerifyResult.imageIntegrity.toUpperCase()}
                    </span>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.8125rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>{t("verify.imgFromDigito")}</span>
                      <strong style={{ color: imgVerifyResult.isFromDigito ? "#16a34a" : "#dc2626" }}>
                        {imgVerifyResult.isFromDigito ? t("verify.imgFromDigitoYes") : t("verify.imgFromDigitoNo")}
                      </strong>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "var(--color-text-muted)" }}>{t("verify.imgIntegrityLabel")}</span>
                      <strong style={{ color: imgVerifyResult.imageIntegrity === "valid" ? "#16a34a" : "#dc2626" }}>
                        {imgVerifyResult.imageIntegrity === "valid"
                          ? t("verify.imgIntegrityValid")
                          : imgVerifyResult.imageIntegrity === "tampered"
                          ? t("verify.imgIntegrityTampered")
                          : t("verify.imgIntegrityUnsigned")}
                      </strong>
                    </div>

                    {imgVerifyResult.signerName && (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--color-text-muted)" }}>{t("verify.imgSignerLabel")}</span>
                        <strong>{imgVerifyResult.signerName}</strong>
                      </div>
                    )}

                    {imgVerifyResult.signedAt && (
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "var(--color-text-muted)" }}>{t("verify.imgSignedAtLabel")}</span>
                        <strong>{imgVerifyResult.signedAt.slice(0, 19).replace("T", " ")} UTC</strong>
                      </div>
                    )}

                    {imgVerifyResult.reason && (
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <span style={{ color: "var(--color-text-muted)" }}>{t("verify.imgReasonLabel")}</span>
                        <strong style={{ textAlign: "right" }}>{imgVerifyResult.reason}</strong>
                      </div>
                    )}

                    {imgVerifyResult.textMetadata && (
                      <div
                        style={{
                          marginTop: 4,
                          padding: "8px 10px",
                          backgroundColor: "var(--color-neutral-bg)",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.75rem",
                        }}
                      >
                        <div style={{ fontWeight: 700, color: "var(--color-primary)", marginBottom: 2 }}>
                          {t("verify.imgTextMetaLabel")}
                        </div>
                        <div style={{ color: "var(--color-text-main)" }}>{imgVerifyResult.textMetadata}</div>
                      </div>
                    )}

                    {imgVerifyResult.certificateFingerprint && (
                      <div style={{ fontSize: "0.6875rem", fontFamily: "monospace", color: "var(--color-text-subtle)", wordBreak: "break-all" }}>
                        <strong>{t("verify.imgCertLabel")}</strong> {imgVerifyResult.certificateFingerprint}
                      </div>
                    )}
                  </div>

                  {/* Verify Certificate with Secure-Text Password */}
                  {imgVerifyResult.hasSecurePassword && (
                    <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--color-border)" }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-primary)", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                        <Lock size={13} style={{ color: "var(--color-accent)" }} />
                        {t("verify.imgPassTitle")}
                      </div>

                      {!verifyImgPassResult?.verified && (
                        <div className="form-inline-row" style={{ marginBottom: 8 }}>
                          <input
                            type="password"
                            autoComplete="off"
                            className="input"
                            value={verifyImgPass}
                            onChange={(e) => setVerifyImgPass(e.target.value)}
                            placeholder={t("verify.imgPassPlaceholder")}
                          />
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ whiteSpace: "nowrap" }}
                            disabled={!verifyImgPass || verifyImgPassLoading}
                            onClick={handleVerifyImagePassword}
                          >
                            {verifyImgPassLoading ? t("verify.imgPassVerifying") : t("verify.imgPassBtn")}
                          </button>
                        </div>
                      )}

                      {verifyImgPassResult && (
                        verifyImgPassResult.verified ? (
                          <div className="alert alert-success">
                            <CheckCircle size={15} />
                            <strong>{t("verify.imgPassSuccess")}</strong>
                          </div>
                        ) : (
                          <div className="alert alert-danger">
                            <XCircle size={15} />
                            <span>{verifyImgPassResult.error}</span>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {imgVerifyResult.warnings.length > 0 && (
                    <div style={{ marginTop: 10, borderTop: "1px solid var(--color-border)", paddingTop: 8 }}>
                      {imgVerifyResult.warnings.map((w, idx) => (
                        <div key={idx} style={{ fontSize: "0.75rem", color: "var(--color-danger-text)" }}>
                          • {w}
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
              mimeType={
                verifyFile
                  ? verifyFile.kind === "pdf"
                    ? "application/pdf"
                    : `image/${verifyFile.kind}`
                  : "application/pdf"
              }
              filename={verifyFile?.name}
              showProtectedOverlay={false}
              height="600px"
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: PDF TOOLS (COMPRESS, MERGE, SPLIT, ROTATE, IMG2PDF)  */}
        {/* ========================================================= */}
        {activeTab === "pdftools" && <PdfToolsPanel initialSubTab={pdfToolSubTab} />}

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
          <div className="grid-2col">
            {/* Identity List & Generation */}
            <div className="card">
              <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                {t("keys.title")}
              </h2>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                {identities.map((id) => {
                  const isExportable = Boolean(id.privateKey?.extractable);
                  return (
                    <div
                      key={id.id}
                      style={{
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        padding: "10px 12px",
                        backgroundColor: "rgba(255, 255, 255, 0.56)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <strong>{id.name}</strong>
                        <span className={`badge ${isExportable ? "badge-success" : "badge-neutral"}`}>
                          {isExportable ? t("badge.backupReady") : t("badge.nonExtractable")}
                        </span>
                      </div>
                      <div style={{ fontSize: "0.6875rem", fontFamily: "monospace", color: "var(--color-text-muted)", marginTop: 4, wordBreak: "break-all" }}>
                        SHA-256: {id.publicKeyFingerprint}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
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
                  );
                })}
              </div>

              {/* Generate New Key Form */}
              <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
                <div style={{ fontWeight: 600, fontSize: "0.8125rem", marginBottom: 8 }}>
                  {t("keys.generateTitle")}
                </div>
                <div className="form-inline-row" style={{ marginBottom: 10 }}>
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
                    style={{ flexShrink: 0 }}
                    disabled={!newIdentityName.trim() || creatingId}
                    onClick={handleCreateIdentity}
                  >
                    {creatingId ? t("keys.generating") : t("keys.generateBtn")}
                  </button>
                </div>
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    cursor: "pointer",
                    fontSize: "0.75rem",
                    color: "var(--color-text-main)",
                    userSelect: "none",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={allowBackupKey}
                    onChange={(e) => setAllowBackupKey(e.target.checked)}
                    style={{ marginTop: 2, accentColor: "var(--color-accent)" }}
                  />
                  <span>
                    <strong style={{ fontWeight: 600 }}>{t("keys.allowBackupLabel")}</strong>
                    <span style={{ display: "block", fontSize: "0.6875rem", color: "var(--color-text-subtle)", marginTop: 2 }}>
                      {t("keys.allowBackupHint")}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* Portable Backup & Indonesian PSrE Directory */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {/* Portable Backup & Restore */}
              <div className="card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                  <h3 style={{ fontSize: "0.875rem", fontWeight: 700, margin: 0 }}>
                    {t("keys.backupTitle")}
                  </h3>
                  <div className="segmented-control">
                    <button
                      type="button"
                      className={`segmented-item ${backupMode === "export" ? "active" : ""}`}
                      onClick={() => {
                        setBackupMode("export");
                        setBackupMsg(null);
                      }}
                    >
                      {t("keys.backupModeExport")}
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${backupMode === "restore" ? "active" : ""}`}
                      onClick={() => {
                        setBackupMode("restore");
                        setBackupMsg(null);
                      }}
                    >
                      {t("keys.backupModeRestore")}
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                  {t("keys.backupDesc")}
                </div>

                {backupMode === "export" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <select
                      className="select"
                      value={backupIdentityId}
                      onChange={(e) => {
                        setBackupIdentityId(e.target.value);
                        setBackupMsg(null);
                      }}
                    >
                      <option value="">{t("keys.backupSelectPlaceholder")}</option>
                      {identities.map((id) => (
                        <option key={id.id} value={id.id}>
                          {id.name} ({id.privateKey?.extractable ? t("badge.backupReady") : t("badge.nonExtractable")})
                        </option>
                      ))}
                    </select>

                    {isSelectedBackupLocked && selectedBackupIdentity ? (
                      <div className="alert alert-warning" style={{ flexDirection: "column", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>{t("keys.backupDeviceLockedNote")}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-accent"
                          style={{ width: "100%", height: 34, fontSize: "0.75rem" }}
                          disabled={backupLoading}
                          onClick={() => handleUpgradeToBackupReady(selectedBackupIdentity.name)}
                        >
                          <Plus size={14} />
                          {t("keys.createBackupReadyBtn", { name: selectedBackupIdentity.name })}
                        </button>
                      </div>
                    ) : (
                      <>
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
                          className="btn btn-accent"
                          disabled={!backupIdentityId || backupPass.length < 8 || backupLoading}
                          onClick={handleExportBackup}
                        >
                          <Download size={14} />
                          {backupLoading ? t("keys.exporting") : t("keys.exportBtn")}
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {!restoreFile ? (
                      <div
                        className="dropzone"
                        style={{ padding: "16px 12px" }}
                        onClick={() => document.getElementById("restore-skey-input")?.click()}
                      >
                        <input
                          id="restore-skey-input"
                          type="file"
                          accept=".skey"
                          style={{ display: "none" }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              const ab = await f.arrayBuffer();
                              setRestoreFile({ bytes: new Uint8Array(ab), name: f.name });
                              setBackupMsg(null);
                            }
                          }}
                        />
                        <UploadCloud size={26} style={{ color: "var(--color-accent)", margin: "0 auto 6px" }} />
                        <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{t("keys.restoreDrop")}</div>
                      </div>
                    ) : (
                      <div
                        style={{
                          border: "1px solid var(--color-border)",
                          borderRadius: "var(--radius-md)",
                          padding: "8px 12px",
                          backgroundColor: "rgba(255, 255, 255, 0.56)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span style={{ fontWeight: 600, fontSize: "0.75rem" }}>{restoreFile.name}</span>
                        <button type="button" className="btn-icon" onClick={() => setRestoreFile(null)}>
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    <input
                      type="password"
                      className="input"
                      value={restorePass}
                      onChange={(e) => setRestorePass(e.target.value)}
                      placeholder={t("keys.restorePassPlaceholder")}
                    />

                    {backupMsg && (
                      <div className={`alert ${backupMsg.isError ? "alert-danger" : "alert-success"}`}>
                        {backupMsg.text}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-accent"
                      disabled={!restoreFile || !restorePass || backupLoading}
                      onClick={handleRestoreBackup}
                    >
                      {backupLoading ? t("keys.restoring") : t("keys.restoreBtn")}
                    </button>
                  </div>
                )}
              </div>

              {/* Indonesian PSrE Directory */}
              <div className="card">
                <h3 style={{ fontSize: "0.875rem", fontWeight: 700, margin: "0 0 8px 0" }}>
                  {t("keys.psreTitle")}
                </h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {INDONESIAN_PSRE_PROVIDERS.slice(0, 4).map((p) => (
                    <div
                      key={p.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "8px 10px",
                        backgroundColor: "var(--color-neutral-bg)",
                        borderRadius: "var(--radius-md)",
                        fontSize: "0.75rem",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                        <PsreLogo providerId={p.id} size={34} />
                        <div style={{ minWidth: 0 }}>
                          <strong>{p.name}</strong>
                          <div style={{ fontSize: "0.6875rem", color: "var(--color-text-subtle)" }}>{p.description}</div>
                        </div>
                      </div>
                      <span className="badge badge-success" style={{ flexShrink: 0 }}>{t("badge.accreditedPsre")}</span>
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

            <div className="grid-2col-sm">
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

      <footer
        style={{
          marginTop: "auto",
          padding: "14px var(--space-4)",
          textAlign: "center",
          fontSize: "0.75rem",
          color: "var(--color-text-subtle)",
          borderTop: "1px solid var(--glass-border)",
          background: "rgba(255, 255, 255, 0.36)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
        }}
      >
        <MattoworksBadge
          logoHeight={14}
          showAppPrefix
          fontSize="0.75rem"
          onFeedbackClick={() => setFeedbackOpen(true)}
        />
      </footer>

      <HowToModal open={howToOpen} onClose={() => setHowToOpen(false)} />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
};
