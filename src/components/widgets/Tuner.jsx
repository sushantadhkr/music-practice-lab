import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import Slider from "../ui/Slider";
import Switch from "../ui/Switch";
import {
  getUserMediaWithDevice,
  rememberActiveInputDevice,
  useAudioDevices,
} from "../../hooks/useAudioDevices";
import { getAudioContext } from "../../lib/audio";
import { useHotkey } from "../../hooks/useHotkey";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const NOTE_NAMES = [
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
const DISPLAY_NAMES = NOTE_NAMES.map((name) => name.replace("#", "♯"));
const VIZ_BARS = 48;

function errorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone permission was denied. Allow mic access and try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone was found. Connect an input device and try again.";
    case "NotReadableError":
      return "The microphone is busy in another app. Close it and try again.";
    default:
      return "Microphone access denied or unavailable.";
  }
}

// Get note name, octave and cents from frequency relative to the A4 reference.
function freqToNote(freq, calibration = 440) {
  if (!freq || freq < 20) return null;
  const n = Math.round(12 * Math.log2(freq / calibration));
  const noteIndex = ((n + 9) % 12 + 12) % 12; // A=0 aligned to C=0
  const note = DISPLAY_NAMES[noteIndex];
  const octave = 4 + Math.floor((n + 9) / 12);
  const refFreq = calibration * Math.pow(2, n / 12);
  const cents = Math.round(1200 * Math.log2(freq / refFreq));
  return { note, octave, cents, freq: Number(freq.toFixed(2)) };
}

// Normalized autocorrelation with prefix-energy reuse and parabolic interpolation.
function autoCorrelate(buf, sampleRate) {
  const SIZE = buf.length;
  let sum = 0;
  let sumSquares = 0;
  for (let i = 0; i < SIZE; i += 1) {
    sum += buf[i];
    sumSquares += buf[i] * buf[i];
  }
  const rms = Math.sqrt(sumSquares / SIZE);
  if (rms < 0.005) return null;
  const mean = sum / SIZE;

  const normalizedBuf = new Float32Array(SIZE);
  const prefixEnergy = new Float32Array(SIZE + 1);
  for (let i = 0; i < SIZE; i += 1) {
    const value = buf[i] - mean;
    normalizedBuf[i] = value;
    prefixEnergy[i + 1] = prefixEnergy[i] + value * value;
  }

  const minFreq = 50;
  const maxFreq = 2000;
  const maxLag = Math.min(
    Math.floor(sampleRate / minFreq),
    Math.floor(SIZE / 2) - 1,
  );
  const minLag = Math.max(1, Math.floor(sampleRate / maxFreq));

  const lagCorr = (lag) => {
    const energy = prefixEnergy[SIZE - lag];
    if (energy <= 0) return 0;
    let corr = 0;
    const limit = SIZE - lag;
    for (let i = 0; i < limit; i += 1) {
      corr += normalizedBuf[i] * normalizedBuf[i + lag];
    }
    return corr / Math.sqrt(energy);
  };

  let bestCorr = 0;
  let bestLag = -1;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const corr = lagCorr(lag);
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestCorr < 0.3 || bestLag === -1) return null;

  if (bestLag > minLag && bestLag < maxLag) {
    const y1 = lagCorr(bestLag - 1);
    const y2 = bestCorr;
    const y3 = lagCorr(bestLag + 1);
    if (2 * y2 - y1 - y3 !== 0) {
      const a = (y1 - 2 * y2 + y3) / 2;
      const b = (y3 - y1) / 2;
      if (a !== 0) {
        const shift = -b / (2 * a);
        if (Math.abs(shift) < 1) bestLag += shift;
      }
    }
  }

  const freq = sampleRate / bestLag;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) return null;
  return freq;
}

function smoothFrequency(history, newFreq) {
  if (!newFreq) return null;
  history.push(newFreq);
  if (history.length > 5) history.shift();
  if (history.length >= 3) {
    const sorted = [...history].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const recent = history[history.length - 1];
    const centsDiff = Math.abs(1200 * Math.log2(median / recent));
    if (centsDiff < 20) return median;
  }
  return newFreq;
}

const gaugePoint = (radius, angleDeg) => {
  const rad = (angleDeg * Math.PI) / 180;
  return [130 + radius * Math.cos(rad), 118 + radius * Math.sin(rad)];
};

