import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { WIDGET_COMPONENTS } from "../widgets/registry";
import { normalizeCamera } from "../../lib/workspaces";
import WidgetFrame from "./WidgetFrame";

const MIN_SCALE = 0.32;
const MAX_SCALE = 2.4;

const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

function rectsIntersect(a, b, gap = 0) {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  );
}

const Canvas = forwardRef(function Canvas(
  {
    widgets,
    initialCamera,
    onCameraChange,
    highlightId,
    highlightNonce,
    onUpdateGeometry,
    onUpdateProps,
    onRemoveWidget,
    onFocusWidget,
    onCenterWidget,
    onAutoFitWidget,
    onOpenPalette,
  },
  ref,
) {
  const storedCameraRef = useRef(undefined);
  if (storedCameraRef.current === undefined) {
    storedCameraRef.current = normalizeCamera(initialCamera);
  }
  const hadStoredCamera = storedCameraRef.current !== null;
  const [camera, setCamera] = useState(
    () => storedCameraRef.current || { x: 0, y: 0, scale: 1 },
  );
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const scaleRef = useRef(camera.scale);
  scaleRef.current = camera.scale;

  const viewportRef = useRef(null);
  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;
  const pointersRef = useRef(new Map());
  const gestureRef = useRef(null);
  const [panning, setPanning] = useState(false);
  const didInitViewRef = useRef(false);

  const setCameraClamped = useCallback((updater) => {
    setCamera((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      return {
        x: next.x,
        y: next.y,
        scale: clampScale(next.scale),
      };
    });
  }, []);

  const zoomBy = useCallback(
    (factor) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      const px = rect.width / 2;
      const py = rect.height / 2;
      setCamera((prev) => {
        const nextScale = clampScale(prev.scale * factor);
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        };
      });
    },
    [],
  );

  const fitAll = useCallback(
    (list) => {
      const viewport = viewportRef.current;
      const items = Array.isArray(list) ? list : widgets;
      if (!viewport) return;
      const rect = viewport.getBoundingClientRect();
      if (!items || items.length === 0) {
        setCamera({ x: 0, y: 0, scale: 1 });
        return;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const widget of items) {
        const w = widget.size?.w || 300;
        const h = widget.collapsed ? 52 : widget.size?.h || 300;
        const x = widget.position?.x || 0;
        const y = widget.position?.y || 0;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + w);
        maxY = Math.max(maxY, y + h);
      }
      const bw = Math.max(1, maxX - minX);
      const bh = Math.max(1, maxY - minY);
      const topPad = rect.width < 720 ? 78 : 88;
      const bottomPad = rect.width < 720 ? 168 : 98;
      const sidePad = rect.width < 720 ? 18 : 42;
      const availW = Math.max(120, rect.width - sidePad * 2);
      const availH = Math.max(120, rect.height - topPad - bottomPad);
      const scale = clampScale(Math.min(1.25, availW / bw, availH / bh));
      const x = (rect.width - bw * scale) / 2 - minX * scale;
      const y = topPad + (availH - bh * scale) / 2 - minY * scale;
      setCamera({ x, y, scale });
    },
    [widgets],
  );

  const findFreeSpot = useCallback(
    (size) => {
      const viewport = viewportRef.current;
      const cam = cameraRef.current;
      const existing = widgets.map((w) => ({
        x: w.position.x,
        y: w.position.y,
        w: w.size.w,
        h: w.collapsed ? 52 : w.size.h,
      }));
      let desired = { x: 0, y: 0 };
      if (viewport) {
        const rect = viewport.getBoundingClientRect();
        const cx = (rect.width / 2 - cam.x) / cam.scale;
        const cy = (rect.height / 2 - cam.y) / cam.scale;
        desired = {
          x: Math.round(cx - size.w / 2),
          y: Math.round(cy - size.h / 2 - 10),
        };
      } else {
        desired = { x: 120 + existing.length * 18, y: 100 + existing.length * 18 };
      }
      const step = 32;
      const isFree = (x, y) => {
        const candidate = { x, y, w: size.w, h: size.h };
        return !existing.some((rect) => rectsIntersect(candidate, rect, 14));
      };
      if (isFree(desired.x, desired.y)) return desired;
      for (let radius = 1; radius <= 44; radius++) {
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
            const x = desired.x + dx * step;
            const y = desired.y + dy * step;
            if (isFree(x, y)) return { x, y };
          }
        }
      }
      return {
        x: desired.x + Math.round((Math.random() - 0.5) * 400),
        y: desired.y + Math.round((Math.random() - 0.5) * 400),
      };
    },
    [widgets],
  );

  const centerOnWidget = useCallback((id) => {
    const viewport = viewportRef.current;
    const widget = widgetsRef.current.find((item) => item.id === id);
    if (!viewport || !widget) return;
    const rect = viewport.getBoundingClientRect();
    const width = widget.size?.w || 300;
    const height = widget.collapsed ? 52 : widget.size?.h || 300;
    const wide = rect.width >= 720;
    const padX = wide ? 34 : 16;
    const topPad = wide ? 94 : 82;
    const bottomPad = wide ? 96 : 170;
    const availW = Math.max(120, rect.width - padX * 2);
    const availH = Math.max(120, rect.height - topPad - bottomPad);
    const fitScale = Math.min(availW / width, availH / height);
    const scale = clampScale(Math.min(1, fitScale));
    const x =
      padX +
      (availW - width * scale) / 2 -
      (widget.position?.x || 0) * scale;
    const y =
      topPad +
      (availH - height * scale) / 2 -
      (widget.position?.y || 0) * scale;
    setCamera({ x, y, scale });
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      zoomBy,
      fitAll,
      findFreeSpot,
      centerOnWidget,
    }),
    [zoomBy, fitAll, findFreeSpot, centerOnWidget],
  );

  // Fit existing widgets on first load when there is no saved camera.
  useEffect(() => {
    if (didInitViewRef.current) return;
    didInitViewRef.current = true;
    if (!hadStoredCamera && widgets.length > 0) {
      const frame = requestAnimationFrame(() => fitAll(widgets));
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [fitAll, hadStoredCamera, widgets]);

  // Report camera changes up to the active workspace (persisted by Layout).
  useEffect(() => {
    onCameraChange?.(camera);
  }, [camera, onCameraChange]);

  // Wheel handling: scroll to zoom (anchored at the pointer). Pan with background drag.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const onWheel = (event) => {
      const target = event.target;
      if (target && typeof target.closest === "function") {
        if (target.closest('[data-mpl-overlay="open"]')) return;
        // Allow widgets with their own scrollable content to scroll normally.
        const widget = target.closest(".widget");
        const isPinch = event.ctrlKey || event.metaKey;
        if (widget && !isPinch) return;
      }
      event.preventDefault();
      const unit =
        event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 420 : 1;
      const rawDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX)
        ? event.deltaY
        : event.deltaX;
      const delta = rawDelta * unit;
      if (!delta) return;
      const isPinch = event.ctrlKey || event.metaKey;
      const factor = Math.exp(-delta * (isPinch ? 0.008 : 0.0015));
      const rect = viewport.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      setCamera((prev) => {
        const nextScale = clampScale(prev.scale * factor);
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        };
      });
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, []);

  const handlePointerDown = (event) => {
    if (event.target !== viewportRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const viewport = viewportRef.current;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    try {
      viewport.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const points = [...pointersRef.current.values()];
    if (points.length === 1) {
      const cam = cameraRef.current;
      gestureRef.current = {
        mode: "pan",
        startX: points[0].x,
        startY: points[0].y,
        cam: { ...cam },
      };
      setPanning(true);
    } else if (points.length === 2) {
      const [a, b] = points;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const cam = cameraRef.current;
      gestureRef.current = {
        mode: "pinch",
        startDist: dist,
        cam: { ...cam },
        worldX: (midX - cam.x) / cam.scale,
        worldY: (midY - cam.y) / cam.scale,
      };
      setPanning(true);
    }
    if (event.cancelable) event.preventDefault();
  };

  const handlePointerMove = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.mode === "pan") {
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      setCameraClamped({
        x: gesture.cam.x + dx,
        y: gesture.cam.y + dy,
        scale: gesture.cam.scale,
      });
    } else if (gesture.mode === "pinch" && pointersRef.current.size >= 2) {
      const viewport = viewportRef.current;
      const rect = viewport.getBoundingClientRect();
      const [a, b] = [...pointersRef.current.values()];
      const midX = (a.x + b.x) / 2 - rect.left;
      const midY = (a.y + b.y) / 2 - rect.top;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const nextScale = clampScale(
        gesture.cam.scale * (dist / gesture.startDist),
      );
      setCameraClamped({
        scale: nextScale,
        x: midX - gesture.worldX * nextScale,
        y: midY - gesture.worldY * nextScale,
      });
    }
  };

  const endPointer = (event) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.delete(event.pointerId);
    const viewport = viewportRef.current;
    try {
      if (viewport?.hasPointerCapture?.(event.pointerId)) {
        viewport.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore
    }
    const remaining = [...pointersRef.current.values()];
    if (remaining.length === 1) {
      gestureRef.current = {
        mode: "pan",
        startX: remaining[0].x,
        startY: remaining[0].y,
        cam: { ...cameraRef.current },
      };
      return;
    }
    if (remaining.length === 0) {
      gestureRef.current = null;
      setPanning(false);
    }
  };

  const hotkeyOwners = useMemo(() => {
    const map = new Map();
    for (const widget of widgets) {
      if (!map.has(widget.type)) map.set(widget.type, widget.id);
    }
    return map;
  }, [widgets]);

  return (
    <>
      <div
        ref={viewportRef}
        className={`canvas-viewport ${panning ? "panning" : ""}`}
        style={{
          "--pan-x": `${camera.x}px`,
          "--pan-y": `${camera.y}px`,
          "--zoom": String(camera.scale),
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onLostPointerCapture={endPointer}
      >
        <div
          className="canvas-world"
          style={{
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
          }}
        >
          {widgets.map((widget) => {
            const Component = WIDGET_COMPONENTS[widget.type];
            if (!Component) return null;
            return (
              <WidgetFrame
                key={widget.id}
                widget={widget}
                component={Component}
                scaleRef={scaleRef}
                highlighted={highlightId === widget.id}
                highlightNonce={highlightNonce}
                hotkeyOwner={hotkeyOwners.get(widget.type) === widget.id}
                onUpdateGeometry={onUpdateGeometry}
                onUpdateProps={onUpdateProps}
                onRemoveWidget={onRemoveWidget}
                onFocusWidget={onFocusWidget}
                onCenterWidget={onCenterWidget}
                onAutoFitWidget={onAutoFitWidget}
              />
            );
          })}
        </div>
      </div>

      <div className="capsule zoom-capsule" role="group" aria-label="Canvas zoom">
        <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" title="Zoom out">
          <Minus size={17} />
        </button>
        <span className="zoom-readout">{Math.round(camera.scale * 100)}%</span>
        <button type="button" onClick={() => zoomBy(1.2)} aria-label="Zoom in" title="Zoom in">
          <Plus size={17} />
        </button>
        <span className="cap-sep" />
        <button
          type="button"
          onClick={() => fitAll()}
          aria-label="Fit all widgets"
          title="Fit all widgets"
        >
          <Maximize size={15} />
        </button>
      </div>

      <div className="dock" role="group" aria-label="Canvas controls">
        <button type="button" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out">
          <Minus size={20} />
        </button>
        <button type="button" onClick={() => fitAll()} aria-label="Fit all widgets">
          <Maximize size={18} />
        </button>
        <button type="button" onClick={() => zoomBy(1.2)} aria-label="Zoom in">
          <Plus size={20} />
        </button>
        <button
          type="button"
          className="dock-add"
          onClick={onOpenPalette}
          aria-label="Add widget"
        >
          <Plus size={25} />
        </button>
      </div>

      {widgets.length > 0 && (
        <div className="canvas-hint">
          <span className="hint-desktop">
            Scroll to zoom · Drag the canvas to pan · Press / to find a widget
          </span>
          <span className="hint-mobile">Drag background to pan · Pinch to zoom</span>
        </div>
      )}
    </>
  );
});

export default Canvas;
