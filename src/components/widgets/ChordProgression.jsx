import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Play,
  Shuffle,
  Square,
  Volume2,
} from "lucide-react";
import chordData from "../../data/chords.json";
import { Button, IconButton } from "../ui/Button";
import Select from "../ui/Select";
import Slider from "../ui/Slider";
import Stepper from "../ui/Stepper";
import { playChord } from "../../lib/audio";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";
import { INSTRUMENTS, decodeChordVoicing } from "../../lib/music";
import {
  getDiatonicChordsForKey,
  KEY_OPTIONS,
  MODE_OPTIONS,
} from "../../lib/theory";
import ChordDiagram from "./music/ChordDiagram";

const KEY_CHOICES = KEY_OPTIONS;
const MODE_VALUES = new Set(MODE_OPTIONS.map((option) => option.value));
const INSTRUMENT_OPTIONS = [
  { value: "guitar", label: "Guitar" },
  { value: "piano", label: "Piano" },
  { value: "ukulele", label: "Ukulele" },
  { value: "mandolin", label: "Mandolin" },
  { value: "bass", label: "Bass" },
];
const LABEL_TYPES = ["fingers", "notes", "intervals"];
const LABEL_GLYPHS = {
  fingers: "123",
  notes: "ABC",
  intervals: "IV",
};

const TEMPLATES = {
  Major: [
    [0, 4, 5, 3],
    [0, 5, 3, 4],
    [5, 3, 0, 4],
    [0, 3, 4, 0],
    [0, 5, 1, 4],
    [0, 3, 0, 4],
    [0, 4, 3, 0],
  ],
  Minor: [
    [0, 5, 2, 6],
    [0, 3, 4, 0],
    [0, 6, 5, 6],
    [0, 5, 3, 4],
    [0, 2, 6, 0],
    [0, 5, 2, 3],
  ],
  Dorian: [
    [0, 3, 0, 3],
    [0, 6, 3, 0],
    [0, 3, 6, 3],
    [0, 2, 3, 0],
    [0, 6, 2, 3],
    [0, 4, 3, 0],
  ],
  Phrygian: [
    [0, 1, 0, 1],
    [0, 5, 1, 0],
    [0, 1, 6, 0],
    [0, 3, 1, 0],
    [0, 6, 1, 0],
    [0, 0, 1, 0],
  ],
  Lydian: [
    [0, 1, 0, 1],
    [0, 4, 1, 0],
    [0, 1, 5, 4],
    [0, 5, 1, 0],
    [0, 3, 1, 0],
    [0, 0, 1, 0],
  ],
  Mixolydian: [
    [0, 6, 3, 0],
    [0, 3, 0, 6],
    [0, 6, 3, 4],
    [0, 4, 6, 3],
    [0, 1, 6, 3],
    [0, 6, 0, 3],
  ],
  Locrian: [
    [0, 1, 0, 1],
    [0, 5, 1, 0],
    [0, 1, 5, 0],
    [0, 3, 1, 0],
    [0, 6, 1, 0],
    [0, 0, 1, 0],
  ],
};

const clampSteps = (value) => Math.min(8, Math.max(2, Math.round(Number(value) || 4)));
const displayKey = (key) => key.replace("#", "♯");

const normalizeMode = (modeProp, qualityProp) => {
  if (MODE_VALUES.has(modeProp)) return modeProp;
  if (qualityProp === "Minor") return "Minor";
  if (qualityProp === "Major") return "Major";
  if (typeof modeProp === "string") {
    const found = MODE_OPTIONS.find(
      (item) =>
        item.value.toLowerCase() === modeProp.toLowerCase() ||
        item.label.toLowerCase() === modeProp.toLowerCase(),
    );
    if (found) return found.value;
  }
  return "Major";
};

const normalizeDegrees = (value, steps) => {
  if (!Array.isArray(value)) return null;
  const cleaned = value
    .slice(0, steps)
    .map((degree) => Number(degree))
    .filter((degree) => Number.isInteger(degree) && degree >= 0 && degree <= 6);
  if (cleaned.length !== steps) return null;
  return cleaned;
};

