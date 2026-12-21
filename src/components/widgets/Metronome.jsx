import React, { useCallback, useEffect, useRef, useState } from "react";
import { MousePointerClick, Pause, Play } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import Segmented from "../ui/Segmented";
import Slider from "../ui/Slider";
import Switch from "../ui/Switch";
import { getAudioContext } from "../../lib/audio";
import {
  clampBpm,
  METRONOME_MAX_BPM,
  METRONOME_MIN_BPM,
  tempoName,
} from "../../lib/tempo";
import { useHotkey } from "../../hooks/useHotkey";
import { toast } from "../../lib/toast";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const SUBDIVISIONS = [
  { value: 1, label: "Quarter notes" },
  { value: 2, label: "Eighth notes" },
  { value: 3, label: "Triplets" },
  { value: 4, label: "Sixteenth notes" },
  { value: 6, label: "Sextuplets" },
];
const SUB_OPTIONS = SUBDIVISIONS.map((item) => ({
  value: item.value,
  label: item.label,
}));
const BEAT_OPTIONS = [2, 3, 4, 5, 6, 7].map((value) => ({
  value,
  label: String(value),
}));
const VALID_SUBS = new Set(SUBDIVISIONS.map((item) => item.value));

function scheduleClick(ctx, time, type, volume) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const level = Math.max(0.0001, (volume / 100) * 0.5);
  let frequency = 660;
  let peak = level * 0.8;
  if (type === "accent") {
    frequency = 920;
    peak = level;
  } else if (type === "sub") {
    frequency = 430;
    peak = level * 0.35;
  }
  osc.type = "sine";
  osc.frequency.setValueAtTime(frequency, time);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.07);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}

