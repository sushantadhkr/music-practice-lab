import React, { useEffect, useRef, useState } from "react";
import {
  AppWindow,
  Download,
  Ellipsis,
  GalleryHorizontal,
  Github,
  Lightbulb,
  Maximize,
  Moon,
  PanelsTopLeft,
  Plus,
  Search,
  Sun,
  Upload,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { toast } from "../../lib/toast";
import BrandMark from "./BrandMark";

const VIEW_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "compact", label: "Compact" },
  { value: "full", label: "Full" },
];

export default function Header({
  onAddWidget,
  onFindWidget,
  onExport,
  onImport,
  onFitAll,
  onOpenFeature,
  onInstall,
  canInstall = false,
  viewMode = "auto",
  isCompact = false,
  isMobile = false,
  onSetViewMode,
}) {
  const { isDark, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => {
      if (menuWrapRef.current?.contains(event.target)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleImportFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) {
          toast("That file doesn't contain a widget layout.", "error");
          return;
        }
        onImport?.(parsed);
      } catch {
        toast("Could not read that JSON file.", "error");
      }
    };
    reader.onerror = () => toast("Could not open that file.", "error");
    reader.readAsText(file);
    setMenuOpen(false);
  };

  const handleExportClick = () => {
    onExport?.();
    setMenuOpen(false);
  };

  const handleFit = () => {
    onFitAll?.();
    setMenuOpen(false);
  };

  const handleFeature = () => {
    setMenuOpen(false);
    onOpenFeature?.();
  };

  const handleAddFromMenu = () => {
    setMenuOpen(false);
    onAddWidget?.();
  };

  const handleFindFromMenu = () => {
    setMenuOpen(false);
    onFindWidget?.();
  };

  const handleInstall = () => {
    setMenuOpen(false);
    onInstall?.();
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">
          <BrandMark size={38} />
        </span>
        <div>
          <h1>Music Practice Lab</h1>
          <p>Your practice canvas</p>
        </div>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className="top-round desktop-only"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Light mode" : "Dark mode"}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          className="soft-add desktop-only"
          onClick={onAddWidget}
          title="Add widget (Ctrl/⌘ K)"
        >
          <Plus size={17} strokeWidth={2.5} />
          <span>Add widget</span>
        </button>
        <button
          type="button"
          className="top-round mobile-only top-search-btn"
          onClick={onFindWidget}
          aria-label="Find widget"
          title="Find widget (/)"
        >
          <Search size={18} />
          <span className="top-round-key" aria-hidden="true">
            /
          </span>
        </button>
        <button
          type="button"
          className="top-round mobile-only"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        <div className="menu-wrap" ref={menuWrapRef}>
          <button
            type="button"
            className="top-round"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Open menu"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <Ellipsis size={19} />
          </button>
          {menuOpen && (
            <div className="top-menu" role="menu">
              <button type="button" role="menuitem" onClick={handleAddFromMenu}>
                <Plus size={15} className="menu-item-icon" />
                Add widget
                <kbd>⌘K</kbd>
              </button>
              <button type="button" role="menuitem" onClick={handleFindFromMenu}>
                <Search size={15} className="menu-item-icon" />
                Find widget
                <kbd>/</kbd>
              </button>
              {!isCompact ? (
                <button type="button" role="menuitem" onClick={handleFit}>
                  <Maximize size={15} className="menu-item-icon" />
                  Fit all widgets
                </button>
              ) : null}
              <div className="top-menu-view">
                <div className="top-menu-view-head">
                  <span className="menu-item-icon">
                    {isCompact ? (
                      <GalleryHorizontal size={15} />
                    ) : (
                      <PanelsTopLeft size={15} />
                    )}
                  </span>
                  <span>View</span>
                  <span className="view-mode-state">
                    {isCompact ? "Compact" : "Full canvas"}
                  </span>
                </div>
                <div
                  className="view-mode-options"
                  role="group"
                  aria-label="View mode"
                >
                  {VIEW_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`view-mode-option ${
                        viewMode === option.value ? "active" : ""
                      }`}
                      onClick={() => {
                        onSetViewMode?.(option.value);
                        setMenuOpen(false);
                      }}
                      aria-pressed={viewMode === option.value}
                      title={
                        option.value === "auto"
                          ? "Compact on phones, full canvas on larger screens"
                          : option.value === "compact"
                            ? "One widget at a time with swipe navigation"
                            : "Infinite canvas with free arrangement"
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <p className="view-mode-hint">
                  {viewMode === "auto"
                    ? isMobile
                      ? "Auto: compact on this phone"
                      : "Auto: full canvas on this screen"
                    : viewMode === "compact"
                      ? "Compact: swipe one widget at a time"
                      : "Full: free canvas, drag and zoom"}
                </p>
              </div>
              {canInstall ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleInstall}
                >
                  <AppWindow size={15} className="menu-item-icon" />
                  Install app
                </button>
              ) : null}
              <div className="menu-sep" />
              <button type="button" role="menuitem" onClick={handleExportClick}>
                <Download size={15} className="menu-item-icon" />
                Export layout
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  fileInputRef.current?.click();
                }}
              >
                <Upload size={15} className="menu-item-icon" />
                Import layout
              </button>
              <div className="menu-sep" />
              <button type="button" role="menuitem" onClick={toggleTheme}>
                {isDark ? (
                  <Sun size={15} className="menu-item-icon" />
                ) : (
                  <Moon size={15} className="menu-item-icon" />
                )}
                {isDark ? "Light mode" : "Dark mode"}
              </button>
              <button type="button" role="menuitem" onClick={handleFeature}>
                <Lightbulb size={15} className="menu-item-icon" />
                Request a feature
              </button>
              <a
                href="https://github.com/sushantadhkr"
                target="_blank"
                rel="noreferrer"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
              >
                <Github size={15} className="menu-item-icon" />
                GitHub
              </a>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            onChange={handleImportFile}
          />
        </div>
      </div>
    </header>
  );
}
