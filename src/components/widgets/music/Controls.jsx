import React from "react";
import { X } from "lucide-react";
import { IconButton } from "../../ui/Button";
import Switch from "../../ui/Switch";

export const Toggle = ({ label, checked, onChange }) => (
  <Switch label={label} checked={checked} onChange={onChange} />
);

export const RadioGroup = ({
  label,
  value,
  options,
  onChange,
  columns = 2,
}) => (
  <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <legend className="music-radio-legend">{label}</legend>
    <div className={`music-radio-grid${columns === 1 ? " one" : ""}`}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`music-radio${checked ? " on" : ""}`}
            aria-pressed={checked}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  </fieldset>
);

export const SettingsShell = ({ title = "Settings", onClose, children }) => (
  <div className="music-settings">
    <div className="music-settings-head">
      <span className="w-panel-title">{title}</span>
      {onClose && (
        <IconButton xs variant="ghost" label="Close settings" onClick={onClose}>
          <X size={14} />
        </IconButton>
      )}
    </div>
    <div className="music-settings-body">{children}</div>
  </div>
);

export const ToolbarGlyphButton = ({
  title,
  glyph,
  onClick,
  disabled,
  active,
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    className={`music-glyph${active ? " on" : ""}`}
  >
    {glyph}
  </button>
);
