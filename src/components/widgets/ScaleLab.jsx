import React, { useCallback, useEffect, useState } from "react";
import scalesData from "../../data/scales.json";
import { pitchClass, ROOTS, SCALE_INSTRUMENT_KEYS } from "../../lib/music";
import { SCALE_LIBRARY } from "../../lib/theory";
import Segmented from "../ui/Segmented";
import ScaleFinder from "./music/ScaleFinder";
import RandomScaleGenerator from "./RandomScaleGenerator";

const TABS = [
  { value: "explore", label: "Scale explorer" },
  { value: "random", label: "Random scale" },
];

const SCALE_NAMES = new Set((scalesData.defs || []).map((def) => def.name));
const SCALE_DEF_BY_LABEL = new Map(
  SCALE_LIBRARY.map((item) => [item.label, item.def]),
);
const SCALE_SUFFIXES = [
  ...new Set([...SCALE_NAMES, ...SCALE_DEF_BY_LABEL.keys()]),
].sort((a, b) => b.length - a.length);

function normalizeRoot(raw) {
  if (typeof raw !== "string") return null;
  const first = raw.split("/")[0].trim().replace("♯", "#");
  if (!first) return null;
  if (ROOTS.includes(first)) return first;
  const pc = pitchClass(first);
  const found = ROOTS.find((root) => pitchClass(root) === pc);
  return found || null;
}

/** Parse legacy history entries such as "C♯/D♭ Natural Minor". */
function parseHistoryEntry(entry) {
  if (typeof entry !== "string") return null;
  const trimmed = entry.trim();
  for (const suffix of SCALE_SUFFIXES) {
    if (!trimmed.endsWith(` ${suffix}`)) continue;
    const rootPart = trimmed.slice(0, -(suffix.length + 1)).trim();
    const root = normalizeRoot(rootPart);
    const scaleName = SCALE_NAMES.has(suffix)
      ? suffix
      : SCALE_DEF_BY_LABEL.get(suffix);
    if (root && scaleName && SCALE_NAMES.has(scaleName)) {
      return { root, scaleName };
    }
  }
  return null;
}

function resolveInitialShared({
  rootProp,
  scaleNameProp,
  instrumentProp,
  historyProp,
}) {
  let root = normalizeRoot(rootProp);
  let scaleName = SCALE_NAMES.has(scaleNameProp) ? scaleNameProp : null;
  if ((!root || !scaleName) && Array.isArray(historyProp)) {
    for (const entry of historyProp) {
      const parsed = parseHistoryEntry(entry);
      if (!parsed) continue;
      root = root || parsed.root;
      scaleName = scaleName || parsed.scaleName;
      break;
    }
  }
  return {
    root: root || "C",
    scaleName: scaleName || "Major",
    instrument: SCALE_INSTRUMENT_KEYS.includes(instrumentProp)
      ? instrumentProp
      : "guitar",
  };
}

/** Combined scale explorer + random scale generator widget. */
export default function ScaleLab({
  tab: tabProp,
  root: rootProp,
  scaleName: scaleNameProp,
  instrument: instrumentProp,
  history: historyProp,
  onUpdateWidgetProps,
  ...rest
}) {
  const [tab, setTab] = useState(tabProp === "random" ? "random" : "explore");
  const [shared, setShared] = useState(() =>
    resolveInitialShared({
      rootProp,
      scaleNameProp,
      instrumentProp,
      historyProp,
    }),
  );

  const handleSharedChange = useCallback((patch) => {
    if (!patch || typeof patch !== "object") return;
    setShared((prev) => {
      const next = { ...prev };
      if (patch.root !== undefined) {
        const normalized = normalizeRoot(patch.root);
        if (normalized) next.root = normalized;
      }
      if (
        patch.scaleName !== undefined &&
        SCALE_NAMES.has(patch.scaleName)
      ) {
        next.scaleName = patch.scaleName;
      }
      if (
        patch.instrument !== undefined &&
        SCALE_INSTRUMENT_KEYS.includes(patch.instrument)
      ) {
        next.instrument = patch.instrument;
      }
      if (
        next.root === prev.root &&
        next.scaleName === prev.scaleName &&
        next.instrument === prev.instrument
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    onUpdateWidgetProps?.({
      tab,
      root: shared.root,
      scaleName: shared.scaleName,
      instrument: shared.instrument,
    });
  }, [tab, shared, onUpdateWidgetProps]);

  return (
    <div className="w-body lab-body">
      <Segmented
        options={TABS}
        value={tab}
        onChange={setTab}
        ariaLabel="Scale tool mode"
        size="sm"
      />
      {tab === "random" ? (
        <RandomScaleGenerator
          {...rest}
          root={shared.root}
          scaleName={shared.scaleName}
          instrument={shared.instrument}
          onSharedChange={handleSharedChange}
          onOpenExplorer={() => setTab("explore")}
          onUpdateWidgetProps={onUpdateWidgetProps}
        />
      ) : (
        <ScaleFinder
          {...rest}
          root={shared.root}
          scaleName={shared.scaleName}
          instrument={shared.instrument}
          onSharedChange={handleSharedChange}
          onOpenRandom={() => setTab("random")}
          onUpdateWidgetProps={onUpdateWidgetProps}
        />
      )}
    </div>
  );
}