const gaugeArc = (radius, startAngle, endAngle) => {
  const [x1, y1] = gaugePoint(radius, startAngle);
  const [x2, y2] = gaugePoint(radius, endAngle);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

const GAUGE_TICKS = [-50, -25, 0, 25, 50];

export default function Tuner({
  showVisualizer: showVisualizerProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [isListening, setIsListening] = useState(false);
  const [display, setDisplay] = useState(null);
  const [error, setError] = useState("");
  const [visualizerData, setVisualizerData] = useState(() =>
    new Array(VIZ_BARS).fill(0),
  );
  const [localShowVisualizer, setLocalShowVisualizer] = useState(() =>
    Boolean(showVisualizerProp),
  );
  const [calibration, setCalibration] = useState(440);
  const [playingTone, setPlayingTone] = useState(null);
  useWidgetActivity({
    running: isListening || playingTone !== null,
    sound: isListening || playingTone !== null,
  });

  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const rafRef = useRef(0);
  const streamRef = useRef(null);
  const fadeTimeoutRef = useRef(null);
  const restartTimerRef = useRef(null);
  const frequencyHistoryRef = useRef([]);
  const lastAnalysisRef = useRef(0);
  const mountedRef = useRef(true);
  const isListeningRef = useRef(false);
  const calibrationRef = useRef(calibration);
  calibrationRef.current = calibration;
  const showVisualizerRef = useRef(localShowVisualizer);
  showVisualizerRef.current = localShowVisualizer;
  const activeTonesRef = useRef([]);
  const toneClearTimerRef = useRef(null);

  useEffect(() => {
    onUpdateWidgetProps?.({ showVisualizer: localShowVisualizer });
  }, [localShowVisualizer, onUpdateWidgetProps]);

  const stopMic = useCallback(() => {
    isListeningRef.current = false;
    setIsListening(false);
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (fadeTimeoutRef.current) {
      clearTimeout(fadeTimeoutRef.current);
      fadeTimeoutRef.current = null;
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
    frequencyHistoryRef.current = [];
    lastAnalysisRef.current = 0;
    setDisplay(null);
    setVisualizerData(new Array(VIZ_BARS).fill(0));
  }, []);

  const startMic = useCallback(
    async (deviceIdOverride) => {
      setError("");
      if (isListeningRef.current) stopMic();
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
        isListeningRef.current = true;
        setIsListening(true);

        const buf = new Float32Array(analyser.fftSize);
        const listen = () => {
          if (!isListeningRef.current) return;
          const now = performance.now();
          if (now - lastAnalysisRef.current >= 45) {
            lastAnalysisRef.current = now;
            analyser.getFloatTimeDomainData(buf);
            if (showVisualizerRef.current) {
              const freqData = new Uint8Array(analyser.frequencyBinCount);
              analyser.getByteFrequencyData(freqData);
              const step = Math.max(1, Math.floor(freqData.length / VIZ_BARS));
              const bars = [];
              for (let i = 0; i < VIZ_BARS; i += 1) {
                bars.push(freqData[i * step] || 0);
              }
              setVisualizerData(bars);
            }
            const rawFreq = autoCorrelate(buf, ctx.sampleRate);
            const smoothed = rawFreq
              ? smoothFrequency(frequencyHistoryRef.current, rawFreq)
              : null;
            if (smoothed) {
              const noteObj = freqToNote(smoothed, calibrationRef.current);
              if (noteObj) {
                setDisplay(noteObj);
                if (fadeTimeoutRef.current) {
                  clearTimeout(fadeTimeoutRef.current);
                  fadeTimeoutRef.current = null;
                }
              }
            } else if (!fadeTimeoutRef.current) {
              fadeTimeoutRef.current = setTimeout(() => {
                fadeTimeoutRef.current = null;
                setDisplay(null);
                frequencyHistoryRef.current = [];
              }, 1100);
            }
          }
          rafRef.current = requestAnimationFrame(listen);
        };
        rafRef.current = requestAnimationFrame(listen);
      } catch (err) {
        console.error("Tuner microphone error:", err);
        if (stream) stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        sourceRef.current = null;
        analyserRef.current = null;
        isListeningRef.current = false;
        setIsListening(false);
        setDisplay(null);
        setError(errorMessage(err));
      }
    },
    [refreshDevices, selectedDeviceId, stopMic],
  );

  const handleDeviceChange = (newId) => {
    setSelectedDeviceId(newId);
    if (isListeningRef.current) {
      stopMic();
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        startMic(newId);
      }, 60);
    }
  };

  const stopAllTones = useCallback((updateUi = true) => {
    const ctx = getAudioContext();
    activeTonesRef.current.forEach(({ osc, gain }) => {
      try {
        if (ctx && gain?.gain) {
          const t = ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
          osc.stop(t + 0.05);
        } else {
          osc.stop();
        }
      } catch {
        // already ended
      }
    });
    activeTonesRef.current = [];
    if (toneClearTimerRef.current) {
      clearTimeout(toneClearTimerRef.current);
      toneClearTimerRef.current = null;
    }
    if (updateUi) setPlayingTone(null);
  }, []);

  const playTone = (midi, freq) => {
    if (playingTone === midi) {
      stopAllTones();
      return;
    }
    stopAllTones();
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.setValueAtTime(0.16, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.2);
    const entry = { osc, gain };
    activeTonesRef.current.push(entry);
    osc.onended = () => {
      activeTonesRef.current = activeTonesRef.current.filter(
        (item) => item !== entry,
      );
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    setPlayingTone(midi);
    toneClearTimerRef.current = setTimeout(() => {
      toneClearTimerRef.current = null;
      setPlayingTone((cur) => (cur === midi ? null : cur));
    }, 1150);
  };

  // Cleanup everything on unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopMic();
      stopAllTones(false);
    };
  }, [stopMic, stopAllTones]);

  useHotkey(
    "u",
    () => {
      if (isListeningRef.current) stopMic();
      else startMic();
    },
    { enabled: hotkeyOwner !== false },
  );

  const chromatic = useMemo(
    () =>
      NOTE_NAMES.map((_, index) => {
        const midi = 60 + index;
        const freq = calibration * Math.pow(2, (midi - 69) / 12);
        return { name: DISPLAY_NAMES[index], midi, freq };
      }),
    [calibration],
  );

  const micOptions =
    devices.length > 0
      ? devices.map((device, index) => ({
          value: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }))
      : [{ value: "", label: "No microphones found" }];

  const hasPitch = Boolean(display);
  const absCents = hasPitch ? Math.abs(display.cents) : 0;
  const inTune = hasPitch && absCents < 5;
  const statusClass = !hasPitch
    ? "idle"
    : inTune
      ? "in-tune"
      : display.cents < 0
        ? "flat"
        : "sharp";
  const statusLabel = !hasPitch
    ? isListening
      ? "Listening…"
      : "Tap start, then play a note"
    : inTune
      ? "In tune"
      : display.cents < 0
        ? "Flat"
        : "Sharp";
  const statusColor = !hasPitch
    ? "var(--muted)"
    : inTune
      ? "var(--success)"
      : display.cents < 0
        ? "var(--warning)"
        : "var(--clay)";
  const gaugeAngle = hasPitch
    ? 270 + (Math.max(-50, Math.min(50, display.cents)) / 50) * 70
    : 270;
  const [needleX, needleY] = gaugePoint(86, gaugeAngle);

  return (
    <div className="w-body tuner-wrap">
      {error ? (
        <div className="mpl-error" style={{ width: "100%", textAlign: "left" }}>
          {error}
        </div>
      ) : null}

      <div className="tuner-mic-row">
        <div className="mpl-field" style={{ textAlign: "left" }}>
          <span className="mpl-label">Microphone</span>
          <Select
            value={selectedDeviceId || ""}
            onChange={handleDeviceChange}
            options={micOptions}
            ariaLabel="Tuner microphone"
            disabled={devices.length === 0}
            size="sm"
          />
        </div>
        <div className="w-row" style={{ width: "100%", gap: 8 }}>
          <Button
            variant={isListening ? "clay" : "primary"}
            size="lg"
            grow
            onClick={isListening ? stopMic : () => startMic()}
          >
            {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            {isListening ? "Stop tuner" : "Start tuner"}
            <span className="mpl-kbd w-kbd">u</span>
          </Button>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 4,
          width: "100%",
        }}
      >
        <div className="tuner-note-row">
          <span className="tuner-note">{display ? display.note : "–"}</span>
          {display ? <span className="tuner-octave">{display.octave}</span> : null}
        </div>
        <div className="tuner-freq">
          {display
            ? `${display.freq.toFixed(2)} Hz`
            : isListening
              ? "Listening…"
              : "—"}
        </div>

        <svg
          className="tuner-gauge"
          viewBox="0 0 260 136"
          role="img"
          aria-label="Tuning cents meter"
        >
          <path
            d={gaugeArc(92, 200, 340)}
            fill="none"
            stroke="var(--field)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d={gaugeArc(92, 263, 277)}
            fill="none"
            stroke="var(--success)"
            strokeWidth="10"
            strokeLinecap="round"
            opacity="0.32"
          />
          {GAUGE_TICKS.map((tick) => {
            const angle = 270 + (tick / 50) * 70;
            const [x1, y1] = gaugePoint(79, angle);
            const [x2, y2] = gaugePoint(85, angle);
            return (
              <line
                key={tick}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="var(--line-strong)"
                strokeWidth={tick === 0 ? 2.2 : 1.4}
                strokeLinecap="round"
              />
            );
          })}
          <text
            x={gaugePoint(65, 200)[0]}
            y={gaugePoint(65, 200)[1]}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="11"
            fontWeight="700"
            fill="var(--muted)"
          >
            ♭
          </text>
          <text
            x={gaugePoint(65, 270)[0]}
            y={gaugePoint(65, 270)[1] - 1}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="9"
            fontWeight="700"
            fill="var(--muted)"
          >
            0
          </text>
          <text
            x={gaugePoint(65, 340)[0]}
            y={gaugePoint(65, 340)[1]}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="11"
            fontWeight="700"
            fill="var(--muted)"
          >
            ♯
          </text>
          {hasPitch ? (
            <>
              <line
                x1="130"
                y1="118"
                x2={needleX}
                y2={needleY}
                stroke={statusColor}
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle
                cx={needleX}
                cy={needleY}
                r="6.5"
                fill={statusColor}
                stroke="var(--card)"
                strokeWidth="2.5"
              />
            </>
          ) : null}
          <circle cx="130" cy="118" r="5" fill="var(--ink-soft)" />
        </svg>

        <div
          className={`tuner-status ${statusClass}`}
          style={{ color: statusColor }}
          aria-live="polite"
        >
          {statusLabel}
          {hasPitch && !inTune
            ? ` · ${display.cents > 0 ? "+" : ""}${display.cents} cents`
            : ""}
        </div>
      </div>

      <div className="w-panel field" style={{ width: "100%" }}>
        <div className="w-between" style={{ marginBottom: 8 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Reference tones
          </span>
          <span className="w-badge">A4 = {calibration} Hz</span>
        </div>
        <div className="ref-grid">
          {chromatic.map((note) => (
            <button
              key={note.midi}
              type="button"
              className={`ref-note ${playingTone === note.midi ? "playing" : ""}`}
              onClick={() => playTone(note.midi, note.freq)}
              title={`${note.name} · ${note.freq.toFixed(2)} Hz`}
              aria-label={`Play reference tone ${note.name}`}
              aria-pressed={playingTone === note.midi}
            >
              {note.name}
            </button>
          ))}
        </div>
      </div>

      <Slider
        label="A4 calibration"
        value={calibration}
        min={430}
        max={450}
        step={1}
        onChange={setCalibration}
        format={(value) => `${value} Hz`}
        ariaLabel="A4 calibration"
      />

      <Switch
        label="Show audio visualizer"
        checked={localShowVisualizer}
        onChange={setLocalShowVisualizer}
      />

      {localShowVisualizer && isListening ? (
        <div className="viz" aria-hidden="true">
          {visualizerData.map((value, index) => (
            <div
              key={index}
              className="viz-bar"
              style={{ height: `${Math.max(4, (value / 255) * 100)}%` }}
            />
          ))}
        </div>
      ) : null}

      <p className="w-help" style={{ margin: 0, textAlign: "center" }}>
        Play a note on your instrument. The tuner shows the detected pitch and
        how many cents sharp or flat you are.
      </p>
    </div>
  );
}
