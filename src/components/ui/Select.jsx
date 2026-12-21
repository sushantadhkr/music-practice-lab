import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

function normalizeOptions(options) {
  return (options || [])
    .filter((opt) => opt !== null && opt !== undefined)
    .map((opt) => {
      if (typeof opt === "object") {
        return {
          value: opt.value,
          label: opt.label ?? String(opt.value),
          description: opt.description,
          disabled: Boolean(opt.disabled),
        };
      }
      return { value: opt, label: String(opt) };
    });
}

/**
 * Custom popover select (listbox). Replaces native <select> everywhere.
 */
export default function Select({
  value,
  onChange,
  options,
  placeholder = "Select…",
  ariaLabel,
  size = "md",
  disabled = false,
  className = "",
  id,
  minWidth = 0,
}) {
  const items = useMemo(() => normalizeOptions(options), [options]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const typeaheadRef = useRef({ text: "", at: 0 });
  const reactId = useId();
  const listboxId = id || `mpl-select-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const selectedIndex = useMemo(
    () => items.findIndex((opt) => opt.value === value),
    [items, value],
  );
  const selected = selectedIndex >= 0 ? items[selectedIndex] : null;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 180, minWidth), viewportW - 16);
    const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportW - width - 8));
    const spaceBelow = viewportH - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const placeTop = spaceBelow < 190 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(280, placeTop ? spaceAbove : spaceBelow));
    if (placeTop) {
      setMenuStyle({
        left,
        bottom: viewportH - rect.top + 6,
        width,
        maxHeight,
      });
    } else {
      setMenuStyle({
        left,
        top: rect.bottom + 6,
        width,
        maxHeight,
      });
    }
  }, [minWidth]);

  const close = useCallback(() => {
    setOpen(false);
    setActiveIndex(-1);
  }, []);

  const openMenu = useCallback(() => {
    if (disabled || items.length === 0) return;
    const initial = selectedIndex >= 0 ? selectedIndex : 0;
    setActiveIndex(initial);
    setOpen(true);
  }, [disabled, items.length, selectedIndex]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onResize = () => updatePosition();
    const onScroll = (event) => {
      if (menuRef.current && menuRef.current.contains(event.target)) return;
      updatePosition();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, close]);

  // Keep active option visible while navigating with the keyboard.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const node = menuRef.current?.querySelector(`[data-opt-index="${activeIndex}"]`);
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  const choose = useCallback(
    (index) => {
      const opt = items[index];
      if (!opt || opt.disabled) return;
      if (opt.value !== value) onChange?.(opt.value, opt);
      close();
      triggerRef.current?.focus();
    },
    [items, value, onChange, close],
  );

  const moveActive = useCallback(
    (direction) => {
      const count = items.length;
      if (count === 0) return;
      setActiveIndex((current) => {
        let next = current;
        for (let step = 0; step < count; step++) {
          next = (next + direction + count) % count;
          if (!items[next]?.disabled) return next;
        }
        return current;
      });
    },
    [items],
  );

  const jumpEdge = useCallback(
    (edge) => {
      const count = items.length;
      if (count === 0) return;
      if (edge === "start") {
        const idx = items.findIndex((opt) => !opt.disabled);
        setActiveIndex(idx >= 0 ? idx : 0);
      } else {
        for (let i = count - 1; i >= 0; i--) {
          if (!items[i].disabled) {
            setActiveIndex(i);
            return;
          }
        }
      }
    },
    [items],
  );

  const handleKeyDown = (event) => {
    const key = event.key;
    if (key === "ArrowDown") {
      event.preventDefault();
      if (!open) openMenu();
      else moveActive(1);
      return;
    }
    if (key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu();
      else moveActive(-1);
      return;
    }
    if (key === "Home" && open) {
      event.preventDefault();
      jumpEdge("start");
      return;
    }
    if (key === "End" && open) {
      event.preventDefault();
      jumpEdge("end");
      return;
    }
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!open) openMenu();
      else if (activeIndex >= 0) choose(activeIndex);
      return;
    }
    if (key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
      return;
    }
    if (key === "Tab") {
      if (open) close();
      return;
    }
    if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const now = Date.now();
      const buffer = typeaheadRef.current;
      const text = now - buffer.at < 900 ? buffer.text + key.toLowerCase() : key.toLowerCase();
      typeaheadRef.current = { text, at: now };
      const startIdx = open ? activeIndex + 1 : 0;
      for (let i = 0; i < items.length; i++) {
        const idx = (startIdx + i) % items.length;
        if (!items[idx].disabled && items[idx].label.toLowerCase().startsWith(text)) {
          if (!open) {
            setActiveIndex(idx);
            setOpen(true);
          } else {
            setActiveIndex(idx);
          }
          break;
        }
      }
    }
  };

  const menu = open ? (
    <div
      ref={menuRef}
      id={listboxId}
      className="mpl-select-menu"
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={-1}
      data-mpl-overlay="open"
      style={menuStyle || { left: -9999, top: -9999, width: 200 }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {items.length === 0 ? (
        <div className="mpl-select-empty">No options</div>
      ) : (
        items.map((opt, index) => {
          const isSelected = index === selectedIndex;
          const isActive = index === activeIndex;
          return (
            <button
              key={`${String(opt.value)}-${index}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-disabled={opt.disabled || undefined}
              disabled={opt.disabled}
              data-opt-index={index}
              className={[
                "mpl-select-option",
                isActive ? "active" : "",
                isSelected ? "selected" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onPointerEnter={() => {
                if (!opt.disabled) setActiveIndex(index);
              }}
              onClick={() => choose(index)}
            >
              <span className="opt-text">
                <span>{opt.label}</span>
                {opt.description ? <span className="opt-desc">{opt.description}</span> : null}
              </span>
              {isSelected ? <Check size={15} className="opt-check" /> : null}
            </button>
          );
        })
      )}
    </div>
  ) : null;

  return (
    <div className={`mpl-select-wrap ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className={[
          "mpl-select-trigger",
          size === "sm" ? "sm" : "",
          open ? "open" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span className="mpl-select-value">
          {selected ? (
            selected.label
          ) : (
            <span className="ph">{placeholder}</span>
          )}
        </span>
        <ChevronDown size={15} className="mpl-select-chevron" />
      </button>
      {menu && typeof document !== "undefined"
        ? createPortal(menu, document.body)
        : null}
    </div>
  );
}
