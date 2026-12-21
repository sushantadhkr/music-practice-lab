export function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName?.toLowerCase();
  if (tag === "textarea" || target.isContentEditable) return true;
  if (tag === "select") return true;
  if (tag === "input") {
    const type = (target.getAttribute("type") || "text").toLowerCase();
    return !["range", "checkbox", "radio", "button", "submit", "reset"].includes(type);
  }
  return false;
}

export function isOverlayOpen() {
  return Boolean(document.querySelector('[data-mpl-overlay="open"]'));
}
