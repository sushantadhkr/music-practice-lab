/**
 * Register the offline app-shell worker for production builds only. During
 * `vite dev` there is no stable asset manifest, so a worker would cache stale
 * modules and fight HMR.
 */
export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (!import.meta.env.PROD) return;

  const base = import.meta.env.BASE_URL || "/";
  const register = () => {
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .catch((error) => {
        console.warn("Service worker registration failed:", error);
      });
  };

  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true
  );
}
