import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioContext } from "../lib/audio";
import {
  autoCorrelate,
  frequencyToNote,
  micErrorMessage,
  smoothFrequency,
} from "../lib/pitch";
import {
  getUserMediaWithDevice,
  rememberActiveInputDevice,
  useAudioDevices,
} from "./useAudioDevices";

const ANALYSIS_MS = 45;
const GRACE_MS = 380;

/**
 * Shared live microphone pitch stream for game widgets. `onFrame` receives
 * `{ info, freq, now }` when a pitch is detected, or `null` after silence.
 */
export function useLivePitch(onFrame) {
  const [liveOn, setLiveOn] = useState(false);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const {
    devices,
    refresh: refreshDevices,
    selectedDeviceId,
    setSelectedDeviceId,
  } = useAudioDevices();

  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const liveOnRef = useRef(false);
  const busyRef = useRef(false);
  const sessionRef = useRef(0);
  const streamRef = useRef(null);
  const sourceRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(0);
  const frequencyHistoryRef = useRef([]);
  const lastAnalysisRef = useRef(0);
  const lastPitchAtRef = useRef(0);
  const restartTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const cleanupNodes = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // already disconnected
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
    lastPitchAtRef.current = 0;
  }, []);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    liveOnRef.current = false;
    busyRef.current = false;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    cleanupNodes();
    if (mountedRef.current) {
      setLiveOn(false);
      setLiveBusy(false);
    }
  }, [cleanupNodes]);

  const start = useCallback(
    async (deviceIdOverride) => {
      if (liveOnRef.current) return true;
      if (busyRef.current) return false;
      busyRef.current = true;
      setLiveBusy(true);
      setLiveError("");
      const session = ++sessionRef.current;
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
        if (!mountedRef.current || session !== sessionRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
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
        liveOnRef.current = true;
        busyRef.current = false;
        setLiveOn(true);
        setLiveBusy(false);

        const buf = new Float32Array(analyser.fftSize);
        const listen = () => {
          if (!liveOnRef.current) return;
          const now = performance.now();
          if (now - lastAnalysisRef.current >= ANALYSIS_MS) {
            lastAnalysisRef.current = now;
            analyser.getFloatTimeDomainData(buf);
            const rawFreq = autoCorrelate(buf, ctx.sampleRate);
            const smoothed = rawFreq
              ? smoothFrequency(frequencyHistoryRef.current, rawFreq)
              : null;
            const info = smoothed ? frequencyToNote(smoothed) : null;
            if (info) {
              lastPitchAtRef.current = now;
              onFrameRef.current?.({ info, freq: smoothed, now });
            } else if (now - lastPitchAtRef.current > GRACE_MS) {
              frequencyHistoryRef.current = [];
              onFrameRef.current?.(null);
            }
          }
          rafRef.current = requestAnimationFrame(listen);
        };
        rafRef.current = requestAnimationFrame(listen);
        return true;
      } catch (err) {
        console.error("Live pitch microphone error:", err);
        if (stream) stream.getTracks().forEach((track) => track.stop());
        if (session !== sessionRef.current) return false;
        cleanupNodes();
        liveOnRef.current = false;
        busyRef.current = false;
        if (mountedRef.current) {
          setLiveOn(false);
          setLiveBusy(false);
          setLiveError(micErrorMessage(err));
        }
        return false;
      }
    },
    [cleanupNodes, refreshDevices, selectedDeviceId],
  );

  const restartWithDevice = useCallback(
    (nextDeviceId) => {
      setSelectedDeviceId(nextDeviceId);
      if (!liveOnRef.current) return;
      stop();
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        if (mountedRef.current) start(nextDeviceId);
      }, 80);
    },
    [setSelectedDeviceId, start, stop],
  );

  const clearError = useCallback(() => setLiveError(""), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionRef.current += 1;
      liveOnRef.current = false;
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      cleanupNodes();
    };
  }, [cleanupNodes]);

  return {
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    liveOn,
    liveBusy,
    liveError,
    start,
    stop,
    restartWithDevice,
    clearError,
  };
}

export function micDeviceOptions(devices) {
  return devices.length > 0
    ? devices.map((device, index) => ({
        value: device.deviceId,
        label: device.label || `Microphone ${index + 1}`,
      }))
    : [{ value: "", label: "No microphones found" }];
}
