import { useContext, useEffect } from "react";
import { WidgetActivityContext } from "../context/activityContext";
import {
  clearWidgetActivity,
  setWidgetActivity,
} from "../lib/widgetActivity";

/**
 * Called by widgets that have an active process or audio state.
 * `running`: a process is active (metronome, timer, game, recording, mic...).
 * `sound`: the widget is currently producing or handling audio.
 */
export function useWidgetActivity({ running = false, sound = false } = {}) {
  const widgetId = useContext(WidgetActivityContext);

  useEffect(() => {
    if (!widgetId) return undefined;
    return () => clearWidgetActivity(widgetId);
  }, [widgetId]);

  useEffect(() => {
    if (!widgetId) return;
    setWidgetActivity(widgetId, { running, sound });
  }, [widgetId, running, sound]);
}
