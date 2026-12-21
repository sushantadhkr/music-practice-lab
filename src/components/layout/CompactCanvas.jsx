import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  PanelsTopLeft,
  Plus,
} from "lucide-react";
import { WIDGET_COMPONENTS } from "../widgets/registry";
import { WIDGET_META } from "../../lib/widgets";
import { isEditableTarget, isOverlayOpen } from "../../lib/dom";
import WidgetFrame from "./WidgetFrame";

const noop = () => {};

/**
 * Phone-first compact view: one widget per slide, swipe left/right like a
 * photo gallery. It shares widget state with the canvas, so switching back to
 * full mode keeps every setting and position intact.
 */
const CompactCanvas = forwardRef(function CompactCanvas(
  {
    widgets,
    highlightId,
    highlightNonce,
    onUpdateGeometry,
    onUpdateProps,
    onRemoveWidget,
    onFocusWidget,
    onAutoFitWidget,
    onOpenPalette,
    onSetViewMode,
  },
  ref,
) {
  const scrollerRef = useRef(null);
  const indexRef = useRef(0);
  const previousCountRef = useRef(widgets.length);
  const scaleRef = useRef(1);
  const [activeIndex, setActiveIndex] = useState(0);

  const widgetsRef = useRef(widgets);
  widgetsRef.current = widgets;

  const scrollToIndex = useCallback((index, behavior = "smooth") => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const width = scroller.clientWidth || window.innerWidth;
    scroller.scrollTo({ left: index * width, behavior });
  }, []);

  const goTo = useCallback(
    (nextIndex, behavior = "smooth") => {
      const count = widgetsRef.current.length;
      if (count === 0) return;
      const clamped = Math.max(0, Math.min(count - 1, nextIndex));
      indexRef.current = clamped;
      setActiveIndex(clamped);
      scrollToIndex(clamped, behavior);
    },
    [scrollToIndex],
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: noop,
      fitAll: noop,
      findFreeSpot: () => ({ x: 0, y: 0 }),
      centerOnWidget: (id) => {
        const index = widgetsRef.current.findIndex(
          (widget) => widget.id === id,
        );
        if (index >= 0) {
          goTo(index, "smooth");
        }
      },
    }),
    [goTo],
  );

  // When a widget is added (always appended), bring it into view. When one is
  // removed, keep the nearest valid slide selected.
  useEffect(() => {
    const count = widgets.length;
    const previousCount = previousCountRef.current;
    previousCountRef.current = count;
    if (count === 0) {
      indexRef.current = 0;
      setActiveIndex(0);
      return;
    }
    if (count > previousCount) {
      const next = count - 1;
      indexRef.current = next;
      setActiveIndex(next);
      const frame = requestAnimationFrame(() => scrollToIndex(next, "smooth"));
      return () => cancelAnimationFrame(frame);
    }
    if (indexRef.current >= count) {
      const next = count - 1;
      indexRef.current = next;
      setActiveIndex(next);
      const frame = requestAnimationFrame(() => scrollToIndex(next, "auto"));
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [widgets.length, scrollToIndex]);

  // Keep the active slide aligned when the phone rotates or resizes.
  useEffect(() => {
    const onResize = () => {
      scrollToIndex(indexRef.current, "auto");
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [scrollToIndex]);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const width = scroller.clientWidth || window.innerWidth;
    const next = Math.max(
      0,
      Math.min(widgetsRef.current.length - 1, Math.round(scroller.scrollLeft / width)),
    );
    if (next !== indexRef.current) {
      indexRef.current = next;
      setActiveIndex(next);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
      if (isOverlayOpen()) return;
      event.preventDefault();
      goTo(indexRef.current + (event.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo]);

  const count = widgets.length;
  const activeWidget = widgets[activeIndex] || widgets[0];
  const activeMeta = activeWidget ? WIDGET_META[activeWidget.type] : null;
  const progress = count > 0 ? ((activeIndex + 1) / count) * 100 : 0;

  const renderedSlides = useMemo(
    () =>
      widgets.map((widget) => {
        const Component = WIDGET_COMPONENTS[widget.type];
        if (!Component) return null;
        return { widget, Component };
      }),
    [widgets],
  );

  return (
    <div className="compact-canvas">
      {count > 0 ? (
        <>
          <div
            className="compact-scroller"
            ref={scrollerRef}
            onScroll={handleScroll}
            aria-label="Widgets in compact view"
          >
            {renderedSlides.map((entry, index) => {
              if (!entry) return null;
              const { widget, Component } = entry;
              const displayWidget = { ...widget, collapsed: false };
              return (
                <section
                  className="compact-slide"
                  key={widget.id}
                  aria-label={`${widget.type}, widget ${index + 1} of ${count}`}
                  aria-hidden={index !== activeIndex}
                >
                  <div
                    className="compact-widget"
                    data-category={WIDGET_META[widget.type]?.category || ""}
                  >
                    <WidgetFrame
                      compact
                      widget={displayWidget}
                      component={Component}
                      scaleRef={scaleRef}
                      highlighted={highlightId === widget.id}
                      highlightNonce={highlightNonce}
                      hotkeyOwner={index === activeIndex}
                      onUpdateGeometry={onUpdateGeometry}
                      onUpdateProps={onUpdateProps}
                      onRemoveWidget={onRemoveWidget}
                      onFocusWidget={onFocusWidget}
                      onAutoFitWidget={onAutoFitWidget}
                    />
                  </div>
                </section>
              );
            })}
          </div>

          <div className="compact-deck" role="group" aria-label="Compact view controls">
            <button
              type="button"
              className="compact-step"
              onClick={() => goTo(activeIndex - 1)}
              disabled={activeIndex <= 0}
              aria-label="Previous widget"
              title="Previous widget"
            >
              <ChevronLeft size={19} />
            </button>
            <div className="compact-meta" aria-live="polite">
              <span className="compact-name">
                {activeWidget?.type || "Widget"}
              </span>
              <span className="compact-count">
                {activeIndex + 1} / {count}
              </span>
              <span className="compact-progress" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
              </span>
            </div>
            <button
              type="button"
              className="compact-step"
              onClick={() => goTo(activeIndex + 1)}
              disabled={activeIndex >= count - 1}
              aria-label="Next widget"
              title="Next widget"
            >
              <ChevronRight size={19} />
            </button>
            <span className="compact-sep" aria-hidden="true" />
            <button
              type="button"
              className="compact-action clay"
              onClick={onOpenPalette}
              aria-label="Add widget"
              title="Add widget"
            >
              <Plus size={19} />
            </button>
            <button
              type="button"
              className="compact-action"
              onClick={() => onSetViewMode?.("full")}
              aria-label="Switch to full canvas"
              title={
                activeMeta
                  ? `Full canvas · ${activeMeta.category}`
                  : "Switch to full canvas"
              }
            >
              <PanelsTopLeft size={17} />
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
});

export default CompactCanvas;
