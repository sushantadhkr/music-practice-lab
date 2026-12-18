// Shared music theory helpers and instrument definitions used by the
// Chord Library and Scale Finder widgets.

export const ROOTS = [
  "C",
  "C#",
  "D♭",
  "D",
  "D#",
  "E♭",
  "E",
  "F",
  "F#",
  "G♭",
  "G",
  "G#",
  "A♭",
  "A",
  "A#",
  "B♭",
  "B",
];

export const SCALE_ROOTS = ROOTS;

export const INTERVALS_12 = [
  "R",
  "m2",
  "M2",
  "m3",
  "M3",
  "P4",
  "TT",
  "P5",
  "m6",
  "M6",
  "m7",
  "M7",
];

export const INTERVAL_OFFSETS = {
  R: 0,
  m2: 1,
  M2: 2,
  m3: 3,
  M3: 4,
  P4: 5,
  TT: 6,
  P5: 7,
  m6: 8,
  M6: 9,
  m7: 10,
  M7: 11,
};

export const SHARP_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export const FLAT_NAMES = [
  "C",
  "D♭",
  "D",
  "E♭",
  "E",
  "F",
  "G♭",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
];

export const FLAT_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"]);

export const NOTE_TO_PC = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

export const ROOT_TO_DATA_ROOT = (root) => root.replace("♭", "b");

export const toAsciiKey = (root) => root.replace("♭", "b");

export const pitchClass = (name) => {
  if (typeof name === "number") return ((name % 12) + 12) % 12;
  const normalized = String(name).replace("♭", "b").trim();
  const pc = NOTE_TO_PC[normalized];
  return pc === undefined ? 0 : pc;
};

export const intervalBetweenPcs = (notePc, rootPc) =>
  INTERVALS_12[(((notePc - rootPc) % 12) + 12) % 12];

export const intervalBetween = (note, root) =>
  intervalBetweenPcs(pitchClass(note), pitchClass(root));

export const mtof = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Instrument definitions --------------------------------------------------------
// `strings` holds the open-string MIDI notes ordered low pitch -> high pitch
// (matching the tuning data used by the reference diagrams).
export const INSTRUMENTS = {
  guitar: {
    key: "guitar",
    label: "Guitar",
    numberOfStrings: 6,
    numberOfFrets: 22,
    strings: [40, 45, 50, 55, 59, 64],
  },
  ukulele: {
    key: "ukulele",
    label: "Ukulele",
    numberOfStrings: 4,
    numberOfFrets: 15,
    strings: [67, 60, 64, 69],
  },
  mandolin: {
    key: "mandolin",
    label: "Mandolin",
    numberOfStrings: 4,
    numberOfFrets: 15,
    strings: [55, 62, 69, 76],
  },
  bass: {
    key: "bass",
    label: "Bass",
    numberOfStrings: 4,
    numberOfFrets: 22,
    strings: [28, 33, 38, 43],
  },
  piano: {
    key: "piano",
    label: "Piano",
    numberOfStrings: 1,
    numberOfFrets: 88,
    strings: [21],
    isPiano: true,
  },
};

export const SCALE_INSTRUMENT_KEYS = [
  "guitar",
  "ukulele",
  "mandolin",
  "bass",
  "piano",
];

export const CHORD_INSTRUMENT_KEYS = ["guitar", "ukulele", "mandolin", "bass"];

// Chords ------------------------------------------------------------------------
const ALPHABET = "abcdefghijklmnopqrstuvwxyz";

export function getChordTypes(types, instrumentKey) {
  if (instrumentKey === "ukulele") {
    const idx = types.findIndex((t) => t.name === "dim7");
    return idx >= 0 ? types.slice(0, idx + 1) : types;
  }
  if (instrumentKey === "bass") {
    const idx = types.findIndex((t) => t.name === "7");
    return idx >= 0 ? types.slice(0, idx + 1) : types;
  }
  if (instrumentKey === "mandolin") {
    return types.filter((t) =>
      ["Major", "minor", "7"].includes(t.name),
    );
  }
  return types;
}

function decodeFretChar(char) {
  if (char === "x") return null;
  return ALPHABET.indexOf(char);
}

function decodeFingerChar(char) {
  if (char === "x") return null;
  if (char === "t") return "T";
  const idx = ALPHABET.indexOf(char);
  if (idx < 0) return null;
  return String(idx);
}

/**
 * Decode compact voicing strings (`frets:fingers:name`) into a renderable
 * chord definition.
 */
