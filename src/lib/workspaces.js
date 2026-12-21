import { getDefaultSize, getMinSize, WIDGET_META } from "./widgets";

export const WORKSPACES_KEY = "mpl-workspaces";
export const LEGACY_WIDGETS_KEY = "mpl-widgets";
export const LEGACY_CAMERA_KEY = "mpl-canvas-view";

const MIN_SCALE = 0.32;
const MAX_SCALE = 2.4;

// Older separate widgets are folded into combined labs while keeping their
// saved settings and opening on the matching tab.
const TYPE_ALIASES = {
  "Interval Trainer": { type: "Ear Trainer", props: { mode: "intervals" } },
  "Chord Progression": { type: "Chords", props: { tab: "progression" } },
  "Chord Library": { type: "Chords", props: { tab: "library" } },
  "Random Scale Generator": { type: "Scales", props: { tab: "random" } },
  "Scale Finder": { type: "Scales", props: { tab: "explore" } },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finiteOr = (value, fallback) =>
  Number.isFinite(Number(value)) ? Number(value) : fallback;

function normalizeWidget(raw, index, usedIds) {
  if (!raw || typeof raw !== "object") return null;
  const alias = TYPE_ALIASES[raw.type];
  const type = alias?.type || raw.type;
  if (!type || !WIDGET_META[type]) return null;
  const min = getMinSize(type);
  const defaults = getDefaultSize(type);
  const w = Math.max(min.w, clamp(finiteOr(raw.size?.w, defaults.w), 200, 1600));
  const h = Math.max(min.h, clamp(finiteOr(raw.size?.h, defaults.h), 120, 1400));
  let id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id
      : `${type.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}-${index}`;
  if (usedIds.has(id)) {
    let suffix = 2;
    while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  usedIds.add(id);
  return {
    id,
    type,
    position: {
      x: Math.round(finiteOr(raw.position?.x, 80 + index * 26)),
      y: Math.round(finiteOr(raw.position?.y, 96 + index * 26)),
    },
    size: { w: Math.round(w), h: Math.round(h) },
    zIndex: Math.max(1, Math.round(finiteOr(raw.zIndex, index + 1))),
    props: {
      ...(raw.props && typeof raw.props === "object" && !Array.isArray(raw.props)
        ? raw.props
        : {}),
      ...(alias?.props || {}),
    },
    collapsed: Boolean(raw.collapsed),
  };
}

export function normalizeWidgets(list) {
  if (!Array.isArray(list)) return [];
  const usedIds = new Set();
  return list
    .map((raw, index) => normalizeWidget(raw, index, usedIds))
    .filter(Boolean);
}

export function normalizeCamera(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (
    !Number.isFinite(raw.x) ||
    !Number.isFinite(raw.y) ||
    !Number.isFinite(raw.scale)
  ) {
    return null;
  }
  return {
    x: raw.x,
    y: raw.y,
    scale: clamp(raw.scale, MIN_SCALE, MAX_SCALE),
  };
}

function readJson(key) {
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return null;
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

export function createWorkspaceId() {
  return `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeWorkspace(raw, index, usedIds) {
  if (!raw || typeof raw !== "object") return null;
  let id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim()
      : createWorkspaceId();
  if (usedIds.has(id)) {
    let suffix = 2;
    while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  usedIds.add(id);
  const name =
    typeof raw.name === "string" && raw.name.trim()
      ? raw.name.trim().slice(0, 40)
      : `Workspace ${index + 1}`;
  return {
    id,
    name,
    widgets: normalizeWidgets(raw.widgets),
    camera: normalizeCamera(raw.camera),
  };
}

/**
 * Load all workspaces, migrating the legacy single-canvas keys into the first
 * workspace on first run.
 */
export function loadWorkspaceState() {
  const stored = readJson(WORKSPACES_KEY);
  if (stored && Array.isArray(stored.workspaces) && stored.workspaces.length) {
    const usedIds = new Set();
    const workspaces = stored.workspaces
      .map((raw, index) => normalizeWorkspace(raw, index, usedIds))
      .filter(Boolean);
    if (workspaces.length > 0) {
      const activeId = workspaces.some((ws) => ws.id === stored.activeId)
        ? stored.activeId
        : workspaces[0].id;
      return { workspaces, activeId };
    }
  }

  const legacyWidgets = normalizeWidgets(readJson(LEGACY_WIDGETS_KEY));
  const legacyCamera = normalizeCamera(readJson(LEGACY_CAMERA_KEY));
  const id = "ws-main";
  return {
    activeId: id,
    workspaces: [
      {
        id,
        name: "Workspace 1",
        widgets: legacyWidgets,
        camera: legacyCamera,
      },
    ],
  };
}

export function saveWorkspaceState(state) {
  try {
    localStorage.setItem(WORKSPACES_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
  const active =
    state.workspaces.find((ws) => ws.id === state.activeId) ||
    state.workspaces[0];
  if (!active) return;
  try {
    localStorage.setItem(LEGACY_WIDGETS_KEY, JSON.stringify(active.widgets));
    if (active.camera) {
      localStorage.setItem(LEGACY_CAMERA_KEY, JSON.stringify(active.camera));
    } else {
      localStorage.removeItem(LEGACY_CAMERA_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}
