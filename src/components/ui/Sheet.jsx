import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/**
 * Sage bottom sheet / modal. Rendered via portal so the canvas transform
 * never affects it.
 */
export default function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  variant = "sheet",
  className = "",
  style,
  hideClose = false,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={`mpl-sheet-root ${variant}`}
      data-mpl-overlay="open"
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === "string" ? title : "Dialog"}
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="mpl-sheet-backdrop" onPointerDown={onClose} />
      <div className={`mpl-sheet ${className}`} style={style}>
        {variant === "sheet" ? <div className="mpl-sheet-grip" /> : null}
        {(title || !hideClose) && (
          <header className="mpl-sheet-head">
            <div className="mpl-sheet-titles">
              {title ? <h2 className="mpl-sheet-title">{title}</h2> : <span />}
              {subtitle ? <p className="mpl-sheet-subtitle">{subtitle}</p> : null}
            </div>
            {!hideClose && (
              <button
                type="button"
                className="mpl-iconbtn ghost sm"
                aria-label="Close"
                onClick={onClose}
              >
                <X size={18} />
              </button>
            )}
          </header>
        )}
        <div className="mpl-sheet-scroll">{children}</div>
        {footer ? <footer className="mpl-sheet-foot">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
