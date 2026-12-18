import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal,
  Play,
  Settings,
  Square,
} from "lucide-react";
import scalesData from "../../../data/scales.json";
import {
  INSTRUMENTS,
  ROOTS,
  SCALE_INSTRUMENT_KEYS,
  SCALE_COLOR_MODES,
  buildPianoNotes,
  buildScaleData,
  pitchClass,
} from "../../../lib/music";
import {
  getAudioContext,
  playMidiNote,
  startDrone,
  stopDrone,
} from "../../../lib/audio";
import Fretboard from "./Fretboard";
import PianoKeyboard from "./PianoKeyboard";
import {
  RadioGroup,
  SettingsShell,
  Toggle,
  ToolbarGlyphButton,
} from "./Controls";

const SORTED_SCALES = [...scalesData.defs].sort((a, b) => a.rank - b.rank);
const SCALE_DESCRIPTIONS = scalesData.descriptions || {};

const LABEL_TYPES = ["intervals", "notes"];
const LABEL_GLYPHS = { intervals: "IV", notes: "ABC" };
const NOTE_STEP_MS = 600;

const INSTRUMENT_OPTIONS = SCALE_INSTRUMENT_KEYS.map((key) => ({
  value: key,
  label: INSTRUMENTS[key].label,
}));
const COLOR_OPTIONS = [
  { value: "one", label: "One" },
  { value: "two", label: "Two" },
  { value: "full", label: "Full" },
];
const OCTAVE_OPTIONS = [
  { value: "1", label: "1 Octave" },
  { value: "2", label: "2 Octaves" },
  { value: "4", label: "4 Octaves" },
];

const LEGEND = [
  ["R", "Root"],
  ["m2", "Minor Second"],
  ["M2", "Major Second"],
  ["m3", "Minor Third"],
  ["M3", "Major Third"],
  ["P4", "Perfect Fourth"],
  ["TT", "Tritone (Flat Five or Sharp Four)"],
  ["P5", "Perfect Fifth"],
  ["m6", "Minor Sixth"],
  ["M6", "Major Sixth"],
  ["m7", "Minor Seventh"],
  ["M7", "Major Seventh"],
];

const uniqueSortedByMidi = (notes) =>
  [...new Map(notes.map((note) => [note.midiNote, note])).values()].sort(
    (a, b) => a.midiNote - b.midiNote,
  );

