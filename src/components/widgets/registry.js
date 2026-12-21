import Metronome from "./Metronome";
import Timer from "./Timer";
import Stopwatch from "./Stopwatch";
import NoteGenerator from "./NoteGenerator";
import TapTempo from "./TapTempo";
import Drone from "./Drone";
import Note from "./Note";
import Tuner from "./Tuner";
import Recording from "./Recording";
import Looper from "./Looper";
import CircleOfFifths from "./CircleOfFifths";
import ChordLab from "./ChordLab";
import ScaleLab from "./ScaleLab";
import DrumMachine from "./DrumMachine";
import EarTrainer from "./EarTrainer";
import PracticePlanner from "./PracticePlanner";
import Transposer from "./Transposer";
import FretboardTrainer from "./FretboardTrainer";
import PitchPop from "./PitchPop";
import MelodyEcho from "./MelodyEcho";
import Beatkeeper from "./Beatkeeper";
import Fretle from "./Fretle";
import RhythmTrainer from "./RhythmTrainer";

export const WIDGET_COMPONENTS = {
  Metronome,
  Timer,
  Stopwatch,
  "Note Generator": NoteGenerator,
  "Tap Tempo": TapTempo,
  Drone,
  Note,
  Tuner,
  Recording,
  Looper,
  "Circle of Fifths": CircleOfFifths,
  Chords: ChordLab,
  Scales: ScaleLab,
  "Drum Machine": DrumMachine,
  "Ear Trainer": EarTrainer,
  "Practice Planner": PracticePlanner,
  Transposer,
  "Fretboard Trainer": FretboardTrainer,
  "Pitch Pop": PitchPop,
  "Melody Echo": MelodyEcho,
  Beatkeeper,
  Fretle,
  "Rhythm Trainer": RhythmTrainer,
  // Legacy names resolve to the combined labs for imported layouts.
  "Chord Progression": ChordLab,
  "Chord Library": ChordLab,
  "Random Scale Generator": ScaleLab,
  "Scale Finder": ScaleLab,
};
