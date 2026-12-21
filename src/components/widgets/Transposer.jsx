import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Check, Copy, RotateCcw } from "lucide-react";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import Stepper from "../ui/Stepper";
import { toast } from "../../lib/toast";

const MODE_OPTIONS = [
  { value: "chords", label: "Chords" },
  { value: "notes", label: "Notes" },
];
const NOTATION_OPTIONS = [
  { value: "auto", label: "Auto spelling" },
  { value: "sharps", label: "Sharps (#)" },
  { value: "flats", label: "Flats (b)" },
];
const KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const KEY_OPTIONS = KEYS.map((key) => ({ value: key, label: key }));
const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_MAP = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};
const FLAT_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Gb"]);

function normalizeNote(raw) {
  return String(raw).replace("♯", "#").replace("♭", "b");
}

function pcOf(note) {
  const normalized = normalizeNote(note);
  return NOTE_MAP[normalized] ?? 0;
}

function shiftNote(note, semitones, useFlats) {
  const names = useFlats ? FLAT_NAMES : SHARP_NAMES;
  const pc = (((pcOf(note) + semitones) % 12) + 12) % 12;
  return names[pc];
}

function transposeChordToken(token, semitones, useFlats) {
  const parts = token.split("/");
  const chord = parts[0];
  const match = chord.match(/^([A-G][#b♯♭]?)(.*)$/);
  if (!match) return token;
  const root = shiftNote(match[1], semitones, useFlats);
  const rest = match[2];
  const slash =
    parts.length > 1 && parts[1]
      ? `/${shiftNote(parts[1], semitones, useFlats)}`
      : "";
  return `${root}${rest}${slash}`;
}

const CHORD_RE =
  /(^|[^A-Za-z])([A-G][#b♯♭]?(?:maj7|maj9|m7b5|m7|m9|m11|m13|min7|min|m|dim7|dim|aug|sus2|sus4|sus|add9|add11|6|7|9|11|13|5)?(?:\/[A-G][#b♯♭]?)?)(?![A-Za-z])/g;
const NOTE_RE = /(^|[^A-Za-z])([A-G][#b♯♭]?)(?![A-Za-z])/g;

function transposeText(text, semitones, mode, useFlats) {
  if (!text) return "";
  if (mode === "notes") {
    return text.replace(
      NOTE_RE,
      (full, prefix, note) => `${prefix}${shiftNote(note, semitones, useFlats)}`,
    );
  }
  return text.replace(
    CHORD_RE,
    (full, prefix, chord) =>
      `${prefix}${transposeChordToken(chord, semitones, useFlats)}`,
  );
}

export default function Transposer({
  text: textProp,
  semitones: semitonesProp,
  sourceKey: sourceKeyProp,
  mode: modeProp,
  notation: notationProp,
  onUpdateWidgetProps,
}) {
  const [mode, setMode] = useState(() => (modeProp === "notes" ? "notes" : "chords"));
  const [text, setText] = useState(() =>
    typeof textProp === "string" && textProp.length > 0
      ? textProp
      : "C   Am   F   G",
  );
  const [semitones, setSemitones] = useState(() => {
    const value = Number(semitonesProp);
    return Number.isFinite(value) ? Math.min(12, Math.max(-12, Math.round(value))) : 0;
  });
  const [sourceKey, setSourceKey] = useState(() =>
    KEYS.includes(sourceKeyProp) ? sourceKeyProp : "C",
  );
  const [notation, setNotation] = useState(() =>
    ["auto", "sharps", "flats"].includes(notationProp) ? notationProp : "auto",
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    onUpdateWidgetProps?.({ text, semitones, sourceKey, mode, notation });
  }, [text, semitones, sourceKey, mode, notation, onUpdateWidgetProps]);

  const totalSemitones = ((pcOf(sourceKey) + semitones) % 12 + 12) % 12;
  const targetKey = SHARP_NAMES[totalSemitones];
  const targetDisplay = FLAT_KEYS.has(sourceKey) ||
    notation === "flats" ||
    (notation === "auto" && /[b♭]/.test(text))
    ? FLAT_NAMES[totalSemitones]
    : SHARP_NAMES[totalSemitones];

  const useFlats =
    notation === "flats" ||
    (notation === "auto" &&
      (/[b♭]/.test(text) || FLAT_KEYS.has(sourceKey) || FLAT_KEYS.has(targetKey)));

  const output = useMemo(
    () => transposeText(text, semitones, mode, useFlats),
    [text, semitones, mode, useFlats],
  );

  const copyOutput = async () => {
    if (!output.trim()) return;
    try {
      await navigator.clipboard.writeText(output);
      setCopied(true);
      toast("Transposed text copied");
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast("Clipboard unavailable — select and copy manually.", "error");
    }
  };

  const reset = () => {
    setSemitones(0);
    setSourceKey("C");
    setNotation("auto");
    setCopied(false);
  };

  return (
    <div className="w-body">
      <div className="w-between" style={{ gap: 8 }}>
        <Segmented
          options={MODE_OPTIONS}
          value={mode}
          onChange={setMode}
          ariaLabel="Transpose mode"
          size="sm"
          full={false}
        />
        <div className="trans-key-pill" title="Resulting key">
          <span>{sourceKey}</span>
          <ArrowLeftRight size={12} />
          <strong>{targetDisplay}</strong>
        </div>
      </div>

      <div className="mpl-field">
        <span className="mpl-label">
          {mode === "chords" ? "Chords to transpose" : "Notes to transpose"}
        </span>
        <textarea
          className="mpl-input trans-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={
            mode === "chords"
              ? "Paste a progression, e.g. C | Am | F | G"
              : "Paste note names, e.g. C E G B"
          }
          rows={5}
          aria-label="Text to transpose"
          spellCheck={false}
        />
      </div>

      <div className="w-panel field trans-controls">
        <div className="w-between" style={{ gap: 8 }}>
          <div className="mpl-field">
            <span className="mpl-label" style={{ marginBottom: 4 }}>
              Source key
            </span>
            <Select
              value={sourceKey}
              onChange={setSourceKey}
              options={KEY_OPTIONS}
              ariaLabel="Source key"
              size="sm"
              minWidth={110}
            />
          </div>
          <div className="mpl-field">
            <span className="mpl-label" style={{ marginBottom: 4 }}>
              Semitones
            </span>
            <Stepper
              size="sm"
              value={semitones}
              min={-12}
              max={12}
              onChange={setSemitones}
              format={(value) => `${value > 0 ? "+" : ""}${value} st`}
              ariaLabel="Semitone shift"
            />
          </div>
        </div>
        <div className="w-row" style={{ gap: 6, flexWrap: "wrap" }}>
          {[-5, -2, -1, 1, 2, 5].map((delta) => (
            <button
              key={delta}
              type="button"
              className={`w-chip sm ${semitones === delta ? "on" : ""}`}
              onClick={() => setSemitones(delta)}
            >
              {delta > 0 ? `+${delta}` : delta}
            </button>
          ))}
          <button type="button" className="w-chip sm" onClick={reset} title="Reset transposition">
            <RotateCcw size={12} />
          </button>
        </div>
        <Select
          value={notation}
          onChange={setNotation}
          options={NOTATION_OPTIONS}
          ariaLabel="Accidental spelling"
          size="sm"
        />
      </div>

      <div className="trans-output-wrap">
        <div className="w-between" style={{ marginBottom: 6 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Transposed · {targetDisplay}
          </span>
          <button
            type="button"
            className="w-chip sm"
            onClick={copyOutput}
            disabled={!output.trim()}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="trans-output" aria-live="polite">
          {output || <span className="w-muted">Output appears here…</span>}
        </div>
      </div>
    </div>
  );
}
