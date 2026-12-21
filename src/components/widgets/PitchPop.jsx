import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Square,
  Trophy,
  Zap,
} from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import { getAudioContext, playMidiNote } from "../../lib/audio";
import { mtof } from "../../lib/music";
import {
  autoCorrelate,
  frequencyToNote,
  micErrorMessage,
  smoothFrequency,
} from "../../lib/pitch";
import {
  getUserMediaWithDevice,
  rememberActiveInputDevice,
  useAudioDevices,
} from "../../hooks/useAudioDevices";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const DISPLAY_NAMES = NOTE_NAMES.map((name) => name.replace("#", "♯"));
const NOTE_POOLS = {
  all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
};
const INPUT_OPTIONS = [
  { value: "mic", label: "Microphone" },
  { value: "tap", label: "Tap pads" },
];
const NOTE_SET_OPTIONS = [
  { value: "all", label: "All 12 notes" },
  { value: "major", label: "C major only" },
];
const GAME_DURATION_MS = 60000;
const LIVE_ANALYSIS_MS = 45;
const LIVE_ANALYSIS_GRACE_MS = 380;
const MATCH_TOLERANCE_RATIO = 0.012;
const MIN_TOLERANCE_HZ = 0.6;
const MATCH_FRAMES_REQUIRED = 2;

function pickTarget(noteSet, previousPc) {
  const pool = NOTE_POOLS[noteSet] || NOTE_POOLS.all;
  let pc = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1) {
    let guard = 0;
    while (pc === previousPc && guard < 8) {
      pc = pool[Math.floor(Math.random() * pool.length)];
      guard += 1;
    }
  }
  return {
    pc,
    midi: 60 + pc,
    name: DISPLAY_NAMES[pc],
    id: `${Date.now()}-${Math.random()}`,
  };
}

function nearestMidiWithPc(midi, targetPc) {
  const pc = ((midi % 12) + 12) % 12;
  if (pc === targetPc) return midi;
  for (let delta = 1; delta <= 6; delta += 1) {
    if ((((midi - delta) % 12) + 12) % 12 === targetPc) return midi - delta;
    if ((((midi + delta) % 12) + 12) % 12 === targetPc) return midi + delta;
  }
  return midi;
}

