import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Drum, Heart, Play, RotateCcw, Square, Trophy } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import { useHotkey } from "../../hooks/useHotkey";
import { getAudioContext } from "../../lib/audio";
import {
  createNoiseBuffer,
  scheduleClap,
  scheduleHat,
  scheduleKick,
  scheduleSnare,
} from "../../lib/drumSynth";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const LANES = [
  { id: "kick", label: "Kick", key: "D", color: "#d68f74", play: scheduleKick },
  {
    id: "snare",
    label: "Snare",
    key: "F",
    color: "#f0d48a",
    play: scheduleSnare,
  },
  { id: "hat", label: "Hat", key: "J", color: "#a9c3aa", play: scheduleHat },
  { id: "clap", label: "Clap", key: "K", color: "#d6cbea", play: scheduleClap },
];

const STEPS_PER_BAR = 8;
const COUNT_IN_BEATS = 4;
const TOTAL_ROUNDS = 6;
const MAX_MISSES = 3;
const PERFECT_WINDOW = 0.07;
const GOOD_WINDOW = 0.145;
const CUE_WINDOW = 0.105;
const MIN_TEMPO = 70;
const MAX_TEMPO = 140;
const TEMPO_STEP = 5;

const TEMPO_OPTIONS = [70, 80, 90, 100, 110, 120, 130, 140].map((value) => ({
  value,
  label: `${value} BPM`,
}));

// Curated bar shapes that grow from four steady beats to full eighth notes.
const STEP_PATTERNS = [
  [
    [0, 2, 4, 6],
    [0, 2, 4, 7],
    [0, 3, 4, 6],
  ],
  [
    [0, 2, 3, 4, 6],
    [0, 2, 4, 5, 6],
    [0, 1, 2, 4, 6],
  ],
  [
    [0, 1, 2, 4, 5, 6],
    [0, 2, 3, 4, 6, 7],
    [0, 1, 2, 3, 4, 6],
  ],
  [
    [0, 1, 2, 3, 4, 5, 6],
    [0, 1, 2, 4, 5, 6, 7],
  ],
  [[0, 1, 2, 3, 4, 5, 6, 7]],
];

function clampTempo(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 80;
  return Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(numeric)));
}

function buildPattern(round) {
  const tier = Math.min(Math.max(round - 1, 0), STEP_PATTERNS.length - 1);
  const pool = STEP_PATTERNS[tier];
  const steps = pool[Math.floor(Math.random() * pool.length)];
  return steps.map((step) => {
    let lane;
    if (step % 2 === 0) {
      const beat = step / 2;
      if (beat === 0 || beat === 2) {
        lane = 0;
      } else {
        // Backbeats alternate between snare and an occasional clap.
        lane = round >= 3 && Math.random() < 0.35 ? 3 : 1;
      }
    } else {
      lane = 2;
    }
    return { step, lane };
  });
}

function computeAccuracy(stats) {
  const total = stats.perfect + stats.good + stats.miss;
  if (!total) return 0;
  return Math.round(((stats.perfect + stats.good * 0.5) / total) * 100);
}

function eventAudioTime(ctx, event) {
  const now = performance.now();
  const ts = event?.timeStamp;
  if (Number.isFinite(ts) && ts > 0 && now - ts >= 0 && now - ts < 500) {
    return ctx.currentTime - (now - ts) / 1000;
  }
  return ctx.currentTime;
}

