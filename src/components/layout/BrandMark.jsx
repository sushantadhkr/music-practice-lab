import React from "react";

/**
 * The Music Practice Lab mark: a hand-drawn lowercase “m” (music + practice)
 * inside a soft sage stamp, with a single clay note dot. It is intentionally
 * typographic and slightly irregular rather than a generic soundwave.
 */
export default function BrandMark({ size = 40, className = "" }) {
  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Music Practice Lab"
    >
      <rect x="1.5" y="1.5" width="37" height="37" rx="12.5" fill="#274638" />
      <rect
        x="4.75"
        y="4.75"
        width="30.5"
        height="30.5"
        rx="9.75"
        fill="none"
        stroke="#f9f7ee"
        strokeOpacity="0.16"
        strokeWidth="1"
      />
      <path
        d="M10.5 27.2V18.4c0-3.15 2.05-5.3 4.85-5.3 2.35 0 3.95 1.5 4.35 3.75.45-2.25 2.05-3.75 4.4-3.75 2.8 0 4.8 2.15 4.8 5.3v8.8"
        fill="none"
        stroke="#f9f7ee"
        strokeWidth="3.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30.6" cy="10.4" r="2.55" fill="#d68f74" />
      <path
        d="M30.6 12.95v4.1"
        fill="none"
        stroke="#d68f74"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.75"
      />
    </svg>
  );
}
