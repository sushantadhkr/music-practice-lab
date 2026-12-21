import React from "react";

const STAFF_Y = 78;
const VIEW_H = 140;

function noteSpec(dur, triplet) {
  if (triplet) return { flags: 1, hollow: false, dot: false, whole: false };
  const d = Math.round(dur * 100) / 100;
  if (d >= 15.5) return { flags: 0, hollow: false, dot: false, whole: true };
  if (d >= 11.5) return { flags: 0, hollow: true, dot: true, whole: false };
  if (d >= 7.5) return { flags: 0, hollow: true, dot: false, whole: false };
  if (d >= 5.5) return { flags: 0, hollow: false, dot: true, whole: false };
  if (d >= 3.5) return { flags: 0, hollow: false, dot: false, whole: false };
  if (d >= 2.5) return { flags: 1, hollow: false, dot: true, whole: false };
  if (d >= 1.5) return { flags: 1, hollow: false, dot: false, whole: false };
  return { flags: 2, hollow: false, dot: false, whole: false };
}

function restSpec(dur) {
  const d = Math.round(dur * 100) / 100;
  if (d >= 15.5) return "whole";
  if (d >= 7.5) return "half";
  if (d >= 3.5) return "quarter";
  if (d >= 1.5) return "eighth";
  return "sixteenth";
}

