import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
  Guitar,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
} from "lucide-react";
import chordData from "../../data/chords.json";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import ChordDiagram from "./music/ChordDiagram";
import { playChord, playMidiNote } from "../../lib/audio";
import {
  INTERVAL_OFFSETS,
  decodeChordVoicing,
  pitchClass,
} from "../../lib/music";

const MAX_GUESSES = 6;

const KEYS = [
  { name: "C", flat: false },
  { name: "G", flat: false },
  { name: "D", flat: false },
  { name: "A", flat: false },
  { name: "E", flat: false },
  { name: "F", flat: true },
  { name: "Bb", flat: true },
  { name: "Eb", flat: true },
];

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_DATA = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_DATA = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

const QUALITIES = [
  { name: "Major", label: "major", suffix: "" },
  { name: "minor", label: "minor", suffix: "m" },
  { name: "7", label: "dominant 7th", suffix: "7" },
  { name: "m7", label: "minor 7th", suffix: "m7" },
  { name: "Maj7", label: "major 7th", suffix: "maj7" },
  { name: "sus4", label: "sus4", suffix: "sus4" },
  { name: "sus2", label: "sus2", suffix: "sus2" },
  { name: "6", label: "6th", suffix: "6" },
  { name: "dim", label: "diminished", suffix: "dim" },
  { name: "aug", label: "augmented", suffix: "aug" },
  { name: "m6", label: "minor 6th", suffix: "m6" },
];

const CHORD_TYPE_BY_NAME = new Map(chordData.types.map((type) => [type.name, type]));

const MODE_OPTIONS = [
  { value: "daily", label: "Daily puzzle" },
  { value: "practice", label: "Practice" },
];
const BOARD_OPTIONS = [
  { value: "fretboard", label: "Fretboard" },
  { value: "piano", label: "Piano" },
];

const FRET_STRINGS = [
  { label: "e", baseMidi: 64, name: "high E" },
  { label: "B", baseMidi: 59, name: "B" },
  { label: "G", baseMidi: 55, name: "G" },
  { label: "D", baseMidi: 50, name: "D" },
  { label: "A", baseMidi: 45, name: "A" },
  { label: "E", baseMidi: 40, name: "low E" },
];
const FRETS = 12;
const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);

const PIANO_START = 60;
const PIANO_END = 83;
const WHITE_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let value = seed;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function prettyNote(name) {
  return name.replace("#", "♯").replace(/^([A-G])b$/, "$1♭");
}

function getDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getYesterdayKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() - 1);
  return getDateKey(date);
}

