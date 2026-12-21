import React from "react";

export default function Switch({
  label,
  checked,
  onChange,
  description,
  icon: Icon,
  disabled = false,
  className = "",
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      disabled={disabled}
      className={`mpl-switch-row ${className}`}
      onClick={() => onChange?.(!checked)}
    >
      <span className="mpl-switch-label">
        {Icon ? <Icon size={15} /> : null}
        <span>
          {label}
          {description ? (
            <span
              style={{
                display: "block",
                fontSize: 10.5,
                fontWeight: 500,
                color: "var(--muted)",
                marginTop: 1,
              }}
            >
              {description}
            </span>
          ) : null}
        </span>
      </span>
      <span className={`mpl-switch ${checked ? "on" : ""}`} aria-hidden="true" />
    </button>
  );
}
