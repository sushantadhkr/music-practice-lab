import React, { useCallback, useEffect, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import { tryPlaySplashChime } from "../../lib/splashAudio";

// A quick boot cover shown on every page load while the studio settles in.
const HOLD_MS = 1200;
const FADE_MS = 420;

export default function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const dismissedRef = useRef(false);
  const fadeTimerRef = useRef(null);

  const dismiss = useCallback((playSound = false) => {
    if (dismissedRef.current) return;
    if (playSound) {
      // Called from a pointer/key gesture, so the audio context may unlock.
      tryPlaySplashChime(() => true);
    }
    dismissedRef.current = true;
    setLeaving(true);
    const reduce =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    fadeTimerRef.current = setTimeout(() => {
      fadeTimerRef.current = null;
      setVisible(false);
    }, reduce ? 20 : FADE_MS);
  }, []);

  useEffect(() => {
    // Try the soft chime automatically; browsers that block autoplay simply
    // stay silent until the first gesture without delaying the dismiss.
    const soundTimer = setTimeout(() => {
      if (document.hidden) return;
      tryPlaySplashChime(() => !dismissedRef.current);
    }, 120);
    const holdTimer = setTimeout(() => dismiss(false), HOLD_MS);
    return () => {
      clearTimeout(soundTimer);
      clearTimeout(holdTimer);
    };
  }, [dismiss]);

  // Only while the splash is actually covering the app. A capture-phase
  // listener left attached after dismissal swallows Enter/Escape/Tab forever,
  // which breaks search sheets and keyboard navigation everywhere.
  useEffect(() => {
    if (!visible || leaving) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Tab") {
        event.preventDefault();
        return;
      }
      if (event.key === "Enter" || event.key === " " || event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismiss(true);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dismiss, leaving, visible]);

  useEffect(
    () => () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    },
    [],
  );

  if (!visible) return null;

  return (
    <div
      className={`splash-screen ${leaving ? "leaving" : ""}`}
      data-mpl-overlay="open"
      role="status"
      aria-live="polite"
      aria-label="Setting up Music Practice Lab"
      onPointerDown={() => dismiss(true)}
    >
      <div className="splash-frame" aria-hidden="true" />
      <div className="splash-halo" aria-hidden="true">
        <span className="splash-ring ring-1" />
        <span className="splash-ring ring-2" />
        <span className="splash-ring ring-3" />
      </div>

      <div className="splash-content">
        <div className="splash-mark">
          <BrandMark size={98} />
        </div>
        <p className="splash-eyebrow">
          <span aria-hidden="true" />
          Practice, gently
          <span aria-hidden="true" />
        </p>
        <h1 id="splash-title" className="splash-title">
          Music Practice Lab
        </h1>
        <p className="splash-tagline">
          A calm studio for rhythm, ear, theory, and play — right in your
          browser.
        </p>
        <div className="splash-boot">
          <span className="splash-boot-track" aria-hidden="true">
            <span className="splash-boot-fill" />
          </span>
          <span className="splash-boot-label">Setting up your studio</span>
        </div>
      </div>

      <p className="splash-foot">
        No account <span aria-hidden="true">·</span> Your audio stays on your
        device
      </p>
    </div>
  );
}
