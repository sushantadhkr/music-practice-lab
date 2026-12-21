import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import scalesData from "../../data/scales.json";
import { playMidiNote } from "../../lib/audio";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";
import {
  FLAT_KEYS,
  FLAT_NAMES,
  INTERVAL_OFFSETS,
  INSTRUMENTS,
  ROOTS,
  SCALE_INSTRUMENT_KEYS,
  SHARP_NAMES,
  buildPianoNotes,
  buildScaleData,
  pitchClass,
  toAsciiKey,
} from "../../lib/music";
import { SCALE_LIBRARY } from "../../lib/theory";
import Fretboard from "./music/Fretboard";
import PianoKeyboard from "./music/PianoKeyboard";

const DEF_BY_NAME = new Map((scalesData.defs || []).map((def) => [def.name, def]));
const LABEL_BY_DEF = new Map(SCALE_LIBRARY.map((item) => [item.def, item.label]));
const DEF_BY_LABEL = new Map(SCALE_LIBRARY.map((item) => [item.label, item.def]));
const ALL_SUFFIXES = [
  ...new Set([...DEF_BY_NAME.keys(), ...DEF_BY_LABEL.keys()]),
].sort((a, b) => b.length - a.length);
const INSTRUMENT_OPTIONS = SCALE_INSTRUMENT_KEYS.map((key) => ({
  value: key,
  label: INSTRUMENTS[key].label,
}));

function displayRoot(root) {
  return String(root || "").replace("#", "♯");
}

function scaleLabel(scaleName) {
  return LABEL_BY_DEF.get(scaleName) || scaleName;
}

function normalizeRoot(raw) {
  if (typeof raw !== "string") return null;
  const first = raw.split("/")[0].trim().replace("♯", "#");
  if (!first) return null;
  if (ROOTS.includes(first)) return first;
  const pc = pitchClass(first);
  const found = ROOTS.find((root) => pitchClass(root) === pc);
  return found || null;
}

function parseScaleEntry(entry) {
  if (!entry || typeof entry !== "string") return null;
  const trimmed = entry.trim();
  for (const suffix of ALL_SUFFIXES) {
    if (!trimmed.endsWith(` ${suffix}`)) continue;
    const rootPart = trimmed.slice(0, -(suffix.length + 1)).trim();
    const root = normalizeRoot(rootPart);
    const scaleName = DEF_BY_NAME.has(suffix)
      ? suffix
      : DEF_BY_LABEL.get(suffix);
    if (root && scaleName && DEF_BY_NAME.has(scaleName)) {
      return { root, scaleName };
    }
  }
  return null;
}

function buildScaleNotes(root, scaleName) {
  const def = DEF_BY_NAME.get(scaleName);
  if (!def) return [];
  const rootPc = pitchClass(root);
  const useFlats =
    FLAT_KEYS.has(toAsciiKey(root)) || String(root).includes("♭");
  const names = useFlats ? FLAT_NAMES : SHARP_NAMES;
  return (def.intervals || ["R", "M2", "M3", "P4", "P5", "M6", "M7"]).map(
    (interval) => ({
      interval,
      note: names[(rootPc + (INTERVAL_OFFSETS[interval] ?? 0)) % 12],
    }),
  );
}

const SCALE_ROOTS = ROOTS;

