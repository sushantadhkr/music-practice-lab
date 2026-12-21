import React from "react";
import { Minus, Plus } from "lucide-react";

export default function Stepper({
  value,
  min = -Infinity,
  max = Infinity,
  step = 1,
  onChange,
  format,
  label,
  ariaLabel,
  size = "md",
  className = "",
  disabled = false,
}) {
  const numeric = Number.isFinite(Number(value)) ? Number(value) : 0;
  const clamp = (next) => Math.min(max, Math.max(min, next));
  const display = format ? format(numeric) : String(numeric);

  return (
    <div
      className={`mpl-stepper ${size === "sm" ? "sm" : ""} ${className}`}
      role="group"
      aria-label={ariaLabel || label}
    >
      <button
        type="button"
        aria-label={`Decrease ${ariaLabel || label || "value"}`}
        disabled={disabled || numeric <= min}
        onClick={() => onChange?.(clamp(numeric - step))}
      >
        <Minus size={16} strokeWidth={2.5} />
      </button>
      <span className="mpl-stepper-value" aria-live="off">
        {display}
      </span>
      <button
        type="button"
        aria-label={`Increase ${ariaLabel || label || "value"}`}
        disabled={disabled || numeric >= max}
        onClick={() => onChange?.(clamp(numeric + step))}
      >
        <Plus size={16} strokeWidth={2.5} />
      </button>
    </div>
  );
}
