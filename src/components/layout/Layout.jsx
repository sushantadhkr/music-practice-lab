import React, { useCallback, useEffect, useRef, useState } from "react";
import Header from "./Header";
import SplashScreen from "./SplashScreen";
import EmptyState from "./EmptyState";
import Canvas from "./Canvas";
import CompactCanvas from "./CompactCanvas";
import WorkspaceBar from "./WorkspaceBar";
import AddWidgetSheet from "../widgets/AddWidgetSheet";
import FeatureRequestModal from "./FeatureRequestModal";
import WidgetSearchSheet from "./WidgetSearchSheet";
import ToastHost from "../ui/ToastHost";
import { getDefaultSize, getMinSize, WIDGET_META } from "../../lib/widgets";
import { isEditableTarget, isOverlayOpen } from "../../lib/dom";
import { toast } from "../../lib/toast";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useInstallPrompt } from "../../hooks/useInstallPrompt";
import {
  createWorkspaceId,
  loadWorkspaceState,
  normalizeWidgets,
  saveWorkspaceState,
} from "../../lib/workspaces";

const VIEW_MODE_KEY = "mpl-view-mode";
const VIEW_MODES = new Set(["auto", "compact", "full"]);

function readViewMode() {
  if (typeof window === "undefined") return "auto";
  try {
    const stored = localStorage.getItem(VIEW_MODE_KEY);
    if (VIEW_MODES.has(stored)) return stored;
  } catch {
    // storage unavailable
  }
  return "auto";
}

