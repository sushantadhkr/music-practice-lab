import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  Mic,
  Pause,
  Play,
  Repeat,
  Settings,
  Square,
  Trash2,
} from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import Select from "../ui/Select";
import Slider from "../ui/Slider";
import Stepper from "../ui/Stepper";
import Switch from "../ui/Switch";
import {
  getUserMediaWithDevice,
  rememberActiveInputDevice,
  useAudioDevices,
} from "../../hooks/useAudioDevices";
import { getAudioContext } from "../../lib/audio";
import {
  createRecorder,
  formatDuration,
  measureAudioDuration,
  mimeExtension,
} from "../../lib/media";
import { useHotkey } from "../../hooks/useHotkey";
import { toast } from "../../lib/toast";
import { onWidgetEvent } from "../../lib/widgetBus";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const QUALITY_OPTIONS = [
  { value: "standard", label: "Standard · 128 kbps", bitrate: 128000 },
  { value: "high", label: "High · 192 kbps", bitrate: 192000 },
  { value: "studio", label: "Studio · 256 kbps", bitrate: 256000 },
];
const QUALITY_BY_VALUE = new Map(
  QUALITY_OPTIONS.map((option) => [option.value, option]),
);
const SPEED_OPTIONS = ["0.5", "0.75", "1", "1.25", "1.5"].map((value) => ({
  value,
  label: `${value}×`,
}));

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
      return "Could not access the microphone. Check permissions and try again.";
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export default function Recording({
  onUpdateWidgetProps,
  inputGain: inputGainProp,
  countInBeats: countInBeatsProp,
  countdownBpm: countdownBpmProp,
  quality: qualityProp,
  playbackRate: rateProp,
  loopPlayback: loopProp,
  monitor: monitorProp,
  hotkeyOwner = true,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isCountingDown, setIsCountingDown] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [countInBeats, setCountInBeats] = useState(() =>
    Math.round(clampNumber(countInBeatsProp, 1, 8, 3)),
  );
  const [countdownBpm, setCountdownBpm] = useState(() =>
    Math.round(clampNumber(countdownBpmProp, 40, 200, 90)),
  );
  const [inputGain, setInputGain] = useState(() =>
    Math.round(clampNumber(inputGainProp, 0, 200, 100)),
  );
  const [quality, setQuality] = useState(() =>
    QUALITY_BY_VALUE.has(qualityProp) ? qualityProp : "high",
  );
  const [monitor, setMonitor] = useState(Boolean(monitorProp));
  const [playbackRate, setPlaybackRate] = useState(() =>
    SPEED_OPTIONS.some((option) => option.value === String(rateProp))
      ? String(rateProp)
      : "1",
  );
  const [loopPlayback, setLoopPlayback] = useState(Boolean(loopProp));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordings, setRecordings] = useState([]);
  const [error, setError] = useState("");
  const [playingId, setPlayingId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [level, setLevel] = useState(0);
  useWidgetActivity({
    running: isRecording || isPaused || isCountingDown || isPlaying,
    sound: isRecording || isCountingDown || isPlaying,
  });

  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const audioRef = useRef(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const recordStreamRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const gainNodeRef = useRef(null);
  const analyserNodeRef = useRef(null);
  const monitorNodeRef = useRef(null);
  const chunksRef = useRef([]);
  const rafRef = useRef(0);
  const meterRafRef = useRef(0);
  const meterLastRef = useRef(0);
  const startTimeRef = useRef(0);
  const pausedTotalRef = useRef(0);
  const pauseStartedRef = useRef(0);
  const stoppedElapsedRef = useRef(null);
  const cancelCountdownRef = useRef(false);
  const countdownTimersRef = useRef(new Set());
  const countdownWaitRef = useRef(null);
  const mountedRef = useRef(true);
  const isRecordingRef = useRef(false);
  const isCountingDownRef = useRef(false);
  const recordingsRef = useRef(recordings);
  recordingsRef.current = recordings;
  isRecordingRef.current = isRecording;
  isCountingDownRef.current = isCountingDown;
  const inputGainRef = useRef(inputGain);
  inputGainRef.current = inputGain;
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const monitorRef = useRef(monitor);
  monitorRef.current = monitor;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Persist studio settings.
  useEffect(() => {
    onUpdateWidgetProps?.({
      inputGain,
      countInBeats,
      countdownBpm,
      quality,
      playbackRate,
      loopPlayback,
      monitor,
    });
  }, [
    inputGain,
    countInBeats,
    countdownBpm,
    quality,
    playbackRate,
    loopPlayback,
    monitor,
    onUpdateWidgetProps,
  ]);

  const stopTimerLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }, []);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
    meterRafRef.current = 0;
    meterLastRef.current = 0;
    setLevel(0);
  }, []);

  const startMeter = useCallback((analyser) => {
    if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
    const data = new Uint8Array(analyser.fftSize);
    const tick = (now) => {
      meterRafRef.current = requestAnimationFrame(tick);
      if (now - meterLastRef.current < 55) return;
      meterLastRef.current = now;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) {
        const value = (data[i] - 128) / 128;
        sum += value * value;
      }
      const rms = Math.sqrt(sum / data.length);
      const pct = Math.max(0, Math.min(100, Math.round(rms * 320)));
      setLevel(pct);
    };
    meterRafRef.current = requestAnimationFrame(tick);
  }, []);

  const elapsedSeconds = useCallback((startedAt) => {
    if (!startedAt) return 0;
    const paused = pausedTotalRef.current +
      (pauseStartedRef.current ? performance.now() - pauseStartedRef.current : 0);
    return Math.max(0, (performance.now() - startedAt - paused) / 1000);
  }, []);

  const startTimerLoop = useCallback(
    (startedAt) => {
      stopTimerLoop();
      const tick = () => {
        setRecordingTime(elapsedSeconds(startedAt));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [elapsedSeconds, stopTimerLoop],
  );

  const playCountTone = useCallback((isLast) => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isLast ? "sawtooth" : "sine";
    osc.frequency.setValueAtTime(isLast ? 880 : 660, ctx.currentTime);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.26, ctx.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  }, []);

  const teardownInputGraph = useCallback(() => {
    const nodes = [sourceNodeRef.current, gainNodeRef.current, analyserNodeRef.current, monitorNodeRef.current];
    nodes.forEach((node) => {
      try {
        node?.disconnect?.();
      } catch {
        // already disconnected
      }
    });
    sourceNodeRef.current = null;
    gainNodeRef.current = null;
    analyserNodeRef.current = null;
    monitorNodeRef.current = null;
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setPlayingId(null);
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const startRecording = useCallback(async () => {
    setError("");
    try {
      stopPlayback();
      const stream = await getUserMediaWithDevice(
        { echoCancellation: true, noiseSuppression: true, sampleRate: 44100 },
        selectedDeviceId,
      );
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      rememberActiveInputDevice(stream, selectedDeviceId);
      refreshDevices();
      streamRef.current = stream;

      // Route the mic through a gain/analyser stage so input level and gain
      // can be adjusted before the recorder captures the stream.
      let recordStream = stream;
      const ctx = getAudioContext();
      if (ctx && ctx.createMediaStreamDestination) {
        try {
          await ctx.resume?.();
          const source = ctx.createMediaStreamSource(stream);
          const gainNode = ctx.createGain();
          gainNode.gain.value = inputGainRef.current / 100;
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          const destination = ctx.createMediaStreamDestination();
          source.connect(gainNode);
          gainNode.connect(analyser);
          gainNode.connect(destination);
          sourceNodeRef.current = source;
          gainNodeRef.current = gainNode;
          analyserNodeRef.current = analyser;
          recordStream = destination.stream;
          recordStreamRef.current = destination.stream;
          if (monitorRef.current) {
            const monitorGain = ctx.createGain();
            monitorGain.gain.value = 1;
            gainNode.connect(monitorGain);
            monitorGain.connect(ctx.destination);
            monitorNodeRef.current = monitorGain;
          }
          startMeter(analyser);
        } catch {
          recordStream = stream;
        }
      }

      const { recorder, mime } = createRecorder(recordStream, {
        bitrate: QUALITY_BY_VALUE.get(qualityRef.current)?.bitrate,
      });
      recorderRef.current = recorder;
      chunksRef.current = [];
      const startedAt = performance.now();
      pausedTotalRef.current = 0;
      pauseStartedRef.current = 0;
      stoppedElapsedRef.current = null;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const liveElapsed = stoppedElapsedRef.current ?? elapsedSeconds(startedAt);
        const elapsed = Math.max(0.05, liveElapsed);
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        recorderRef.current = null;
        stoppedElapsedRef.current = null;
        if (!mountedRef.current) return;
        if (blob.size === 0) {
          toast("No audio was captured. Check your microphone.", "error");
          return;
        }
        const url = URL.createObjectURL(blob);
        measureAudioDuration(url).then((measured) => {
          if (!mountedRef.current) {
            URL.revokeObjectURL(url);
            return;
          }
          const duration = measured > 0 ? measured : elapsed;
          setRecordings((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: `Take ${prev.length + 1}`,
              url,
              blob,
              mime,
              duration,
              size: blob.size,
              timestamp: new Date().toISOString(),
            },
          ]);
        });
      };

      recorder.start(200);
      startTimeRef.current = startedAt;
      setRecordingTime(0);
      setIsRecording(true);
      setIsPaused(false);
      startTimerLoop(startedAt);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      teardownInputGraph();
      stopTimerLoop();
      stopMeter();
      setIsRecording(false);
      setError(errorMessage(err));
    }
  }, [
    elapsedSeconds,
    refreshDevices,
    selectedDeviceId,
    startMeter,
    startTimerLoop,
    stopMeter,
    stopPlayback,
    stopTimerLoop,
    teardownInputGraph,
  ]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      stoppedElapsedRef.current = elapsedSeconds(startTimeRef.current);
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    teardownInputGraph();
    stopTimerLoop();
    stopMeter();
    startTimeRef.current = 0;
    pausedTotalRef.current = 0;
    pauseStartedRef.current = 0;
    setIsRecording(false);
    setIsPaused(false);
  }, [elapsedSeconds, stopMeter, stopTimerLoop, teardownInputGraph]);

  const pauseRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    try {
      recorder.pause();
      pauseStartedRef.current = performance.now();
      setIsPaused(true);
    } catch {
      // ignore browsers that cannot pause
    }
  }, []);

  const resumeRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "paused") return;
    try {
      recorder.resume();
      if (pauseStartedRef.current) {
        pausedTotalRef.current += performance.now() - pauseStartedRef.current;
        pauseStartedRef.current = 0;
      }
      setIsPaused(false);
    } catch {
      // ignore
    }
  }, []);

  const cancelCountdown = useCallback(() => {
    cancelCountdownRef.current = true;
    countdownTimersRef.current.forEach((id) => clearTimeout(id));
    countdownTimersRef.current.clear();
    const pending = countdownWaitRef.current;
    if (pending) {
      countdownWaitRef.current = null;
      pending.resolve();
    }
    setCountdown(0);
    setIsCountingDown(false);
  }, []);

  const startCountdown = useCallback(async () => {
    if (isRecordingRef.current || isCountingDownRef.current) return;
    setError("");
    stopPlayback();
    cancelCountdownRef.current = false;
    setIsCountingDown(true);
    const intervalMs = 60000 / Math.max(30, Number(countdownBpm) || 90);

    for (let i = countInBeats; i > 0; i -= 1) {
      if (cancelCountdownRef.current) return;
      setCountdown(i);
      playCountTone(i === 1);
      await new Promise((resolve) => {
        const id = setTimeout(() => {
          countdownTimersRef.current.delete(id);
          countdownWaitRef.current = null;
          resolve();
        }, intervalMs);
        countdownTimersRef.current.add(id);
        countdownWaitRef.current = { id, resolve };
      });
    }
    if (cancelCountdownRef.current) return;
    setCountdown(0);
    setIsCountingDown(false);
    if (!mountedRef.current) return;
    await startRecording();
  }, [countInBeats, countdownBpm, playCountTone, startRecording, stopPlayback]);

  const togglePlay = useCallback(
    (recording) => {
      const audio = audioRef.current;
      if (!audio) return;
      setError("");
      if (playingId === recording.id) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setError("Playback failed for this recording."));
        }
        return;
      }
      audio.pause();
      audio.src = recording.url;
      audio.currentTime = 0;
      audio.loop = loopPlayback;
      audio.playbackRate = Number(playbackRate) || 1;
      setPlayingId(recording.id);
      setCurrentTime(0);
      audio
        .play()
        .then(() => {
          if (mountedRef.current) setIsPlaying(true);
        })
        .catch(() => {
          if (mountedRef.current) {
            setError("Playback failed for this recording.");
            setPlayingId(null);
            setIsPlaying(false);
          }
        });
    },
    [isPlaying, loopPlayback, playbackRate, playingId],
  );

  const deleteRecording = useCallback(
    (id) => {
      if (playingId === id) stopPlayback();
      setRecordings((prev) => {
        const target = prev.find((recording) => recording.id === id);
        if (target?.url) URL.revokeObjectURL(target.url);
        return prev.filter((recording) => recording.id !== id);
      });
    },
    [playingId, stopPlayback],
  );

  const clearRecordings = useCallback(() => {
    stopPlayback();
    recordingsRef.current.forEach((recording) => {
      if (recording.url) URL.revokeObjectURL(recording.url);
    });
    setRecordings([]);
  }, [stopPlayback]);

  const addExternalTake = useCallback((payload) => {
    if (!payload?.blob) return false;
    const url = URL.createObjectURL(payload.blob);
    const finalize = (resolvedDuration) => {
      if (!mountedRef.current) {
        URL.revokeObjectURL(url);
        return;
      }
      setRecordings((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name:
            (typeof payload.name === "string" && payload.name.trim()) ||
            `Take ${prev.length + 1}`,
          url,
          blob: payload.blob,
          mime: payload.mime || payload.blob.type || "audio/wav",
          duration: resolvedDuration,
          size: payload.blob.size,
          timestamp: new Date().toISOString(),
        },
      ]);
    };
    const transmitted = Number(payload.duration);
    if (Number.isFinite(transmitted) && transmitted > 0) {
      finalize(transmitted);
    } else {
      measureAudioDuration(url).then((measured) => {
        finalize(measured > 0 ? measured : 1);
      });
    }
    return true;
  }, []);

  // Accept rendered grooves sent over from the Drum Machine widget.
  useEffect(
    () =>
      onWidgetEvent("recorder:audio", (payload) => {
        if (!payload?.blob) return false;
        if (isRecordingRef.current || isCountingDownRef.current) {
          toast("Finish recording before importing audio.", "error");
          return false;
        }
        return addExternalTake(payload);
      }),
    [addExternalTake],
  );

  const renameRecording = useCallback((id, name) => {
    setRecordings((prev) =>
      prev.map((recording) =>
        recording.id === id ? { ...recording, name } : recording,
      ),
    );
  }, []);

  const downloadRecording = useCallback((recording) => {
    const anchor = document.createElement("a");
    anchor.href = recording.url;
    const safeName = (recording.name || "take").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "take";
    anchor.download = `${safeName}.${mimeExtension(recording.mime)}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }, []);

  // Keep the input gain node in sync with the slider.
  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.setTargetAtTime?.(
        inputGain / 100,
        gainNodeRef.current.context.currentTime,
        0.015,
      );
      if (!gainNodeRef.current.gain.setTargetAtTime) {
        gainNodeRef.current.gain.value = inputGain / 100;
      }
    }
  }, [inputGain]);

  // Connect/disconnect live monitoring when the switch changes.
  useEffect(() => {
    const gainNode = gainNodeRef.current;
    if (!gainNode) return;
    if (monitor && !monitorNodeRef.current) {
      const ctx = gainNode.context;
      const monitorGain = ctx.createGain();
      monitorGain.gain.value = 1;
      gainNode.connect(monitorGain);
      monitorGain.connect(ctx.destination);
      monitorNodeRef.current = monitorGain;
    } else if (!monitor && monitorNodeRef.current) {
      try {
        gainNode.disconnect(monitorNodeRef.current);
      } catch {
        // ignore
      }
      try {
        monitorNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      monitorNodeRef.current = null;
    }
  }, [monitor]);

  // Update playback loop/rate for the active take.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.loop = loopPlayback;
    audio.playbackRate = Number(playbackRate) || 1;
  }, [loopPlayback, playbackRate]);

  // Audio element events.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onEnded = () => {
      setPlayingId(null);
      setIsPlaying(false);
      setCurrentTime(0);
      audio.currentTime = 0;
    };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
    };
  }, []);

  // Cleanup on unmount.
  useEffect(
    () => () => {
      cancelCountdownRef.current = true;
      countdownTimersRef.current.forEach((id) => clearTimeout(id));
      countdownTimersRef.current.clear();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      const nodes = [
        sourceNodeRef.current,
        gainNodeRef.current,
        analyserNodeRef.current,
        monitorNodeRef.current,
      ];
      nodes.forEach((node) => {
        try {
          node?.disconnect?.();
        } catch {
          // ignore
        }
      });
      if (recordStreamRef.current) {
        recordStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (audioRef.current) audioRef.current.pause();
      recordingsRef.current.forEach((recording) => {
        if (recording.url) URL.revokeObjectURL(recording.url);
      });
    },
    [],
  );

  useHotkey(
    "r",
    () => {
      if (isRecordingRef.current) stopRecording();
      else if (isCountingDownRef.current) cancelCountdown();
      else startCountdown();
    },
    { enabled: hotkeyOwner !== false },
  );

  const micOptions =
    devices.length > 0
      ? devices.map((device, index) => ({
          value: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }))
      : [{ value: "", label: "No microphones found" }];
  const locked = isRecording || isCountingDown;
  const countdownSeconds = Math.ceil(countdown);
  const activeRecording = recordings.find((item) => item.id === playingId);
  const rateValue = String(playbackRate);

  return (
    <div className="w-body">
      {error ? <div className="mpl-error">{error}</div> : null}

      <div className="w-between" style={{ gap: 8 }}>
        <span className="mpl-label" style={{ marginBottom: 0 }}>
          Microphone
        </span>
        <button
          type="button"
          className={`w-chip sm ${settingsOpen ? "on" : ""}`}
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
        >
          <Settings size={12} />
          Studio settings
        </button>
      </div>
      <Select
        value={selectedDeviceId || ""}
        onChange={setSelectedDeviceId}
        options={micOptions}
        ariaLabel="Recording microphone"
        disabled={locked || devices.length === 0}
        size="sm"
      />

      {settingsOpen ? (
        <div className="w-panel field w-col rec-settings">
          <div className="w-between" style={{ alignItems: "flex-end" }}>
            <div className="mpl-field">
              <span className="mpl-label" style={{ marginBottom: 4 }}>
                Count-in
              </span>
              <Stepper
                size="sm"
                value={countInBeats}
                min={1}
                max={8}
                onChange={setCountInBeats}
                format={(value) => `${value} beat${value === 1 ? "" : "s"}`}
                ariaLabel="Count-in beats"
                disabled={locked}
              />
            </div>
            <div className="mpl-field">
              <span className="mpl-label" style={{ marginBottom: 4 }}>
                Count-in tempo
              </span>
              <Stepper
                size="sm"
                value={countdownBpm}
                min={40}
                max={200}
                step={5}
                onChange={setCountdownBpm}
                format={(value) => `${value} BPM`}
                ariaLabel="Count-in tempo"
                disabled={locked}
              />
            </div>
          </div>
          <Slider
            label="Input gain"
            value={inputGain}
            min={0}
            max={200}
            step={5}
            onChange={setInputGain}
            format={(value) => `${value}%`}
            ariaLabel="Input gain"
            disabled={locked}
          />
          <div className="mpl-field">
            <span className="mpl-label" style={{ marginBottom: 0 }}>
              Recording quality
            </span>
            <Select
              value={quality}
              onChange={setQuality}
              options={QUALITY_OPTIONS}
              ariaLabel="Recording quality"
              disabled={locked}
              size="sm"
            />
          </div>
          <Switch
            label="Monitor input"
            description="Use headphones to avoid feedback"
            checked={monitor}
            onChange={setMonitor}
          />
        </div>
      ) : null}

      <div className="rec-transport">
        {isCountingDown ? (
          <div className="countdown-box">
            <span className="countdown-num">{countdownSeconds}</span>
            <span>Get ready · count-in {countdownBpm} BPM</span>
          </div>
        ) : (
          <>
            <span
              className={`rec-status ${isRecording ? "live" : isPlaying ? "playing" : ""} ${
                isPaused ? "paused" : ""
              }`}
            >
              <span className="rec-dot" />
              {isRecording
                ? isPaused
                  ? "Paused"
                  : "Recording"
                : isPlaying
                  ? "Playing back"
                  : "Ready"}
            </span>
            <div className="rec-timer w-display">
              {formatDuration(recordingTime, true)}
            </div>
            <div className="rec-meter-row" aria-hidden="true">
              <span className="rec-meter-label">Input</span>
              <div className="rec-meter">
                <div
                  className={level > 88 ? "hot" : ""}
                  style={{ width: `${Math.max(3, level)}%` }}
                />
              </div>
            </div>
          </>
        )}

        <div className="w-row" style={{ width: "100%", gap: 8 }}>
          {isRecording ? (
            <>
              <Button
                variant="soft"
                size="lg"
                onClick={isPaused ? resumeRecording : pauseRecording}
                title={isPaused ? "Resume recording" : "Pause recording"}
              >
                {isPaused ? <Play size={16} /> : <Pause size={16} />}
                {isPaused ? "Resume" : "Pause"}
              </Button>
              <Button variant="primary" size="lg" grow onClick={stopRecording}>
                <Square size={16} />
                Stop
                <span className="mpl-kbd w-kbd">r</span>
              </Button>
            </>
          ) : isCountingDown ? (
            <Button variant="soft" size="lg" grow onClick={cancelCountdown}>
              Cancel count-in
            </Button>
          ) : (
            <Button variant="clay" size="lg" grow onClick={startCountdown}>
              <Mic size={17} />
              Start recording
              <span className="mpl-kbd w-kbd">r</span>
            </Button>
          )}
        </div>
      </div>

      {recordings.length > 0 ? (
        <div className="w-col" style={{ gap: 8 }}>
          <div className="w-between" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="w-panel-title" style={{ marginBottom: 0 }}>
              Takes · {recordings.length}
            </span>
            <div className="w-row" style={{ gap: 5, flexWrap: "wrap" }}>
              <Select
                value={rateValue}
                onChange={setPlaybackRate}
                options={SPEED_OPTIONS}
                ariaLabel="Playback speed"
                size="sm"
                minWidth={68}
              />
              <button
                type="button"
                className={`w-chip sm ${loopPlayback ? "on" : ""}`}
                aria-pressed={loopPlayback}
                onClick={() => setLoopPlayback((value) => !value)}
                title="Loop the active take"
              >
                <Repeat size={12} />
                Loop
              </button>
              {playingId ? (
                <button type="button" className="w-chip sm" onClick={stopPlayback}>
                  Stop
                </button>
              ) : null}
              {!locked && recordings.length > 1 ? (
                <button
                  type="button"
                  className="w-chip sm"
                  onClick={clearRecordings}
                  title="Delete all takes"
                >
                  <Trash2 size={12} />
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {activeRecording ? (
            <div className="rec-now">
              <span className="rec-meta">
                {formatDuration(currentTime, true)} /{" "}
                {formatDuration(activeRecording.duration)}
              </span>
              <input
                type="range"
                className="rec-seek"
                min={0}
                max={Math.max(0.05, activeRecording.duration)}
                step={0.01}
                value={Math.min(currentTime, activeRecording.duration)}
                aria-label="Seek playback"
                onChange={(event) => {
                  const audio = audioRef.current;
                  const next = Number(event.target.value) || 0;
                  if (audio) audio.currentTime = next;
                  setCurrentTime(next);
                }}
              />
            </div>
          ) : null}

          <div className="rec-list">
            {recordings.map((recording, index) => {
              const isCurrent = playingId === recording.id;
              const progress =
                isCurrent && recording.duration > 0
                  ? Math.max(0, Math.min(100, (currentTime / recording.duration) * 100))
                  : 0;
              return (
                <div key={recording.id} className="rec-item">
                  <div className="rec-item-top">
                    <span className="rec-index">{index + 1}</span>
                    <div className="rec-info">
                      <input
                        className="rec-name rec-name-input"
                        value={recording.name}
                        onChange={(event) =>
                          renameRecording(recording.id, event.target.value)
                        }
                        aria-label={`Rename take ${index + 1}`}
                        spellCheck={false}
                      />
                      <div className="rec-meta">
                        {formatDuration(isCurrent ? currentTime : recording.duration, true)} /{" "}
                        {formatDuration(recording.duration)} ·{" "}
                        {formatBytes(recording.size)} ·{" "}
                        {new Date(recording.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    <div className="rec-actions">
                      <IconButton
                        xs
                        variant={isCurrent && isPlaying ? "primary" : "soft"}
                        label={isCurrent && isPlaying ? "Pause take" : "Play take"}
                        onClick={() => togglePlay(recording)}
                      >
                        {isCurrent && isPlaying ? <Pause size={14} /> : <Play size={14} />}
                      </IconButton>
                      <IconButton
                        xs
                        variant="ghost"
                        label="Download take"
                        onClick={() => downloadRecording(recording)}
                      >
                        <Download size={14} />
                      </IconButton>
                      <IconButton
                        xs
                        variant="ghost danger"
                        label="Delete take"
                        onClick={() => deleteRecording(recording.id)}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="rec-progress" aria-hidden="true">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="w-help" style={{ textAlign: "center", margin: 0 }}>
          Press <strong>R</strong> to start a take with a {countInBeats}-beat
          count-in. Takes stay on this device for this session.
        </p>
      )}

      <audio ref={audioRef} className="sr-only" preload="auto" />
    </div>
  );
}
