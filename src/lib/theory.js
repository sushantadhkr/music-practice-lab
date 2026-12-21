import {
  FLAT_KEYS,
  FLAT_NAMES,
  INTERVAL_OFFSETS,
  SHARP_NAMES,
  pitchClass,
  toAsciiKey,
} from "./music";

export const MAJOR_KEYS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];
export const KEY_OPTIONS = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F", "C#", "Gb", "Cb"];

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];
const ROMAN_BASE = ["I", "II", "III", "IV", "V", "VI", "VII"];

/** Seven church modes with their interval steps from the tonic. */
export const CHURCH_MODES = [
  { value: "Major", label: "Major (Ionian)", steps: [0, 2, 4, 5, 7, 9, 11], rotation: 0 },
  { value: "Minor", label: "Minor (Aeolian)", steps: [0, 2, 3, 5, 7, 8, 10], rotation: 5 },
  { value: "Dorian", label: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10], rotation: 1 },
  { value: "Phrygian", label: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10], rotation: 2 },
  { value: "Lydian", label: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11], rotation: 3 },
  { value: "Mixolydian", label: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10], rotation: 4 },
  { value: "Locrian", label: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10], rotation: 6 },
];

export const MODE_OPTIONS = CHURCH_MODES.map(({ value, label }) => ({
  value,
  label,
}));

export function getModeDefinition(mode) {
  return (
    CHURCH_MODES.find(
      (item) => item.value.toLowerCase() === String(mode || "").toLowerCase(),
    ) || CHURCH_MODES[0]
  );
}

function isFlatKey(majorKey) {
  return FLAT_KEYS.has(toAsciiKey(majorKey));
}

const PARENT_MAJOR_BY_PC = [
  "C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B",
];

function preferFlatNamesForMode(tonicPc, modeDef) {
  const parentPc =
    (tonicPc - MAJOR_STEPS[modeDef.rotation] + 12) % 12;
  return isFlatKey(PARENT_MAJOR_BY_PC[parentPc]);
}

function triadMidis(rootPc, quality) {
  const third = quality === "m" || quality === "dim" ? 3 : 4;
  const fifth = quality === "dim" ? 6 : quality === "aug" ? 8 : 7;
  const root = 60 + rootPc;
  return [root, root + third, root + fifth];
}

function buildDiatonicTriads(tonicPc, steps, names) {
  const noteAt = (index) => steps[index % 7] + Math.floor(index / 7) * 12;
  return steps.map((step, degree) => {
    const rootStep = steps[degree];
    const third = (((noteAt(degree + 2) - rootStep) % 12) + 12) % 12;
    const fifth = (((noteAt(degree + 4) - rootStep) % 12) + 12) % 12;
    let quality = "";
    let suffix = "";
    let roman = ROMAN_BASE[degree];
    if (third === 3 && fifth === 7) {
      quality = "m";
      suffix = "m";
      roman = roman.toLowerCase();
    } else if (third === 3 && fifth === 6) {
      quality = "dim";
      suffix = "dim";
      roman = `${roman.toLowerCase()}°`;
    } else if (third === 4 && fifth === 8) {
      quality = "aug";
      suffix = "aug";
      roman = `${roman}+`;
    }
    const pc = (tonicPc + step) % 12;
    const rootName = names[pc];
    return {
      degree,
      roman,
      quality,
      pc,
      rootName,
      rootKey: toAsciiKey(rootName),
      chordType:
        quality === "m"
          ? "minor"
          : quality === "dim"
            ? "dim"
            : quality === "aug"
              ? "aug"
              : "Major",
      name: `${rootName}${suffix}`,
      midis: triadMidis(pc, quality),
    };
  });
}

/**
 * Seven diatonic triads for a key signature. `majorKey` is the name of the
 * major key (e.g. "C", "F#", "Bb"); when `mode` is "minor" the relative minor
 * (la-based) scale of that key signature is returned.
 */
export function getDiatonicChords(majorKey, mode = "major") {
  const safeKey = KEY_OPTIONS.includes(majorKey) || majorKey ? majorKey : "C";
  const majorPc = pitchClass(toAsciiKey(safeKey));
  const isMinor = String(mode).toLowerCase() === "minor";
  const tonicPc = isMinor ? (majorPc + 9) % 12 : majorPc;
  const names = isFlatKey(safeKey) ? FLAT_NAMES : SHARP_NAMES;
  return buildDiatonicTriads(
    tonicPc,
    isMinor ? MINOR_STEPS : MAJOR_STEPS,
    names,
  );
}

/**
 * Diatonic triads for any tonic + church mode (Major, Minor, Dorian, etc.).
 */
export function getDiatonicChordsForKey(keyRoot, mode = "Major") {
  const modeDef = getModeDefinition(mode);
  const safeKey = keyRoot || "C";
  const tonicPc = pitchClass(toAsciiKey(safeKey));
  const preferFlats =
    String(safeKey).includes("b") ||
    isFlatKey(safeKey) ||
    preferFlatNamesForMode(tonicPc, modeDef);
  const names = preferFlats ? FLAT_NAMES : SHARP_NAMES;
  return buildDiatonicTriads(tonicPc, modeDef.steps, names);
}

