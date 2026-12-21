// Rhythm Trainer pattern engine.
// Positions and durations are measured in sixteenth-note units:
//   1 = sixteenth, 2 = eighth, 4 = quarter, 6 = dotted quarter,
//   8 = half, 12 = dotted half, 16 = whole.
// Triplet eighths use fractional units (4 / 3 each).

export const MIN_BPM = 50;
export const MAX_BPM = 200;
export const BPM_STEP = 5;
export const LADDER_THRESHOLD = 90;

export const TIMING = Object.freeze({
  PERFECT_MS: 35,
  GOOD_MS: 90,
  MISS_MS: 165,
});

export const RHYTHM_METERS = Object.freeze({
  "4/4": { label: "4/4", barUnits: 16, clickUnits: 4, clicks: 4 },
  "6/8": { label: "6/8", barUnits: 12, clickUnits: 6, clicks: 2 },
  "5/4": { label: "5/4", barUnits: 20, clickUnits: 4, clicks: 5 },
});

export const RHYTHM_LEVELS = [
  {
    id: 1,
    name: "Steady quarters",
    meter: "4/4",
    hint: "Quarter notes and half notes",
  },
  {
    id: 2,
    name: "Eighths & rests",
    meter: "4/4",
    hint: "Eighth notes with quarter and eighth rests",
  },
  {
    id: 3,
    name: "Dotted & tied",
    meter: "4/4",
    hint: "Dotted notes and ties across beats",
  },
  {
    id: 4,
    name: "Sixteenths",
    meter: "4/4",
    hint: "Quarter, eighth and sixteenth combinations",
  },
  {
    id: 5,
    name: "Syncopation",
    meter: "4/4",
    hint: "Off-beats, ties and rests",
  },
  {
    id: 6,
    name: "Compound 6/8",
    meter: "6/8",
    hint: "Two dotted-quarter pulses per bar",
  },
  {
    id: 7,
    name: "Odd meter 5/4",
    meter: "5/4",
    hint: "Five quarter-note pulses per bar",
  },
  {
    id: 8,
    name: "Triplets & mixed",
    meter: "4/4",
    hint: "Eighth-note triplets and sixteenth rests",
  },
];

const pick = (items) => items[Math.floor(Math.random() * items.length)];
const flatten = (groups) => groups.flat();

function tokensToEvents(tokens, startPos = 0) {
  let pos = startPos;
  return tokens.map(([dur, kind, flag]) => {
    const event = {
      pos,
      dur,
      rest: kind === "r",
      tie: false,
      continuation: false,
      triplet: flag === "tr",
    };
    pos += dur;
    return event;
  });
}

function applyTies(events, probability) {
  for (let i = 0; i < events.length - 1; i += 1) {
    const event = events[i];
    const next = events[i + 1];
    if (event.rest || event.continuation || event.triplet) continue;
    if (!next || next.rest || next.continuation || next.triplet) continue;
    if (event.dur > 4.01) continue;
    if (Math.random() < probability) {
      event.tie = true;
      next.continuation = true;
    }
  }
  return events;
}

function countTokens(tokens, kind) {
  return tokens.filter(([, tokenKind]) => tokenKind === kind).length;
}

function hasDuration(tokens, predicate) {
  return tokens.some(([dur, kind]) => kind !== "r" && predicate(dur));
}

const LEVEL_1_PATTERNS = [
  [
    [8, "n"],
    [4, "n"],
    [4, "n"],
  ],
  [
    [4, "n"],
    [4, "n"],
    [8, "n"],
  ],
  [
    [4, "n"],
    [4, "n"],
    [4, "n"],
    [4, "n"],
  ],
  [
    [8, "n"],
    [8, "n"],
  ],
  [
    [4, "n"],
    [8, "n"],
    [4, "n"],
  ],
];

function buildLevel1() {
  return tokensToEvents(pick(LEVEL_1_PATTERNS));
}

const LEVEL_2_CELLS = [
  [[4, "n"]],
  [[2, "n"], [2, "n"]],
  [[4, "r"]],
  [[2, "r"], [2, "n"]],
  [[2, "n"], [2, "r"]],
];

function buildLevel2() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const tokens = flatten(
      Array.from({ length: 4 }, () => pick(LEVEL_2_CELLS)),
    );
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    if (notes < 4 || rests < 1 || rests > 2) continue;
    if (tokens.every(([, kind]) => kind === "n") && notes === 4) continue;
    return tokensToEvents(tokens);
  }
  return tokensToEvents(flatten(LEVEL_2_CELLS));
}

