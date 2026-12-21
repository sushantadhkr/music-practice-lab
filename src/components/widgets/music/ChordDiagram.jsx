import React from "react";
import { getIntervalColor } from "../../../lib/music";

const VIEW_W = 240;
const OPEN_ROW_Y = 13;
const GRID_TOP = 30;
const GRID_H = 148;
const TITLE_Y = 205;

const ChordDiagram = ({
  chord,
  leftHanded = false,
  labelType = "fingers",
  colorMode = "two",
  activeString = null,
  onPlayString,
}) => {
  if (!chord) return null;

  const stringCount = chord.strings.length;
  const gridW = stringCount === 6 ? 168 : 144;
  const gridX = (VIEW_W - gridW) / 2;
  const rowH = GRID_H / chord.fretCount;
  const dotRadius = stringCount === 6 ? 10.5 : 12;

  const xForString = (stringIndex) => {
    const orderIndex = leftHanded
      ? stringCount - 1 - stringIndex
      : stringIndex;
    return gridX + (orderIndex / (stringCount - 1)) * gridW;
  };

  const yForFret = (fret) =>
    GRID_TOP + (fret - chord.fretOffset + 0.5) * rowH;

  const isFingerBarre = (barre, stringIndex) =>
    labelType === "fingers" &&
    stringIndex >= barre.stringStart &&
    stringIndex <= barre.stringEnd;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} 218`}
      className="chord-diagram"
      role="img"
      aria-label={`${chord.name} chord diagram`}
    >
      {/* open / muted string markers */}
      {chord.frets.map((fret, stringIndex) => {
        if (fret !== null && fret !== 0) return null;
        const x = xForString(stringIndex);
        if (fret === null) {
          return (
            <g
              key={`open-${stringIndex}`}
              stroke="var(--muted)"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <line
                x1={x - 4}
                y1={OPEN_ROW_Y - 4}
                x2={x + 4}
                y2={OPEN_ROW_Y + 4}
              />
              <line
                x1={x + 4}
                y1={OPEN_ROW_Y - 4}
                x2={x - 4}
                y2={OPEN_ROW_Y + 4}
              />
            </g>
          );
        }

        const interval = chord.intervals[stringIndex];
        const color = getIntervalColor(interval, colorMode, "chord");
        const active = activeString === stringIndex;
        const label =
          labelType === "notes"
            ? chord.notes[stringIndex]
            : labelType === "intervals"
              ? interval
              : "";

        return (
          <g
            key={`open-${stringIndex}`}
            style={onPlayString ? { cursor: "pointer" } : undefined}
            onClick={() => onPlayString?.(chord.midis[stringIndex])}
          >
            {active && (
              <circle
                cx={x}
                cy={OPEN_ROW_Y}
                r={10.5}
                fill="none"
                stroke="var(--clay)"
                strokeWidth="2.5"
              />
            )}
            {labelType === "fingers" ? (
              <circle
                cx={x}
                cy={OPEN_ROW_Y}
                r={6}
                fill="none"
                stroke={color.hex}
                strokeWidth="2"
              />
            ) : (
              <>
                <circle cx={x} cy={OPEN_ROW_Y} r={9.5} fill={color.hex} />
                <text
                  x={x}
                  y={OPEN_ROW_Y + 3}
                  textAnchor="middle"
                  fill="#fff"
                  fontSize="8.5"
                  fontWeight="700"
                >
                  {label}
                </text>
              </>
            )}
          </g>
        );
      })}

      {/* nut / top line */}
      {chord.fretOffset === 1 ? (
        <line
          x1={gridX - 4}
          y1={GRID_TOP}
          x2={gridX + gridW + 4}
          y2={GRID_TOP}
          stroke="var(--ink)"
          strokeWidth="5"
          strokeLinecap="round"
        />
      ) : (
        <>
          <line
            x1={gridX - 2}
            y1={GRID_TOP}
            x2={gridX + gridW + 2}
            y2={GRID_TOP}
            stroke="var(--muted)"
            strokeWidth="1.5"
          />
          <text
            x={gridX - 12}
            y={GRID_TOP + rowH / 2 + 3}
            textAnchor="middle"
            fill="var(--muted)"
            fontSize="10"
            fontWeight="700"
          >
            {chord.fretOffset}
          </text>
        </>
      )}

      {/* fret wires */}
      {Array.from({ length: chord.fretCount }, (_, index) => {
        const y = GRID_TOP + (index + 1) * rowH;
        return (
          <line
            key={`fret-${index}`}
            x1={gridX}
            y1={y}
            x2={gridX + gridW}
            y2={y}
            stroke="var(--line-strong)"
            strokeWidth="1.2"
          />
        );
      })}

      {/* strings */}
      {Array.from({ length: stringCount }, (_, stringIndex) => {
        const x = xForString(stringIndex);
        return (
          <line
            key={`string-${stringIndex}`}
            x1={x}
            y1={GRID_TOP}
            x2={x}
            y2={GRID_TOP + GRID_H}
            stroke="var(--line-strong)"
            strokeWidth="1.2"
          />
        );
      })}

      {/* fretted dots */}
      {chord.frets.map((fret, stringIndex) => {
        if (fret === null || fret <= 0) return null;
        const x = xForString(stringIndex);
        const y = yForFret(fret);
        const interval = chord.intervals[stringIndex];
        const color = getIntervalColor(interval, colorMode, "chord");
        const active = activeString === stringIndex;
        const inBarre = chord.barres.some((barre) =>
          isFingerBarre(barre, stringIndex),
        );
        const label =
          labelType === "fingers"
            ? chord.fingers[stringIndex]
            : labelType === "notes"
              ? chord.notes[stringIndex]
              : interval;

        return (
          <g
            key={`dot-${stringIndex}`}
            style={onPlayString ? { cursor: "pointer" } : undefined}
            onClick={() => onPlayString?.(chord.midis[stringIndex])}
          >
            {active && (
              <circle
                cx={x}
                cy={y}
                r={dotRadius + 2.5}
                fill="none"
                stroke="var(--clay)"
                strokeWidth="2.5"
              />
            )}
            <circle cx={x} cy={y} r={dotRadius} fill={color.hex} />
            {!inBarre && (
              <text
                x={x}
                y={y + 3.2}
                textAnchor="middle"
                fill="#fff"
                fontSize="10"
                fontWeight="700"
                style={{ pointerEvents: "none" }}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}

      {/* barres drawn on top of finger dots */}
      {labelType === "fingers" &&
        chord.barres.map((barre, index) => {
          const startX = xForString(barre.stringStart);
          const endX = xForString(barre.stringEnd);
          const x = Math.min(startX, endX) - dotRadius * 0.75;
          const width = Math.abs(endX - startX) + dotRadius * 1.5;
          const height = Math.min(rowH * 0.62, 20);
          const y = yForFret(barre.fret);
          return (
            <g
              key={`barre-${index}`}
              stroke="none"
              style={{ pointerEvents: "none" }}
            >
              <rect
                x={x}
                y={y - height / 2}
                width={width}
                height={height}
                rx={height / 2}
                fill="var(--clay)"
              />
              <text
                x={(startX + endX) / 2}
                y={y + 3.2}
                textAnchor="middle"
                fill="#fff"
                fontSize="10"
                fontWeight="700"
              >
                {barre.finger}
              </text>
            </g>
          );
        })}

      {/* chord name */}
      <text
        x={VIEW_W / 2}
        y={TITLE_Y}
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="16"
        fontWeight="700"
      >
        {chord.name}
      </text>
    </svg>
  );
};

export default ChordDiagram;
