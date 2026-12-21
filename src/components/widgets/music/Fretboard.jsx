import React, { useEffect, useMemo, useRef } from "react";
import { getIntervalColor } from "../../../lib/music";

const SINGLE_MARKER_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
const DOUBLE_MARKER_FRETS = new Set([12, 24]);

const NOTE_VISIBLE_FRETS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21]);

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
      className={`fb-note${active ? " active" : ""}${!highlighted ? " dim" : ""}`}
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
  <div style={{ width: V_NUM_W }} aria-hidden="true">
    {frets.map((fret) => (
      <div
        key={fret}
        className="fb-fretnum"
        style={{ height: V_CELL_H }}
      >
        {NOTE_VISIBLE_FRETS.has(fret) ? fret : ""}
      </div>
    ))}
  </div>
);

const FretNumberRow = ({ frets }) => (
  <div style={{ display: "flex" }} aria-hidden="true">
    {frets.map((fret) => (
      <div
        key={fret}
        className="fb-fretnum"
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
      const top = el.scrollTop + (cellRect.top - containerRect.top) - 75;
      el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } else {
      const left = el.scrollLeft + (cellRect.left - containerRect.left) - 75;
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
        className="fretboard horizontal"
        style={{ padding: 8 }}
      >
        <div className="fb-inner horizontal">
          {!leftHanded && <FretNumberRow frets={frets} />}
          <div
            className="fb-grid horizontal"
            style={{ width: gridWidth, height: gridHeight }}
          >
            {/* fret markers overlay */}
            {frets.map((fret) => {
              if (
                !SINGLE_MARKER_FRETS.has(fret) &&
                !DOUBLE_MARKER_FRETS.has(fret)
              ) {
                return null;
              }
              const x = fret * H_COL_W + H_COL_W / 2;
              if (DOUBLE_MARKER_FRETS.has(fret)) {
                const centerY = gridHeight / 2;
                return (
                  <React.Fragment key={`marker-${fret}`}>
                    <div
                      className="fb-marker"
                      style={{ left: x, top: centerY - H_ROW_H }}
                    />
                    <div
                      className="fb-marker"
                      style={{ left: x, top: centerY + H_ROW_H }}
                    />
                  </React.Fragment>
                );
              }
              return (
                <div
                  key={`marker-${fret}`}
                  className="fb-marker"
                  style={{ left: x, top: gridHeight / 2 }}
                />
              );
            })}

            {displayRows.map((stringNumber) => (
              <div
                key={stringNumber}
                className="fb-string-row"
                style={{ height: H_ROW_H }}
              >
                <div className="fb-line-h" />
                {frets.map((fret) => {
                  const note = noteMap.get(`${stringNumber}:${fret}`);
                  const isNut = fret === 0;
                  return (
                    <div
                      key={fret}
                      data-fret={fret}
                      className={`fb-cell${isNut ? " nut" : ""}`}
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
      className="fretboard vertical"
      style={{ padding: 8 }}
    >
      <div className="fb-inner vertical">
        {!leftHanded && <FretNumberColumn frets={frets} />}
        <div
          className="fb-grid vertical"
          style={{ width: gridWidth, height: gridHeight }}
        >
          {/* fret markers overlay */}
          {frets.map((fret) => {
            if (
              !SINGLE_MARKER_FRETS.has(fret) &&
              !DOUBLE_MARKER_FRETS.has(fret)
            ) {
              return null;
            }
            const y = fret * V_CELL_H + V_CELL_H / 2;
            if (DOUBLE_MARKER_FRETS.has(fret)) {
              const centerX = gridWidth / 2;
              return (
                <React.Fragment key={`marker-${fret}`}>
                  <div
                    className="fb-marker"
                    style={{ left: centerX - V_COL_W, top: y }}
                  />
                  <div
                    className="fb-marker"
                    style={{ left: centerX + V_COL_W, top: y }}
                  />
                </React.Fragment>
              );
            }
            return (
              <div
                key={`marker-${fret}`}
                className="fb-marker"
                style={{ left: gridWidth / 2, top: y }}
              />
            );
          })}

          {displayColumns.map((stringNumber) => (
            <div
              key={stringNumber}
              className="fb-string-col"
              style={{ width: V_COL_W }}
            >
              <div className="fb-line-v" />
              {frets.map((fret) => {
                const note = noteMap.get(`${stringNumber}:${fret}`);
                const isNut = fret === 0;
                return (
                  <div
                    key={fret}
                    data-fret={fret}
                    className={`fb-cell${isNut ? " nut" : ""}`}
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
  );
};

export default Fretboard;