export function decodeChordVoicing(instrumentKey, voicingString, root) {
  const [rawFrets = "", rawFingers = "", ...nameParts] = voicingString.split(":");
  const name = nameParts.join(":");
  const instrument = INSTRUMENTS[instrumentKey] || INSTRUMENTS.guitar;
  const rootPc = pitchClass(root);

  const frets = [...rawFrets].map(decodeFretChar);
  const fingers = [...rawFingers].map(decodeFingerChar);

  const notePcs = frets.map((fret, i) =>
    fret === null ? null : (instrument.strings[i] + fret) % 12,
  );
  const midis = frets.map((fret, i) =>
    fret === null ? null : instrument.strings[i] + fret,
  );
  const noteNames = notePcs.map((pc) =>
    pc === null ? null : SHARP_NAMES[pc],
  );
  const intervals = notePcs.map((pc) =>
    pc === null ? "x" : intervalBetweenPcs(pc, rootPc),
  );

  const playedFrets = frets.filter((fret) => fret !== null && fret > 0);
  const maxFret = playedFrets.length ? Math.max(...playedFrets) : 0;
  const minFret = playedFrets.length ? Math.min(...playedFrets) : 1;
  const fretOffset = maxFret > 4 ? minFret : 1;

  const displayedFrets = frets.map((fret) => {
    if (fret === null) return null;
    if (fret === 0) return 0;
    return fret - (fretOffset - 1);
  });

  const positiveDisplayed = displayedFrets.filter(
    (fret) => fret !== null && fret > 0,
  );
  const maxDisplayed = positiveDisplayed.length
    ? Math.max(...positiveDisplayed)
    : 4;
  const minDisplayed = positiveDisplayed.length
    ? Math.min(...positiveDisplayed)
    : 1;
  const fretCount = Math.max(4, maxDisplayed - minDisplayed + 1);

  // Find finger barres (same finger used on two or more strings at the same fret).
  const fingerGroups = new Map();
  fingers.forEach((finger, stringIndex) => {
    if (!finger || finger === "0" || finger === "T") return;
    const fret = frets[stringIndex];
    if (fret === null || fret <= 0) return;
    if (!fingerGroups.has(finger)) fingerGroups.set(finger, []);
    fingerGroups.get(finger).push({ stringIndex, fret });
  });

  const barres = [];
  fingerGroups.forEach((entries, finger) => {
    if (entries.length < 2) return;
    const fret = entries[0].fret;
    if (!entries.every((entry) => entry.fret === fret)) return;
    const indices = entries.map((entry) => entry.stringIndex);
    const stringStart = Math.min(...indices);
    const stringEnd = Math.max(...indices);
    if (stringEnd - stringStart < 1) return;
    barres.push({
      finger,
      fret,
      stringStart,
      stringEnd,
    });
  });

  return {
    instrument: instrumentKey,
    name: name || root,
    root,
    frets,
    fingers,
    displayedFrets,
    fretOffset,
    fretCount,
    notes: noteNames,
    intervals,
    midis,
    notePcs,
    barres,
    strings: instrument.strings,
  };
}

// Scales ------------------------------------------------------------------------
// Transpose the C-position windows into the requested key, wrapping down an
// octave when the window runs off the end of the neck.
export function getTransposedPositions(scaleDef, root, numberOfFrets) {
  if (!scaleDef?.guitarPositionsInC?.length) return [];
  const keyOffset = pitchClass(root);
  return scaleDef.guitarPositionsInC.map((pos, index) => {
    let startingFret = pos.startingFret + keyOffset;
    let endingFret = pos.endingFret + keyOffset;
    if (endingFret > numberOfFrets) {
      startingFret -= 12;
      endingFret -= 12;
    }
    return { positionIndex: index, startingFret, endingFret };
  });
}

export function getPositionIndicesForFret(fret, positions) {
  if (!positions?.length) return [];
  return positions
    .filter(
      (pos) =>
        (fret >= pos.startingFret && fret <= pos.endingFret) ||
        (fret + 12 >= pos.startingFret && fret + 12 <= pos.endingFret) ||
        (fret - 12 >= pos.startingFret && fret - 12 <= pos.endingFret),
    )
    .map((pos) => pos.positionIndex);
}

export function resolveNoteNames(root) {
  const key = toAsciiKey(root);
  return FLAT_KEYS.has(key) ? FLAT_NAMES : SHARP_NAMES;
}

/**
 * Build the scale layout for a fretted instrument.
 */
export function buildScaleData(scaleDef, root, instrumentKey) {
  const instrument = INSTRUMENTS[instrumentKey] || INSTRUMENTS.guitar;
  const rootPc = pitchClass(root);
  const noteNames = resolveNoteNames(root);
  const offsets = (scaleDef?.intervals || []).map(
    (interval) => INTERVAL_OFFSETS[interval] ?? 0,
  );
  const intervalByOffset = new Map(
    (scaleDef?.intervals || []).map((interval) => [
      INTERVAL_OFFSETS[interval],
      interval,
    ]),
  );
  const scaleSet = new Set(offsets.map((offset) => (rootPc + offset) % 12));

  const isFrettedNeck =
    instrumentKey === "guitar" || instrumentKey === "bass";
  const positions = isFrettedNeck
    ? getTransposedPositions(scaleDef, root, instrument.numberOfFrets)
    : null;

  const strings = instrument.strings.map((openMidi, stringIndex) => {
    const notes = [];
    for (let fret = 0; fret <= instrument.numberOfFrets; fret++) {
      const pc = (openMidi + fret) % 12;
      if (!scaleSet.has(pc)) continue;
      const intervalOffset = (((pc - rootPc) % 12) + 12) % 12;
      notes.push({
        stringIndex,
        stringNumber: instrument.numberOfStrings - stringIndex,
        fret,
        midiNote: openMidi + fret,
        frequency: Number(mtof(openMidi + fret).toFixed(3)),
        pitchClass: pc,
        note: noteNames[pc],
        interval: intervalByOffset.get(intervalOffset) || "",
        positionIndices: positions
          ? getPositionIndicesForFret(fret, positions)
          : [],
      });
    }
    return {
      stringIndex,
      stringNumber: instrument.numberOfStrings - stringIndex,
      notes,
    };
  });

  return {
    instrument,
    instrumentKey,
    root,
    rootPc,
    noteNames,
    notes: strings.flatMap((s) => s.notes),
    strings,
    positions,
  };
}

