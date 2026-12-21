import { useCallback, useEffect, useState } from "react";
import { isStandalone } from "../lib/pwa";

/**
 * Captures the browser's deferred install prompt so the header menu can offer
 * an explicit "Install app" action. The prompt can only be used once, so it is
 * cleared after being shown.
 */
export function useInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setPromptEvent(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!promptEvent) return null;
    promptEvent.prompt();
    let outcome = "dismissed";
    try {
      const choice = await promptEvent.userChoice;
      outcome = choice?.outcome || outcome;
    } catch {
      // The prompt was already used or is unavailable.
    }
    setPromptEvent(null);
    if (outcome === "accepted") setInstalled(true);
    return outcome;
  }, [promptEvent]);

  return {
    canInstall: Boolean(promptEvent) && !installed,
    installed,
    install,
  };
}
