import React, { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Mic, Play, RotateCcw, Shuffle, Square } from "lucide-react";
import { Button } from "../ui/Button";
import Select from "../ui/Select";
import Slider from "../ui/Slider";
import { getAudioContext } from "../../lib/audio";
import {
  PLAYERS,
  PRESET_OPTIONS,
  PRESETS,
  STEPS,
  TRACKS,
  countActive,
  createNoiseBuffer,
  emptyPattern,
  normalizePattern,
  renderDrumPatternToWav,
} from "../../lib/drumSynth";
import { emitWidgetEvent, hasWidgetListener } from "../../lib/widgetBus";
import { toast } from "../../lib/toast";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const LOOPER_CHANNEL = "looper:audio";
const RECORDER_CHANNEL = "recorder:audio";

export default function DrumMachine({
  pattern: patternProp,
  bpm: bpmProp,
  swing: swingProp,
  volume: volumeProp,
  preset: presetProp,
  onUpdateWidgetProps,
}) {
  const [pattern, setPattern] = useState(() => normalizePattern(patternProp));
  const [bpm, setBpm] = useState(() => {
    const value = Number(bpmProp);
    return Number.isFinite(value) ? Math.min(200, Math.max(50, Math.round(value))) : 96;
  });
  const [swing, setSwing] = useState(() => {
    const value = Number(swingProp);
    return Number.isFinite(value) ? Math.min(70, Math.max(0, Math.round(value))) : 12;
  });
  const [volume, setVolume] = useState(() => {
    const value = Number(volumeProp);
    return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 75;
  });
  const [preset, setPreset] = useState(() => {
    if (PRESET_OPTIONS.some((option) => option.value === presetProp)) {
      return presetProp;
    }
    return patternProp ? "custom" : "Boom Bap";
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [transferring, setTransferring] = useState(null);
  useWidgetActivity({ running: isPlaying, sound: isPlaying });

  const patternRef = useRef(pattern);
  patternRef.current = pattern;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const swingRef = useRef(swing);
  swingRef.current = swing;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const presetRef = useRef(preset);
  presetRef.current = preset;

  const masterRef = useRef(null);
  const noiseRef = useRef(null);
  const schedulerRef = useRef({ nextTime: 0, step: 0 });
  const intervalRef = useRef(null);
  const uiTimersRef = useRef(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onUpdateWidgetProps?.({ pattern, bpm, swing, volume, preset });
  }, [pattern, bpm, swing, volume, preset, onUpdateWidgetProps]);

  useEffect(() => {
    if (!masterRef.current) return;
    if (masterRef.current.context) {
      masterRef.current.gain.setTargetAtTime(
        (volume / 100) * 0.7,
        masterRef.current.context.currentTime,
        0.02,
      );
    }
  }, [volume]);

  const clearUiTimers = useCallback(() => {
    uiTimersRef.current.forEach((id) => clearTimeout(id));
    uiTimersRef.current.clear();
  }, []);

  const stopPlayback = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    clearUiTimers();
    setIsPlaying(false);
    setCurrentStep(-1);
    if (masterRef.current) {
      try {
        masterRef.current.disconnect();
      } catch {
        // ignore
      }
      masterRef.current = null;
    }
    noiseRef.current = null;
  }, [clearUiTimers]);

  useEffect(
    () => () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      uiTimersRef.current.forEach((id) => clearTimeout(id));
      uiTimersRef.current.clear();
    },
    [],
  );

  const scheduleStepAudio = useCallback((ctx, step, time) => {
    const master = masterRef.current;
    const noise = noiseRef.current;
    if (!master || !noise) return;
    const pat = patternRef.current;
    TRACKS.forEach((track) => {
      if (!pat[track.id]?.[step]) return;
      try {
        PLAYERS[track.id](ctx, time, master, noise);
      } catch {
        // skip a voice if scheduling fails
      }
    });
  }, []);

  const startPlayback = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    stopPlayback();
    const master = ctx.createGain();
    master.gain.value = (volumeRef.current / 100) * 0.7;
    master.connect(ctx.destination);
    masterRef.current = master;
    noiseRef.current = createNoiseBuffer(ctx);
    schedulerRef.current = {
      nextTime: ctx.currentTime + 0.06,
      step: 0,
    };
    setIsPlaying(true);

    const scheduleAhead = () => {
      const state = schedulerRef.current;
      const currentCtx = getAudioContext();
      if (!currentCtx || !masterRef.current) return;
      const stepDur = 60 / Math.max(40, bpmRef.current) / 4;
      const swingOffset = stepDur * (swingRef.current / 100) * 0.6;
      while (state.nextTime < currentCtx.currentTime + 0.12) {
        const step = state.step;
        const time =
          state.nextTime + (step % 2 === 1 ? swingOffset : 0);
        scheduleStepAudio(currentCtx, step, time);
        const delay = Math.max(0, (time - currentCtx.currentTime) * 1000);
        const id = setTimeout(() => {
          uiTimersRef.current.delete(id);
          if (mountedRef.current) setCurrentStep(step);
        }, delay);
        uiTimersRef.current.add(id);
        state.step = (state.step + 1) % STEPS;
        state.nextTime += stepDur;
      }
    };

    scheduleAhead();
    intervalRef.current = setInterval(scheduleAhead, 25);
  };

  const toggleCell = (trackId, step) => {
    setPreset("custom");
    setPattern((prev) => ({
      ...prev,
      [trackId]: prev[trackId].map((value, index) =>
        index === step ? !value : value,
      ),
    }));
  };

  const applyPreset = (name) => {
    setPreset(name);
    if (name === "empty") {
      setPattern(emptyPattern());
      return;
    }
    const source = PRESETS[name];
    if (!source) return;
    const next = emptyPattern();
    for (const track of TRACKS) {
      next[track.id] = source[track.id].map(Boolean);
    }
    setPattern(next);
  };

  const clearPattern = () => {
    setPreset("empty");
    setPattern(emptyPattern());
  };

  const randomize = () => {
    const next = emptyPattern();
    for (const track of TRACKS) {
      next[track.id] = Array.from({ length: STEPS }, (_, index) => {
        if (track.id === "kick") return index % 4 === 0 || Math.random() < 0.18;
        if (track.id === "snare") return index % 8 === 4 || Math.random() < 0.08;
        if (track.id === "hat") return index % 2 === 0 || Math.random() < 0.25;
        return Math.random() < 0.08;
      });
    }
    setPreset("custom");
    setPattern(next);
  };

  const transferTo = async (target) => {
    const isLooper = target === "looper";
    const channel = isLooper ? LOOPER_CHANNEL : RECORDER_CHANNEL;
    const targetLabel = isLooper ? "Looper" : "Recording";
    if (!hasWidgetListener(channel)) {
      toast(`Add the ${targetLabel} widget first, then send the groove again.`, "error");
      return;
    }
    if (transferring) return;
    setTransferring(target);
    try {
      const rendered = await renderDrumPatternToWav(patternRef.current, {
        bpm: bpmRef.current,
        swing: swingRef.current,
        volume: volumeRef.current,
        bars: 1,
      });
      const presetName = presetRef.current;
      const name =
        presetName && presetName !== "custom" && presetName !== "empty"
          ? `${presetName} groove`
          : "Drum Machine loop";
      const accepted = emitWidgetEvent(channel, {
        blob: rendered.blob,
        mime: rendered.mime,
        duration: rendered.duration,
        name,
        source: "Drum Machine",
      });
      if (accepted) {
        toast(`Groove sent to ${targetLabel}`, "success");
      } else {
        toast(`Could not send the groove to ${targetLabel}.`, "error");
      }
    } catch (err) {
      toast(err?.message || "Could not render the drum loop.", "error");
    } finally {
      if (mountedRef.current) setTransferring(null);
    }
  };

  const activeCount = countActive(pattern);
  const presetOptions =
    preset === "custom"
      ? [{ value: "custom", label: "Custom" }, ...PRESET_OPTIONS]
      : PRESET_OPTIONS;
  const hasPattern = activeCount > 0;

  return (
    <div className="w-body">
      <div className="drum-toolbar">
        <Select
          value={preset}
          onChange={applyPreset}
          options={presetOptions}
          ariaLabel="Groove preset"
          size="sm"
          minWidth={150}
        />
        <button
          type="button"
          className="w-chip sm"
          onClick={randomize}
          title="Generate a random groove"
        >
          <Shuffle size={12} />
          Dice
        </button>
        <button
          type="button"
          className="w-chip sm"
          onClick={clearPattern}
          disabled={activeCount === 0}
        >
          <RotateCcw size={12} />
          Clear
        </button>
      </div>

      <div className="drum-sequencer" role="grid" aria-label="16-step drum sequencer">
        <div className="drum-row drum-head" aria-hidden="true">
          <span className="drum-label" />
          {Array.from({ length: STEPS }, (_, step) => (
            <span
              key={step}
              className={`drum-beat-num ${step % 4 === 0 ? "strong" : ""}`}
            >
              {step % 4 === 0 ? step / 4 + 1 : "·"}
            </span>
          ))}
        </div>
        {TRACKS.map((track) => (
          <div className="drum-row" key={track.id} role="row">
            <span className="drum-label" style={{ "--track-color": track.color }}>
              {track.label}
            </span>
            {Array.from({ length: STEPS }, (_, step) => {
              const active = Boolean(pattern[track.id]?.[step]);
              return (
                <button
                  key={step}
                  type="button"
                  className={[
                    "drum-cell",
                    active ? "on" : "",
                    currentStep === step ? "current" : "",
                    step % 4 === 0 ? "bar-start" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ "--track-color": track.color }}
                  aria-label={`${track.label} step ${step + 1}`}
                  aria-pressed={active}
                  onClick={() => toggleCell(track.id, step)}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="drum-footer">
        <Slider
          label="Tempo"
          value={bpm}
          min={50}
          max={200}
          step={1}
          onChange={setBpm}
          format={(value) => `${value} BPM`}
          ariaLabel="Drum machine tempo"
        />
        <div className="drum-sliders">
          <Slider
            label="Swing"
            value={swing}
            min={0}
            max={70}
            step={1}
            onChange={setSwing}
            format={(value) => `${value}%`}
            ariaLabel="Swing amount"
          />
          <Slider
            label="Volume"
            value={volume}
            min={0}
            max={100}
            step={1}
            onChange={setVolume}
            format={(value) => `${value}%`}
            ariaLabel="Drum machine volume"
          />
        </div>
      </div>

      <div className="w-row" style={{ gap: 8 }}>
        <Button
          variant={isPlaying ? "clay" : "primary"}
          size="lg"
          grow
          onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
        >
          {isPlaying ? <Square size={16} /> : <Play size={16} />}
          {isPlaying ? "Stop groove" : "Play groove"}
        </Button>
        <Button variant="soft" size="lg" onClick={stopPlayback} disabled={!isPlaying}>
          Reset
        </Button>
      </div>

      <div className="drum-transfer-row">
        <button
          type="button"
          className="w-chip sm"
          onClick={() => transferTo("looper")}
          disabled={!hasPattern || Boolean(transferring)}
          title="Render this groove and add it as a loop layer"
        >
          <Layers size={12} />
          {transferring === "looper" ? "Rendering…" : "Send to Looper"}
        </button>
        <button
          type="button"
          className="w-chip sm"
          onClick={() => transferTo("recorder")}
          disabled={!hasPattern || Boolean(transferring)}
          title="Render this groove and add it as a recording take"
        >
          <Mic size={12} />
          {transferring === "recorder" ? "Rendering…" : "Send to Recorder"}
        </button>
      </div>
    </div>
  );
}
