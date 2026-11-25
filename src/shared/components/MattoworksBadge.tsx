import React from "react";
import { Mail } from "lucide-react";
import { useI18n } from "../i18n/useI18n";

interface MattoworksBadgeProps {
  logoHeight?: number;
  showAppPrefix?: boolean;
  fontSize?: string;
  onFeedbackClick?: () => void;
  hideFeedbackLink?: boolean;
}

export const MattoworksBadge: React.FC<MattoworksBadgeProps> = ({
  logoHeight = 14,
  showAppPrefix = false,
  fontSize = "0.75rem",
  onFeedbackClick,
  hideFeedbackLink = false,
}) => {
  const { t } = useI18n();

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexWrap: "wrap",
        gap: 6,
        fontSize,
        color: "var(--color-text-subtle)",
        lineHeight: 1.3,
      }}
    >
      {showAppPrefix && <span>Digito — A Secure Document Tools •</span>}
      <span>Powered by</span>
      <a
        href="https://mattoworks.com"
        target="_blank"
        rel="noopener noreferrer"
        title="Mattoworks — https://mattoworks.com"
        className="mattoworks-logo-link"
        style={{
          display: "inline-flex",
          alignItems: "center",
          textDecoration: "none",
        }}
      >
        <img
          src="/icons/mattoworks-logo.png"
          alt="Mattoworks"
          style={{
            height: logoHeight,
            width: "auto",
            display: "block",
            objectFit: "contain",
          }}
        />
      </a>
      {!hideFeedbackLink && (
        <>
          <span>•</span>
          {onFeedbackClick ? (
            <button
              type="button"
              onClick={onFeedbackClick}
              title="contact@mattoworks.com"
              style={{
                background: "none",
                border: "none",
                padding: 0,
                fontSize: "inherit",
                fontFamily: "inherit",
                color: "var(--color-accent)",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Mail size={11} />
              <span>{t("feedback.footerLink")}</span>
            </button>
          ) : (
            <a
              href="mailto:contact@mattoworks.com?subject=%5BDigito%20Feedback%20%2F%20Feature%20Request%5D"
              title="contact@mattoworks.com"
              style={{
                color: "var(--color-accent)",
                fontWeight: 600,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <Mail size={11} />
              <span>{t("feedback.footerLink")}</span>
            </a>
          )}
        </>
      )}
    </span>
  );
};
