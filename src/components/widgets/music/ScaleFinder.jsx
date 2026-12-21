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
  Shuffle,
  Square,
} from "lucide-react";
import scalesData from "../../../data/scales.json";
import {
  INSTRUMENTS,
  ROOTS,
  SCALE_COLOR_MODES,
  SCALE_INSTRUMENT_KEYS,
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
import { IconButton } from "../../ui/Button";
import Select from "../../ui/Select";
import Fretboard from "./Fretboard";
import { useWidgetActivity } from "../../../hooks/useWidgetActivity";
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
  onSharedChange,
  onOpenRandom,
  onUpdateWidgetProps,
}) => {
  // Root, scale and instrument can be controlled by ScaleLab so both tabs stay
  // on the same selection, while still working standalone if no handler is set.
  const [localRoot, setLocalRoot] = useState(
    ROOTS.includes(rootProp) ? rootProp : "C",
  );
  const [localScaleName, setLocalScaleName] = useState(
    SORTED_SCALES.some((scale) => scale.name === scaleNameProp)
      ? scaleNameProp
      : "Major",
  );
  const [localInstrumentKey, setLocalInstrumentKey] = useState(
    SCALE_INSTRUMENT_KEYS.includes(instrumentProp) ? instrumentProp : "guitar",
  );
  const sharedControlled = typeof onSharedChange === "function";
  const root =
    sharedControlled && ROOTS.includes(rootProp) ? rootProp : localRoot;
  const scaleName =
    sharedControlled && SORTED_SCALES.some((scale) => scale.name === scaleNameProp)
      ? scaleNameProp
      : localScaleName;
  const instrumentKey =
    sharedControlled && SCALE_INSTRUMENT_KEYS.includes(instrumentProp)
      ? instrumentProp
      : localInstrumentKey;
  const setRoot = (value) => {
    if (sharedControlled) onSharedChange({ root: value });
    else setLocalRoot(value);
  };
  const setScaleName = (value) => {
    if (sharedControlled) onSharedChange({ scaleName: value });
    else setLocalScaleName(value);
  };
  const setInstrumentKey = (value) => {
    if (sharedControlled) onSharedChange({ instrument: value });
    else setLocalInstrumentKey(value);
  };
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
  useWidgetActivity({ running: isPlaying, sound: isPlaying });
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
    <div className="w-body" style={{ position: "relative" }}>
      <div className="w-between" style={{ gap: 8 }}>
        <h3 className="music-heading" style={{ marginBottom: 0 }}>
          {instrument.label} Scales
        </h3>
        {typeof onOpenRandom === "function" ? (
          <button
            type="button"
            className="w-chip sm"
            onClick={onOpenRandom}
            title="Roll a random scale"
          >
            <Shuffle size={12} />
            Random
          </button>
        ) : null}
      </div>

      <div
        className="w-grid-2"
        style={{ gridTemplateColumns: "92px minmax(0, 1fr)" }}
      >
        <div className="mpl-field">
          <span className="mpl-label">Root</span>
          <Select
            value={root}
            onChange={setRoot}
            options={ROOTS}
            ariaLabel="Root note"
            size="sm"
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Scale</span>
          <Select
            value={scaleDef?.name ?? ""}
            onChange={setScaleName}
            options={SORTED_SCALES.map((scale) => scale.name)}
            ariaLabel="Scale"
            size="sm"
          />
        </div>
      </div>

      {!isPiano && scaleDef && (
        <div className="music-subbar">
          {positions.length > 0 ? (
            <div className="w-row" style={{ gap: 4 }}>
              <IconButton
                xs
                variant="soft"
                label="Previous position"
                onClick={handlePositionPrev}
              >
                <ChevronLeft size={16} />
              </IconButton>
              <span className="w-badge">{positionLabel}</span>
              <IconButton
                xs
                variant="soft"
                label="Next position"
                onClick={handlePositionNext}
              >
                <ChevronRight size={16} />
              </IconButton>
            </div>
          ) : (
            <span />
          )}
          <IconButton
            xs
            variant="soft"
            label={`Switch to ${orientation === "vertical" ? "horizontal" : "vertical"} fretboard`}
            onClick={toggleOrientation}
          >
            <FlipHorizontal
              size={16}
              style={{
                transform: orientation === "horizontal" ? "rotate(90deg)" : "none",
                transition: "transform 0.15s ease",
              }}
            />
          </IconButton>
        </div>
      )}

      {!scaleDef ? (
        <div className="music-empty">No scales found</div>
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

      <div className="music-toolbar">
        <div style={{ flex: 1, minWidth: 0 }}>
          <ToolbarGlyphButton
            title={`Labels: ${labelType}`}
            glyph={LABEL_GLYPHS[labelType]}
            onClick={cycleLabelType}
            disabled={!scaleDef}
          />
        </div>
        <div className="w-toolbar-center">
          <IconButton
            variant={isPlaying ? "clay" : "primary"}
            label={isPlaying ? "Stop scale" : "Play scale"}
            onClick={isPlaying ? stopPlayback : startPlayback}
            disabled={!scaleDef}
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
            label="Scale settings"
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
            title="Scale settings"
            onClose={() => setSettingsOpen(false)}
          >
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
            <div className="w-divider" />
            <RadioGroup
              label="Instrument"
              value={instrumentKey}
              options={INSTRUMENT_OPTIONS}
              onChange={setInstrumentKey}
            />
            {isPiano && (
              <>
                <div className="w-divider" />
                <RadioGroup
                  label="Octaves"
                  value={pianoOctaves}
                  options={OCTAVE_OPTIONS}
                  onChange={setPianoOctaves}
                  columns={1}
                />
              </>
            )}
            <div className="w-divider" />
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
        <div className="music-description">
          <h4>{scaleDef.name} scale</h4>
          {description && (
            <>
              <p>
                {description.intervalsIntroduction}
                <br />
                <strong style={{ color: "var(--ink-soft)" }}>
                  {description.intervals}
                </strong>
              </p>
              {descriptionSentences.map((sentence, index) => (
                <p key={index}>{sentence}</p>
              ))}
            </>
          )}
          <div className="w-divider" />
          <h4 style={{ fontSize: 11.5 }}>Intervals Legend</h4>
          <div className="music-legend">
            {LEGEND.map(([short, label]) => (
              <div key={short}>
                <strong>{short}</strong> = {label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ScaleFinder;
