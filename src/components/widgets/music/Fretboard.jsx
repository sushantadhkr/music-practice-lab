import React, { useEffect, useMemo, useRef } from "react";
import { getIntervalColor } from "../../../lib/music";

const SINGLE_MARKER_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_MARKER_FRETS = new Set([12, 24]);

const NOTE_VISIBLE_FRETS = new Set([
  3, 5, 7, 9, 12, 15, 17, 19, 21,
]);

const V_COL_W = 44;
const V_CELL_H = 32;
const V_NUM_W = 28;

const H_COL_W = 34;
const H_ROW_H = 34;
const H_NUM_H = 22;

const NoteButton = ({
  note,
  labelType,
  colorMode,
  highlighted,
  active,
  onPlayNote,
  size,
}) => {
  const label = labelType === "notes" ? note.note : note.interval;
  const color = getIntervalColor(note.interval, colorMode, "scale");
  return (
    <button
      type="button"
      onPointerDown={(event) => {
        event.stopPropagation();
        onPlayNote?.(note.midiNote);
      }}
      title={`${note.note} (${note.interval}) - fret ${note.fret}`}
      aria-label={`${note.note} ${note.interval}, fret ${note.fret}`}
      className={`relative z-20 flex items-center justify-center rounded-full font-bold leading-none text-white shadow-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
        active
          ? "z-30 scale-110 ring-[3px] ring-amber-400 ring-offset-1 ring-offset-white dark:ring-offset-gray-900"
          : ""
      } ${!highlighted ? "opacity-30" : ""}`}
      style={{
        width: size,
        height: size,
        fontSize: 10,
        backgroundColor: color.hex,
      }}
    >
      {label}
    </button>
  );
};

const FretNumberColumn = ({ frets }) => (
  <div
    className="flex shrink-0 flex-col"
    style={{ width: V_NUM_W }}
    aria-hidden="true"
  >
    {frets.map((fret) => (
      <div
        key={fret}
        className="flex items-center justify-center text-[10px] font-semibold text-gray-400 dark:text-gray-500"
        style={{ height: V_CELL_H }}
      >
        {NOTE_VISIBLE_FRETS.has(fret) ? fret : ""}
      </div>
    ))}
  </div>
);

const FretNumberRow = ({ frets }) => (
  <div className="flex" aria-hidden="true">
    {frets.map((fret) => (
      <div
        key={fret}
        className="flex shrink-0 items-center justify-center text-[10px] font-semibold text-gray-400 dark:text-gray-500"
        style={{ width: H_COL_W, height: H_NUM_H }}
      >
        {NOTE_VISIBLE_FRETS.has(fret) ? fret : ""}
      </div>
    ))}
  </div>
);