export const PIANO_OCTAVE_RANGES = {
  1: { start: 60, end: 71 },
  2: { start: 48, end: 71 },
  4: { start: 36, end: 83 },
};

export function buildPianoNotes(scaleDef, root, octaves) {
  const rootPc = pitchClass(root);
  const noteNames = resolveNoteNames(root);
  const offsets = (scaleDef?.intervals || []).map(
    (interval) => INTERVAL_OFFSETS[interval] ?? 0,
  );
  const scaleSet = new Set(offsets.map((offset) => (rootPc + offset) % 12));
  const intervalByOffset = new Map(
    (scaleDef?.intervals || []).map((interval) => [
      INTERVAL_OFFSETS[interval],
      interval,
    ]),
  );
  const range = PIANO_OCTAVE_RANGES[octaves] || PIANO_OCTAVE_RANGES[2];
  const notes = [];
  for (let midi = range.start; midi <= range.end; midi++) {
    const pc = ((midi % 12) + 12) % 12;
    if (!scaleSet.has(pc)) continue;
    const intervalOffset = (((pc - rootPc) % 12) + 12) % 12;
    notes.push({
      midiNote: midi,
      pitchClass: pc,
      note: noteNames[pc],
      interval: intervalByOffset.get(intervalOffset) || "",
      positionIndices: [],
    });
  }
  return notes;
}

// Colors ------------------------------------------------------------------------
export const SCALE_COLOR_MODES = ["one", "two", "full"];
export const CHORD_COLOR_MODES = ["single", "two", "full"];

const COLOR_TOKENS = {
  sky: {
    bg: "bg-sky-600",
    fill: "fill-sky-600",
    stroke: "stroke-sky-600",
    border: "border-sky-600",
    hex: "#0284c7",
  },
  rose: {
    bg: "bg-rose-500",
    fill: "fill-rose-500",
    stroke: "stroke-rose-500",
    border: "border-rose-500",
    hex: "#f43f5e",
  },
  cyan: {
    bg: "bg-cyan-500",
    fill: "fill-cyan-500",
    stroke: "stroke-cyan-500",
    border: "border-cyan-500",
    hex: "#06b6d4",
  },
  indigo: {
    bg: "bg-indigo-500",
    fill: "fill-indigo-500",
    stroke: "stroke-indigo-500",
    border: "border-indigo-500",
    hex: "#6366f1",
  },
  amber: {
    bg: "bg-amber-500",
    fill: "fill-amber-500",
    stroke: "stroke-amber-500",
    border: "border-amber-500",
    hex: "#f59e0b",
  },
  emerald: {
    bg: "bg-emerald-600",
    fill: "fill-emerald-600",
    stroke: "stroke-emerald-600",
    border: "border-emerald-600",
    hex: "#059669",
  },
  violet: {
    bg: "bg-violet-500",
    fill: "fill-violet-500",
    stroke: "stroke-violet-500",
    border: "border-violet-500",
    hex: "#8b5cf6",
  },
};

const FULL_INTERVAL_TOKENS = {
  R: COLOR_TOKENS.sky,
  m3: COLOR_TOKENS.cyan,
  M3: COLOR_TOKENS.indigo,
  P4: COLOR_TOKENS.amber,
  TT: COLOR_TOKENS.rose,
  P5: COLOR_TOKENS.emerald,
  m7: COLOR_TOKENS.violet,
  M7: COLOR_TOKENS.violet,
};

export function getIntervalColor(interval, mode, family = "scale") {
  if (family === "chord") {
    if (mode === "single") return COLOR_TOKENS.rose;
    if (mode === "two") {
      return interval === "R" ? COLOR_TOKENS.sky : COLOR_TOKENS.rose;
    }
    return FULL_INTERVAL_TOKENS[interval] || COLOR_TOKENS.rose;
  }
  if (mode === "one") return COLOR_TOKENS.rose;
  if (mode === "two") {
    return interval === "R" ? COLOR_TOKENS.sky : COLOR_TOKENS.rose;
  }
  return FULL_INTERVAL_TOKENS[interval] || COLOR_TOKENS.rose;
}
