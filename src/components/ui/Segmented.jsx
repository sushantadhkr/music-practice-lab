import React from "react";

export default function Segmented({
  options = [],
  value,
  onChange,
  ariaLabel,
  size = "md",
  className = "",
  full = true,
}) {
  return (
    <div
      className={`mpl-seg ${size === "sm" ? "sm" : ""} ${className}`}
      role="group"
      aria-label={ariaLabel}
      style={full ? undefined : { width: "fit-content" }}
    >
      {options.map((raw) => {
        const opt = typeof raw === "object" ? raw : { value: raw, label: String(raw) };
        const active = opt.value === value;
        const Icon = opt.icon;
        return (
          <button
            key={String(opt.value)}
            type="button"
            className={active ? "on" : ""}
            aria-pressed={active}
            title={opt.title || opt.label}
            disabled={opt.disabled}
            onClick={() => {
              if (!active) onChange?.(opt.value);
            }}
          >
            {Icon ? <Icon size={13} /> : null}
            {opt.label ? <span>{opt.label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
