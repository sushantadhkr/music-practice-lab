import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AudioWaveform,
  Flame,
  Hand,
  Play,
  RotateCcw,
  Square,
  Trophy,
} from "lucide-react";
import { Button } from "../ui/Button";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import Slider from "../ui/Slider";
import RhythmNotation from "./music/RhythmNotation";
import { useHotkey } from "../../hooks/useHotkey";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";
import { getAudioContext } from "../../lib/audio";
import {
  createRoundBus,
  disposeRoundBus,
  scheduleClick,
  scheduleTone,
} from "../../lib/rhythmAudio";
import {
  BPM_STEP,
  LADDER_THRESHOLD,
  MAX_BPM,
  MIN_BPM,
  RHYTHM_LEVELS,
  RHYTHM_METERS,
  TIMING,
  accuracyForCounts,
  generatePattern,
  gradeOffset,
  timingVerdict,
} from "../../lib/rhythm";
import { localDateKey, shiftDateKey } from "../../lib/dates";

const MODE_OPTIONS = [
  { value: "practice", label: "Practice" },
  { value: "test", label: "Test" },
];

function clampBpm(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 90;
  const stepped = Math.round(numeric / BPM_STEP) * BPM_STEP;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, stepped));
}

function clampLevel(value) {
  const numeric = Math.round(Number(value) || 1);
  return Math.min(RHYTHM_LEVELS.length, Math.max(1, numeric));
}

function normalizeRecordMap(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw;
}

function eventAudioTime(ctx, event) {
  const now = performance.now();
  const ts = event?.timeStamp;
  if (Number.isFinite(ts) && ts > 0 && now - ts >= 0 && now - ts < 500) {
    return ctx.currentTime - (now - ts) / 1000;
  }
  return ctx.currentTime;
}

function formatSeconds(seconds) {
  const safe = Math.max(0, seconds);
  if (safe >= 1) return `${safe.toFixed(1)}s`;
  return `${Math.round(safe * 1000)} ms`;
}

