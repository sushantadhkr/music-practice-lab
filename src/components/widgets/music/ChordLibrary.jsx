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
    <div className="relative flex flex-col gap-3 text-gray-900 dark:text-gray-100">
      <h3 className="text-center text-sm font-semibold text-gray-800 dark:text-gray-100">
        {instrumentLabel} Chords
      </h3>

      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="Root note"
          value={root}
          onChange={(event) => handleRootChange(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-semibold text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
        >
          {ROOTS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <select
          aria-label="Chord type"
          value={effectiveType}
          onChange={(event) => handleTypeChange(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-semibold text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
        >
          {typeOptions.map((type) => (
            <option key={type.name} value={type.name}>
              {type.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-h-[224px] items-center justify-center">
        {chord ? (
          <ChordDiagram
            chord={chord}
            leftHanded={leftHanded}
            labelType={labelType}
            colorMode={colorMode}
            activeString={activeString}
          />
        ) : (
          <h3 className="text-center text-base font-semibold text-gray-600 dark:text-gray-300">
            No Chords found
          </h3>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={goToPreviousVoicing}
          disabled={!voicingStrings.length}
          aria-label="Previous voicing"
          className="rounded-full p-1.5 text-gray-600 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
          {chord ? `voicing ${safeVoicingIndex + 1} of ${voicingStrings.length}` : ""}
        </span>
        <button
          type="button"
          onClick={goToNextVoicing}
          disabled={!voicingStrings.length}
          aria-label="Next voicing"
          className="rounded-full p-1.5 text-gray-600 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-1.5 py-1 dark:border-gray-700 dark:bg-gray-900/50">
        <div className="flex-1">
          <ToolbarGlyphButton
            title={`Labels: ${labelType}`}
            glyph={LABEL_GLYPHS[labelType]}
            onClick={cycleLabelType}
            disabled={!chord}
          />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={isPlaying ? stopPlayback : playCurrentChord}
            disabled={!chord}
            title={isPlaying ? "Stop chord" : "Play chord"}
            aria-label={isPlaying ? "Stop chord" : "Play chord"}
            className="flex h-9 w-9 items-center justify-center rounded-full text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            {isPlaying ? (
              <Square className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
          </button>
        </div>
        <div className="flex flex-1 justify-end">
          <button
            type="button"
            onClick={() => setSettingsOpen((open) => !open)}
            title="Chord settings"
            aria-label="Chord settings"
            aria-expanded={settingsOpen}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
              settingsOpen
                ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                : "text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
            }`}
          >
            <Settings className="h-5 w-5" />
          </button>
        </div>
      </div>

      {settingsOpen && (
        <div className="absolute bottom-[54px] right-0 z-40 max-h-[340px] w-[230px] overflow-y-auto rounded-lg shadow-xl">
          <SettingsShell onClose={() => setSettingsOpen(false)}>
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
            <div className="border-t border-gray-200 dark:border-gray-700" />
            <RadioGroup
              label="Instrument"
              value={instrument}
              options={CHORD_INSTRUMENT_KEYS.map((key) => ({
                value: key,
                label: INSTRUMENTS[key].label,
              }))}
              onChange={handleInstrumentChange}
            />
            <div className="border-t border-gray-200 dark:border-gray-700" />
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
