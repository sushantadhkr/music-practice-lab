import React, { useCallback, useEffect, useState } from "react";
import Segmented from "../ui/Segmented";
import ChordLibrary from "./music/ChordLibrary";
import ChordChanges from "./music/ChordChanges";
import ChordProgression from "./ChordProgression";

const TABS = [
  { value: "progression", label: "Progressions" },
  { value: "library", label: "Library" },
  { value: "changes", label: "Changes" },
];
const TAB_VALUES = new Set(TABS.map((tab) => tab.value));

/** Combined chord progression generator, chord library and changes trainer. */
export default function ChordLab({ tab: tabProp, onUpdateWidgetProps, ...rest }) {
  const [tab, setTab] = useState(TAB_VALUES.has(tabProp) ? tabProp : "progression");
  const [libraryTarget, setLibraryTarget] = useState(null);

  useEffect(() => {
    onUpdateWidgetProps?.({ tab });
  }, [tab, onUpdateWidgetProps]);

  const handleTabChange = useCallback((nextTab) => {
    setLibraryTarget(null);
    setTab(nextTab);
  }, []);

  const openInLibrary = useCallback((target) => {
    setLibraryTarget(target);
    setTab("library");
  }, []);

  return (
    <div className="w-body lab-body">
      <Segmented
        options={TABS}
        value={tab}
        onChange={handleTabChange}
        ariaLabel="Chord tool mode"
        size="sm"
      />
      {tab === "library" ? (
        <ChordLibrary
          {...rest}
          root={libraryTarget?.root ?? rest.root}
          chordType={libraryTarget?.chordType ?? rest.chordType}
          instrument={libraryTarget?.instrument ?? rest.instrument}
          voicingIndex={libraryTarget?.voicingIndex ?? rest.voicingIndex}
          onUpdateWidgetProps={onUpdateWidgetProps}
        />
      ) : tab === "changes" ? (
        <ChordChanges
          {...rest}
          onUpdateWidgetProps={onUpdateWidgetProps}
        />
      ) : (
        <ChordProgression
          {...rest}
          onUpdateWidgetProps={onUpdateWidgetProps}
          onOpenInLibrary={openInLibrary}
        />
      )}
    </div>
  );
}
