// Lightweight microphone pitch detection helpers shared by live widgets.

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

/**
 * Monophonic pitch detector based on the normalised square difference
 * function (McLeod Pitch Method), with block downsampling, key-maximum
 * picking and parabolic interpolation. Returns Hz or null for silence/noise.
 */
export function autoCorrelate(buf, sampleRate) {
  const SIZE = buf.length;
  if (!SIZE || !sampleRate) return null;
  let sumSquares = 0;
  for (let i = 0; i < SIZE; i += 1) {
    const value = buf[i];
    sumSquares += value * value;
  }
  const rms = Math.sqrt(sumSquares / SIZE);
  if (rms < 0.004) return null;

  // Average small blocks so the lag search stays cheap on the main thread.
  // 4096 samples @ 44.1 kHz becomes ~1365 samples @ 14.7 kHz (93 ms window).
  const factor = Math.max(1, Math.round(SIZE / 1365));
  const n = Math.floor(SIZE / factor);
  if (n < 128) return null;
  const x = new Float32Array(n);
  let mean = 0;
  for (let i = 0; i < n; i += 1) {
    let block = 0;
    const start = i * factor;
    for (let j = 0; j < factor; j += 1) block += buf[start + j];
    block /= factor;
    x[i] = block;
    mean += block;
  }
  mean /= n;

  const energyPrefix = new Float32Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    x[i] -= mean;
    energyPrefix[i + 1] = energyPrefix[i] + x[i] * x[i];
  }
  if (energyPrefix[n] <= 1e-8) return null;

  const effRate = sampleRate / factor;
  const minFreq = 55;
  const maxFreq = 1600;
  const maxLag = Math.min(
    Math.floor(effRate / minFreq),
    Math.floor(n / 2) - 1,
  );
  const minLag = Math.max(2, Math.floor(effRate / maxFreq));
  const nsdf = new Float32Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const limit = n - lag;
    let corr = 0;
    for (let i = 0; i < limit; i += 1) {
      corr += x[i] * x[i + lag];
    }
    if (corr <= 0) continue;
    const energy1 = energyPrefix[limit];
    const energy2 = energyPrefix[n] - energyPrefix[lag];
    const denom = energy1 + energy2;
    if (denom > 1e-9) nsdf[lag] = (2 * corr) / denom;
  }

  // Start after the first dip below zero to avoid the lag-0 lobe.
  let searchStart = minLag;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    if (nsdf[lag] < 0) {
      searchStart = lag;
      break;
    }
  }

  const peaks = [];
  let globalMax = 0;
  for (let lag = searchStart + 1; lag < maxLag; lag += 1) {
    const value = nsdf[lag];
    if (value > 0 && value >= nsdf[lag - 1] && value >= nsdf[lag + 1]) {
      peaks.push({ lag, value });
      if (value > globalMax) globalMax = value;
    }
  }
  if (!peaks.length || globalMax < 0.35) return null;

  // Prefer the first strong peak (the fundamental period) over later
  // multiples, which avoids dropping the detection by an octave.
  const threshold = globalMax * 0.82;
  const chosen = peaks.find((peak) => peak.value >= threshold) || peaks.reduce(
    (best, peak) => (peak.value > best.value ? peak : best),
    peaks[0],
  );

  let refinedLag = chosen.lag;
  const y1 = nsdf[chosen.lag - 1];
  const y2 = chosen.value;
  const y3 = nsdf[chosen.lag + 1];
  const denom = y1 - 2 * y2 + y3;
  if (Math.abs(denom) > 1e-9) {
    const shift = (y1 - y3) / (2 * denom);
    if (Math.abs(shift) <= 1) refinedLag += shift;
  }

  const freq = effRate / refinedLag;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) return null;
  return freq;
}

export function smoothFrequency(history, newFreq) {
  if (!newFreq) return null;
  const previous = history[history.length - 1];
  if (
    previous &&
    Math.abs(1200 * Math.log2(newFreq / previous)) > 150
  ) {
    history.length = 0;
  }
  history.push(newFreq);
  if (history.length > 5) history.shift();
  if (history.length < 2) return newFreq;
  const sorted = [...history].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const centsDiff = Math.abs(1200 * Math.log2(median / newFreq));
  return centsDiff <= 35 ? median : newFreq;
}

export function frequencyToNote(freq, calibration = 440) {
  if (!freq || freq < 20) return null;
  const midiFloat = 69 + 12 * Math.log2(freq / calibration);
  const midi = Math.round(midiFloat);
  const noteIndex = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const refFreq = calibration * Math.pow(2, (midi - 69) / 12);
  const cents = Math.round(1200 * Math.log2(freq / refFreq));
  return {
    midi,
    midiFloat,
    note: NOTE_NAMES[noteIndex],
    displayNote: NOTE_NAMES[noteIndex].replace("#", "♯"),
    octave,
    cents,
    freq: Number(freq.toFixed(2)),
    refFreq,
  };
}

export function micErrorMessage(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone permission was denied. Allow mic access and try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone was found. Connect an input device and try again.";
    case "NotReadableError":
      return "The microphone is busy in another app. Close it and try again.";
    default:
      return "Microphone access denied or unavailable.";
  }
}