function RestGlyph({ kind, x, y }) {
  if (kind === "whole") {
    return (
      <rect
        x={x - 8}
        y={y + 3}
        width={16}
        height={5}
        rx={1.2}
        fill="currentColor"
      />
    );
  }
  if (kind === "half") {
    return (
      <rect
        x={x - 8}
        y={y - 9}
        width={16}
        height={5}
        rx={1.2}
        fill="currentColor"
      />
    );
  }
  if (kind === "quarter") {
    return (
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d={`M ${x - 3} ${y - 18} L ${x + 4} ${y - 8} L ${x - 3} ${y + 1} L ${x + 4} ${y + 10} L ${x - 2} ${y + 18}`}
        />
        <path d={`M ${x + 4} ${y + 10} Q ${x + 8} ${y + 5} ${x + 2} ${y + 3}`} />
      </g>
    );
  }
  if (kind === "eighth") {
    return (
      <g>
        <circle cx={x - 4} cy={y - 8} r={2.4} fill="currentColor" />
        <path
          d={`M ${x + 4} ${y - 18} Q ${x - 1} ${y - 8} ${x - 6} ${y - 4} Q ${x - 1} ${y + 2} ${x - 5} ${y + 10}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return (
    <g>
      <circle cx={x - 6} cy={y - 11} r={2.1} fill="currentColor" />
      <circle cx={x - 1} cy={y - 3} r={2.1} fill="currentColor" />
      <path
        d={`M ${x + 4} ${y - 18} L ${x - 7} ${y + 10}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d={`M ${x + 8} ${y - 14} L ${x - 3} ${y + 14}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </g>
  );
}

/**
 * Rhythm notation strip rendered on a single-line percussion staff.
 * Supports halves, quarters, eighths, sixteenths, dotted values, rests, ties
 * and eighth-note triplets. Each tap target can be coloured by its result.
 */
export default function RhythmNotation({
  pattern,
  results = {},
  playhead = null,
  showGrid = false,
}) {
  if (!pattern) return null;
  const { meterDef, bars, events } = pattern;
  const totalUnits = meterDef.barUnits * bars;
  const pxPerUnit = totalUnits > 24 ? 17.5 : totalUnits > 16 ? 20.5 : 23;
  const xStart = 58;
  const xEnd = xStart + totalUnits * pxPerUnit;
  const width = xEnd + 26;

  const xOf = (pos) => xStart + pos * pxPerUnit + pxPerUnit * 0.34;
  const eventX = new Map();
  events.forEach((event) => {
    if (!event.rest) eventX.set(event.id, xOf(event.pos));
  });

  const [num, den] = meterDef.label.split("/");

  const barsLines = [];
  for (let bar = 0; bar <= bars; bar += 1) {
    const x = xStart + bar * meterDef.barUnits * pxPerUnit;
    barsLines.push(
      <line
        key={`bar-${bar}`}
        x1={x}
        y1={STAFF_Y - 36}
        x2={x}
        y2={STAFF_Y + 24}
        stroke="currentColor"
        strokeWidth={bar === bars ? 2.4 : 1.4}
        opacity={bar === 0 || bar === bars ? 0.75 : 0.35}
      />,
    );
    if (bar === bars) {
      barsLines.push(
        <line
          key="bar-final"
          x1={x - 4.5}
          y1={STAFF_Y - 36}
          x2={x - 4.5}
          y2={STAFF_Y + 24}
          stroke="currentColor"
          strokeWidth={1.4}
          opacity={0.55}
        />,
      );
    }
  }

  const rendered = [];
  const tripletStarts = new Set();
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    if (event.triplet) {
      const prev = events[i - 1];
      if (!prev || !prev.triplet) tripletStarts.add(i);
    }
  }

  events.forEach((event, index) => {
    if (event.rest) {
      const centerX =
        xStart + (event.pos + event.dur / 2) * pxPerUnit - pxPerUnit * 0.06;
      rendered.push(
        <g key={`rest-${event.id}`} className="rt-rest">
          <RestGlyph
            kind={restSpec(event.dur)}
            x={centerX}
            y={STAFF_Y}
          />
        </g>,
      );
      return;
    }

    const x = xOf(event.pos);
    const y = STAFF_Y;
    const spec = noteSpec(event.dur, event.triplet);
    const state =
      event.targetIndex >= 0 ? results[event.targetIndex]?.grade : null;
    const classes = ["rt-note", state || "pending"].join(" ");

    rendered.push(
      <g key={`note-${event.id}`} className={classes}>
        {event.tie && eventX.has(events[index + 1]?.id) ? (
          <path
            d={`M ${x + 5} ${y - 13} Q ${(x + eventX.get(events[index + 1].id)) / 2} ${y - 35} ${eventX.get(events[index + 1].id) - 5} ${y - 13}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.8"
          />
        ) : null}
        {spec.whole ? (
          <ellipse
            cx={x}
            cy={y}
            rx={7.4}
            ry={5.2}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
          />
        ) : (
          <>
            <ellipse
              cx={x}
              cy={y}
              rx={6.8}
              ry={5}
              transform={`rotate(-20 ${x} ${y})`}
              fill={spec.hollow ? "var(--card)" : "currentColor"}
              stroke="currentColor"
              strokeWidth={spec.hollow ? 1.9 : 0}
            />
            <line
              x1={x + 5.8}
              y1={y - 0.8}
              x2={x + 5.8}
              y2={y - 32}
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            {Array.from({ length: spec.flags }, (_, flagIndex) => (
              <path
                key={flagIndex}
                d={`M ${x + 5.8} ${y - 32 + flagIndex * 7.5} C ${x + 15} ${y - 27 + flagIndex * 7.5}, ${x + 15} ${y - 17 + flagIndex * 7.5}, ${x + 7} ${y - 12 + flagIndex * 7.5}`}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            ))}
          </>
        )}
        {spec.dot ? (
          <circle cx={x + 11.5} cy={y - 1.5} r={2.2} fill="currentColor" />
        ) : null}
        {event.triplet && tripletStarts.has(index) ? (
          <g className="rt-triplet">
            <path
              d={`M ${x - 3} ${y - 44} L ${x - 3} ${y - 49} L ${xOf(event.pos + 4) - 2} ${y - 49} L ${xOf(event.pos + 4) - 2} ${y - 44}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text
              x={xOf(event.pos + 2) + 2}
              y={y - 54}
              textAnchor="middle"
              fontSize="11"
              fontWeight="800"
              fontStyle="italic"
              fill="currentColor"
            >
              3
            </text>
          </g>
        ) : null}
      </g>,
    );
  });

  const playheadX =
    typeof playhead === "number"
      ? Math.max(xStart, Math.min(xEnd, xStart + playhead * pxPerUnit))
      : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${VIEW_H}`}
      className="rt-score-svg"
      role="img"
      aria-label={`Rhythm in ${meterDef.label}: ${pattern.targets.length} notes across ${bars} ${bars === 1 ? "bar" : "bars"}`}
    >
      <line
        x1={xStart}
        y1={STAFF_Y}
        x2={xEnd}
        y2={STAFF_Y}
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.35"
      />
      {showGrid
        ? Array.from({ length: totalUnits + 1 }, (_, unit) => {
            const x = xStart + unit * pxPerUnit;
            const isBeat = unit % meterDef.clickUnits === 0;
            return (
              <line
                key={`grid-${unit}`}
                x1={x}
                y1={STAFF_Y - 34}
                x2={x}
                y2={STAFF_Y + 22}
                stroke="currentColor"
                strokeWidth={isBeat ? 1 : 0.6}
                opacity={isBeat ? 0.16 : 0.09}
                strokeDasharray={isBeat ? undefined : "2 4"}
              />
            );
          })
        : null}
      <text
        x={22}
        y={STAFF_Y - 6}
        textAnchor="middle"
        fontSize="18"
        fontWeight="850"
        fill="currentColor"
      >
        {num}
      </text>
      <text
        x={22}
        y={STAFF_Y + 17}
        textAnchor="middle"
        fontSize="18"
        fontWeight="850"
        fill="currentColor"
      >
        {den}
      </text>
      {barsLines}
      {rendered}
      {playheadX !== null ? (
        <g className="rt-playhead">
          <line
            x1={playheadX}
            y1={STAFF_Y - 42}
            x2={playheadX}
            y2={STAFF_Y + 28}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.85"
          />
          <circle cx={playheadX} cy={STAFF_Y - 44} r={3} fill="currentColor" />
        </g>
      ) : null}
    </svg>
  );
}
