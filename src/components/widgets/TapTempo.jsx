import React, { useEffect, useRef, useState } from "react";
import { RotateCcw, Send } from "lucide-react";
import { Button } from "../ui/Button";
import Slider from "../ui/Slider";
import { toast } from "../../lib/toast";
import { clampBpm as clampTempo, tempoName } from "../../lib/tempo";

const clampBpm = (value) => clampTempo(value, 20, 300);

export default function TapTempo({ bpm: bpmProp, onUpdateWidgetProps, widgetId }) {
  const [bpm, setBpm] = useState(() => {
    const n = Number(bpmProp);
    return Number.isFinite(n) ? clampBpm(n) : 120;
  });
  const [tapCount, setTapCount] = useState(0);
  const [pulsing, setPulsing] = useState(false);
  const timesRef = useRef([]);
  const flashTimerRef = useRef(null);
  const resetTimerRef = useRef(null);

  useEffect(() => {
    onUpdateWidgetProps?.({ bpm });
  }, [bpm, onUpdateWidgetProps]);

  useEffect(
    () => () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    [],
  );

  const handleTap = () => {
    const now = performance.now();
    const prev = timesRef.current;
    const recent =
      prev.length > 0 && now - prev[prev.length - 1] > 2500 ? [] : prev;
    const next = [...recent, now].slice(-8);
    timesRef.current = next;
    setTapCount(next.length);

    if (next.length >= 2) {
      let total = 0;
      for (let i = 1; i < next.length; i++) total += next[i] - next[i - 1];
      const avg = total / (next.length - 1);
      if (avg > 0) setBpm(clampBpm(60000 / avg));
    }

    setPulsing(false);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setPulsing(true);
      flashTimerRef.current = setTimeout(() => setPulsing(false), 140);
    }, 0);

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => {
      timesRef.current = [];
      setTapCount(0);
    }, 2600);
  };

  const handleReset = () => {
    timesRef.current = [];
    setTapCount(0);
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
  };

  const handleSend = () => {
    window.dispatchEvent(
      new CustomEvent("mpl:set-bpm", { detail: { bpm, source: widgetId } }),
    );
    toast(`Sending ${bpm} BPM to the metronome…`);
  };

  const dots = Array.from({ length: 8 }, (_, index) => index < tapCount);

  return (
    <div className="w-body w-center">
      <div style={{ textAlign: "center" }}>
        <div className="w-display" style={{ fontSize: 44, lineHeight: 1 }}>
          {bpm}
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--muted)", marginLeft: 5 }}>
            BPM
          </span>
        </div>
        <div className="w-help" style={{ marginTop: 3, fontWeight: 700 }}>
          {tempoName(bpm)}
        </div>
      </div>

      <div className="tap-pad-wrap">
        <button
          type="button"
          className={`tap-pad ${pulsing ? "pulse" : ""}`}
          onClick={handleTap}
          aria-label="Tap tempo"
        >
          <span className="tap-pad-label">Tap</span>
          <strong>{tapCount > 0 ? `${tapCount} tap${tapCount === 1 ? "" : "s"}` : "Start"}</strong>
        </button>
        <div className="tap-pads-row" aria-hidden="true">
          {dots.map((on, index) => (
            <span key={index} className={`tap-pad-dot ${on ? "on" : ""}`} />
          ))}
        </div>
      </div>

      <Slider
        label="Fine tune"
        value={bpm}
        min={20}
        max={300}
        step={1}
        onChange={(value) => setBpm(clampBpm(value))}
        format={(value) => `${value} BPM`}
        ariaLabel="Tempo"
      />

      <div className="w-row" style={{ width: "100%" }}>
        <Button variant="soft" grow onClick={handleReset} disabled={tapCount === 0}>
          <RotateCcw size={15} />
          Reset taps
        </Button>
        <Button variant="primary" grow onClick={handleSend}>
          <Send size={15} />
          Send to metronome
        </Button>
      </div>
      <p className="w-help" style={{ margin: 0 }}>
        Tap a few times in a steady pulse. Taps reset after a short pause.
      </p>
    </div>
  );
}
