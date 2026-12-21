// Small Web Audio helpers for rhythm clicks, reference tones and round buses.

import { getAudioContext } from "./audio";

/**
 * Creates a gain bus for a timed round so every scheduled click/tone can be
 * silenced immediately when the user stops or the widget unmounts.
 */
export function createRoundBus() {
  const ctx = getAudioContext();
  if (!ctx) return null;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  return { ctx, master, closed: false };
}

export function disposeRoundBus(bus) {
  if (!bus || bus.closed) return;
  bus.closed = true;
  try {
    const now = bus.ctx.currentTime;
    bus.master.gain.cancelScheduledValues(now);
    bus.master.gain.setValueAtTime(0.0001, now);
    bus.master.disconnect();
  } catch {
    // already disconnected
  }
}

export function scheduleClick(
  bus,
  when,
  { accent = false, gain = 0.12, frequency } = {},
) {
  if (!bus || bus.closed) return;
  const { ctx, master } = bus;
  const at = Math.max(when, ctx.currentTime);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(frequency ?? (accent ? 1320 : 880), at);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.003);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  osc.connect(env);
  env.connect(master);
  osc.start(at);
  osc.stop(at + 0.08);
  osc.onended = () => {
    try {
      osc.disconnect();
      env.disconnect();
    } catch {
      // already disconnected
    }
  };
}

export function scheduleTone(
  bus,
  when,
  { frequency = 660, gain = 0.12, duration = 0.12, type = "triangle" } = {},
) {
  if (!bus || bus.closed) return;
  const { ctx, master } = bus;
  const at = Math.max(when, ctx.currentTime);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, at);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.04, duration));
  osc.connect(env);
  env.connect(master);
  osc.start(at);
  osc.stop(at + Math.max(0.06, duration) + 0.04);
  osc.onended = () => {
    try {
      osc.disconnect();
      env.disconnect();
    } catch {
      // already disconnected
    }
  };
}
