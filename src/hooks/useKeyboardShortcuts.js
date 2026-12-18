import { useEffect } from "react";

const useKeyboardShortcuts = (
  widgets,
  onAddWidget,
  onToggleMetronome,
  onGenerateNote,
) => {
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't trigger shortcuts if user is typing in an input/textarea
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
        return;
      }

      // Global shortcuts
      switch (e.key) {
        case "m":
        case "M":
          // Toggle metronome if it exists
          const metronome = widgets.find((w) => w.type === "Metronome");
          if (metronome && onToggleMetronome) {
            e.preventDefault();
            onToggleMetronome();
          }
          break;

        case "n":
        case "N":
          // Generate next note if Note Generator exists
          const noteGen = widgets.find((w) => w.type === "Note Generator");
          if (noteGen && onGenerateNote) {
            e.preventDefault();
            onGenerateNote();
          }
          break;

        case "t":
        case "T":
          // Start/stop timer if Timer exists
          const timer = widgets.find((w) => w.type === "Timer");
          if (timer) {
            e.preventDefault();
            // This would need to be implemented in the Timer component
            console.log("Timer shortcut - implement in Timer component");
          }
          break;

        case "s":
        case "S":
          // Start/stop stopwatch if Stopwatch exists
          const stopwatch = widgets.find((w) => w.type === "Stopwatch");
          if (stopwatch) {
            e.preventDefault();
            // This would need to be implemented in the Stopwatch component
            console.log(
              "Stopwatch shortcut - implement in Stopwatch component",
            );
          }
          break;

        case "Escape":
          // Close any open modals or stop all audio
          e.preventDefault();
          // This could close modals or stop all widgets
          break;

        // Space and +/- are handled by the Metronome widget itself so they
        // respect the focused control and don't double-fire with this handler.
        default:
          break;
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [widgets, onAddWidget, onToggleMetronome, onGenerateNote]);
};

export default useKeyboardShortcuts;