const ScaleFinder = ({
  root: rootProp,
  scaleName: scaleNameProp,
  instrument: instrumentProp,
  labelType: labelTypeProp,
  colorMode: colorModeProp,
  handMode: handModeProp,
  leftHanded: leftHandedProp,
  orientation: orientationProp,
  positionIndex: positionIndexProp,
  droneMode: droneModeProp,
  pianoOctaves: pianoOctavesProp,
  onUpdateWidgetProps,
}) => {
  const [root, setRoot] = useState(ROOTS.includes(rootProp) ? rootProp : "C");
  const [scaleName, setScaleName] = useState(
    SORTED_SCALES.some((scale) => scale.name === scaleNameProp)
      ? scaleNameProp
      : "Major",
  );
  const [instrumentKey, setInstrumentKey] = useState(
    SCALE_INSTRUMENT_KEYS.includes(instrumentProp) ? instrumentProp : "guitar",
  );
  const [labelType, setLabelType] = useState(
    LABEL_TYPES.includes(labelTypeProp) ? labelTypeProp : "intervals",
  );
  const [colorMode, setColorMode] = useState(
    SCALE_COLOR_MODES.includes(colorModeProp) ? colorModeProp : "two",
  );
  const [leftHanded, setLeftHanded] = useState(
    leftHandedProp === true || handModeProp === "left",
  );
  const [orientation, setOrientation] = useState(
    orientationProp === "horizontal" ? "horizontal" : "vertical",
  );
  const [positionIndex, setPositionIndex] = useState(
    Number.isInteger(positionIndexProp) ? positionIndexProp : -1,
  );
  const [droneMode, setDroneMode] = useState(Boolean(droneModeProp));
  const [pianoOctaves, setPianoOctaves] = useState(
    ["1", "2", "4"].includes(String(pianoOctavesProp))
      ? String(pianoOctavesProp)
      : "2",
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeNotes, setActiveNotes] = useState(() => new Set());

  const scaleDef = useMemo(
    () =>
      SORTED_SCALES.find((scale) => scale.name === scaleName) ??
      SORTED_SCALES.find((scale) => scale.name === "Major") ??
      SORTED_SCALES[0],
    [scaleName],
  );

  const instrument = INSTRUMENTS[instrumentKey] || INSTRUMENTS.guitar;
  const isPiano = instrumentKey === "piano";

  const frettedData = useMemo(() => {
    if (!scaleDef || isPiano) return null;
    return buildScaleData(scaleDef, root, instrumentKey);
  }, [scaleDef, root, instrumentKey, isPiano]);

  const frettedNotes = frettedData?.notes ?? [];
  const positions = frettedData?.positions ?? [];

  const pianoNotes = useMemo(() => {
    if (!scaleDef || !isPiano) return [];
    return buildPianoNotes(scaleDef, root, Number(pianoOctaves) || 2);
  }, [scaleDef, root, isPiano, pianoOctaves]);

  const displayNotes = isPiano ? pianoNotes : frettedNotes;

  const effectivePosition =
    positions.length > 0 &&
    positionIndex >= 0 &&
    positionIndex < positions.length
      ? positionIndex
      : -1;

  const description = scaleDef ? SCALE_DESCRIPTIONS[scaleDef.name] : null;

  // Reset selected position when the instrument / root / scale changes.
  const selectionKey = `${instrumentKey}|${root}|${scaleDef?.name ?? ""}`;
  const previousSelectionRef = useRef(selectionKey);
  useEffect(() => {
    if (previousSelectionRef.current !== selectionKey) {
      previousSelectionRef.current = selectionKey;
      setPositionIndex(-1);
    }
  }, [selectionKey]);

  const timersRef = useRef([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    clearTimers();
    stopDrone();
    setIsPlaying(false);
    setActiveNotes(new Set());
  }, [clearTimers]);

  const startPlayback = () => {
    if (isPlaying || !scaleDef || !displayNotes.length) return;
    if (effectivePosition >= 0 && positions[effectivePosition]) {
      const selected = positions[effectivePosition];
      const positionNotes = frettedNotes.filter(
        (note) =>
          note.fret >= selected.startingFret &&
          note.fret <= selected.endingFret,
      );
      const playlist = uniqueSortedByMidi(positionNotes);
      if (!playlist.length) return;
      const ctx = getAudioContext();
      if (!ctx) return;
      const rootPc = pitchClass(root);
      if (droneMode) {
        const droneRoot = playlist.find(
          (note) => ((note.midiNote % 12) + 12) % 12 === rootPc,
        );
        if (droneRoot) startDrone(droneRoot.midiNote);
      }
      schedulePlaylist(playlist);
      return;
    }

    const allNotes = uniqueSortedByMidi(displayNotes);
    const rootPc = pitchClass(root);
    const firstRoot = allNotes.find(
      (note) => ((note.midiNote % 12) + 12) % 12 === rootPc,
    );
    if (!firstRoot) return;
    const playlist = allNotes.filter(
      (note) =>
        note.midiNote >= firstRoot.midiNote &&
        note.midiNote <= firstRoot.midiNote + 24,
    );
    if (!playlist.length) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    if (droneMode) startDrone(firstRoot.midiNote);
    schedulePlaylist(playlist);
  };

  const schedulePlaylist = (playlist) => {
    clearTimers();
    setIsPlaying(true);
    playlist.forEach((note, index) => {
      const timer = setTimeout(() => {
        setActiveNotes(new Set([note.midiNote]));
        playMidiNote(note.midiNote, instrumentKey);
      }, index * NOTE_STEP_MS);
      timersRef.current.push(timer);
    });
    const endTimer = setTimeout(() => {
      setActiveNotes(new Set());
      setIsPlaying(false);
      stopDrone();
      timersRef.current = [];
    }, playlist.length * NOTE_STEP_MS);
    timersRef.current.push(endTimer);
  };

  // Stop playback whenever the notes, root, instrument, position or drone change.
  const notesKey = useMemo(
    () => displayNotes.map((note) => note.midiNote).join(","),
    [displayNotes],
  );
  useEffect(() => {
    stopPlayback();
  }, [
    notesKey,
    instrumentKey,
    root,
    effectivePosition,
    droneMode,
    isPiano,
    stopPlayback,
  ]);

  useEffect(
    () => () => {
      clearTimers();
      stopDrone();
    },
    [clearTimers],
  );

  // Persist widget settings.
  useEffect(() => {
    if (typeof onUpdateWidgetProps === "function") {
      onUpdateWidgetProps({
        root,
        scaleName: scaleDef?.name ?? scaleName,
        instrument: instrumentKey,
        labelType,
        colorMode,
        handMode: leftHanded ? "left" : "right",
        leftHanded,
        orientation,
        positionIndex: effectivePosition,
        droneMode,
        pianoOctaves,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    root,
    scaleDef?.name,
    instrumentKey,
    labelType,
    colorMode,
    leftHanded,
    orientation,
    effectivePosition,
    droneMode,
    pianoOctaves,
  ]);

  const cycleLabelType = () => {
    setLabelType(
      (current) =>
        LABEL_TYPES[(LABEL_TYPES.indexOf(current) + 1) % LABEL_TYPES.length],
    );
  };

  const handlePositionNext = () => {
    if (!positions.length) return;
    setPositionIndex(
      effectivePosition === positions.length - 1 ? -1 : effectivePosition + 1,
    );
  };

  const handlePositionPrev = () => {
    if (!positions.length) return;
    setPositionIndex(
      effectivePosition === -1 ? positions.length - 1 : effectivePosition - 1,
    );
  };

  const toggleOrientation = () => {
    setOrientation((current) =>
      current === "vertical" ? "horizontal" : "vertical",
    );
  };

  const handlePlayNote = useCallback(
    (midi) => playMidiNote(midi, instrumentKey),
    [instrumentKey],
  );

  const positionLabel =
    effectivePosition === -1
      ? "Position: All"
      : `Position: ${effectivePosition + 1} of ${positions.length}`;

  const descriptionSentences = description
    ? description.description
        .replaceAll(". ", ".\n")
        .split("\n")
        .filter(Boolean)
    : [];

  return (
    <div className="relative flex flex-col gap-2.5 text-gray-900 dark:text-gray-100">
      <h3 className="text-center text-sm font-semibold text-gray-800 dark:text-gray-100">
        {instrument.label} Scales
      </h3>

      <div className="grid grid-cols-[86px_1fr] gap-2">
        <select
          aria-label="Root note"
          value={root}
          onChange={(event) => setRoot(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-semibold text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
        >
          {ROOTS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <select
          aria-label="Scale"
          value={scaleDef?.name ?? ""}
          onChange={(event) => setScaleName(event.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm font-semibold text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
        >
          {SORTED_SCALES.map((scale) => (
            <option key={scale.name} value={scale.name}>
              {scale.name}
            </option>
          ))}
        </select>
      </div>

      {!isPiano && scaleDef && (
        <div className="flex items-center justify-between gap-2">
          {positions.length > 0 ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePositionPrev}
                aria-label="Previous position"
                className="rounded-full p-1 text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[106px] text-center text-xs font-bold text-gray-500 dark:text-gray-400">
                {positionLabel}
              </span>
              <button
                type="button"
                onClick={handlePositionNext}
                aria-label="Next position"
                className="rounded-full p-1 text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={toggleOrientation}
            title={`Switch to ${orientation === "vertical" ? "horizontal" : "vertical"} fretboard`}
            aria-label="Toggle fretboard orientation"
            className="rounded-full p-1.5 text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            <FlipHorizontal
              className={`h-4 w-4 transition-transform ${
                orientation === "horizontal" ? "rotate-90" : ""
              }`}
            />
          </button>
        </div>
      )}

      {!scaleDef ? (
        <div className="flex min-h-[180px] items-center justify-center">
          <h3 className="text-base font-semibold text-gray-600 dark:text-gray-300">
            No Scales found
          </h3>
        </div>
      ) : isPiano ? (
        <PianoKeyboard
          notes={pianoNotes}
          octaves={Number(pianoOctaves) || 2}
          labelType={labelType}
          colorMode={colorMode}
          activeNotes={activeNotes}
          onPlayNote={handlePlayNote}
        />
      ) : (
        <Fretboard
          data={frettedData}
          labelType={labelType}
          colorMode={colorMode}
          selectedPosition={effectivePosition}
          orientation={orientation}
          leftHanded={leftHanded}
          activeNotes={activeNotes}
          onPlayNote={handlePlayNote}
        />
      )}

      <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-1.5 py-1 dark:border-gray-700 dark:bg-gray-900/50">
        <div className="flex-1">
          <ToolbarGlyphButton
            title={`Labels: ${labelType}`}
            glyph={LABEL_GLYPHS[labelType]}
            onClick={cycleLabelType}
            disabled={!scaleDef}
          />
        </div>
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={isPlaying ? stopPlayback : startPlayback}
            disabled={!scaleDef}
            title={isPlaying ? "Stop scale" : "Play scale"}
            aria-label={isPlaying ? "Stop scale" : "Play scale"}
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
            title="Scale settings"
            aria-label="Scale settings"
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
              label="Root Drone"
              checked={droneMode}
              onChange={setDroneMode}
            />
            <div className="border-t border-gray-200 dark:border-gray-700" />
            <RadioGroup
              label="Instrument"
              value={instrumentKey}
              options={INSTRUMENT_OPTIONS}
              onChange={setInstrumentKey}
            />
            {isPiano && (
              <>
                <div className="border-t border-gray-200 dark:border-gray-700" />
                <RadioGroup
                  label="Octaves"
                  value={pianoOctaves}
                  options={OCTAVE_OPTIONS}
                  onChange={setPianoOctaves}
                  columns={1}
                />
              </>
            )}
            <div className="border-t border-gray-200 dark:border-gray-700" />
            <RadioGroup
              label="Colors"
              value={colorMode}
              options={COLOR_OPTIONS}
              onChange={setColorMode}
            />
          </SettingsShell>
        </div>
      )}

      {scaleDef && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-left dark:border-gray-700 dark:bg-gray-900/40">
          <h3 className="mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100">
            {scaleDef.name} scale
          </h3>
          {description && (
            <>
              <p className="text-[11px] leading-relaxed text-gray-700 dark:text-gray-300">
                {description.intervalsIntroduction}
                <br />
                <strong>{description.intervals}</strong>
              </p>
              {descriptionSentences.map((sentence, index) => (
                <p
                  key={index}
                  className="mt-1 text-[11px] leading-relaxed text-gray-700 dark:text-gray-300"
                >
                  {sentence}
                </p>
              ))}
            </>
          )}
          <div className="mt-2 border-t border-gray-200 pt-2 dark:border-gray-700">
            <h4 className="mb-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
              Intervals Legend
            </h4>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] leading-relaxed text-gray-600 dark:text-gray-400">
              {LEGEND.map(([short, label]) => (
                <div key={short}>
                  <strong className="text-gray-800 dark:text-gray-200">
                    {short}
                  </strong>{" "}
                  = {label}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ScaleFinder;
