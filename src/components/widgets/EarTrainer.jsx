import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Play,
  RefreshCw,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import { Button } from "../ui/Button";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { playChord, playMidiNote } from "../../lib/audio";
import { CHROMATIC_NOTES, INTERVALS } from "../../lib/theory";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const MODE_OPTIONS = [
  { value: "intervals", label: "Intervals" },
  { value: "chords", label: "Chords" },
  { value: "scales", label: "Scales" },
];
const SECTION_OPTIONS = [
  { value: "quiz", label: "Quiz" },
  { value: "free", label: "Free play" },
];
const DIFFICULTY_OPTIONS = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];
const INTERVAL_STYLE_OPTIONS = [
  { value: "melodic", label: "Melodic" },
  { value: "harmonic", label: "Harmonic" },
];
const VALID_MODES = new Set(MODE_OPTIONS.map((item) => item.value));
const VALID_DIFFICULTIES = new Set(DIFFICULTY_OPTIONS.map((item) => item.value));
const VALID_SECTIONS = new Set(SECTION_OPTIONS.map((item) => item.value));
const VALID_INTERVAL_STYLES = new Set(
  INTERVAL_STYLE_OPTIONS.map((item) => item.value),
);
const NOTE_OPTIONS = CHROMATIC_NOTES.map((name, pc) => ({
  value: String(pc),
  label: name.replace("#", "♯"),
}));

const CHORDS = [
  { id: "maj", label: "Major", intervals: [0, 4, 7] },
  { id: "min", label: "Minor", intervals: [0, 3, 7] },
  { id: "dim", label: "Diminished", intervals: [0, 3, 6] },
  { id: "aug", label: "Augmented", intervals: [0, 4, 8] },
  { id: "sus4", label: "Sus4", intervals: [0, 5, 7] },
  { id: "sus2", label: "Sus2", intervals: [0, 2, 7] },
  { id: "maj7", label: "Major 7th", intervals: [0, 4, 7, 11] },
  { id: "min7", label: "Minor 7th", intervals: [0, 3, 7, 10] },
  { id: "dom7", label: "Dominant 7th", intervals: [0, 4, 7, 10] },
  { id: "m7b5", label: "Half-diminished 7th", intervals: [0, 3, 6, 10] },
];
const EASY_CHORDS = ["maj", "min", "dim", "aug", "sus4"];

const SCALES = [
  { id: "major", label: "Major", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: "minor", label: "Natural Minor", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "harmonic", label: "Harmonic Minor", intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: "dorian", label: "Dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: "phrygian", label: "Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: "lydian", label: "Lydian", intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: "mixolydian", label: "Mixolydian", intervals: [0, 2, 4, 6, 7, 9, 10] },
  { id: "pentatonic", label: "Major Pentatonic", intervals: [0, 2, 4, 7, 9] },
  { id: "minorPent", label: "Minor Pentatonic", intervals: [0, 3, 5, 7, 10] },
  { id: "blues", label: "Blues", intervals: [0, 3, 5, 6, 7, 10] },
];
const EASY_SCALES = ["major", "minor", "pentatonic", "minorPent", "dorian"];

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickDistractors(pool, correctId, count = 3) {
  return shuffle(pool.filter((item) => item.id !== correctId))
    .slice(0, count)
    .map((item) => ({ id: item.id, label: item.label }));
}

function normalizeRootPc(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 11 ? number : 0;
}