function formatDateLabel(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function sanitizeGuesses(raw) {
  if (!Array.isArray(raw)) return [];
  const output = [];
  for (const value of raw) {
    const pc = Number(value);
    if (
      Number.isInteger(pc) &&
      pc >= 0 &&
      pc < 12 &&
      !output.includes(pc)
    ) {
      output.push(pc);
      if (output.length >= MAX_GUESSES) break;
    }
  }
  return output;
}

function deriveStatus(guesses, tones) {
  if (tones.length > 0 && tones.every((tone) => guesses.includes(tone))) {
    return "won";
  }
  if (guesses.length >= MAX_GUESSES) return "lost";
  return "playing";
}

function buildPuzzle(dateKey) {
  const seeded = typeof dateKey === "string" && dateKey.length > 0;
  const rng = seeded ? mulberry32(hashString(`fretle|${dateKey}`)) : Math.random;
  const keyDef = KEYS[Math.floor(rng() * KEYS.length)];
  const keyPc = pitchClass(keyDef.name);
  const degree = Math.floor(rng() * MAJOR_STEPS.length);
  const rootPc = (keyPc + MAJOR_STEPS[degree]) % 12;
  const dataNames = keyDef.flat ? FLAT_DATA : SHARP_DATA;
  const displayNames = dataNames.map(prettyNote);
  const rootData = dataNames[rootPc];
  const rootDisplay = displayNames[rootPc];
  const keyDisplay = prettyNote(keyDef.name);
  const keyScalePcs = MAJOR_STEPS.map((offset) => (keyPc + offset) % 12);

  const options = QUALITIES.map((quality) => {
    const entry = chordData.voicings.guitar?.[`${rootData}|${quality.name}`];
    const typeDef = CHORD_TYPE_BY_NAME.get(quality.name);
    if (!entry || !Array.isArray(entry.v) || entry.v.length === 0 || !typeDef) {
      return null;
    }
    const toneSet = new Set(
      typeDef.intervals.map(
        (interval) => (rootPc + (INTERVAL_OFFSETS[interval] ?? 0)) % 12,
      ),
    );
    if (toneSet.size < 3) return null;
    return { ...quality, typeDef, tones: [...toneSet], voicings: entry.v };
  }).filter(Boolean);

  const quality = options[Math.floor(rng() * options.length)];
  let voicingString = quality.voicings[0];
  let decoded = decodeChordVoicing("guitar", voicingString, rootDisplay);
  const firstCovered = new Set(
    decoded.notePcs.filter((pc) => pc !== null && pc !== undefined),
  );
  if (!quality.tones.every((tone) => firstCovered.has(tone))) {
    for (const candidate of quality.voicings) {
      const trial = decodeChordVoicing("guitar", candidate, rootDisplay);
      const covered = new Set(
        trial.notePcs.filter((pc) => pc !== null && pc !== undefined),
      );
      if (quality.tones.every((tone) => covered.has(tone))) {
        voicingString = candidate;
        decoded = trial;
        break;
      }
    }
  }

  let chordName;
  if (quality.name === "Major") {
    chordName = `${rootDisplay} major`;
  } else if (quality.name === "minor") {
    chordName = `${rootDisplay} minor`;
  } else {
    chordName = `${rootDisplay}${quality.suffix}`;
  }
  const chord = {
    ...decoded,
    name: chordName,
  };

  return {
    dateKey: seeded ? dateKey : null,
    keyName: keyDef.name,
    keyDisplay,
    keyPc,
    keyScalePcs,
    rootPc,
    rootDisplay,
    rootData,
    quality: quality.name,
    qualityLabel: quality.label,
    chordName,
    tones: quality.tones,
    chord,
    displayNames,
    voicingString,
  };
}

export default function Fretle({
  mode: modeProp,
  board: boardProp,
  dailyDate: dailyDateProp,
  dailyGuesses: dailyGuessesProp,
  streak: streakProp,
  bestStreak: bestStreakProp,
  lastWinDate: lastWinDateProp,
  practiceWins: practiceWinsProp,
  onUpdateWidgetProps,
}) {
  const [todayKey] = useState(() => getDateKey());
  const dailyPuzzle = useMemo(() => buildPuzzle(todayKey), [todayKey]);
  const savedToday = dailyDateProp === todayKey;
  const initialDailyGuesses = savedToday
    ? sanitizeGuesses(dailyGuessesProp)
    : [];
  const initialDailyStatus = savedToday
    ? deriveStatus(initialDailyGuesses, dailyPuzzle.tones)
    : "playing";

  const [mode, setMode] = useState(() =>
    modeProp === "practice" ? "practice" : "daily",
  );
  const [board, setBoard] = useState(() =>
    boardProp === "piano" ? "piano" : "fretboard",
  );
  const [dailyGuesses, setDailyGuesses] = useState(initialDailyGuesses);
  const [dailyStatus, setDailyStatus] = useState(initialDailyStatus);
  const [streak, setStreak] = useState(() =>
    Math.max(0, Math.round(Number(streakProp) || 0)),
  );
  const [bestStreak, setBestStreak] = useState(() =>
    Math.max(0, Math.round(Number(bestStreakProp) || 0)),
  );
  const [lastWinDate, setLastWinDate] = useState(() =>
    typeof lastWinDateProp === "string" ? lastWinDateProp : "",
  );
  const [practiceWins, setPracticeWins] = useState(() =>
    Math.max(0, Math.round(Number(practiceWinsProp) || 0)),
  );

  const [practicePuzzle, setPracticePuzzle] = useState(() => buildPuzzle(null));
  const [practiceGuesses, setPracticeGuesses] = useState([]);
  const [practiceStatus, setPracticeStatus] = useState("playing");
  const [feedback, setFeedback] = useState(null);

  const mountedRef = useRef(true);
  const chordTimerRef = useRef(null);
  const streakRef = useRef(streak);
  const bestStreakRef = useRef(bestStreak);
  const lastWinRef = useRef(lastWinDate);
  const practiceWinsRef = useRef(practiceWins);
  streakRef.current = streak;
  bestStreakRef.current = bestStreak;
  lastWinRef.current = lastWinDate;
  practiceWinsRef.current = practiceWins;

  const isDaily = mode === "daily";
  const puzzle = isDaily ? dailyPuzzle : practicePuzzle;
  const guesses = isDaily ? dailyGuesses : practiceGuesses;
  const status = isDaily ? dailyStatus : practiceStatus;
  const solved = status === "won";
  const lost = status === "lost";
  const over = status !== "playing";
  const displayNames = puzzle.displayNames;

  const guessStatusByPc = useMemo(() => {
    const map = new Map();
    for (const pc of guesses) {
      if (puzzle.tones.includes(pc)) map.set(pc, "tone");
      else if (puzzle.keyScalePcs.includes(pc)) map.set(pc, "close");
      else map.set(pc, "miss");
    }
    return map;
  }, [guesses, puzzle]);

  const toneSet = useMemo(() => new Set(puzzle.tones), [puzzle]);

  useEffect(() => {
    onUpdateWidgetProps?.({
      mode,
      board,
      dailyDate: todayKey,
      dailyGuesses,
      dailyStatus,
      streak,
      bestStreak,
      lastWinDate,
      practiceWins,
    });
  }, [
    mode,
    board,
    todayKey,
    dailyGuesses,
    dailyStatus,
    streak,
    bestStreak,
    lastWinDate,
    practiceWins,
    onUpdateWidgetProps,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (chordTimerRef.current) {
        clearTimeout(chordTimerRef.current);
        chordTimerRef.current = null;
      }
    };
  }, []);

  const queueChordSound = useCallback((chord) => {
    if (chordTimerRef.current) clearTimeout(chordTimerRef.current);
    chordTimerRef.current = setTimeout(() => {
      chordTimerRef.current = null;
      if (!mountedRef.current) return;
      playChord(
        chord.midis.filter((midi) => Number.isFinite(midi)),
        "guitar",
        85,
      );
    }, 220);
  }, []);

  const handleGuess = useCallback(
    (pc, midi, sourceBoard) => {
      if (status !== "playing") return;
      if (guesses.includes(pc)) {
        setFeedback({
          type: "info",
          text: `${displayNames[pc]} is already on your board.`,
        });
        return;
      }
      const isTone = puzzle.tones.includes(pc);
      const isClose = puzzle.keyScalePcs.includes(pc);
      playMidiNote(
        Number.isFinite(midi)
          ? midi
          : sourceBoard === "piano"
            ? 60 + pc
            : 48 + pc,
        sourceBoard === "piano" ? "piano" : "guitar",
        { duration: 0.65 },
      );
      const nextGuesses = [...guesses, pc];
      const nextSolved = puzzle.tones.every((tone) =>
        nextGuesses.includes(tone),
      );
      const nextStatus = nextSolved
        ? "won"
        : nextGuesses.length >= MAX_GUESSES
          ? "lost"
          : "playing";
      const noteName = displayNames[pc];
      let text;
      if (isTone) {
        const remaining = puzzle.tones.filter(
          (tone) => !nextGuesses.includes(tone),
        ).length;
        text =
          remaining > 0
            ? `${noteName} is in the chord — ${remaining} tone${
                remaining === 1 ? "" : "s"
              } left to find.`
            : `${noteName} is in the chord!`;
      } else if (isClose) {
        text = `${noteName} is in ${puzzle.keyDisplay} major, but not in the chord.`;
      } else {
        text = `${noteName} is outside ${puzzle.keyDisplay} major and not in the chord.`;
      }
      let feedbackType = isTone ? "tone" : isClose ? "close" : "miss";
      if (nextSolved) {
        text = `Solved! ${puzzle.chordName} = ${puzzle.tones
          .map((tone) => displayNames[tone])
          .join(" · ")}.`;
        feedbackType = "won";
      } else if (nextStatus === "lost") {
        text = `Out of guesses — the chord was ${puzzle.chordName}.`;
        feedbackType = "lost";
      }

      if (isDaily) {
        setDailyGuesses(nextGuesses);
        setDailyStatus(nextStatus);
        if (nextSolved) {
          if (lastWinRef.current !== todayKey) {
            const yesterday = getYesterdayKey(todayKey);
            const nextStreak =
              lastWinRef.current === yesterday
                ? streakRef.current + 1
                : 1;
            streakRef.current = nextStreak;
            setStreak(nextStreak);
            if (nextStreak > bestStreakRef.current) {
              bestStreakRef.current = nextStreak;
              setBestStreak(nextStreak);
            }
            lastWinRef.current = todayKey;
            setLastWinDate(todayKey);
          }
        } else if (nextStatus === "lost") {
          if (streakRef.current !== 0) {
            streakRef.current = 0;
            setStreak(0);
          }
        }
      } else {
        setPracticeGuesses(nextGuesses);
        setPracticeStatus(nextStatus);
        if (nextSolved) {
          const nextWins = practiceWinsRef.current + 1;
          practiceWinsRef.current = nextWins;
          setPracticeWins(nextWins);
        }
      }

      setFeedback({ type: feedbackType, text });
      if (nextSolved) queueChordSound(puzzle.chord);
    },
    [
      displayNames,
      guesses,
      isDaily,
      puzzle,
      queueChordSound,
      status,
      todayKey,
    ],
  );

  const handleModeChange = (nextMode) => {
    const value = nextMode === "practice" ? "practice" : "daily";
    setMode(value);
    setFeedback(null);
    if (value === "practice" && practiceStatus !== "playing") {
      setPracticePuzzle(buildPuzzle(null));
      setPracticeGuesses([]);
      setPracticeStatus("playing");
    }
  };

  const handleBoardChange = (nextBoard) => {
    setBoard(nextBoard === "piano" ? "piano" : "fretboard");
  };

  const handleNewPractice = () => {
    if (mode !== "practice") return;
    setPracticePuzzle(buildPuzzle(null));
    setPracticeGuesses([]);
    setPracticeStatus("playing");
    setFeedback(null);
  };

  const playRevealChord = () => {
    playChord(
      puzzle.chord.midis.filter((midi) => Number.isFinite(midi)),
      "guitar",
      85,
    );
  };

  const handleRevealString = (midi) => {
    if (Number.isFinite(midi)) {
      playMidiNote(midi, "guitar", { duration: 0.9 });
    }
  };

  const cellClassForPc = (pc) => {
    if (over) return toneSet.has(pc) ? "answer" : "";
    return guessStatusByPc.get(pc) || "";
  };

  const guessesLeft = Math.max(0, MAX_GUESSES - guesses.length);
  let statusText = "";
  if (feedback) {
    statusText = feedback.text;
  } else if (solved) {
    statusText = `Solved! ${puzzle.chordName}.`;
  } else if (lost) {
    statusText = `Out of guesses — the chord was ${puzzle.chordName}.`;
  } else if (guesses.length === 0) {
    statusText = `The hidden chord is built on ${puzzle.rootDisplay}. Test a note on the ${board}.`;
  } else {
    statusText = "Keep testing notes — find every chord tone.";
  }

  const renderBoard = () => {
    if (board === "piano") {
      const whiteKeys = [];
      for (let midi = PIANO_START; midi <= PIANO_END; midi += 1) {
        if (WHITE_PCS.has(midi % 12)) whiteKeys.push(midi);
      }
      return (
        <div
          className="frt-piano-wrap"
          role="group"
          aria-label="Fretle piano keys"
        >
          <div className="frt-piano">
            {whiteKeys.map((midi) => {
              const pc = midi % 12;
              const nextMidi = midi + 1;
              const hasBlack =
                nextMidi <= PIANO_END && !WHITE_PCS.has(nextMidi % 12);
              const blackPc = nextMidi % 12;
              return (
                <div className="frt-piano-key" key={midi}>
                  <button
                    type="button"
                    className={`frt-white ${cellClassForPc(pc)}`}
                    onClick={() => handleGuess(pc, midi, "piano")}
                    aria-label={`Piano key ${displayNames[pc]}`}
                    title={displayNames[pc]}
                  >
                    <span>{displayNames[pc]}</span>
                  </button>
                  {hasBlack ? (
                    <button
                      type="button"
                      className={`frt-black ${cellClassForPc(blackPc)}`}
                      onClick={() =>
                        handleGuess(blackPc, nextMidi, "piano")
                      }
                      aria-label={`Piano key ${displayNames[blackPc]}`}
                      title={displayNames[blackPc]}
                    >
                      <span>{displayNames[blackPc]}</span>
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="frt-board-wrap">
        <div
          className="frt-board"
          role="grid"
          aria-label="Fretle guitar fretboard"
        >
          <div className="frt-board-head">
            <span className="frt-string-label" />
            {Array.from({ length: FRETS + 1 }, (_, fret) => (
              <span
                key={fret}
                className={`frt-fret-num ${
                  INLAY_FRETS.has(fret) ? "inlay" : ""
                }`}
              >
                {fret === 0 ? "0" : fret}
              </span>
            ))}
          </div>
          {FRET_STRINGS.map((string) => (
            <div className="frt-string-row" key={string.label}>
              <span className="frt-string-label" title={string.name}>
                {string.label}
              </span>
              {Array.from({ length: FRETS + 1 }, (_, fret) => {
                const midi = string.baseMidi + fret;
                const pc = midi % 12;
                return (
                  <button
                    key={fret}
                    type="button"
                    className={[
                      "frt-cell",
                      cellClassForPc(pc),
                      fret === 0 ? "open" : "",
                      INLAY_FRETS.has(fret) ? "inlay" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleGuess(pc, midi, "fretboard")}
                    aria-label={`${string.name} string, fret ${fret}: ${displayNames[pc]}`}
                    title={`${string.label} string · fret ${fret} · ${displayNames[pc]}`}
                  >
                    <span>{displayNames[pc]}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const heroTone = solved ? "won" : lost ? "lost" : "";

  return (
    <div className="w-body frt-wrap">
      <div className={`frt-hero ${heroTone}`}>
        <div className="frt-hero-top">
          <span className="frt-kicker">
            <Guitar size={12} strokeWidth={2.6} />
            Fretle · {isDaily ? formatDateLabel(todayKey) : "Practice"}
          </span>
          <span className="frt-streak" title="Daily streak">
            <Flame size={12} strokeWidth={2.6} />
            {streak}
          </span>
        </div>
        <div className="frt-context">
          <div className="frt-context-item">
            <span>Key</span>
            <strong>{puzzle.keyDisplay} major</strong>
          </div>
          <div className="frt-context-item" title={`Hidden chord root: ${puzzle.rootDisplay}`}>
            <span>Root</span>
            <strong>{puzzle.rootDisplay}</strong>
          </div>
          <div className="frt-context-item" title="Guesses remaining">
            <span>Guesses</span>
            <strong>{guessesLeft} left</strong>
          </div>
        </div>
        <div className="frt-hero-sub">
          {over
            ? solved
              ? `You found every note in ${puzzle.chordName}.`
              : `The hidden chord was ${puzzle.chordName}. Study the shape, then try practice mode.`
            : `The hidden chord sits on root ${puzzle.rootDisplay} in ${puzzle.keyDisplay} major. Find all of its chord tones.`}
        </div>
      </div>

      <div className="frt-controls">
        <div className="mpl-field">
          <span className="mpl-label">Mode</span>
          <Select
            value={mode}
            onChange={handleModeChange}
            options={MODE_OPTIONS}
            ariaLabel="Fretle mode"
            size="sm"
            minWidth={130}
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Guess on</span>
          <Select
            value={board}
            onChange={handleBoardChange}
            options={BOARD_OPTIONS}
            ariaLabel="Fretle guess board"
            size="sm"
            minWidth={120}
          />
        </div>
        {!isDaily ? (
          <button
            type="button"
            className="w-chip sm frt-shuffle"
            onClick={handleNewPractice}
            title="Load a new hidden chord"
          >
            <Shuffle size={13} />
            New
          </button>
        ) : null}
      </div>

      <div className="frt-guess-area">
        <div className="frt-guess-grid" aria-label="Guess results">
          {Array.from({ length: MAX_GUESSES }, (_, index) => {
            const pc = guesses[index];
            if (pc === undefined) {
              return (
                <span key={index} className="frt-slot empty">
                  {index + 1}
                </span>
              );
            }
            const slotStatus = guessStatusByPc.get(pc) || "miss";
            return (
              <span
                key={index}
                className={`frt-slot ${slotStatus}`}
                title={`${displayNames[pc]} · ${
                  slotStatus === "tone"
                    ? "in chord"
                    : slotStatus === "close"
                      ? "in key"
                      : "outside key"
                }`}
              >
                {displayNames[pc]}
              </span>
            );
          })}
        </div>
        <div className="frt-legend" aria-hidden="true">
          <span>
            <i className="tone" />
            In chord
          </span>
          <span>
            <i className="close" />
            In key
          </span>
          <span>
            <i className="miss" />
            Outside key
          </span>
        </div>
      </div>

      <div
        className={`frt-status ${feedback?.type || ""}`}
        role="status"
        aria-live="polite"
      >
        {feedback?.type === "won" || feedback?.type === "tone" ? (
          <Sparkles size={13} />
        ) : null}
        <span>{statusText}</span>
      </div>

      {over ? (
        <div className={`frt-reveal ${solved ? "won" : "lost"}`}>
          <div className="frt-reveal-head">
            <div>
              <div className="frt-reveal-kicker">
                {solved ? (
                  <>
                    <Sparkles size={12} />
                    Solved in {guesses.length} guess
                    {guesses.length === 1 ? "" : "es"}
                  </>
                ) : (
                  "Revealed"
                )}
              </div>
              <div className="frt-reveal-name">{puzzle.chordName}</div>
            </div>
            <Button variant="primary" size="sm" onClick={playRevealChord}>
              <Volume2 size={14} />
              Play
            </Button>
          </div>
          <div className="frt-diagram">
            <ChordDiagram
              chord={puzzle.chord}
              labelType="fingers"
              colorMode="two"
              onPlayString={handleRevealString}
            />
          </div>
          <div className="frt-tones">
            <span>Chord tones</span>
            <div>
              {puzzle.tones.map((tone) => (
                <span key={tone} className="frt-tone-chip">
                  {displayNames[tone]}
                </span>
              ))}
            </div>
          </div>
          {!isDaily ? (
            <Button variant="soft" size="sm" full onClick={handleNewPractice}>
              <Shuffle size={13} />
              New practice chord
            </Button>
          ) : null}
        </div>
      ) : (
        renderBoard()
      )}

      <div className="frt-stats">
        <div>
          <span>Streak</span>
          <strong>
            <Flame size={11} />
            {streak}
          </strong>
        </div>
        <div>
          <span>Best streak</span>
          <strong>
            <Trophy size={11} />
            {bestStreak}
          </strong>
        </div>
        <div>
          <span>Wins</span>
          <strong>{practiceWins}</strong>
        </div>
      </div>
    </div>
  );
}
