import React, { useCallback, useEffect, useRef, useState } from "react";
import { Flag, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "../ui/Button";
import { formatStopwatch } from "../../lib/media";
import { useHotkey } from "../../hooks/useHotkey";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

export default function Stopwatch({
  seconds: secondsProp,
  isActive: isActiveProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const initialMs = Number.isFinite(Number(secondsProp))
    ? Math.max(0, Number(secondsProp) * 1000)
    : 0;
  const [elapsedMs, setElapsedMs] = useState(initialMs);
  const [isActive, setIsActive] = useState(Boolean(isActiveProp));
  const [laps, setLaps] = useState([]);
  useWidgetActivity({ running: isActive });

  const accumulatedRef = useRef(initialMs);
  const elapsedRef = useRef(initialMs);
  const startRef = useRef(null);
  const lastPersistRef = useRef(0);
  const lapCounterRef = useRef(0);
  const lastLapTotalRef = useRef(0);

  const persist = useCallback(
    (ms, active) => {
      onUpdateWidgetProps?.({ seconds: ms / 1000, isActive: active });
    },
    [onUpdateWidgetProps],
  );

  useEffect(() => {
    if (!isActive) return undefined;
    startRef.current = performance.now() - accumulatedRef.current;
    let rafId = 0;
    const tick = (now) => {
      const elapsed = Math.max(0, now - startRef.current);
      elapsedRef.current = elapsed;
      setElapsedMs(elapsed);
      if (now - lastPersistRef.current > 800) {
        lastPersistRef.current = now;
        persist(elapsed, true);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isActive, persist]);

  const handleToggle = () => {
    if (isActive) {
      const current = Math.max(0, performance.now() - startRef.current);
      elapsedRef.current = current;
      accumulatedRef.current = current;
      setElapsedMs(current);
      setIsActive(false);
      setLaps((prev) => prev);
      persist(current, false);
    } else {
      accumulatedRef.current = elapsedRef.current;
      setIsActive(true);
      persist(elapsedRef.current, true);
    }
  };

  useHotkey("s", handleToggle, { enabled: hotkeyOwner !== false });

  const handleLap = () => {
    if (!isActive) return;
    const total = Math.max(0, performance.now() - startRef.current);
    const split = Math.max(0, total - lastLapTotalRef.current);
    lastLapTotalRef.current = total;
    lapCounterRef.current += 1;
    setLaps((prev) => [
      { id: lapCounterRef.current, index: lapCounterRef.current, split, total },
      ...prev,
    ]);
  };

  const handleReset = () => {
    setIsActive(false);
    elapsedRef.current = 0;
    accumulatedRef.current = 0;
    lastLapTotalRef.current = 0;
    lapCounterRef.current = 0;
    setElapsedMs(0);
    setLaps([]);
    persist(0, false);
  };

  const bestWorst = (() => {
    if (laps.length < 2) return { bestId: null, worstId: null };
    let best = laps[0];
    let worst = laps[0];
    for (const lap of laps) {
      if (lap.split < best.split) best = lap;
      if (lap.split > worst.split) worst = lap;
    }
    if (best.id === worst.id) return { bestId: null, worstId: null };
    return { bestId: best.id, worstId: worst.id };
  })();

  const hasStarted = elapsedMs > 0 || isActive;
  const showHours = elapsedMs >= 3600000;

  return (
    <div className="w-body">
      <div className={`stopwatch-display w-display ${showHours ? "hours" : ""}`}>
        {formatStopwatch(elapsedMs)}
      </div>

      <div className="w-row" style={{ gap: 8 }}>
        <Button
          variant={isActive ? "clay" : "primary"}
          size="lg"
          grow
          onClick={handleToggle}
        >
          {isActive ? <Pause size={17} /> : <Play size={17} />}
          {isActive ? "Pause" : hasStarted ? "Resume" : "Start"}
        </Button>
        <Button variant="soft" size="lg" onClick={handleLap} disabled={!isActive}>
          <Flag size={16} />
          Lap
        </Button>
        <Button
          variant="soft"
          size="lg"
          iconOnly
          onClick={handleReset}
          disabled={!hasStarted && laps.length === 0}
          aria-label="Reset stopwatch"
          title="Reset"
        >
          <RotateCcw size={17} />
        </Button>
      </div>

      {laps.length > 0 ? (
        <div className="lap-list">
          {laps.map((lap) => {
            const isBest = lap.id === bestWorst.bestId;
            const isWorst = lap.id === bestWorst.worstId;
            return (
              <div
                key={lap.id}
                className={`lap-row ${isBest ? "best" : ""} ${isWorst ? "worst" : ""}`}
              >
                <span className="lap-label">
                  Lap {lap.index}
                  {isBest ? " · best" : isWorst ? " · slowest" : ""}
                </span>
                <span className="lap-split">+{formatStopwatch(lap.split)}</span>
                <span>{formatStopwatch(lap.total)}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="w-help" style={{ textAlign: "center", margin: 0 }}>
          Press <strong>S</strong> to start or pause. Add laps to compare splits.
        </p>
      )}
    </div>
  );
}
