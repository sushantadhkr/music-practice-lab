import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Mic, MicOff, RotateCcw, X } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import Switch from "../ui/Switch";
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
const FRETS = 12; // open string through 12th fret
const STRINGS = [
  { label: "e", baseMidi: 64, name: "1st string (high E)", short: "High E" },
  { label: "B", baseMidi: 59, name: "2nd string (B)", short: "B" },
  { label: "G", baseMidi: 55, name: "3rd string (G)", short: "G" },
  { label: "D", baseMidi: 50, name: "4th string (D)", short: "D" },
  { label: "A", baseMidi: 45, name: "5th string (A)", short: "A" },
  { label: "E", baseMidi: 40, name: "6th string (low E)", short: "Low E" },
];
const STRING_OPTIONS = [
  { value: "any", label: "Any string" },
  ...STRINGS.map((string, index) => ({
    value: String(index),
    label: string.name,
  })),
];
const INLAY_FRETS = new Set([3, 5, 7, 9, 12]);

// Microphone matching stays within a tight Hz window around the target pitch:
// 1.2% of the note frequency (~20 cents), with a small floor for low notes.
const MATCH_TOLERANCE_RATIO = 0.012;
const MIN_TOLERANCE_HZ = 0.6;
const MATCH_FRAMES_REQUIRED = 2;
const LIVE_ANALYSIS_MS = 45;
const LIVE_ANALYSIS_GRACE_MS = 380;

function randomQuestion(stringMode) {
  const targetPc = Math.floor(Math.random() * 12);
  const stringIndex =
    stringMode === "any" ? null : Math.min(5, Math.max(0, Number(stringMode)));
  return { targetPc, stringIndex, id: Date.now() + Math.random() };
}