function buildQuestion(mode, difficulty, intervalStyle) {
  const rootMidi = 55 + Math.floor(Math.random() * 8); // G3..D4
  if (mode === "intervals") {
    const pool =
      difficulty === "easy"
        ? INTERVALS.filter((item) => item.semitones <= 7)
        : difficulty === "medium"
          ? INTERVALS.filter((item) => item.semitones <= 10)
          : INTERVALS;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const distractors = shuffle(pool.filter((item) => item.name !== target.name))
      .slice(0, 3)
      .map((item) => ({ id: item.name, label: `${item.name} · ${item.full}` }));
    const correct = { id: target.name, label: `${target.name} · ${target.full}` };
    const harmonic = intervalStyle === "harmonic";
    return {
      kind: "intervals",
      rootMidi,
      correctId: target.name,
      prompt: harmonic
        ? "Which harmonic interval do you hear?"
        : "Which interval do you hear?",
      options: shuffle([correct, ...distractors]),
      playback: harmonic
        ? {
            type: "chord",
            midis: [rootMidi, rootMidi + target.semitones],
            strumMs: 0,
          }
        : {
            type: "notes",
            notes: [
              [rootMidi, 0, 0.9],
              [rootMidi + target.semitones, 480, 1.15],
            ],
          },
    };
  }
  if (mode === "chords") {
    const pool =
      difficulty === "easy"
        ? CHORDS.filter((item) => EASY_CHORDS.includes(item.id))
        : difficulty === "medium"
          ? CHORDS.filter((item) => item.intervals.length <= 3)
          : CHORDS;
    const target = pool[Math.floor(Math.random() * pool.length)];
    const correct = { id: target.id, label: target.label };
    const options = shuffle([correct, ...pickDistractors(pool, target.id)]);
    return {
      kind: "chords",
      rootMidi,
      correctId: target.id,
      prompt: "Which chord quality do you hear?",
      options,
      playback: {
        type: "chord",
        midis: target.intervals.map((interval) => rootMidi + interval),
        strumMs: 28,
      },
    };
  }
  const pool =
    difficulty === "easy"
      ? SCALES.filter((item) => EASY_SCALES.includes(item.id))
      : difficulty === "medium"
        ? SCALES.filter((item) => item.intervals.length <= 7)
        : SCALES;
  const target = pool[Math.floor(Math.random() * pool.length)];
  const correct = { id: target.id, label: target.label };
  const options = shuffle([correct, ...pickDistractors(pool, target.id)]);
  const scaleNotes = target.intervals.map((interval) => rootMidi + interval);
  return {
    kind: "scales",
    rootMidi,
    correctId: target.id,
    prompt: "Which scale do you hear?",
    options,
    playback: {
      type: "notes",
      notes: [
        ...scaleNotes.map((midi, index) => [midi, index * 245, 0.55]),
        [rootMidi + 12, scaleNotes.length * 245, 0.8],
      ],
    },
  };
}

function normalizeStats(raw) {
  if (!raw || typeof raw !== "object") return { correct: 0, total: 0, bestStreak: 0 };
  const correct = Math.max(0, Math.round(Number(raw.correct) || 0));
  const total = Math.max(correct, Math.round(Number(raw.total) || 0));
  const bestStreak = Math.max(0, Math.round(Number(raw.bestStreak) || 0));
  return { correct, total, bestStreak };
}

