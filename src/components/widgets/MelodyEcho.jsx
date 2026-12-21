import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Heart,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Square,
  Trophy,
  Volume2,
} from "lucide-react";
import { Button } from "../ui/Button";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { playMidiNote } from "../../lib/audio";
import { micDeviceOptions, useLivePitch } from "../../hooks/useLivePitch";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const PAD_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];
const PADS = PAD_NAMES.map((label, pc) => ({ label, midi: 60 + pc, pc }));
const INPUT_OPTIONS = [
  { value: "tap", label: "Tap pads" },
  { value: "mic", label: "Mic" },
];
const START_LENGTH = 3;
const MAX_LENGTH = 7;
const START_LIVES = 3;
const MIC_MATCH_FRAMES = 2;
const MIC_WRONG_GRACE_MS = 560;

function randomPadIndex(previousPadIndex) {
  let index = Math.floor(Math.random() * PADS.length);
  let guard = 0;
  while (previousPadIndex !== null && index === previousPadIndex && guard < 12) {
    index = Math.floor(Math.random() * PADS.length);
    guard += 1;
  }
  return index;
}

function makeSequence(length) {
  const sequence = [];
  let previous = null;
  for (let i = 0; i < length; i += 1) {
    previous = randomPadIndex(previous);
    sequence.push(previous);
  }
  return sequence;
}

