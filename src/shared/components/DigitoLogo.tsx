import React, { useId } from "react";

interface DigitoLogoProps {
  size?: number;
}

export const DigitoLogo: React.FC<DigitoLogoProps> = ({ size = 32 }) => {
  const uid = useId().replace(/:/g, "");
  const bgId = `digito-bg-${uid}`;
  const glowId = `digito-glow-${uid}`;
  const accentId = `digito-accent-${uid}`;
  const rimId = `digito-rim-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      aria-label="Digito Logo"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={bgId} x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#172554" />
          <stop offset="55%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#080e1e" />
        </linearGradient>
        <radialGradient
          id={glowId}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(92 34) rotate(135) scale(64)"
        >
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={accentId} x1="72" y1="72" x2="104" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id={rimId} x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="120" height="120" rx="28" fill={`url(#${bgId})`} />
      <rect x="4" y="4" width="120" height="120" rx="28" fill={`url(#${glowId})`} />
      <rect x="5" y="5" width="118" height="118" rx="27" stroke={`url(#${rimId})`} strokeWidth="2" />

      <path
        d="M34 30C34 27.7909 35.7909 26 38 26H62C83.5391 26 98 40.4609 98 62C98 83.5391 83.5391 98 62 98H38C35.7909 98 34 96.2091 34 94V30ZM50 41V83H61.5C74.2 83 82 74.6 82 62C82 49.4 74.2 41 61.5 41H50Z"
        fill="#ffffff"
      />

      <circle cx="88" cy="88" r="21" fill="#0f172a" />
      <circle cx="88" cy="88" r="16.5" fill={`url(#${accentId})`} />
      <path
        d="M83.2 86V82.5C83.2 79.85 85.35 77.7 88 77.7C90.65 77.7 92.8 79.85 92.8 82.5V86"
        stroke="#ffffff"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <rect x="80.5" y="85.5" width="15" height="11.5" rx="3" fill="#ffffff" />
      <circle cx="88" cy="91.2" r="1.7" fill="#2563eb" />
    </svg>
  );
};