function makeDegrees(mode, steps, extendFrom = null) {
  const templates = TEMPLATES[mode] || TEMPLATES.Major;
  if (extendFrom) {
    const seq = [...extendFrom];
    const start = Math.floor(Math.random() * templates.length);
    let offset = 0;
    while (seq.length < steps) {
      const template = templates[(start + offset) % templates.length];
      for (const degree of template) {
        if (seq.length >= steps) break;
        seq.push(degree);
      }
      offset += 1;
    }
    return seq.slice(0, steps);
  }
  const start = Math.floor(Math.random() * templates.length);
  const seq = [];
  let offset = 0;
  while (seq.length < steps) {
    const template = templates[(start + offset) % templates.length];
    for (const degree of template) {
      if (seq.length >= steps) break;
      seq.push(degree);
    }
    offset += 1;
  }
  return seq.slice(0, steps);
}

export default function ChordProgression({
  keyRoot: keyProp,
  quality: qualProp,
  mode: modeProp,
  steps: stepsProp,
  degrees: degreesProp,
  progressionInstrument: instrumentProp,
  instrument: legacyInstrumentProp,
  tempo: tempoProp,
  onUpdateWidgetProps,
  onOpenInLibrary,
}) {
  const initialSteps = clampSteps(stepsProp ?? 4);
  const [keyRoot, setKeyRoot] = useState(() =>
    KEY_CHOICES.includes(keyProp) ? keyProp : "C",
  );
  const [mode, setMode] = useState(() => normalizeMode(modeProp, qualProp));
  const [steps, setSteps] = useState(initialSteps);
  const [degrees, setDegrees] = useState(() => {
    const restored = normalizeDegrees(degreesProp, initialSteps);
    if (restored) return restored;
    return makeDegrees(normalizeMode(modeProp, qualProp), initialSteps);
  });
  const [instrument, setInstrument] = useState(() => {
    const preferred = instrumentProp ?? legacyInstrumentProp;
    return INSTRUMENT_OPTIONS.some((item) => item.value === preferred)
      ? preferred
      : "guitar";
  });
  const [tempo, setTempo] = useState(() => {
    const value = Number(tempoProp);
    return Number.isFinite(value) ? Math.min(180, Math.max(50, value)) : 90;
  });
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  useWidgetActivity({ running: isPlaying, sound: isPlaying });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [voicingIndex, setVoicingIndex] = useState(0);
  const [labelType, setLabelType] = useState("fingers");
  const timersRef = useRef([]);
  const previewTimerRef = useRef(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    clearTimers();
    setIsPlaying(false);
    setPlayingIndex(-1);
  }, [clearTimers]);

  const diatonic = useMemo(
    () => getDiatonicChordsForKey(keyRoot, mode),
    [keyRoot, mode],
  );

  const chords = useMemo(
    () =>
      degrees.map((degree, index) => ({
        ...diatonic[degree],
        degree,
        index,
      })),
    [diatonic, degrees],
  );

  const chordsRef = useRef(chords);
  chordsRef.current = chords;

  useEffect(() => {
    onUpdateWidgetProps?.({
      keyRoot,
      mode,
      quality: mode,
      steps,
      degrees,
      progressionInstrument: instrument,
      tempo,
    });
  }, [
    keyRoot,
    mode,
    steps,
    degrees,
    instrument,
    tempo,
    onUpdateWidgetProps,
  ]);

  // Stop audio scheduling whenever the progression changes.
  useEffect(() => {
    stopPlayback();
    setSelectedIndex((prev) =>
      Math.min(prev, Math.max(0, chords.length - 1)),
    );
  }, [chords, stopPlayback]);

  useEffect(
    () => () => {
      clearTimers();
    },
    [clearTimers],
  );

  const safeSelectedIndex = chords.length
    ? Math.min(selectedIndex, chords.length - 1)
    : 0;
  const selectedChord = chords[safeSelectedIndex] || null;
  const shapeInstrument = instrument === "piano" ? "guitar" : instrument;
  const shapeKey = selectedChord
    ? `${selectedChord.rootKey}|${selectedChord.chordType}`
    : "";
  const previousShapeKeyRef = useRef(shapeKey);
  useEffect(() => {
    if (previousShapeKeyRef.current !== shapeKey) {
      previousShapeKeyRef.current = shapeKey;
      setVoicingIndex(0);
    }
  }, [shapeKey]);

  const shapeData = useMemo(() => {
    if (!selectedChord) {
      return { instrument: shapeInstrument, voicings: [], fallback: false };
    }
    const key = `${selectedChord.rootKey}|${selectedChord.chordType}`;
    const primary = chordData.voicings[shapeInstrument]?.[key]?.v || [];
    if (primary.length > 0) {
      return { instrument: shapeInstrument, voicings: primary, fallback: false };
    }
    const fallback = chordData.voicings.guitar?.[key]?.v || [];
    return {
      instrument: "guitar",
      voicings: fallback,
      fallback: shapeInstrument !== "guitar",
    };
  }, [selectedChord, shapeInstrument]);

  const safeVoicingIndex = shapeData.voicings.length
    ? Math.min(voicingIndex, shapeData.voicings.length - 1)
    : 0;

  const shape = useMemo(() => {
    if (!selectedChord || shapeData.voicings.length === 0) return null;
    return decodeChordVoicing(
      shapeData.instrument,
      shapeData.voicings[safeVoicingIndex],
      selectedChord.rootName,
    );
  }, [selectedChord, shapeData, safeVoicingIndex]);

  const generate = () => {
    stopPlayback();
    setSelectedIndex(0);
    setDegrees(makeDegrees(mode, steps));
  };

  const togglePlayback = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    if (chords.length === 0) return;
    clearTimers();
    setIsPlaying(true);
    setSelectedIndex(0);
    const chordMs = Math.max(360, (60000 / tempo) * 2);
    chords.forEach((chord, index) => {
      const timer = setTimeout(() => {
        setPlayingIndex(index);
        setSelectedIndex(index);
        playChord(chord.midis, instrument, 70);
      }, index * chordMs);
      timersRef.current.push(timer);
    });
    const endTimer = setTimeout(() => {
      setIsPlaying(false);
      setPlayingIndex(-1);
      timersRef.current = [];
    }, chords.length * chordMs + 120);
    timersRef.current.push(endTimer);
  };

  const selectChord = (index, play = true) => {
    setSelectedIndex(index);
    setVoicingIndex(0);
    if (!play) return;
    const chord = chordsRef.current[index];
    if (!chord) return;
    if (isPlaying) stopPlayback();
    clearTimers();
    playChord(chord.midis, instrument, 70);
    setPlayingIndex(index);
    previewTimerRef.current = setTimeout(() => {
      previewTimerRef.current = null;
      setPlayingIndex((cur) => (cur === index ? -1 : cur));
    }, 520);
  };

  const goToPreviousVoicing = () => {
    if (!shapeData.voicings.length) return;
    setVoicingIndex(
      safeVoicingIndex <= 0
        ? shapeData.voicings.length - 1
        : safeVoicingIndex - 1,
    );
  };

  const goToNextVoicing = () => {
    if (!shapeData.voicings.length) return;
    setVoicingIndex(
      safeVoicingIndex >= shapeData.voicings.length - 1
        ? 0
        : safeVoicingIndex + 1,
    );
  };

  const cycleLabelType = () => {
    setLabelType(
      (current) =>
        LABEL_TYPES[(LABEL_TYPES.indexOf(current) + 1) % LABEL_TYPES.length],
    );
  };

  const playSelectedShape = () => {
    if (!shape) return;
    const midis = shape.midis.filter((midi) => Number.isFinite(midi));
    if (midis.length === 0) return;
    playChord(midis, shapeData.instrument, 70);
  };

  const handleStepsChange = (next) => {
    const clamped = clampSteps(next);
    setSteps(clamped);
    setSelectedIndex((prev) => Math.min(prev, clamped - 1));
    setVoicingIndex(0);
    setDegrees((prev) => {
      if (clamped <= prev.length) return prev.slice(0, clamped);
      return makeDegrees(mode, clamped, prev);
    });
  };

  const modeLabel =
    MODE_OPTIONS.find((item) => item.value === mode)?.label ?? mode;
  const shapeInstrumentLabel =
    INSTRUMENTS[shapeData.instrument]?.label ?? "Guitar";

  return (
    <div className="w-body">
      <div className="w-grid-2">
        <div className="mpl-field">
          <span className="mpl-label">Key</span>
          <Select
            value={keyRoot}
            onChange={setKeyRoot}
            options={KEY_CHOICES.map((key) => ({ value: key, label: displayKey(key) }))}
            ariaLabel="Progression key"
            size="sm"
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Mode</span>
          <Select
            value={mode}
            onChange={setMode}
            options={MODE_OPTIONS}
            ariaLabel="Progression mode"
            size="sm"
          />
        </div>
      </div>

      <div className="w-panel field">
        <div className="w-between" style={{ marginBottom: 6 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            {displayKey(keyRoot)} {modeLabel} · degrees
          </span>
          <span className="w-badge">{chords.length}</span>
        </div>
        {chords.length > 0 ? (
          <div className="prog-row">
            {chords.map((chord, index) => (
              <button
                key={`${chord.roman}-${index}`}
                type="button"
                className={[
                  "prog-chord",
                  playingIndex === index ? "active" : "",
                  safeSelectedIndex === index ? "selected" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => selectChord(index)}
                aria-pressed={safeSelectedIndex === index}
                title={`Play ${chord.name}`}
              >
                <span className="roman">{chord.roman}</span>
                <span className="chord-name">{chord.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="w-empty">Press generate to build a progression.</div>
        )}
      </div>

      {selectedChord ? (
        <div className="prog-shape">
          <div className="prog-shape-head">
            <div className="prog-shape-titles">
              <span className="prog-shape-title">{selectedChord.name}</span>
              <span className="prog-shape-sub">
                {selectedChord.roman} · {shapeInstrumentLabel} shape
                {instrument === "piano" ? " · piano plays" : ""}
                {shapeData.fallback ? " · fallback" : ""}
              </span>
            </div>
            <div className="w-row" style={{ gap: 4 }}>
              <IconButton
                xs
                variant="soft"
                label="Previous chord shape"
                onClick={goToPreviousVoicing}
                disabled={shapeData.voicings.length < 2}
              >
                <ChevronLeft size={14} />
              </IconButton>
              <span className="w-badge">
                {shapeData.voicings.length
                  ? `${safeVoicingIndex + 1}/${shapeData.voicings.length}`
                  : "—"}
              </span>
              <IconButton
                xs
                variant="soft"
                label="Next chord shape"
                onClick={goToNextVoicing}
                disabled={shapeData.voicings.length < 2}
              >
                <ChevronRight size={14} />
              </IconButton>
            </div>
          </div>
          <div className="prog-shape-diagram">
            {shape ? (
              <ChordDiagram
                chord={shape}
                labelType={labelType}
                colorMode="two"
              />
            ) : (
              <div className="w-help">
                No {shapeInstrumentLabel.toLowerCase()} shape in the library for
                this chord yet. Try guitar.
              </div>
            )}
          </div>
          <div className="prog-shape-actions">
            <button
              type="button"
              className="w-chip sm"
              onClick={cycleLabelType}
              title="Cycle diagram labels (fingers, notes, intervals)"
            >
              {LABEL_GLYPHS[labelType]} Labels
            </button>
            <button
              type="button"
              className="w-chip sm"
              onClick={playSelectedShape}
              disabled={!shape}
              title="Play the displayed chord shape"
            >
              <Volume2 size={12} />
              Play shape
            </button>
            {onOpenInLibrary ? (
              <button
                type="button"
                className="w-chip sm"
                onClick={() =>
                  onOpenInLibrary({
                    root: selectedChord.rootName,
                    chordType: selectedChord.chordType,
                    instrument: shapeData.instrument,
                    voicingIndex: safeVoicingIndex,
                  })
                }
                title="Open this chord in the chord library tab"
              >
                <ExternalLink size={12} />
                Library
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="w-row" style={{ gap: 8 }}>
        <Button variant="primary" size="lg" grow onClick={generate}>
          <Shuffle size={17} />
          Generate
        </Button>
        <Button
          variant={isPlaying ? "clay" : "soft"}
          size="lg"
          onClick={togglePlayback}
          disabled={chords.length === 0}
          title={isPlaying ? "Stop playback" : "Play progression"}
        >
          {isPlaying ? <Square size={16} /> : <Play size={16} />}
          {isPlaying ? "Stop" : "Play"}
        </Button>
      </div>

      <div className="w-panel field w-col" style={{ gap: 11 }}>
        <div className="w-between">
          <div className="mpl-field">
            <span className="mpl-label" style={{ marginBottom: 0 }}>
              Length
            </span>
            <Stepper
              size="sm"
              value={steps}
              min={2}
              max={8}
              onChange={handleStepsChange}
              format={(value) => `${value} chords`}
              ariaLabel="Chords in progression"
            />
          </div>
          <div className="mpl-field" style={{ flex: 1, maxWidth: 140 }}>
            <span className="mpl-label" style={{ marginBottom: 0 }}>
              Instrument
            </span>
            <Select
              value={instrument}
              onChange={setInstrument}
              options={INSTRUMENT_OPTIONS}
              ariaLabel="Playback instrument"
              size="sm"
            />
          </div>
        </div>
        <Slider
          label="Tempo"
          value={tempo}
          min={50}
          max={180}
          step={1}
          onChange={setTempo}
          format={(value) => `${value} BPM`}
          ariaLabel="Progression tempo"
        />
      </div>
    </div>
  );
}