export default function Layout() {
  const isMobile = useMediaQuery("(max-width: 719px)");
  const [viewMode, setViewMode] = useState(readViewMode);
  const isCompact = viewMode === "compact" || (viewMode === "auto" && isMobile);
  const initialRef = useRef(null);
  if (!initialRef.current) {
    initialRef.current = loadWorkspaceState();
  }
  const [workspaces, setWorkspaces] = useState(initialRef.current.workspaces);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    initialRef.current.activeId,
  );
  const activeIdRef = useRef(activeWorkspaceId);
  activeIdRef.current = activeWorkspaceId;
  const workspacesRef = useRef(workspaces);
  workspacesRef.current = workspaces;

  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === activeWorkspaceId) ||
    workspaces[0];
  const widgets = activeWorkspace?.widgets || [];
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [featureOpen, setFeatureOpen] = useState(false);
  const [highlight, setHighlight] = useState(null);
  const { canInstall, install } = useInstallPrompt();
  const canvasRef = useRef(null);
  const highlightRef = useRef(null);
  const highlightTimerRef = useRef(null);

  // Update widgets on the currently active workspace only.
  const setWidgets = useCallback((updater) => {
    const activeId = activeIdRef.current;
    setWorkspaces((prev) =>
      prev.map((workspace) => {
        if (workspace.id !== activeId) return workspace;
        const nextWidgets =
          typeof updater === "function"
            ? updater(workspace.widgets)
            : updater;
        if (nextWidgets === workspace.widgets) return workspace;
        return { ...workspace, widgets: nextWidgets };
      }),
    );
  }, []);

  const handleCameraChange = useCallback((nextCamera) => {
    const activeId = activeIdRef.current;
    setWorkspaces((prev) => {
      let changed = false;
      const next = prev.map((workspace) => {
        if (workspace.id !== activeId) return workspace;
        const current = workspace.camera;
        if (
          current &&
          current.x === nextCamera.x &&
          current.y === nextCamera.y &&
          current.scale === nextCamera.scale
        ) {
          return workspace;
        }
        changed = true;
        return { ...workspace, camera: nextCamera };
      });
      return changed ? next : prev;
    });
  }, []);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    },
    [],
  );

  // Persist workspaces (debounced) and keep the legacy single-canvas keys in
  // sync with the active workspace for backwards compatibility.
  useEffect(() => {
    const timer = setTimeout(() => {
      saveWorkspaceState({ activeId: activeWorkspaceId, workspaces });
    }, 180);
    return () => clearTimeout(timer);
  }, [workspaces, activeWorkspaceId]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // storage unavailable
    }
  }, [viewMode]);

  const setViewModeSafe = useCallback((nextMode) => {
    if (!VIEW_MODES.has(nextMode)) return;
    setViewMode(nextMode);
  }, []);

  useEffect(() => {
    const flush = () => {
      saveWorkspaceState({
        activeId: activeIdRef.current,
        workspaces: workspacesRef.current,
      });
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  // Feature request modal global event bridge.
  useEffect(() => {
    const openFeature = () => setFeatureOpen(true);
    const openPalette = () => setPaletteOpen(true);
    window.addEventListener("mpl-feature-request", openFeature);
    window.addEventListener("mpl-open-palette", openPalette);
    return () => {
      window.removeEventListener("mpl-feature-request", openFeature);
      window.removeEventListener("mpl-open-palette", openPalette);
    };
  }, []);

  const clearHighlight = useCallback(() => {
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    highlightRef.current = null;
    setHighlight(null);
  }, []);

  const switchWorkspace = useCallback(
    (id) => {
      if (!id || id === activeIdRef.current) return;
      if (!workspacesRef.current.some((workspace) => workspace.id === id)) {
        return;
      }
      activeIdRef.current = id;
      setActiveWorkspaceId(id);
      clearHighlight();
    },
    [clearHighlight],
  );

  const addWorkspace = useCallback(() => {
    const current = workspacesRef.current;
    const usedNames = new Set(current.map((workspace) => workspace.name));
    let number = current.length + 1;
    let name = `Workspace ${number}`;
    while (usedNames.has(name)) {
      number += 1;
      name = `Workspace ${number}`;
    }
    const workspace = {
      id: createWorkspaceId(),
      name,
      widgets: [],
      camera: null,
    };
    activeIdRef.current = workspace.id;
    setWorkspaces((prev) => [...prev, workspace]);
    setActiveWorkspaceId(workspace.id);
    clearHighlight();
    toast(`${name} added`, "success");
  }, [clearHighlight]);

  const renameWorkspace = useCallback((id, rawName) => {
    const name = String(rawName || "").trim().slice(0, 40);
    if (!name) return;
    setWorkspaces((prev) =>
      prev.map((workspace) =>
        workspace.id === id && workspace.name !== name
          ? { ...workspace, name }
          : workspace,
      ),
    );
  }, []);

  const deleteWorkspace = useCallback(
    (id) => {
      const current = workspacesRef.current;
      if (current.length <= 1) return;
      const index = current.findIndex((workspace) => workspace.id === id);
      if (index === -1) return;
      const next = current.filter((workspace) => workspace.id !== id);
      if (activeIdRef.current === id) {
        const nextActive = next[Math.min(index, next.length - 1)];
        activeIdRef.current = nextActive.id;
        setActiveWorkspaceId(nextActive.id);
        clearHighlight();
      }
      setWorkspaces(next);
    },
    [clearHighlight],
  );

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (isOverlayOpen()) return;
        event.preventDefault();
        setSearchOpen(false);
        setPaletteOpen((open) => !open);
        return;
      }
      if (
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.repeat &&
        !isEditableTarget(event.target) &&
        !isEditableTarget(document.activeElement) &&
        !isOverlayOpen()
      ) {
        event.preventDefault();
        setPaletteOpen(false);
        setSearchOpen(true);
        return;
      }
      if (
        /^[0-9]$/.test(event.key) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        !isEditableTarget(event.target) &&
        !isEditableTarget(document.activeElement) &&
        !isOverlayOpen()
      ) {
        const index = event.key === "0" ? 9 : Number(event.key) - 1;
        const target = workspacesRef.current[index];
        if (!target) return;
        event.preventDefault();
        switchWorkspace(target.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [switchWorkspace]);

  const focusWidget = useCallback((id) => {
    setWidgets((prev) => {
      const target = prev.find((widget) => widget.id === id);
      if (!target) return prev;
      const maxZ = prev.reduce((max, widget) => Math.max(max, widget.zIndex || 0), 0);
      if ((target.zIndex || 0) >= maxZ && prev.filter((w) => (w.zIndex || 0) === maxZ).length === 1) {
        return prev;
      }
      return prev.map((widget) =>
        widget.id === id ? { ...widget, zIndex: maxZ + 1 } : widget,
      );
    });
  }, [setWidgets]);

  const flashWidget = useCallback((id) => {
    if (!id) return;
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightRef.current = id;
    setHighlight({ id, nonce: `${Date.now()}-${Math.random()}` });
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null;
      highlightRef.current = null;
      setHighlight(null);
    }, 2400);
  }, []);

  const jumpToWidget = useCallback(
    (id) => {
      focusWidget(id);
      flashWidget(id);
      const center = () => canvasRef.current?.centerOnWidget(id);
      requestAnimationFrame(() => {
        center();
        requestAnimationFrame(center);
      });
    },
    [flashWidget, focusWidget],
  );

  const updateGeometry = useCallback((id, patch) => {
    setWidgets((prev) => {
      let changed = false;
      const next = prev.map((widget) => {
        if (widget.id !== id) return widget;
        let updated = widget;
        if (patch.position) {
          if (
            widget.position.x !== patch.position.x ||
            widget.position.y !== patch.position.y
          ) {
            updated = { ...updated, position: patch.position };
          }
        }
        if (patch.size) {
          if (widget.size.w !== patch.size.w || widget.size.h !== patch.size.h) {
            updated = { ...updated, size: patch.size };
          }
        }
        if (typeof patch.collapsed === "boolean" && widget.collapsed !== patch.collapsed) {
          updated = { ...updated, collapsed: patch.collapsed };
        }
        if (updated !== widget) changed = true;
        return updated;
      });
      return changed ? next : prev;
    });
  }, [setWidgets]);

  const updateProps = useCallback((id, partial) => {
    if (!partial || typeof partial !== "object") return;
    setWidgets((prev) => {
      let changed = false;
      const next = prev.map((widget) => {
        if (widget.id !== id) return widget;
        const prevProps = widget.props || {};
        let propsChanged = false;
        for (const key of Object.keys(partial)) {
          if (!Object.is(prevProps[key], partial[key])) {
            propsChanged = true;
            break;
          }
        }
        if (!propsChanged) return widget;
        changed = true;
        return { ...widget, props: { ...prevProps, ...partial } };
      });
      return changed ? next : prev;
    });
  }, [setWidgets]);

  const removeWidget = useCallback((id) => {
    setWidgets((prev) => prev.filter((widget) => widget.id !== id));
  }, [setWidgets]);

  const autoFitWidget = useCallback((id, targetHeight) => {
    setWidgets((prev) => {
      let changed = false;
      const next = prev.map((widget) => {
        if (widget.id !== id || !widget.autoFit) return widget;
        changed = true;
        const min = getMinSize(widget.type);
        const height = Math.max(min.h, Math.min(1400, Math.round(targetHeight)));
        const { autoFit: _autoFit, ...rest } = widget;
        return { ...rest, size: { w: widget.size.w, h: height } };
      });
      return changed ? next : prev;
    });
    if (highlightRef.current === id) {
      const center = () => canvasRef.current?.centerOnWidget(id);
      requestAnimationFrame(() => {
        center();
        requestAnimationFrame(center);
      });
    }
  }, [setWidgets]);

  const addWidget = useCallback(
    (type) => {
      const meta = WIDGET_META[type];
      if (!meta) return;
      const current = widgetsRef.current;
      if (meta.singleton) {
        const existing = current.find((widget) => widget.type === type);
        if (existing) {
          jumpToWidget(existing.id);
          toast(`${type} is already on the canvas`);
          setPaletteOpen(false);
          return;
        }
      }
      const min = getMinSize(type);
      const defaults = getDefaultSize(type);
      const size = { w: min.w, h: min.h };
      const spot = canvasRef.current?.findFreeSpot({
        w: min.w,
        h: Math.max(defaults.h, min.h),
      }) || {
        x: 120 + current.length * 24,
        y: 110 + current.length * 24,
      };
      const maxZ = current.reduce((max, widget) => Math.max(max, widget.zIndex || 0), 0);
      const widget = {
        id: `${type.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        position: spot,
        size,
        zIndex: maxZ + 1,
        props: {},
        collapsed: false,
        autoFit: true,
      };
      setWidgets((prev) => [...prev, widget]);
      setPaletteOpen(false);
      flashWidget(widget.id);
      const center = () => canvasRef.current?.centerOnWidget(widget.id);
      requestAnimationFrame(() => {
        center();
        requestAnimationFrame(center);
      });
    },
    [flashWidget, jumpToWidget, setWidgets],
  );

  const exportWidgets = useCallback(() => {
    const data = JSON.stringify(widgetsRef.current, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "music-practice-lab-widgets.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Layout exported", "success");
  }, []);

  const importWidgets = useCallback(
    (rawList) => {
      const normalized = normalizeWidgets(rawList);
      if (normalized.length === 0) {
        toast("No valid widgets found in that file.", "error");
        return;
      }
      setWidgets(normalized);
      requestAnimationFrame(() => {
        canvasRef.current?.fitAll(normalized);
      });
      toast(`Imported ${normalized.length} widget${normalized.length === 1 ? "" : "s"}`, "success");
    },
    [setWidgets],
  );

  const fitAll = useCallback(() => {
    canvasRef.current?.fitAll(widgetsRef.current);
  }, []);

  const handleInstall = useCallback(async () => {
    const outcome = await install();
    if (outcome === "accepted") {
      toast("Music Practice Lab installed", "success");
    }
  }, [install]);

  return (
    <div className={`app-shell ${isCompact ? "compact-mode" : "full-mode"}`}>
      {isCompact ? (
        <CompactCanvas
          key={activeWorkspace?.id || "workspace"}
          ref={canvasRef}
          widgets={widgets}
          highlightId={highlight?.id || null}
          highlightNonce={highlight?.nonce || 0}
          onUpdateGeometry={updateGeometry}
          onUpdateProps={updateProps}
          onRemoveWidget={removeWidget}
          onFocusWidget={focusWidget}
          onAutoFitWidget={autoFitWidget}
          onOpenPalette={() => setPaletteOpen(true)}
          onSetViewMode={setViewModeSafe}
        />
      ) : (
        <Canvas
          key={activeWorkspace?.id || "workspace"}
          ref={canvasRef}
          widgets={widgets}
          initialCamera={activeWorkspace?.camera || null}
          onCameraChange={handleCameraChange}
          highlightId={highlight?.id || null}
          highlightNonce={highlight?.nonce || 0}
          onUpdateGeometry={updateGeometry}
          onUpdateProps={updateProps}
          onRemoveWidget={removeWidget}
          onFocusWidget={focusWidget}
          onCenterWidget={jumpToWidget}
          onAutoFitWidget={autoFitWidget}
          onOpenPalette={() => setPaletteOpen(true)}
        />
      )}
      <Header
        onAddWidget={() => setPaletteOpen(true)}
        onFindWidget={() => setSearchOpen(true)}
        onExport={exportWidgets}
        onImport={importWidgets}
        onFitAll={fitAll}
        onOpenFeature={() => setFeatureOpen(true)}
        onInstall={handleInstall}
        canInstall={canInstall}
        viewMode={viewMode}
        isCompact={isCompact}
        isMobile={isMobile}
        onSetViewMode={setViewModeSafe}
      />
      {widgets.length === 0 && (
        <EmptyState
          onOpenPalette={() => setPaletteOpen(true)}
          onAddWidget={addWidget}
          onOpenFeature={() => setFeatureOpen(true)}
        />
      )}
      <WorkspaceBar
        workspaces={workspaces}
        activeId={activeIdRef.current}
        onSwitch={switchWorkspace}
        onAdd={addWorkspace}
        onRename={renameWorkspace}
        onDelete={deleteWorkspace}
      />
      <AddWidgetSheet
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        widgets={widgets}
        onAddWidget={addWidget}
      />
      <WidgetSearchSheet
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        widgets={widgets}
        onSelect={(id) => {
          setSearchOpen(false);
          jumpToWidget(id);
        }}
      />
      <FeatureRequestModal
        isOpen={featureOpen}
        onClose={() => setFeatureOpen(false)}
      />
      <SplashScreen />
      <ToastHost />
    </div>
  );
}
