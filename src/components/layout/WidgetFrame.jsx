import React, { memo, useCallback, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Focus, MoveDiagonal2, X } from "lucide-react";
import { getMinSize, WIDGET_META } from "../../lib/widgets";
import { WidgetActivityProvider } from "../../context/WidgetActivityContext";
import WidgetActivityDots from "./WidgetActivityDots";

const WidgetFrame = memo(function WidgetFrame({
  widget,
  component,
  scaleRef,
  highlighted = false,
  highlightNonce = 0,
  hotkeyOwner,
  compact = false,
  onUpdateGeometry,
  onUpdateProps,
  onRemoveWidget,
  onFocusWidget,
  onCenterWidget,
  onAutoFitWidget,
}) {
  const Component = component;
  const meta = WIDGET_META[widget.type];
  const Icon = meta?.icon;
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const bodyRef = useRef(null);

  const collapsed = Boolean(widget.collapsed);

  // New widgets start at their minimum width and expand just enough height so
  // their content never needs to scroll right after being added.
  useLayoutEffect(() => {
    if (compact || !widget.autoFit || collapsed) return undefined;
    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      const body = bodyRef.current;
      if (!body) return;
      const overflow = Math.max(0, body.scrollHeight - body.clientHeight);
      onAutoFitWidget?.(widget.id, widget.size.h + overflow + (overflow > 0 ? 4 : 0));
    };
    const raf = requestAnimationFrame(measure);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [compact, widget.autoFit, widget.id, widget.size.h, collapsed, onAutoFitWidget]);

  const handleHeaderPointerDown = (event) => {
    if (compact) return;
    if (event.target.closest("button")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    onFocusWidget(widget.id);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      posX: widget.position.x,
      posY: widget.position.y,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    setDragging(true);
    if (event.cancelable) event.preventDefault();
  };

  const handleHeaderPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const scale = scaleRef.current || 1;
    const nextX = drag.posX + (event.clientX - drag.startX) / scale;
    const nextY = drag.posY + (event.clientY - drag.startY) / scale;
    onUpdateGeometry(widget.id, {
      position: { x: Math.round(nextX), y: Math.round(nextY) },
    });
  };

  const endDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    dragRef.current = null;
    setDragging(false);
    try {
      if (event?.currentTarget?.hasPointerCapture?.(drag.pointerId)) {
        event.currentTarget.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handleResizePointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    onFocusWidget(widget.id);
    const min = getMinSize(widget.type);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      w: widget.size.w,
      h: widget.size.h,
      minW: min.w,
      minH: min.h,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    setResizing(true);
    if (event.cancelable) event.preventDefault();
  };

  const handleResizePointerMove = (event) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    const scale = scaleRef.current || 1;
    const nextW = Math.min(1600, Math.max(resize.minW, resize.w + (event.clientX - resize.startX) / scale));
    const nextH = Math.min(1400, Math.max(resize.minH, resize.h + (event.clientY - resize.startY) / scale));
    onUpdateGeometry(widget.id, {
      size: { w: Math.round(nextW), h: Math.round(nextH) },
    });
  };

  const endResize = (event) => {
    const resize = resizeRef.current;
    if (!resize || (event && resize.pointerId !== event.pointerId)) return;
    resizeRef.current = null;
    setResizing(false);
    try {
      if (event?.currentTarget?.hasPointerCapture?.(resize.pointerId)) {
        event.currentTarget.releasePointerCapture(resize.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const toggleCollapsed = () => {
    onUpdateGeometry(widget.id, { collapsed: !collapsed });
  };

  const handleUpdateProps = useCallback(
    (partial) => onUpdateProps(widget.id, partial),
    [onUpdateProps, widget.id],
  );

  const handleRemove = (event) => {
    event.stopPropagation();
    onRemoveWidget(widget.id);
  };

  const handleCenter = (event) => {
    event.stopPropagation();
    onCenterWidget?.(widget.id);
  };

  const frameHeight = collapsed ? 52 : widget.size.h;

  return (
    <div
      className={[
        "widget",
        dragging ? "dragging" : "",
        resizing ? "resizing" : "",
        collapsed ? "collapsed" : "",
        compact ? "compact" : "",
        highlighted ? "highlighted" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-type={widget.type}
      data-widget-id={widget.id}
      style={
        compact
          ? undefined
          : {
              left: widget.position.x,
              top: widget.position.y,
              width: widget.size.w,
              height: frameHeight,
              zIndex: widget.zIndex || 1,
            }
      }
      onPointerDown={() => onFocusWidget(widget.id)}
    >
      <div
        className="widget-bar"
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={compact ? undefined : toggleCollapsed}
      >
        <span className="widget-icon">{Icon ? <Icon size={17} strokeWidth={2.2} /> : null}</span>
        <span className="widget-title">{widget.type}</span>
        <WidgetActivityDots widgetId={widget.id} />
        <div className="widget-actions">
          {!compact ? (
            <button
              type="button"
              className="widget-btn focus"
              aria-label={`Focus ${widget.type}`}
              title="Center this widget on the canvas"
              onClick={handleCenter}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <Focus size={16} />
            </button>
          ) : null}
          {!compact ? (
            <button
              type="button"
              className="widget-btn chevron"
              aria-label={collapsed ? "Expand widget" : "Collapse widget"}
              title={collapsed ? "Expand" : "Collapse"}
              onClick={toggleCollapsed}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <ChevronDown size={16} />
            </button>
          ) : null}
          <button
            type="button"
            className="widget-btn close"
            aria-label={`Close ${widget.type}`}
            title="Remove widget"
            onClick={handleRemove}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="widget-body" ref={bodyRef}>
          <WidgetActivityProvider widgetId={widget.id}>
            <Component
              key={widget.id}
              {...(widget.props || {})}
              widgetId={widget.id}
              onUpdateWidgetProps={handleUpdateProps}
              hotkeyOwner={hotkeyOwner}
            />
          </WidgetActivityProvider>
        </div>
      )}

      {!collapsed && !compact && (
        <div
          className="widget-resize"
          title="Resize"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={endResize}
          onPointerCancel={endResize}
          onLostPointerCapture={endResize}
        >
          <MoveDiagonal2 size={14} />
        </div>
      )}

      {highlighted ? (
        <span
          key={highlightNonce}
          className="widget-highlight-ring"
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
});

export default WidgetFrame;
