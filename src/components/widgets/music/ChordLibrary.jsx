import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Settings,
  Square,
} from "lucide-react";
import chordData from "../../../data/chords.json";
import {
  CHORD_COLOR_MODES,
  CHORD_INSTRUMENT_KEYS,
  INSTRUMENTS,
  ROOTS,
  decodeChordVoicing,
  getChordTypes,
  toAsciiKey,
} from "../../../lib/music";
import { getAudioContext, playMidiNote, stopDrone } from "../../../lib/audio";
import { useWidgetActivity } from "../../../hooks/useWidgetActivity";
import { IconButton } from "../../ui/Button";
import Select from "../../ui/Select";
import ChordDiagram from "./ChordDiagram";
import {
  RadioGroup,
  SettingsShell,
  Toggle,
  ToolbarGlyphButton,
} from "./Controls";

const LABEL_TYPES = ["fingers", "notes", "intervals"];
const LABEL_GLYPHS = {
  fingers: "123",
  notes: "ABC",
  intervals: "IV",
};

const TYPE_OPTIONS_BY_INSTRUMENT = {};
for (const instrument of CHORD_INSTRUMENT_KEYS) {
  TYPE_OPTIONS_BY_INSTRUMENT[instrument] = getChordTypes(
    chordData.types,
    instrument,
  );
}

const STRUM_STEP_MS = 100;