const Fretboard = ({
  data,
  labelType = "intervals",
  colorMode = "two",
  selectedPosition = -1,
  orientation = "vertical",
  leftHanded = false,
  activeNotes,
  onPlayNote,
}) => {
  const scrollRef = useRef(null);

  const instrument = data.instrument;
  const totalStrings = instrument.numberOfStrings;
  const numberOfFrets = instrument.numberOfFrets;
  const positions = useMemo(() => data.positions || [], [data.positions]);

  const frets = useMemo(
    () => Array.from({ length: numberOfFrets + 1 }, (_, index) => index),
    [numberOfFrets],
  );

  const noteMap = useMemo(() => {
    const map = new Map();
    for (const note of data.notes) {
      map.set(`${note.stringNumber}:${note.fret}`, note);
    }
    return map;
  }, [data.notes]);

  const activeSet = activeNotes instanceof Set ? activeNotes : new Set();

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (selectedPosition < 0 || !positions[selectedPosition]) {
      el.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      return;
    }
    const targetFret = positions[selectedPosition].startingFret;
    const cell = el.querySelector(`[data-fret="${targetFret}"]`);
    if (!cell) return;
    const containerRect = el.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    if (orientation === "vertical") {
      const top =
        el.scrollTop + (cellRect.top - containerRect.top) - 75;
      el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } else {
      const left =
        el.scrollLeft + (cellRect.left - containerRect.left) - 75;
      el.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
    }
  }, [selectedPosition, orientation, positions, data]);

  const renderNote = (note, size) => {
    const highlighted =
      selectedPosition < 0 ||
      !note.positionIndices ||
      note.positionIndices.includes(selectedPosition);
    return (
      <NoteButton
        note={note}
        labelType={labelType}
        colorMode={colorMode}
        highlighted={highlighted}
        active={activeSet.has(note.midiNote)}
        onPlayNote={onPlayNote}
        size={size}
      />
    );
  };

  if (orientation === "horizontal") {
    const displayRows = leftHanded
      ? Array.from({ length: totalStrings }, (_, index) => totalStrings - index)
      : Array.from({ length: totalStrings }, (_, index) => index + 1);
    const gridWidth = frets.length * H_COL_W;
    const gridHeight = totalStrings * H_ROW_H;

    return (
      <div
        ref={scrollRef}
        data-orientation={orientation}
        className="overflow-x-auto overflow-y-hidden rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900"
      >
        <div className="min-w-max">
          {!leftHanded && <FretNumberRow frets={frets} />}
          <div
            className="relative"
            style={{ width: gridWidth, height: gridHeight }}
          >
            {/* fret markers overlay */}
            {frets.map((fret) => {
              if (!SINGLE_MARKER_FRETS.has(fret) && !DOUBLE_MARKER_FRETS.has(fret)) {
                return null;
              }
              const x = fret * H_COL_W + H_COL_W / 2;
              if (DOUBLE_MARKER_FRETS.has(fret)) {
                const centerY = gridHeight / 2;
                return (
                  <React.Fragment key={`marker-${fret}`}>
                    <div
                      className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                      style={{ left: x, top: centerY - H_ROW_H }}
                    />
                    <div
                      className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                      style={{ left: x, top: centerY + H_ROW_H }}
                    />
                  </React.Fragment>
                );
              }
              return (
                <div
                  key={`marker-${fret}`}
                  className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                  style={{ left: x, top: gridHeight / 2 }}
                />
              );
            })}

            {displayRows.map((stringNumber) => (
              <div
                key={stringNumber}
                className="relative flex"
                style={{ height: H_ROW_H }}
              >
                <div className="pointer-events-none absolute left-0 right-0 top-1/2 z-0 h-px -translate-y-1/2 bg-gray-300 dark:bg-gray-600" />
                {frets.map((fret) => {
                  const note = noteMap.get(`${stringNumber}:${fret}`);
                  const isNut = fret === 0;
                  return (
                    <div
                      key={fret}
                      data-fret={fret}
                      className={`relative z-10 flex items-center justify-center ${
                        isNut
                          ? "border-r-[3px] border-gray-700 dark:border-gray-300"
                          : "border-r border-gray-300 dark:border-gray-600"
                      }`}
                      style={{ width: H_COL_W, height: H_ROW_H }}
                    >
                      {note ? renderNote(note, 24) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {leftHanded && <FretNumberRow frets={frets} />}
        </div>
      </div>
    );
  }

  // Vertical fretboard
  const displayColumns = leftHanded
    ? Array.from({ length: totalStrings }, (_, index) => index + 1)
    : Array.from({ length: totalStrings }, (_, index) => totalStrings - index);
  const gridWidth = totalStrings * V_COL_W;
  const gridHeight = frets.length * V_CELL_H;

  return (
    <div
      ref={scrollRef}
      data-orientation={orientation}
      className="max-h-[260px] overflow-y-auto overflow-x-auto rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900"
    >
      <div className="flex min-w-max justify-center">
        <div className="flex">
          {!leftHanded && <FretNumberColumn frets={frets} />}
          <div
            className="relative flex"
            style={{ width: gridWidth, height: gridHeight }}
          >
            {/* fret markers overlay */}
            {frets.map((fret) => {
              if (!SINGLE_MARKER_FRETS.has(fret) && !DOUBLE_MARKER_FRETS.has(fret)) {
                return null;
              }
              const y = fret * V_CELL_H + V_CELL_H / 2;
              if (DOUBLE_MARKER_FRETS.has(fret)) {
                const centerX = gridWidth / 2;
                return (
                  <React.Fragment key={`marker-${fret}`}>
                    <div
                      className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                      style={{ left: centerX - V_COL_W, top: y }}
                    />
                    <div
                      className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                      style={{ left: centerX + V_COL_W, top: y }}
                    />
                  </React.Fragment>
                );
              }
              return (
                <div
                  key={`marker-${fret}`}
                  className="pointer-events-none absolute z-0 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-300 dark:bg-gray-600"
                  style={{ left: gridWidth / 2, top: y }}
                />
              );
            })}

            {displayColumns.map((stringNumber) => (
              <div
                key={stringNumber}
                className="relative flex flex-col"
                style={{ width: V_COL_W }}
              >
                <div className="pointer-events-none absolute bottom-0 left-1/2 top-0 z-0 w-px -translate-x-1/2 bg-gray-300 dark:bg-gray-600" />
                {frets.map((fret) => {
                  const note = noteMap.get(`${stringNumber}:${fret}`);
                  const isNut = fret === 0;
                  return (
                    <div
                      key={fret}
                      data-fret={fret}
                      className={`relative z-10 flex items-center justify-center ${
                        isNut
                          ? "border-b-[3px] border-gray-700 dark:border-gray-300"
                          : "border-b border-gray-300 dark:border-gray-600"
                      }`}
                      style={{ width: V_COL_W, height: V_CELL_H }}
                    >
                      {note ? renderNote(note, 26) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {leftHanded && <FretNumberColumn frets={frets} />}
        </div>
      </div>
    </div>
  );
};

export default Fretboard;
