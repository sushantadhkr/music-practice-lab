// Lightweight cross-widget event bus used by features such as sending a
// drum-machine groove to the Looper or Recording widget.

const channels = new Map();

function listenersFor(channel) {
  if (!channels.has(channel)) channels.set(channel, new Set());
  return channels.get(channel);
}

/** Subscribe a widget to a channel. Returns an unsubscribe function. */
export function onWidgetEvent(channel, handler) {
  const set = listenersFor(channel);
  set.add(handler);
  return () => {
    set.delete(handler);
    if (set.size === 0) channels.delete(channel);
  };
}

/** Whether at least one widget is currently listening on a channel. */
export function hasWidgetListener(channel) {
  return (channels.get(channel)?.size || 0) > 0;
}

/**
 * Deliver a payload to every listener on a channel. Returns true when at least
 * one listener accepted the payload.
 */
export function emitWidgetEvent(channel, payload) {
  const set = channels.get(channel);
  if (!set || set.size === 0) return false;
  let accepted = false;
  set.forEach((handler) => {
    try {
      if (handler(payload) !== false) accepted = true;
    } catch (error) {
      console.error(`Widget event handler failed on "${channel}":`, error);
    }
  });
  return accepted;
}
