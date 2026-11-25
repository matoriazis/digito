import React, { useState, useEffect } from "react";
import {
  Minimize2,
  Layers,
  Scissors,
  RotateCw,
  Image as ImageIcon,
  Download,
  CheckCircle,
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
  ArrowLeftRight,
  FileText,
  FileSpreadsheet,
  Presentation,
  Files,
  Shield,
  Mail,
} from "lucide-react";
import { validateDocument, DocumentMetadata } from "../../core/validation/document-validator";
import {
  compressPdfDocument,
  mergePdfDocuments,
  splitPdfDocument,
  rotatePdfPages,
  imagesToPdf,
  CompressionLevel,
  CompressPdfResult,
  MergePdfResult,
  SplitPdfResult,
  RotatePdfResult,
  ImagesToPdfResult,
} from "../../features/pdf-tools/pdf-tools-engine";
import { downloadFile } from "../../shared/utils/download";
import { DocumentViewer } from "../../shared/components/DocumentViewer";
import { useI18n } from "../../shared/i18n/useI18n";

export type PdfToolSubTab = "compress" | "merge" | "split" | "rotate" | "img2pdf" | "converter";

interface PdfToolsPanelProps {
  initialSubTab?: PdfToolSubTab;
}

export const PdfToolsPanel: React.FC<PdfToolsPanelProps> = ({ initialSubTab = "compress" }) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<PdfToolSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // ==========================================
  // 1. COMPRESS PDF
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
      if (meta.kind !== "pdf") throw new Error("Please select a PDF file.");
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
  // 2. MERGE PDF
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
        if (meta.kind !== "pdf") throw new Error(`"${file.name}" is not a valid PDF file.`);
        added.push({ id: crypto.randomUUID(), bytes, meta });
      } catch (err) {
        setMergeError(err instanceof Error ? err.message : String(err));
      }
    }
    if (added.length > 0) setMergeFiles((prev) => [...prev, ...added]);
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

  // ==========================================
  // 3. SPLIT / EXTRACT PDF
  // ==========================================
  const [splitFile, setSplitFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [splitRange, setSplitRange] = useState("1");
  const [splitLoading, setSplitLoading] = useState(false);
  const [splitResult, setSplitResult] = useState<SplitPdfResult | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);

  const processSplitFileInput = async (file: File) => {
    setSplitLoading(true);
    setSplitError(null);
    setSplitResult(null);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (meta.kind !== "pdf") throw new Error("Please select a PDF file.");
      setSplitFile({ bytes, meta });
      setSplitRange(meta.pageCount && meta.pageCount > 1 ? `1-${Math.min(2, meta.pageCount)}` : "1");
    } catch (err) {
      setSplitError(err instanceof Error ? err.message : String(err));
      setSplitFile(null);
    } finally {
      setSplitLoading(false);
    }
  };

  const handleRunSplit = async () => {
    if (!splitFile) return;
    setSplitLoading(true);
    setSplitError(null);
    try {
      const res = await splitPdfDocument(splitFile.bytes, splitRange, true);
      setSplitResult(res);
    } catch (err) {
      setSplitError(err instanceof Error ? err.message : String(err));
    } finally {
      setSplitLoading(false);
    }
  };

  // ==========================================
  // 4. ROTATE PDF
  // ==========================================
  const [rotateFile, setRotateFile] = useState<{ bytes: Uint8Array; meta: DocumentMetadata } | null>(null);
  const [rotateAngle, setRotateAngle] = useState<90 | 180 | 270>(90);
  const [rotateRange, setRotateRange] = useState("");
  const [rotateLoading, setRotateLoading] = useState(false);
  const [rotateResult, setRotateResult] = useState<RotatePdfResult | null>(null);
  const [rotateError, setRotateError] = useState<string | null>(null);

  const processRotateFileInput = async (file: File) => {
    setRotateLoading(true);
    setRotateError(null);
    setRotateResult(null);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const meta = await validateDocument(bytes, file.name);
      if (meta.kind !== "pdf") throw new Error("Please select a PDF file.");
      setRotateFile({ bytes, meta });
    } catch (err) {
      setRotateError(err instanceof Error ? err.message : String(err));
      setRotateFile(null);
    } finally {
      setRotateLoading(false);
    }
  };

  const handleRunRotate = async () => {
    if (!rotateFile) return;
    setRotateLoading(true);
    setRotateError(null);
    try {
      const res = await rotatePdfPages(rotateFile.bytes, rotateAngle, rotateRange, true);
      setRotateResult(res);
    } catch (err) {
      setRotateError(err instanceof Error ? err.message : String(err));
    } finally {
      setRotateLoading(false);
    }
  };

  // ==========================================
  // 5. IMAGES TO PDF
  // ==========================================
  const [imgFiles, setImgFiles] = useState<Array<{ id: string; bytes: Uint8Array; meta: DocumentMetadata }>>([]);
  const [imgPageSize, setImgPageSize] = useState<"a4" | "fit">("a4");
  const [imgLoading, setImgLoading] = useState(false);
  const [imgResult, setImgResult] = useState<ImagesToPdfResult | null>(null);
  const [imgError, setImgError] = useState<string | null>(null);

  const handleAddImages = async (fileList: FileList | File[]) => {
    setImgError(null);
    setImgResult(null);
    const added: Array<{ id: string; bytes: Uint8Array; meta: DocumentMetadata }> = [];
    for (const file of Array.from(fileList)) {
      try {
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const meta = await validateDocument(bytes, file.name);
        if (!["png", "jpeg", "webp"].includes(meta.kind)) {
          throw new Error(`"${file.name}" is not a supported image (JPG, PNG, WebP).`);
        }
        added.push({ id: crypto.randomUUID(), bytes, meta });
      } catch (err) {
        setImgError(err instanceof Error ? err.message : String(err));
      }
    }
    if (added.length > 0) setImgFiles((prev) => [...prev, ...added]);
  };

  const moveImgFile = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= imgFiles.length) return;
    const copy = [...imgFiles];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setImgFiles(copy);
    setImgResult(null);
  };

  const handleRunImgToPdf = async () => {
    if (imgFiles.length === 0) return;
    setImgLoading(true);
    setImgError(null);
    try {
      const res = await imagesToPdf(
        imgFiles.map((f) => ({
          name: f.meta.name,
          bytes: f.bytes,
          kind: f.meta.kind as "png" | "jpeg" | "webp",
        })),
        imgPageSize,
        true
      );
      setImgResult(res);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : String(err));
    } finally {
      setImgLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      {/* Sub-navigation bar inside PDF Tools */}
      <div
        className="glass-panel sub-nav-bar"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          flexWrap: "wrap",
          padding: 5,
          borderRadius: 16,
        }}
      >
        {(
          [
            { id: "compress", icon: <Minimize2 size={15} />, label: t("nav.compress") },
            { id: "merge", icon: <Layers size={15} />, label: t("nav.merge") },
            { id: "split", icon: <Scissors size={15} />, label: t("split.tab") },
            { id: "rotate", icon: <RotateCw size={15} />, label: t("rotate.tab") },
            { id: "img2pdf", icon: <ImageIcon size={15} />, label: t("img2pdf.tab") },
            { id: "converter", icon: <ArrowLeftRight size={15} />, label: t("converter.tab") },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${subTab === item.id ? "active" : ""}`}
            style={{
              padding: "7px 14px",
              fontSize: "0.75rem",
              borderRadius: 11,
            }}
            onClick={() => setSubTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.id === "converter" && (
              <span
                style={{
                  fontSize: "0.5625rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  padding: "2px 6px",
                  borderRadius: 999,
                  background: subTab === "converter" ? "rgba(255,255,255,0.28)" : "rgba(0,113,227,0.12)",
                  color: subTab === "converter" ? "#fff" : "var(--color-accent)",
                }}
              >
                {t("converter.soonBadge")}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 1. COMPRESS PDF */}
      {subTab === "compress" && (
        <div className="studio-split-grid">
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
                      backgroundColor: compressLevel === opt.id ? "#eff6ff" : "rgba(255, 255, 255, 0.56)",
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
                      <div style={{ fontWeight: 600, fontSize: "0.8125rem", color: "var(--color-text-main)" }}>{opt.label}</div>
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
                      `compressed_${compressFile?.meta.name || "document.pdf"}`,
                      "application/pdf"
                    )
                  }
                >
                  <Download size={15} /> {t("compress.downloadBtn")}
                </button>
              </div>
            )}
          </div>

          <DocumentViewer
            bytes={compressResult ? compressResult.outputBytes : compressFile ? compressFile.bytes : null}
            mimeType="application/pdf"
            filename={compressFile?.meta.name}
            showProtectedOverlay={false}
            height="580px"
          />
        </div>
      )}

      {/* 2. MERGE PDF */}
      {subTab === "merge" && (
        <div className="studio-split-grid">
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
                        backgroundColor: !mergeResult && mergePreviewIdx === idx ? "#eff6ff" : "rgba(255, 255, 255, 0.56)",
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
                        <button type="button" className="btn-icon" disabled={idx === 0} onClick={() => moveMergeFile(idx, -1)} title={t("merge.moveUp")}>
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" className="btn-icon" disabled={idx === mergeFiles.length - 1} onClick={() => moveMergeFile(idx, 1)} title={t("merge.moveDown")}>
                          <ArrowDown size={13} />
                        </button>
                        <button type="button" className="btn-icon" style={{ color: "#dc2626" }} onClick={() => removeMergeFile(f.id)} title={t("merge.remove")}>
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
                <input type="checkbox" checked={mergeStripMeta} onChange={(e) => setMergeStripMeta(e.target.checked)} />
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

          <DocumentViewer
            bytes={mergeResult ? mergeResult.outputBytes : mergeFiles[mergePreviewIdx]?.bytes ?? mergeFiles[0]?.bytes ?? null}
            mimeType="application/pdf"
            filename={mergeResult ? "merged_document.pdf" : mergeFiles[mergePreviewIdx]?.meta.name ?? mergeFiles[0]?.meta.name}
            showProtectedOverlay={false}
            height="580px"
          />
        </div>
      )}

      {/* 3. SPLIT / EXTRACT PDF */}
      {subTab === "split" && (
        <div className="studio-split-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <div className="card">
              <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                {t("split.title")}
              </h2>

              {!splitFile ? (
                <div
                  className="dropzone"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) processSplitFileInput(f);
                  }}
                  onClick={() => document.getElementById("split-file-input")?.click()}
                >
                  <input
                    id="split-file-input"
                    type="file"
                    accept=".pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processSplitFileInput(f);
                    }}
                    style={{ display: "none" }}
                  />
                  <Scissors size={30} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("split.dropTitle")}</div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                    {t("split.dropSub")}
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
                    <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{splitFile.meta.name}</div>
                    <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                      {(splitFile.meta.size / 1024).toFixed(1)} KB • {t("protect.pages", { count: splitFile.meta.pageCount || 1 })}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => {
                      setSplitFile(null);
                      setSplitResult(null);
                      setSplitError(null);
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                  {t("split.rangeLabel")}
                </label>
                <input
                  type="text"
                  className="input"
                  value={splitRange}
                  onChange={(e) => {
                    setSplitRange(e.target.value);
                    setSplitResult(null);
                  }}
                  placeholder={t("split.rangePlaceholder")}
                />
              </div>

              {splitError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{splitError}</div>}

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 40 }}
                disabled={!splitFile || !splitRange.trim() || splitLoading}
                onClick={handleRunSplit}
              >
                {splitLoading ? t("split.processing") : t("split.applyBtn")}
              </button>
            </div>

            {splitResult && (
              <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                  <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                    {t("split.successTitle")}
                  </span>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                  {t("split.successDesc", {
                    count: splitResult.totalPages,
                    pages: splitResult.extractedPages.join(", "),
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ width: "100%" }}
                  onClick={() =>
                    downloadFile(
                      splitResult.outputBytes,
                      `extracted_${splitFile?.meta.name || "document.pdf"}`,
                      "application/pdf"
                    )
                  }
                >
                  <Download size={15} /> {t("split.downloadBtn")}
                </button>
              </div>
            )}
          </div>

          <DocumentViewer
            bytes={splitResult ? splitResult.outputBytes : splitFile ? splitFile.bytes : null}
            mimeType="application/pdf"
            filename={splitFile?.meta.name}
            showProtectedOverlay={false}
            height="580px"
          />
        </div>
      )}

      {/* 4. ROTATE PDF */}
      {subTab === "rotate" && (
        <div className="studio-split-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <div className="card">
              <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                {t("rotate.title")}
              </h2>

              {!rotateFile ? (
                <div
                  className="dropzone"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) processRotateFileInput(f);
                  }}
                  onClick={() => document.getElementById("rotate-file-input")?.click()}
                >
                  <input
                    id="rotate-file-input"
                    type="file"
                    accept=".pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processRotateFileInput(f);
                    }}
                    style={{ display: "none" }}
                  />
                  <RotateCw size={30} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                  <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("rotate.dropTitle")}</div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                    {t("rotate.dropSub")}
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
                    <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>{rotateFile.meta.name}</div>
                    <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                      {(rotateFile.meta.size / 1024).toFixed(1)} KB • {t("protect.pages", { count: rotateFile.meta.pageCount || 1 })}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => {
                      setRotateFile(null);
                      setRotateResult(null);
                      setRotateError(null);
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
            </div>

            <div className="card">
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
                  {t("rotate.angleLabel")}
                </label>
                <div className="segmented-control" style={{ width: "100%", display: "flex" }}>
                  {(
                    [
                      { deg: 90, label: t("rotate.angle90") },
                      { deg: 180, label: t("rotate.angle180") },
                      { deg: 270, label: t("rotate.angle270") },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.deg}
                      type="button"
                      className={`segmented-item ${rotateAngle === item.deg ? "active" : ""}`}
                      style={{ flex: 1 }}
                      onClick={() => {
                        setRotateAngle(item.deg);
                        setRotateResult(null);
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
                  {t("rotate.pagesLabel")}
                </label>
                <input
                  type="text"
                  className="input"
                  value={rotateRange}
                  onChange={(e) => {
                    setRotateRange(e.target.value);
                    setRotateResult(null);
                  }}
                  placeholder={t("rotate.pagesPlaceholder")}
                />
              </div>

              {rotateError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{rotateError}</div>}

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 40 }}
                disabled={!rotateFile || rotateLoading}
                onClick={handleRunRotate}
              >
                {rotateLoading ? t("rotate.processing") : t("rotate.applyBtn")}
              </button>
            </div>

            {rotateResult && (
              <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                  <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                    {t("rotate.successTitle")}
                  </span>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                  {t("rotate.successDesc", { count: rotateResult.rotatedCount })}
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ width: "100%" }}
                  onClick={() =>
                    downloadFile(
                      rotateResult.outputBytes,
                      `rotated_${rotateFile?.meta.name || "document.pdf"}`,
                      "application/pdf"
                    )
                  }
                >
                  <Download size={15} /> {t("rotate.downloadBtn")}
                </button>
              </div>
            )}
          </div>

          <DocumentViewer
            bytes={rotateResult ? rotateResult.outputBytes : rotateFile ? rotateFile.bytes : null}
            mimeType="application/pdf"
            filename={rotateFile?.meta.name}
            showProtectedOverlay={false}
            height="580px"
          />
        </div>
      )}

      {/* 5. IMAGES TO PDF */}
      {subTab === "img2pdf" && (
        <div className="studio-split-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <div className="card">
              <h2 style={{ fontSize: "0.9375rem", fontWeight: 700, margin: "0 0 12px 0", color: "var(--color-primary)" }}>
                {t("img2pdf.title")}
              </h2>

              <div
                className="dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) handleAddImages(e.dataTransfer.files);
                }}
                onClick={() => document.getElementById("img2pdf-file-input")?.click()}
              >
                <input
                  id="img2pdf-file-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  multiple
                  onChange={(e) => {
                    if (e.target.files?.length) handleAddImages(e.target.files);
                    e.target.value = "";
                  }}
                  style={{ display: "none" }}
                />
                <ImageIcon size={30} style={{ color: "var(--color-accent)", margin: "0 auto 8px" }} />
                <div style={{ fontWeight: 600, fontSize: "0.875rem" }}>{t("img2pdf.dropTitle")}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: 4 }}>
                  {t("img2pdf.dropSub")}
                </div>
              </div>
            </div>

            <div className="card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-primary)" }}>
                  {t("img2pdf.listTitle", { count: imgFiles.length })}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 26, fontSize: "0.75rem", padding: "0 8px" }}
                  onClick={() => document.getElementById("img2pdf-file-input")?.click()}
                >
                  {t("img2pdf.addMore")}
                </button>
              </div>

              {imgFiles.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14, maxHeight: 220, overflowY: "auto" }}>
                  {imgFiles.map((f, idx) => (
                    <div
                      key={f.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 10px",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--color-border)",
                        backgroundColor: "rgba(255, 255, 255, 0.56)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <span style={{ fontWeight: 700, fontSize: "0.75rem", color: "var(--color-primary)" }}>{idx + 1}.</span>
                        <span style={{ fontSize: "0.75rem", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {f.meta.name}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
                        <button type="button" className="btn-icon" disabled={idx === 0} onClick={() => moveImgFile(idx, -1)}>
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" className="btn-icon" disabled={idx === imgFiles.length - 1} onClick={() => moveImgFile(idx, 1)}>
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: "#dc2626" }}
                          onClick={() => {
                            setImgFiles((prev) => prev.filter((item) => item.id !== f.id));
                            setImgResult(null);
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)", fontStyle: "italic", marginBottom: 14 }}>
                  {t("img2pdf.emptyHint")}
                </div>
              )}

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
                  {t("img2pdf.pageSizeLabel")}
                </label>
                <div className="segmented-control" style={{ width: "100%", display: "flex" }}>
                  <button
                    type="button"
                    className={`segmented-item ${imgPageSize === "a4" ? "active" : ""}`}
                    style={{ flex: 1 }}
                    onClick={() => setImgPageSize("a4")}
                  >
                    {t("img2pdf.sizeA4")}
                  </button>
                  <button
                    type="button"
                    className={`segmented-item ${imgPageSize === "fit" ? "active" : ""}`}
                    style={{ flex: 1 }}
                    onClick={() => setImgPageSize("fit")}
                  >
                    {t("img2pdf.sizeFit")}
                  </button>
                </div>
              </div>

              {imgError && <div className="alert alert-danger" style={{ marginBottom: 12 }}>{imgError}</div>}

              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%", height: 40 }}
                disabled={imgFiles.length === 0 || imgLoading}
                onClick={handleRunImgToPdf}
              >
                {imgLoading ? t("img2pdf.processing") : t("img2pdf.applyBtn", { count: imgFiles.length })}
              </button>
            </div>

            {imgResult && (
              <div className="card" style={{ border: "1px solid var(--color-success-border)", backgroundColor: "var(--color-success-bg)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <CheckCircle size={18} style={{ color: "var(--color-success-text)" }} />
                  <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-success-text)" }}>
                    {t("img2pdf.successTitle")}
                  </span>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
                  {t("img2pdf.successDesc", {
                    count: imgResult.pageCount,
                    size: (imgResult.outputBytes.byteLength / 1024).toFixed(1),
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ width: "100%" }}
                  onClick={() => downloadFile(imgResult.outputBytes, "images_combined.pdf", "application/pdf")}
                >
                  <Download size={15} /> {t("img2pdf.downloadBtn")}
                </button>
              </div>
            )}
          </div>

          <DocumentViewer
            bytes={imgResult ? imgResult.outputBytes : imgFiles[0]?.bytes ?? null}
            mimeType={imgResult ? "application/pdf" : imgFiles[0] ? `image/${imgFiles[0].meta.kind}` : "application/pdf"}
            filename={imgResult ? "images_combined.pdf" : imgFiles[0]?.meta.name}
            showProtectedOverlay={false}
            height="580px"
          />
        </div>
      )}
      {/* 6. CONVERTER (UPCOMING RELEASE) */}
      {subTab === "converter" && (
        <div className="card" style={{ padding: "clamp(16px, 3vw, 28px)" }}>
          <span className="badge badge-neutral" style={{ color: "var(--color-accent)", marginBottom: 10 }}>
            {t("converter.upcomingPill")}
          </span>
          <h2 style={{ fontSize: "1.0625rem", fontWeight: 700, margin: "0 0 6px 0", color: "var(--color-primary)", display: "flex", alignItems: "center", gap: 8 }}>
            <ArrowLeftRight size={18} style={{ color: "var(--color-accent)", flexShrink: 0 }} />
            {t("converter.title")}
          </h2>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", lineHeight: 1.6, margin: "0 0 16px 0", maxWidth: 720 }}>
            {t("converter.desc")}
          </p>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 16 }}>
            {(
              [
                { icon: <FileText size={18} />, title: t("converter.wordTitle"), desc: t("converter.wordDesc"), color: "#2b579a" },
                { icon: <FileSpreadsheet size={18} />, title: t("converter.excelTitle"), desc: t("converter.excelDesc"), color: "#217346" },
                { icon: <Presentation size={18} />, title: t("converter.pptTitle"), desc: t("converter.pptDesc"), color: "#d24726" },
                { icon: <Files size={18} />, title: t("converter.otherTitle"), desc: t("converter.otherDesc"), color: "var(--color-accent)" },
              ]
            ).map((f) => (
              <div
                key={f.title}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.8)",
                  background: "rgba(255,255,255,0.55)",
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.9)",
                  opacity: 0.92,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: "0.8125rem", color: "var(--color-text-main)" }}>
                    <span style={{ color: f.color, display: "flex" }}>{f.icon}</span>
                    {f.title}
                  </span>
                  <span style={{ fontSize: "0.5625rem", fontWeight: 700, textTransform: "uppercase", padding: "2px 6px", borderRadius: 999, background: "rgba(0,113,227,0.1)", color: "var(--color-accent)" }}>
                    {t("converter.soonBadge")}
                  </span>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5 }}>{f.desc}</div>
              </div>
            ))}
          </div>

          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            <Shield size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{t("converter.privacyPromise")}</span>
          </div>

          <a
            href="mailto:contact@mattoworks.com?subject=%5BDigito%20Feature%20Request%5D%20Converter%20format"
            className="btn btn-secondary"
            style={{ textDecoration: "none" }}
          >
            <Mail size={14} />
            {t("converter.requestFormatBtn")}
          </a>
        </div>
      )}
    </div>
  );
};
