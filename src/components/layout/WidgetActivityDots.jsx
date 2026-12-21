import React, { useSyncExternalStore } from "react";
import {
  getWidgetActivity,
  getWidgetActivityVersion,
  subscribeWidgetActivity,
} from "../../lib/widgetActivity";

/** Small live status dots for a widget header (running / producing sound). */
export default function WidgetActivityDots({ widgetId }) {
  useSyncExternalStore(
    subscribeWidgetActivity,
    getWidgetActivityVersion,
    getWidgetActivityVersion,
  );
  const { running, sound } = getWidgetActivity(widgetId);
  if (!running && !sound) return null;

  const label = [running ? "Running" : "", sound ? "Sound on" : ""]
    .filter(Boolean)
    .join(", ");

  return (
    <span className="widget-activity" role="status" aria-label={label} title={label}>
      {running ? (
        <span className="widget-activity-dot running" aria-hidden="true" />
      ) : null}
      {sound ? (
        <span className="widget-activity-dot sound" aria-hidden="true" />
      ) : null}
    </span>
  );
}