const ChordLibrary = ({
  root: rootProp,
  chordType: chordTypeProp,
  instrument: instrumentProp,
  labelType: labelTypeProp,
  colorMode: colorModeProp,
  leftHanded: leftHandedProp,
  autoplay: autoplayProp,
  voicingIndex: voicingIndexProp,
  onUpdateWidgetProps,
}) => {
  const [root, setRoot] = useState(
    ROOTS.includes(rootProp) ? rootProp : "C",
  );
  const [chordType, setChordType] = useState(
    chordTypeProp && chordData.types.some((t) => t.name === chordTypeProp)
      ? chordTypeProp
      : "Major",
  );
  const [instrument, setInstrument] = useState(
    CHORD_INSTRUMENT_KEYS.includes(instrumentProp)
      ? instrumentProp
      : "guitar",
  );
  const [labelType, setLabelType] = useState(
    LABEL_TYPES.includes(labelTypeProp) ? labelTypeProp : "fingers",
  );
  const [colorMode, setColorMode] = useState(
    CHORD_COLOR_MODES.includes(colorModeProp) ? colorModeProp : "two",
  );
  const [leftHanded, setLeftHanded] = useState(Boolean(leftHandedProp));
  const [autoplay, setAutoplay] = useState(Boolean(autoplayProp));
  const [voicingIndex, setVoicingIndex] = useState(
    Number.isInteger(voicingIndexProp) && voicingIndexProp > 0
      ? voicingIndexProp
      : 0,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeString, setActiveString] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  useWidgetActivity({ running: isPlaying || activeString !== null, sound: isPlaying || activeString !== null });

  const typeOptions = TYPE_OPTIONS_BY_INSTRUMENT[instrument];
  const effectiveType = typeOptions.some((t) => t.name === chordType)
    ? chordType
    : (typeOptions.find((t) => t.name === "Major")?.name ??
      typeOptions[0]?.name ??
      "Major");

  const voicingStrings = useMemo(() => {
    const key = `${toAsciiKey(root)}|${effectiveType}`;
    return chordData.voicings[instrument]?.[key]?.v ?? [];
  }, [instrument, root, effectiveType]);

  const safeVoicingIndex = voicingStrings.length
    ? Math.min(voicingIndex, voicingStrings.length - 1)
    : 0;

  const chord = useMemo(() => {
    if (!voicingStrings.length) return null;
    return decodeChordVoicing(
      instrument,
      voicingStrings[safeVoicingIndex],
      root,
    );
  }, [instrument, root, voicingStrings, safeVoicingIndex]);

  const timersRef = useRef([]);

  const clearPlaybackTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    clearPlaybackTimers();
    stopDrone();
    setActiveString(null);
    setIsPlaying(false);
  }, [clearPlaybackTimers]);

  const playCurrentChord = useCallback(() => {
    if (!chord) return;
    clearPlaybackTimers();
    const ctx = getAudioContext();
    if (!ctx) return;
    const startAt = ctx.currentTime + 0.03;
    let step = 0;
    chord.frets.forEach((fret, stringIndex) => {
      if (fret === null) return;
      const midi = chord.midis[stringIndex];
      if (!Number.isFinite(midi)) return;
      const delay = step * STRUM_STEP_MS;
      playMidiNote(midi, instrument, {
        when: startAt + delay / 1000,
        duration: instrument === "bass" ? 1.5 : 1.15,
      });
      const timer = setTimeout(() => {
        setActiveString(stringIndex);
      }, delay);
      timersRef.current.push(timer);
      step += 1;
    });
    const totalMs = Math.max(step, 1) * STRUM_STEP_MS;
    const endTimer = setTimeout(() => {
      setActiveString(null);
      setIsPlaying(false);
    }, totalMs + 250);
    timersRef.current.push(endTimer);
    setIsPlaying(true);
  }, [chord, instrument, clearPlaybackTimers]);

  // Stop playback and timers when the displayed chord changes or on unmount.
  const chordIdentity = chord
    ? `${instrument}|${root}|${effectiveType}|${safeVoicingIndex}|${chord.name}|${voicingStrings[safeVoicingIndex] ?? ""}`
    : "none";

  useEffect(() => {
    clearPlaybackTimers();
    setActiveString(null);
    setIsPlaying(false);
  }, [chordIdentity, clearPlaybackTimers]);

  useEffect(
    () => () => {
      clearPlaybackTimers();
      stopDrone();
    },
    [clearPlaybackTimers],
  );

  // Autoplay on chord changes when enabled (skip the initial mount).
  const previousChordRef = useRef(chordIdentity);
  useEffect(() => {
    if (previousChordRef.current === chordIdentity) return;
    previousChordRef.current = chordIdentity;
    if (!autoplay || !chord) return;
    const timer = setTimeout(() => playCurrentChord(), 100);
    return () => clearTimeout(timer);
  }, [chordIdentity, autoplay, chord, playCurrentChord]);

  // Persist widget settings.
  useEffect(() => {
    if (typeof onUpdateWidgetProps === "function") {
      onUpdateWidgetProps({
        root,
        chordType: effectiveType,
        instrument,
        labelType,
        colorMode,
        leftHanded,
        autoplay,
        voicingIndex: safeVoicingIndex,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    root,
    effectiveType,
    instrument,
    labelType,
    colorMode,
    leftHanded,
    autoplay,
    safeVoicingIndex,
  ]);

  const handleRootChange = (value) => {
    setRoot(value);
    setVoicingIndex(0);
  };

  const handleTypeChange = (value) => {
    setChordType(value);
    setVoicingIndex(0);
  };

  const handleInstrumentChange = (value) => {
    setInstrument(value);
    const nextTypes = TYPE_OPTIONS_BY_INSTRUMENT[value] || [];
    if (!nextTypes.some((t) => t.name === chordType)) {
      setChordType(
        nextTypes.find((t) => t.name === "Major")?.name ??
          nextTypes[0]?.name ??
          "Major",
      );
    }
    setVoicingIndex(0);
    stopPlayback();
  };

  const goToPreviousVoicing = () => {
    if (!voicingStrings.length) return;
    setVoicingIndex(
      safeVoicingIndex <= 0 ? voicingStrings.length - 1 : safeVoicingIndex - 1,
    );
  };

  const goToNextVoicing = () => {
    if (!voicingStrings.length) return;
    setVoicingIndex(
      safeVoicingIndex >= voicingStrings.length - 1 ? 0 : safeVoicingIndex + 1,
    );
  };

  const cycleLabelType = () => {
    setLabelType(
      (current) => LABEL_TYPES[(LABEL_TYPES.indexOf(current) + 1) % LABEL_TYPES.length],
    );
  };

  const instrumentLabel = INSTRUMENTS[instrument]?.label ?? "Guitar";

  return (
    <div className="w-body" style={{ position: "relative" }}>
      <h3 className="music-heading">{instrumentLabel} Chords</h3>

      <div className="w-grid-2">
        <div className="mpl-field">
          <span className="mpl-label">Root</span>
          <Select
            value={root}
            onChange={handleRootChange}
            options={ROOTS}
            ariaLabel="Root note"
            size="sm"
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Type</span>
          <Select
            value={effectiveType}
            onChange={handleTypeChange}
            options={typeOptions.map((type) => type.name)}
            ariaLabel="Chord type"
            size="sm"
          />
        </div>
      </div>

      <div className="chord-card">
        {chord ? (
          <ChordDiagram
            chord={chord}
            leftHanded={leftHanded}
            labelType={labelType}
            colorMode={colorMode}
            activeString={activeString}
          />
        ) : (
          <div className="music-empty" style={{ minHeight: 0 }}>
            No chords found
          </div>
        )}
      </div>

      <div className="music-subbar">
        <IconButton
          xs
          variant="soft"
          label="Previous voicing"
          onClick={goToPreviousVoicing}
          disabled={!voicingStrings.length}
        >
          <ChevronLeft size={16} />
        </IconButton>
        <span className="w-badge">
          {chord
            ? `Voicing ${safeVoicingIndex + 1} / ${voicingStrings.length}`
            : "—"}
        </span>
        <IconButton
          xs
          variant="soft"
          label="Next voicing"
          onClick={goToNextVoicing}
          disabled={!voicingStrings.length}
        >
          <ChevronRight size={16} />
        </IconButton>
      </div>

      <div className="music-toolbar">
        <div style={{ flex: 1, minWidth: 0 }}>
          <ToolbarGlyphButton
            title={`Labels: ${labelType}`}
            glyph={LABEL_GLYPHS[labelType]}
            onClick={cycleLabelType}
            disabled={!chord}
          />
        </div>
        <div className="w-toolbar-center">
          <IconButton
            variant={isPlaying ? "clay" : "primary"}
            label={isPlaying ? "Stop chord" : "Play chord"}
            onClick={isPlaying ? stopPlayback : playCurrentChord}
            disabled={!chord}
          >
            {isPlaying ? (
              <Square size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" />
            )}
          </IconButton>
        </div>
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <IconButton
            variant={settingsOpen ? "primary" : "soft"}
            label="Chord settings"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <Settings size={18} />
          </IconButton>
        </div>
      </div>

      {settingsOpen && (
        <div className="music-settings-pop">
          <SettingsShell
            title="Chord settings"
            onClose={() => setSettingsOpen(false)}
          >
            <Toggle
              label="Left Handed"
              checked={leftHanded}
              onChange={setLeftHanded}
            />
            <Toggle
              label="Chord autoplay"
              checked={autoplay}
              onChange={setAutoplay}
            />
            <div className="w-divider" />
            <RadioGroup
              label="Instrument"
              value={instrument}
              options={CHORD_INSTRUMENT_KEYS.map((key) => ({
                value: key,
                label: INSTRUMENTS[key].label,
              }))}
              onChange={handleInstrumentChange}
            />
            <div className="w-divider" />
            <RadioGroup
              label="Colors"
              value={colorMode}
              options={[
                { value: "single", label: "Single" },
                { value: "two", label: "Two" },
                { value: "full", label: "Full" },
              ]}
              onChange={setColorMode}
            />
          </SettingsShell>
        </div>
      )}
    </div>
  );
};

export default ChordLibrary;
