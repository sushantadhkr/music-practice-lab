import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Info, Play, Square } from "lucide-react";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { playChord } from "../../lib/audio";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";
import {
  CIRCLE_POSITIONS,
  getDiatonicChords,
  normalizeCircleKey,
} from "../../lib/theory";

const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];

const PROGRESSIONS = {
  major: [
    { label: "I–V–vi–IV", degrees: [0, 4, 5, 3] },
    { label: "I–vi–IV–V", degrees: [0, 5, 3, 4] },
    { label: "ii–V–I", degrees: [1, 4, 0] },
  ],
  minor: [
    { label: "i–VI–III–VII", degrees: [0, 5, 2, 6] },
    { label: "i–iv–v–i", degrees: [0, 3, 4, 0] },
    { label: "i–VII–VI–VII", degrees: [0, 6, 5, 6] },
  ],
};

const CX = 150;
const CY = 150;
const OUTER_R = 148;
const OUTER_INNER_R = 104;
const INNER_R = 100;
const INNER_INNER_R = 62;
const OUTER_LABEL_R = 126;
const INNER_LABEL_R = 81;
const HALF_SPAN = 13.4;

const pretty = (text) =>
  String(text).replace("#", "♯").replace(/b/g, "♭");

function polar(radius, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return [CX + radius * Math.cos(rad), CY + radius * Math.sin(rad)];
}

function sectorPath(outerR, innerR, startAngle, endAngle) {
  const [x1, y1] = polar(outerR, startAngle);
  const [x2, y2] = polar(outerR, endAngle);
  const [x3, y3] = polar(innerR, endAngle);
  const [x4, y4] = polar(innerR, startAngle);
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z",
  ].join(" ");
}

const chordDisplayName = (chord) => pretty(chord.name);