export default function MelodyEcho({
  inputMode: inputModeProp,
  bestScore: bestScoreProp,
  onUpdateWidgetProps,
}) {
  const [inputMode, setInputMode] = useState(() =>
    inputModeProp === "mic" ? "mic" : "tap",
  );
  const [bestScore, setBestScore] = useState(() =>
    Math.max(0, Math.round(Number(bestScoreProp) || 0)),
  );
  const [phase, setPhase] = useState("idle");
  const [round, setRound] = useState(1);
  const [sequence, setSequence] = useState([]);
  const [inputIndex, setInputIndex] = useState(0);
  const [activePad, setActivePad] = useState(null);
  const [flashPad, setFlashPad] = useState(null);
  const [lives, setLives] = useState(START_LIVES);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [won, setWon] = useState(false);
  const [livePitch, setLivePitch] = useState(null);

  const mountedRef = useRef(true);
  const phaseRef = useRef("idle");
  const inputModeRef = useRef(inputMode);
  inputModeRef.current = inputMode;
  const sequenceRef = useRef([]);
  const inputIndexRef = useRef(0);
  const roundRef = useRef(1);
  const livesRef = useRef(START_LIVES);
  const scoreRef = useRef(0);
  const bestRef = useRef(bestScore);
  bestRef.current = bestScore;
  const timersRef = useRef([]);
  const matchFramesRef = useRef(0);
  const wrongPcRef = useRef(null);
  const wrongSinceRef = useRef(0);
  const wrongPenalizedRef = useRef(false);
  const finishGameRef = useRef(null);
  const registerStrikeRef = useRef(null);
  const advanceInputRef = useRef(null);
  const completeRoundRef = useRef(null);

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

  const resetMicTracking = useCallback(() => {
    matchFramesRef.current = 0;
    wrongPcRef.current = null;
    wrongSinceRef.current = 0;
    wrongPenalizedRef.current = false;
  }, []);

  const handleLiveFrame = useCallback(
    (frame) => {
      if (!mountedRef.current) return;
      if (!frame) {
        setLivePitch(null);
        matchFramesRef.current = 0;
        wrongPcRef.current = null;
        wrongSinceRef.current = 0;
        return;
      }
      const { info, freq, now } = frame;
      setLivePitch((previous) => {
        if (
          previous &&
          previous.displayNote === info.displayNote &&
          previous.octave === info.octave &&
          Math.abs(previous.freq - info.freq) < 0.4
        ) {
          return previous;
        }
        return { ...info, freq: Number(freq.toFixed(1)) };
      });
      if (
        phaseRef.current !== "input" ||
        inputModeRef.current !== "mic" ||
        wrongPenalizedRef.current
      ) {
        return;
      }
      const expectedIndex = sequenceRef.current[inputIndexRef.current];
      const expectedPad = PADS[expectedIndex];
      if (!expectedPad) return;
      if (info.pc === expectedPad.pc) {
        matchFramesRef.current += 1;
        wrongPcRef.current = null;
        wrongSinceRef.current = 0;
        if (matchFramesRef.current >= MIC_MATCH_FRAMES) {
          matchFramesRef.current = 0;
          advanceInputRef.current?.(expectedIndex, "mic");
        }
        return;
      }
      matchFramesRef.current = 0;
      if (wrongPcRef.current !== info.pc) {
        wrongPcRef.current = info.pc;
        wrongSinceRef.current = now;
        return;
      }
      if (now - wrongSinceRef.current >= MIC_WRONG_GRACE_MS) {
        wrongPenalizedRef.current = true;
        registerStrikeRef.current?.(
          `Heard ${info.displayNote}, needed ${expectedPad.label}.`,
        );
      }
    },
    [],
  );

  const {
    devices,
    selectedDeviceId,
    liveOn,
    liveBusy,
    liveError,
    start: startMic,
    stop: stopMic,
    restartWithDevice,
  } = useLivePitch(handleLiveFrame);

  useEffect(() => {
    onUpdateWidgetProps?.({ inputMode, bestScore });
  }, [inputMode, bestScore, onUpdateWidgetProps]);

  const playSuccessPhrase = useCallback(() => {
    const start = 0.02;
    [72, 76, 79].forEach((midi, index) => {
      const id = addTimer(
        () => playMidiNote(midi, "piano", { duration: 0.4 }),
        (start + index * 0.07) * 1000,
      );
      return id;
    });
  }, [addTimer]);

  const playStrikeSound = useCallback(() => {
    playMidiNote(43, "bass", { duration: 0.28 });
  }, []);

  const playFinishSound = useCallback(
    (isWin) => {
      const notes = isWin ? [72, 76, 79, 84] : [67, 64, 60];
      notes.forEach((midi, index) => {
        addTimer(
          () => playMidiNote(midi, "piano", { duration: 0.55 }),
          index * 110,
        );
      });
    },
    [addTimer],
  );

  const finishGame = useCallback(
    (isWin) => {
      clearTimers();
      setPhaseBoth("over");
      setActivePad(null);
      setFlashPad(null);
      setWon(Boolean(isWin));
      stopMic();
      setLivePitch(null);
      const finalScore = scoreRef.current;
      if (finalScore > bestRef.current) {
        bestRef.current = finalScore;
        setBestScore(finalScore);
      }
      setFeedback(
        isWin
          ? { type: "correct", text: "Whole run echoed!" }
          : { type: "wrong", text: "Out of lives." },
      );
      playFinishSound(isWin);
    },
    [clearTimers, playFinishSound, setPhaseBoth, stopMic],
  );
  finishGameRef.current = finishGame;

  const playSequence = useCallback(
    (seq) => {
      clearTimers();
      resetMicTracking();
      setPhaseBoth("listen");
      setActivePad(null);
      setFlashPad(null);
      setFeedback(null);
      setInputIndex(0);
      inputIndexRef.current = 0;
      const stepMs = Math.max(230, 430 - (seq.length - START_LENGTH) * 28);
      const leadMs = 480;
      seq.forEach((padIndex, index) => {
        addTimer(() => {
          setActivePad(padIndex);
          playMidiNote(PADS[padIndex].midi, "piano", { duration: 0.46 });
          addTimer(() => {
            setActivePad((current) => (current === padIndex ? null : current));
          }, Math.max(140, stepMs - 70));
        }, leadMs + index * stepMs);
      });
      addTimer(() => {
        setActivePad(null);
        setPhaseBoth("input");
        setInputIndex(0);
        inputIndexRef.current = 0;
        resetMicTracking();
        setFeedback({ type: "info", text: "Your turn — echo the phrase." });
      }, leadMs + seq.length * stepMs + 220);
    },
    [addTimer, clearTimers, resetMicTracking, setPhaseBoth],
  );

  const startRoundSequence = useCallback(
    (nextSequence) => {
      sequenceRef.current = nextSequence;
      setSequence(nextSequence);
      setRound(nextSequence.length - START_LENGTH + 1);
      roundRef.current = nextSequence.length - START_LENGTH + 1;
      playSequence(nextSequence);
    },
    [playSequence],
  );

  const completeRound = useCallback(() => {
    clearTimers();
    setPhaseBoth("feedback");
    setActivePad(null);
    resetMicTracking();
    const length = sequenceRef.current.length;
    const currentRound = roundRef.current;
    const points = length * 10 + currentRound * 5;
    scoreRef.current += points;
    setScore(scoreRef.current);
    if (scoreRef.current > bestRef.current) {
      bestRef.current = scoreRef.current;
      setBestScore(scoreRef.current);
    }
    setFeedback({
      type: "correct",
      text: `Phrase echoed! +${points} points.`,
    });
    playSuccessPhrase();
    addTimer(() => {
      if (!mountedRef.current || phaseRef.current !== "feedback") return;
      if (length >= MAX_LENGTH) {
        finishGameRef.current?.(true);
        return;
      }
      const nextSequence = [
        ...sequenceRef.current,
        randomPadIndex(sequenceRef.current[sequenceRef.current.length - 1]),
      ];
      startRoundSequence(nextSequence);
    }, 850);
  }, [
    addTimer,
    clearTimers,
    playSuccessPhrase,
    resetMicTracking,
    setPhaseBoth,
    startRoundSequence,
  ]);
  completeRoundRef.current = completeRound;

  const advanceInput = useCallback(
    (padIndex, source) => {
      if (phaseRef.current !== "input") return;
      const nextIndex = inputIndexRef.current + 1;
      inputIndexRef.current = nextIndex;
      setInputIndex(nextIndex);
      resetMicTracking();
      const pad = PADS[padIndex];
      setFlashPad({ index: padIndex, type: "correct" });
      addTimer(() => {
        setFlashPad((current) =>
          current && current.index === padIndex ? null : current,
        );
      }, 220);
      if (source === "tap") {
        playMidiNote(pad.midi, "piano", { duration: 0.34 });
      }
      if (nextIndex >= sequenceRef.current.length) {
        completeRoundRef.current?.();
      }
    },
    [addTimer, resetMicTracking],
  );
  advanceInputRef.current = advanceInput;

  const registerStrike = useCallback(
    (reason) => {
      if (phaseRef.current === "over" || phaseRef.current === "idle") return;
      clearTimers();
      resetMicTracking();
      const nextLives = livesRef.current - 1;
      livesRef.current = nextLives;
      setLives(nextLives);
      playStrikeSound();
      if (nextLives <= 0) {
        setFeedback({ type: "wrong", text: reason });
        finishGameRef.current?.(false);
        return;
      }
      setPhaseBoth("feedback");
      setActivePad(null);
      setFlashPad(null);
      setFeedback({ type: "wrong", text: `${reason} Replaying the phrase…` });
      addTimer(() => {
        if (!mountedRef.current || phaseRef.current !== "feedback") return;
        // Replay the same phrase after a short pause.
        playSequence(sequenceRef.current);
      }, 1050);
    },
    [addTimer, clearTimers, playSequence, playStrikeSound, resetMicTracking, setPhaseBoth],
  );
  registerStrikeRef.current = registerStrike;

  const startGame = useCallback(() => {
    clearTimers();
    resetMicTracking();
    scoreRef.current = 0;
    setScore(0);
    livesRef.current = START_LIVES;
    setLives(START_LIVES);
    setWon(false);
    setFeedback(null);
    setLivePitch(null);
    const seq = makeSequence(START_LENGTH);
    if (inputModeRef.current === "mic") {
      startMic();
    } else {
      stopMic();
    }
    startRoundSequence(seq);
  }, [clearTimers, resetMicTracking, startMic, startRoundSequence, stopMic]);

  const endGame = useCallback(() => {
    clearTimers();
    setPhaseBoth("over");
    setActivePad(null);
    setFlashPad(null);
    setWon(false);
    setFeedback({ type: "info", text: "Session ended. Press play for another run." });
    stopMic();
    setLivePitch(null);
    if (scoreRef.current > bestRef.current) {
      bestRef.current = scoreRef.current;
      setBestScore(scoreRef.current);
    }
  }, [clearTimers, setPhaseBoth, stopMic]);

  const handlePadClick = (padIndex) => {
    if (phaseRef.current !== "input") return;
    const expectedIndex = sequenceRef.current[inputIndexRef.current];
    if (padIndex === expectedIndex) {
      advanceInput(padIndex, "tap");
      return;
    }
    setFlashPad({ index: padIndex, type: "wrong" });
    addTimer(() => {
      setFlashPad((current) =>
        current && current.index === padIndex ? null : current,
      );
    }, 260);
    registerStrike(
      `Needed ${PADS[expectedIndex].label}, tapped ${PADS[padIndex].label}.`,
    );
  };

  const handleModeChange = (nextMode) => {
    const mode = nextMode === "mic" ? "mic" : "tap";
    setInputMode(mode);
    inputModeRef.current = mode;
    if (mode === "mic") {
      if (phaseRef.current === "listen" || phaseRef.current === "input") {
        startMic();
      }
    } else {
      stopMic();
      setLivePitch(null);
    }
  };

  const handleDeviceChange = (deviceId) => {
    restartWithDevice(deviceId);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      phaseRef.current = "idle";
      stopMic();
    };
  }, [clearTimers, stopMic]);

  const playing = phase === "listen" || phase === "input" || phase === "feedback";
  useWidgetActivity({
    running: playing,
    sound:
      phase === "listen" ||
      phase === "feedback" ||
      (inputMode === "mic" && liveOn),
  });
  const inputTurn = phase === "input";
  const isIdle = phase === "idle";
  const isOver = phase === "over";
  const micOptions = micDeviceOptions(devices);
  const progressDots = sequence.map((_, index) => index < inputIndex);

  let statusText = "";
  if (feedback) {
    statusText = feedback.text;
  } else if (phase === "listen") {
    statusText = "Listen closely…";
  } else if (phase === "input") {
    statusText =
      inputMode === "mic"
        ? "Play the next note into the mic — or tap the pad."
        : "Tap the pads in the same order.";
  } else if (isIdle) {
    statusText = "Watch and hear a phrase, then echo it back.";
  } else if (isOver) {
    statusText = won
      ? `Run complete! You scored ${score} points.`
      : `Round over — you scored ${score}. Best ${bestScore}.`;
  }

  return (
    <div className="w-body me-wrap">
      <div
        className={`me-hero ${isOver ? "over" : ""} ${
          feedback?.type === "correct"
            ? "correct"
            : feedback?.type === "wrong"
              ? "wrong"
              : ""
        }`}
      >
        <div className="me-hero-top">
          <span className="me-kicker">
            <Volume2 size={12} strokeWidth={2.6} />
            {isIdle ? "Melody Echo" : isOver ? (won ? "Run complete" : "Game over") : `Round ${round}`}
          </span>
          <span className="me-lives" aria-label={`${lives} lives left`}>
            {Array.from({ length: START_LIVES }, (_, index) => (
              <Heart
                key={index}
                size={12}
                strokeWidth={2.6}
                className={index < lives ? "filled" : "empty"}
              />
            ))}
          </span>
        </div>

        <div className="me-stage">
          {isIdle ? (
            <>
              <div className="me-title">Echo the phrase</div>
              <div className="me-hero-sub">
                A short melody plays on the pads. Repeat it by tapping — or play
                it live into the mic. Each round adds another note.
              </div>
            </>
          ) : isOver ? (
            <>
              <div className="me-title">{score}</div>
              <div className="me-hero-sub">
                {won
                  ? `You echoed all ${MAX_LENGTH} notes! Best ${bestScore}.`
                  : `Best ${bestScore}. Press play to start a new run.`}
              </div>
            </>
          ) : (
            <>
              <div className="me-title">
                {phase === "listen" ? "Listen…" : phase === "feedback" ? "Nice!" : "Your turn"}
              </div>
              <div className="me-progress" aria-label="Phrase progress">
                {progressDots.map((done, index) => (
                  <span key={index} className={done ? "done" : ""} />
                ))}
              </div>
              <div className="me-hero-sub">
                {sequence.length} notes · {inputMode === "mic" ? "mic or pads" : "tap the pads"}
              </div>
            </>
          )}
        </div>
      </div>

      <div
        className={`me-status ${feedback?.type || ""}`}
        role="status"
        aria-live="polite"
      >
        {feedback?.type === "correct" ? <Volume2 size={13} /> : null}
        {feedback?.type === "wrong" ? <RotateCcw size={13} /> : null}
        {inputMode === "mic" && liveOn && !feedback ? <Mic size={13} /> : null}
        <span>{statusText}</span>
      </div>

      <div className="me-stats">
        <div>
          <span>Score</span>
          <strong>{score}</strong>
        </div>
        <div>
          <span>Round</span>
          <strong>{isIdle ? "—" : round}</strong>
        </div>
        <div>
          <span>Best</span>
          <strong className="best">
            <Trophy size={11} />
            {bestScore}
          </strong>
        </div>
      </div>

      <div className="me-controls">
        <Segmented
          options={INPUT_OPTIONS}
          value={inputMode}
          onChange={handleModeChange}
          ariaLabel="Melody Echo input mode"
          size="sm"
        />
      </div>

      {inputMode === "mic" ? (
        <div className="me-mic-row">
          <div className="mpl-field" style={{ flex: 1, minWidth: 0 }}>
            <span className="mpl-label">Microphone input</span>
            <Select
              value={selectedDeviceId || ""}
              onChange={handleDeviceChange}
              options={micOptions}
              ariaLabel="Melody Echo microphone"
              size="sm"
              disabled={devices.length === 0}
              minWidth={190}
            />
          </div>
          <span className={`me-mic-state ${liveOn ? "on" : ""}`}>
            {liveOn ? <Mic size={13} /> : <MicOff size={13} />}
            {liveOn ? "Listening" : liveBusy ? "Starting" : "Off"}
          </span>
        </div>
      ) : null}

      {inputMode === "mic" && liveOn ? (
        <div className="me-pitch-pill" aria-live="off">
          {livePitch
            ? `${livePitch.displayNote}${livePitch.octave} · ${livePitch.freq} Hz`
            : "Listening…"}
        </div>
      ) : null}

      {liveError ? <div className="mpl-error">{liveError}</div> : null}

      <Button
        variant={playing ? "soft" : "primary"}
        full
        onClick={playing ? endGame : startGame}
      >
        {playing ? (
          <>
            <Square size={14} />
            End session
          </>
        ) : isOver ? (
          <>
            <RotateCcw size={15} />
            Play again
          </>
        ) : (
          <>
            <Play size={15} />
            Start echo game
          </>
        )}
      </Button>

      <div className="me-pads" role="group" aria-label="Melody Echo note pads">
        {PADS.map((pad, index) => {
          const isActive = activePad === index;
          const flash = flashPad && flashPad.index === index ? flashPad.type : "";
          return (
            <button
              key={`${pad.label}-${index}`}
              type="button"
              className={[
                "me-pad",
                isActive ? "active" : "",
                flash,
                inputMode === "mic" ? "soft-pad" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={!inputTurn}
              onClick={() => handlePadClick(index)}
              aria-label={`Echo ${pad.label}`}
            >
              {pad.label}
            </button>
          );
        })}
      </div>

      <p className="w-help" style={{ margin: 0 }}>
        Wrong taps or a held wrong mic note cost a life; tap pads always work as a
        fallback. Each round adds one note up to seven and speeds up slightly.
      </p>
    </div>
  );
}
