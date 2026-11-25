import React from "react";

interface MattoworksBadgeProps {
  logoHeight?: number;
  showAppPrefix?: boolean;
  fontSize?: string;
}

export const MattoworksBadge: React.FC<MattoworksBadgeProps> = ({
  logoHeight = 14,
  showAppPrefix = false,
  fontSize = "0.75rem",
}) => {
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
    </span>
  );
};