export default function Metronome({
  bpm: bpmProp,
  vol: volProp,
  beatsPerMeasure: beatsProp,
  accentFirstBeat: accentProp,
  subdivision: subProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [bpm, setBpm] = useState(() => clampBpm(bpmProp ?? 120));
  const [vol, setVol] = useState(() => {
    const n = Number(volProp);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 55;
  });
  const [beatsPerMeasure, setBeatsPerMeasure] = useState(() => {
    const n = Number(beatsProp);
    return [2, 3, 4, 5, 6, 7].includes(n) ? n : 4;
  });
  const [accentFirstBeat, setAccentFirstBeat] = useState(() =>
    accentProp === undefined ? true : Boolean(accentProp),
  );
  const [subdivision, setSubdivision] = useState(() => {
    const n = Number(subProp);
    return VALID_SUBS.has(n) ? n : 1;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);
  useWidgetActivity({ running: isPlaying, sound: isPlaying });
  const [currentSub, setCurrentSub] = useState(0);
  const [tapping, setTapping] = useState(false);

  const isPlayingRef = useRef(false);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const volRef = useRef(vol);
  volRef.current = vol;
  const beatsRef = useRef(beatsPerMeasure);
  beatsRef.current = beatsPerMeasure;
  const accentRef = useRef(accentFirstBeat);
  accentRef.current = accentFirstBeat;
  const subRef = useRef(subdivision);
  subRef.current = subdivision;

  const intervalIdRef = useRef(null);
  const uiTimersRef = useRef(new Set());
  const schedulerRef = useRef({ nextNoteTime: 0, beat: 0, sub: 0 });
  const tapTimesRef = useRef([]);
  const tapResetRef = useRef(null);
  const tapFlashRef = useRef(null);

  const clearUiTimers = useCallback(() => {
    uiTimersRef.current.forEach((id) => clearTimeout(id));
    uiTimersRef.current.clear();
  }, []);

  const scheduleAhead = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const state = schedulerRef.current;
    const horizon = ctx.currentTime + 0.12;
    while (state.nextNoteTime < horizon) {
      const beat = state.beat;
      const sub = state.sub;
      const type = sub === 0 ? (accentRef.current && beat === 0 ? "accent" : "beat") : "sub";
      scheduleClick(ctx, state.nextNoteTime, type, volRef.current);

      const delay = Math.max(0, (state.nextNoteTime - ctx.currentTime) * 1000);
      const beatSnapshot = beat;
      const subSnapshot = sub;
      const timerId = setTimeout(() => {
        uiTimersRef.current.delete(timerId);
        setCurrentBeat(beatSnapshot);
        setCurrentSub(subSnapshot);
      }, delay);
      uiTimersRef.current.add(timerId);

      let nextSub = sub + 1;
      let nextBeat = beat;
      if (nextSub >= subRef.current) {
        nextSub = 0;
        nextBeat = (beat + 1) % beatsRef.current;
      }
      state.sub = nextSub;
      state.beat = nextBeat;
      state.nextNoteTime += 60 / (bpmRef.current * subRef.current);
    }
  }, []);

  const resetSequence = useCallback(() => {
    clearUiTimers();
    setCurrentBeat(0);
    setCurrentSub(0);
    const ctx = getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    schedulerRef.current = {
      nextNoteTime: now + 0.06,
      beat: 0,
      sub: 0,
    };
  }, [clearUiTimers]);

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    if (intervalIdRef.current) {
      clearInterval(intervalIdRef.current);
      intervalIdRef.current = null;
    }
    clearUiTimers();
    setCurrentBeat(0);
    setCurrentSub(0);
  }, [clearUiTimers]);

  const start = useCallback(() => {
    if (isPlayingRef.current) return;
    const ctx = getAudioContext();
    if (!ctx) {
      toast("Web Audio is not available in this browser.", "error");
      return;
    }
    ctx.resume?.().catch(() => {});
    resetSequence();
    isPlayingRef.current = true;
    setIsPlaying(true);
    scheduleAhead();
    intervalIdRef.current = setInterval(scheduleAhead, 25);
  }, [resetSequence, scheduleAhead]);

  const toggle = useCallback(() => {
    if (isPlayingRef.current) stop();
    else start();
  }, [start, stop]);

  const changeBpm = useCallback((value) => {
    setBpm(clampBpm(value));
  }, []);

  // Cleanup on unmount.
  useEffect(
    () => () => {
      isPlayingRef.current = false;
      if (intervalIdRef.current) clearInterval(intervalIdRef.current);
      if (tapResetRef.current) clearTimeout(tapResetRef.current);
      if (tapFlashRef.current) clearTimeout(tapFlashRef.current);
      clearUiTimers();
    },
    [clearUiTimers],
  );

  // Reset beat alignment when the measure or subdivision structure changes.
  useEffect(() => {
    if (!isPlayingRef.current) return;
    if (intervalIdRef.current) clearInterval(intervalIdRef.current);
    resetSequence();
    scheduleAhead();
    intervalIdRef.current = setInterval(scheduleAhead, 25);
  }, [beatsPerMeasure, subdivision, accentFirstBeat, resetSequence, scheduleAhead]);

  // Persist settings.
  useEffect(() => {
    onUpdateWidgetProps?.({
      bpm,
      vol,
      beatsPerMeasure,
      accentFirstBeat,
      subdivision,
    });
  }, [bpm, vol, beatsPerMeasure, accentFirstBeat, subdivision, onUpdateWidgetProps]);

  // Receive tempo from Tap Tempo.
  useEffect(() => {
    const onSetBpm = (event) => {
      const next = Number(event.detail?.bpm);
      if (!Number.isFinite(next)) return;
      const clamped = clampBpm(next);
      setBpm(clamped);
      toast(`Metronome set to ${clamped} BPM`, "success");
    };
    window.addEventListener("mpl:set-bpm", onSetBpm);
    return () => window.removeEventListener("mpl:set-bpm", onSetBpm);
  }, []);

  // Keyboard shortcuts.
  useHotkey([" ", "m"], toggle, { enabled: hotkeyOwner !== false });
  useHotkey(["+", "="], () => changeBpm(bpmRef.current + 1), {
    enabled: hotkeyOwner !== false,
    allowRepeat: true,
  });
  useHotkey("-", () => changeBpm(bpmRef.current - 1), {
    enabled: hotkeyOwner !== false,
    allowRepeat: true,
  });

  const handleTap = () => {
    const now = performance.now();
    const prev = tapTimesRef.current;
    const recent = prev.length > 0 && now - prev[prev.length - 1] > 2000 ? [] : prev;
    const next = [...recent, now].slice(-6);
    tapTimesRef.current = next;
    if (next.length >= 2) {
      let total = 0;
      for (let i = 1; i < next.length; i++) total += next[i] - next[i - 1];
      const avg = total / (next.length - 1);
      if (avg > 0) changeBpm(60000 / avg);
    }
    setTapping(true);
    if (tapFlashRef.current) clearTimeout(tapFlashRef.current);
    tapFlashRef.current = setTimeout(() => setTapping(false), 130);
    if (tapResetRef.current) clearTimeout(tapResetRef.current);
    tapResetRef.current = setTimeout(() => {
      tapTimesRef.current = [];
    }, 2000);
  };

  return (
    <div className="w-body metro">
      <div style={{ textAlign: "center" }}>
        <div className="metro-bpm w-display">{bpm}</div>
        <div className="metro-bpm-unit">Beats per minute</div>
        <div className="metro-tempo" style={{ marginTop: 6, display: "inline-block" }}>
          {tempoName(bpm)}
        </div>
      </div>

      <div>
        <div className="metro-beats" aria-hidden="true">
          {Array.from({ length: beatsPerMeasure }, (_, index) => {
            const isAccent = accentFirstBeat && index === 0;
            const isActive = isPlaying && index === currentBeat;
            return (
              <span
                key={index}
                className={`metro-beat ${isAccent ? "accent" : ""} ${isActive ? "on" : ""}`}
              />
            );
          })}
        </div>
        <div className="metro-subs" aria-hidden="true">
          {Array.from({ length: subdivision }, (_, index) => (
            <span
              key={index}
              className={`metro-sub ${isPlaying && index === currentSub ? "on" : ""}`}
            />
          ))}
        </div>
      </div>

      <div className="mpl-field" style={{ width: "100%" }}>
        <span className="mpl-label" style={{ marginBottom: 0, textAlign: "left" }}>
          Subdivision
        </span>
        <Select
          value={subdivision}
          onChange={setSubdivision}
          options={SUB_OPTIONS}
          ariaLabel="Subdivision"
        />
      </div>

      <div className="mpl-field" style={{ width: "100%" }}>
        <span className="mpl-label" style={{ marginBottom: 0, textAlign: "left" }}>
          Beats per measure (4/4)
        </span>
        <Segmented
          options={BEAT_OPTIONS}
          value={beatsPerMeasure}
          onChange={setBeatsPerMeasure}
          ariaLabel="Beats per measure"
        />
      </div>

      <div className="w-panel field w-col" style={{ width: "100%", gap: 8 }}>
        <Slider
          label="Tempo"
          value={bpm}
          min={METRONOME_MIN_BPM}
          max={METRONOME_MAX_BPM}
          step={1}
          onChange={changeBpm}
          format={(value) => `${value} BPM`}
          ariaLabel="Tempo"
        />
        <Slider
          label="Volume"
          value={vol}
          min={0}
          max={100}
          step={1}
          onChange={setVol}
          format={(value) => `${value}%`}
          ariaLabel="Metronome volume"
        />
      </div>

      <Switch
        label="Accent first beat"
        checked={accentFirstBeat}
        onChange={setAccentFirstBeat}
      />

      <div className="w-row" style={{ width: "100%", gap: 8 }}>
        <Button
          variant={isPlaying ? "clay" : "primary"}
          size="lg"
          grow
          className="metro-main-btn"
          onClick={toggle}
        >
          {isPlaying ? <Pause size={17} /> : <Play size={17} />}
          {isPlaying ? "Stop" : "Start"}
          <span className="mpl-kbd w-kbd">space</span>
        </Button>
        <Button
          variant="soft"
          size="lg"
          onClick={handleTap}
          title="Tap tempo"
          className={tapping ? "tap-flash" : ""}
        >
          <MousePointerClick size={17} />
          Tap
        </Button>
      </div>
    </div>
  );
}
