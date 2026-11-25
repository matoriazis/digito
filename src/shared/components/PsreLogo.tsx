import React from "react";

interface PsreLogoProps {
  providerId: string;
  size?: number;
}

/**
 * Local offline SVG brand emblems for Indonesian PSrE providers.
 * Zero external network image fetches to preserve Digito's strict offline sandbox.
 */
export const PsreLogo: React.FC<PsreLogoProps> = ({ providerId, size = 34 }) => {
  const id = providerId.toLowerCase();

  // Peruri — Deep Royal Blue & Gold Emblem
  if (id.includes("peruri")) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Peruri Logo"
        style={{ flexShrink: 0, display: "block" }}
      >
        <rect width="40" height="40" rx="9" fill="#003B73" />
        <rect x="2" y="2" width="36" height="36" rx="7.5" stroke="#D4AF37" strokeWidth="1.2" strokeOpacity="0.65" />
        <path
          d="M13 10.5H22.2C26.2 10.5 28.8 12.9 28.8 16.5C28.8 20.1 26.2 22.5 22.2 22.5H17.4V29.5H13V10.5ZM17.4 14.3V18.7H21.7C23.4 18.7 24.4 17.8 24.4 16.5C24.4 15.2 23.4 14.3 21.7 14.3H17.4Z"
          fill="#ffffff"
        />
        <circle cx="27.5" cy="27.5" r="3.5" fill="#D4AF37" />
      </svg>
    );
  }

  // PrivyID — Signature Crimson Red & White Emblem
  if (id.includes("privy")) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="PrivyID Logo"
        style={{ flexShrink: 0, display: "block" }}
      >
        <rect width="40" height="40" rx="9" fill="#E1251B" />
        <path
          d="M20 8L29.5 12.2V20.2C29.5 25.8 25.5 30.2 20 32C14.5 30.2 10.5 25.8 10.5 20.2V12.2L20 8Z"
          fill="#ffffff"
          fillOpacity="0.16"
        />
        <path
          d="M14.5 11.5H21.8C25.4 11.5 27.6 13.7 27.6 17C27.6 20.3 25.4 22.5 21.8 22.5H18.4V29H14.5V11.5ZM18.4 14.9V19.1H21.4C22.9 19.1 23.7 18.3 23.7 17C23.7 15.7 22.9 14.9 21.4 14.9H18.4Z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  // VIDA — Deep Cobalt Blue & Sky Wing "V"
  if (id.includes("vida")) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="VIDA Logo"
        style={{ flexShrink: 0, display: "block" }}
      >
        <rect width="40" height="40" rx="9" fill="#0B4EA2" />
        <path
          d="M10.5 12L18.2 29H21.8L29.5 12H24.9L20 23.3L15.1 12H10.5Z"
          fill="#ffffff"
        />
        <path
          d="M24.2 12L29.5 12L25.4 21.2L22.6 17.5L24.2 12Z"
          fill="#38BDF8"
        />
      </svg>
    );
  }

  // Tilaka — Emerald Teal & Crisp White "T"
  if (id.includes("tilaka")) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Tilaka Logo"
        style={{ flexShrink: 0, display: "block" }}
      >
        <rect width="40" height="40" rx="9" fill="#0D9488" />
        <path
          d="M11 12.5H29V16.6H22.2V29H17.8V16.6H11V12.5Z"
          fill="#ffffff"
        />
        <circle cx="20" cy="9.2" r="2" fill="#99F6E4" />
      </svg>
    );
  }

  // Generic Fallback PSrE Badge
  const letter = (providerId[0] || "P").toUpperCase();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={`${providerId} Logo`}
      style={{ flexShrink: 0, display: "block" }}
    >
      <rect width="40" height="40" rx="9" fill="#1E293B" />
      <text
        x="20"
        y="25.5"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="16"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        {letter}
      </text>
    </svg>
  );
};
