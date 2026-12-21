import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  Layers,
  Mic,
  Pause,
  Play,
  Settings,
  Square,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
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
  computeWaveformPeaks,
  createRecorder,
  formatDuration,
  measureAudioDuration,
  renderLoopMixToWav,
} from "../../lib/media";
import { toast } from "../../lib/toast";
import { onWidgetEvent } from "../../lib/widgetBus";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const BAR_OPTIONS = [
  { value: 0, label: "Free length" },
  { value: 1, label: "1 bar" },
  { value: 2, label: "2 bars" },
  { value: 4, label: "4 bars" },
  { value: 8, label: "8 bars" },
];
const VALID_BARS = new Set(BAR_OPTIONS.map((option) => option.value));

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

let layerSeq = 0;
const nextLayerId = () => `layer-${Date.now().toString(36)}-${(layerSeq += 1)}`;

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function scheduleClick(ctx, time, accent) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = accent ? "triangle" : "sine";
  osc.frequency.setValueAtTime(accent ? 940 : 660, time);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.24 : 0.15, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.08);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}

function playClickTone(accent) {
  const ctx = getAudioContext();
  if (!ctx) return;
  scheduleClick(ctx, ctx.currentTime + 0.01, accent);
}

const isLayerAudible = (layer, anySolo) =>
  !layer.muted && (!anySolo || layer.solo);

