import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AudioLines, Search, X } from "lucide-react";
import Sheet from "../ui/Sheet";
import { WIDGET_META } from "../../lib/widgets";
import {
  getWidgetActivity,
  getWidgetActivityVersion,
  subscribeWidgetActivity,
} from "../../lib/widgetActivity";

export default function WidgetSearchSheet({ open, onClose, widgets = [], onSelect }) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const itemRefs = useRef(new Map());
  const activityVersion = useSyncExternalStore(
    subscribeWidgetActivity,
    getWidgetActivityVersion,
    getWidgetActivityVersion,
  );

  const runningCount = useMemo(
    () =>
      widgets.reduce(
        (count, widget) =>
          count + (getWidgetActivity(widget.id).running ? 1 : 0),
        0,
      ),
    // activityVersion invalidates the memo whenever a widget changes state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [widgets, activityVersion],
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
  }, [open]);

  const typeCounts = useMemo(() => {
    const counts = new Map();
    for (const widget of widgets) {
      counts.set(widget.type, (counts.get(widget.type) || 0) + 1);
    }
    return counts;
  }, [widgets]);

  const typeIndexes = useMemo(() => {
    const seen = new Map();
    const indexes = new Map();
    for (const widget of widgets) {
      const next = (seen.get(widget.type) || 0) + 1;
      seen.set(widget.type, next);
      indexes.set(widget.id, next);
    }
    return indexes;
  }, [widgets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoreWidget = (widget) => {
      const name = widget.type.toLowerCase();
      const meta = WIDGET_META[widget.type];
      const category = (meta?.category || "").toLowerCase();
      const description = (meta?.description || "").toLowerCase();
      if (!q) return 0;
      if (name === q) return 0;
      if (name.startsWith(q)) return 1;
      if (name.split(/[^a-z0-9]+/).some((token) => token.startsWith(q))) {
        return 2;
      }
      if (name.includes(q)) return 3;
      if (category === q) return 10;
      if (category.split(/[^a-z0-9]+/).some((token) => token.startsWith(q))) {
        return 11;
      }
      if (category.includes(q)) return 12;
      if (description.includes(q)) return 20;
      return Infinity;
    };
    const scored = [];
    for (const widget of widgets) {
      const score = scoreWidget(widget);
      if (Number.isFinite(score)) scored.push({ widget, score });
    }
    scored.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const nameCompare = a.widget.type.localeCompare(b.widget.type);
      if (nameCompare !== 0) return nameCompare;
      return (b.widget.zIndex || 0) - (a.widget.zIndex || 0);
    });
    return scored.map((entry) => entry.widget);
  }, [query, widgets]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const active = filtered[activeIndex];
    if (!active) return;
    itemRefs.current.get(active.id)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, filtered]);

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length ? (index + 1) % filtered.length : 0,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) =>
        filtered.length ? (index - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[activeIndex] || filtered[0];
      if (target) {
        onSelect?.(target.id);
      }
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Find a widget"
      subtitle="Search your canvas and jump straight to a widget."
      footer={
        <div
          className="palette-foot-hint"
          style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}
        >
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>Enter</kbd> jump &amp; center
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
          <span style={{ marginLeft: "auto" }}>
            {runningCount > 0 ? `${runningCount} running · ` : ""}
            {widgets.length} widget{widgets.length === 1 ? "" : "s"} on canvas
          </span>
        </div>
      }
    >
      <div className="palette-search">
        <Search size={16} />
        <input
          type="search"
          className="mpl-input"
          placeholder="Search by widget name, then category…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Search widgets on the canvas"
          autoFocus
        />
        {query ? (
          <button
            type="button"
            className="palette-search-clear"
            aria-label="Clear search"
            onClick={() => setQuery("")}
          >
            <X size={15} />
          </button>
        ) : null}
      </div>

      {widgets.length === 0 ? (
        <div className="jump-empty">
          <Search size={24} />
          <p>
            Your canvas is empty. Add a widget first with{" "}
            <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd>.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="jump-empty">
          <Search size={24} />
          <p>
            No widgets match “{query}”. Try another name or category.
          </p>
        </div>
      ) : (
        <div className="jump-list" role="listbox" aria-label="Widgets on canvas">
          {filtered.map((widget, index) => {
            const meta = WIDGET_META[widget.type];
            const Icon = meta?.icon;
            const total = typeCounts.get(widget.type) || 1;
            const number = typeIndexes.get(widget.id) || 1;
            const active = index === activeIndex;
            const activity = getWidgetActivity(widget.id);
            return (
              <button
                key={widget.id}
                ref={(node) => {
                  if (node) itemRefs.current.set(widget.id, node);
                  else itemRefs.current.delete(widget.id);
                }}
                type="button"
                role="option"
                aria-selected={active}
                className={`jump-item ${active ? "active" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => onSelect?.(widget.id)}
              >
                <span
                  className="jump-icon"
                  style={{ "--tint": meta?.tint || "var(--sage)" }}
                >
                  {Icon ? <Icon size={16} strokeWidth={2.3} /> : null}
                </span>
                <span className="jump-titles">
                  <span className="jump-name">
                    {widget.type}
                    {total > 1 ? ` · #${number}` : ""}
                  </span>
                  <span className="jump-meta">
                    {meta?.category || "Widget"}
                    {widget.collapsed ? " · collapsed" : ""}
                  </span>
                </span>
                {activity.running || activity.sound ? (
                  <span className="jump-states">
                    {activity.running ? (
                      <span
                        className="jump-state running"
                        title="Actively running"
                      >
                        <span className="jump-state-dot" aria-hidden="true" />
                        Running
                      </span>
                    ) : null}
                    {activity.sound ? (
                      <span
                        className="jump-state sound"
                        title="Producing or listening to sound"
                      >
                        <AudioLines size={11} strokeWidth={2.6} />
                        Sound
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {active ? <span className="jump-enter">↵</span> : null}
              </button>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}
