export function toast(message, tone = "default") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("mpl:toast", { detail: { message, tone, id: Date.now() + Math.random() } }),
  );
}
