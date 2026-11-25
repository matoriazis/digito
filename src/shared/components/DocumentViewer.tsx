import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  ShieldAlert,
  Lock,
} from "lucide-react";
import { pdfjsLib } from "../../core/pdf/pdfjs-init";
import { RedactionBox, WatermarkConfig } from "../../features/identity-protection/types";
import { buildWatermarkString } from "../../features/identity-protection/identity-engine";
import { useI18n } from "../i18n/useI18n";

interface DocumentViewerProps {
  bytes: Uint8Array | null;
  mimeType: string;
  filename?: string;
  watermarkConfig?: WatermarkConfig | null;
  redactions?: RedactionBox[];
  showProtectedOverlay?: boolean;
  onPageChange?: (page: number, total: number) => void;
  onSelectBox?: (box: Omit<RedactionBox, "id">) => void;
  height?: number | string;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  bytes,
  mimeType,
  filename,
  watermarkConfig,
  redactions = [],
  showProtectedOverlay = true,
  onPageChange,
  height = "560px",
}) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1.0);
  const [loading, setLoading] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({ width: 600, height: 800 });
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  // Load PDF or Image when bytes change
  useEffect(() => {
    let active = true;

    if (!bytes || bytes.length === 0) {
      setPdfDoc(null);
      setImageUrl(null);
      setTotalPages(1);
      setCurrentPage(1);
      return;
    }

    setLoading(true);
    setRenderError(null);

    if (mimeType === "application/pdf") {
      setImageUrl(null);
      pdfjsLib
        .getDocument({
          data: bytes.slice(),
          useSystemFonts: true,
          isEvalSupported: false,
        })
        .promise.then((loadedPdf: any) => {
          if (!active) return;
          setPdfDoc(loadedPdf);
          setTotalPages(loadedPdf.numPages);
          setCurrentPage(1);
          onPageChange?.(1, loadedPdf.numPages);
          setLoading(false);
        })
        .catch((err: any) => {
          if (!active) return;
          setRenderError(`Failed to parse PDF: ${err.message || String(err)}`);
          setLoading(false);
        });
    } else if (mimeType.startsWith("image/")) {
      setPdfDoc(null);
      setTotalPages(1);
      setCurrentPage(1);
      const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
      const url = URL.createObjectURL(blob);
      setImageUrl(url);
      setLoading(false);

      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [bytes, mimeType]);

  // Render current PDF page onto canvas
  const renderPdfPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current) return;

    try {
      const page = await pdfDoc.getPage(currentPage);
      const viewport = page.getViewport({ scale: zoom * 1.5 }); // High-DPI scale
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      canvas.width = viewport.width;
      canvas.height = viewport.height;
      setPageSize({ width: viewport.width / (zoom * 1.5), height: viewport.height / (zoom * 1.5) });

      const renderContext = {
        canvasContext: ctx,
        viewport,
      };

      await page.render(renderContext).promise;
    } catch (err: any) {
      if (err?.name !== "RenderingCancelledException") {
        setRenderError(`Render failed: ${err.message || String(err)}`);
      }
    }
  }, [pdfDoc, currentPage, zoom]);

  useEffect(() => {
    if (pdfDoc) {
      renderPdfPage();
    }
  }, [pdfDoc, currentPage, zoom, renderPdfPage]);

  const handlePrevPage = () => {
    if (currentPage > 1) {
      const next = currentPage - 1;
      setCurrentPage(next);
      onPageChange?.(next, totalPages);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const next = currentPage + 1;
      setCurrentPage(next);
      onPageChange?.(next, totalPages);
    }
  };

  const handleZoomIn = () => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100));
  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100));
  const handleZoomReset = () => setZoom(1.0);

  // Filter redactions for the current page
  const pageRedactions = redactions.filter((r) => r.pageNumber === currentPage);

  // If no document is loaded
  if (!bytes) {
    return (
      <div
        style={{
          height,
          border: "2px dashed var(--color-border)",
          borderRadius: "var(--radius-lg)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#ffffff",
          color: "var(--color-text-subtle)",
          padding: 24,
          textAlign: "center",
        }}
      >
        <FileText size={48} style={{ opacity: 0.35, marginBottom: 12 }} />
        <div style={{ fontWeight: 600, fontSize: "0.9375rem", color: "var(--color-text-main)", marginBottom: 4 }}>
          {t("viewer.emptyTitle")}
        </div>
        <div style={{ fontSize: "0.8125rem", maxWidth: 280 }}>
          {t("viewer.emptyDesc")}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)",
        backgroundColor: "#ffffff",
        overflow: "hidden",
        boxShadow: "0 1px 3px 0 rgba(0, 0, 0, 0.05)",
      }}
    >
      {/* Top Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 16px",
          borderBottom: "1px solid var(--color-border)",
          backgroundColor: "var(--color-neutral-bg)",
          fontSize: "0.8125rem",
          fontWeight: 500,
        }}
      >
        {/* Document Information & Page Navigation */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontWeight: 600, color: "var(--color-primary)", display: "flex", alignItems: "center", gap: 6 }}>
            <FileText size={15} />
            {filename ? (filename.length > 24 ? filename.slice(0, 22) + "..." : filename) : "Document"}
          </span>

          {totalPages > 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: 4, marginLeft: 8 }}>
              <button
                type="button"
                className="btn-icon"
                disabled={currentPage <= 1}
                onClick={handlePrevPage}
                title={t("viewer.prevPage")}
              >
                <ChevronLeft size={16} />
              </button>
              <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", minWidth: 60, textAlign: "center" }}>
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                className="btn-icon"
                disabled={currentPage >= totalPages}
                onClick={handleNextPage}
                title={t("viewer.nextPage")}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Zoom and Preview Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 2, background: "#ffffff", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", padding: "2px 4px" }}>
            <button type="button" className="btn-icon" onClick={handleZoomOut} title={t("viewer.zoomOut")}>
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: "0.75rem", width: 44, textAlign: "center", userSelect: "none" }}>
              {Math.round(zoom * 100)}%
            </span>
            <button type="button" className="btn-icon" onClick={handleZoomIn} title={t("viewer.zoomIn")}>
              <ZoomIn size={14} />
            </button>
            <button type="button" className="btn-icon" onClick={handleZoomReset} title={t("viewer.zoomReset")}>
              <Maximize2 size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Canvas / Image Viewport */}
      <div
        ref={containerRef}
        style={{
          height,
          overflow: "auto",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "center",
          backgroundColor: "#f1f5f9",
          padding: 24,
          position: "relative",
        }}
      >
        {loading && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundColor: "rgba(255, 255, 255, 0.7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10,
              fontSize: "0.875rem",
              color: "var(--color-primary)",
              fontWeight: 500,
            }}
          >
            {t("viewer.rendering")}
          </div>
        )}

        {renderError ? (
          <div style={{ padding: 24, textAlign: "center", color: "#dc2626", maxWidth: 400 }}>
            <ShieldAlert size={36} style={{ margin: "0 auto 8px" }} />
            <div style={{ fontWeight: 600 }}>{t("viewer.errorTitle")}</div>
            <div style={{ fontSize: "0.8125rem", marginTop: 4 }}>{renderError}</div>
          </div>
        ) : (
          <div
            style={{
              position: "relative",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.12)",
              backgroundColor: "#ffffff",
              display: "inline-block",
              lineHeight: 0,
            }}
          >
            {/* PDF Canvas */}
            {mimeType === "application/pdf" && (
              <canvas
                ref={canvasRef}
                style={{
                  display: "block",
                  width: pageSize.width * zoom,
                  height: pageSize.height * zoom,
                }}
              />
            )}

            {/* Image Preview */}
            {imageUrl && (
              <img
                src={imageUrl}
                alt="Document preview"
                style={{
                  display: "block",
                  maxWidth: "100%",
                  width: 600 * zoom,
                  height: "auto",
                }}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setPageSize({ width: img.naturalWidth || 600, height: img.naturalHeight || 800 });
                }}
              />
            )}

            {/* LIVE PROTECTED OVERLAY (Watermark & Redactions) */}
            {showProtectedOverlay && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  overflow: "hidden",
                }}
              >
                {/* 1. Watermark Overlay */}
                {watermarkConfig && watermarkConfig.text && (
                  <>
                    <WatermarkOverlay
                      config={watermarkConfig}
                      width={pageSize.width * zoom}
                      height={pageSize.height * zoom}
                    />
                    {mimeType.startsWith("image/") && (
                      <div
                        style={{
                          position: "absolute",
                          right: 12,
                          bottom: 12,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "4px 10px",
                          borderRadius: 9999,
                          backgroundColor: "rgba(15, 23, 42, 0.52)",
                          border: "1px solid rgba(255, 255, 255, 0.35)",
                          color: "rgba(255, 255, 255, 0.82)",
                          fontSize: `${Math.max(10, Math.round(12 * zoom))}px`,
                          fontWeight: 600,
                          letterSpacing: "0.01em",
                          userSelect: "none",
                          pointerEvents: "none",
                          zIndex: 3,
                        }}
                      >
                        <Lock size={Math.max(10, Math.round(12 * zoom))} style={{ color: "#38bdf8" }} />
                        <span>Secured with Digito</span>
                      </div>
                    )}
                  </>
                )}

                {/* 2. Redaction Rectangles */}
                {pageRedactions.map((box) => {
                  // Coordinate scaling from PDF space (bottom-left origin) to screen (top-left origin)
                  const scale = zoom;
                  const left = box.x * scale;
                  // In PDF, y is measured from bottom; on screen, measured from top
                  const top = (pageSize.height - box.y - box.height) * scale;
                  const width = box.width * scale;
                  const height = box.height * scale;

                  return (
                    <div
                      key={box.id}
                      style={{
                        position: "absolute",
                        left,
                        top,
                        width,
                        height,
                        backgroundColor: "#000000",
                        color: "#ffffff",
                        fontSize: `${Math.max(9, Math.min(11, height * 0.4))}px`,
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        paddingLeft: 4,
                        boxSizing: "border-box",
                        letterSpacing: "0.05em",
                        fontFamily: "monospace",
                        zIndex: 2,
                      }}
                    >
                      {box.label ? `[${box.label}]` : "[REDACTED]"}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Status / Mode Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 16px",
          borderTop: "1px solid var(--color-border)",
          backgroundColor: "#ffffff",
          fontSize: "0.75rem",
          color: "var(--color-text-muted)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>
            {t("viewer.dimensions", { w: Math.round(pageSize.width), h: Math.round(pageSize.height) })}
          </span>
          {showProtectedOverlay && pageRedactions.length > 0 && (
            <span style={{ color: "var(--color-primary)", fontWeight: 600 }}>
              {t("viewer.activeRedactions", { count: pageRedactions.length, page: currentPage })}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              display: "inline-block",
              width: 7,
              height: 7,
              borderRadius: "50%",
              backgroundColor: showProtectedOverlay ? "#16a34a" : "#64748b",
            }}
          />
          <span>{showProtectedOverlay ? t("viewer.liveActive") : t("viewer.originalView")}</span>
        </div>
      </div>
    </div>
  );
};

/**
 * Renders the live watermark overlay matching the user configuration.
 */
const WatermarkOverlay: React.FC<{
  config: WatermarkConfig;
  width: number;
  height: number;
}> = ({ config, width, height }) => {
  const fullText = buildWatermarkString(config);
  const colorMap = {
    red: "rgba(220, 38, 38, ",
    blue: "rgba(37, 99, 235, ",
    black: "rgba(0, 0, 0, ",
    gray: "rgba(71, 85, 105, ",
  };
  const colorPrefix = colorMap[config.color] || colorMap.gray;
  const colorString = `${colorPrefix}${config.opacity || 0.35})`;

  const style = config.style || (config.isRepeated ? "repeated" : config.isDiagonal ? "diagonal" : "centered");
  const rotation = typeof config.rotation === "number"
    ? config.rotation
    : (style === "diagonal" ? -35 : style === "repeated" ? -25 : 0);

  if (style === "repeated") {
    const items = [];
    const stepX = 220;
    const stepY = 140;

    for (let x = -100; x < width + 200; x += stepX) {
      for (let y = -100; y < height + 200; y += stepY) {
        items.push(
          <div
            key={`${x}-${y}`}
            style={{
              position: "absolute",
              left: x,
              top: y,
              transform: `rotate(${rotation}deg)`,
              transformOrigin: "center center",
              color: colorString,
              fontSize: `${Math.max(12, (config.fontSize || 22) * 0.75)}px`,
              fontWeight: 700,
              whiteSpace: "nowrap",
              userSelect: "none",
              pointerEvents: "none",
            }}
          >
            {fullText}
          </div>
        );
      }
    }

    return <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>{items}</div>;
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: config.position === "top" ? "flex-start" : config.position === "bottom" ? "flex-end" : "center",
        justifyContent: "center",
        padding: config.position === "top" ? "40px 20px" : config.position === "bottom" ? "40px 20px" : "0",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          transform: `rotate(${rotation}deg)`,
          transformOrigin: "center center",
          color: colorString,
          fontSize: `${config.fontSize || 24}px`,
          fontWeight: 800,
          textAlign: "center",
          whiteSpace: "normal",
          maxWidth: "85%",
          lineHeight: 1.25,
          userSelect: "none",
        }}
      >
        {fullText}
      </div>
    </div>
  );
};
