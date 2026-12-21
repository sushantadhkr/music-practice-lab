import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Eraser } from "lucide-react";
import { IconButton } from "../ui/Button";
import { toast } from "../../lib/toast";

export default function Note({ text: textProp, onUpdateWidgetProps }) {
  const [text, setText] = useState(() =>
    typeof textProp === "string" ? textProp : "",
  );
  const [status, setStatus] = useState("saved");
  const timerRef = useRef(null);

  // Debounced autosave.
  useEffect(() => {
    const timer = setTimeout(() => {
      onUpdateWidgetProps?.({ text });
      setStatus("saved");
    }, 450);
    timerRef.current = timer;
    return () => clearTimeout(timer);
  }, [text, onUpdateWidgetProps]);

  const stats = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    return { words, chars: text.length };
  }, [text]);

  const handleChange = (event) => {
    setText(event.target.value);
    setStatus("saving");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Note copied to clipboard", "success");
    } catch {
      toast("Clipboard unavailable", "error");
    }
  };

  const handleDownload = () => {
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "practice-note.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 800);
  };

  const handleClear = () => {
    if (!text) return;
    setText("");
    setStatus("saving");
  };

  return (
    <div
      className="w-body"
      style={{ height: "100%", gap: 9 }}
    >
      <textarea
        className="mpl-input note-area"
        value={text}
        onChange={handleChange}
        placeholder="Jot down what to practice, a tricky bar, a tuning note…"
        aria-label="Practice note"
        rows={14}
        spellCheck
      />
      <div className="w-between" style={{ gap: 6 }}>
        <div className="w-row" style={{ gap: 6, minWidth: 0 }}>
          <span className="w-badge" title="Autosave status">
            {status === "saved" ? <Check size={11} /> : null}
            {status === "saved" ? "Saved" : "Saving…"}
          </span>
          <span className="w-help" style={{ whiteSpace: "nowrap" }}>
            {stats.words}w · {stats.chars}c
          </span>
        </div>
        <div className="w-row" style={{ gap: 2 }}>
          <IconButton
            size="xs"
            variant="ghost"
            label="Clear note"
            onClick={handleClear}
            disabled={!text}
          >
            <Eraser size={14} />
          </IconButton>
          <IconButton
            size="xs"
            variant="ghost"
            label="Copy note"
            onClick={handleCopy}
            disabled={!text}
          >
            <Copy size={14} />
          </IconButton>
          <IconButton
            size="xs"
            variant="ghost"
            label="Download note"
            onClick={handleDownload}
            disabled={!text}
          >
            <Download size={14} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
