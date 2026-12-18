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
        className={`pointer-events-none flex items-center justify-center rounded-full font-bold leading-none text-white shadow-sm ${
          isBlack ? "h-4 w-4 text-[8px]" : "h-5 w-5 text-[9px]"
        }`}
        style={{ backgroundColor: color.hex }}
      >
        {label}
      </span>
    );
  };

  return (
    <div className="overflow-x-auto overflow-y-hidden rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900">
      <div className="flex min-w-full" role="group" aria-label="Piano keyboard">
        {whiteKeys.map((midi) => {
          const nextMidi = midi + 1;
          const hasBlack =
            nextMidi <= range.end && !isWhiteKey(nextMidi);
          const active = activeSet.has(midi) || pressedKey === midi;
          return (
            <div
              key={midi}
              className="relative flex-1"
              style={{ minWidth: 24, flexBasis: 0 }}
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
                className={`relative flex h-[132px] w-full select-none flex-col items-center justify-end rounded-b-md border border-gray-300 pb-2 transition-colors focus:outline-none ${
                  active
                    ? "bg-amber-100 ring-2 ring-inset ring-amber-400"
                    : "bg-gray-50 hover:bg-gray-100"
                }`}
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
                  className={`absolute right-0 top-0 z-20 flex h-[82px] w-4 -translate-x-1/2 select-none flex-col items-center justify-end rounded-b-md border border-gray-900 pb-1.5 shadow-md transition-colors focus:outline-none ${
                    activeSet.has(nextMidi) || pressedKey === nextMidi
                      ? "bg-amber-500 ring-2 ring-amber-300"
                      : "bg-gray-900 hover:bg-gray-800"
                  }`}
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
