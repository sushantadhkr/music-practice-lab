import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import Sheet from "../ui/Sheet";
import {
  WIDGET_CATEGORIES,
  WIDGET_META,
  WIDGET_TYPES,
} from "../../lib/widgets";

const ALL = "All";

function cardId(type) {
  return `palette-card-${type.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

export default function AddWidgetSheet({ open, onClose, widgets = [], onAddWidget }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [activeIndex, setActiveIndex] = useState(0);
  const cardRefs = useRef(new Map());

  const existingTypes = useMemo(
    () => new Set(widgets.map((widget) => widget.type)),
    [widgets],
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setCategory(ALL);
    setActiveIndex(0);
  }, [open]);

  const matches = (type) => {
    const meta = WIDGET_META[type];
    if (!meta) return false;
    if (category !== ALL && meta.category !== category) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      type.toLowerCase().includes(q) ||
      meta.category.toLowerCase().includes(q) ||
      meta.description.toLowerCase().includes(q)
    );
  };

  const filteredTypes = WIDGET_TYPES.filter(matches);
  const sections =
    category === ALL
      ? WIDGET_CATEGORIES.map((cat) => ({
          title: cat,
          types: filteredTypes.filter(
            (type) => WIDGET_META[type]?.category === cat,
          ),
        })).filter((section) => section.types.length > 0)
      : [{ title: "", types: filteredTypes }];

  // Widgets already on the canvas cannot be added again, so arrow navigation
  // skips them and lands on the next card that can actually be added.
  const selectableTypes = filteredTypes.filter((type) => {
    const meta = WIDGET_META[type];
    return !(meta?.singleton && existingTypes.has(type));
  });
  const activeType = selectableTypes[activeIndex] || null;

  useEffect(() => {
    if (!open || !activeType) return;
    cardRefs.current.get(activeType)?.scrollIntoView({ block: "nearest" });
  }, [activeType, open]);

  const selectableIndex = (type) => selectableTypes.indexOf(type);

  const moveActive = (delta) => {
    const count = selectableTypes.length;
    if (!count) return;
    setActiveIndex((index) => {
      const current = Math.min(Math.max(index, 0), count - 1);
      return (current + delta + count) % count;
    });
  };

  const addActive = () => {
    const type = selectableTypes[activeIndex] || selectableTypes[0];
    if (type) onAddWidget(type);
  };

  const handleKeyDown = (event) => {
    const target = event.target;
    const onSearch = target instanceof HTMLInputElement;
    const onCard =
      target instanceof Element && Boolean(target.closest(".palette-card"));
    if (!onSearch && !onCard) return;

    if (event.key === "Enter") {
      // A focused card already activates through its native click handler.
      if (onSearch) {
        event.preventDefault();
        addActive();
      }
      return;
    }
    // Keep Left/Right/Home/End available for editing the search text. A linear
    // Up/Down walk still visits every section, and focused cards support the
    // full arrow cluster.
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
    } else if (onCard && event.key === "ArrowRight") {
      event.preventDefault();
      moveActive(1);
    } else if (onCard && event.key === "ArrowLeft") {
      event.preventDefault();
      moveActive(-1);
    } else if (onCard && event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (onCard && event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, selectableTypes.length - 1));
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a widget"
      subtitle="Pick a tool to drop onto your canvas. Drag it anywhere afterwards."
    >
      <div onKeyDown={handleKeyDown}>
        <div className="palette-search">
          <Search size={16} />
          <input
            type="search"
            className="mpl-input"
            placeholder="Search metronome, tuner, chords…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            aria-label="Search widgets"
            aria-activedescendant={activeType ? cardId(activeType) : undefined}
            autoFocus
          />
          {query ? (
            <button
              type="button"
              className="palette-search-clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
              }}
            >
              <X size={15} />
            </button>
          ) : null}
        </div>

        <div className="palette-cats" role="group" aria-label="Widget categories">
          {[ALL, ...WIDGET_CATEGORIES].map((item) => (
            <button
              key={item}
              type="button"
              className={`w-chip sm ${category === item ? "on" : ""}`}
              onClick={() => {
                setCategory(item);
                setActiveIndex(0);
              }}
            >
              {item}
            </button>
          ))}
        </div>

        {filteredTypes.length === 0 ? (
          <div className="palette-no-results">
            <Search size={26} />
            No widgets match “{query}”. Try a different name or category.
          </div>
        ) : (
          sections.map((section) => (
            <div key={section.title || "results"}>
              {section.title ? (
                <h3 className="palette-section-title">{section.title}</h3>
              ) : null}
              <div className="palette-grid">
                {section.types.map((type) => {
                  const meta = WIDGET_META[type];
                  const Icon = meta.icon;
                  const added = Boolean(meta.singleton && existingTypes.has(type));
                  const index = selectableIndex(type);
                  const active = index >= 0 && index === activeIndex;
                  return (
                    <button
                      key={type}
                      ref={(node) => {
                        if (node) cardRefs.current.set(type, node);
                        else cardRefs.current.delete(type);
                      }}
                      id={cardId(type)}
                      type="button"
                      className={`palette-card ${active ? "active" : ""}`}
                      disabled={added}
                      onClick={() => onAddWidget(type)}
                      onMouseEnter={() => {
                        if (index >= 0) setActiveIndex(index);
                      }}
                      onFocus={() => {
                        if (index >= 0) setActiveIndex(index);
                      }}
                      title={added ? `${type} is already on the canvas` : `Add ${type}`}
                    >
                      {added ? (
                        <span className="added">
                          <Check size={9} style={{ display: "inline", marginRight: 2 }} />
                          Added
                        </span>
                      ) : null}
                      <span
                        className="palette-card-icon"
                        style={{ "--tint": meta.tint }}
                      >
                        <Icon size={17} strokeWidth={2.3} />
                      </span>
                      <span className="palette-card-name">{type}</span>
                      <span className="palette-card-desc">{meta.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="palette-foot-hint">
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> navigate
        </span>
        <span>
          <kbd>Enter</kbd> add
        </span>
        <span>
          <kbd>Esc</kbd> close
        </span>
        <span>
          <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> open palette
        </span>
        <span>
          <kbd>/</kbd> find widget
        </span>
        <span>
          <kbd>Space</kbd> metronome
        </span>
        <span>
          <kbd>N</kbd> next note
        </span>
        <span>
          <kbd>T</kbd> timer
        </span>
        <span>
          <kbd>S</kbd> stopwatch
        </span>
        <span>
          <kbd>R</kbd> record
        </span>
        <span>
          <kbd>U</kbd> tuner
        </span>
      </div>
    </Sheet>
  );
}
