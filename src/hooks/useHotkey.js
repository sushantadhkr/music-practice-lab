import { useEffect, useRef } from "react";
import { isEditableTarget, isOverlayOpen } from "../lib/dom";

/**
 * Global shortcut scoped to a widget. Ignores typing targets, overlay sheets and
 * modifier combos. `handler` returning false (or nothing) still prevents default
 * unless `preventDefault: false` is passed.
 */
export function useHotkey(keys, handler, options = {}) {
  const { enabled = true, allowRepeat = false, preventDefault = true } = options;
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  const keyList = Array.isArray(keys) ? keys : [keys];
  const keyId = keyList.join("|");

  useEffect(() => {
    if (!enabled) return undefined;
    const normalized = keyId.split("|").map((k) => (k === " " ? "space" : k.toLowerCase()));
    const onKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat && !allowRepeat) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      if (isOverlayOpen()) return;
      const key = e.key === " " ? "space" : e.code === "Space" ? "space" : e.key.toLowerCase();
      if (!normalized.includes(key)) return;
      if (preventDefault) e.preventDefault();
      handlerRef.current(e);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keyId, enabled, allowRepeat, preventDefault]);
}
