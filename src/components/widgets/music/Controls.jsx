import React from "react";

export const Toggle = ({ label, checked, onChange }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-xs font-medium text-gray-700 dark:text-gray-200">
      {label}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        checked ? "bg-blue-600" : "bg-gray-300 dark:bg-gray-600"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  </div>
);

export const RadioGroup = ({
  label,
  value,
  options,
  onChange,
  columns = 2,
}) => (
  <fieldset>
    <legend className="mb-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
      {label}
    </legend>
    <div
      className={`grid gap-1 ${
        columns === 1 ? "grid-cols-1" : "grid-cols-2"
      }`}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-xs transition-colors ${
              checked
                ? "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                : "text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            }`}
          >
            <input
              type="radio"
              name={`${label}-${option.value}`}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className="accent-blue-600"
            />
            <span className="font-medium">{option.label}</span>
          </label>
        );
      })}
    </div>
  </fieldset>
);

export const SettingsShell = ({ title = "Settings", onClose, children }) => (
  <div className="rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
    <div className="mb-2 flex items-center justify-between">
      <span className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {title}
      </span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="rounded p-0.5 text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      )}
    </div>
    <div className="space-y-3">{children}</div>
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
    className={`flex h-9 w-full items-center justify-center rounded-md text-xs font-bold tracking-wide transition-colors ${
      active
        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
        : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
    } disabled:cursor-not-allowed disabled:opacity-40`}
  >
    {glyph}
  </button>
);
