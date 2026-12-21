// Lightweight activity store for widgets. Widgets publish whether they are
// actively running a process and/or currently producing audio; the widget
// search sheet subscribes to show live "Running" and "Sound" indicators.

const IDLE = Object.freeze({ running: false, sound: false });
const activityById = new Map();
const listeners = new Set();
let version = 0;

function emit() {
  version += 1;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.error("Widget activity listener failed:", error);
    }
  });
}

export function setWidgetActivity(id, next = IDLE) {
  if (!id) return;
  const running = Boolean(next.running);
  const sound = Boolean(next.sound);
  const current = activityById.get(id);
  if (current && current.running === running && current.sound === sound) {
    return;
  }
  if (!running && !sound) {
    if (!activityById.delete(id)) return;
  } else {
    activityById.set(id, Object.freeze({ running, sound }));
  }
  emit();
}

export function clearWidgetActivity(id) {
  if (activityById.delete(id)) emit();
}

export function getWidgetActivity(id) {
  return activityById.get(id) || IDLE;
}

export function subscribeWidgetActivity(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getWidgetActivityVersion() {
  return version;
}
