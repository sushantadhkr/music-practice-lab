const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

export function pickAudioMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  if (typeof MediaRecorder.isTypeSupported !== "function") return "";
  for (const type of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // keep trying
    }
  }
  return "";
}

export function mimeExtension(mime) {
  if (!mime) return "webm";
  if (mime.includes("mp4")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export function createRecorder(stream, options = {}) {
  const mime = pickAudioMimeType();
  const recorderOptions = {};
  if (mime) recorderOptions.mimeType = mime;
  const bitrate = Number(options.bitrate);
  if (Number.isFinite(bitrate) && bitrate > 0) {
    recorderOptions.audioBitsPerSecond = bitrate;
  }
  const recorder =
    Object.keys(recorderOptions).length > 0
      ? new MediaRecorder(stream, recorderOptions)
      : new MediaRecorder(stream);
  return { recorder, mime: recorder.mimeType || mime || "audio/webm" };
}

export function measureAudioDuration(url) {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      audio.remove();
      resolve(value);
    };
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      finish(Number.isFinite(duration) && duration > 0 ? duration : 0);
    };
    audio.onerror = () => finish(0);
    audio.src = url;
    setTimeout(() => finish(0), 2500);
  });
}

export function formatDuration(seconds, withTenths = false) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const base = `${mins}:${String(secs).padStart(2, "0")}`;
  if (!withTenths) return base;
  const tenths = Math.floor((seconds % 1) * 10);
  return `${base}.${tenths}`;
}

export function encodeWav(audioBuffer) {
  const channels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const frames = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData = [];
  for (let c = 0; c < channels; c += 1) {
    channelData.push(audioBuffer.getChannelData(c));
  }
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

/** Decode an audio blob into compact normalized peak values for waveform strips. */
export async function computeWaveformPeaks(blob, bars = 40) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return [];
    const ctx = new Ctx();
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const audioBuffer = await new Promise((resolve, reject) => {
        const maybePromise = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
        if (maybePromise && typeof maybePromise.then === "function") {
          maybePromise.then(resolve).catch(reject);
        }
      });
      const channel = audioBuffer.getChannelData(0);
      const step = Math.max(1, Math.floor(channel.length / bars));
      const peaks = [];
      let maxPeak = 0.0001;
      for (let i = 0; i < bars; i += 1) {
        const start = i * step;
        const end = Math.min(channel.length, start + step);
        let peak = 0;
        for (let j = start; j < end; j += 1) {
          const value = Math.abs(channel[j]);
          if (value > peak) peak = value;
        }
        peaks.push(peak);
        if (peak > maxPeak) maxPeak = peak;
      }
      return peaks.map((peak) => Math.max(0.08, Math.min(1, peak / maxPeak)));
    } finally {
      ctx.close?.().catch(() => {});
    }
  } catch {
    return [];
  }
}

/** Mix multiple looping layers offline and return a downloadable WAV blob. */
export async function renderLoopMixToWav(layers, options = {}) {
  const Ctor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctor) throw new Error("Offline audio rendering is not supported.");
  const audible = (layers || []).filter((layer) => layer.blob && !layer.muted);
  if (audible.length === 0) throw new Error("No audible layers to export.");
  const duration =
    options.duration ||
    Math.max(...audible.map((layer) => Number(layer.duration) || 0), 0);
  if (!(duration > 0)) throw new Error("Loop length is unknown.");
  const sampleRate = 44100;
  const master = Number.isFinite(Number(options.masterVolume))
    ? Number(options.masterVolume)
    : 100;
  const offline = new Ctor(2, Math.ceil(duration * sampleRate), sampleRate);
  for (const layer of audible) {
    try {
      const arrayBuffer = await layer.blob.arrayBuffer();
      const decoded = await offline.decodeAudioData(arrayBuffer.slice(0));
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      const gain = offline.createGain();
      const layerVolume = Number.isFinite(Number(layer.volume))
        ? Number(layer.volume)
        : 100;
      gain.gain.value = Math.max(0, Math.min(1.5, (layerVolume / 100) * (master / 100)));
      source.connect(gain);
      gain.connect(offline.destination);
      source.start(0);
    } catch {
      // Skip layers the browser cannot decode and mix the rest.
    }
  }
  const rendered = await offline.startRendering();
  return encodeWav(rendered);
}

export function formatStopwatch(ms) {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const totalCs = Math.floor(ms / 10);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hours = Math.floor(totalMin / 60);
  if (hours > 0) {
    return `${hours}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}