export default function EarTrainer({
  mode: modeProp,
  difficulty: difficultyProp,
  stats: statsProp,
  autoplay: autoplayProp,
  section: sectionProp,
  intervalStyle: intervalStyleProp,
  freeRoot: freeRootProp,
  freeInterval: freeIntervalProp,
  freeChord: freeChordProp,
  freeScale: freeScaleProp,
  onUpdateWidgetProps,
}) {
  const [mode, setMode] = useState(() =>
    VALID_MODES.has(modeProp) ? modeProp : "intervals",
  );
  const [section, setSection] = useState(() =>
    VALID_SECTIONS.has(sectionProp) ? sectionProp : "quiz",
  );
  const [difficulty, setDifficulty] = useState(() =>
    VALID_DIFFICULTIES.has(difficultyProp) ? difficultyProp : "easy",
  );
  const [intervalStyle, setIntervalStyle] = useState(() =>
    VALID_INTERVAL_STYLES.has(intervalStyleProp)
      ? intervalStyleProp
      : "melodic",
  );
  const [stats, setStats] = useState(() => normalizeStats(statsProp));
  const [autoplay, setAutoplay] = useState(() =>
    autoplayProp === undefined ? true : Boolean(autoplayProp),
  );
  const [question, setQuestion] = useState(() =>
    buildQuestion(
      VALID_MODES.has(modeProp) ? modeProp : "intervals",
      VALID_DIFFICULTIES.has(difficultyProp) ? difficultyProp : "easy",
      VALID_INTERVAL_STYLES.has(intervalStyleProp)
        ? intervalStyleProp
        : "melodic",
    ),
  );
  const [selected, setSelected] = useState(null);
  const [streak, setStreak] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [freeRoot, setFreeRoot] = useState(() => normalizeRootPc(freeRootProp));
  const [freeInterval, setFreeInterval] = useState(() =>
    INTERVALS.some((item) => item.name === freeIntervalProp)
      ? freeIntervalProp
      : "P5",
  );
  const [freeChord, setFreeChord] = useState(() =>
    CHORDS.some((item) => item.id === freeChordProp) ? freeChordProp : "maj",
  );
  const [freeScale, setFreeScale] = useState(() =>
    SCALES.some((item) => item.id === freeScaleProp) ? freeScaleProp : "major",
  );
  const [freePlaying, setFreePlaying] = useState("");
  useWidgetActivity({ sound: playing || Boolean(freePlaying) });
  const timersRef = useRef([]);
  const questionRef = useRef(question);
  questionRef.current = question;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(
    () => () => {
      clearTimers();
    },
    [clearTimers],
  );

  useEffect(() => {
    onUpdateWidgetProps?.({
      mode,
      section,
      difficulty,
      stats,
      autoplay,
      intervalStyle,
      freeRoot,
      freeInterval,
      freeChord,
      freeScale,
    });
  }, [
    mode,
    section,
    difficulty,
    stats,
    autoplay,
    intervalStyle,
    freeRoot,
    freeInterval,
    freeChord,
    freeScale,
    onUpdateWidgetProps,
  ]);

  const playQuestion = useCallback(
    (targetQuestion = questionRef.current) => {
      clearTimers();
      setPlaying(true);
      const { playback } = targetQuestion;
      if (playback.type === "chord") {
        playChord(
          playback.midis,
          "piano",
          Number.isFinite(playback.strumMs) ? playback.strumMs : 28,
        );
      } else {
        playback.notes.forEach(([midi, delay, duration]) => {
          if (delay === 0) {
            playMidiNote(midi, "piano", { duration });
          } else {
            const id = setTimeout(
              () => playMidiNote(midi, "piano", { duration }),
              delay,
            );
            timersRef.current.push(id);
          }
        });
      }
      const duration =
        targetQuestion.kind === "scales"
          ? 2700
          : targetQuestion.kind === "intervals"
            ? 1550
            : 1350;
      const id = setTimeout(() => setPlaying(false), duration);
      timersRef.current.push(id);
    },
    [clearTimers],
  );

  const nextQuestion = useCallback(
    (
      nextMode = mode,
      nextDifficulty = difficulty,
      shouldPlay = autoplay,
      nextStyle = intervalStyle,
    ) => {
      clearTimers();
      setPlaying(false);
      const next = buildQuestion(nextMode, nextDifficulty, nextStyle);
      setQuestion(next);
      setSelected(null);
      questionRef.current = next;
      if (shouldPlay) {
        // Let React commit the new question before scheduling audio.
        const id = setTimeout(() => playQuestion(next), 80);
        timersRef.current.push(id);
      }
    },
    [autoplay, clearTimers, difficulty, intervalStyle, mode, playQuestion],
  );

  const handleModeChange = (nextMode) => {
    clearTimers();
    setPlaying(false);
    setFreePlaying("");
    setMode(nextMode);
    // Always rebuild so a rapid mode/section switch can never leave a question
    // whose options belong to the previous mode.
    nextQuestion(nextMode, difficulty, false, intervalStyle);
  };

  const handleSectionChange = (nextSection) => {
    clearTimers();
    setPlaying(false);
    setFreePlaying("");
    setSection(nextSection);
  };

  const handleDifficultyChange = (nextDifficulty) => {
    setDifficulty(nextDifficulty);
    nextQuestion(mode, nextDifficulty, false, intervalStyle);
  };

  const handleIntervalStyleChange = (nextStyle) => {
    setIntervalStyle(nextStyle);
    nextQuestion(mode, difficulty, false, nextStyle);
  };

  const answer = (optionId) => {
    if (selected) return;
    const isCorrect = optionId === question.correctId;
    setSelected(optionId);
    setStats((prev) => {
      const nextStreak = isCorrect ? streak + 1 : 0;
      return {
        correct: prev.correct + (isCorrect ? 1 : 0),
        total: prev.total + 1,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
      };
    });
    setStreak((prev) => (isCorrect ? prev + 1 : 0));
  };

  const resetStats = () => {
    setStats({ correct: 0, total: 0, bestStreak: 0 });
    setStreak(0);
  };

  const markFreePlaying = (key, durationMs) => {
    setFreePlaying(key);
    const id = setTimeout(() => {
      setFreePlaying((current) => (current === key ? "" : current));
    }, durationMs);
    timersRef.current.push(id);
  };

  const playFree = (action) => {
    clearTimers();
    const rootMidi = 60 + freeRoot;
    if (mode === "intervals") {
      const interval =
        INTERVALS.find((item) => item.name === freeInterval) || INTERVALS[6];
      if (action === "harmonic") {
        playChord([rootMidi, rootMidi + interval.semitones], "piano", 0);
        markFreePlaying("harmonic", 1300);
      } else {
        playMidiNote(rootMidi, "piano", { duration: 0.9 });
        const id = setTimeout(
          () =>
            playMidiNote(rootMidi + interval.semitones, "piano", {
              duration: 1.25,
            }),
          520,
        );
        timersRef.current.push(id);
        markFreePlaying("melodic", 1800);
      }
      return;
    }
    if (mode === "chords") {
      const chord = CHORDS.find((item) => item.id === freeChord) || CHORDS[0];
      const midis = chord.intervals.map((interval) => rootMidi + interval);
      if (action === "arpeggio") {
        midis.forEach((midi, index) => {
          const id = setTimeout(
            () => playMidiNote(midi, "piano", { duration: 1.1 }),
            index * 280,
          );
          timersRef.current.push(id);
        });
        markFreePlaying("arpeggio", midis.length * 280 + 900);
      } else {
        playChord(midis, "piano", 24);
        markFreePlaying("block", 1400);
      }
      return;
    }
    const scale = SCALES.find((item) => item.id === freeScale) || SCALES[0];
    const notes = scale.intervals.map((interval) => rootMidi + interval);
    const sequence =
      action === "descending" ? [...notes].reverse() : [...notes, rootMidi + 12];
    sequence.forEach((midi, index) => {
      const id = setTimeout(
        () => playMidiNote(midi, "piano", { duration: 0.85 }),
        index * 280,
      );
      timersRef.current.push(id);
    });
    markFreePlaying(action, sequence.length * 280 + 500);
  };

  const accuracy = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
  const isCorrect = selected === question.correctId;
  const correctLabel = useMemo(
    () => question.options.find((option) => option.id === question.correctId)?.label,
    [question],
  );
  const freeIntervalObj =
    INTERVALS.find((item) => item.name === freeInterval) || INTERVALS[6];
  const freeChordObj = CHORDS.find((item) => item.id === freeChord) || CHORDS[0];
  const freeScaleObj = SCALES.find((item) => item.id === freeScale) || SCALES[0];
  const freeRootName = CHROMATIC_NOTES[freeRoot].replace("#", "♯");

  return (
    <div className="w-body">
      <Segmented
        options={SECTION_OPTIONS}
        value={section}
        onChange={handleSectionChange}
        ariaLabel="Ear trainer section"
        size="sm"
      />
      <Segmented
        options={MODE_OPTIONS}
        value={mode}
        onChange={handleModeChange}
        ariaLabel="Ear training mode"
        size="sm"
      />

      {section === "quiz" ? (
        <>
          <div className="w-between" style={{ gap: 8 }}>
            <Segmented
              options={DIFFICULTY_OPTIONS}
              value={difficulty}
              onChange={handleDifficultyChange}
              ariaLabel="Difficulty"
              size="sm"
              full={false}
              className="ear-difficulty"
            />
            <span className="w-badge" title="Current answer streak">
              Streak {streak}
            </span>
          </div>

          {mode === "intervals" ? (
            <div className="w-between ear-style-row">
              <span className="mpl-label" style={{ marginBottom: 0 }}>
                Playback
              </span>
              <Segmented
                options={INTERVAL_STYLE_OPTIONS}
                value={intervalStyle}
                onChange={handleIntervalStyleChange}
                ariaLabel="Interval playback style"
                size="sm"
                full={false}
              />
            </div>
          ) : null}

          <div className="ear-hero">
            <div className="ear-prompt">{question.prompt}</div>
            <div className="ear-hero-actions">
              <Button
                variant={playing ? "clay" : "primary"}
                size="lg"
                onClick={() => playQuestion(question)}
              >
                <Volume2 size={17} />
                {playing ? "Playing…" : "Play sound"}
              </Button>
              <Button
                variant="soft"
                size="lg"
                onClick={() => nextQuestion(mode, difficulty, true, intervalStyle)}
                title="Skip to a new question"
              >
                <RefreshCw size={16} />
                New
              </Button>
            </div>
            {!autoplay ? (
              <button
                type="button"
                className="w-help ear-autoplay"
                onClick={() => setAutoplay((value) => !value)}
              >
                <Play size={11} /> Autoplay off — tap to enable
              </button>
            ) : (
              <button
                type="button"
                className="w-help ear-autoplay"
                onClick={() => setAutoplay((value) => !value)}
              >
                Autoplay on — tap to disable
              </button>
            )}
          </div>

          <div className="ear-options" role="group" aria-label="Answer choices">
            {question.options.map((option) => {
              const chosen = selected === option.id;
              const revealCorrect = Boolean(selected) && option.id === question.correctId;
              const revealWrong = Boolean(selected) && chosen && !revealCorrect;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={[
                    "ear-option",
                    revealCorrect ? "correct" : "",
                    revealWrong ? "wrong" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => answer(option.id)}
                  disabled={Boolean(selected)}
                >
                  <span>{option.label}</span>
                  {revealCorrect ? <Check size={15} /> : null}
                  {revealWrong ? <X size={15} /> : null}
                </button>
              );
            })}
          </div>

          {selected ? (
            <div className={`ear-feedback ${isCorrect ? "correct" : "wrong"}`} role="status">
              <div>
                <strong>{isCorrect ? "Nice ear!" : "Not quite."}</strong>{" "}
                {isCorrect ? "That's right." : `The answer was ${correctLabel}.`}
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => nextQuestion(mode, difficulty, true, intervalStyle)}
              >
                Next question
              </Button>
            </div>
          ) : null}

          <div className="ear-stats">
            <div>
              <span>Accuracy</span>
              <strong>{stats.total ? `${accuracy}%` : "—"}</strong>
            </div>
            <div>
              <span>Score</span>
              <strong>
                {stats.correct}/{stats.total}
              </strong>
            </div>
            <div>
              <span>Best streak</span>
              <strong>{stats.bestStreak}</strong>
            </div>
            <button
              type="button"
              className="w-chip sm"
              onClick={resetStats}
              title="Reset score and streak"
            >
              <RotateCcw size={12} />
              Reset
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="w-grid-2">
            <div className="mpl-field">
              <span className="mpl-label">Root note</span>
              <Select
                value={String(freeRoot)}
                onChange={(value) => setFreeRoot(normalizeRootPc(value))}
                options={NOTE_OPTIONS}
                ariaLabel="Free play root note"
                size="sm"
              />
            </div>
            {mode === "intervals" ? (
              <div className="mpl-field">
                <span className="mpl-label">Interval</span>
                <Select
                  value={freeInterval}
                  onChange={setFreeInterval}
                  options={INTERVALS.map((item) => ({
                    value: item.name,
                    label: `${item.name} · ${item.full}`,
                  }))}
                  ariaLabel="Free play interval"
                  size="sm"
                />
              </div>
            ) : mode === "chords" ? (
              <div className="mpl-field">
                <span className="mpl-label">Chord</span>
                <Select
                  value={freeChord}
                  onChange={setFreeChord}
                  options={CHORDS.map((item) => ({
                    value: item.id,
                    label: item.label,
                  }))}
                  ariaLabel="Free play chord"
                  size="sm"
                />
              </div>
            ) : (
              <div className="mpl-field">
                <span className="mpl-label">Scale</span>
                <Select
                  value={freeScale}
                  onChange={setFreeScale}
                  options={SCALES.map((item) => ({
                    value: item.id,
                    label: item.label,
                  }))}
                  ariaLabel="Free play scale"
                  size="sm"
                />
              </div>
            )}
          </div>

          <div className="ear-hero ear-free-hero">
            <span className="plan-kicker">Free play · {mode}</span>
            <div className="ear-free-title">
              {mode === "intervals"
                ? `${freeRootName} → ${freeIntervalObj.full}`
                : mode === "chords"
                  ? `${freeRootName} ${freeChordObj.label}`
                  : `${freeRootName} ${freeScaleObj.label}`}
            </div>
            <span className="ear-free-sub">
              {mode === "intervals"
                ? `${freeIntervalObj.name} · ${freeIntervalObj.semitones} semitone${freeIntervalObj.semitones === 1 ? "" : "s"}`
                : mode === "chords"
                  ? `${freeChordObj.intervals.length} notes · block or arpeggio`
                  : `${freeScaleObj.intervals.length} notes · ascending or descending`}
            </span>
          </div>

          {mode === "intervals" ? (
            <div className="w-grid-2" style={{ gap: 8 }}>
              <Button
                variant={freePlaying === "melodic" ? "clay" : "primary"}
                onClick={() => playFree("melodic")}
              >
                <Play size={16} />
                {freePlaying === "melodic" ? "Playing…" : "Melodic"}
              </Button>
              <Button
                variant={freePlaying === "harmonic" ? "clay" : "soft"}
                onClick={() => playFree("harmonic")}
              >
                <Volume2 size={16} />
                {freePlaying === "harmonic" ? "Playing…" : "Harmonic"}
              </Button>
            </div>
          ) : mode === "chords" ? (
            <div className="w-grid-2" style={{ gap: 8 }}>
              <Button
                variant={freePlaying === "block" ? "clay" : "primary"}
                onClick={() => playFree("block")}
              >
                <Play size={16} />
                {freePlaying === "block" ? "Playing…" : "Block chord"}
              </Button>
              <Button
                variant={freePlaying === "arpeggio" ? "clay" : "soft"}
                onClick={() => playFree("arpeggio")}
              >
                <ArrowUp size={16} />
                {freePlaying === "arpeggio" ? "Playing…" : "Arpeggio"}
              </Button>
            </div>
          ) : (
            <div className="w-grid-2" style={{ gap: 8 }}>
              <Button
                variant={freePlaying === "ascending" ? "clay" : "primary"}
                onClick={() => playFree("ascending")}
              >
                <ArrowUp size={16} />
                {freePlaying === "ascending" ? "Playing…" : "Ascending"}
              </Button>
              <Button
                variant={freePlaying === "descending" ? "clay" : "soft"}
                onClick={() => playFree("descending")}
              >
                <ArrowDown size={16} />
                {freePlaying === "descending" ? "Playing…" : "Descending"}
              </Button>
            </div>
          )}

          <div className="w-panel field">
            <div className="w-panel-title">
              {mode === "intervals"
                ? "All intervals"
                : mode === "chords"
                  ? "All chord qualities"
                  : "All scales"}
            </div>
            <div className="note-history">
              {mode === "intervals"
                ? INTERVALS.map((interval) => (
                    <button
                      key={interval.name}
                      type="button"
                      className={`note-chip ${interval.name === freeInterval ? "playing" : ""}`}
                      onClick={() => {
                        setFreeInterval(interval.name);
                        clearTimers();
                        const rootMidi = 60 + freeRoot;
                        if (intervalStyle === "harmonic") {
                          playChord(
                            [rootMidi, rootMidi + interval.semitones],
                            "piano",
                            0,
                          );
                          markFreePlaying("harmonic", 1300);
                        } else {
                          playMidiNote(rootMidi, "piano", { duration: 0.9 });
                          const id = setTimeout(
                            () =>
                              playMidiNote(rootMidi + interval.semitones, "piano", {
                                duration: 1.25,
                              }),
                            520,
                          );
                          timersRef.current.push(id);
                          markFreePlaying("melodic", 1800);
                        }
                      }}
                      title={`${interval.full} · play ${intervalStyle}`}
                    >
                      {interval.name}
                    </button>
                  ))
                : mode === "chords"
                  ? CHORDS.map((chord) => (
                      <button
                        key={chord.id}
                        type="button"
                        className={`note-chip ${chord.id === freeChord ? "playing" : ""}`}
                        onClick={() => {
                          setFreeChord(chord.id);
                          playChord(
                            chord.intervals.map((offset) => 60 + freeRoot + offset),
                            "piano",
                            24,
                          );
                          clearTimers();
                          markFreePlaying("block", 1400);
                        }}
                        title={`Play ${chord.label}`}
                      >
                        {chord.label}
                      </button>
                    ))
                  : SCALES.map((scale) => (
                      <button
                        key={scale.id}
                        type="button"
                        className={`note-chip ${scale.id === freeScale ? "playing" : ""}`}
                        onClick={() => {
                          setFreeScale(scale.id);
                          clearTimers();
                          const rootMidi = 60 + freeRoot;
                          const seq = [
                            ...scale.intervals.map((offset) => rootMidi + offset),
                            rootMidi + 12,
                          ];
                          seq.forEach((midi, index) => {
                            const id = setTimeout(
                              () => playMidiNote(midi, "piano", { duration: 0.85 }),
                              index * 280,
                            );
                            timersRef.current.push(id);
                          });
                          markFreePlaying("ascending", seq.length * 280 + 500);
                        }}
                        title={`Play ${scale.label}`}
                      >
                        {scale.label}
                      </button>
                    ))}
            </div>
          </div>
          <p className="w-help" style={{ textAlign: "center", margin: 0 }}>
            Free play lets you explore freely — it never changes your quiz
            score.
          </p>
        </>
      )}
    </div>
  );
}