/** Twelve major positions around the circle of fifths, clockwise from 12 o'clock. */
export const CIRCLE_POSITIONS = [
  { major: "C", minor: "Am", flats: 0, sharps: 0 },
  { major: "G", minor: "Em", flats: 0, sharps: 1 },
  { major: "D", minor: "Bm", flats: 0, sharps: 2 },
  { major: "A", minor: "F#m", flats: 0, sharps: 3 },
  { major: "E", minor: "C#m", flats: 0, sharps: 4 },
  { major: "B", minor: "G#m", flats: 0, sharps: 5 },
  { major: "F#", minor: "D#m", flats: 0, sharps: 6 },
  { major: "Db", minor: "Bbm", flats: 5, sharps: 0 },
  { major: "Ab", minor: "Fm", flats: 4, sharps: 0 },
  { major: "Eb", minor: "Cm", flats: 3, sharps: 0 },
  { major: "Bb", minor: "Gm", flats: 2, sharps: 0 },
  { major: "F", minor: "Dm", flats: 1, sharps: 0 },
];

const KEY_ALIASES = {
  "C#": "Db",
  Gb: "F#",
  "C#m": "D#m",
  "G#m": "Abm",
  "D#m": "Ebm",
  "A#m": "Bbm",
  "Gbm": "F#m",
  "Cbm": "Bm",
  Dbm: "C#m",
  Ebm: "D#m",
  Abm: "G#m",
  Bbm: "Bbm",
};

export function normalizeCircleKey(key, mode = "major") {
  if (!key) return { major: "C", mode };
  const raw = String(key);
  if (raw.endsWith("m")) {
    const alias = KEY_ALIASES[raw] || raw;
    const found = CIRCLE_POSITIONS.find((p) => p.minor === alias);
    if (found) return { major: found.major, mode: "minor" };
  }
  const alias = KEY_ALIASES[raw] || raw;
  const found = CIRCLE_POSITIONS.find((p) => p.major === alias);
  if (found) return { major: found.major, mode };
  return { major: "C", mode };
}

export const INTERVALS = [
  { name: "m2", semitones: 1, full: "Minor 2nd" },
  { name: "M2", semitones: 2, full: "Major 2nd" },
  { name: "m3", semitones: 3, full: "Minor 3rd" },
  { name: "M3", semitones: 4, full: "Major 3rd" },
  { name: "P4", semitones: 5, full: "Perfect 4th" },
  { name: "TT", semitones: 6, full: "Tritone" },
  { name: "P5", semitones: 7, full: "Perfect 5th" },
  { name: "m6", semitones: 8, full: "Minor 6th" },
  { name: "M6", semitones: 9, full: "Major 6th" },
  { name: "m7", semitones: 10, full: "Minor 7th" },
  { name: "M7", semitones: 11, full: "Major 7th" },
  { name: "P8", semitones: 12, full: "Octave" },
];

export const CHROMATIC_NOTES = [
  "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

export const SCALE_LIBRARY = [
  { label: "Major", def: "Major" },
  { label: "Natural Minor", def: "Minor" },
  { label: "Harmonic Minor", def: "Harmonic Minor" },
  { label: "Melodic Minor", def: "Melodic Minor" },
  { label: "Dorian", def: "Dorian" },
  { label: "Phrygian", def: "Phrygian" },
  { label: "Lydian", def: "Lydian" },
  { label: "Mixolydian", def: "Mixolydian" },
  { label: "Locrian", def: "Locrian" },
  { label: "Major Pentatonic", def: "Major Pentatonic" },
  { label: "Minor Pentatonic", def: "Minor Pentatonic" },
  { label: "Blues", def: "Blues" },
];

/** Build note names for a scale from compact interval strings (e.g. ["R","M3","P5"]). */
export function buildScaleNoteNames(rootName, intervals) {
  const first = rootName.split("/")[0];
  const asciiRoot = first.replace("♯", "#").replace("♭", "b");
  const rootPc = pitchClass(asciiRoot);
  const preferSharps = rootName.includes("♯") || rootName.includes("#");
  const names = preferSharps ? SHARP_NAMES : FLAT_NAMES;
  const offsets = (intervals || []).map((name) => INTERVAL_OFFSETS[name] ?? 0);
  return offsets.map((offset) => names[(rootPc + offset) % 12]);
}

export const ROOT_CHOICES = [
  "C", "C♯/D♭", "D", "D♯/E♭", "E", "F", "F♯/G♭", "G", "G♯/A♭", "A", "A♯/B♭", "B",
];

export const ROOT_PC = {
  C: 0, "C♯/D♭": 1, D: 2, "D♯/E♭": 3, E: 4, F: 5, "F♯/G♭": 6, G: 7, "G♯/A♭": 8, A: 9, "A♯/B♭": 10, B: 11,
};