const LEVEL_3_BLOCKS = [
  { len: 8, cells: [[[6, "n"], [2, "n"]], [[2, "n"], [6, "n"]]] },
  { len: 8, cells: [[[8, "n"]]] },
  { len: 8, cells: [[[4, "n"], [3, "n"], [1, "n"]]] },
  { len: 8, cells: [[[4, "n"], [2, "n"], [2, "n"]]] },
  { len: 8, cells: [[[2, "n"], [2, "n"], [4, "n"]]] },
  { len: 8, cells: [[[4, "r"], [4, "n"]]] },
  { len: 8, cells: [[[4, "n"], [4, "r"]]] },
  { len: 8, cells: [[[2, "r"], [2, "n"], [2, "n"], [2, "n"]]] },
  { len: 4, cells: [[[4, "n"]], [[2, "n"], [2, "n"]], [[3, "n"], [1, "n"]]] },
  { len: 4, cells: [[[2, "r"], [2, "n"]], [[2, "n"], [2, "r"]]] },
  { len: 4, cells: [[[4, "r"]]] },
];

function buildLevel3() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const tokens = [];
    let filled = 0;
    while (filled < 16) {
      const remaining = 16 - filled;
      const options = LEVEL_3_BLOCKS.filter(
        (block) => block.len <= remaining,
      );
      const block = pick(options);
      tokens.push(...pick(block.cells));
      filled += block.len;
    }
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    if (notes < 4 || rests > 2) continue;
    if (!hasDuration(tokens, (dur) => Math.abs(dur - 6) < 0.01)) continue;
    return applyTies(tokensToEvents(tokens), 0.3);
  }
  return tokensToEvents(flatten(LEVEL_3_BLOCKS[0].cells));
}

const LEVEL_4_CELLS = [
  [[4, "n"]],
  [[2, "n"], [2, "n"]],
  [[2, "n"], [1, "n"], [1, "n"]],
  [[1, "n"], [1, "n"], [2, "n"]],
  [[1, "n"], [2, "n"], [1, "n"]],
  [[1, "n"], [1, "n"], [1, "n"], [1, "n"]],
  [[2, "r"], [2, "n"]],
  [[2, "n"], [2, "r"]],
  [[1, "r"], [1, "n"], [2, "n"]],
  [[4, "r"]],
];

function buildLevel4() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const beats = Array.from({ length: 4 }, () => pick(LEVEL_4_CELLS));
    const tokens = flatten(beats);
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    const sixteenthBeats = beats.filter((cell) =>
      hasDuration(cell, (dur) => Math.abs(dur - 1) < 0.01),
    ).length;
    if (notes < 4 || rests > 2 || sixteenthBeats < 2) continue;
    return applyTies(tokensToEvents(tokens), 0.12);
  }
  return tokensToEvents(
    flatten(Array.from({ length: 4 }, () => [[2, "n"], [1, "n"], [1, "n"]])),
  );
}

const LEVEL_5_BLOCKS = [
  [[2, "r"], [2, "n"], [2, "n"], [2, "n"]],
  [[2, "n"], [2, "r"], [2, "n"], [2, "n"]],
  [[2, "n"], [2, "n"], [2, "r"], [2, "n"]],
  [[2, "n"], [2, "n"], [2, "n"], [2, "r"]],
  [[2, "n"], [2, "n"], [2, "n"], [2, "n"]],
  [[3, "n"], [1, "n"], [2, "r"], [2, "n"]],
  [[2, "n"], [1, "n"], [1, "n"], [2, "r"], [2, "n"]],
  [[4, "n"], [2, "r"], [2, "n"]],
  [[2, "n"], [2, "r"], [1, "n"], [1, "n"], [2, "n"]],
];

function buildLevel5() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const tokens = flatten([pick(LEVEL_5_BLOCKS), pick(LEVEL_5_BLOCKS)]);
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    if (notes < 5 || rests > 2) continue;
    const events = applyTies(tokensToEvents(tokens), 0.42);
    if (!rests && !events.some((event) => event.tie)) continue;
    return events;
  }
  return tokensToEvents(flatten([LEVEL_5_BLOCKS[0], LEVEL_5_BLOCKS[1]]));
}

const LEVEL_6_CELLS = [
  [[6, "n"]],
  [[2, "n"], [2, "n"], [2, "n"]],
  [[4, "n"], [2, "n"]],
  [[2, "n"], [4, "n"]],
  [[2, "n"], [2, "r"], [2, "n"]],
  [[2, "r"], [2, "n"], [2, "n"]],
  [[2, "n"], [2, "n"], [2, "r"]],
  [[6, "r"]],
];

function buildLevel6() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const tokens = flatten([pick(LEVEL_6_CELLS), pick(LEVEL_6_CELLS)]);
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    if (notes < 3 || rests > 1) continue;
    return applyTies(tokensToEvents(tokens), 0.24);
  }
  return tokensToEvents(flatten([LEVEL_6_CELLS[1], LEVEL_6_CELLS[2]]));
}

const LEVEL_7_CELLS = [
  [[4, "n"]],
  [[2, "n"], [2, "n"]],
  [[2, "r"], [2, "n"]],
  [[2, "n"], [2, "r"]],
  [[2, "n"], [1, "n"], [1, "n"]],
  [[1, "n"], [1, "n"], [2, "n"]],
  [[3, "n"], [1, "n"]],
  [[4, "r"]],
];