function normalizeStats(raw) {
  if (!raw || typeof raw !== "object") return { correct: 0, total: 0, bestStreak: 0 };
  const correct = Math.max(0, Math.round(Number(raw.correct) || 0));
  const total = Math.max(correct, Math.round(Number(raw.total) || 0));
  return {
    correct,
    total,
    bestStreak: Math.max(0, Math.round(Number(raw.bestStreak) || 0)),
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

export default function FretboardTrainer({
  stringMode: stringModeProp,
  showNames: showNamesProp,
  stats: statsProp,
  onUpdateWidgetProps,
}) {
  const [stringMode, setStringMode] = useState(() =>
    stringModeProp === "any" ||
    (Number.isInteger(Number(stringModeProp)) && Number(stringModeProp) >= 0 && Number(stringModeProp) <= 5)
      ? String(stringModeProp)
      : "any",
  );
  const [showNames, setShowNames] = useState(Boolean(showNamesProp));
  const [stats, setStats] = useState(() => normalizeStats(statsProp));
  const [question, setQuestion] = useState(() => randomQuestion("any"));
  const [selectedCell, setSelectedCell] = useState(null);
  const [streak, setStreak] = useState(0);
  const [liveOn, setLiveOn] = useState(false);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [livePitch, setLivePitch] = useState(null);
  const [liveMatched, setLiveMatched] = useState(false);
  useWidgetActivity({ running: liveOn, sound: liveOn });

  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const nextTimerRef = useRef(null);
  const questionRef = useRef(question);
  questionRef.current = question;
  const selectedCellRef = useRef(selectedCell);
  selectedCellRef.current = selectedCell;
  const stringModeRef = useRef(stringMode);
  stringModeRef.current = stringMode;
  const streakRef = useRef(streak);
  streakRef.current = streak;
  const liveOnRef = useRef(false);
  const livePitchRef = useRef(null);
  const liveMatchedRef = useRef(false);
  const micPauseUntilRef = useRef(0);
  const lastPitchAtRef = useRef(0);
  const restartTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const streamRef = useRef(null);
  const sourceRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(0);
  const frequencyHistoryRef = useRef([]);
  const lastAnalysisRef = useRef(0);
  const matchFramesRef = useRef(0);
  const submitAnswerRef = useRef(null);

  const clearNextTimer = useCallback(() => {
    if (nextTimerRef.current) {
      clearTimeout(nextTimerRef.current);
      nextTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onUpdateWidgetProps?.({ stringMode, showNames, stats });
  }, [stringMode, showNames, stats, onUpdateWidgetProps]);

  const setMatchedState = useCallback((value) => {
    if (liveMatchedRef.current === value) return;
    liveMatchedRef.current = value;
    setLiveMatched(value);
  }, []);

  const stopLive = useCallback(() => {
    liveOnRef.current = false;
    setLiveOn(false);
    setLiveBusy(false);
    livePitchRef.current = null;
    setLivePitch(null);
    liveMatchedRef.current = false;
    setLiveMatched(false);
    matchFramesRef.current = 0;
    frequencyHistoryRef.current = [];
    lastAnalysisRef.current = 0;
    lastPitchAtRef.current = 0;
    micPauseUntilRef.current = 0;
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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopLive();
      clearNextTimer();
    };
  }, [stopLive, clearNextTimer]);

  const playSuccessChime = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const start = ctx.currentTime + 0.01;
    [72, 76, 79].forEach((midi, index) => {
      playMidiNote(midi, "piano", {
        when: start + index * 0.045,
        duration: 0.42,
      });
    });
  }, []);

  const newQuestion = useCallback(
    (mode = stringModeRef.current) => {
      clearNextTimer();
      const next = randomQuestion(mode);
      setQuestion(next);
      questionRef.current = next;
      selectedCellRef.current = null;
      setSelectedCell(null);
      matchFramesRef.current = 0;
      frequencyHistoryRef.current = [];
      micPauseUntilRef.current = Math.max(
        micPauseUntilRef.current,
        performance.now() + 120,
      );
      setMatchedState(false);
    },
    [clearNextTimer, setMatchedState],
  );

  const submitAnswer = useCallback(
    (stringIndex, fret, { source = "click", midi: midiOverride, correct: forcedCorrect } = {}) => {
      if (selectedCellRef.current) return;
      clearNextTimer();
      const string = STRINGS[stringIndex];
      if (!string) return;
      const midi = Number.isFinite(midiOverride) ? midiOverride : string.baseMidi + fret;
      if (source === "click") {
        playMidiNote(midi, "guitar", { duration: 0.7 });
      }
      const cellPc = ((midi % 12) + 12) % 12;
      const { targetPc, stringIndex: requiredString } = questionRef.current;
      const correct =
        typeof forcedCorrect === "boolean"
          ? forcedCorrect
          : cellPc === targetPc &&
            (requiredString === null || requiredString === stringIndex);
      const cell = { stringIndex, fret, correct, midi, source };
      selectedCellRef.current = cell;
      setSelectedCell(cell);
      if (correct && source === "mic") playSuccessChime();
      // Do not let the mic re-hear our own reward chime or answer note.
      micPauseUntilRef.current = performance.now() + (correct ? 1250 : 280);
      const nextStreak = correct ? streakRef.current + 1 : 0;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setStats((prev) => ({
        correct: prev.correct + (correct ? 1 : 0),
        total: prev.total + 1,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
      }));
      nextTimerRef.current = setTimeout(() => {
        nextTimerRef.current = null;
        newQuestion(stringModeRef.current);
      }, correct ? 950 : 1700);
    },
    [clearNextTimer, newQuestion, playSuccessChime],
  );
  submitAnswerRef.current = submitAnswer;

  const handleModeChange = (value) => {
    setStringMode(value);
    stringModeRef.current = value;
    newQuestion(value);
  };

  const handleCellClick = (stringIndex, fret) => {
    if (selectedCellRef.current) return;
    submitAnswer(stringIndex, fret, { source: "click" });
  };

  const findCellForPitch = (targetPc, targetMidi) => {
    let best = null;
    const required = questionRef.current.stringIndex;
    STRINGS.forEach((string, stringIndex) => {
      if (required !== null && required !== stringIndex) return;
      for (let fret = 0; fret <= FRETS; fret += 1) {
        const midi = string.baseMidi + fret;
        const pc = ((midi % 12) + 12) % 12;
        if (pc !== targetPc) continue;
        const distance = Math.abs(midi - targetMidi);
        if (!best || distance < best.distance) {
          best = { stringIndex, fret, midi, distance };
        }
      }
    });
    return best;
  };

  const startLive = async (deviceIdOverride) => {
    if (liveOnRef.current || liveBusy) return;
    setLiveError("");
    setLiveBusy(true);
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
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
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
      lastPitchAtRef.current = 0;
      matchFramesRef.current = 0;
      liveOnRef.current = true;
      setLiveOn(true);
      setLiveBusy(false);
      setMatchedState(false);
      livePitchRef.current = null;
      setLivePitch(null);

      const buf = new Float32Array(analyser.fftSize);
      const listen = () => {
        if (!liveOnRef.current) return;
        const now = performance.now();
        if (now >= micPauseUntilRef.current && now - lastAnalysisRef.current >= LIVE_ANALYSIS_MS) {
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
              previous.octave !== info.octave ||
              Math.abs(previous.freq - info.freq) >= 0.35
            ) {
              livePitchRef.current = info;
              setLivePitch(info);
            }
            const { targetPc } = questionRef.current;
            const targetMidi = nearestMidiWithPc(info.midi, targetPc);
            const targetFreq = mtof(targetMidi);
            const toleranceHz = Math.max(
              MIN_TOLERANCE_HZ,
              targetFreq * MATCH_TOLERANCE_RATIO,
            );
            const withinTolerance =
              Math.abs(smoothed - targetFreq) <= toleranceHz;
            if (withinTolerance) {
              matchFramesRef.current += 1;
              setMatchedState(true);
              if (
                matchFramesRef.current >= MATCH_FRAMES_REQUIRED &&
                !selectedCellRef.current
              ) {
                const cell = findCellForPitch(targetPc, targetMidi);
                matchFramesRef.current = 0;
                if (cell) {
                  submitAnswerRef.current?.(cell.stringIndex, cell.fret, {
                    source: "mic",
                    midi: cell.midi,
                    correct: true,
                  });
                }
              }
            } else {
              matchFramesRef.current = 0;
              setMatchedState(false);
            }
          } else {
            if (now - lastPitchAtRef.current > LIVE_ANALYSIS_GRACE_MS) {
              frequencyHistoryRef.current = [];
              if (livePitchRef.current) {
                livePitchRef.current = null;
                setLivePitch(null);
              }
            }
            matchFramesRef.current = 0;
            setMatchedState(false);
          }
        }
        rafRef.current = requestAnimationFrame(listen);
      };
      rafRef.current = requestAnimationFrame(listen);
    } catch (err) {
      console.error("Fretboard trainer microphone error:", err);
      if (stream) stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      sourceRef.current = null;
      analyserRef.current = null;
      liveOnRef.current = false;
      if (mountedRef.current) {
        setLiveOn(false);
        setLiveBusy(false);
        setLiveError(micErrorMessage(err));
      }
    }
  };

  const handleDeviceChange = (nextDeviceId) => {
    setSelectedDeviceId(nextDeviceId);
    if (!liveOnRef.current) return;
    stopLive();
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      startLive(nextDeviceId);
    }, 80);
  };

  const resetStats = () => {
    streakRef.current = 0;
    setStats({ correct: 0, total: 0, bestStreak: 0 });
    setStreak(0);
  };

  const targetName = NOTE_NAMES[question.targetPc];
  const targetString =
    question.stringIndex === null ? null : STRINGS[question.stringIndex];
  const accuracy = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0;
  const answered = Boolean(selectedCell);
  const micOptions =
    devices.length > 0
      ? devices.map((device, index) => ({
          value: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }))
      : [{ value: "", label: "No microphones found" }];

  return (
    <div className="w-body">
      <div className="fb-hero">
        <div className="fb-hero-top">
          <span>Find the note</span>
          <span className="w-badge">{targetString ? targetString.short : "Any string"}</span>
        </div>
        <div className="fb-target">{targetName}</div>
        <div className="fb-hero-sub">
          {liveOn
            ? `Play ${targetName} on any string — the Live mic listens and checks the pitch.`
            : targetString
              ? `Click any fret on the ${targetString.short} string that plays ${targetName}.`
              : `Click any fret on any string that plays ${targetName}.`}
        </div>
        {answered ? (
          <div
            className={`fb-feedback ${selectedCell.correct ? "correct" : "wrong"}`}
            role="status"
          >
            {selectedCell.correct ? <Check size={15} /> : <X size={15} />}
            {selectedCell.correct
              ? selectedCell.source === "mic"
                ? `Heard it! ${NOTE_NAMES[selectedCell.midi % 12]} in tune.`
                : "Correct!"
              : `Not quite — ${NOTE_NAMES[(STRINGS[selectedCell.stringIndex].baseMidi + selectedCell.fret) % 12]} was there.`}
          </div>
        ) : null}
      </div>

      <div className="fb-controls-row">
        <div className="mpl-field" style={{ flex: 1, minWidth: 140 }}>
          <Select
            value={stringMode}
            onChange={handleModeChange}
            options={STRING_OPTIONS}
            ariaLabel="String focus"
            size="sm"
            minWidth={140}
          />
        </div>
        <Button
          variant={liveOn ? "clay" : "primary"}
          size="sm"
          onClick={liveOn ? stopLive : () => startLive()}
          disabled={liveBusy}
          aria-pressed={liveOn}
          title="Use your microphone to detect the note you play"
        >
          {liveOn ? <MicOff size={14} /> : <Mic size={14} />}
          {liveBusy ? "Starting…" : liveOn ? "Live on" : "Live"}
        </Button>
      </div>

      <div className="fb-mic-row">
        <div className="mpl-field" style={{ flex: 1, minWidth: 0 }}>
          <span className="mpl-label">Microphone input</span>
          <Select
            value={selectedDeviceId || ""}
            onChange={handleDeviceChange}
            options={micOptions}
            ariaLabel="Fretboard trainer microphone"
            size="sm"
            disabled={devices.length === 0}
            minWidth={190}
          />
        </div>
      </div>

      {liveError ? <div className="mpl-error">{liveError}</div> : null}

      <div className="w-between" style={{ gap: 8, flexWrap: "wrap" }}>
        <div className="w-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="w-badge" title="Answer streak">
            Streak {streak}
          </span>
          {liveOn ? (
            <span
              className={`fb-live-pill ${liveMatched ? "matched" : ""}`}
              role="status"
              title="Detected microphone pitch"
            >
              {livePitch
                ? `${livePitch.displayNote}${livePitch.octave} · ${livePitch.freq.toFixed(1)} Hz`
                : "Listening…"}
            </span>
          ) : null}
        </div>
        <Button
          variant="soft"
          size="sm"
          onClick={() => newQuestion(stringMode)}
          title="Skip this note"
        >
          <ArrowRight size={14} />
          Skip
        </Button>
      </div>

      {liveOn ? (
        <p className="w-help" style={{ margin: 0 }}>
          Live listens while you play. Match {targetName} within a tight Hz
          window; string focus applies to clicks only.
        </p>
      ) : null}

      <div className="fb-board-wrap">
        <div className="fb-board" role="grid" aria-label="Guitar fretboard note trainer">
          <div className="fb-head-row">
            <span className="fb-string-label" />
            {Array.from({ length: FRETS + 1 }, (_, fret) => (
              <span key={fret} className="fb-fret-num">
                {fret === 0 ? "nut" : fret}
              </span>
            ))}
          </div>
          {STRINGS.map((string, stringIndex) => (
            <div className="fb-string-row" key={string.name} role="row">
              <span className="fb-string-label" title={string.name}>
                {string.label}
              </span>
              {Array.from({ length: FRETS + 1 }, (_, fret) => {
                const midi = string.baseMidi + fret;
                const pc = ((midi % 12) + 12) % 12;
                const noteName = NOTE_NAMES[pc];
                const isTargetPc = pc === question.targetPc;
                const inScope =
                  question.stringIndex === null ||
                  question.stringIndex === stringIndex;
                const isCorrectCell = answered && inScope && isTargetPc;
                const isSelected =
                  selectedCell &&
                  selectedCell.stringIndex === stringIndex &&
                  selectedCell.fret === fret;
                const showCorrectness =
                  isSelected && (selectedCell.correct ? isCorrectCell : true);
                const reveal =
                  showNames ||
                  isCorrectCell ||
                  isSelected ||
                  (answered && isSelected && !selectedCell.correct);
                const marker = INLAY_FRETS.has(fret) && fret !== 0;
                return (
                  <button
                    key={fret}
                    type="button"
                    className={[
                      "fb-cell",
                      fret === 0 ? "open" : "",
                      marker ? "inlay" : "",
                      reveal && isTargetPc && inScope ? "answer" : "",
                      isSelected
                        ? selectedCell.correct
                          ? "correct"
                          : "wrong"
                        : "",
                      showCorrectness && selectedCell.correct ? "correct" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleCellClick(stringIndex, fret)}
                    aria-label={`${string.name}, fret ${fret}: ${noteName}`}
                    title={`${string.short} · fret ${fret}`}
                  >
                    <span className="fb-note">{reveal ? noteName : ""}</span>
                    {reveal && isTargetPc && inScope ? (
                      <span className="fb-dot" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <Switch
        label="Show note names"
        description="Great for learning the neck first"
        checked={showNames}
        onChange={setShowNames}
      />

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
    </div>
  );
}
