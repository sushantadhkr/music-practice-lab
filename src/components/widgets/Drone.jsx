import React, { useCallback, useEffect, useRef, useState } from "react";
import { Power } from "lucide-react";
import Select from "../ui/Select";
import Segmented from "../ui/Segmented";
import Slider from "../ui/Slider";
import { getAudioContext } from "../../lib/audio";
import { mtof, SHARP_NAMES } from "../../lib/music";
import { toast } from "../../lib/toast";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const WAVEFORMS = [
  { value: "sine", label: "Sin" },
  { value: "triangle", label: "Tri" },
  { value: "sawtooth", label: "Saw" },
  { value: "square", label: "Sqr" },
];
const VALID_WAVES = new Set(WAVEFORMS.map((wave) => wave.value));
const NOTE_OPTIONS = SHARP_NAMES.map((name) => ({
  value: name,
  label: name.replace("#", "♯"),
}));
const OCTAVES = [2, 3, 4, 5];

export default function Drone({
  note: noteProp,
  octave: octaveProp,
  volume: volProp,
  waveform: waveProp,
  detuneCents: detuneProp,
  cutoffHz: cutoffProp,
  onUpdateWidgetProps,
}) {
  const [note, setNote] = useState(() => (SHARP_NAMES.includes(noteProp) ? noteProp : "A"));
  const [octave, setOctave] = useState(() => {
    const n = Number(octaveProp);
    return OCTAVES.includes(n) ? n : 3;
  });
  const [volume, setVolume] = useState(() => {
    const n = Number(volProp);
    return Number.isFinite(n) ? Math.min(0.6, Math.max(0, n)) : 0.18;
  });
  const [waveform, setWaveform] = useState(() =>
    VALID_WAVES.has(waveProp) ? waveProp : "sine",
  );
  const [detuneCents, setDetuneCents] = useState(() => {
    const n = Number(detuneProp);
    return Number.isFinite(n) ? Math.min(50, Math.max(-50, n)) : 4;
  });
  const [cutoffHz, setCutoffHz] = useState(() => {
    const n = Number(cutoffProp);
    return Number.isFinite(n) ? Math.min(8000, Math.max(120, n)) : 1200;
  });
  const [isOn, setIsOn] = useState(false);
  useWidgetActivity({ running: isOn, sound: isOn });
  const nodesRef = useRef(null);

  const midi = 12 * (octave + 1) + SHARP_NAMES.indexOf(note);
  const frequency = mtof(midi);

  const disposeNodes = useCallback((fade = false) => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    nodesRef.current = null;
    const { ctx, oscA, oscB, gain, filter } = nodes;
    const now = ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      if (fade) {
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      } else {
        gain.gain.setValueAtTime(0.0001, now);
      }
      const stopAt = fade ? now + 0.16 : now + 0.01;
      try {
        oscA.stop(stopAt);
        oscB.stop(stopAt);
      } catch {
        // already stopped
      }
      if (fade) {
        setTimeout(() => {
          try {
            oscA.disconnect();
            oscB.disconnect();
            gain.disconnect();
            filter.disconnect();
          } catch {
            // ignore
          }
        }, 220);
      } else {
        try {
          oscA.disconnect();
          oscB.disconnect();
          gain.disconnect();
          filter.disconnect();
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const startDrone = useCallback(() => {
    const ctx = getAudioContext();
    if (!ctx) {
      toast("Web Audio is not available in this browser.", "error");
      return false;
    }
    disposeNodes(false);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    oscA.type = waveform;
    oscB.type = waveform;
    const freq = mtof(12 * (octave + 1) + SHARP_NAMES.indexOf(note));
    oscA.frequency.setValueAtTime(freq, ctx.currentTime);
    oscB.frequency.setValueAtTime(freq, ctx.currentTime);
    oscA.detune.setValueAtTime(0, ctx.currentTime);
    oscB.detune.setValueAtTime(detuneCents, ctx.currentTime);

    const mixA = ctx.createGain();
    const mixB = ctx.createGain();
    mixA.gain.value = 0.5;
    mixB.gain.value = 0.5;
    oscA.connect(mixA);
    oscB.connect(mixB);
    mixA.connect(gain);
    mixB.connect(gain);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoffHz, ctx.currentTime);
    filter.Q.value = 0.8;

    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, volume),
      ctx.currentTime + 0.09,
    );

    gain.connect(filter);
    filter.connect(ctx.destination);
    oscA.start();
    oscB.start();

    nodesRef.current = { ctx, oscA, oscB, gain, filter };
    return true;
  }, [cutoffHz, detuneCents, disposeNodes, note, octave, volume, waveform]);

  const togglePower = () => {
    if (isOn) {
      disposeNodes(true);
      setIsOn(false);
    } else if (startDrone()) {
      setIsOn(true);
    }
  };

  // Stop audio on unmount.
  useEffect(
    () => () => {
      disposeNodes(false);
    },
    [disposeNodes],
  );

  // Live parameter updates while the drone is sounding.
  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    const now = nodes.ctx.currentTime;
    nodes.oscA.frequency.setTargetAtTime(frequency, now, 0.015);
    nodes.oscB.frequency.setTargetAtTime(frequency, now, 0.015);
  }, [frequency]);

  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    nodes.oscA.type = waveform;
    nodes.oscB.type = waveform;
  }, [waveform]);

  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    nodes.oscB.detune.setTargetAtTime(detuneCents, nodes.ctx.currentTime, 0.02);
  }, [detuneCents]);

  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    nodes.filter.frequency.setTargetAtTime(cutoffHz, nodes.ctx.currentTime, 0.02);
  }, [cutoffHz]);

  useEffect(() => {
    const nodes = nodesRef.current;
    if (!nodes || !isOn) return;
    nodes.gain.gain.setTargetAtTime(
      Math.max(0.0001, volume),
      nodes.ctx.currentTime,
      0.03,
    );
  }, [volume, isOn]);

  useEffect(() => {
    onUpdateWidgetProps?.({
      note,
      octave,
      volume,
      waveform,
      detuneCents,
      cutoffHz,
    });
  }, [note, octave, volume, waveform, detuneCents, cutoffHz, onUpdateWidgetProps]);

  return (
    <div className="w-body">
      <div className="drone-top">
        <button
          type="button"
          className={`drone-power ${isOn ? "on" : ""}`}
          onClick={togglePower}
          aria-pressed={isOn}
          aria-label={isOn ? "Stop drone" : "Start drone"}
          title={isOn ? "Stop drone" : "Start drone"}
        >
          <Power size={26} strokeWidth={2.4} />
        </button>
        <div className="drone-info">
          <strong>
            {note.replace("#", "♯")}
            {octave}
          </strong>
          <span>
            {frequency.toFixed(1)} Hz · {isOn ? "Sounding" : "Tap power to start"}
          </span>
        </div>
        <div className={`drone-wave-visual ${isOn ? "on" : ""}`} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>

      <div className="w-grid-2">
        <div className="mpl-field">
          <span className="mpl-label">Note</span>
          <Select
            value={note}
            onChange={setNote}
            options={NOTE_OPTIONS}
            ariaLabel="Drone note"
            size="sm"
          />
        </div>
        <div className="mpl-field">
          <span className="mpl-label">Octave</span>
          <Segmented
            options={OCTAVES.map((value) => ({ value, label: String(value) }))}
            value={octave}
            onChange={setOctave}
            ariaLabel="Drone octave"
            size="sm"
          />
        </div>
      </div>

      <div className="mpl-field">
        <span className="mpl-label">Waveform</span>
        <Segmented
          options={WAVEFORMS}
          value={waveform}
          onChange={setWaveform}
          ariaLabel="Waveform"
          size="sm"
        />
      </div>

      <div className="w-panel field w-col" style={{ gap: 10 }}>
        <Slider
          label="Volume"
          value={volume}
          min={0}
          max={0.6}
          step={0.01}
          onChange={setVolume}
          format={(value) => `${Math.round((value / 0.6) * 100)}%`}
          ariaLabel="Drone volume"
        />
        <Slider
          label="Detune"
          value={detuneCents}
          min={-50}
          max={50}
          step={1}
          onChange={setDetuneCents}
          format={(value) => `${value > 0 ? "+" : ""}${value} cents`}
          ariaLabel="Detune cents"
        />
        <Slider
          label="Low-pass cutoff"
          value={cutoffHz}
          min={120}
          max={8000}
          step={20}
          onChange={setCutoffHz}
          format={(value) => `${Math.round(value)} Hz`}
          ariaLabel="Low-pass cutoff"
        />
      </div>
    </div>
  );
}