export default function RhythmTrainer({
  mode: modeProp,
  level: levelProp,
  bpm: bpmProp,
  bars: barsProp,
  countInBars: countInProp,
  click: clickProp,
  gapBar: gapProp,
  grid: gridProp,
  ladder: ladderProp,
  records: recordsProp,
  bests: bestsProp,
  streak: streakProp,
  bestStreak: bestStreakProp,
  lastPracticeDate: lastDateProp,
  totalRounds: totalRoundsProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [mode, setMode] = useState(
    modeProp === "practice" ? "practice" : "test",
  );
  const [levelId, setLevelId] = useState(() => clampLevel(levelProp));
  const [bpm, setBpm] = useState(() => clampBpm(bpmProp ?? 90));
  const [bars, setBars] = useState(() => (Number(barsProp) === 2 ? 2 : 1));
  const [countInBars, setCountInBars] = useState(() =>
    Number(countInProp) === 2 ? 2 : 1,
  );
  const [clickOn, setClickOn] = useState(() =>
    clickProp === undefined ? true : Boolean(clickProp),
  );
  const [gapBar, setGapBar] = useState(() => Boolean(gapProp));
  const [showGrid, setShowGrid] = useState(() =>
    gridProp === undefined ? true : Boolean(gridProp),
  );
  const [ladder, setLadder] = useState(() =>
    ladderProp === undefined ? true : Boolean(ladderProp),
  );
  const [records, setRecords] = useState(() =>
    normalizeRecordMap(recordsProp),
  );
  const [bests, setBests] = useState(() => normalizeRecordMap(bestsProp));
  const [streak, setStreak] = useState(() =>
    Math.max(0, Math.round(Number(streakProp) || 0)),
  );
  const [bestStreak, setBestStreak] = useState(() =>
    Math.max(0, Math.round(Number(bestStreakProp) || 0)),
  );
  const [lastPracticeDate, setLastPracticeDate] = useState(() =>
    typeof lastDateProp === "string" ? lastDateProp : "",
  );
  const [totalRounds, setTotalRounds] = useState(() =>
    Math.max(0, Math.round(Number(totalRoundsProp) || 0)),
  );

  const [pattern, setPattern] = useState(() =>
    generatePattern(clampLevel(levelProp), Number(barsProp) === 2 ? 2 : 1),
  );
  const [phase, setPhase] = useState("idle");
  const [results, setResults] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [lastResult, setLastResult] = useState(null);
  const [lastOffset, setLastOffset] = useState(null);
  const [progress, setProgress] = useState({
    units: 0,
    countBeat: 0,
    remaining: 0,
  });

  const phaseRef = useRef("idle");
  const busRef = useRef(null);
  const rafRef = useRef(0);
  const endTimerRef = useRef(null);
  const targetsRef = useRef([]);
  const resultsRef = useRef({});
  const offsetsRef = useRef([]);
  const extrasRef = useRef(0);
  const mountedRef = useRef(true);
  const lastTickRef = useRef(0);
  const timingRef = useRef({
    payloadStart: 0,
    endAt: 0,
    sixteenthSec: 0.125,
    meter: RHYTHM_METERS["4/4"],
    bars: 1,
    bpm: 90,
    levelId: 1,
  });

  const settingsRef = useRef({});
  settingsRef.current = {
    mode,
    levelId,
    bpm,
    bars,
    countInBars,
    clickOn,
    gapBar,
    ladder,
    streak,
    lastPracticeDate,
  };

  useEffect(() => {
    onUpdateWidgetProps?.({
      mode,
      level: levelId,
      bpm,
      bars,
      countInBars,
      click: clickOn,
      gapBar,
      grid: showGrid,
      ladder,
      records,
      bests,
      streak,
      bestStreak,
      lastPracticeDate,
      totalRounds,
    });
  }, [
    mode,
    levelId,
    bpm,
    bars,
    countInBars,
    clickOn,
    gapBar,
    showGrid,
    ladder,
    records,
    bests,
    streak,
    bestStreak,
    lastPracticeDate,
    totalRounds,
    onUpdateWidgetProps,
  ]);

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (endTimerRef.current) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    disposeRoundBus(busRef.current);
    busRef.current = null;
  }, []);

  const finishRound = useCallback(() => {
    const currentPhase = phaseRef.current;
    if (currentPhase !== "tap" && currentPhase !== "countin") return;
    stopLoop();

    const timing = timingRef.current;
    const targets = targetsRef.current;
    const finalResults = { ...resultsRef.current };
    targets.forEach((target) => {
      if (!finalResults[target.index]) {
        finalResults[target.index] = {
          grade: "miss",
          offsetMs: null,
          missed: true,
        };
      }
    });

    let perfect = 0;
    let good = 0;
    let miss = 0;
    targets.forEach((target) => {
      const grade = finalResults[target.index]?.grade;
      if (grade === "perfect") perfect += 1;
      else if (grade === "good") good += 1;
      else miss += 1;
    });

    const extras = extrasRef.current;
    const total = targets.length;
    const accuracy = accuracyForCounts(perfect, good, total, extras);
    const offsets = offsetsRef.current;
    const avgMs = offsets.length
      ? Math.round(offsets.reduce((sum, value) => sum + value, 0) / offsets.length)
      : null;
    const verdict = timingVerdict(avgMs, offsets.length);
    const settings = settingsRef.current;
    const result = {
      accuracy,
      avgMs,
      perfect,
      good,
      miss,
      extras,
      total,
      verdict,
      atBpm: timing.bpm,
      levelId: timing.levelId,
      ladderNote: "",
    };

    const recordKey = `${timing.levelId}:${timing.bpm}`;
    setRecords((prev) => {
      const existing = prev[recordKey];
      const better =
        !existing ||
        accuracy > existing.accuracy ||
        (accuracy === existing.accuracy &&
          avgMs !== null &&
          Math.abs(avgMs) < Math.abs(existing.avgMs ?? 9999));
      if (!better) return prev;
      return {
        ...prev,
        [recordKey]: {
          accuracy,
          avgMs,
          at: Date.now(),
        },
      };
    });
    setBests((prev) => {
      const existing = prev[timing.levelId];
      if (existing && existing.accuracy >= accuracy) return prev;
      return {
        ...prev,
        [timing.levelId]: { accuracy, bpm: timing.bpm },
      };
    });

    const today = localDateKey();
    if (settings.lastPracticeDate !== today) {
      const nextStreak =
        settings.lastPracticeDate === shiftDateKey(today, -1)
          ? settings.streak + 1
          : 1;
      setStreak(nextStreak);
      setBestStreak((prev) => Math.max(prev, nextStreak));
      setLastPracticeDate(today);
    }
    setTotalRounds((prev) => prev + 1);

    if (
      settings.ladder &&
      accuracy >= LADDER_THRESHOLD &&
      timing.bpm < MAX_BPM
    ) {
      const nextBpm = Math.min(MAX_BPM, timing.bpm + BPM_STEP);
      setBpm(nextBpm);
      result.ladderNote = `Clean pass — tempo stepped up to ${nextBpm} BPM.`;
    }

    resultsRef.current = finalResults;
    setResults(finalResults);
    setLastResult(result);
    setFeedback(null);
    setLastOffset(null);
    setProgress({ units: 0, countBeat: 0, remaining: 0 });
    phaseRef.current = "result";
    setPhase("result");
  }, [stopLoop]);

  const startRound = useCallback(() => {
    stopLoop();
    const bus = createRoundBus();
    if (!bus) {
      setFeedback({
        tone: "extra",
        text: "Audio is unavailable in this browser.",
      });
      return;
    }
    busRef.current = bus;
    const { ctx } = bus;
    const fresh = generatePattern(levelId, bars);
    setPattern(fresh);

    const meter = fresh.meterDef;
    const sixteenthSec = 60 / bpm / meter.clickUnits;
    const startAt = ctx.currentTime + 0.18;
    const countClicks = countInBars * meter.clicks;
    const payloadStart =
      startAt + countClicks * meter.clickUnits * sixteenthSec;
    const patternDuration = fresh.bars * meter.barUnits * sixteenthSec;
    const endAt = payloadStart + patternDuration;

    const targets = fresh.targets.map((target) => ({
      ...target,
      time: payloadStart + target.pos * sixteenthSec,
    }));
    targetsRef.current = targets;
    resultsRef.current = {};
    offsetsRef.current = [];
    extrasRef.current = 0;
    timingRef.current = {
      payloadStart,
      endAt,
      sixteenthSec,
      meter,
      bars: fresh.bars,
      bpm,
      levelId,
    };

    for (let index = 0; index < countClicks; index += 1) {
      const beat = index % meter.clicks;
      scheduleClick(bus, startAt + index * meter.clickUnits * sixteenthSec, {
        accent: beat === 0,
        gain: beat === 0 ? 0.16 : 0.11,
      });
    }

    if (clickOn) {
      for (let bar = 0; bar < fresh.bars; bar += 1) {
        if (gapBar && bar === fresh.bars - 1) continue;
        for (let click = 0; click < meter.clicks; click += 1) {
          const when =
            payloadStart +
            (bar * meter.barUnits + click * meter.clickUnits) * sixteenthSec;
          scheduleClick(bus, when, {
            accent: bar === 0 && click === 0,
            gain: click === 0 ? 0.105 : 0.07,
          });
        }
      }
    }

    if (mode === "practice") {
      fresh.events
        .filter((event) => !event.rest)
        .forEach((event) => {
          scheduleTone(bus, payloadStart + event.pos * sixteenthSec, {
            frequency: event.continuation ? 520 : 700,
            gain: event.continuation ? 0.065 : 0.115,
            duration: Math.min(
              0.24,
              Math.max(0.07, event.dur * sixteenthSec * 0.65),
            ),
          });
        });
    }

    setResults({});
    setLastResult(null);
    setLastOffset(null);
    setFeedback({
      tone: "info",
      text:
        mode === "practice"
          ? "Listen to the reference, then tap every note."
          : "Read the rhythm and tap every note on the line.",
    });
    setProgress({ units: 0, countBeat: 0, remaining: patternDuration + (payloadStart - startAt) });
    phaseRef.current = "countin";
    setPhase("countin");

    const startDelayMs = Math.max(0, (endAt - ctx.currentTime) * 1000) + 180;
    endTimerRef.current = setTimeout(() => {
      finishRound();
    }, startDelayMs);

    lastTickRef.current = 0;
    const loop = () => {
      if (!mountedRef.current) return;
      const tickCtx = getAudioContext();
      if (!tickCtx) return;
      const now = tickCtx.currentTime;
      const currentPhase = phaseRef.current;
      if (currentPhase === "countin") {
        if (now >= payloadStart) {
          phaseRef.current = "tap";
          setPhase("tap");
        } else if (now - lastTickRef.current >= 0.03) {
          lastTickRef.current = now;
          const beatDuration = meter.clickUnits * sixteenthSec;
          const countBeat = Math.min(
            countClicks,
            Math.max(0, Math.floor((now - startAt) / beatDuration) + 1),
          );
          setProgress({
            units: 0,
            countBeat,
            remaining: Math.max(0, payloadStart - now) + patternDuration,
          });
        }
      }
      if (phaseRef.current === "tap") {
        const current = resultsRef.current;
        let changed = false;
        const missWindowSec = TIMING.MISS_MS / 1000 + 0.006;
        for (const target of targetsRef.current) {
          if (!current[target.index] && now > target.time + missWindowSec) {
            current[target.index] = {
              grade: "miss",
              offsetMs: null,
              missed: true,
            };
            changed = true;
          }
        }
        if (changed) {
          const copy = { ...current };
          resultsRef.current = copy;
          setResults(copy);
        }
        if (now >= endAt + 0.1) {
          finishRound();
          return;
        }
        if (now - lastTickRef.current >= 0.03) {
          lastTickRef.current = now;
          const units = Math.max(
            0,
            Math.min(patternDuration / sixteenthSec, (now - payloadStart) / sixteenthSec),
          );
          setProgress({
            units,
            countBeat: 0,
            remaining: Math.max(0, endAt - now),
          });
        }
      }
      if (phaseRef.current === "countin" || phaseRef.current === "tap") {
        rafRef.current = requestAnimationFrame(loop);
      }
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [
    stopLoop,
    finishRound,
    levelId,
    bars,
    bpm,
    countInBars,
    clickOn,
    gapBar,
    mode,
  ]);

  const clearRound = useCallback(
    (nextPattern) => {
      stopLoop();
      phaseRef.current = "idle";
      setPhase("idle");
      resultsRef.current = {};
      setResults({});
      setFeedback(null);
      setLastResult(null);
      setLastOffset(null);
      setProgress({ units: 0, countBeat: 0, remaining: 0 });
      if (nextPattern) setPattern(nextPattern);
    },
    [stopLoop],
  );

  const stopRound = useCallback(() => {
    clearRound();
    setFeedback({
      tone: "info",
      text: "Round stopped — start again whenever you are ready.",
    });
  }, [clearRound]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopLoop();
    };
  }, [stopLoop]);

  const handleTap = useCallback((audioTime) => {
    if (phaseRef.current !== "tap") return;
    const ctx = getAudioContext();
    const tapTime =
      Number.isFinite(audioTime) ? audioTime : ctx?.currentTime ?? 0;
    const targets = targetsRef.current;
    const current = resultsRef.current;
    let nearest = null;
    let nearestDiff = Infinity;
    for (const target of targets) {
      if (current[target.index]) continue;
      const diff = tapTime - target.time;
      if (Math.abs(diff) < Math.abs(nearestDiff)) {
        nearestDiff = diff;
        nearest = target;
      }
    }
    const offsetMs = Math.round(nearestDiff * 1000);
    const grade =
      nearest && Math.abs(offsetMs) <= TIMING.MISS_MS
        ? gradeOffset(offsetMs)
        : null;
    if (nearest && grade) {
      const next = {
        ...current,
        [nearest.index]: { grade, offsetMs },
      };
      resultsRef.current = next;
      setResults(next);
      setLastOffset(offsetMs);
      offsetsRef.current.push(offsetMs);
      const sign = offsetMs >= 0 ? "+" : "";
      if (grade === "perfect") {
        setFeedback({ tone: "perfect", text: `Perfect · ${sign}${offsetMs} ms` });
      } else if (grade === "good") {
        setFeedback({
          tone: "good",
          text: `${offsetMs > 0 ? "Late" : "Early"} · ${sign}${offsetMs} ms`,
        });
      } else {
        setFeedback({
          tone: "miss",
          text: `${offsetMs > 0 ? "Late" : "Early"} · ${sign}${offsetMs} ms`,
        });
      }
    } else {
      extrasRef.current += 1;
      setFeedback({ tone: "extra", text: "Extra tap — wait for the next note." });
    }
  }, []);

  useHotkey(
    "space",
    (event) => {
      const ctx = getAudioContext();
      if (!ctx) return;
      handleTap(eventAudioTime(ctx, event));
    },
    { enabled: hotkeyOwner && phase === "tap" },
  );

  const handleTapPointerDown = (event) => {
    if (phaseRef.current !== "tap") return;
    event.preventDefault();
    const ctx = getAudioContext();
    if (!ctx) return;
    handleTap(eventAudioTime(ctx, event));
  };

  const handleTapClick = (event) => {
    // Keyboard activation (Enter) has detail === 0; pointer taps use pointerdown.
    if (event.detail !== 0) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    handleTap(eventAudioTime(ctx, event));
  };

  const handleModeChange = (nextMode) => {
    if (phase === "countin" || phase === "tap") return;
    setMode(nextMode);
  };

  const handleLevelChange = (nextLevel) => {
    if (phase === "countin" || phase === "tap") return;
    const id = clampLevel(nextLevel);
    setLevelId(id);
    clearRound(generatePattern(id, bars));
  };

  const handleBarsChange = (nextBars) => {
    if (phase === "countin" || phase === "tap") return;
    setBars(nextBars);
    clearRound(generatePattern(levelId, nextBars));
  };

  const handleBpmChange = (nextBpm) => {
    if (phase === "countin" || phase === "tap") return;
    setBpm(clampBpm(nextBpm));
  };

  const shufflePattern = () => {
    if (phase === "countin" || phase === "tap") return;
    clearRound(generatePattern(levelId, bars));
    setFeedback({
      tone: "info",
      text: "Fresh pattern ready — start when you are set.",
    });
  };

  const level = useMemo(
    () => RHYTHM_LEVELS.find((item) => item.id === levelId) || RHYTHM_LEVELS[0],
    [levelId],
  );
  const levelOptions = useMemo(
    () =>
      RHYTHM_LEVELS.map((item) => ({
        value: item.id,
        label: `L${item.id} · ${item.name}`,
        description: `${item.meter} · ${item.hint}`,
      })),
    [],
  );

  const active = phase === "countin" || phase === "tap";
  const locked = active;
  useWidgetActivity({
    running: active,
    sound: active && (phase === "countin" || mode === "practice" || clickOn),
  });

  const levelBest = bests[levelId];
  const bestAtTempo = records[`${levelId}:${bpm}`];
  const liveStats = useMemo(() => {
    let perfect = 0;
    let good = 0;
    let miss = 0;
    let offsetSum = 0;
    let offsetCount = 0;
    Object.values(results).forEach((entry) => {
      if (entry.grade === "perfect") perfect += 1;
      else if (entry.grade === "good") good += 1;
      else miss += 1;
      if (Number.isFinite(entry.offsetMs)) {
        offsetSum += entry.offsetMs;
        offsetCount += 1;
      }
    });
    const graded = perfect + good + miss;
    return {
      accuracy: graded > 0 ? accuracyForCounts(perfect, good, graded) : 0,
      avgMs: offsetCount ? Math.round(offsetSum / offsetCount) : null,
      offsetCount,
    };
  }, [results]);
  const accuracyValue = lastResult
    ? `${lastResult.accuracy}%`
    : liveStats.offsetCount > 0 || Object.keys(results).length > 0
      ? `${liveStats.accuracy}%`
      : "—";
  const avgValue =
    lastResult && lastResult.avgMs !== null
      ? `${lastResult.avgMs >= 0 ? "+" : ""}${lastResult.avgMs} ms`
      : liveStats.avgMs !== null
        ? `${liveStats.avgMs >= 0 ? "+" : ""}${liveStats.avgMs} ms`
        : "—";
  const laneMarkers = pattern.targets
    .map((target) => ({ index: target.index, ...(results[target.index] || {}) }))
    .filter((entry) => Number.isFinite(entry.offsetMs));
  const laneOffsetClamped =
    lastOffset === null
      ? 0
      : Math.max(-1, Math.min(1, lastOffset / TIMING.MISS_MS));
  const bestValue = levelBest
    ? `${levelBest.accuracy}% @ ${levelBest.bpm}`
    : "—";

  const meterInfo = RHYTHM_METERS[level.meter];
  const totalPatternSeconds =
    (pattern.meterDef.barUnits * pattern.bars * 60) / bpm / pattern.meterDef.clickUnits;
  const progressPct =
    phase === "result"
      ? 100
      : phase === "tap"
        ? Math.min(
            100,
            (progress.units / (pattern.meterDef.barUnits * pattern.bars)) * 100,
          )
        : 0;

  let statusText = "";
  let statusTone = feedback?.tone || "info";
  if (phase === "idle") {
    statusText =
      mode === "practice"
        ? "Practice: hear the rhythm and tap along. Great for learning a pattern."
        : "Test: count-in, then read and tap the rhythm. Aim for the centre of each note.";
  } else if (phase === "countin") {
    statusText = `Count-in · ${Math.max(1, progress.countBeat)} / ${countInBars * meterInfo.clicks}`;
    statusTone = "info";
  } else if (phase === "tap") {
    statusText =
      feedback?.text ||
      (mode === "practice"
        ? "Tap every note with the reference sound."
        : "Tap every note you see on the line.");
    statusTone = feedback?.tone || "info";
  } else if (phase === "result" && lastResult) {
    statusText = lastResult.ladderNote
      ? `${lastResult.verdict} ${lastResult.ladderNote}`
      : lastResult.verdict;
    statusTone =
      lastResult.accuracy >= 90
        ? "perfect"
        : lastResult.accuracy >= 70
          ? "good"
          : "miss";
  }

  return (
    <div className="w-body rt-wrap">
      <Segmented
        options={MODE_OPTIONS}
        value={mode}
        onChange={handleModeChange}
        ariaLabel="Rhythm Trainer mode"
        size="sm"
      />

      <div className="rt-top">
        <div className="mpl-field rt-level-field">
          <span className="mpl-label">Level</span>
          <Select
            value={levelId}
            onChange={handleLevelChange}
            options={levelOptions}
            ariaLabel="Rhythm level"
            size="sm"
            disabled={locked}
            minWidth={230}
          />
        </div>
        <span className="w-badge rt-meter-badge" title="Time signature">
          {level.meter} · {level.hint}
        </span>
      </div>

      <Slider
        label="Tempo"
        value={bpm}
        min={MIN_BPM}
        max={MAX_BPM}
        step={BPM_STEP}
        onChange={handleBpmChange}
        format={(value) => `${value} BPM`}
        ariaLabel="Rhythm tempo"
        disabled={locked}
      />

      <div className="rt-options">
        <div className="rt-opt-group">
          <span className="rt-opt-label">Bars</span>
          <div className="rt-opt-row">
            {[1, 2].map((value) => (
              <button
                key={value}
                type="button"
                className={`w-chip sm ${bars === value ? "on" : ""}`}
                aria-pressed={bars === value}
                disabled={locked}
                onClick={() => handleBarsChange(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
        <div className="rt-opt-group">
          <span className="rt-opt-label">Count-in</span>
          <div className="rt-opt-row">
            {[1, 2].map((value) => (
              <button
                key={value}
                type="button"
                className={`w-chip sm ${countInBars === value ? "on" : ""}`}
                aria-pressed={countInBars === value}
                disabled={locked}
                onClick={() => setCountInBars(value)}
                title={`${value} ${value === 1 ? "bar" : "bars"} of count-in`}
              >
                {value} bar{value === 2 ? "s" : ""}
              </button>
            ))}
          </div>
        </div>
        <div className="rt-opt-group rt-opt-toggles">
          <span className="rt-opt-label">Options</span>
          <div className="rt-opt-row">
            <button
              type="button"
              className={`w-chip sm ${clickOn ? "on" : ""}`}
              aria-pressed={clickOn}
              disabled={locked}
              onClick={() => setClickOn((prev) => !prev)}
              title="Play a metronome click during the pattern"
            >
              Click
            </button>
            <button
              type="button"
              className={`w-chip sm ${gapBar ? "on" : ""}`}
              aria-pressed={gapBar}
              disabled={locked}
              onClick={() => setGapBar((prev) => !prev)}
              title="Mute the metronome click on the final bar"
            >
              Gap bar
            </button>
            <button
              type="button"
              className={`w-chip sm ${showGrid ? "on" : ""}`}
              aria-pressed={showGrid}
              disabled={locked}
              onClick={() => setShowGrid((prev) => !prev)}
              title="Show a sixteenth-note subdivision grid behind the notation"
            >
              Grid
            </button>
            <button
              type="button"
              className={`w-chip sm ${ladder ? "on" : ""}`}
              aria-pressed={ladder}
              disabled={locked}
              onClick={() => setLadder((prev) => !prev)}
              title="Raise the tempo by 5 BPM after a pass at 90% or better"
            >
              Ladder
            </button>
          </div>
        </div>
      </div>

      <div className="rt-score-panel">
        <div className="w-between">
          <span className="rt-score-title">
            <AudioWaveform size={13} />
            L{level.id} · {level.name}
          </span>
          <span className="w-badge">
            {pattern.targets.length} notes · {formatSeconds(totalPatternSeconds)}
          </span>
        </div>
        <div className="rt-score-scroll">
          <RhythmNotation
            pattern={pattern}
            results={results}
            playhead={active ? progress.units : null}
            showGrid={showGrid}
          />
        </div>
        <div className="rt-progress-row">
          <div className="rt-progress-track" aria-hidden="true">
            <div
              className={`rt-progress-fill ${phase === "result" ? "done" : ""}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="rt-progress-time">
            {phase === "tap"
              ? `${formatSeconds(progress.remaining)} left`
              : phase === "result"
                ? "Round complete"
                : `${bpm} BPM`}
          </span>
        </div>
        {active ? (
          <button
            type="button"
            className={`rt-tap-inline ${phase === "countin" ? "waiting" : ""}`}
            onPointerDown={handleTapPointerDown}
            onClick={handleTapClick}
            disabled={phase === "countin"}
            aria-label="Tap the rhythm on the notation"
          >
            {phase === "countin" ? (
              "Listen to the count-in…"
            ) : (
              <>
                <Hand size={15} />
                Tap along here
                <span className="rt-kbd">Space</span>
              </>
            )}
          </button>
        ) : null}
      </div>

      <div className="rt-lane" aria-label="Timing lane">
        <div className="rt-lane-head">
          <span>Early</span>
          <span>Timing</span>
          <span>Late</span>
        </div>
        <div className="rt-lane-track">
          <span className="rt-lane-zone" aria-hidden="true" />
          <span className="rt-lane-mid" aria-hidden="true" />
          {laneMarkers.map((marker) => {
            const pct =
              50 +
              Math.max(-1, Math.min(1, marker.offsetMs / TIMING.MISS_MS)) * 46;
            return (
              <span
                key={marker.index}
                className={`rt-lane-dot ${marker.grade || ""}`}
                style={{ left: `${pct}%` }}
              />
            );
          })}
          {lastOffset !== null && active ? (
            <span
              className={`rt-lane-cursor ${lastOffset > 0 ? "late" : lastOffset < 0 ? "early" : "ontime"}`}
              style={{ left: `${50 + laneOffsetClamped * 46}%` }}
            />
          ) : null}
        </div>
        <div className="rt-lane-foot">
          <span>-{TIMING.MISS_MS} ms</span>
          <span className="rt-lane-read">
            {lastOffset === null
              ? "on time"
              : `${lastOffset > 0 ? "late" : lastOffset < 0 ? "early" : "on time"} · ${lastOffset > 0 ? "+" : ""}${lastOffset} ms`}
          </span>
          <span>+{TIMING.MISS_MS} ms</span>
        </div>
      </div>

      <div
        className={`rt-status ${statusTone}`}
        role="status"
        aria-live="polite"
      >
        <span>{statusText}</span>
      </div>

      <div className="rt-stats">
        <div>
          <span>Accuracy</span>
          <strong>{accuracyValue}</strong>
        </div>
        <div>
          <span>Avg offset</span>
          <strong>{avgValue}</strong>
        </div>
        <div>
          <span>Best L{level.id}</span>
          <strong className="best">
            <Trophy size={11} />
            {bestValue}
          </strong>
        </div>
        <div>
          <span>Streak</span>
          <strong className="best">
            <Flame size={11} />
            {streak}d
          </strong>
        </div>
      </div>

      {bestAtTempo && phase !== "result" ? (
        <div className="rt-record-note">
          Best at {bpm} BPM: {bestAtTempo.accuracy}%
          {bestAtTempo.avgMs !== null && bestAtTempo.avgMs !== undefined
            ? ` · ${bestAtTempo.avgMs >= 0 ? "+" : ""}${bestAtTempo.avgMs} ms`
            : ""}
          {bestStreak > 1 ? ` · best streak ${bestStreak}d` : ""}
        </div>
      ) : null}

      {phase === "idle" ? (
        <div className="rt-action-row">
          <Button variant="primary" size="lg" grow onClick={startRound}>
            <Play size={16} />
            Start round
          </Button>
          <Button
            variant="soft"
            size="lg"
            onClick={shufflePattern}
            aria-label="New pattern"
            title="Shuffle this level's pattern"
          >
            <RotateCcw size={16} />
          </Button>
        </div>
      ) : null}

      {active ? (
        <div className="rt-action-row">
          <button
            type="button"
            className={`rt-tap-pad ${phase === "countin" ? "waiting" : ""}`}
            onPointerDown={handleTapPointerDown}
            onClick={handleTapClick}
            disabled={phase === "countin"}
            aria-label="Tap the rhythm"
          >
            {phase === "countin" ? (
              "Get ready…"
            ) : (
              <>
                Tap the rhythm
                <span className="rt-kbd">Space</span>
              </>
            )}
          </button>
          <Button
            variant="soft"
            size="lg"
            onClick={stopRound}
            aria-label="Stop round"
            title="Stop round"
          >
            <Square size={16} />
          </Button>
        </div>
      ) : null}

      {phase === "result" ? (
        <div className="rt-action-row">
          <Button variant="primary" size="lg" grow onClick={startRound}>
            <Play size={16} />
            Go again
          </Button>
          {levelId < RHYTHM_LEVELS.length ? (
            <Button
              variant="soft"
              size="lg"
              onClick={() => handleLevelChange(levelId + 1)}
            >
              Next level
            </Button>
          ) : (
            <Button variant="soft" size="lg" onClick={shufflePattern}>
              <RotateCcw size={16} />
              New
            </Button>
          )}
        </div>
      ) : null}

      {phase === "result" && lastResult ? (
        <div className="rt-breakdown">
          <span className="perfect">{lastResult.perfect} perfect</span>
          <span className="good">{lastResult.good} good</span>
          <span className="miss">{lastResult.miss} missed</span>
          {lastResult.extras > 0 ? (
            <span className="extra">{lastResult.extras} extra</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
