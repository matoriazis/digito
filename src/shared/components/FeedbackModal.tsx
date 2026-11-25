import React, { useEffect, useState } from "react";
import { X, Mail, Send, Copy, Check, Shield, Sparkles } from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import { DigitoLogo } from "./DigitoLogo";
import { MattoworksBadge } from "./MattoworksBadge";

export const FEEDBACK_EMAIL = "contact@mattoworks.com";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
}

type FeedbackCategory = "feature" | "feedback" | "bug";

export const FeedbackModal: React.FC<FeedbackModalProps> = ({ open, onClose }) => {
  const { t } = useI18n();
  const [category, setCategory] = useState<FeedbackCategory>("feature");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const categoryTag =
    category === "feature"
      ? "[Digito Feature Request]"
      : category === "bug"
      ? "[Digito Bug Report]"
      : "[Digito Feedback]";

  const defaultSubject =
    category === "feature"
      ? "Feature Request for Digito"
      : category === "bug"
      ? "Issue Report for Digito"
      : "Feedback on Digito";

  const finalSubject = `${categoryTag} ${subject.trim() || defaultSubject}`;
  const finalBody = [
    message.trim() || "(Write your feedback or feature request here)",
    "",
    "---",
    "App: Digito — A Secure Document Tools (Chrome Extension)",
  ].join("\n");

  const mailtoHref = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    finalSubject
  )}&body=${encodeURIComponent(finalBody)}`;

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(FEEDBACK_EMAIL);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const subjectPlaceholder =
    category === "feature"
      ? t("feedback.subjectPlaceholderFeature")
      : category === "bug"
      ? t("feedback.subjectPlaceholderBug")
      : t("feedback.subjectPlaceholderFeedback");

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.32)",
        backdropFilter: "blur(16px) saturate(160%)",
        WebkitBackdropFilter: "blur(16px) saturate(160%)",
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
          backdropFilter: "var(--glass-blur-heavy)",
          WebkitBackdropFilter: "var(--glass-blur-heavy)",
          border: "1px solid var(--glass-border)",
          borderRadius: "var(--radius-xl)",
          maxWidth: 540,
          width: "100%",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          boxShadow:
            "0 32px 64px -16px rgba(15, 23, 42, 0.24), 0 0 0 0.5px rgba(15, 23, 42, 0.08), inset 0 1px 0.5px rgba(255, 255, 255, 0.95)",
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
            <DigitoLogo size={32} />
            <div>
              <h2
                id="feedback-modal-title"
                style={{ margin: 0, fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-primary)" }}
              >
                {t("feedback.modalTitle")}
              </h2>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-subtle)" }}>
                {t("feedback.modalSubtitle")}
              </div>
            </div>
          </div>

          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: "18px 20px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Category Segmented Control */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 6 }}>
              {t("feedback.typeLabel")}
            </label>
            <div className="segmented-control" style={{ width: "100%", display: "flex" }}>
              <button
                type="button"
                className={`segmented-item ${category === "feature" ? "active" : ""}`}
                style={{ flex: 1 }}
                onClick={() => setCategory("feature")}
              >
                <Sparkles size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                {t("feedback.typeFeature")}
              </button>
              <button
                type="button"
                className={`segmented-item ${category === "feedback" ? "active" : ""}`}
                style={{ flex: 1 }}
                onClick={() => setCategory("feedback")}
              >
                {t("feedback.typeFeedback")}
              </button>
              <button
                type="button"
                className={`segmented-item ${category === "bug" ? "active" : ""}`}
                style={{ flex: 1 }}
                onClick={() => setCategory("bug")}
              >
                {t("feedback.typeBug")}
              </button>
            </div>
          </div>

          {/* Subject Input */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
              {t("feedback.subjectLabel")}
            </label>
            <input
              type="text"
              className="input"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={subjectPlaceholder}
            />
          </div>

          {/* Message Textarea */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, marginBottom: 4 }}>
              {t("feedback.messageLabel")}
            </label>
            <textarea
              className="textarea"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t("feedback.messagePlaceholder")}
              style={{ resize: "vertical" }}
            />
          </div>

          {/* Privacy Guarantee Note */}
          <div className="alert alert-info" style={{ fontSize: "0.75rem" }}>
            <Shield size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{t("feedback.privacyNote")}</span>
          </div>

          {/* Primary Mailto Button */}
          <a
            href={mailtoHref}
            className="btn btn-accent"
            style={{ width: "100%", height: 40, fontSize: "0.8125rem", textDecoration: "none" }}
          >
            <Send size={14} />
            <span>{t("feedback.sendEmailBtn")}</span>
          </a>

          {/* Webmail Copy Helper */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              padding: "8px 12px",
              borderRadius: "var(--radius-md)",
              backgroundColor: "rgba(255, 255, 255, 0.56)",
              border: "1px solid var(--color-border)",
              fontSize: "0.75rem",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--color-text-muted)" }}>
              <Mail size={13} style={{ color: "var(--color-accent)" }} />
              <span>{t("feedback.directMailLabel")}</span>
              <strong style={{ color: "var(--color-primary)" }}>{FEEDBACK_EMAIL}</strong>
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 26, padding: "0 9px", fontSize: "0.6875rem" }}
              onClick={handleCopyEmail}
            >
              {copiedEmail ? <Check size={12} /> : <Copy size={12} />}
              <span>{copiedEmail ? t("feedback.copiedEmail") : t("feedback.copyEmail")}</span>
            </button>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: "10px 20px",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(255, 255, 255, 0.45)",
          }}
        >
          <MattoworksBadge logoHeight={13} fontSize="0.75rem" hideFeedbackLink />
        </div>
      </div>
    </div>
  );
};
