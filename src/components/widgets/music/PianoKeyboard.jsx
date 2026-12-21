import React, { useState } from "react";
import {
  PIANO_OCTAVE_RANGES,
  getIntervalColor,
} from "../../../lib/music";

const IS_WHITE_PC = new Set([0, 2, 4, 5, 7, 9, 11]);
const isWhiteKey = (midi) => IS_WHITE_PC.has(((midi % 12) + 12) % 12);

const PianoKeyboard = ({
  notes = [],
  octaves = 2,
  labelType = "intervals",
  colorMode = "two",
  activeNotes,
  onPlayNote,
}) => {
  const [pressedKey, setPressedKey] = useState(null);

  const range = PIANO_OCTAVE_RANGES[octaves] || PIANO_OCTAVE_RANGES[2];
  const noteByMidi = new Map(notes.map((note) => [note.midiNote, note]));
  const activeSet = activeNotes instanceof Set ? activeNotes : new Set();

  const whiteKeys = [];
  for (let midi = range.start; midi <= range.end; midi++) {
    if (isWhiteKey(midi)) whiteKeys.push(midi);
  }

  const handleDown = (midi) => {
    setPressedKey(midi);
    onPlayNote?.(midi);
  };
  const handleUp = () => setPressedKey(null);

  const renderKeyLabel = (midi, isBlack) => {
    const note = noteByMidi.get(midi);
    if (!note) return null;
    const label = labelType === "notes" ? note.note : note.interval;
    const color = getIntervalColor(note.interval, colorMode, "scale");
    return (
      <span
        className={`piano-label ${isBlack ? "small" : "big"}`}
        style={{ backgroundColor: color.hex }}
      >
        {label}
      </span>
    );
  };

  return (
    <div className="piano-wrap">
      <div className="piano-keys" role="group" aria-label="Piano keyboard">
        {whiteKeys.map((midi) => {
          const nextMidi = midi + 1;
          const hasBlack =
            nextMidi <= range.end && !isWhiteKey(nextMidi);
          const active = activeSet.has(midi) || pressedKey === midi;
          const blackActive =
            activeSet.has(nextMidi) || pressedKey === nextMidi;
          return (
            <div
              key={midi}
              className="piano-key-wrap"
            >
              <button
                type="button"
                aria-label={`Piano key ${midi}`}
                onPointerDown={(event) => {
                  event.preventDefault();
                  handleDown(midi);
                }}
                onPointerUp={handleUp}
                onPointerLeave={handleUp}
                className={`piano-white${active ? " active" : ""}`}
              >
                {renderKeyLabel(midi, false)}
              </button>

              {hasBlack && (
                <button
                  type="button"
                  aria-label={`Piano key ${nextMidi}`}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    handleDown(nextMidi);
                  }}
                  onPointerUp={handleUp}
                  onPointerLeave={handleUp}
                  className={`piano-black${blackActive ? " active" : ""}`}
                >
                  {renderKeyLabel(nextMidi, true)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PianoKeyboard;