export default function RandomScaleGenerator({
  root: rootProp,
  scaleName: scaleNameProp,
  instrument: instrumentProp,
  history: historyProp,
  onSharedChange,
  onOpenExplorer,
  onUpdateWidgetProps,
}) {
  const [history, setHistory] = useState(() =>
    Array.isArray(historyProp)
      ? historyProp.filter((item) => typeof item === "string").slice(0, 8)
      : [],
  );
  const [activeDegree, setActiveDegree] = useState(-1);
  const [playingDir, setPlayingDir] = useState(null);
  useWidgetActivity({ running: Boolean(playingDir), sound: Boolean(playingDir) });
  const timersRef = useRef([]);
  const playingRef = useRef(false);

  const root = normalizeRoot(rootProp) || "C";
  const scaleName = DEF_BY_NAME.has(scaleNameProp) ? scaleNameProp : "Major";
  const scaleDef = DEF_BY_NAME.get(scaleName);
  const instrumentKey = SCALE_INSTRUMENT_KEYS.includes(instrumentProp)
    ? instrumentProp
    : "guitar";
  const isPiano = instrumentKey === "piano";

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    clearTimers();
    playingRef.current = false;
    setActiveDegree(-1);
    setPlayingDir(null);
  }, [clearTimers]);

  useEffect(
    () => () => {
      clearTimers();
      playingRef.current = false;
    },
    [clearTimers],
  );

  useEffect(() => {
    onUpdateWidgetProps?.({ history });
  }, [history, onUpdateWidgetProps]);

  const scaleNotes = useMemo(
    () => buildScaleNotes(root, scaleName),
    [root, scaleName],
  );

  const rootPc = pitchClass(root);

  const frettedData = useMemo(() => {
    if (isPiano || !scaleDef) return null;
    return buildScaleData(scaleDef, root, instrumentKey);
  }, [isPiano, scaleDef, root, instrumentKey]);

  const pianoNotes = useMemo(() => {
    if (!isPiano || !scaleDef) return [];
    return buildPianoNotes(scaleDef, root, 2);
  }, [isPiano, scaleDef, root]);

  const activeNotes = useMemo(() => {
    if (activeDegree < 0 || !scaleNotes[activeDegree]) return new Set();
    const offset = INTERVAL_OFFSETS[scaleNotes[activeDegree].interval] ?? 0;
    return new Set([60 + rootPc + offset]);
  }, [activeDegree, rootPc, scaleNotes]);

  const playScale = (direction) => {
    if (scaleNotes.length === 0) return;
    if (playingRef.current) {
      stopPlayback();
      if (playingDir === direction) return;
    }
    const baseMidi = 60 + rootPc;
    const offsets = scaleNotes.map(
      (item) => INTERVAL_OFFSETS[item.interval] ?? 0,
    );
    const ascending = offsets.map((offset) => baseMidi + offset);
    const sequence =
      direction === "down"
        ? [...ascending].reverse()
        : [...ascending, baseMidi + 12];
    const stepMs = 360;
    clearTimers();
    playingRef.current = true;
    setPlayingDir(direction);
    sequence.forEach((midi, index) => {
      const timer = setTimeout(() => {
        playMidiNote(midi, isPiano ? "piano" : instrumentKey, {
          duration: 0.85,
        });
        const noteIndex =
          direction === "down" ? scaleNotes.length - 1 - index : index;
        setActiveDegree(
          index === sequence.length - 1 && direction === "up" ? -1 : noteIndex,
        );
      }, index * stepMs);
      timersRef.current.push(timer);
    });
    const endTimer = setTimeout(() => {
      playingRef.current = false;
      setActiveDegree(-1);
      setPlayingDir(null);
      timersRef.current = [];
    }, sequence.length * stepMs + 160);
    timersRef.current.push(endTimer);
  };

  const applyScale = (nextRoot, nextScaleName, { addToHistory = false } = {}) => {
    if (!nextRoot || !DEF_BY_NAME.has(nextScaleName)) return;
    stopPlayback();
    onSharedChange?.({ root: nextRoot, scaleName: nextScaleName });
    if (addToHistory) {
      const entry = `${nextRoot} ${nextScaleName}`;
      setHistory((prev) =>
        [
          entry,
          ...prev.filter((item) => {
            const parsed = parseScaleEntry(item);
            return !(
              parsed &&
              parsed.root === nextRoot &&
              parsed.scaleName === nextScaleName
            );
          }),
        ].slice(0, 8),
      );
    }
  };

  const generateScale = () => {
    const nextRoot =
      SCALE_ROOTS[Math.floor(Math.random() * SCALE_ROOTS.length)];
    const item =
      SCALE_LIBRARY[Math.floor(Math.random() * SCALE_LIBRARY.length)];
    applyScale(nextRoot, item.def, { addToHistory: true });
  };

  const selectHistory = (entry) => {
    const parsed = parseScaleEntry(entry);
    if (!parsed) return;
    applyScale(parsed.root, parsed.scaleName);
  };

  const handlePlayNote = (midi) => {
    playMidiNote(midi, isPiano ? "piano" : instrumentKey, { duration: 0.9 });
  };

  const instrumentLabel = INSTRUMENTS[instrumentKey]?.label || "Guitar";

  return (
    <div className="w-body">
      <div className="gen-hero lav">
        <span className="gen-kicker">Random scale</span>
        <div className="gen-main">
          {`${displayRoot(root)} ${scaleLabel(scaleName)}`}
        </div>
        <span className="gen-sub">
          {`${scaleNotes.length} notes · tap a degree to hear it`}
        </span>
      </div>

      <div className="scale-notes">
        {scaleNotes.map((item, index) => {
          const midi = 60 + rootPc + (INTERVAL_OFFSETS[item.interval] ?? 0);
          return (
            <button
              key={`${item.interval}-${index}`}
              type="button"
              className={`scale-note ${index === 0 ? "root" : ""} ${
                activeDegree === index ? "active" : ""
              }`}
              onClick={() => {
                playMidiNote(midi, isPiano ? "piano" : instrumentKey, {
                  duration: 1.1,
                });
                setActiveDegree(index);
                setTimeout(
                  () =>
                    setActiveDegree((cur) => (cur === index ? -1 : cur)),
                  380,
                );
              }}
              title={`${item.note} (${item.interval})`}
            >
              {item.note}
              <small>{item.interval}</small>
            </button>
          );
        })}
      </div>

      <div className="w-row" style={{ gap: 8 }}>
        <Button variant="primary" size="lg" grow onClick={generateScale}>
          <Shuffle size={17} />
          Next scale
        </Button>
        {onOpenExplorer ? (
          <Button
            variant="soft"
            size="lg"
            onClick={onOpenExplorer}
            title="Open this scale in the explorer tab"
          >
            <ExternalLink size={16} />
            Explore
          </Button>
        ) : null}
      </div>

      <div className="w-panel field scale-preview">
        <div className="w-between" style={{ marginBottom: 8, gap: 8 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            {instrumentLabel} preview
          </span>
          <Select
            value={instrumentKey}
            onChange={(value) => onSharedChange?.({ instrument: value })}
            options={INSTRUMENT_OPTIONS}
            ariaLabel="Random scale preview instrument"
            size="sm"
            minWidth={106}
          />
        </div>
        {isPiano ? (
          <PianoKeyboard
            notes={pianoNotes}
            octaves={2}
            labelType="intervals"
            colorMode="two"
            activeNotes={activeNotes}
            onPlayNote={handlePlayNote}
          />
        ) : (
          <Fretboard
            data={frettedData}
            labelType="intervals"
            colorMode="two"
            selectedPosition={-1}
            orientation="vertical"
            leftHanded={false}
            activeNotes={activeNotes}
            onPlayNote={handlePlayNote}
          />
        )}
        <p className="w-help" style={{ margin: "8px 0 0" }}>
          The same scale is loaded in the Scale explorer tab — switches and
          instruments stay in sync.
        </p>
      </div>

      <div className="w-grid-2" style={{ gap: 8 }}>
        <Button
          variant="soft"
          onClick={() => playScale("up")}
          title="Play ascending"
        >
          <ArrowUp size={15} />
          {playingDir === "up" ? "Stop" : "Ascending"}
        </Button>
        <Button
          variant="soft"
          onClick={() => playScale("down")}
          title="Play descending"
        >
          <ArrowDown size={15} />
          {playingDir === "down" ? "Stop" : "Descending"}
        </Button>
      </div>

      <div className="w-panel field">
        <div className="w-between" style={{ marginBottom: 7 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Recent scales
          </span>
          {history.length > 0 ? (
            <button
              type="button"
              className="w-chip sm"
              onClick={() => {
                stopPlayback();
                setHistory([]);
              }}
              title="Clear history"
            >
              <RotateCcw size={12} />
              Clear
            </button>
          ) : null}
        </div>
        {history.length === 0 ? (
          <div className="w-help">
            Rolled scales are saved here so you can revisit them.
          </div>
        ) : (
          <div className="note-history">
            {history.map((entry, index) => {
              const parsed = parseScaleEntry(entry);
              const label = parsed
                ? `${displayRoot(parsed.root)} ${scaleLabel(parsed.scaleName)}`
                : entry;
              const active =
                parsed &&
                parsed.root === root &&
                parsed.scaleName === scaleName;
              return (
                <button
                  key={`${entry}-${index}`}
                  type="button"
                  className={`note-chip ${active ? "playing" : ""}`}
                  onClick={() => selectHistory(entry)}
                  title={`Show ${label}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