export default function CircleOfFifths({
  selectedKey: selectedKeyProp,
  showMode: showModeProp,
  onUpdateWidgetProps,
}) {
  const initial = useMemo(() => {
    const key = String(selectedKeyProp || "");
    const hintedMode =
      key.endsWith("m") || showModeProp === "minor" ? "minor" : "major";
    const normalized = normalizeCircleKey(key || "C", hintedMode);
    const index = Math.max(
      0,
      CIRCLE_POSITIONS.findIndex((entry) => entry.major === normalized.major),
    );
    return { index, mode: normalized.mode === "minor" ? "minor" : "major" };
  }, [selectedKeyProp, showModeProp]);

  const [positionIndex, setPositionIndex] = useState(initial.index);
  const [mode, setMode] = useState(initial.mode);
  const [showInfo, setShowInfo] = useState(false);
  const [playingProg, setPlayingProg] = useState(null);
  const [activeChord, setActiveChord] = useState(-1);
  useWidgetActivity({ running: playingProg !== null, sound: playingProg !== null });
  const timersRef = useRef([]);

  const position = CIRCLE_POSITIONS[positionIndex] || CIRCLE_POSITIONS[0];
  const displayKey = mode === "minor" ? position.minor : position.major;
  const relativeKey = mode === "minor" ? position.major : position.minor;
  const sharps = position.sharps;
  const flats = position.flats;

  const diatonic = useMemo(
    () => getDiatonicChords(position.major, mode),
    [position.major, mode],
  );

  const progressionList = useMemo(
    () =>
      (mode === "major" ? PROGRESSIONS.major : PROGRESSIONS.minor).map(
        (progression) => ({
          ...progression,
          chords: progression.degrees.map((degree) => diatonic[degree]),
        }),
      ),
    [mode, diatonic],
  );

  const signatureNotes = useMemo(() => {
    if (sharps > 0) return SHARP_ORDER.slice(0, sharps).map((n) => `${n}♯`);
    if (flats > 0) return FLAT_ORDER.slice(0, flats).map((n) => `${n}♭`);
    return [];
  }, [sharps, flats]);

  const scaleNotes = useMemo(
    () =>
      diatonic.map((chord) =>
        pretty(chord.name.replace(/(dim|m)$/, "")),
      ),
    [diatonic],
  );

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    clearTimers();
    setPlayingProg(null);
    setActiveChord(-1);
  }, [clearTimers]);

  useEffect(() => {
    stopPlayback();
  }, [positionIndex, mode, stopPlayback]);

  useEffect(
    () => () => {
      clearTimers();
    },
    [clearTimers],
  );

  useEffect(() => {
    onUpdateWidgetProps?.({ selectedKey: displayKey, showMode: mode });
  }, [displayKey, mode, onUpdateWidgetProps]);

  const selectOuter = (index) => {
    setPositionIndex(index);
    if (mode !== "major") setMode("major");
  };

  const selectInner = (index) => {
    setPositionIndex(index);
    if (mode !== "minor") setMode("minor");
  };

  const handleKeySelect = (value) => {
    const index = CIRCLE_POSITIONS.findIndex((entry) =>
      mode === "minor" ? entry.minor === value : entry.major === value,
    );
    if (index >= 0) setPositionIndex(index);
  };

  const playProgression = (progIndex) => {
    if (playingProg === progIndex) {
      stopPlayback();
      return;
    }
    stopPlayback();
    const progression = progressionList[progIndex];
    if (!progression || progression.chords.length === 0) return;
    setPlayingProg(progIndex);
    const chordMs = 720;
    progression.chords.forEach((chord, chordIndex) => {
      const timer = setTimeout(() => {
        setActiveChord(chordIndex);
        playChord(chord.midis, "piano", 55);
      }, chordIndex * chordMs);
      timersRef.current.push(timer);
    });
    const endTimer = setTimeout(() => {
      setPlayingProg(null);
      setActiveChord(-1);
      timersRef.current = [];
    }, progression.chords.length * chordMs + 180);
    timersRef.current.push(endTimer);
  };

  const keyOptions = useMemo(
    () =>
      CIRCLE_POSITIONS.map((entry) => {
        const key = mode === "minor" ? entry.minor : entry.major;
        return { value: key, label: pretty(key) };
      }),
    [mode],
  );

  const accidentalLabel =
    sharps > 0
      ? `${sharps} sharp${sharps === 1 ? "" : "s"}`
      : flats > 0
        ? `${flats} flat${flats === 1 ? "" : "s"}`
        : "none";

  const centerSignature =
    sharps > 0 ? `${sharps}♯` : flats > 0 ? `${flats}♭` : "NATURAL";

  return (
    <div className="w-body">
      <div className="w-grid-2">
        <div className="mpl-field">
          <span className="mpl-label">Key</span>
          <Select
            value={displayKey}
            onChange={handleKeySelect}
            options={keyOptions}
            ariaLabel="Select key"
            size="sm"
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Mode</span>
          <Segmented
            options={[
              { value: "major", label: "Major" },
              { value: "minor", label: "Minor" },
            ]}
            value={mode}
            onChange={setMode}
            ariaLabel="Key mode"
            size="sm"
          />
        </div>
      </div>

      <svg
        viewBox="0 0 300 300"
        className="fifths-svg"
        role="group"
        aria-label="Circle of fifths wheel"
      >
        {CIRCLE_POSITIONS.map((entry, index) => {
          const centerAngle = -90 + index * 30;
          const start = centerAngle - HALF_SPAN;
          const end = centerAngle + HALF_SPAN;
          const [lx, ly] = polar(OUTER_LABEL_R, centerAngle);
          const [ix, iy] = polar(INNER_LABEL_R, centerAngle);
          const outerSelected = mode === "major" && positionIndex === index;
          const innerSelected = mode === "minor" && positionIndex === index;
          return (
            <React.Fragment key={entry.major}>
              <g
                className={`fifths-seg outer ${outerSelected ? "selected" : ""}`}
                role="button"
                tabIndex={0}
                aria-label={`${pretty(entry.major)} major`}
                aria-pressed={outerSelected}
                onClick={() => selectOuter(index)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectOuter(index);
                  }
                }}
              >
                <path
                  d={sectorPath(OUTER_R, OUTER_INNER_R, start, end)}
                  className={`fifths-seg outer ${outerSelected ? "selected" : ""}`}
                />
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`fifths-label ${outerSelected ? "on-primary" : ""}`}
                >
                  {pretty(entry.major)}
                </text>
              </g>
              <g
                className={`fifths-seg inner ${innerSelected ? "selected" : ""}`}
                role="button"
                tabIndex={0}
                aria-label={`${pretty(entry.minor)} minor`}
                aria-pressed={innerSelected}
                onClick={() => selectInner(index)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectInner(index);
                  }
                }}
              >
                <path
                  d={sectorPath(INNER_R, INNER_INNER_R, start, end)}
                  className={`fifths-seg inner ${innerSelected ? "selected" : ""}`}
                />
                <text
                  x={ix}
                  y={iy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`fifths-label minor ${innerSelected ? "on-clay" : ""}`}
                >
                  {pretty(entry.minor)}
                </text>
              </g>
            </React.Fragment>
          );
        })}

        <circle
          cx={CX}
          cy={CY}
          r="59"
          fill="var(--card)"
          stroke="var(--line)"
          strokeWidth="1"
          pointerEvents="none"
        />
        <text x={CX} y={CY - 3} textAnchor="middle" className="fifths-center-key">
          {pretty(displayKey)}
        </text>
        <text x={CX} y={CY + 15} textAnchor="middle" className="fifths-center-sub">
          {centerSignature}
        </text>
      </svg>

      <div className="w-panel field fifths-info">
        <div className="fifths-key-row">
          <div>
            <div className="w-panel-title" style={{ marginBottom: 3 }}>
              {mode === "major" ? "Major key" : "Minor key"}
            </div>
            <div className="fifths-key-name">{pretty(displayKey)}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="w-panel-title" style={{ marginBottom: 3 }}>
              Relative {mode === "major" ? "minor" : "major"}
            </div>
            <div className="fifths-relative">{pretty(relativeKey)}</div>
          </div>
        </div>

        <div className="w-between">
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Key signature · {accidentalLabel}
          </span>
          <button
            type="button"
            className="w-chip sm"
            onClick={() => setShowInfo((open) => !open)}
            aria-expanded={showInfo}
          >
            <Info size={12} />
            How to use
          </button>
        </div>

        <div className="sig-chips">
          {signatureNotes.length === 0 ? (
            <span className="sig-chip">No ♯ or ♭</span>
          ) : (
            signatureNotes.map((note) => (
              <span
                key={note}
                className={`sig-chip ${sharps > 0 ? "sharp" : "flat"}`}
              >
                {note}
              </span>
            ))
          )}
        </div>

        <div className="sig-chips">
          {scaleNotes.map((note, index) => (
            <span
              key={`${note}-${index}`}
              className="sig-chip"
              title={index === 0 ? "Tonic" : undefined}
            >
              {note}
            </span>
          ))}
        </div>

        {showInfo && (
          <div className="w-help">
            Tap an outer segment for a major key or an inner segment for its
            relative minor. The number in the middle is the number of sharps or
            flats. Keys are arranged in perfect fifths clockwise, and the
            progressions below play in the selected key.
          </div>
        )}
      </div>

      <div className="w-panel field">
        <div className="w-between" style={{ marginBottom: 8 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Common progressions
          </span>
          <span className="w-badge">{pretty(displayKey)}</span>
        </div>
        <div className="fifths-prog-list">
          {progressionList.map((progression, progIndex) => {
            const isPlaying = playingProg === progIndex;
            return (
              <button
                key={progression.label}
                type="button"
                className={`fifths-prog ${isPlaying ? "playing" : ""}`}
                onClick={() => playProgression(progIndex)}
                aria-pressed={isPlaying}
                title={`Play ${progression.label}`}
              >
                <span className="fifths-prog-chords">
                  {progression.chords.map((chord, chordIndex) => (
                    <span
                      key={`${chord.name}-${chordIndex}`}
                      className={`fifths-chord ${
                        isPlaying && activeChord === chordIndex ? "active" : ""
                      }`}
                    >
                      {chordDisplayName(chord)}
                    </span>
                  ))}
                </span>
                {isPlaying ? <Square size={13} /> : <Play size={13} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
