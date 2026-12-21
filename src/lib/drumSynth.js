import { encodeWav } from "./media";

export const STEPS = 16;
export const TRACKS = [
  { id: "kick", label: "Kick", color: "#d68f74" },
  { id: "snare", label: "Snare", color: "#f0d48a" },
  { id: "hat", label: "Hat", color: "#a9c3aa" },
  { id: "clap", label: "Clap", color: "#d6cbea" },
];

export const emptyPattern = () =>
  Object.fromEntries(TRACKS.map((track) => [track.id, Array(STEPS).fill(false)]));

export const PRESETS = {
  "Boom Bap": {
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  "Four on the Floor": {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  },
  "Trap Hats": {
    kick: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    hat: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
  },
  Breakbeat: {
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
};

export const PRESET_OPTIONS = [
  ...Object.keys(PRESETS).map((name) => ({ value: name, label: name })),
  { value: "empty", label: "Empty pattern" },
];

export function normalizePattern(raw) {
  const pattern = emptyPattern();
  if (!raw || typeof raw !== "object") return pattern;
  for (const track of TRACKS) {
    const source = raw[track.id];
    if (Array.isArray(source)) {
      for (let i = 0; i < STEPS; i += 1) {
        pattern[track.id][i] = Boolean(source[i]);
      }
    }
  }
  return pattern;
}

export function countActive(pattern) {
  return TRACKS.reduce(
    (sum, track) => sum + (pattern[track.id] || []).filter(Boolean).length,
    0,
  );
}

export function createNoiseBuffer(ctx) {
  const length = Math.floor(ctx.sampleRate * 0.6);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function scheduleKick(ctx, time, master) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(150, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.14);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.95, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
  osc.connect(gain);
  gain.connect(master);
  osc.start(time);
  osc.stop(time + 0.3);
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}

export function scheduleSnare(ctx, time, master, noiseBuffer) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 1100;
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, time);
  noiseGain.gain.exponentialRampToValueAtTime(0.42, time + 0.004);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
  noise.connect(highpass);
  highpass.connect(noiseGain);
  noiseGain.connect(master);
  noise.start(time);
  noise.stop(time + 0.2);

  const osc = ctx.createOscillator();
  const toneGain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(195, time);
  osc.frequency.exponentialRampToValueAtTime(120, time + 0.08);
  toneGain.gain.setValueAtTime(0.0001, time);
  toneGain.gain.exponentialRampToValueAtTime(0.34, time + 0.004);
  toneGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
  osc.connect(toneGain);
  toneGain.connect(master);
  osc.start(time);
  osc.stop(time + 0.14);
  osc.onended = () => {
    try {
      noise.disconnect();
      highpass.disconnect();
      noiseGain.disconnect();
      osc.disconnect();
      toneGain.disconnect();
    } catch {
      // ignore
    }
  };
}

export function scheduleHat(ctx, time, master, noiseBuffer) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 7200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.18, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  noise.connect(highpass);
  highpass.connect(gain);
  gain.connect(master);
  noise.start(time);
  noise.stop(time + 0.07);
  noise.onended = () => {
    try {
      noise.disconnect();
      highpass.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };
}

export function scheduleClap(ctx, time, master, noiseBuffer) {
  [0, 0.016, 0.032].forEach((offset, index) => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.value = 1400;
    bandpass.Q.value = 0.8;
    const gain = ctx.createGain();
    const start = time + offset;
    const level = index === 2 ? 0.3 : 0.16;
    const decay = index === 2 ? 0.16 : 0.045;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    noise.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(master);
    noise.start(start);
    noise.stop(start + decay + 0.02);
    noise.onended = () => {
      try {
        noise.disconnect();
        bandpass.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  });
}

export const PLAYERS = {
  kick: scheduleKick,
  snare: scheduleSnare,
  hat: scheduleHat,
  clap: scheduleClap,
};

/**
 * Render the current pattern to a seamless one-bar WAV loop offline. Used when
 * transferring a groove to the Looper or Recording widgets.
 */
export async function renderDrumPatternToWav(pattern, options = {}) {
  const Ctor =
    typeof window !== "undefined" &&
    (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!Ctor) throw new Error("Offline audio rendering is not supported.");
  const safePattern = normalizePattern(pattern);
  if (countActive(safePattern) === 0) {
    throw new Error("Add at least one drum hit before transferring.");
  }
  const bpm = Math.min(200, Math.max(40, Number(options.bpm) || 96));
  const swing = Math.min(70, Math.max(0, Number(options.swing) || 0));
  const volume = Math.min(100, Math.max(0, Number(options.volume ?? 75)));
  const bars = Math.max(1, Math.min(4, Math.round(Number(options.bars) || 1)));
  const stepDur = 60 / bpm / 4;
  const swingOffset = stepDur * (swing / 100) * 0.6;
  const steps = STEPS * bars;
  // Exact loop length keeps the transferred loop seamless when repeated.
  const duration = steps * stepDur;
  const sampleRate = 44100;
  const frames = Math.max(1, Math.ceil(duration * sampleRate));
  const offline = new Ctor(2, frames, sampleRate);

  const master = offline.createGain();
  master.gain.value = (volume / 100) * 0.7;
  master.connect(offline.destination);
  const noiseBuffer = createNoiseBuffer(offline);

  for (let index = 0; index < steps; index += 1) {
    const step = index % STEPS;
    const time = index * stepDur + (step % 2 === 1 ? swingOffset : 0);
    for (const track of TRACKS) {
      if (!safePattern[track.id]?.[step]) continue;
      try {
        PLAYERS[track.id](offline, time, master, noiseBuffer);
      } catch {
        // Skip a voice if scheduling fails.
      }
    }
  }

  const rendered = await offline.startRendering();
  return {
    blob: encodeWav(rendered),
    mime: "audio/wav",
    duration,
    bars,
  };
}