function buildLevel7() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const tokens = flatten(
      Array.from({ length: 5 }, () => pick(LEVEL_7_CELLS)),
    );
    const notes = countTokens(tokens, "n");
    const rests = countTokens(tokens, "r");
    if (notes < 5 || rests > 2) continue;
    return applyTies(tokensToEvents(tokens), 0.24);
  }
  return tokensToEvents(
    flatten(Array.from({ length: 5 }, () => LEVEL_7_CELLS[0])),
  );
}

const TRIPLET_GROUP = [
  [4 / 3, "n", "tr"],
  [4 / 3, "n", "tr"],
  [4 / 3, "n", "tr"],
];

const LEVEL_8_CELLS = [
  [[4, "n"]],
  [[2, "n"], [2, "n"]],
  [[2, "r"], [2, "n"]],
  [[2, "n"], [2, "r"]],
  [[1, "r"], [1, "n"], [2, "n"]],
  [[2, "n"], [1, "n"], [1, "n"]],
  [[1, "n"], [1, "n"], [1, "r"], [1, "n"]],
  [[1, "n"], [2, "n"], [1, "n"]],
  [[4, "r"]],
];

function buildLevel8() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const beats = Array.from({ length: 4 }, () => pick(LEVEL_8_CELLS));
    const tripletCount = Math.random() < 0.5 ? 1 : 2;
    const indices = new Set();
    while (indices.size < tripletCount) {
      indices.add(Math.floor(Math.random() * 4));
    }
    indices.forEach((index) => {
      beats[index] = TRIPLET_GROUP;
    });
    const tokens = flatten(beats);
    const notes = countTokens(tokens, "n");
    const rests = tokens.filter(([, kind]) => kind === "r").length;
    if (notes < 5 || rests > 2) continue;
    const events = applyTies(tokensToEvents(tokens), 0.16);
    if (!events.some((event) => event.triplet)) continue;
    return events;
  }
  return tokensToEvents(
    [TRIPLET_GROUP, ...Array.from({ length: 3 }, () => LEVEL_8_CELLS[1])].flat(),
  );
}

const BUILDERS = {
  1: buildLevel1,
  2: buildLevel2,
  3: buildLevel3,
  4: buildLevel4,
  5: buildLevel5,
  6: buildLevel6,
  7: buildLevel7,
  8: buildLevel8,
};

let patternCounter = 0;

function clampLevel(levelId) {
  const numeric = Math.round(Number(levelId) || 1);
  return Math.min(RHYTHM_LEVELS.length, Math.max(1, numeric));
}

export function generatePattern(levelId = 1, bars = 1) {
  const safeLevel = clampLevel(levelId);
  const safeBars = Number(bars) === 2 ? 2 : 1;
  const level = RHYTHM_LEVELS[safeLevel - 1];
  const meter = RHYTHM_METERS[level.meter];
  const builder = BUILDERS[safeLevel];

  const events = [];
  for (let bar = 0; bar < safeBars; bar += 1) {
    const barEvents = builder();
    barEvents.forEach((event) => {
      events.push({ ...event, pos: event.pos + bar * meter.barUnits });
    });
  }

  let targetCounter = 0;
  const finalEvents = events.map((event, index) => {
    const isTarget = !event.rest && !event.continuation;
    return {
      ...event,
      id: index,
      targetIndex: isTarget ? targetCounter++ : -1,
    };
  });

  const targets = finalEvents
    .filter((event) => event.targetIndex >= 0)
    .map((event) => ({ index: event.targetIndex, pos: event.pos, dur: event.dur }));

  patternCounter += 1;
  return {
    id: patternCounter,
    levelId: safeLevel,
    levelName: level.name,
    meter: meter.label,
    meterDef: meter,
    bars: safeBars,
    events: finalEvents,
    targets,
  };
}

export function gradeOffset(offsetMs) {
  const abs = Math.abs(offsetMs);
  if (abs <= TIMING.PERFECT_MS) return "perfect";
  if (abs <= TIMING.GOOD_MS) return "good";
  if (abs <= TIMING.MISS_MS) return "miss";
  return null;
}

export function timingVerdict(avgMs, tappedCount = 1) {
  if (avgMs === null || avgMs === undefined || tappedCount <= 0) {
    return "No taps registered — on the next pass, use the Tap along button or press Space.";
  }
  const rounded = Math.round(avgMs);
  const abs = Math.abs(rounded);
  if (abs <= 8) return "Locked on the pulse — beautifully steady.";
  if (rounded > 0) {
    if (abs >= 28) return `Dragging behind by ~${abs} ms — lift the tempo feel.`;
    return `Slightly behind by ~${abs} ms — tap a touch sooner.`;
  }
  if (abs >= 28) return `Rushing ahead by ~${abs} ms — settle into the pulse.`;
  return `Slightly ahead by ~${abs} ms — ease back a little.`;
}

export function accuracyForCounts(perfect, good, total, extras = 0) {
  const denominator = Math.max(1, total + extras);
  return Math.max(
    0,
    Math.min(100, Math.round(((perfect + good * 0.65) / denominator) * 100)),
  );
}
