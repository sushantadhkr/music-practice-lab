import { mtof } from "./music";

let audioCtx = null;
let droneNodes = null;

export function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function createVoice(ctx, frequency, instrumentKey, when, duration) {
  const isBass = instrumentKey === "bass";
  const isPiano = instrumentKey === "piano";
  const isUke = instrumentKey === "ukulele" || instrumentKey === "mandolin";

  const output = ctx.createGain();
  output.connect(ctx.destination);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = isBass ? 650 : isPiano ? 2600 : isUke ? 3200 : 2400;
  filter.Q.value = isPiano ? 0.4 : 1.2;
  filter.connect(output);

  const oscillators = [];

  const addOsc = (type, gainValue, detune = 0) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, when);
    osc.detune.setValueAtTime(detune, when);
    gain.gain.setValueAtTime(gainValue, when);
    osc.connect(gain);
    gain.connect(filter);
    osc.start(when);
    osc.stop(when + duration + 0.05);
    oscillators.push(osc);
  };

  if (isPiano) {
    addOsc("triangle", 0.75, 0);
    addOsc("sine", 0.35, 0);
    addOsc("sine", 0.12, 1200); // a little brightness on the attack
  } else if (isBass) {
    addOsc("triangle", 0.8, 0);
    addOsc("sine", 0.45, 0);
  } else {
    addOsc("triangle", 0.75, 0);
    addOsc("sawtooth", isUke ? 0.2 : 0.16, 4);
    if (isUke) addOsc("sine", 0.2, 1200);
  }

  const now = when;
  const attack = isPiano ? 0.008 : 0.006;
  const peak = isPiano ? 0.16 : isBass ? 0.24 : 0.17;
  output.gain.setValueAtTime(0.0001, now);
  output.gain.exponentialRampToValueAtTime(peak, now + attack);
  output.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  filter.frequency.setValueAtTime(
    isBass ? 900 : isPiano ? 4200 : isUke ? 4800 : 3600,
    now,
  );
  filter.frequency.exponentialRampToValueAtTime(
    isBass ? 220 : isPiano ? 900 : 700,
    now + duration,
  );

  const last = oscillators[oscillators.length - 1];
  last.onended = () => {
    try {
      filter.disconnect();
      output.disconnect();
    } catch {
      // already disconnected
    }
  };
}

export function playMidiNote(midi, instrumentKey = "guitar", options = {}) {
  if (!Number.isFinite(midi)) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const { when = ctx.currentTime, duration } = options;
  const noteDuration =
    duration ??
    (instrumentKey === "bass"
      ? 1.4
      : instrumentKey === "piano"
        ? 1.8
        : instrumentKey === "ukulele" || instrumentKey === "mandolin"
          ? 0.9
          : 1.25);
  const startAt = Math.max(when, ctx.currentTime);
  createVoice(ctx, mtof(midi), instrumentKey, startAt, noteDuration);
}

export function playChord(midis, instrumentKey = "guitar", strumMs = 100) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const notes = (midis || []).filter((midi) => Number.isFinite(midi));
  const start = ctx.currentTime + 0.02;
  notes.forEach((midi, index) => {
    playMidiNote(midi, instrumentKey, {
      when: start + (index * strumMs) / 1000,
      duration: instrumentKey === "bass" ? 1.5 : 1.2,
    });
  });
}

export function stopDrone() {
  if (!droneNodes) return;
  const { ctx, gain, oscillators } = droneNodes;
  droneNodes = null;
  try {
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    oscillators.forEach((osc) => {
      try {
        osc.stop(now + 0.16);
      } catch {
        // already stopped
      }
    });
  } catch {
    // node already stopped
  }
}

export function startDrone(midi) {
  if (!Number.isFinite(midi)) return;
  stopDrone();
  const ctx = getAudioContext();
  if (!ctx) return;
  const rootFrequency = mtof(midi);
  const gain = ctx.createGain();
  const levels = [0.36, 0.28, 0.2];
  const frequencies = [rootFrequency, rootFrequency * 2, rootFrequency * 4];

  const oscillators = [];
  frequencies.forEach((frequency, index) => {
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    oscGain.gain.value = levels[index];
    osc.connect(oscGain);
    oscGain.connect(gain);
    osc.start();
    oscillators.push(osc);
  });

  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + 0.1);
  droneNodes = { ctx, gain, oscillators };

  const lastOsc = oscillators[oscillators.length - 1];
  lastOsc.onended = () => {
    try {
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}
