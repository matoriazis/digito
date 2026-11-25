import React, { useEffect } from "react";
import {
  X,
  Shield,
  FileText,
  FileCheck,
  Eye,
  Lock,
  Key,
  Sparkles,
  CheckCircle,
  AlertTriangle,
  HelpCircle,
} from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import { DigitoLogo } from "./DigitoLogo";

interface HowToModalProps {
  open: boolean;
  onClose: () => void;
}

export const HowToModal: React.FC<HowToModalProps> = ({ open, onClose }) => {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="howto-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.42)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 100,
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--glass-surface-strong)",
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
          border: "1px solid var(--glass-border)",
          borderRadius: "var(--radius-lg)",
          maxWidth: 740,
          width: "100%",
          maxHeight: "86vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 24px 48px -12px rgba(15, 23, 42, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
          overflow: "hidden",
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "rgba(255, 255, 255, 0.5)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <DigitoLogo size={34} />
            <div>
              <h2
                id="howto-modal-title"
                style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "var(--color-primary)" }}
              >
                {t("howto.modalTitle")}
              </h2>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>
                {t("howto.modalSubtitle")}
              </div>
            </div>
          </div>

          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: "20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 20 }}>
          {/* 1. What is SecureDocs */}
          <section>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary)", marginBottom: 6 }}>
              {t("howto.whatIsTitle")}
            </div>
            <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--color-text-muted)", lineHeight: 1.6 }}>
              {t("howto.whatIsDesc")}
            </p>
          </section>

          {/* 2. Key Benefits */}
          <section>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary)", marginBottom: 10 }}>
              {t("howto.benefitsTitle")}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  backgroundColor: "rgba(255, 255, 255, 0.5)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.8125rem", marginBottom: 4 }}>
                  <Shield size={15} style={{ color: "#16a34a" }} />
                  {t("howto.benefit1Title")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5 }}>
                  {t("howto.benefit1Desc")}
                </div>
              </div>

              <div
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  backgroundColor: "rgba(255, 255, 255, 0.5)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.8125rem", marginBottom: 4 }}>
                  <Sparkles size={15} style={{ color: "var(--color-accent)" }} />
                  {t("howto.benefit2Title")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5 }}>
                  {t("howto.benefit2Desc")}
                </div>
              </div>

              <div
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  backgroundColor: "rgba(255, 255, 255, 0.5)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.8125rem", marginBottom: 4 }}>
                  <FileCheck size={15} style={{ color: "var(--color-accent)" }} />
                  {t("howto.benefit3Title")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5 }}>
                  {t("howto.benefit3Desc")}
                </div>
              </div>

              <div
                style={{
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  backgroundColor: "rgba(255, 255, 255, 0.5)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: "0.8125rem", marginBottom: 4 }}>
                  <CheckCircle size={15} style={{ color: "#16a34a" }} />
                  {t("howto.benefit4Title")}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5 }}>
                  {t("howto.benefit4Desc")}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Step-by-Step Guide */}
          <section>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-primary)", marginBottom: 10 }}>
              {t("howto.stepsTitle")}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { icon: <FileText size={15} style={{ color: "var(--color-accent)" }} />, title: t("howto.step1Title"), desc: t("howto.step1Desc") },
                { icon: <Key size={15} style={{ color: "var(--color-accent)" }} />, title: t("howto.step2Title"), desc: t("howto.step2Desc") },
                { icon: <FileCheck size={15} style={{ color: "var(--color-accent)" }} />, title: t("howto.step3Title"), desc: t("howto.step3Desc") },
                { icon: <Eye size={15} style={{ color: "var(--color-accent)" }} />, title: t("howto.step4Title"), desc: t("howto.step4Desc") },
                { icon: <Lock size={15} style={{ color: "var(--color-accent)" }} />, title: t("howto.step5Title"), desc: t("howto.step5Desc") },
              ].map((step, i) => (
                <div
                  key={i}
                  style={{
                    border: "1px solid var(--glass-border)",
                    borderRadius: "var(--radius-md)",
                    padding: "10px 12px",
                    backgroundColor: "rgba(255, 255, 255, 0.58)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: "0.8125rem", color: "var(--color-text-main)", marginBottom: 3 }}>
                    {step.icon}
                    <span>{step.title}</span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", lineHeight: 1.5, paddingLeft: 23 }}>
                    {step.desc}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4. Trust & Legal Note */}
          <div className="alert alert-warning">
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ fontSize: "0.75rem", lineHeight: 1.5 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>{t("howto.trustNoteTitle")}</strong>
              {t("howto.trustNoteDesc")}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "rgba(255, 255, 255, 0.5)",
          }}
        >
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>
            Powered by{" "}
            <a
              href="https://mattoworks.com"
              target="_blank"
              rel="noopener noreferrer"
              className="brand-backlink"
            >
              Mattoworks
            </a>
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t("howto.closeBtn")}
          </button>
        </div>
      </div>
    </div>
  );
};
