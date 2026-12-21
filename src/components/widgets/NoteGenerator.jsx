import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "../ui/Button";
import Segmented from "../ui/Segmented";
import Switch from "../ui/Switch";
import { playMidiNote } from "../../lib/audio";
import { pitchClass } from "../../lib/music";
import { useHotkey } from "../../hooks/useHotkey";
import { useWidgetActivity } from "../../hooks/useWidgetActivity";

const COMBINED_NOTES = [
  "C",
  "C♯/D♭",
  "D",
  "D♯/E♭",
  "E",
  "F",
  "F♯/G♭",
  "G",
  "G♯/A♭",
  "A",
  "A♯/B♭",
  "B",
];

const SEPARATE_NOTES = [
  "C",
  "C♯",
  "D♭",
  "D",
  "D♯",
  "E♭",
  "E",
  "F",
  "F♯",
  "G♭",
  "G",
  "G♯",
  "A♭",
  "A",
  "A♯",
  "B♭",
  "B",
];

const poolFor = (combined) => (combined ? COMBINED_NOTES : SEPARATE_NOTES);

const noteToMidi = (note) => {
  const first = String(note || "").split("/")[0];
  return 60 + pitchClass(first);
};

export default function NoteGenerator({
  useCombined: useCombinedProp,
  history: historyProp,
  autoPlay: autoPlayProp,
  hotkeyOwner = true,
  onUpdateWidgetProps,
}) {
  const [useCombined, setUseCombined] = useState(() =>
    useCombinedProp === undefined ? true : Boolean(useCombinedProp),
  );
  const [availableNotes, setAvailableNotes] = useState(() => [
    ...poolFor(useCombinedProp === undefined ? true : Boolean(useCombinedProp)),
  ]);
  const [currentNote, setCurrentNote] = useState(null);
  const [cycle, setCycle] = useState(0);
  const [history, setHistory] = useState(() =>
    Array.isArray(historyProp) ? historyProp.filter((n) => typeof n === "string").slice(0, 12) : [],
  );
  const [autoPlay, setAutoPlay] = useState(() => Boolean(autoPlayProp));
  const [playingNote, setPlayingNote] = useState(null);
  useWidgetActivity({ sound: Boolean(playingNote) });
  const playTimerRef = useRef(null);

  const totalNotes = useCombined ? COMBINED_NOTES.length : SEPARATE_NOTES.length;

  const playNote = useCallback((note) => {
    if (!note) return;
    playMidiNote(noteToMidi(note), "piano", { duration: 1.4 });
    setPlayingNote(note);
    if (playTimerRef.current) clearTimeout(playTimerRef.current);
    playTimerRef.current = setTimeout(() => setPlayingNote(null), 420);
  }, []);

  const generateNote = useCallback(() => {
    setAvailableNotes((prev) => {
      let pool = prev;
      if (pool.length === 0) {
        pool = [...poolFor(useCombined)];
        setCycle((count) => count + 1);
      }
      const randomIndex = Math.floor(Math.random() * pool.length);
      const note = pool[randomIndex];
      const remaining = pool.filter((item, index) => index !== randomIndex);
      setCurrentNote(note);
      setHistory((prevHistory) => [note, ...prevHistory].slice(0, 12));
      if (autoPlay) playNote(note);
      return remaining;
    });
  }, [autoPlay, playNote, useCombined]);

  const handleToggleMode = (next) => {
    setUseCombined(next === true || next === "combined");
    setAvailableNotes([...poolFor(next === true || next === "combined")]);
    setCurrentNote(null);
    setCycle(0);
  };

  const handleReset = () => {
    setAvailableNotes([...poolFor(useCombined)]);
    setCurrentNote(null);
    setCycle(0);
  };

  useEffect(() => {
    onUpdateWidgetProps?.({ useCombined, history, autoPlay });
  }, [useCombined, history, autoPlay, onUpdateWidgetProps]);

  useEffect(
    () => () => {
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
    },
    [],
  );

  useHotkey("n", generateNote, { enabled: hotkeyOwner !== false, allowRepeat: true });

  const remaining = availableNotes.length;
  const progress = useMemo(
    () => Math.round(((totalNotes - remaining) / totalNotes) * 100),
    [remaining, totalNotes],
  );

  return (
    <div className="w-body">
      <div className="gen-hero">
        <span className="gen-kicker">Your note</span>
        <div className="gen-main">{currentNote || "–"}</div>
        <span className="gen-sub">
          {remaining === 0 ? "Round complete — next draw starts a fresh cycle" : `${remaining} notes left this round`}
        </span>
      </div>

      <div className="note-progress" aria-hidden="true">
        <div style={{ width: `${progress}%` }} />
      </div>

      <div className="gen-actions">
        <Button variant="primary" size="lg" grow onClick={generateNote} title="Next note (N)">
          <Play size={17} />
          {remaining === 0 ? "New cycle" : "Next note"}
          <span className="mpl-kbd w-kbd">n</span>
        </Button>
        <Button
          variant="soft"
          size="lg"
          iconOnly
          onClick={() => currentNote && playNote(currentNote)}
          disabled={!currentNote}
          aria-label="Play current note"
          title="Play current note"
        >
          <Volume2 size={17} />
        </Button>
      </div>

      <div className="w-between">
        <Segmented
          options={[
            { value: "combined", label: "Combined ♯/♭" },
            { value: "separate", label: "Separate ♯/♭" },
          ]}
          value={useCombined ? "combined" : "separate"}
          onChange={handleToggleMode}
          ariaLabel="Accidentals mode"
          size="sm"
        />
        <button
          type="button"
          className="w-chip sm"
          onClick={handleReset}
          title="Reset round"
        >
          <RotateCcw size={13} />
          Reset
        </button>
      </div>

      <Switch
        label="Play reference tone automatically"
        checked={autoPlay}
        onChange={setAutoPlay}
      />

      <div className="w-panel field">
        <div className="w-between" style={{ marginBottom: 7 }}>
          <span className="w-panel-title" style={{ marginBottom: 0 }}>
            Recent notes
          </span>
          <span className="w-badge">Cycles · {cycle}</span>
        </div>
        {history.length === 0 ? (
          <div className="w-help">Drawn notes will appear here. Click one to hear it again.</div>
        ) : (
          <div className="note-history">
            {history.map((note, index) => (
              <button
                key={`${note}-${index}`}
                type="button"
                className={`note-chip ${note === currentNote && index === 0 ? "current" : ""} ${
                  playingNote === note ? "playing" : ""
                }`}
                onClick={() => playNote(note)}
                title={`Play ${note}`}
              >
                {note}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