export default function Beatkeeper({
  startBpm: startBpmProp,
  bestScore: bestScoreProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [startBpm, setStartBpm] = useState(() => clampTempo(startBpmProp ?? 80));
  const [bestScore, setBestScore] = useState(() =>
    Math.max(0, Math.round(Number(bestScoreProp) || 0)),
  );
  const [phase, setPhase] = useState("idle");
  const [round, setRound] = useState(1);
  const [bpm, setBpm] = useState(() => clampTempo(startBpmProp ?? 80));
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [accuracy, setAccuracy] = useState(0);
  const [misses, setMisses] = useState(0);
  const [countBeat, setCountBeat] = useState(0);
  const [noteMarkers, setNoteMarkers] = useState([]);
  const [noteStates, setNoteStates] = useState({});
  const [litKey, setLitKey] = useState("");
  const [cueLanes, setCueLanes] = useState([0, 0, 0, 0]);
  const [judgement, setJudgement] = useState(null);
  const [flashPad, setFlashPad] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [won, setWon] = useState(false);

  const mountedRef = useRef(true);
  const phaseRef = useRef("idle");
  const roundRef = useRef(1);
  const bpmRef = useRef(startBpm);
  const startBpmRef = useRef(startBpm);
  const notesRef = useRef([]);
  const timingRef = useRef({
    chartStart: 0,
    stepDur: 0,
    beatDur: 0,
    endTime: 0,
  });
  const rafRef = useRef(0);
  const timersRef = useRef([]);
  const activeSourcesRef = useRef(new Set());
  const masterRef = useRef(null);
  const noiseBufRef = useRef(null);
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const statsRef = useRef({ perfect: 0, good: 0, miss: 0 });
  const missesRef = useRef(0);
  const bestRef = useRef(bestScore);
  const endingRef = useRef(false);
  const judgeIdRef = useRef(0);
  const flashIdRef = useRef(0);
  const flashTimerRef = useRef(null);
  const litSigRef = useRef("");
  const laneCueRef = useRef("0000");
  const playheadRef = useRef(null);

  const markMissRef = useRef(null);
  const finishRoundRef = useRef(null);
  const finishGameRef = useRef(null);
  const startRoundRef = useRef(null);
  const evaluateTapRef = useRef(null);

  const setPhaseBoth = useCallback((nextPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const addTimer = useCallback((fn, delay) => {
    const id = setTimeout(() => {
      timersRef.current = timersRef.current.filter((timer) => timer !== id);
      if (mountedRef.current) fn();
    }, delay);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const ensureAudio = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return null;
    if (!masterRef.current) {
      const master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
      masterRef.current = master;
    }
    if (!noiseBufRef.current) {
      noiseBufRef.current = createNoiseBuffer(ctx);
    }
    return ctx;
  }, []);

  const stopScheduledSources = useCallback(() => {
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop(0);
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
  }, []);

  const playLaneSound = useCallback(
    (laneIndex) => {
      const lane = LANES[laneIndex];
      const ctx = ensureAudio();
      if (!lane || !ctx || !masterRef.current || !noiseBufRef.current) return;
      try {
        lane.play(
          ctx,
          ctx.currentTime + 0.002,
          masterRef.current,
          noiseBufRef.current,
        );
      } catch {
        // ignore schedule errors on suspended audio
      }
    },
    [ensureAudio],
  );

  const scheduleClick = useCallback((when, accent, level = 0.18) => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(accent ? 1320 : 880, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.07);
    activeSourcesRef.current.add(osc);
    osc.onended = () => {
      activeSourcesRef.current.delete(osc);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  }, []);

  const triggerPadFlash = useCallback((lane, type) => {
    setFlashPad({ lane, type, id: ++flashIdRef.current });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      flashTimerRef.current = null;
      if (mountedRef.current) setFlashPad(null);
    }, 190);
  }, []);

  const loop = useCallback(() => {
    if (!mountedRef.current) return;
    const phaseNow = phaseRef.current;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const timing = timingRef.current;
    const playhead = playheadRef.current;
    if (playhead && timing.stepDur > 0) {
      let pos = 0;
      if (phaseNow === "playing" || phaseNow === "roundclear") {
        pos = Math.min(
          STEPS_PER_BAR,
          Math.max(0, (now - timing.chartStart) / timing.stepDur),
        );
      }
      playhead.style.left = `${(pos / STEPS_PER_BAR) * 100}%`;
      playhead.style.opacity = phaseNow === "playing" ? "1" : "0.3";
    }

    if (phaseNow === "playing") {
      const notes = notesRef.current;
      for (const note of notes) {
        if (note.status === "pending" && now - note.time > GOOD_WINDOW) {
          markMissRef.current?.(note);
          if (phaseRef.current !== "playing") break;
        }
      }
      if (phaseRef.current === "playing") {
        const lit = [];
        const laneSig = [0, 0, 0, 0];
        for (const note of notes) {
          if (
            note.status === "pending" &&
            Math.abs(note.time - now) <= CUE_WINDOW
          ) {
            lit.push(note.id);
            laneSig[note.lane] = 1;
          }
        }
        const sig = lit.join(",");
        if (sig !== litSigRef.current) {
          litSigRef.current = sig;
          setLitKey(sig);
        }
        const laneKey = laneSig.join("");
        if (laneKey !== laneCueRef.current) {
          laneCueRef.current = laneKey;
          setCueLanes(laneSig);
        }
        if (now >= timing.endTime && !endingRef.current) {
          finishRoundRef.current?.();
        }
      }
    }

    if (
      phaseRef.current === "playing" ||
      phaseRef.current === "countin" ||
      phaseRef.current === "roundclear"
    ) {
      rafRef.current = requestAnimationFrame(loop);
    } else {
      rafRef.current = 0;
    }
  }, []);

  const startRound = useCallback(
    (nextRound, nextBpm) => {
      const ctx = ensureAudio();
      if (!ctx) return;
      ctx.resume?.().catch(() => {});
      clearTimers();
      stopScheduledSources();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      endingRef.current = false;
      const beatDur = 60 / nextBpm;
      const stepDur = beatDur / 2;
      const pattern = buildPattern(nextRound);
      const countStart = ctx.currentTime + 0.22;
      const chartStart = countStart + COUNT_IN_BEATS * beatDur;
      for (let beat = 0; beat < COUNT_IN_BEATS; beat += 1) {
        scheduleClick(countStart + beat * beatDur, beat === 0, 0.2);
      }
      for (let beat = 0; beat < 4; beat += 1) {
        scheduleClick(chartStart + beat * beatDur, beat === 0, 0.07);
      }
      const stamp = `${Date.now()}-${nextRound}`;
      const notes = pattern.map((entry, index) => ({
        id: `${stamp}-${index}`,
        step: entry.step,
        lane: entry.lane,
        time: chartStart + entry.step * stepDur,
        status: "pending",
      }));
      notesRef.current = notes;
      timingRef.current = {
        chartStart,
        stepDur,
        beatDur,
        endTime: chartStart + STEPS_PER_BAR * stepDur,
      };
      roundRef.current = nextRound;
      bpmRef.current = nextBpm;
      litSigRef.current = "";
      laneCueRef.current = "0000";
      setRound(nextRound);
      setBpm(nextBpm);
      setNoteMarkers(
        notes.map(({ id, step, lane }) => ({ id, step, lane })),
      );
      setNoteStates({});
      setLitKey("");
      setCueLanes([0, 0, 0, 0]);
      setJudgement(null);
      setFlashPad(null);
      setCountBeat(1);
      setFeedback({ type: "info", text: "Count-in: four beats…" });
      setPhaseBoth("countin");

      for (let beat = 0; beat < COUNT_IN_BEATS; beat += 1) {
        const delay = Math.max(
          0,
          (countStart + beat * beatDur - ctx.currentTime) * 1000,
        );
        addTimer(() => setCountBeat(beat + 1), delay);
      }
      addTimer(() => {
        if (phaseRef.current !== "countin") return;
        setCountBeat(0);
        setPhaseBoth("playing");
        setFeedback({
          type: "info",
          text: "Hit the lit pads on the beat!",
        });
      }, Math.max(0, (chartStart - ctx.currentTime) * 1000));

      rafRef.current = requestAnimationFrame(loop);
    },
    [
      addTimer,
      clearTimers,
      ensureAudio,
      loop,
      scheduleClick,
      setPhaseBoth,
      stopScheduledSources,
    ],
  );
  startRoundRef.current = startRound;

  const finishGame = useCallback(
    (didWin) => {
      clearTimers();
      stopScheduledSources();
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      setPhaseBoth("over");
      setWon(Boolean(didWin));
      setLitKey("");
      litSigRef.current = "";
      laneCueRef.current = "0000";
      setCueLanes([0, 0, 0, 0]);
      setFlashPad(null);
      setCountBeat(0);
      const finalAccuracy = computeAccuracy(statsRef.current);
      setAccuracy(finalAccuracy);
      if (scoreRef.current > bestRef.current) {
        bestRef.current = scoreRef.current;
        setBestScore(scoreRef.current);
      }
      setFeedback({
        type: didWin ? "clear" : "miss",
        text: didWin
          ? "All six bars cleared — nice pocket!"
          : "Three misses — run over.",
      });
    },
    [clearTimers, setPhaseBoth, stopScheduledSources],
  );
  finishGameRef.current = finishGame;

  const markMiss = useCallback((note) => {
    if (note.status !== "pending") return;
    note.status = "miss";
    const nextStats = {
      ...statsRef.current,
      miss: statsRef.current.miss + 1,
    };
    statsRef.current = nextStats;
    missesRef.current += 1;
    comboRef.current = 0;
    setNoteStates((previous) => ({ ...previous, [note.id]: "miss" }));
    setMisses(missesRef.current);
    setCombo(0);
    setAccuracy(computeAccuracy(nextStats));
    setJudgement({
      type: "miss",
      text: "Miss",
      id: ++judgeIdRef.current,
    });
    setFeedback({ type: "miss", text: "Missed a hit — stay loose!" });
    if (missesRef.current >= MAX_MISSES) {
      finishGameRef.current?.(false);
    }
  }, []);
  markMissRef.current = markMiss;

  const finishRound = useCallback(() => {
    if (endingRef.current) return;
    endingRef.current = true;
    clearTimers();
    stopScheduledSources();
    litSigRef.current = "";
    laneCueRef.current = "0000";
    setLitKey("");
    setCueLanes([0, 0, 0, 0]);
    if (missesRef.current >= MAX_MISSES) {
      finishGameRef.current?.(false);
      return;
    }
    if (roundRef.current >= TOTAL_ROUNDS) {
      finishGameRef.current?.(true);
      return;
    }
    const nextBpm = Math.min(
      MAX_TEMPO,
      bpmRef.current + TEMPO_STEP,
    );
    setPhaseBoth("roundclear");
    setJudgement(null);
    setFeedback({
      type: "clear",
      text: `Bar ${roundRef.current} cleared! Next bar at ${nextBpm} BPM.`,
    });
    addTimer(() => {
      if (phaseRef.current !== "roundclear") return;
      startRoundRef.current?.(roundRef.current + 1, nextBpm);
    }, 1000);
  }, [
    addTimer,
    clearTimers,
    setPhaseBoth,
    stopScheduledSources,
  ]);
  finishRoundRef.current = finishRound;

  const evaluateTap = useCallback(
    (laneIndex, event) => {
      if (phaseRef.current !== "playing") return;
      const ctx = ensureAudio();
      if (!ctx) return;
      const now = eventAudioTime(ctx, event);
      const notes = notesRef.current;
      let candidate = null;
      let bestDelta = Infinity;
      for (const note of notes) {
        if (note.status !== "pending") continue;
        if (laneIndex !== null && note.lane !== laneIndex) continue;
        const delta = now - note.time;
        if (delta < -GOOD_WINDOW || delta > GOOD_WINDOW) continue;
        const absDelta = Math.abs(delta);
        if (absDelta < bestDelta) {
          bestDelta = absDelta;
          candidate = note;
        }
      }
      if (laneIndex !== null) {
        playLaneSound(laneIndex);
      }
      if (!candidate) {
        if (laneIndex !== null) triggerPadFlash(laneIndex, "stray");
        return;
      }
      const judgeLane = candidate.lane;
      if (laneIndex === null) {
        playLaneSound(judgeLane);
      }
      candidate.status = "hit";
      const isPerfect = bestDelta <= PERFECT_WINDOW;
      const type = isPerfect ? "perfect" : "good";
      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      const base = isPerfect ? 100 : 55;
      const bonus = Math.min(nextCombo - 1, 10) * 10;
      const points = base + bonus;
      scoreRef.current += points;
      if (scoreRef.current > bestRef.current) {
        bestRef.current = scoreRef.current;
        setBestScore(scoreRef.current);
      }
      const nextStats = {
        ...statsRef.current,
        [type]: statsRef.current[type] + 1,
      };
      statsRef.current = nextStats;
      setScore(scoreRef.current);
      setCombo(nextCombo);
      setAccuracy(computeAccuracy(nextStats));
      setNoteStates((previous) => ({ ...previous, [candidate.id]: type }));
      setJudgement({
        type,
        text: isPerfect ? "Perfect" : "Good",
        id: ++judgeIdRef.current,
      });
      setFeedback({
        type,
        text: `${isPerfect ? "Perfect" : "Good"} · +${points}${
          nextCombo > 1 ? ` · ${nextCombo}× combo` : ""
        }`,
      });
      triggerPadFlash(judgeLane, type);
    },
    [ensureAudio, triggerPadFlash, playLaneSound],
  );
  evaluateTapRef.current = evaluateTap;

  const startGame = useCallback(() => {
    const ctx = ensureAudio();
    if (!ctx) return;
    ctx.resume?.().catch(() => {});
    clearTimers();
    stopScheduledSources();
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    scoreRef.current = 0;
    comboRef.current = 0;
    statsRef.current = { perfect: 0, good: 0, miss: 0 };
    missesRef.current = 0;
    endingRef.current = false;
    setScore(0);
    setCombo(0);
    setAccuracy(0);
    setMisses(0);
    setWon(false);
    setJudgement(null);
    setCountBeat(0);
    setFeedback(null);
    startRoundRef.current?.(1, startBpmRef.current);
  }, [clearTimers, ensureAudio, stopScheduledSources]);

  const stopSession = useCallback(() => {
    finishGameRef.current?.(false);
    setWon(false);
    setFeedback({
      type: "info",
      text: "Session ended. Press play for another run.",
    });
  }, []);

  const handleStartBpmChange = (value) => {
    if (phaseRef.current !== "idle" && phaseRef.current !== "over") return;
    const next = clampTempo(value);
    startBpmRef.current = next;
    bpmRef.current = next;
    setStartBpm(next);
    setBpm(next);
  };

  useEffect(() => {
    onUpdateWidgetProps?.({ startBpm, bestScore });
  }, [startBpm, bestScore, onUpdateWidgetProps]);

  useEffect(() => {
    mountedRef.current = true;
    const activeSources = activeSourcesRef.current;
    return () => {
      mountedRef.current = false;
      clearTimers();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      activeSources.forEach((source) => {
        try {
          source.stop(0);
        } catch {
          // ignore
        }
      });
      activeSources.clear();
      const master = masterRef.current;
      masterRef.current = null;
      if (master) {
        try {
          master.disconnect();
        } catch {
          // ignore
        }
      }
      phaseRef.current = "idle";
    };
  }, [clearTimers]);

  const hotkeysEnabled = hotkeyOwner !== false && phase === "playing";
  useHotkey([" "], (event) => evaluateTapRef.current?.(null, event), {
    enabled: hotkeysEnabled,
  });
  useHotkey("d", (event) => evaluateTapRef.current?.(0, event), {
    enabled: hotkeysEnabled,
  });
  useHotkey("f", (event) => evaluateTapRef.current?.(1, event), {
    enabled: hotkeysEnabled,
  });
  useHotkey("j", (event) => evaluateTapRef.current?.(2, event), {
    enabled: hotkeysEnabled,
  });
  useHotkey("k", (event) => evaluateTapRef.current?.(3, event), {
    enabled: hotkeysEnabled,
  });

  const litIds = useMemo(
    () => new Set(litKey ? litKey.split(",") : []),
    [litKey],
  );

  const playing = phase === "countin" || phase === "playing";
  const gameActive =
    phase === "countin" || phase === "playing" || phase === "roundclear";
  useWidgetActivity({ running: gameActive, sound: gameActive });
  const chartPlaying = phase === "playing";
  const idle = phase === "idle";
  const over = phase === "over";
  const bpmOptions = TEMPO_OPTIONS;
  const tempoLocked = !(idle || over);
  const nextBpm = Math.min(MAX_TEMPO, bpm + TEMPO_STEP);

  let title = "";
  let subtitle = "";
  if (idle) {
    title = "Keep the beat";
    subtitle =
      "A four-beat count-in leads into a bar of drum hits. Tap the lit pad — or press Space for the next hit.";
  } else if (phase === "countin") {
    title = `Count-in ${countBeat || 1}/4`;
    subtitle = `Round ${round} of ${TOTAL_ROUNDS} at ${bpm} BPM. Listen for the bar line.`;
  } else if (chartPlaying) {
    title = `Round ${round} / ${TOTAL_ROUNDS}`;
    subtitle =
      "Tap the lit pad as the playhead crosses it, or press Space to catch the next note.";
  } else if (phase === "roundclear") {
    title = "Clean bar!";
    subtitle = `Tempo ramps up to ${nextBpm} BPM for the next bar.`;
  } else {
    title = `${score}`;
    subtitle = won
      ? `All ${TOTAL_ROUNDS} bars cleared! Best ${bestScore}.`
      : `Best ${bestScore}. Press play to climb back on the kit.`;
  }

  const heroTone = over
    ? "over"
    : phase === "roundclear"
      ? "clear"
      : feedback?.type === "perfect"
        ? "perfect"
        : feedback?.type === "good"
          ? "good"
          : feedback?.type === "miss"
            ? "miss"
            : "";

  return (
    <div className="w-body bk-wrap">
      <div className={`bk-hero ${heroTone}`}>
        <div className="bk-hero-top">
          <span className="bk-kicker">
            <Drum size={12} strokeWidth={2.6} />
            Beatkeeper
          </span>
          <span className="bk-hero-top-right">
            <span className="bk-hearts" aria-label={`${misses} misses`}>
              {Array.from({ length: MAX_MISSES }, (_, index) => (
                <Heart
                  key={index}
                  size={12}
                  strokeWidth={2.6}
                  className={index < MAX_MISSES - misses ? "filled" : "empty"}
                />
              ))}
            </span>
            <span className="bk-bpm">{bpm} BPM</span>
          </span>
        </div>
        <div className="bk-title">{title}</div>
        <div className="bk-hero-sub">{subtitle}</div>
      </div>

      <div className="bk-chart-block">
        <div className="bk-chart" aria-label="Rhythm pattern">
          <div className="bk-chart-cols" aria-hidden="true">
            {Array.from({ length: STEPS_PER_BAR }, (_, index) => (
              <span key={index} className={index % 2 === 0 ? "beat" : ""} />
            ))}
          </div>
          <div className="bk-chart-lanes" aria-hidden="true">
            {LANES.map((lane) => (
              <span key={lane.id} />
            ))}
          </div>
          {noteMarkers.map((note) => {
            const state = noteStates[note.id];
            const lane = LANES[note.lane];
            return (
              <span
                key={note.id}
                className={[
                  "bk-note",
                  state || "pending",
                  litIds.has(note.id) ? "lit" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  left: `${((note.step + 0.5) / STEPS_PER_BAR) * 100}%`,
                  top: `${((note.lane + 0.5) / LANES.length) * 100}%`,
                  "--lane": lane.color,
                }}
              />
            );
          })}
          <div className="bk-playhead" ref={playheadRef} aria-hidden="true" />
          {judgement ? (
            <div
              key={judgement.id}
              className={`bk-judge ${judgement.type}`}
              aria-hidden="true"
            >
              {judgement.text}
            </div>
          ) : null}
        </div>
        <div className="bk-beats" aria-hidden="true">
          {Array.from({ length: STEPS_PER_BAR }, (_, index) => (
            <span key={index} className={index % 2 === 0 ? "beat" : "off"}>
              {index % 2 === 0 ? index / 2 + 1 : "&"}
            </span>
          ))}
        </div>
      </div>

      <div
        className={`bk-status ${feedback?.type || ""}`}
        role="status"
        aria-live="polite"
      >
        {feedback?.type === "perfect" || feedback?.type === "good" ? (
          <Drum size={13} />
        ) : null}
        {feedback?.type === "miss" ? <RotateCcw size={13} /> : null}
        <span>
          {feedback?.text ||
            (chartPlaying
              ? "Hit the lit pads on the beat!"
              : "Pick a starting tempo and press play.")}
        </span>
      </div>

      <div className="bk-stats">
        <div>
          <span>Score</span>
          <strong>{score}</strong>
        </div>
        <div>
          <span>Combo</span>
          <strong className={combo >= 2 ? "hot" : ""}>
            {combo > 0 ? `${combo}×` : "—"}
          </strong>
        </div>
        <div>
          <span>Accuracy</span>
          <strong>{accuracy}%</strong>
        </div>
        <div>
          <span>Best</span>
          <strong className="best">
            <Trophy size={11} />
            {bestScore}
          </strong>
        </div>
      </div>

      <div className="mpl-field bk-tempo-field">
        <span className="mpl-label">Starting tempo</span>
        <Select
          value={startBpm}
          onChange={handleStartBpmChange}
          options={bpmOptions}
          ariaLabel="Beatkeeper starting tempo"
          size="sm"
          disabled={tempoLocked}
          minWidth={150}
        />
      </div>

      <Button
        variant={playing ? "soft" : "primary"}
        full
        onClick={playing ? stopSession : startGame}
      >
        {playing ? (
          <>
            <Square size={14} />
            End session
          </>
        ) : over ? (
          <>
            <RotateCcw size={15} />
            Play again
          </>
        ) : (
          <>
            <Play size={15} />
            Start beat game
          </>
        )}
      </Button>

      <button
        type="button"
        className="bk-space-hit"
        disabled={!chartPlaying}
        onPointerDown={(event) => {
          event.preventDefault();
          evaluateTapRef.current?.(null, event.nativeEvent ?? event);
        }}
        aria-label="Hit the next note (Space)"
      >
        <span>Space</span>
        Hit next note
      </button>

      <div className="bk-pads" role="group" aria-label="Beatkeeper drum pads">
        {LANES.map((lane, index) => {
          const flash =
            flashPad && flashPad.lane === index ? flashPad.type : "";
          return (
            <button
              key={lane.id}
              type="button"
              className={[
                "bk-pad",
                cueLanes[index] && chartPlaying ? "cue" : "",
                flash,
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={!chartPlaying}
              onPointerDown={(event) => {
                event.preventDefault();
                evaluateTapRef.current?.(index, event.nativeEvent ?? event);
              }}
              style={{ "--lane": lane.color }}
              aria-label={`${lane.label} pad (${lane.key})`}
            >
              <span className="bk-pad-key">{lane.key}</span>
              <span className="bk-pad-name">{lane.label}</span>
            </button>
          );
        })}
      </div>

      <p className="w-help" style={{ margin: 0 }}>
        Timing is judged against the audio clock: Perfect ±70 ms, Good ±145 ms.
        Clear all six bars with three misses to spare; tempo climbs +5 BPM per
        bar up to 140.
      </p>
    </div>
  );
}
