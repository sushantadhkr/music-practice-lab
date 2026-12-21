import React from "react";
import { Lightbulb, Plus, Sparkles } from "lucide-react";
import { STARTER_TYPES, WIDGET_META } from "../../lib/widgets";

export default function EmptyState({ onOpenPalette, onAddWidget, onOpenFeature }) {
  const quickTypes = [...STARTER_TYPES, "Tuner", "Looper", "Chords"];
  return (
    <div className="empty-state">
      <div className="empty-card">
        <div className="empty-art">
          <Sparkles size={28} strokeWidth={2} />
        </div>
        <h2>Your practice canvas is empty</h2>
        <p>
          Build a calm little studio. Add a metronome, a drone, ear training or a
          looper, then drag, resize and arrange them freely on the canvas.
        </p>

        <div className="empty-quick" aria-label="Quick add widgets">
          {quickTypes.map((type) => {
            const meta = WIDGET_META[type];
            if (!meta) return null;
            const Icon = meta.icon;
            return (
              <button
                key={type}
                type="button"
                className="empty-chip"
                onClick={() => onAddWidget(type)}
                style={{ "--tint": meta.tint }}
              >
                <span className="empty-chip-icon">
                  <Icon size={13} strokeWidth={2.4} />
                </span>
                {type}
              </button>
            );
          })}
        </div>

        <div className="w-row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="mpl-btn primary lg" onClick={onOpenPalette}>
            <Plus size={18} />
            Open widget palette
          </button>
          <button type="button" className="mpl-btn ghost" onClick={onOpenFeature}>
            <Lightbulb size={16} />
            Request a feature
          </button>
        </div>
        <p className="w-help" style={{ marginTop: 14 }}>
          Tip: press <kbd className="mpl-kbd" style={{ opacity: 0.75 }}>⌘K</kbd> or{" "}
          <kbd className="mpl-kbd" style={{ opacity: 0.75 }}>Ctrl K</kbd> any time to open
          the palette.
        </p>
      </div>
    </div>
  );
}