export default function PitchPop({
  inputMode: inputModeProp,
  noteSet: noteSetProp,
  bestScore: bestScoreProp,
  onUpdateWidgetProps,
}) {
  const [inputMode, setInputMode] = useState(() =>
    inputModeProp === "tap" ? "tap" : "mic",
  );
  const [noteSet, setNoteSet] = useState(() =>
    noteSetProp === "major" ? "major" : "all",
  );
  const [bestScore, setBestScore] = useState(() =>
    Math.max(0, Math.round(Number(bestScoreProp) || 0)),
  );
  const [playing, setPlaying] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [target, setTarget] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [timeLeftMs, setTimeLeftMs] = useState(GAME_DURATION_MS);
  const [micOn, setMicOn] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micError, setMicError] = useState("");
  const [livePitch, setLivePitch] = useState(null);
  useWidgetActivity({ running: playing, sound: playing || micOn });

  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const mountedRef = useRef(true);
  const playingRef = useRef(false);
  const inputModeRef = useRef(inputMode);
  inputModeRef.current = inputMode;
  const noteSetRef = useRef(noteSet);
  noteSetRef.current = noteSet;
  const targetRef = useRef(null);
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const bestRef = useRef(bestScore);
  bestRef.current = bestScore;
  const resolvingRef = useRef(false);
  const endAtRef = useRef(0);
  const roundStartBestRef = useRef(0);
  const gameTimerRef = useRef(null);
  const transitionTimerRef = useRef(null);
  const feedbackTimerRef = useRef(null);
  const restartTimerRef = useRef(null);

  const liveOnRef = useRef(false);
  const micBusyRef = useRef(false);
  const micSessionRef = useRef(0);
  const streamRef = useRef(null);
  const sourceRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(0);
  const frequencyHistoryRef = useRef([]);
  const lastAnalysisRef = useRef(0);
  const lastPitchAtRef = useRef(0);
  const livePitchRef = useRef(null);
  const matchFramesRef = useRef(0);
  const micPauseUntilRef = useRef(0);
  const resolveCorrectRef = useRef(null);

  useEffect(() => {
    onUpdateWidgetProps?.({ inputMode, noteSet, bestScore });
  }, [inputMode, noteSet, bestScore, onUpdateWidgetProps]);

  const playCorrectSound = useCallback((midi) => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.01;
    playMidiNote(midi, "piano", { when: start, duration: 0.34 });
    playMidiNote(midi + 12, "piano", { when: start + 0.06, duration: 0.36 });
  }, []);

  const playWrongSound = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    playMidiNote(40, "bass", { when: ctx.currentTime + 0.01, duration: 0.22 });
  }, []);

  const playEndSound = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.02;
    [72, 76, 79, 84].forEach((midi, index) => {
      playMidiNote(midi, "piano", {
        when: start + index * 0.09,
        duration: 0.55,
      });
    });
  }, []);

  const stopMic = useCallback(() => {
    micSessionRef.current += 1;
    liveOnRef.current = false;
    micBusyRef.current = false;
    setMicOn(false);
    setMicBusy(false);
    livePitchRef.current = null;
    setLivePitch(null);
    matchFramesRef.current = 0;
    frequencyHistoryRef.current = [];
    lastAnalysisRef.current = 0;
    lastPitchAtRef.current = 0;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const clearFeedbackTimer = useCallback(() => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  }, []);

  const showFeedback = useCallback(
    (nextFeedback, duration = 1000) => {
      clearFeedbackTimer();
      setFeedback({
        ...nextFeedback,
        id: `${Date.now()}-${Math.random()}`,
      });
      feedbackTimerRef.current = setTimeout(() => {
        feedbackTimerRef.current = null;
        setFeedback(null);
      }, duration);
    },
    [clearFeedbackTimer],
  );

  const resolveCorrect = useCallback(
    ({ source = "tap" } = {}) => {
      if (!playingRef.current || resolvingRef.current) return;
      const current = targetRef.current;
      if (!current) return;
      resolvingRef.current = true;
      matchFramesRef.current = 0;
      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      setCombo(nextCombo);
      const points = 10 + Math.min(nextCombo - 1, 9) * 2;
      scoreRef.current += points;
      setScore(scoreRef.current);
      if (scoreRef.current > bestRef.current) {
        bestRef.current = scoreRef.current;
        setBestScore(scoreRef.current);
      }
      showFeedback(
        {
          type: "correct",
          text: `${current.name} · +${points}${nextCombo > 1 ? ` · ${nextCombo}× combo` : ""}`,
        },
        1100,
      );
      playCorrectSound(current.midi);
      // Keep the mic from re-hearing the reward chime.
      micPauseUntilRef.current = performance.now() + (source === "mic" ? 540 : 220);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = setTimeout(() => {
        transitionTimerRef.current = null;
        if (!playingRef.current) return;
        const next = pickTarget(noteSetRef.current, targetRef.current?.pc);
        targetRef.current = next;
        setTarget(next);
        resolvingRef.current = false;
        matchFramesRef.current = 0;
        frequencyHistoryRef.current = [];
        micPauseUntilRef.current = Math.max(
          micPauseUntilRef.current,
          performance.now() + 60,
        );
      }, 480);
    },
    [playCorrectSound, showFeedback],
  );
  resolveCorrectRef.current = resolveCorrect;

  const resolveWrong = useCallback(
    (pc) => {
      if (!playingRef.current || resolvingRef.current) return;
      comboRef.current = 0;
      setCombo(0);
      showFeedback(
        {
          type: "wrong",
          text: `${DISPLAY_NAMES[pc]} is not ${targetRef.current?.name || "it"} — try again`,
        },
        900,
      );
      playWrongSound();
      micPauseUntilRef.current = performance.now() + 250;
    },
    [playWrongSound, showFeedback],
  );

  const startMic = async (deviceIdOverride) => {
    if (liveOnRef.current || micBusyRef.current) return;
    micBusyRef.current = true;
    setMicBusy(true);
    setMicError("");
    const session = ++micSessionRef.current;
    const deviceId = deviceIdOverride ?? selectedDeviceId;
    let stream = null;
    try {
      stream = await getUserMediaWithDevice(
        {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 44100,
        },
        deviceId,
      );
      if (!mountedRef.current || session !== micSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!playingRef.current || inputModeRef.current !== "mic") {
        stream.getTracks().forEach((track) => track.stop());
        micBusyRef.current = false;
        setMicBusy(false);
        return;
      }
      streamRef.current = stream;
      rememberActiveInputDevice(stream, deviceId);
      refreshDevices();
      const ctx = getAudioContext();
      if (!ctx) throw new Error("Web Audio is not available in this browser.");
      const source = ctx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);
      analyserRef.current = analyser;
      frequencyHistoryRef.current = [];
      lastAnalysisRef.current = 0;
      lastPitchAtRef.current = performance.now();
      matchFramesRef.current = 0;
      liveOnRef.current = true;
      micBusyRef.current = false;
      setMicOn(true);
      setMicBusy(false);
      livePitchRef.current = null;
      setLivePitch(null);

      const buf = new Float32Array(analyser.fftSize);
      const listen = () => {
        if (!liveOnRef.current) return;
        const now = performance.now();
        if (
          playingRef.current &&
          !resolvingRef.current &&
          now >= micPauseUntilRef.current &&
          now - lastAnalysisRef.current >= LIVE_ANALYSIS_MS
        ) {
          lastAnalysisRef.current = now;
          analyser.getFloatTimeDomainData(buf);
          const rawFreq = autoCorrelate(buf, ctx.sampleRate);
          const smoothed = rawFreq
            ? smoothFrequency(frequencyHistoryRef.current, rawFreq)
            : null;
          const info = smoothed ? frequencyToNote(smoothed) : null;
          if (info) {
            lastPitchAtRef.current = now;
            const previous = livePitchRef.current;
            if (
              !previous ||
              previous.displayNote !== info.displayNote ||
              previous.octave !== info.octave
            ) {
              livePitchRef.current = info;
              setLivePitch(info);
            }
            const currentTarget = targetRef.current;
            if (currentTarget) {
              const nearest = nearestMidiWithPc(info.midi, currentTarget.pc);
              const targetFreq = mtof(nearest);
              const toleranceHz = Math.max(
                MIN_TOLERANCE_HZ,
                targetFreq * MATCH_TOLERANCE_RATIO,
              );
              if (Math.abs(smoothed - targetFreq) <= toleranceHz) {
                matchFramesRef.current += 1;
                if (matchFramesRef.current >= MATCH_FRAMES_REQUIRED) {
                  matchFramesRef.current = 0;
                  resolveCorrectRef.current?.({ source: "mic" });
                }
              } else {
                matchFramesRef.current = 0;
              }
            }
          } else if (now - lastPitchAtRef.current > LIVE_ANALYSIS_GRACE_MS) {
            frequencyHistoryRef.current = [];
            if (livePitchRef.current) {
              livePitchRef.current = null;
              setLivePitch(null);
            }
            matchFramesRef.current = 0;
          }
        }
        rafRef.current = requestAnimationFrame(listen);
      };
      rafRef.current = requestAnimationFrame(listen);
    } catch (err) {
      console.error("Pitch Pop microphone error:", err);
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (session !== micSessionRef.current) return;
      streamRef.current = null;
      sourceRef.current = null;
      analyserRef.current = null;
      liveOnRef.current = false;
      micBusyRef.current = false;
      if (mountedRef.current) {
        setMicOn(false);
        setMicBusy(false);
        setMicError(micErrorMessage(err));
      }
    }
  };

  const handleInputModeChange = (nextMode) => {
    const mode = nextMode === "tap" ? "tap" : "mic";
    inputModeRef.current = mode;
    setInputMode(mode);
    setMicError("");
    if (mode === "mic") {
      if (playingRef.current) startMic();
    } else {
      stopMic();
    }
  };

  const handleNoteSetChange = (nextSet) => {
    const value = nextSet === "major" ? "major" : "all";
    noteSetRef.current = value;
    setNoteSet(value);
    if (playingRef.current) {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      resolvingRef.current = false;
      matchFramesRef.current = 0;
      frequencyHistoryRef.current = [];
      const next = pickTarget(value, targetRef.current?.pc);
      targetRef.current = next;
      setTarget(next);
    }
  };

  const handleDeviceChange = (nextDeviceId) => {
    setSelectedDeviceId(nextDeviceId);
    if (!playingRef.current || inputModeRef.current !== "mic") return;
    stopMic();
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      if (playingRef.current && inputModeRef.current === "mic") {
        startMic(nextDeviceId);
      }
    }, 60);
  };

  const finishGame = useCallback(() => {
    if (!playingRef.current) return;
    playingRef.current = false;
    resolvingRef.current = false;
    setPlaying(false);
    setGameOver(true);
    setTimeLeftMs(0);
    setFeedback(null);
    clearFeedbackTimer();
    if (gameTimerRef.current) {
      clearInterval(gameTimerRef.current);
      gameTimerRef.current = null;
    }
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    stopMic();
    playEndSound();
  }, [clearFeedbackTimer, playEndSound, stopMic]);
  const finishGameRef = useRef(finishGame);
  finishGameRef.current = finishGame;

  const startGame = () => {
    if (gameTimerRef.current) {
      clearInterval(gameTimerRef.current);
      gameTimerRef.current = null;
    }
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    clearFeedbackTimer();
    stopMic();
    setFeedback(null);
    setMicError("");
    setGameOver(false);
    roundStartBestRef.current = bestRef.current;
    scoreRef.current = 0;
    comboRef.current = 0;
    setScore(0);
    setCombo(0);
    const first = pickTarget(noteSetRef.current, null);
    targetRef.current = first;
    setTarget(first);
    setTimeLeftMs(GAME_DURATION_MS);
    const endAt = performance.now() + GAME_DURATION_MS;
    endAtRef.current = endAt;
    playingRef.current = true;
    resolvingRef.current = false;
    setPlaying(true);
    if (inputModeRef.current === "mic") {
      startMic();
    }
    gameTimerRef.current = setInterval(() => {
      const remaining = endAtRef.current - performance.now();
      if (remaining <= 0) {
        setTimeLeftMs(0);
        finishGameRef.current?.();
      } else {
        setTimeLeftMs(remaining);
      }
    }, 100);
  };

  const handlePadClick = (pc) => {
    if (!playingRef.current || resolvingRef.current) return;
    const current = targetRef.current;
    if (!current) return;
    if (pc === current.pc) {
      resolveCorrect({ source: "tap" });
    } else {
      resolveWrong(pc);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      playingRef.current = false;
      stopMic();
      clearFeedbackTimer();
      if (gameTimerRef.current) {
        clearInterval(gameTimerRef.current);
        gameTimerRef.current = null;
      }
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    };
  }, [clearFeedbackTimer, stopMic]);

  const secondsLeft = Math.max(0, Math.ceil(timeLeftMs / 1000));
  const timeRatio = Math.max(0, Math.min(1, timeLeftMs / GAME_DURATION_MS));
  const pool = NOTE_POOLS[noteSet] || NOTE_POOLS.all;
  const micOptions =
    devices.length > 0
      ? devices.map((device, index) => ({
          value: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }))
      : [{ value: "", label: "No microphones found" }];

  let statusText = "";
  if (feedback) {
    statusText = feedback.text;
  } else if (gameOver) {
    statusText = `Round over — you scored ${score}. Best ${bestScore}.`;
  } else if (!playing) {
    statusText =
      inputMode === "mic"
        ? "Use your instrument into the mic, or tap a note pad."
        : "Tap the pad that matches the note before time runs out.";
  } else if (micError) {
    statusText = micError;
  } else if (inputMode === "mic" && !micOn) {
    statusText = micBusy ? "Waking the microphone…" : "Tap pads while the mic starts.";
  } else if (micOn && livePitch) {
    statusText = `Hearing ${livePitch.displayNote}${livePitch.octave} · ${livePitch.freq.toFixed(1)} Hz`;
  } else if (micOn) {
    statusText = "Listening… play the note!";
  } else {
    statusText = "Tap the matching note pad.";
  }

  return (
    <div className="w-body pp-wrap">
      <div
        className={`pp-hero ${gameOver ? "over" : ""} ${
          feedback ? feedback.type : ""
        }`}
      >
        <div className="pp-hero-top">
          <span className="pp-kicker">
            <Zap size={12} strokeWidth={2.6} />
            {playing ? "Catch the note" : gameOver ? "Time's up" : "Pitch Pop"}
          </span>
          <span className={`pp-time ${playing && secondsLeft <= 10 ? "low" : ""}`}>
            {playing ? `${secondsLeft}s` : gameOver ? `${score} pts` : "60s"}
          </span>
        </div>

        {playing && target ? (
          <>
            <div
              className={`pp-target ${feedback ? feedback.type : ""}`}
              key={target.id}
            >
              {target.name}
            </div>
            <div className="pp-hero-sub">
              {micOn
                ? `Play ${target.name} on your instrument — or tap its pad.`
                : `Find and play ${target.name}. Combo boosts your score!`}
            </div>
          </>
        ) : gameOver ? (
          <>
            <div className="pp-target">{score}</div>
            <div className="pp-hero-sub">
              {score > 0 && score > roundStartBestRef.current
                ? "New best score! Press play again to beat it."
                : `Best score: ${bestScore}. Press play again to beat it.`}
            </div>
          </>
        ) : (
          <>
            <div className="pp-target pp-target-idle">Ready?</div>
            <div className="pp-hero-sub">
              A 60-second note-catching game. Play into the mic or tap the pads
              as notes pop up — chain hits for combo points.
            </div>
          </>
        )}

        <div
          className="pp-timer-track"
          role="progressbar"
          aria-label="Time remaining"
          aria-valuemin={0}
          aria-valuemax={60}
          aria-valuenow={secondsLeft}
        >
          <span
            className={playing && secondsLeft <= 10 ? "low" : ""}
            style={{ width: `${timeRatio * 100}%` }}
          />
        </div>
      </div>

      <div
        className={`pp-status ${feedback ? feedback.type : ""}`}
        role="status"
        aria-live="polite"
      >
        {feedback?.type === "correct" ? <Zap size={13} /> : null}
        {feedback?.type === "wrong" ? <RotateCcw size={13} /> : null}
        {micOn && !feedback ? <Mic size={13} /> : null}
        <span>{statusText}</span>
      </div>

      <div className="pp-stats">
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
          <span>Best</span>
          <strong className="best">
            <Trophy size={11} />
            {bestScore}
          </strong>
        </div>
      </div>

      <div className="pp-controls">
        <div className="mpl-field">
          <span className="mpl-label">Input</span>
          <Select
            value={inputMode}
            onChange={handleInputModeChange}
            options={INPUT_OPTIONS}
            ariaLabel="Pitch Pop input mode"
            size="sm"
            minWidth={150}
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Notes</span>
          <Select
            value={noteSet}
            onChange={handleNoteSetChange}
            options={NOTE_SET_OPTIONS}
            ariaLabel="Pitch Pop note set"
            size="sm"
            minWidth={150}
          />
        </div>
      </div>

      {inputMode === "mic" ? (
        <div className="pp-mic-row">
          <div className="mpl-field" style={{ flex: 1, minWidth: 0 }}>
            <span className="mpl-label">Microphone input</span>
            <Select
              value={selectedDeviceId || ""}
              onChange={handleDeviceChange}
              options={micOptions}
              ariaLabel="Pitch Pop microphone"
              size="sm"
              disabled={devices.length === 0}
              minWidth={190}
            />
          </div>
          <span className={`pp-mic-state ${micOn ? "on" : ""}`}>
            {micOn ? <Mic size={13} /> : <MicOff size={13} />}
            {micOn ? "Listening" : micBusy ? "Starting" : "Off"}
          </span>
        </div>
      ) : null}

      {micError ? <div className="mpl-error">{micError}</div> : null}

      <Button
        variant={playing ? "soft" : "primary"}
        full
        onClick={playing ? finishGame : startGame}
      >
        {playing ? (
          <>
            <Square size={14} />
            End game
          </>
        ) : gameOver ? (
          <>
            <RotateCcw size={15} />
            Play again
          </>
        ) : (
          <>
            <Play size={15} />
            Start 60-second game
          </>
        )}
      </Button>

      <div className="pp-pads" role="group" aria-label="Note pads">
        {pool.map((pc) => (
          <button
            key={pc}
            type="button"
            className={`pp-pad ${NOTE_NAMES[pc].includes("#") ? "sharp" : ""}`}
            disabled={!playing}
            onClick={() => handlePadClick(pc)}
            aria-label={`Play ${DISPLAY_NAMES[pc]}`}
          >
            {DISPLAY_NAMES[pc]}
          </button>
        ))}
      </div>

      <p className="w-help" style={{ margin: 0 }}>
        Mic mode listens while you play; tap pads still work as a fallback. Match
        the note within ±20 cents to catch it.
      </p>
    </div>
  );
}
