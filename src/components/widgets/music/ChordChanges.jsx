import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeftRight,
  Play,
  RotateCcw,
  Shuffle,
  Square,
  Timer,
  Trophy,
  Volume2,
} from "lucide-react";
import chordData from "../../../data/chords.json";
import { useHotkey } from "../../../hooks/useHotkey";
import { useWidgetActivity } from "../../../hooks/useWidgetActivity";
import { playChord } from "../../../lib/audio";
import {
  decodeChordVoicing,
  getChordTypes,
  toAsciiKey,
} from "../../../lib/music";
import { Button, IconButton } from "../../ui/Button";
import Segmented from "../../ui/Segmented";
import Select from "../../ui/Select";
import ChordDiagram from "./ChordDiagram";

const INSTRUMENTS = [
  { value: "guitar", label: "Guitar" },
  { value: "ukulele", label: "Ukulele" },
  { value: "mandolin", label: "Mandolin" },
];
const INSTRUMENT_VALUES = new Set(INSTRUMENTS.map((item) => item.value));
const INSTRUMENT_LABEL = Object.fromEntries(
  INSTRUMENTS.map((item) => [item.value, item.label]),
);

const DURATIONS = [30, 60, 90];
const DURATION_OPTIONS = DURATIONS.map((value) => ({
  value,
  label: `${value}s`,
}));

const CHORD_ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const PREFERRED_TYPES = ["Major", "minor", "7", "m7", "Maj7", "sus4", "sus2", "dim"];

function chordLabel(value) {
  const [root, type] = String(value || "").split("|");
  if (!root) return "—";
  if (!type || type === "Major") return root;
  if (type === "minor") return `${root}m`;
  return `${root}${type}`;
}

function buildChordOptions(instrument) {
  const voicings = chordData.voicings[instrument] || {};
  const availableTypes = new Set(
    getChordTypes(chordData.types, instrument).map((type) => type.name),
  );
  const types = PREFERRED_TYPES.filter((type) => availableTypes.has(type));
  const options = [];
  for (const root of CHORD_ROOTS) {
    for (const type of types) {
      const key = `${toAsciiKey(root)}|${type}`;
      if (voicings[key]?.v?.length) {
        options.push({
          value: `${root}|${type}`,
          label: chordLabel(`${root}|${type}`),
        });
      }
    }
  }
  return options;
}

const OPTIONS_BY_INSTRUMENT = Object.fromEntries(
  INSTRUMENTS.map((item) => [item.value, buildChordOptions(item.value)]),
);
const VALUES_BY_INSTRUMENT = Object.fromEntries(
  INSTRUMENTS.map((item) => [
    item.value,
    new Set(OPTIONS_BY_INSTRUMENT[item.value].map((option) => option.value)),
  ]),
);

function getChordShape(instrument, value) {
  const [root, type] = String(value || "").split("|");
  if (!root || !type) return null;
  const list =
    chordData.voicings[instrument]?.[`${toAsciiKey(root)}|${type}`]?.v || [];
  if (!list.length) return null;
  return decodeChordVoicing(instrument, list[0], root);
}

function pairKey(instrument, a, b, duration) {
  const [first, second] = [a, b].sort();
  return `${instrument}::${first}::${second}::${duration}`;
}

function normalizeRecords(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (!value || typeof value !== "object") return;
    const best = Math.max(0, Math.round(Number(value.best) || 0));
    const last = Math.max(0, Math.round(Number(value.last) || 0));
    const plays = Math.max(0, Math.round(Number(value.plays) || 0));
    const total = Math.max(0, Math.round(Number(value.total) || last));
    cleaned[key] = { best, last, plays, total };
  });
  return cleaned;
}

