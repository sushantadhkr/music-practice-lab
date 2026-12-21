import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "../ui/Button";
import Stepper from "../ui/Stepper";
import { getAudioContext } from "../../lib/audio";
import { useHotkey } from "../../hooks/useHotkey";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const PRESETS = [1, 5, 10, 15, 25];
const RING_RADIUS = 84;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function playChime() {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = [880, 1108.73, 1318.51];
  const start = ctx.currentTime + 0.03;
  notes.forEach((freq, index) => {
    const at = start + index * 0.16;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.6);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  });
}

const sanitize = (value, max) => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, n));
};

export default function Timer({
  hour: hourProp,
  min: minProp,
  sec: secProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [hour, setHour] = useState(() => sanitize(hourProp ?? 0, 23));
  const [min, setMin] = useState(() => sanitize(minProp ?? 0, 59));
  const [sec, setSec] = useState(() => sanitize(secProp ?? 0, 59));
  const [phase, setPhase] = useState("idle"); // idle | running | paused | finished
  const [remainingMs, setRemainingMs] = useState(
    () => ((sanitize(hourProp ?? 0, 23) * 3600 + sanitize(minProp ?? 0, 59) * 60 + sanitize(secProp ?? 0, 59)) * 1000),
  );
  const endAtRef = useRef(0);
  const chimedRef = useRef(false);
  useWidgetActivity({ running: phase === "running" });

  const totalMs = (hour * 3600 + min * 60 + sec) * 1000;
  const totalSeconds = hour * 3600 + min * 60 + sec;

  useEffect(() => {
    onUpdateWidgetProps?.({ hour, min, sec });
  }, [hour, min, sec, onUpdateWidgetProps]);

  useEffect(() => {
    if (phase !== "running") return undefined;
    let rafId = 0;
    const tick = () => {
      const now = performance.now();
      const rem = Math.max(0, endAtRef.current - now);
      setRemainingMs(rem);
      if (rem <= 0) {
        if (!chimedRef.current) {
          chimedRef.current = true;
          setPhase("finished");
          playChime();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  const setPreset = (minutes) => {
    setHour(0);
    setMin(minutes);
    setSec(0);
    setPhase("idle");
    setRemainingMs(minutes * 60 * 1000);
    chimedRef.current = false;
  };

  const startOrResume = () => {
    if (phase === "running") return;
    if (phase === "paused" && remainingMs > 0) {
      endAtRef.current = performance.now() + remainingMs;
      setPhase("running");
      return;
    }
    if (totalMs <= 0) return;
    chimedRef.current = false;
    endAtRef.current = performance.now() + totalMs;
    setRemainingMs(totalMs);
    setPhase("running");
  };

  const pause = () => {
    if (phase !== "running") return;
    const rem = Math.max(0, endAtRef.current - performance.now());
    if (rem <= 0) {
      setRemainingMs(0);
      setPhase("finished");
      return;
    }
    setRemainingMs(rem);
    setPhase("paused");
  };

  const reset = () => {
    setPhase("idle");
    setRemainingMs(totalMs);
    chimedRef.current = false;
  };

  const toggleFromHotkey = () => {
    if (phase === "running") pause();
    else startOrResume();
  };

  useHotkey("t", toggleFromHotkey, { enabled: hotkeyOwner !== false });

  const handleHour = (value) => {
    const next = sanitize(value, 23);
    setHour(next);
    if (phase !== "running" && phase !== "paused") {
      setPhase("idle");
      setRemainingMs((next * 3600 + min * 60 + sec) * 1000);
    }
  };
  const handleMin = (value) => {
    const next = sanitize(value, 59);
    setMin(next);
    if (phase !== "running" && phase !== "paused") {
      setPhase("idle");
      setRemainingMs((hour * 3600 + next * 60 + sec) * 1000);
    }
  };
  const handleSec = (value) => {
    const next = sanitize(value, 59);
    setSec(next);
    if (phase !== "running" && phase !== "paused") {
      setPhase("idle");
      setRemainingMs((hour * 3600 + min * 60 + next) * 1000);
    }
  };

  const inputsLocked = phase === "running" || phase === "paused";
  const effectiveRemainingMs = phase === "idle" ? totalMs : remainingMs;
  const displaySeconds =
    phase === "idle" ? totalSeconds : Math.ceil(effectiveRemainingMs / 1000);
  const fraction =
    totalMs > 0 ? Math.max(0, Math.min(1, effectiveRemainingMs / totalMs)) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - fraction);
  const stateLabel = {
    idle: "Ready",
    running: "Focus",
    paused: "Paused",
    finished: "Time's up",
  }[phase];

  return (
    <div className="w-body">
      <div className={`timer-ring-wrap ${phase === "finished" ? "finished" : ""}`}>
        <svg className="timer-ring" viewBox="0 0 190 190" aria-hidden="true">
          <circle className="timer-ring-bg" cx="95" cy="95" r={RING_RADIUS} />
          <circle
            className="timer-ring-fg"
            cx="95"
            cy="95"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="timer-ring-text">
          <span className="timer-time w-display">{formatClock(displaySeconds)}</span>
          <span className="timer-state">{stateLabel}</span>
        </div>
      </div>

      <div className="timer-presets">
        {PRESETS.map((minutes) => {
          const active =
            hour === 0 && min === minutes && sec === 0 && phase === "idle";
          return (
            <button
              key={minutes}
              type="button"
              className={`w-chip sm ${active ? "on" : ""}`}
              onClick={() => setPreset(minutes)}
              title={`Set ${minutes} minute timer`}
            >
              {minutes}m
            </button>
          );
        })}
      </div>

      <div className="timer-inputs">
        <div className="timer-input-col">
          <Stepper
            size="sm"
            value={hour}
            min={0}
            max={23}
            onChange={handleHour}
            format={(value) => String(value).padStart(2, "0")}
            ariaLabel="Hours"
            disabled={inputsLocked}
          />
          <span>Hrs</span>
        </div>
        <div className="timer-input-col">
          <Stepper
            size="sm"
            value={min}
            min={0}
            max={59}
            onChange={handleMin}
            format={(value) => String(value).padStart(2, "0")}
            ariaLabel="Minutes"
            disabled={inputsLocked}
          />
          <span>Min</span>
        </div>
        <div className="timer-input-col">
          <Stepper
            size="sm"
            value={sec}
            min={0}
            max={59}
            onChange={handleSec}
            format={(value) => String(value).padStart(2, "0")}
            ariaLabel="Seconds"
            disabled={inputsLocked}
          />
          <span>Sec</span>
        </div>
      </div>

      <div className="w-row" style={{ gap: 8 }}>
        <Button
          variant={phase === "running" ? "clay" : "primary"}
          size="lg"
          grow
          onClick={phase === "running" ? pause : startOrResume}
          disabled={phase === "idle" && totalMs <= 0}
        >
          {phase === "running" ? <Pause size={17} /> : <Play size={17} />}
          {phase === "running"
            ? "Pause"
            : phase === "paused"
              ? "Resume"
              : phase === "finished"
                ? "Start again"
                : "Start"}
        </Button>
        <Button
          variant="soft"
          size="lg"
          iconOnly
          onClick={reset}
          disabled={phase === "idle"}
          aria-label="Reset timer"
          title="Reset"
        >
          <RotateCcw size={17} />
        </Button>
      </div>
    </div>
  );
}