export default function Looper({
  bpm: bpmProp,
  loopBars: loopBarsProp,
  countInBeats: countInProp,
  metronome: metronomeProp,
  masterVolume: masterProp,
  onUpdateWidgetProps,
}) {
  const [layers, setLayers] = useState([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isOverdubbing, setIsOverdubbing] = useState(false);
  const [isCountingDown, setIsCountingDown] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  useWidgetActivity({
    running: isRecording || isOverdubbing || isCountingDown || isPlaying,
    sound: isRecording || isOverdubbing || isCountingDown || isPlaying,
  });
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [bpm, setBpm] = useState(() =>
    Math.round(clampNumber(bpmProp, 50, 220, 90)),
  );
  const [loopBars, setLoopBars] = useState(() =>
    VALID_BARS.has(Number(loopBarsProp)) ? Number(loopBarsProp) : 0,
  );
  const [countInBeats, setCountInBeats] = useState(() =>
    Math.round(clampNumber(countInProp, 0, 8, 4)),
  );
  const [metronome, setMetronome] = useState(() =>
    metronomeProp === undefined ? true : Boolean(metronomeProp),
  );
  const [masterVolume, setMasterVolume] = useState(() =>
    Math.round(clampNumber(masterProp, 0, 100, 85)),
  );

  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const layersRef = useRef(layers);
  layersRef.current = layers;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const isOverdubbingRef = useRef(isOverdubbing);
  isOverdubbingRef.current = isOverdubbing;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isCountingDownRef = useRef(isCountingDown);
  isCountingDownRef.current = isCountingDown;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const loopBarsRef = useRef(loopBars);
  loopBarsRef.current = loopBars;
  const metronomeRef = useRef(metronome);
  metronomeRef.current = metronome;
  const masterRef = useRef(masterVolume);
  masterRef.current = masterVolume;
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  const audioMapRef = useRef(new Map());
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRafRef = useRef(0);
  const startTimeRef = useRef(0);
  const stoppedElapsedRef = useRef(null);
  const autoStopTimerRef = useRef(null);
  const syncTimerRef = useRef(null);
  const playStartRef = useRef(0);
  const clickTimerRef = useRef(null);
  const clickStateRef = useRef({ nextTime: 0, beat: 0 });
  const undoStackRef = useRef([]);
  const createdUrlsRef = useRef(new Set());
  const cancelCountdownRef = useRef(false);
  const countdownWaitRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Persist studio settings.
  useEffect(() => {
    onUpdateWidgetProps?.({
      bpm,
      loopBars,
      countInBeats,
      metronome,
      masterVolume,
    });
  }, [bpm, loopBars, countInBeats, metronome, masterVolume, onUpdateWidgetProps]);

  const stopTimerLoop = useCallback(() => {
    if (timerRafRef.current) cancelAnimationFrame(timerRafRef.current);
    timerRafRef.current = 0;
  }, []);

  const startTimerLoop = useCallback(() => {
    stopTimerLoop();
    const tick = () => {
      if (!startTimeRef.current) return;
      setRecordedSeconds(Math.max(0, (performance.now() - startTimeRef.current) / 1000));
      timerRafRef.current = requestAnimationFrame(tick);
    };
    timerRafRef.current = requestAnimationFrame(tick);
  }, [stopTimerLoop]);

  const stopClickTrack = useCallback(() => {
    if (clickTimerRef.current) {
      clearInterval(clickTimerRef.current);
      clickTimerRef.current = null;
    }
  }, []);

  const startClickTrack = useCallback(
    (tempo) => {
      const ctx = getAudioContext();
      if (!ctx) return;
      stopClickTrack();
      clickStateRef.current = {
        nextTime: ctx.currentTime + 0.04,
        beat: 0,
      };
      const schedule = () => {
        const current = getAudioContext();
        if (!current) return;
        const state = clickStateRef.current;
        const step = 60 / Math.max(40, Number(tempo) || 90);
        while (state.nextTime < current.currentTime + 0.12) {
          scheduleClick(current, state.nextTime, state.beat % 4 === 0);
          state.beat = (state.beat + 1) % 4;
          state.nextTime += step;
        }
      };
      schedule();
      clickTimerRef.current = setInterval(schedule, 25);
    },
    [stopClickTrack],
  );

  useEffect(() => {
    if (!isPlayingRef.current) return;
    if (metronome) startClickTrack(bpm);
    else stopClickTrack();
  }, [metronome, bpm, startClickTrack, stopClickTrack]);

  const stopSyncTimer = useCallback(() => {
    if (syncTimerRef.current) {
      clearInterval(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  }, []);

  const startSyncTimer = useCallback(() => {
    stopSyncTimer();
    playStartRef.current = performance.now();
    syncTimerRef.current = setInterval(() => {
      const elapsed = (performance.now() - playStartRef.current) / 1000;
      const currentLayers = layersRef.current;
      const firstDuration = currentLayers[0]?.duration || 0;
      if (firstDuration > 0) {
        setProgress(((elapsed % firstDuration) / firstDuration) || 0);
      }
      currentLayers.forEach((layer) => {
        const audio = audioMapRef.current.get(layer.id);
        if (!audio || audio.paused) return;
        const duration =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : layer.duration;
        if (!duration) return;
        const target = elapsed % duration;
        const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
        let diff = Math.abs(current - target);
        diff = Math.min(diff, Math.abs(duration - diff));
        if (diff > 0.18) {
          try {
            audio.currentTime = target;
          } catch {
            // ignore browsers that reject seeks before metadata loads
          }
        }
      });
    }, 120);
  }, [stopSyncTimer]);

  const pauseAll = useCallback(() => {
    stopSyncTimer();
    stopClickTrack();
    audioMapRef.current.forEach((audio) => {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    });
    setIsPlaying(false);
    setProgress(0);
  }, [stopClickTrack, stopSyncTimer]);

  const playAll = useCallback(async () => {
    const currentLayers = layersRef.current;
    if (currentLayers.length === 0) return false;
    setError("");
    stopSyncTimer();
    const anySolo = currentLayers.some((layer) => layer.solo);
    playStartRef.current = performance.now();
    const results = await Promise.all(
      currentLayers.map(async (layer) => {
        const audio = audioMapRef.current.get(layer.id);
        if (!audio) return false;
        audio.muted = !isLayerAudible(layer, anySolo);
        audio.volume = Math.max(
          0,
          Math.min(1, (layer.volume / 100) * (masterRef.current / 100)),
        );
        audio.loop = true;
        try {
          audio.currentTime = 0;
          await audio.play();
          return true;
        } catch {
          return false;
        }
      }),
    );
    if (!mountedRef.current) return false;
    if (results.some(Boolean)) {
      setIsPlaying(true);
      startSyncTimer();
      if (metronomeRef.current) startClickTrack(bpmRef.current);
      return true;
    }
    setError("Playback failed. Check that your browser allows audio playback.");
    pauseAll();
    return false;
  }, [pauseAll, startClickTrack, startSyncTimer, stopSyncTimer]);

  const addLayer = useCallback(({ url, blob, mime, duration, name }) => {
    const id = nextLayerId();
    createdUrlsRef.current.add(url);
    setLayers((prev) => [
      ...prev,
      {
        id,
        name: (typeof name === "string" && name.trim()) || `Layer ${prev.length + 1}`,
        url,
        blob,
        mime,
        duration,
        volume: 100,
        muted: false,
        solo: false,
        peaks: [],
      },
    ]);
    computeWaveformPeaks(blob, 40).then((peaks) => {
      if (!mountedRef.current || !Array.isArray(peaks) || peaks.length === 0) return;
      setLayers((prev) =>
        prev.map((layer) => (layer.id === id ? { ...layer, peaks } : layer)),
      );
    });
  }, []);

  // Accept rendered grooves sent over from the Drum Machine widget.
  useEffect(
    () =>
      onWidgetEvent("looper:audio", (payload) => {
        if (!payload?.blob) return false;
        if (
          isRecordingRef.current ||
          isOverdubbingRef.current ||
          isCountingDownRef.current
        ) {
          toast("Finish recording before importing a loop.", "error");
          return false;
        }
        const url = URL.createObjectURL(payload.blob);
        measureAudioDuration(url).then((measured) => {
          if (!mountedRef.current) {
            URL.revokeObjectURL(url);
            return;
          }
          const transmitted = Number(payload.duration);
          const duration =
            Number.isFinite(transmitted) && transmitted > 0
              ? transmitted
              : measured;
          if (!(duration > 0)) {
            URL.revokeObjectURL(url);
            toast("Could not read the transferred audio.", "error");
            return;
          }
          addLayer({
            url,
            blob: payload.blob,
            mime: payload.mime || payload.blob.type || "audio/wav",
            duration,
            name: payload.name,
          });
        });
        return true;
      }),
    [addLayer],
  );

  const stopBaseRecording = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      if (startTimeRef.current) {
        stoppedElapsedRef.current =
          (performance.now() - startTimeRef.current) / 1000;
      }
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    stopClickTrack();
    stopTimerLoop();
    startTimeRef.current = 0;
    setRecordedSeconds(0);
    isRecordingRef.current = false;
    setIsRecording(false);
  }, [stopClickTrack, stopTimerLoop]);

  const stopOverdub = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      if (startTimeRef.current) {
        stoppedElapsedRef.current =
          (performance.now() - startTimeRef.current) / 1000;
      }
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    stopTimerLoop();
    startTimeRef.current = 0;
    setRecordedSeconds(0);
    isOverdubbingRef.current = false;
    setIsOverdubbing(false);
    pauseAll();
  }, [pauseAll, stopTimerLoop]);

  const attachRecorder = useCallback(
    (stream, mode) => {
      const { recorder, mime } = createRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      const startedAt = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const liveElapsed =
          stoppedElapsedRef.current ?? (performance.now() - startedAt) / 1000;
        const elapsed = Math.max(0.05, liveElapsed);
        stoppedElapsedRef.current = null;
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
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
          addLayer({ url, blob, mime, duration });
        });
      };
      recorder.start(200);
      startTimeRef.current = startedAt;
      stoppedElapsedRef.current = null;
      setRecordedSeconds(0);
      startTimerLoop();
      if (metronomeRef.current && mode === "base") {
        startClickTrack(bpmRef.current);
      }
      if (mode === "base") {
        const bars = loopBarsRef.current;
        if (bars > 0) {
          const targetSeconds = (bars * 4 * 60) / Math.max(40, bpmRef.current);
          autoStopTimerRef.current = setTimeout(() => {
            autoStopTimerRef.current = null;
            stopBaseRecording();
          }, Math.round(targetSeconds * 1000));
        }
      } else {
        const baseDuration = layersRef.current[0]?.duration || 0;
        if (baseDuration > 0) {
          autoStopTimerRef.current = setTimeout(() => {
            autoStopTimerRef.current = null;
            stopOverdub();
          }, Math.round(baseDuration * 1000));
        }
      }
    },
    [addLayer, startClickTrack, startTimerLoop, stopBaseRecording, stopOverdub],
  );

  const cancelCountIn = useCallback(() => {
    cancelCountdownRef.current = true;
    const pending = countdownWaitRef.current;
    if (pending) {
      clearTimeout(pending.id);
      countdownWaitRef.current = null;
      pending.resolve();
    }
    setCountdown(0);
    setIsCountingDown(false);
  }, []);

  const waitCountdown = (ms) =>
    new Promise((resolve) => {
      const id = setTimeout(() => {
        countdownWaitRef.current = null;
        resolve();
      }, ms);
      countdownWaitRef.current = { id, resolve };
    });

  const startBaseRecording = useCallback(async () => {
    if (
      busyRef.current ||
      isRecordingRef.current ||
      isOverdubbingRef.current ||
      isCountingDownRef.current
    ) {
      return;
    }
    busyRef.current = true;
    setError("");
    try {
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

      if (countInBeats > 0) {
        cancelCountdownRef.current = false;
        setIsCountingDown(true);
        isCountingDownRef.current = true;
        const intervalMs = 60000 / Math.max(40, bpm);
        for (let beat = countInBeats; beat > 0; beat -= 1) {
          if (cancelCountdownRef.current) break;
          setCountdown(beat);
          playClickTone(beat === 1);
          await waitCountdown(intervalMs);
        }
        isCountingDownRef.current = false;
        setIsCountingDown(false);
        setCountdown(0);
        if (cancelCountdownRef.current || !mountedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          cancelCountdownRef.current = false;
          return;
        }
      }

      attachRecorder(stream, "base");
      isRecordingRef.current = true;
      setIsRecording(true);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      stopBaseRecording();
      cancelCountdownRef.current = false;
      setIsCountingDown(false);
      setCountdown(0);
      setError(errorMessage(err));
    } finally {
      busyRef.current = false;
    }
  }, [
    attachRecorder,
    bpm,
    countInBeats,
    refreshDevices,
    selectedDeviceId,
    stopBaseRecording,
  ]);

  const startOverdub = useCallback(async () => {
    if (
      busyRef.current ||
      isRecordingRef.current ||
      isOverdubbingRef.current ||
      layersRef.current.length === 0
    ) {
      return;
    }
    busyRef.current = true;
    setError("");
    let stream = null;
    try {
      stream = await getUserMediaWithDevice(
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
      pauseAll();
      await playAll();
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      attachRecorder(stream, "overdub");
      isOverdubbingRef.current = true;
      setIsOverdubbing(true);
    } catch (err) {
      console.error("Error overdubbing:", err);
      if (stream) stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      pauseAll();
      setIsOverdubbing(false);
      isOverdubbingRef.current = false;
      setError(errorMessage(err));
    } finally {
      busyRef.current = false;
    }
  }, [attachRecorder, pauseAll, playAll, refreshDevices, selectedDeviceId]);

  const togglePlay = () => {
    if (isPlayingRef.current) pauseAll();
    else playAll();
  };

  const toggleMute = (id) => {
    setLayers((prev) =>
      prev.map((layer) =>
        layer.id === id ? { ...layer, muted: !layer.muted } : layer,
      ),
    );
  };

  const toggleSolo = (id) => {
    setLayers((prev) =>
      prev.map((layer) =>
        layer.id === id ? { ...layer, solo: !layer.solo } : layer,
      ),
    );
  };

  const setLayerVolume = (id, volume) => {
    const next = Math.max(0, Math.min(100, Math.round(volume)));
    setLayers((prev) =>
      prev.map((layer) =>
        layer.id === id ? { ...layer, volume: next } : layer,
      ),
    );
  };

  const renameLayer = (id, name) => {
    setLayers((prev) =>
      prev.map((layer) => (layer.id === id ? { ...layer, name } : layer)),
    );
  };

  const deleteLayer = useCallback(
    (id) => {
      if (isRecordingRef.current || isOverdubbingRef.current) return;
      if (isPlayingRef.current) pauseAll();
      const layer = layersRef.current.find((item) => item.id === id);
      if (!layer) return;
      audioMapRef.current.delete(id);
      undoStackRef.current = [...undoStackRef.current.slice(-9), layer];
      setUndoCount(undoStackRef.current.length);
      setLayers((prev) => prev.filter((item) => item.id !== id));
    },
    [pauseAll],
  );

  const undoDelete = useCallback(() => {
    if (isRecordingRef.current || isOverdubbingRef.current) return;
    const layer = undoStackRef.current.pop();
    if (!layer) return;
    setUndoCount(undoStackRef.current.length);
    setLayers((prev) => {
      if (prev.some((item) => item.id === layer.id)) return prev;
      const restored = { ...layer, muted: false, solo: false };
      if (prev.length === 0) {
        return [{ ...restored, name: restored.name || "Layer 1" }];
      }
      return [...prev, restored];
    });
  }, []);

  const clearAll = useCallback(() => {
    if (isRecordingRef.current || isOverdubbingRef.current) return;
    if (isPlayingRef.current) pauseAll();
    const current = layersRef.current;
    if (current.length === 0) return;
    undoStackRef.current = [...undoStackRef.current, ...current].slice(-16);
    setUndoCount(undoStackRef.current.length);
    audioMapRef.current.clear();
    setLayers([]);
    setError("");
  }, [pauseAll]);

  const exportMix = async () => {
    if (exporting || layersRef.current.length === 0) return;
    setError("");
    setExporting(true);
    try {
      const current = layersRef.current;
      const anySolo = current.some((layer) => layer.solo);
      const audible = current
        .filter((layer) => isLayerAudible(layer, anySolo) && layer.blob)
        .map((layer) => ({
          blob: layer.blob,
          volume: layer.volume,
          muted: false,
          duration: layer.duration,
        }));
      if (audible.length === 0) {
        toast("Unmute at least one layer to export a mix.", "error");
        return;
      }
      const duration = current[0]?.duration || 0;
      const blob = await renderLoopMixToWav(audible, {
        duration,
        masterVolume,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `mp-lab-loop-mix-${new Date()
        .toISOString()
        .slice(11, 19)
        .replace(/:/g, "")}.wav`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast("Loop mix exported as WAV", "success");
    } catch (err) {
      toast(err?.message || "Could not export the loop mix.", "error");
    } finally {
      setExporting(false);
    }
  };

  // Keep audio element mute/volume flags in sync with layer state.
  useEffect(() => {
    const anySolo = layers.some((layer) => layer.solo);
    layers.forEach((layer) => {
      const audio = audioMapRef.current.get(layer.id);
      if (!audio) return;
      audio.muted = !isLayerAudible(layer, anySolo);
      audio.volume = Math.max(
        0,
        Math.min(1, (layer.volume / 100) * (masterVolume / 100)),
      );
    });
  }, [layers, masterVolume]);

  // Cleanup on unmount.
  useEffect(
    () => () => {
      if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
      if (syncTimerRef.current) clearInterval(syncTimerRef.current);
      if (clickTimerRef.current) clearInterval(clickTimerRef.current);
      if (timerRafRef.current) cancelAnimationFrame(timerRafRef.current);
      const pending = countdownWaitRef.current;
      if (pending) {
        clearTimeout(pending.id);
        pending.resolve();
        countdownWaitRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      createdUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      createdUrlsRef.current.clear();
    },
    [],
  );

  const locked = isRecording || isOverdubbing || isCountingDown;
  const micOptions =
    devices.length > 0
      ? devices.map((device, index) => ({
          value: device.deviceId,
          label: device.label || `Microphone ${index + 1}`,
        }))
      : [{ value: "", label: "No microphones found" }];

  const loopDuration = layers[0]?.duration || 0;
  const anySolo = layers.some((layer) => layer.solo);
  const statusLabel = isCountingDown
    ? `Count-in · ${bpm} BPM`
    : isRecording
      ? "Recording first layer"
      : isOverdubbing
        ? "Overdubbing over loop"
        : isPlaying
          ? `Looping · ${layers.length} layer${layers.length === 1 ? "" : "s"}`
          : layers.length > 0
            ? `${layers.length} layer${layers.length === 1 ? "" : "s"} ready`
            : "Ready";

  const countdownSeconds = Math.ceil(countdown);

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
          Loop settings
        </button>
      </div>
      <Select
        value={selectedDeviceId || ""}
        onChange={setSelectedDeviceId}
        options={micOptions}
        ariaLabel="Looper microphone"
        disabled={locked || devices.length === 0}
        size="sm"
      />

      {settingsOpen ? (
        <div className="w-panel field w-col rec-settings">
          <div className="w-between" style={{ alignItems: "flex-end", gap: 10 }}>
            <div className="mpl-field" style={{ flex: 1 }}>
              <span className="mpl-label" style={{ marginBottom: 4 }}>
                Auto loop length
              </span>
              <Select
                value={loopBars}
                onChange={setLoopBars}
                options={BAR_OPTIONS}
                ariaLabel="Auto loop length"
                disabled={locked}
                size="sm"
              />
            </div>
            <div className="mpl-field">
              <span className="mpl-label" style={{ marginBottom: 4 }}>
                Count-in
              </span>
              <Stepper
                size="sm"
                value={countInBeats}
                min={0}
                max={8}
                onChange={setCountInBeats}
                format={(value) => (value === 0 ? "Off" : `${value} beat${value === 1 ? "" : "s"}`)}
                ariaLabel="Count-in beats"
                disabled={locked}
              />
            </div>
          </div>
          <Slider
            label="Tempo"
            value={bpm}
            min={50}
            max={220}
            step={1}
            onChange={setBpm}
            format={(value) => `${value} BPM`}
            ariaLabel="Looper tempo"
            disabled={locked}
          />
          <Slider
            label="Master volume"
            value={masterVolume}
            min={0}
            max={100}
            step={1}
            onChange={setMasterVolume}
            format={(value) => `${value}%`}
            ariaLabel="Looper master volume"
          />
          <Switch
            label="Metronome click"
            description="Count-in, recording and loop playback"
            checked={metronome}
            onChange={setMetronome}
          />
        </div>
      ) : null}

      <div className="rec-transport">
        {isCountingDown ? (
          <div className="countdown-box">
            <span className="countdown-num">{countdownSeconds}</span>
            <span>Get ready · {bpm} BPM</span>
          </div>
        ) : (
          <>
            <span
              className={`rec-status ${isRecording || isOverdubbing ? "live" : isPlaying ? "playing" : ""}`}
            >
              <span className="rec-dot" />
              {statusLabel}
            </span>
            <div className="rec-timer w-display">
              {isRecording || isOverdubbing
                ? formatDuration(recordedSeconds, true)
                : loopDuration > 0
                  ? `${loopDuration.toFixed(1)}s loop`
                  : "0:00"}
            </div>
            {layers.length > 0 ? (
              <div className="loop-progress" aria-hidden="true">
                <div style={{ width: `${isPlaying ? progress * 100 : 0}%` }} />
              </div>
            ) : null}
          </>
        )}

        {layers.length === 0 ? (
          <div className="w-row" style={{ width: "100%", gap: 8 }}>
            {isCountingDown ? (
              <Button variant="soft" size="lg" grow onClick={cancelCountIn}>
                Cancel count-in
              </Button>
            ) : isRecording ? (
              <Button variant="primary" size="lg" grow onClick={stopBaseRecording}>
                <Square size={16} />
                Stop recording
              </Button>
            ) : (
              <Button variant="clay" size="lg" grow onClick={startBaseRecording}>
                <Mic size={17} />
                Record first layer
              </Button>
            )}
          </div>
        ) : (
          <div className="w-row" style={{ width: "100%", gap: 8 }}>
            {isOverdubbing ? (
              <Button variant="clay" size="lg" grow onClick={stopOverdub}>
                <Square size={16} />
                Stop overdub
              </Button>
            ) : (
              <>
                <Button
                  variant={isPlaying ? "clay" : "primary"}
                  size="lg"
                  grow
                  onClick={togglePlay}
                  disabled={isCountingDown}
                >
                  {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                  {isPlaying ? "Pause loop" : "Play all"}
                </Button>
                <Button
                  variant="soft"
                  size="lg"
                  grow
                  onClick={startOverdub}
                  disabled={locked}
                  title="Record a new layer while the loop plays"
                >
                  <Layers size={16} />
                  Overdub
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {layers.length === 0 ? (
        <p className="w-help" style={{ textAlign: "center", margin: 0 }}>
          Record a first layer, then overdub new layers on top. Use a fixed bar
          length with the metronome for tight loops, then export a WAV mix.
        </p>
      ) : (
        <div className="w-col" style={{ gap: 8 }}>
          <div className="w-between" style={{ gap: 6, flexWrap: "wrap" }}>
            <span className="w-panel-title" style={{ marginBottom: 0 }}>
              Layers · {layers.length}
            </span>
            <div className="w-row" style={{ gap: 5, flexWrap: "wrap" }}>
              {undoCount > 0 ? (
                <button
                  type="button"
                  className="w-chip sm"
                  onClick={undoDelete}
                  disabled={locked}
                  title="Restore the last removed layer"
                >
                  <Undo2 size={12} />
                  Undo
                </button>
              ) : null}
              <button
                type="button"
                className="w-chip sm"
                onClick={exportMix}
                disabled={locked || exporting}
                title="Mix audible layers to a WAV file"
              >
                <Download size={12} />
                {exporting ? "Rendering…" : "Export mix"}
              </button>
              <button
                type="button"
                className="w-chip sm"
                onClick={clearAll}
                disabled={locked}
                title="Clear all layers"
              >
                <Trash2 size={12} />
                Clear all
              </button>
            </div>
          </div>

          <div className="rec-list">
            {layers.map((layer, index) => {
              const audible = isLayerAudible(layer, anySolo);
              const isActive = isPlaying && audible;
              const layerProgress = isPlaying ? progress * 100 : 0;
              return (
                <div
                  key={layer.id}
                  className={`rec-item loop-item ${audible ? "" : "muted"}`}
                >
                  <div className="rec-item-top">
                    <span className="rec-index">{index + 1}</span>
                    <div className="rec-info">
                      <input
                        className="rec-name rec-name-input"
                        value={layer.name}
                        onChange={(event) =>
                          renameLayer(layer.id, event.target.value)
                        }
                        aria-label={`Rename layer ${index + 1}`}
                        spellCheck={false}
                      />
                      <div className="rec-meta">
                        {formatDuration(layer.duration, true)} · loop
                        {layer.muted
                          ? " · muted"
                          : layer.solo
                            ? " · solo"
                            : anySolo && !layer.solo
                              ? " · silenced"
                              : ""}
                      </div>
                    </div>
                    <div className="rec-actions">
                      <button
                        type="button"
                        className={`loop-mini ${layer.solo ? "on solo" : ""}`}
                        onClick={() => toggleSolo(layer.id)}
                        aria-pressed={layer.solo}
                        aria-label={layer.solo ? "Unsolo layer" : "Solo layer"}
                        title="Solo layer"
                      >
                        S
                      </button>
                      <IconButton
                        xs
                        variant={layer.muted ? "ghost" : "soft"}
                        label={layer.muted ? "Unmute layer" : "Mute layer"}
                        aria-pressed={layer.muted}
                        onClick={() => toggleMute(layer.id)}
                      >
                        {layer.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      </IconButton>
                      <IconButton
                        xs
                        variant="ghost danger"
                        label={`Delete ${layer.name || `layer ${index + 1}`}`}
                        disabled={locked}
                        onClick={() => deleteLayer(layer.id)}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>

                  {layer.peaks && layer.peaks.length > 0 ? (
                    <div
                      className={`loop-wave ${isActive ? "active" : ""}`}
                      aria-hidden="true"
                    >
                      {layer.peaks.map((peak, i) => (
                        <i
                          key={i}
                          style={{ height: `${Math.round(peak * 100)}%` }}
                        />
                      ))}
                    </div>
                  ) : null}

                  <div className="loop-vol">
                    <Volume2 size={12} />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={layer.volume}
                      onChange={(event) =>
                        setLayerVolume(layer.id, Number(event.target.value))
                      }
                      aria-label={`${layer.name || `Layer ${index + 1}`} volume`}
                      style={{ "--pct": `${layer.volume}%` }}
                    />
                    <span>{layer.volume}%</span>
                  </div>

                  <div className="rec-progress" aria-hidden="true">
                    <div style={{ width: `${layerProgress}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div aria-hidden="true">
        {layers.map((layer) => (
          <audio
            key={layer.id}
            ref={(node) => {
              if (node) audioMapRef.current.set(layer.id, node);
              else audioMapRef.current.delete(layer.id);
            }}
            src={layer.url}
            loop
            muted={!isLayerAudible(layer, anySolo)}
            preload="auto"
            playsInline
            className="sr-only"
          />
        ))}
      </div>
    </div>
  );
}
