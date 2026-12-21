import React from "react";
import { WidgetActivityContext } from "./activityContext";

/** Wraps a widget instance so its live state can be reported to the app. */
export function WidgetActivityProvider({ widgetId, children }) {
  return (
    <WidgetActivityContext.Provider value={widgetId}>
      {children}
    </WidgetActivityContext.Provider>
  );
}
