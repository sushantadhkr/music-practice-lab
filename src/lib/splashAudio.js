import { getAudioContext } from "./audio";

// A quiet, warm open-ninth chime for the splash screen. Notes are staggered
// slightly so it feels like a soft brush across muted strings rather than a
// notification beep.
const CHIME_NOTES = [
  { freq: 146.83, type: "sine", gain: 0.034, dur: 3.4, delay: 0 },
  { freq: 293.66, type: "triangle", gain: 0.042, dur: 3.0, delay: 0.01 },
  { freq: 440.0, type: "sine", gain: 0.032, dur: 2.8, delay: 0.09 },
  { freq: 659.25, type: "sine", gain: 0.026, dur: 2.5, delay: 0.18 },
  { freq: 987.77, type: "sine", gain: 0.01, dur: 1.7, delay: 0.3 },
];

let lastPlayedAt = 0;

export function tryPlaySplashChime(shouldPlay = () => true) {
  if (typeof window === "undefined") return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "running") {
    if (shouldPlay()) playSplashChime();
    return;
  }
  ctx
    .resume()
    .then(() => {
      if (ctx.state === "running" && shouldPlay()) playSplashChime();
    })
    .catch(() => {});
}

export function playSplashChime() {
  if (typeof window === "undefined") return;
  const nowMs = Date.now();
  if (nowMs - lastPlayedAt < 1200) return;
  lastPlayedAt = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const master = ctx.createGain();
  // Quiet, atelier-level chime: 25% softer than the initial pass.
  master.gain.value = 0.675;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 2100;
  filter.Q.value = 0.5;
  filter.connect(master);
  master.connect(ctx.destination);

  const startAt = ctx.currentTime + 0.04;
  let remaining = CHIME_NOTES.length;

  CHIME_NOTES.forEach((note) => {
    const when = startAt + note.delay;
    const osc = ctx.createOscillator();
    const partial = ctx.createOscillator();
    const oscGain = ctx.createGain();
    const partialGain = ctx.createGain();

    osc.type = note.type;
    osc.frequency.setValueAtTime(note.freq, when);
    partial.type = "sine";
    partial.frequency.setValueAtTime(note.freq * 2, when);
    partial.detune.setValueAtTime(4, when);

    oscGain.gain.setValueAtTime(0.0001, when);
    oscGain.gain.exponentialRampToValueAtTime(note.gain, when + 0.045);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, when + note.dur);

    partialGain.gain.setValueAtTime(0.0001, when);
    partialGain.gain.exponentialRampToValueAtTime(note.gain * 0.18, when + 0.03);
    partialGain.gain.exponentialRampToValueAtTime(0.0001, when + note.dur * 0.55);

    osc.connect(oscGain);
    partial.connect(partialGain);
    oscGain.connect(filter);
    partialGain.connect(filter);

    osc.start(when);
    partial.start(when);
    osc.stop(when + note.dur + 0.08);
    partial.stop(when + note.dur + 0.08);

    let mainDone = false;
    let partialDone = false;
    const cleanupLocal = () => {
      if (!mainDone || !partialDone) return;
      try {
        oscGain.disconnect();
        partialGain.disconnect();
      } catch {
        // already disconnected
      }
    };
    partial.onended = () => {
      partialDone = true;
      cleanupLocal();
    };
    osc.onended = () => {
      mainDone = true;
      cleanupLocal();
      remaining -= 1;
      if (remaining <= 0) {
        try {
          master.disconnect();
          filter.disconnect();
        } catch {
          // already disconnected
        }
      }
    };
  });
}
