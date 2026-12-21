export const METRONOME_MIN_BPM = 20;
export const METRONOME_MAX_BPM = 300;

export function clampBpm(value, min = METRONOME_MIN_BPM, max = METRONOME_MAX_BPM) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 120;
  return Math.min(max, Math.max(min, n));
}

export function tempoName(bpm) {
  if (bpm < 40) return "Grave";
  if (bpm < 60) return "Largo";
  if (bpm < 66) return "Larghetto";
  if (bpm < 76) return "Adagio";
  if (bpm < 108) return "Andante";
  if (bpm < 120) return "Moderato";
  if (bpm < 156) return "Allegro";
  if (bpm < 176) return "Vivace";
  if (bpm < 200) return "Presto";
  return "Prestissimo";
}
