import React, { useId } from "react";

export default function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  format,
  hideValue = false,
  ariaLabel,
  disabled = false,
  className = "",
}) {
  const id = useId();
  const numericValue = Number.isFinite(Number(value)) ? Number(value) : min;
  const pct = max > min ? ((numericValue - min) / (max - min)) * 100 : 0;
  const clampedPct = Math.max(0, Math.min(100, pct));
  const display = format ? format(numericValue) : String(numericValue);

  return (
    <div className={`mpl-slider ${className}`}>
      {(label || !hideValue) && (
        <div className="mpl-slider-head">
          {label ? (
            <label className="mpl-slider-label" htmlFor={id}>
              {label}
            </label>
          ) : (
            <span />
          )}
          {!hideValue ? <span className="mpl-slider-val">{display}</span> : null}
        </div>
      )}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={numericValue}
        disabled={disabled}
        aria-label={ariaLabel || label}
        onChange={(event) => onChange?.(Number(event.target.value))}
        style={{ "--pct": `${clampedPct}%` }}
      />
    </div>
  );
}