function formatRemaining(ms) {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function pickInitialPair(instrument, chordAProp, chordBProp) {
  const valid = VALUES_BY_INSTRUMENT[instrument];
  const options = OPTIONS_BY_INSTRUMENT[instrument];
  const fallbackA = options[0]?.value || "C|Major";
  const fallbackB =
    options.find((option) => option.value !== fallbackA)?.value || "G|Major";
  const first = valid.has(chordAProp) ? chordAProp : fallbackA;
  let second = valid.has(chordBProp) ? chordBProp : fallbackB;
  if (second === first) {
    second =
      options.find((option) => option.value !== first)?.value || fallbackB;
  }
  return [first, second];
}

export default function ChordChanges({
  instrument: instrumentProp,
  changesInstrument: changesInstrumentProp,
  changesA: chordAProp,
  changesB: chordBProp,
  changesDuration: durationProp,
  changesRecords: recordsProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const startInstrument = INSTRUMENT_VALUES.has(changesInstrumentProp)
    ? changesInstrumentProp
    : INSTRUMENT_VALUES.has(instrumentProp)
      ? instrumentProp
      : "guitar";
  const [startA, startB] = pickInitialPair(
    startInstrument,
    chordAProp,
    chordBProp,
  );

  const [instrument, setInstrument] = useState(startInstrument);
  const [chordA, setChordA] = useState(startA);
  const [chordB, setChordB] = useState(startB);
  const [duration, setDuration] = useState(() =>
    DURATIONS.includes(Number(durationProp)) ? Number(durationProp) : 60,
  );
  const [records, setRecords] = useState(() => normalizeRecords(recordsProp));

  const [phase, setPhase] = useState("idle");
  const [count, setCount] = useState(0);
  const [activeChord, setActiveChord] = useState("A");
  const [remainingMs, setRemainingMs] = useState(60000);
  const [result, setResult] = useState(null);
  const [soundActive, setSoundActive] = useState(false);

  const phaseRef = useRef("idle");
  const countRef = useRef(0);
  const activeChordRef = useRef("A");
  const deadlineRef = useRef(0);
  const remainingRef = useRef(60000);
  const intervalRef = useRef(0);
  const soundTimerRef = useRef(null);
  const configRef = useRef({});

  configRef.current = {
    duration,
    instrument,
    chordA,
    chordB,
    records,
  };

  const locked = phase === "running";

  const options = OPTIONS_BY_INSTRUMENT[instrument] || [];

  const shapeA = useMemo(
    () => getChordShape(instrument, chordA),
    [instrument, chordA],
  );
  const shapeB = useMemo(
    () => getChordShape(instrument, chordB),
    [instrument, chordB],
  );

  const currentKey = pairKey(instrument, chordA, chordB, duration);
  const currentRecord = records[currentKey];

  const weakPairs = useMemo(() => {
    const valid = VALUES_BY_INSTRUMENT[instrument];
    const list = [];
    Object.entries(records).forEach(([key, record]) => {
      const parts = key.split("::");
      if (parts.length !== 4) return;
      const [inst, a, b, durString] = parts;
      if (inst !== instrument) return;
      if (Number(durString) !== duration) return;
      if (!valid.has(a) || !valid.has(b)) return;
      list.push({
        key,
        a,
        b,
        best: Number(record.best) || 0,
        last: Number(record.last) || 0,
        plays: Number(record.plays) || 0,
      });
    });
    return list
      .sort((x, y) => x.best - y.best || x.last - y.last || x.plays - y.plays)
      .slice(0, 3);
  }, [records, instrument, duration]);

  const clearIntervalTimer = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = 0;
    }
  }, []);

  useEffect(() => {
    onUpdateWidgetProps?.({
      changesInstrument: instrument,
      changesA: chordA,
      changesB: chordB,
      changesDuration: duration,
      changesRecords: records,
    });
  }, [instrument, chordA, chordB, duration, records, onUpdateWidgetProps]);

  useEffect(
    () => () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (soundTimerRef.current) clearTimeout(soundTimerRef.current);
    },
    [],
  );

  const playValue = useCallback((instrumentKey, value) => {
    const shape = getChordShape(instrumentKey, value);
    if (!shape) return;
    const midis = shape.midis.filter((midi) => Number.isFinite(midi));
    if (!midis.length) return;
    playChord(midis, instrumentKey, instrumentKey === "guitar" ? 45 : 30);
    setSoundActive(true);
    if (soundTimerRef.current) clearTimeout(soundTimerRef.current);
    soundTimerRef.current = setTimeout(() => {
      setSoundActive(false);
      soundTimerRef.current = null;
    }, 700);
  }, []);

  const finishRound = useCallback(
    (stoppedEarly = false) => {
      if (phaseRef.current !== "running") return;
      clearIntervalTimer();
      phaseRef.current = "done";
      setPhase("done");
      const finalCount = countRef.current;
      const settings = configRef.current;
      const elapsed = stoppedEarly
        ? Math.max(
            1,
            Math.min(
              settings.duration,
              Math.round((settings.duration * 1000 - remainingRef.current) / 1000),
            ),
          )
        : settings.duration;
      const key = pairKey(
        settings.instrument,
        settings.chordA,
        settings.chordB,
        settings.duration,
      );
      const existing = settings.records?.[key];
      const previousBest = Number(existing?.best) || 0;
      const nextBest = Math.max(previousBest, finalCount);
      setRecords((prev) => {
        const prevRecord = prev[key];
        return {
          ...prev,
          [key]: {
            best: Math.max(Number(prevRecord?.best) || 0, finalCount),
            last: finalCount,
            plays: (Number(prevRecord?.plays) || 0) + 1,
            total: (Number(prevRecord?.total) || 0) + finalCount,
          },
        };
      });
      setRemainingMs(0);
      remainingRef.current = 0;
      setResult({
        count: finalCount,
        seconds: elapsed,
        rate:
          elapsed > 0 ? Math.round((finalCount / elapsed) * 60) : finalCount,
        newBest: finalCount > previousBest,
        previousBest,
        best: nextBest,
        stoppedEarly,
        pairLabel: `${chordLabel(settings.chordA)} → ${chordLabel(settings.chordB)}`,
      });
    },
    [clearIntervalTimer],
  );

  const resetToIdle = useCallback(() => {
    clearIntervalTimer();
    phaseRef.current = "idle";
    setPhase("idle");
    countRef.current = 0;
    setCount(0);
    activeChordRef.current = "A";
    setActiveChord("A");
    setResult(null);
    setRemainingMs(0);
  }, [clearIntervalTimer]);

  const startRound = useCallback(() => {
    if (phaseRef.current === "running") return;
    clearIntervalTimer();
    const settings = configRef.current;
    const roundMs = settings.duration * 1000;
    const now = performance.now();
    deadlineRef.current = now + roundMs;
    remainingRef.current = roundMs;
    countRef.current = 0;
    setCount(0);
    activeChordRef.current = "A";
    setActiveChord("A");
    setResult(null);
    setRemainingMs(roundMs);
    phaseRef.current = "running";
    setPhase("running");
    playValue(settings.instrument, settings.chordA);
    intervalRef.current = setInterval(() => {
      const left = deadlineRef.current - performance.now();
      remainingRef.current = Math.max(0, left);
      if (left <= 0) {
        setRemainingMs(0);
        finishRound(false);
      } else {
        setRemainingMs(left);
      }
    }, 50);
  }, [clearIntervalTimer, finishRound, playValue]);

  const countChange = useCallback(() => {
    if (phaseRef.current !== "running") return;
    const settings = configRef.current;
    const nextActive = activeChordRef.current === "A" ? "B" : "A";
    activeChordRef.current = nextActive;
    setActiveChord(nextActive);
    countRef.current += 1;
    setCount(countRef.current);
    playValue(
      settings.instrument,
      nextActive === "A" ? settings.chordA : settings.chordB,
    );
  }, [playValue]);

  useHotkey(
    "space",
    () => {
      countChange();
    },
    { enabled: hotkeyOwner && phase === "running" },
  );

  useWidgetActivity({
    running: phase === "running",
    sound: phase === "running" || soundActive,
  });

  const handlePadPointerDown = (event) => {
    if (phaseRef.current !== "running") return;
    event.preventDefault();
    countChange();
  };

  const handlePadClick = (event) => {
    if (event.detail !== 0) return;
    countChange();
  };

  const handleChordAChange = (value) => {
    if (locked) return;
    if (value === chordB) {
      setChordB(chordA);
    }
    setChordA(value);
    resetToIdle();
  };

  const handleChordBChange = (value) => {
    if (locked) return;
    if (value === chordA) {
      setChordA(chordB);
    }
    setChordB(value);
    resetToIdle();
  };

  const handleInstrumentChange = (nextInstrument) => {
    if (locked) return;
    const nextOptions = OPTIONS_BY_INSTRUMENT[nextInstrument] || [];
    const nextValid = VALUES_BY_INSTRUMENT[nextInstrument];
    let nextA = chordA;
    let nextB = chordB;
    if (!nextValid.has(nextA)) {
      const replacement = nextOptions[0]?.value || "C|Major";
      if (nextB === replacement) {
        nextB = nextA;
      }
      nextA = replacement;
    }
    if (!nextValid.has(nextB) || nextB === nextA) {
      nextB =
        nextOptions.find((option) => option.value !== nextA)?.value ||
        nextB ||
        "G|Major";
    }
    setInstrument(nextInstrument);
    setChordA(nextA);
    setChordB(nextB);
    resetToIdle();
  };

  const handleDurationChange = (nextDuration) => {
    if (locked) return;
    setDuration(nextDuration);
    if (phaseRef.current === "done") resetToIdle();
  };

  const swapChords = () => {
    if (locked) return;
    setChordA(chordB);
    setChordB(chordA);
    resetToIdle();
  };

  const shufflePair = () => {
    if (locked) return;
    const pool =
      (OPTIONS_BY_INSTRUMENT[instrument] || []).filter(
        (option) => option.value !== chordA && option.value !== chordB,
      );
    if (pool.length < 2) return;
    const firstIndex = Math.floor(Math.random() * pool.length);
    const first = pool[firstIndex];
    const secondPool = pool.filter((option) => option.value !== first.value);
    const second = secondPool[Math.floor(Math.random() * secondPool.length)];
    setChordA(first.value);
    setChordB(second.value);
    resetToIdle();
  };

  const applyWeakPair = (pair) => {
    if (locked) return;
    setChordA(pair.a);
    setChordB(pair.b);
    resetToIdle();
  };

  const displayMs =
    phase === "running"
      ? remainingMs
      : phase === "done"
        ? 0
        : duration * 1000;

  return (
    <div className="w-body chg-wrap">
      <div className={`chg-clock ${phase === "running" ? "running" : ""}`}>
        <div className="chg-clock-top">
          <span className="chg-kicker">
            <Timer size={12} />
            One-minute changes
          </span>
          <span className="chg-pair-label">
            {chordLabel(chordA)} → {chordLabel(chordB)}
          </span>
        </div>
        <div className="chg-clock-main">
          <div className="chg-time">
            <strong>{formatRemaining(displayMs)}</strong>
            <span>
              {phase === "running"
                ? "remaining"
                : phase === "done"
                  ? "round over"
                  : `${duration}s round`}
            </span>
          </div>
          <div className="chg-count">
            <strong>{count}</strong>
            <span>changes</span>
          </div>
        </div>
        <div className="chg-clock-foot">
          <span className="chg-best">
            <Trophy size={11} />
            {currentRecord
              ? `Best for this pair: ${currentRecord.best}`
              : "No best yet for this pair"}
          </span>
          {phase === "running" ? (
            <span className="chg-hint">Space or tap changes chord</span>
          ) : currentRecord ? (
            <span className="chg-hint">
              {currentRecord.plays} {currentRecord.plays === 1 ? "round" : "rounds"}
            </span>
          ) : null}
        </div>
      </div>

      <div className="chg-config">
        <div className="mpl-field chg-config-field">
          <span className="mpl-label">Instrument</span>
          <Select
            value={instrument}
            onChange={handleInstrumentChange}
            options={INSTRUMENTS}
            ariaLabel="Changes instrument"
            size="sm"
            disabled={locked}
          />
        </div>
        <div className="mpl-field chg-config-field">
          <span className="mpl-label">Round length</span>
          <Segmented
            options={DURATION_OPTIONS}
            value={duration}
            onChange={handleDurationChange}
            ariaLabel="Round length"
            size="sm"
          />
        </div>
      </div>

      <div className="chg-pickers">
        <div className="mpl-field chg-pick-field">
          <span className="mpl-label">Chord A</span>
          <Select
            value={chordA}
            onChange={handleChordAChange}
            options={options}
            ariaLabel="First chord"
            size="sm"
            disabled={locked}
            minWidth={150}
          />
        </div>
        <IconButton
          xs
          variant="soft"
          className="chg-swap"
          label="Swap chords"
          onClick={swapChords}
          disabled={locked}
        >
          <ArrowLeftRight size={15} />
        </IconButton>
        <div className="mpl-field chg-pick-field">
          <span className="mpl-label">Chord B</span>
          <Select
            value={chordB}
            onChange={handleChordBChange}
            options={options}
            ariaLabel="Second chord"
            size="sm"
            disabled={locked}
            minWidth={150}
          />
        </div>
      </div>

      <div className="chg-pair">
        {[
          { id: "A", value: chordA, shape: shapeA },
          { id: "B", value: chordB, shape: shapeB },
        ].map((item) => {
          const isActive = phase === "running" && activeChord === item.id;
          return (
            <div
              key={item.id}
              className={`chg-card ${isActive ? "active" : ""}`}
            >
              <div className="chg-card-head">
                <span className="chg-card-tag">
                  {isActive ? "Playing" : `Chord ${item.id}`}
                </span>
                <IconButton
                  xs
                  variant="ghost"
                  className="chg-preview"
                  label={`Preview ${chordLabel(item.value)}`}
                  onClick={() => playValue(instrument, item.value)}
                >
                  <Volume2 size={13} />
                </IconButton>
              </div>
              <div className="chg-diagram">
                {item.shape ? (
                  <ChordDiagram
                    chord={item.shape}
                    labelType="fingers"
                    colorMode="two"
                  />
                ) : (
                  <span className="w-help">No diagram for this shape.</span>
                )}
              </div>
              <span className="chg-card-name">{chordLabel(item.value)}</span>
            </div>
          );
        })}
      </div>

      {result ? (
        <div className={`chg-result ${result.newBest ? "best" : ""}`}>
          <div className="chg-result-head">
            <Trophy size={13} />
            <span>
              {result.newBest
                ? "New best for this pair!"
                : result.stoppedEarly
                  ? "Stopped early"
                  : "Round complete"}
            </span>
          </div>
          <div className="chg-result-main">
            <strong>{result.count}</strong>
            <span>
              changes in {result.seconds}s · {result.pairLabel}
            </span>
          </div>
          <div className="chg-result-meta">
            <span>{result.rate} changes/min</span>
            <span>
              {result.newBest
                ? `Previous best ${result.previousBest}`
                : `Best ${result.best}`}
            </span>
          </div>
        </div>
      ) : null}

      {phase === "idle" ? (
        <div className="chg-action-row">
          <Button variant="primary" size="lg" grow onClick={startRound}>
            <Play size={16} />
            Start changes
          </Button>
          <Button
            variant="soft"
            size="lg"
            onClick={shufflePair}
            aria-label="Shuffle chord pair"
            title="Pick a random chord pair"
          >
            <Shuffle size={16} />
          </Button>
        </div>
      ) : null}

      {phase === "running" ? (
        <div className="chg-action-row">
          <button
            type="button"
            className="chg-pad"
            onPointerDown={handlePadPointerDown}
            onClick={handlePadClick}
            aria-label="Count a chord change"
          >
            Change chord
            <span className="chg-kbd">Space</span>
          </button>
          <Button
            variant="soft"
            size="lg"
            onClick={() => finishRound(true)}
            aria-label="Finish early"
            title="Finish early"
          >
            <Square size={16} />
          </Button>
        </div>
      ) : null}

      {phase === "done" ? (
        <div className="chg-action-row">
          <Button variant="primary" size="lg" grow onClick={startRound}>
            <Play size={16} />
            Go again
          </Button>
          <Button variant="soft" size="lg" onClick={resetToIdle}>
            <RotateCcw size={16} />
            Reset
          </Button>
        </div>
      ) : null}

      <div className="w-panel chg-weak">
        <div className="w-between" style={{ marginBottom: weakPairs.length ? 8 : 4 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Weakest pairs
          </span>
          <span className="w-badge">
            {duration}s · {INSTRUMENT_LABEL[instrument]}
          </span>
        </div>
        {weakPairs.length ? (
          <div className="chg-weak-list">
            {weakPairs.map((pair, index) => (
              <button
                key={pair.key}
                type="button"
                className={`chg-weak-chip ${index === 0 ? "weakest" : ""}`}
                onClick={() => applyWeakPair(pair)}
                disabled={locked}
                title={`Practice ${chordLabel(pair.a)} to ${chordLabel(pair.b)}`}
              >
                <span>
                  {chordLabel(pair.a)} → {chordLabel(pair.b)}
                </span>
                <em>best {pair.best}</em>
              </button>
            ))}
          </div>
        ) : (
          <div className="w-help">
            Finish a round to start spotting the chord pairs that need the most
            practice.
          </div>
        )}
      </div>
    </div>
  );
}
