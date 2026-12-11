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
  Move,
} from "lucide-react";
import { pdfjsLib } from "../../core/pdf/pdfjs-init";
import { RedactionBox, WatermarkConfig } from "../../features/identity-protection/types";
import {
  buildWatermarkString,
  buildWatermarkLines,
  wrapWatermarkLines,
} from "../../features/identity-protection/identity-engine";
import { useI18n } from "../i18n/useI18n";
import { DigitoLogo } from "./DigitoLogo";

export interface SignaturePlacement {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SignaturePreviewMeta {
  signerName: string;
  reason?: string;
  width: number;
  height: number;
  customImageUrl?: string;
}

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
  signaturePlacement?: SignaturePlacement | null;
  signaturePlacementEnabled?: boolean;
  signaturePreviewMeta?: SignaturePreviewMeta;
  onSignaturePlacementChange?: (placement: SignaturePlacement) => void;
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
  signaturePlacement = null,
  signaturePlacementEnabled = false,
  signaturePreviewMeta,
  onSignaturePlacementChange,
}) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageWrapperRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPdfX: number;
    startPdfY: number;
  } | null>(null);
  const resizeStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPdfX: number;
    startPdfY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const [isDraggingSig, setIsDraggingSig] = useState(false);
  const [isResizingSig, setIsResizingSig] = useState(false);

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

  // Interactive PDF signature placement helpers
  const isPdfSignPlacementActive = signaturePlacementEnabled && mimeType === "application/pdf";
  const hasCustomImg = Boolean(signaturePreviewMeta?.customImageUrl);
  const minSigWidth = hasCustomImg ? 210 : 170;
  const minSigHeight = 56;
  const defaultSigWidth = signaturePreviewMeta?.width ?? (hasCustomImg ? 275 : 220);
  const defaultSigHeight = signaturePreviewMeta?.height ?? 68;

  const clampPlacement = useCallback(
    (
      rawX: number,
      rawY: number,
      pageNumber: number,
      rawW: number,
      rawH: number
    ): SignaturePlacement => {
      const maxW = Math.max(minSigWidth, Math.min(460, pageSize.width));
      const maxH = Math.max(minSigHeight, Math.min(200, pageSize.height));
      const width = Math.round(Math.max(minSigWidth, Math.min(maxW, rawW)));
      const height = Math.round(Math.max(minSigHeight, Math.min(maxH, rawH)));
      const maxX = Math.max(0, pageSize.width - width);
      const maxY = Math.max(0, pageSize.height - height);
      return {
        pageNumber,
        x: Math.round(Math.max(0, Math.min(maxX, rawX))),
        y: Math.round(Math.max(0, Math.min(maxY, rawY))),
        width,
        height,
      };
    },
    [pageSize.width, pageSize.height, minSigWidth, minSigHeight]
  );

  const effectiveSigPlacement: SignaturePlacement = signaturePlacement
    ? clampPlacement(
        signaturePlacement.x,
        signaturePlacement.y,
        signaturePlacement.pageNumber,
        signaturePlacement.width,
        signaturePlacement.height
      )
    : clampPlacement(50, 80, 1, defaultSigWidth, defaultSigHeight);

  const sigWidth = effectiveSigPlacement.width;
  const sigHeight = effectiveSigPlacement.height;
  const sigBaseW = hasCustomImg ? 275 : 220;
  const sigTextScale = Math.max(0.82, Math.min(1.5, Math.min(sigWidth / sigBaseW, sigHeight / 68)));

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPdfSignPlacementActive || !onSignaturePlacementChange || !pageWrapperRef.current) return;
    const rect = pageWrapperRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const leftPx = clickX - (sigWidth * zoom) / 2;
    const topPx = clickY - (sigHeight * zoom) / 2;
    const pdfX = leftPx / zoom;
    const pdfY = pageSize.height - topPx / zoom - sigHeight;
    onSignaturePlacementChange(clampPlacement(pdfX, pdfY, currentPage, sigWidth, sigHeight));
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPdfSignPlacementActive || !onSignaturePlacementChange) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPdfX: effectiveSigPlacement.x,
      startPdfY: effectiveSigPlacement.y,
    };
    setIsDraggingSig(true);
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !onSignaturePlacementChange) return;
    e.stopPropagation();
    const dxPdf = (e.clientX - drag.startClientX) / zoom;
    const dyPdf = (e.clientY - drag.startClientY) / zoom;
    // Screen Y increases downward, PDF Y increases upward
    onSignaturePlacementChange(
      clampPlacement(drag.startPdfX + dxPdf, drag.startPdfY - dyPdf, currentPage, sigWidth, sigHeight)
    );
  };

  const handleSigPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDraggingSig(false);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPdfSignPlacementActive || !onSignaturePlacementChange) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPdfX: effectiveSigPlacement.x,
      startPdfY: effectiveSigPlacement.y,
      startWidth: effectiveSigPlacement.width,
      startHeight: effectiveSigPlacement.height,
    };
    setIsResizingSig(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rs = resizeStateRef.current;
    if (!rs || rs.pointerId !== e.pointerId || !onSignaturePlacementChange) return;
    e.stopPropagation();
    const dxPdf = (e.clientX - rs.startClientX) / zoom;
    const dyPdf = (e.clientY - rs.startClientY) / zoom;

    // Keep top-left corner fixed while dragging bottom-right corner
    const topPdf = rs.startPdfY + rs.startHeight;
    const maxWFromX = Math.max(minSigWidth, Math.min(460, pageSize.width - rs.startPdfX));
    const maxHFromTop = Math.max(minSigHeight, Math.min(200, topPdf));

    const nextWidth = Math.round(Math.max(minSigWidth, Math.min(maxWFromX, rs.startWidth + dxPdf)));
    const nextHeight = Math.round(Math.max(minSigHeight, Math.min(maxHFromTop, rs.startHeight + dyPdf)));
    const nextPdfY = Math.round(Math.max(0, topPdf - nextHeight));

    onSignaturePlacementChange({
      pageNumber: currentPage,
      x: rs.startPdfX,
      y: nextPdfY,
      width: nextWidth,
      height: nextHeight,
    });
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const rs = resizeStateRef.current;
    if (!rs || rs.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizeStateRef.current = null;
    setIsResizingSig(false);
  };

  // If no document is loaded
  if (!bytes) {
    return (
      <div
        className="glass-panel"
        style={{
          height,
          maxHeight: "65vh",
          minHeight: 240,
          border: "1.5px dashed rgba(0, 113, 227, 0.3)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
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
      className="glass-panel"
      style={{
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Top Toolbar */}
      <div className="viewer-toolbar">
        {/* Document Information & Page Navigation */}
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, minWidth: 0 }}>
          <span style={{ fontWeight: 600, color: "var(--color-primary)", display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <FileText size={15} style={{ flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>
              {filename || "Document"}
            </span>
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
          <div style={{ display: "flex", alignItems: "center", gap: 2, background: "rgba(255, 255, 255, 0.68)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", padding: "2px 4px" }}>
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
        className="viewer-viewport"
        style={{ height }}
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
            ref={pageWrapperRef}
            onClick={handlePageClick}
            style={{
              position: "relative",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.12)",
              backgroundColor: "#ffffff",
              display: "inline-block",
              lineHeight: 0,
              cursor: isPdfSignPlacementActive ? "crosshair" : "default",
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
                          gap: 6,
                          opacity: 0.1,
                          color: "#0f172a",
                          fontSize: `${Math.max(11, Math.round(13 * zoom))}px`,
                          fontWeight: 600,
                          letterSpacing: "0.01em",
                          userSelect: "none",
                          pointerEvents: "none",
                          zIndex: 3,
                        }}
                      >
                        <span>Secured By</span>
                        <DigitoLogo size={Math.max(16, Math.round(20 * zoom))} />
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

            {/* INTERACTIVE SIGNATURE PLACEMENT OVERLAY (PDF) */}
            {isPdfSignPlacementActive && effectiveSigPlacement.pageNumber === currentPage && (
              <div
                role="button"
                tabIndex={0}
                aria-label={t("sign.placementDragHint")}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={handleSigPointerDown}
                onPointerMove={handleSigPointerMove}
                onPointerUp={handleSigPointerUp}
                onPointerCancel={handleSigPointerUp}
                style={{
                  position: "absolute",
                  left: effectiveSigPlacement.x * zoom,
                  top: (pageSize.height - effectiveSigPlacement.y - sigHeight) * zoom,
                  width: sigWidth * zoom,
                  height: sigHeight * zoom,
                  backgroundColor: "rgba(250, 252, 255, 0.94)",
                  border: isDraggingSig || isResizingSig
                    ? "2px solid var(--color-accent)"
                    : "1.5px dashed var(--color-accent)",
                  borderLeft: `${Math.max(3, 3.5 * sigTextScale * zoom)}px solid #0f172a`,
                  boxShadow: isDraggingSig || isResizingSig
                    ? "0 8px 20px rgba(0, 113, 227, 0.28)"
                    : "0 4px 12px rgba(0, 113, 227, 0.18)",
                  cursor: isDraggingSig ? "grabbing" : "grab",
                  userSelect: "none",
                  touchAction: "none",
                  boxSizing: "border-box",
                  display: "flex",
                  alignItems: "center",
                  padding: `${Math.max(3, 5 * sigTextScale * zoom)}px ${Math.max(6, 9 * sigTextScale * zoom)}px`,
                  gap: Math.max(4, 6 * sigTextScale * zoom),
                  zIndex: 5,
                  lineHeight: 1.2,
                }}
              >
                {/* Floating Drag / Size Tag */}
                <div
                  style={{
                    position: "absolute",
                    top: -20,
                    left: 0,
                    background: "var(--color-accent)",
                    color: "#ffffff",
                    fontSize: "0.625rem",
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: "4px 4px 0 0",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    whiteSpace: "nowrap",
                    pointerEvents: "none",
                    boxShadow: "0 2px 6px rgba(0, 113, 227, 0.25)",
                  }}
                >
                  <Move size={10} />
                  <span>
                    {isResizingSig
                      ? `${sigWidth} × ${sigHeight} pt`
                      : t("sign.placementDragHint")}
                  </span>
                </div>

                {signaturePreviewMeta?.customImageUrl && (
                  <img
                    src={signaturePreviewMeta.customImageUrl}
                    alt=""
                    draggable={false}
                    style={{
                      maxWidth: Math.min(sigWidth * 0.36, 130) * zoom,
                      maxHeight: (sigHeight - 12) * zoom,
                      objectFit: "contain",
                      flexShrink: 0,
                      pointerEvents: "none",
                    }}
                  />
                )}

                <div
                  style={{
                    minWidth: 0,
                    flex: 1,
                    overflow: "hidden",
                    textAlign: "left",
                    pointerEvents: "none",
                  }}
                >
                  <div
                    style={{
                      fontSize: `${Math.max(6, 7.5 * sigTextScale * zoom)}px`,
                      color: "#59667a",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    Digitally Signed by:
                  </div>
                  <div
                    style={{
                      fontSize: `${Math.max(7.5, 9.5 * sigTextScale * zoom)}px`,
                      fontWeight: 700,
                      color: "#0f245c",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {signaturePreviewMeta?.signerName || "Signer"}
                  </div>
                  {signaturePreviewMeta?.reason && (
                    <div
                      style={{
                        fontSize: `${Math.max(5.8, 7 * sigTextScale * zoom)}px`,
                        color: "#475569",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      Reason: {signaturePreviewMeta.reason}
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: `${Math.max(5.5, 6.5 * sigTextScale * zoom)}px`,
                      fontWeight: 700,
                      color: "#0071e3",
                      marginTop: Math.max(1, 2 * sigTextScale * zoom),
                    }}
                  >
                    Secured with Digito
                  </div>
                </div>

                {/* Bottom-Right Resize Handle */}
                <div
                  role="slider"
                  aria-label="Resize signature block"
                  aria-valuemin={minSigWidth}
                  aria-valuemax={460}
                  aria-valuenow={sigWidth}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={handleResizePointerDown}
                  onPointerMove={handleResizePointerMove}
                  onPointerUp={handleResizePointerUp}
                  onPointerCancel={handleResizePointerUp}
                  style={{
                    position: "absolute",
                    right: -5,
                    bottom: -5,
                    width: 14,
                    height: 14,
                    borderRadius: 4,
                    backgroundColor: "var(--color-accent)",
                    border: "2px solid #ffffff",
                    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.25)",
                    cursor: "nwse-resize",
                    touchAction: "none",
                    zIndex: 6,
                  }}
                />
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
          backgroundColor: "rgba(255, 255, 255, 0.42)",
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
          {isPdfSignPlacementActive && effectiveSigPlacement.pageNumber !== currentPage && (
            <span style={{ color: "var(--color-accent)", fontWeight: 600 }}>
              {t("sign.placementOtherPage", {
                page: effectiveSigPlacement.pageNumber,
                current: currentPage,
              })}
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
  const rawLines = buildWatermarkLines(config);
  const maxAllowedWidth = width * 0.82;
  const baseFontSize = config.fontSize || 22;
  const lines = wrapWatermarkLines(rawLines, Math.max(26, Math.floor(maxAllowedWidth / (baseFontSize * 0.55))));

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
              fontSize: `${Math.max(11, baseFontSize * 0.7)}px`,
              fontWeight: 700,
              whiteSpace: "nowrap",
              userSelect: "none",
              pointerEvents: "none",
              textAlign: "center",
            }}
          >
            {lines.map((l, i) => (
              <div key={i}>{l}</div>
            ))}
          </div>
        );
      }
    }

    return <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>{items}</div>;
  }

  const paddingStyle: React.CSSProperties =
    config.position === "top"
      ? { paddingTop: `${Math.round(height * 0.14)}px`, alignItems: "flex-start" }
      : config.position === "bottom"
      ? { paddingBottom: `${Math.round(height * 0.14)}px`, alignItems: "flex-end" }
      : { alignItems: "center" };

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        justifyContent: "center",
        ...paddingStyle,
        pointerEvents: "none",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          transform: `rotate(${rotation}deg)`,
          transformOrigin: "center center",
          color: colorString,
          fontSize: `${baseFontSize}px`,
          fontWeight: 800,
          textAlign: "center",
          maxWidth: "82%",
          lineHeight: 1.3,
          userSelect: "none",
          wordBreak: "break-word",
          display: "flex",
          flexDirection: "column",
          gap: 2,
        }}
      >
        {lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
    </div>
  );
};
